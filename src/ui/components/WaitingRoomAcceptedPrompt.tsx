import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Video, X } from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import { useActiveLiveCall } from "../../store/ActiveLiveCallContext";
import { fetchServerWaitingRoom } from "../../lib/webrtcSignaling";
import { subscribeCloudRoomStatus } from "../../lib/liveSessionCloudSync";
import { isEventLiveActive, normalizeLiveRoomName } from "../../lib/liveClass";
import {
  buildWaitingRoomJoinUrl,
  clearPendingWaitingRoom,
  readPendingWaitingRooms,
  shouldDisplayAcceptedWaitingRoomAlert,
  subscribeServerWaitingRoomAdmitted,
  subscribeServerWaitingRoomEnded,
  type WaitingRoomAdmittedAlert,
} from "../../lib/waitingRoomWatcher";

const DISMISSED_ADMISSIONS_KEY = "bp_dismissed_waiting_admissions_v1";

/**
 * Global floating popup mounted in AppShell that notifies a user on ANY screen
 * when a host accepts them from an event or class waiting room while they are
 * not currently inside that live call — strictly ONLY while the call is in session.
 */
export const WaitingRoomAcceptedPrompt: React.FC = () => {
  const { currentUser } = useAuth();
  const { courses, scheduleEvents } = useAppContext();
  const { events } = useEventContext();
  const { activeCall } = useActiveLiveCall();
  const location = useLocation();
  const navigate = useNavigate();

  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = sessionStorage.getItem(DISMISSED_ADMISSIONS_KEY);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [serverAlerts, setServerAlerts] = useState<WaitingRoomAdmittedAlert[]>([]);
  const [roomStatusMap, setRoomStatusMap] = useState<
    Record<string, "active" | "ended" | "waiting">
  >({});
  const lastChimedAlertIdRef = useRef<string | null>(null);

  // 1. Real-time server SSE notifications when host clicks Admit (or ends the call)
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsubAdmitted = subscribeServerWaitingRoomAdmitted((payload) => {
      const cleanRoom = normalizeLiveRoomName(
        payload.room,
        payload.courseId || payload.eventId,
      );
      const matchedEvt = payload.eventId
        ? events.find((e) => e.id === payload.eventId)
        : events.find(
            (e) =>
              normalizeLiveRoomName(e.roomName || `evt-${e.id}`) === cleanRoom,
          );
      const matchedCourse = payload.courseId
        ? courses.find((c) => c.id === payload.courseId)
        : courses.find(
            (c) =>
              normalizeLiveRoomName(`backpack-${c.id}`, c.id) === cleanRoom ||
              normalizeLiveRoomName(`course-${c.id}`, c.id) === cleanRoom,
          );

      // Ignore if the matched event is clearly ended or inactive
      if (matchedEvt && (!matchedEvt.liveSessionActive || Boolean(matchedEvt.liveEndedAt))) {
        return;
      }

      const isEvent = Boolean(matchedEvt || payload.eventId || cleanRoom.startsWith("evt-"));
      const resolvedEventId = matchedEvt?.id || payload.eventId;
      const resolvedCourseId = matchedCourse?.id || payload.courseId;
      const title =
        matchedEvt?.title ||
        matchedCourse?.title ||
        (isEvent ? "Live Event" : "Live Class");
      const admittedAt = payload.admittedAt || Date.now();
      const alertId = `srv_${cleanRoom}_${admittedAt}`;

      setRoomStatusMap((prev) => ({ ...prev, [cleanRoom]: "active" }));
      setServerAlerts((prev) => {
        const filtered = prev.filter((a) => a.roomName !== cleanRoom);
        return [
          {
            id: alertId,
            roomName: cleanRoom,
            eventId: resolvedEventId,
            courseId: resolvedCourseId,
            title,
            isEvent,
            joinUrl: buildWaitingRoomJoinUrl({
              roomName: cleanRoom,
              eventId: resolvedEventId,
              courseId: resolvedCourseId,
            }),
            admittedAt,
          },
          ...filtered,
        ];
      });
    });

    const unsubEnded = subscribeServerWaitingRoomEnded((payload) => {
      const cleanRoom = normalizeLiveRoomName(
        payload.room,
        payload.courseId || payload.eventId,
      );
      clearPendingWaitingRoom(cleanRoom);
      setRoomStatusMap((prev) => ({ ...prev, [cleanRoom]: "ended" }));
      setServerAlerts((prev) => prev.filter((a) => a.roomName !== cleanRoom));
    });

    return () => {
      unsubAdmitted();
      unsubEnded();
    };
  }, [currentUser?.id, events, courses]);

  // 2. Poll pending waiting rooms AND any active server alerts to verify the call is STILL in session
  const serverAlertRoomsKey = useMemo(
    () =>
      serverAlerts
        .map((a) => `${a.roomName}|${a.eventId || ""}|${a.courseId || ""}`)
        .sort()
        .join(","),
    [serverAlerts],
  );

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;

    const checkPendingAndActiveRooms = async () => {
      const pending = readPendingWaitingRooms();
      const targets = new Map<
        string,
        {
          roomName: string;
          eventId?: string;
          courseId?: string;
          title?: string;
          joinUrl: string;
        }
      >();
      for (const entry of pending) {
        targets.set(entry.roomName, entry);
      }
      for (const alert of serverAlerts) {
        if (!targets.has(alert.roomName)) {
          targets.set(alert.roomName, {
            roomName: alert.roomName,
            eventId: alert.eventId,
            courseId: alert.courseId,
            title: alert.title,
            joinUrl: alert.joinUrl,
          });
        }
      }
      if (targets.size === 0) return;

      for (const entry of targets.values()) {
        if (cancelled) return;
        const result = await fetchServerWaitingRoom(entry.roomName, {
          courseId: entry.courseId,
          eventId: entry.eventId,
        });
        if (cancelled) return;

        if (result.roomStatus) {
          setRoomStatusMap((prev) =>
            prev[entry.roomName] === result.roomStatus
              ? prev
              : { ...prev, [entry.roomName]: result.roomStatus! },
          );
        }

        // If the call has ended or is not in session, immediately remove any floating popup
        if (result.roomStatus === "ended" || !result.callInSession) {
          if (result.roomStatus === "ended") {
            clearPendingWaitingRoom(entry.roomName);
          }
          setServerAlerts((prev) => prev.filter((a) => a.roomName !== entry.roomName));
          continue;
        }

        const myEntry = result.all.find(
          (w) =>
            w.userId === currentUser.id ||
            (currentUser.email &&
              w.email?.toLowerCase() === currentUser.email.toLowerCase()),
        );
        if (myEntry?.status === "admitted") {
          const matchedEvt = entry.eventId
            ? events.find((e) => e.id === entry.eventId)
            : undefined;
          const matchedCourse = entry.courseId
            ? courses.find((c) => c.id === entry.courseId)
            : undefined;
          const isEvent = Boolean(
            matchedEvt || entry.eventId || entry.roomName.startsWith("evt-"),
          );
          const admittedAt = myEntry.admittedAt || myEntry.requestedAt || Date.now();
          const alertId = `poll_${entry.roomName}_${admittedAt}`;
          setServerAlerts((prev) => {
            if (prev.some((a) => a.roomName === entry.roomName)) return prev;
            return [
              {
                id: alertId,
                roomName: entry.roomName,
                eventId: matchedEvt?.id || entry.eventId,
                courseId: matchedCourse?.id || entry.courseId,
                title:
                  matchedEvt?.title ||
                  matchedCourse?.title ||
                  entry.title ||
                  (isEvent ? "Live Event" : "Live Class"),
                isEvent,
                joinUrl: entry.joinUrl,
                admittedAt,
              },
              ...prev,
            ];
          });
        } else if (myEntry?.status === "rejected") {
          clearPendingWaitingRoom(entry.roomName);
          setServerAlerts((prev) => prev.filter((a) => a.roomName !== entry.roomName));
        }
      }
    };

    void checkPendingAndActiveRooms();
    const timer = window.setInterval(() => {
      void checkPendingAndActiveRooms();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [currentUser?.id, currentUser?.email, events, courses, serverAlertRoomsKey, serverAlerts]);

  // 3. Combine live Firestore EventContext waiting-room admissions with verified in-session alerts
  const activeAlert = useMemo<WaitingRoomAdmittedAlert | null>(() => {
    if (!currentUser?.id) return null;
    const myEmail = (currentUser.email || "").trim().toLowerCase();

    const candidates: WaitingRoomAdmittedAlert[] = [...serverAlerts];

    for (const evt of events) {
      if (!evt.liveSessionActive || evt.liveEndedAt) continue;
      const waitingList = evt.waitingRoom || [];
      const myWaiting = waitingList.find(
        (w) =>
          w.status === "admitted" &&
          (w.userId === currentUser.id ||
            (Boolean(myEmail) && (w.email || "").trim().toLowerCase() === myEmail)),
      );
      if (!myWaiting) continue;
      // Ignore stale admissions from previous sessions when liveSessionId changed
      if (
        evt.liveSessionId &&
        myWaiting.sessionId &&
        myWaiting.sessionId !== evt.liveSessionId
      ) {
        continue;
      }
      const cleanRoom = normalizeLiveRoomName(evt.roomName || `evt-${evt.id}`);
      if (candidates.some((c) => c.roomName === cleanRoom)) continue;
      const sessionMarker = evt.liveSessionId || myWaiting.requestedAt || evt.liveStartedAt || "live";
      candidates.push({
        id: `evt_${evt.id}_${sessionMarker}`,
        roomName: cleanRoom,
        eventId: evt.id,
        courseId: evt.courseId,
        title: evt.title || "Live Event",
        isEvent: true,
        joinUrl: buildWaitingRoomJoinUrl({
          roomName: cleanRoom,
          eventId: evt.id,
          courseId: evt.courseId,
        }),
        admittedAt: new Date(myWaiting.requestedAt || evt.liveStartedAt || 0).getTime(),
      });
    }

    for (const candidate of candidates) {
      const serverState = roomStatusMap[candidate.roomName];
      const matchedEvt = candidate.eventId
        ? events.find((e) => e.id === candidate.eventId)
        : events.find(
            (e) =>
              normalizeLiveRoomName(e.roomName || `evt-${e.id}`) === candidate.roomName,
          );
      const matchedCourse = candidate.courseId
        ? courses.find((c) => c.id === candidate.courseId)
        : courses.find(
            (c) =>
              normalizeLiveRoomName(`backpack-${c.id}`, c.id) === candidate.roomName ||
              normalizeLiveRoomName(`course-${c.id}`, c.id) === candidate.roomName,
          );

      // Strictly confirm the call is actively in session right now
      let isCallInSession: boolean;
      if (serverState === "ended") {
        isCallInSession = false;
      } else if (matchedEvt) {
        isCallInSession = Boolean(matchedEvt.liveSessionActive) && !matchedEvt.liveEndedAt;
      } else if (matchedCourse) {
        const hasLiveCourseSlot = scheduleEvents.some(
          (se) => se.courseId === matchedCourse.id && isEventLiveActive(se),
        );
        isCallInSession = hasLiveCourseSlot || serverState === "active";
      } else {
        isCallInSession = serverState === "active";
      }

      const visible = shouldDisplayAcceptedWaitingRoomAlert({
        alertRoomName: candidate.roomName,
        alertEventId: candidate.eventId,
        alertCourseId: candidate.courseId,
        alertKey: candidate.id,
        isCallInSession,
        dismissedKeys,
        currentPathname: location.pathname,
        currentSearch: location.search,
        activeCallRoomName: activeCall?.canonicalRoomName || activeCall?.roomName || null,
      });
      if (visible) return candidate;
    }

    return null;
  }, [
    currentUser?.id,
    currentUser?.email,
    serverAlerts,
    events,
    courses,
    scheduleEvents,
    roomStatusMap,
    dismissedKeys,
    location.pathname,
    location.search,
    activeCall?.canonicalRoomName,
    activeCall?.roomName,
  ]);

  // 4. Subscribe to real-time Firestore cloud room status for the currently displayed alert
  // so the floating popup vanishes immediately the moment the host ends the call.
  const activeAlertRoom = activeAlert?.roomName || "";
  useEffect(() => {
    if (!activeAlertRoom) return;
    return subscribeCloudRoomStatus(activeAlertRoom, (cloudState) => {
      if (cloudState.status === "ended") {
        clearPendingWaitingRoom(activeAlertRoom);
        setRoomStatusMap((prev) => ({ ...prev, [activeAlertRoom]: "ended" }));
        setServerAlerts((prev) => prev.filter((a) => a.roomName !== activeAlertRoom));
      }
    });
  }, [activeAlertRoom]);

  // Play a gentle pleasant confirmation chime once per newly displayed admission alert
  useEffect(() => {
    if (!activeAlert || lastChimedAlertIdRef.current === activeAlert.id) return;
    lastChimedAlertIdRef.current = activeAlert.id;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [
        { freq: 523.25, delay: 0.0, duration: 0.22 },
        { freq: 659.25, delay: 0.14, duration: 0.24 },
        { freq: 783.99, delay: 0.28, duration: 0.34 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(n.freq, now + n.delay);
        gain.gain.setValueAtTime(0.0001, now + n.delay);
        gain.gain.exponentialRampToValueAtTime(0.1, now + n.delay + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.duration + 0.04);
      }
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 900);
    } catch {
      /* ignore autoplay restriction */
    }
  }, [activeAlert]);

  if (!activeAlert) return null;

  const markHandled = (alert: WaitingRoomAdmittedAlert) => {
    clearPendingWaitingRoom(alert.roomName);
    setServerAlerts((prev) => prev.filter((a) => a.roomName !== alert.roomName));
    setDismissedKeys((prev) => {
      const next = new Set(prev);
      next.add(alert.id);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem(
            DISMISSED_ADMISSIONS_KEY,
            JSON.stringify(Array.from(next).slice(-30)),
          );
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  const handleJoinNow = () => {
    const target = activeAlert;
    markHandled(target);
    navigate(target.joinUrl);
  };

  return (
    <div
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:bottom-5 z-[10005] sm:max-w-sm w-auto animate-in slide-in-from-bottom-4 fade-in duration-200"
      role="status"
      aria-live="polite"
    >
      <div className="bg-slate-950/95 backdrop-blur-xl border border-emerald-500/70 rounded-2xl p-4 shadow-2xl text-white">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-300">
                Accepted From Waiting Room
              </p>
              <h4 className="text-sm font-bold text-white truncate mt-0.5">
                {activeAlert.title}
              </h4>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                The host admitted you into this {activeAlert.isEvent ? "live event" : "live class"}. Join now while it&apos;s live.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => markHandled(activeAlert)}
            aria-label="Dismiss waiting room admission prompt"
            className="min-w-[36px] min-h-[36px] rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => markHandled(activeAlert)}
            className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={handleJoinNow}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-extrabold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer whitespace-nowrap"
          >
            <Video className="w-4 h-4 shrink-0" />
            <span>Join {activeAlert.isEvent ? "Event" : "Class"} Now</span>
          </button>
        </div>
      </div>
    </div>
  );
};
