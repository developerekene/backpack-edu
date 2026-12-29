import React, { useEffect, useState } from "react";
import { LiveKitCall } from "./LiveKitCall";
import { normalizeLiveRoomName } from "../../lib/liveClass";
import {
  admitServerWaitingRoom,
  fetchServerWaitingRoom,
  markWebRtcRoomActive,
  rejectServerWaitingRoom,
} from "../../lib/webrtcSignaling";
import type { EventWaitingParticipant } from "../../types";
import {
  X,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  GraduationCap,
  Video,
  Lock,
  CheckCircle2,
  ArrowRight,
  Building2,
  FileText,
  Globe,
  UserCheck,
  Radio,
  Shield,
  Hourglass,
  Check,
  XCircle,
  Download,
  ChevronDown,
  ChevronUp,
  Trash2,
  Flag,
  Star,
  Share2,
  Link2,
  UserPlus,
  ExternalLink,
} from "lucide-react";
import { ReportAbuseModal } from "./ReportAbuseModal";
import { PrivateEventInvitePanel } from "./PrivateEventInvitePanel";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import type { AppEvent } from "../../store/EventContext";
import {
  courseTypeLabel,
  EVENT_FORMAT_LABELS,
  getEventDetailsPath,
  getEventDetailsUrl,
  normaliseEventFormat,
  normaliseEventType,
  supportsEventRegistration,
} from "../../lib/eventMeta";
import {
  evaluateEventAvailability,
  evaluateEventRegistrationWindow,
  formatDateTimeCompact,
  formatEventScheduleSummary,
  formatEventTimeRangeLabel,
  isEventDateToday,
  normaliseScheduleType,
  resolveEventDurationMinutes,
} from "../../lib/eventSchedule";
import {
  isEventOrganizer,
} from "../../lib/eventEligibility";
import {
  getEventApprovalStatus,
  isEventApproved,
  isSuperAdminUser,
} from "../../lib/approval";

/* ============================================================= */
/* Props                                                         */
/* ============================================================= */

interface EventDetailsModelProps {
  event: AppEvent;
  onClose: () => void;
}

/* ============================================================= */
/* Helpers                                                       */
/* ============================================================= */

interface DetailRowProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  mono?: boolean;
}

const DetailRow: React.FC<DetailRowProps> = ({
  icon: Icon,
  label,
  value,
  mono,
}) => (
  <div className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-700/60 bg-white dark:bg-slate-800/50 p-4">
    <span className="shrink-0 w-9 h-9 rounded-xl bg-[#d6e9f8]/60 dark:bg-[#0078d4]/15 border border-[#0078d4]/20 dark:border-[#0078d4]/30 flex items-center justify-center text-[#0078d4] dark:text-[#04a4ec]">
      <Icon className="w-4 h-4" />
    </span>
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p
        className={`mt-0.5 text-sm font-semibold text-slate-900 dark:text-white wrap-break-word ${
          mono ? "font-mono text-xs sm:text-[13px]" : ""
        }`}
      >
        {value}
      </p>
    </div>
  </div>
);

/* ============================================================= */
/* Modal                                                         */
/* ============================================================= */

export const EventDetailsModel: React.FC<EventDetailsModelProps> = ({
  event: initialEvent,
  onClose,
}) => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    organizations,
    attendanceRecords,
    deleteAttendanceRecord,
  } = useAppContext();
  const {
    events,
    isAttending,
    getAttendanceCount,
    requestJoinEvent,
    leaveWaitingRoom,
    acceptWaitingRoomUser,
    acceptAllWaitingRoom,
    rejectWaitingRoomUser,
    getWaitingRoomStatus,
    getWaitingParticipants,
    startEventLiveSession,
    approveEvent,
    rejectEvent,
    deleteEvent,
    addEventReview,
    removeAttendance,
    unregisterFromEvent,
    getRegisteredUsers,
    getRegistrationCount,
    isRegisteredForEvent,
  } = useEventContext();

  // Read live snapshot of this event from context so waiting-room approvals update in real time
  const event = events.find((e) => e.id === initialEvent.id) || initialEvent;

  const eventType = normaliseEventType(event);
  const formatLabel = EVENT_FORMAT_LABELS[normaliseEventFormat(event.category)];
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isOrganizer = isEventOrganizer(event, currentUser, organizations);
  const isHostUser = isOrganizer || isSuperAdmin;
  const eventApproved = isEventApproved(event);
  const approvalStatus = getEventApprovalStatus(event);

  const [isBusy, setIsBusy] = useState(false);
  const [removingPersonKey, setRemovingPersonKey] = useState<string | null>(null);
  const [copiedModalLink, setCopiedModalLink] = useState<"event" | "register" | null>(null);

  const activeParticipantId = currentUser?.id;

  const attending = Boolean(
    activeParticipantId && isAttending(event.id, activeParticipantId),
  );
  const attendanceCount = getAttendanceCount(event.id);
  const registrationSupported = supportsEventRegistration(event);
  const registeredUsers = getRegisteredUsers(event.id);
  const registrationCount = getRegistrationCount(event.id);
  const isRegistered = Boolean(
    activeParticipantId && isRegisteredForEvent(event.id, activeParticipantId),
  );

  const admittedPeople = React.useMemo(() => {
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        email?: string;
        role?: string;
        joinedAt?: string;
        isGuestSpeaker?: boolean;
      }
    >();
    for (const a of event.attendees ?? []) {
      if (a.status !== "going") continue;
      map.set(a.userId, {
        userId: a.userId,
        name: a.name || a.email || "Participant",
        email: a.email,
        role: a.role,
        joinedAt: a.joinedAt,
        isGuestSpeaker: a.isGuestSpeaker,
      });
    }
    for (const w of event.waitingRoom ?? []) {
      if (w.status !== "admitted") continue;
      if (!map.has(w.userId)) {
        map.set(w.userId, {
          userId: w.userId,
          name: w.name || w.email || "Participant",
          email: w.email,
          role: w.role,
          joinedAt: w.admittedAt || w.requestedAt,
          isGuestSpeaker: w.isGuestSpeaker,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(b.joinedAt || 0).getTime() -
        new Date(a.joinedAt || 0).getTime(),
    );
  }, [event.attendees, event.waitingRoom]);
  const [serverWaitingList, setServerWaitingList] = useState<EventWaitingParticipant[]>([]);
  const [serverAdmittedLocally, setServerAdmittedLocally] = useState(false);
  const [serverRejectedLocally, setServerRejectedLocally] = useState(false);
  const [resolvedWaitingIds, setResolvedWaitingIds] = useState<
    Record<string, { status: "admitted" | "rejected"; at: number }>
  >({});

  const waitingStatus = serverAdmittedLocally
    ? "admitted"
    : serverRejectedLocally
    ? "rejected"
    : getWaitingRoomStatus(event.id, activeParticipantId);
  const firestoreWaitingParticipants = getWaitingParticipants(event.id);
  const waitingParticipants = React.useMemo(() => {
    const map = new Map<string, EventWaitingParticipant>();
    const isSuppressed = (userId: string, requestedAt?: string) => {
      const resolved = resolvedWaitingIds[userId];
      if (!resolved) return false;
      return new Date(requestedAt || 0).getTime() <= resolved.at;
    };
    for (const wp of firestoreWaitingParticipants) {
      if (!isSuppressed(wp.userId, wp.requestedAt)) {
        map.set(wp.userId, wp);
      }
    }
    for (const sw of serverWaitingList) {
      if (!isSuppressed(sw.userId, sw.requestedAt)) {
        const existing = map.get(sw.userId);
        map.set(sw.userId, existing ? { ...existing, ...sw, name: sw.name || existing.name } : sw);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.requestedAt || 0).getTime() - new Date(b.requestedAt || 0).getTime(),
    );
  }, [firestoreWaitingParticipants, serverWaitingList, resolvedWaitingIds]);
  const roomSlug = normalizeLiveRoomName(event.roomName || `evt-${event.id}`);
  const [isLiveStageOpen, setIsLiveStageOpen] = useState(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [serverRoomActive, setServerRoomActive] = useState<boolean>(false);
  const [serverRoomEnded, setServerRoomEnded] = useState<boolean>(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [evReviewRating, setEvReviewRating] = useState(5);
  const [evReviewTitle, setEvReviewTitle] = useState("");
  const [evReviewComment, setEvReviewComment] = useState("");
  const [evReviewSubmitting, setEvReviewSubmitting] = useState(false);
  const [evReviewFeedback, setEvReviewFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const availability = evaluateEventAvailability(event, new Date(nowMs));
  const registrationWindow = evaluateEventRegistrationWindow(event, new Date(nowMs));

  const handleCopyModalLink = async (mode: "event" | "register") => {
    const url = getEventDetailsUrl(event.id, { register: mode === "register" });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedModalLink(mode);
      window.setTimeout(() => setCopiedModalLink(null), 2000);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!roomSlug) return;
    let active = true;

    const qs = new URLSearchParams({
      room: roomSlug,
      eventId: event.id,
    });
    if (event.courseId) qs.set("courseId", event.courseId);

    fetch(`/api/webrtc/room-status?${qs.toString()}`)
      .then((res) => {
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (!res.ok || ct.includes("text/html")) return null;
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setServerRoomActive(data.status === "active" && data.hostPresent !== false);
        setServerRoomEnded(data.status === "ended");
      })
      .catch(() => {});

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      const esQs = new URLSearchParams({
        room: roomSlug,
        userId: `evt_modal_${Math.random().toString(36).slice(2, 8)}`,
        watcherOnly: "1",
        role: isHostUser ? "instructor" : "student",
        isHost: isHostUser ? "1" : "0",
        eventId: event.id,
      });
      if (event.courseId) esQs.set("courseId", event.courseId);
      es = new EventSource(`/api/webrtc/events?${esQs.toString()}`);
      es.onmessage = (msgEvt) => {
        if (!active) return;
        try {
          const msg = JSON.parse(msgEvt.data) as {
            type?: string;
            status?: string;
            roomStatus?: string;
            hostPresent?: boolean;
            waiting?: Array<{
              userId: string;
              name: string;
              email?: string;
              role?: string;
              isGuestSpeaker?: boolean;
              requestedAt?: number;
            }>;
            userId?: string;
            admittedUserIds?: string[];
            all?: boolean;
          };
          if (msg.type === "init") {
            setServerRoomActive(msg.roomStatus === "active" && msg.hostPresent !== false);
            setServerRoomEnded(msg.roomStatus === "ended");
            if (Array.isArray(msg.waiting)) {
              setServerWaitingList(
                msg.waiting.map((w) => ({
                  userId: w.userId,
                  name: w.name,
                  email: w.email,
                  role: (w.isGuestSpeaker ? "guest_speaker" : w.role || "guest") as EventWaitingParticipant["role"],
                  isGuestSpeaker: Boolean(w.isGuestSpeaker),
                  sessionId: event.liveSessionId,
                  requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
                  status: "waiting",
                })),
              );
            }
          } else if (msg.type === "room-status") {
            setServerRoomActive(msg.status === "active" && msg.hostPresent !== false);
            setServerRoomEnded(msg.status === "ended");
          } else if (msg.type === "room-ended") {
            setServerRoomActive(false);
            setServerRoomEnded(true);
          } else if (msg.type === "waiting-room-updated" && Array.isArray(msg.waiting)) {
            setServerWaitingList(
              msg.waiting.map((w) => ({
                userId: w.userId,
                name: w.name,
                email: w.email,
                role: (w.isGuestSpeaker ? "guest_speaker" : w.role || "guest") as EventWaitingParticipant["role"],
                isGuestSpeaker: Boolean(w.isGuestSpeaker),
                sessionId: event.liveSessionId,
                requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
                status: "waiting",
              })),
            );
          } else if (msg.type === "waiting-room-admitted") {
            const admittedIds = Array.isArray(msg.admittedUserIds) ? msg.admittedUserIds : [];
            if (
              msg.all ||
              (activeParticipantId && (msg.userId === activeParticipantId || admittedIds.includes(activeParticipantId)))
            ) {
              setServerAdmittedLocally(true);
              setServerRejectedLocally(false);
              setServerRoomActive(true);
            }
            if (msg.all) {
              setServerWaitingList([]);
            } else if (msg.userId || admittedIds.length > 0) {
              const removeSet = new Set<string>([...admittedIds, ...(msg.userId ? [msg.userId] : [])]);
              setServerWaitingList((prev) => prev.filter((p) => !removeSet.has(p.userId)));
            }
          } else if (msg.type === "waiting-room-rejected") {
            if (activeParticipantId && msg.userId === activeParticipantId) {
              setServerAdmittedLocally(false);
              setServerRejectedLocally(true);
            }
            if (msg.userId) {
              setServerWaitingList((prev) => prev.filter((p) => p.userId !== msg.userId));
            }
          }
        } catch {
          /* ignore */
        }
      };
    }

    const syncServerWaiting = () => {
      fetchServerWaitingRoom(roomSlug, {
        eventId: event.id,
        courseId: event.courseId,
      })
        .then((res) => {
          if (!active) return;
          if (Array.isArray(res?.waiting)) {
            setServerWaitingList(
              res.waiting.map((w) => ({
                userId: w.userId,
                name: w.name,
                email: w.email,
                role: (w.isGuestSpeaker ? "guest_speaker" : w.role || "guest") as EventWaitingParticipant["role"],
                isGuestSpeaker: Boolean(w.isGuestSpeaker),
                sessionId: event.liveSessionId,
                requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
                status: "waiting",
              })),
            );
          }
          if (activeParticipantId && Array.isArray(res?.all)) {
            const mine = res.all.find((entry) => entry.userId === activeParticipantId);
            if (mine?.status === "admitted") {
              setServerAdmittedLocally(true);
              setServerRejectedLocally(false);
            } else if (mine?.status === "rejected") {
              setServerAdmittedLocally(false);
              setServerRejectedLocally(true);
            }
          }
        })
        .catch(() => {});
    };

    syncServerWaiting();
    const pollTimer = window.setInterval(syncServerWaiting, 6_000);

    return () => {
      active = false;
      es?.close();
      window.clearInterval(pollTimer);
    };
  }, [roomSlug, event.id, event.courseId, event.liveSessionId, isHostUser, activeParticipantId]);

  const isLiveSessionActive =
    Boolean(event.liveSessionActive) || (!serverRoomEnded && serverRoomActive);

  const eventAttendanceSessions = React.useMemo(() => {
    return attendanceRecords
      .filter(
        (r) =>
          r.eventId === event.id ||
          r.courseId === event.id ||
          (roomSlug && r.roomName === roomSlug) ||
          (roomSlug && r.location?.includes(roomSlug)),
      )
      .sort((a, b) => (b.startMs || 0) - (a.startMs || 0));
  }, [attendanceRecords, event.id, roomSlug]);

  const uniqueLiveAttendeesCount = React.useMemo(() => {
    const ids = new Set<string>();
    eventAttendanceSessions.forEach((sess) => {
      (sess.entries || []).forEach((e) => {
        if (e.userId) ids.add(e.userId);
      });
    });
    return ids.size;
  }, [eventAttendanceSessions]);

  const handleExportEventAttendanceCsv = () => {
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "");
      return `"${s.replace(/"/g, '""')}"`;
    };
    const headers = [
      "Event Title",
      "Session Date",
      "Session Title",
      "Session Status",
      "Participant Name",
      "Email",
      "Role",
      "Status",
      "Check-In Time",
      "Check-Out Time",
      "Duration (mins)",
    ];
    const rows: string[] = [headers.map(escapeCsv).join(",")];
    eventAttendanceSessions.forEach((sess) => {
      const entries = sess.entries || [];
      if (entries.length === 0) {
        rows.push(
          [
            event.title,
            sess.date,
            sess.sessionTitle || event.title,
            sess.sessionStatus || "ended",
            "—",
            "—",
            "—",
            "—",
            sess.startTime || "—",
            sess.endTime || "—",
            0,
          ]
            .map(escapeCsv)
            .join(","),
        );
      } else {
        entries.forEach((entry) => {
          rows.push(
            [
              event.title,
              sess.date,
              sess.sessionTitle || event.title,
              sess.sessionStatus || "ended",
              entry.userName,
              entry.userEmail || "—",
              entry.participantRoleLabel || entry.role,
              entry.status,
              entry.checkInTime || "—",
              entry.checkOutTime || (entry.activeInClass ? "In Call" : "—"),
              entry.durationMinutes || 0,
            ]
              .map(escapeCsv)
              .join(","),
          );
        });
      }
    });
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${roomSlug || event.id}_attendance.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const displayName = currentUser?.name || "Participant";

  /* ---- Actions ---- */
  const handleEnterLiveRoom = async () => {
    if (!availability.canJoinOrStart) {
      return;
    }
    if (!isHostUser && !isLiveSessionActive) {
      return;
    }
    if (isHostUser) {
      await startEventLiveSession(event.id).catch(() => {});
      await markWebRtcRoomActive(roomSlug, {
        eventId: event.id,
        courseId: event.courseId,
        isHost: true,
        role: "host",
      }).catch(() => {});
    }
    onClose();
    const params = new URLSearchParams();
    params.set("eventId", event.id);
    params.set("name", displayName);
    if (event.courseId) {
      params.set("courseId", event.courseId);
    }
    navigate(`/live/${roomSlug}?${params.toString()}`);
  };

  const handleJoinWaitingRoom = async (forceOverride = false) => {
    if (!availability.canJoinOrStart) return;
    if (eventType !== "go_live") return;
    if (!isHostUser && !isLiveSessionActive) return;

    if (!currentUser) {
      onClose();
      navigate("/login");
      return;
    }

    const shouldForce = Boolean(
      forceOverride || waitingStatus === "rejected",
    );

    setIsBusy(true);
    setServerAdmittedLocally(false);
    setServerRejectedLocally(false);
    await requestJoinEvent(
      event.id,
      {
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        role: currentUser.role,
      },
      { forceRequest: shouldForce },
    );
    setIsBusy(false);
  };

  const handleLeave = async () => {
    if (!activeParticipantId) return;
    setIsBusy(true);
    setServerAdmittedLocally(false);
    setServerRejectedLocally(false);
    await leaveWaitingRoom(event.id, activeParticipantId);
    setIsBusy(false);
  };

  const courseLabel =
    eventType === "go_live"
      ? "Open Access (Waiting Room)"
      : event.courseTitle ||
        (event.privateAudience === "org_affiliates"
          ? `All Organization Affiliates (${event.orgName || event.createdBy?.name || "Organization"})`
          : event.courseType
            ? `${courseTypeLabel(event.courseType)} members`
            : "Anyone Invited (Direct Invite or Invite Link)");

  /* Close on Escape + lock background scroll while open. */
  useEffect(() => {
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <>
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl sm:rounded-3xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[94dvh] shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ---------------- Header ---------------- */}
        <div className="flex justify-between items-start gap-3 sm:gap-4 p-4 sm:p-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {eventType === "go_live" ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-[#0078d4]/25 bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] text-[10px] font-bold uppercase tracking-wider">
                  <Radio className="w-3 h-3" />
                  Go Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wider">
                  <Shield className="w-3 h-3" />
                  Private
                </span>
              )}

              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {formatLabel}
              </span>

              <span
                className={`text-[11px] font-semibold ${
                  availability.isExpired
                    ? "text-rose-500"
                    : availability.isWithinPreStartWindow
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-400"
                }`}
              >
                ·{" "}
                {availability.isExpired
                  ? "Ended"
                  : isEventDateToday(event)
                    ? "Today"
                    : availability.statusLabel}
              </span>
            </div>

            <h3 className="mt-2 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
              {event.title}
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {event.subject}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyModalLink("event")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#0078d4] text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                {copiedModalLink === "event" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">Event Link Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share Event Link</span>
                  </>
                )}
              </button>
              {registrationSupported && (
                <button
                  type="button"
                  onClick={() => void handleCopyModalLink("register")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#0078d4]/25 bg-[#0078d4]/10 hover:bg-[#0078d4]/15 text-[#0078d4] dark:text-[#04a4ec] text-xs font-semibold transition cursor-pointer"
                >
                  {copiedModalLink === "register" ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="text-emerald-600 dark:text-emerald-400">Registration Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Copy Registration Link</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(getEventDetailsPath(event.id));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#0078d4] text-slate-600 dark:text-slate-300 text-xs font-semibold transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Full Page</span>
              </button>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ---------------- Body ---------------- */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {event.bannerUrl && !bannerFailed && (
            <div className="relative h-44 sm:h-56 w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-900">
              <img
                src={event.bannerUrl}
                alt={event.title}
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {!eventApproved && (
            <div
              className={`rounded-2xl border p-4 flex items-start gap-3 ${
                approvalStatus === "rejected"
                  ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200"
                  : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
              }`}
            >
              <Hourglass className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-bold">
                  {approvalStatus === "rejected"
                    ? "Declined by Super Admin"
                    : "Pending Super Admin Approval"}
                </p>
                {approvalStatus === "rejected" && event.rejectionReason && (
                  <p className="mt-0.5 opacity-90">{event.rejectionReason}</p>
                )}
              </div>
            </div>
          )}

          {/* Primary facts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DetailRow
              icon={CalendarDays}
              label="Schedule"
              value={formatEventScheduleSummary(event)}
            />
            <DetailRow
              icon={Clock}
              label="Time Window"
              value={`${formatEventTimeRangeLabel(event)} · ${availability.statusLabel}`}
            />
            <DetailRow
              icon={MapPin}
              label="Location"
              value={event.location || "—"}
            />
            <DetailRow
              icon={Globe}
              label="Access & Format"
              value={`${eventType === "go_live" ? "Go Live" : "Private"} · ${formatLabel}`}
            />
            <DetailRow
              icon={GraduationCap}
              label="Eligibility"
              value={courseLabel}
            />
            {registrationSupported && (
              <DetailRow
                icon={UserPlus}
                label="Registered"
                value={`${registrationCount} ${
                  registrationCount === 1 ? "person" : "people"
                } registered · ${registrationWindow.statusLabel}`}
              />
            )}
            <DetailRow
              icon={Users}
              label="Attendance"
              value={
                isOrganizer && eventAttendanceSessions.length > 0
                  ? `${attendanceCount} admitted · ${uniqueLiveAttendeesCount} attended live (${eventAttendanceSessions.length} session${eventAttendanceSessions.length === 1 ? "" : "s"})`
                  : `${attendanceCount} admitted / attending`
              }
            />
            <DetailRow
              icon={Building2}
              label="Host / Organizer"
              value={event.orgName || event.createdBy?.name || "Organization"}
            />
            {event.facilitatorName && (
              <DetailRow
                icon={UserCheck}
                label="Facilitator (Instructor)"
                value={`${event.facilitatorName}${
                  event.facilitatorEmail ? ` (${event.facilitatorEmail})` : ""
                }`}
              />
            )}
          </div>

          {/* Description */}
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              <FileText className="w-3.5 h-3.5" />
              About this event
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {event.description || event.subject}
            </p>
          </div>

          {/* ---------------- ORGANIZER: PRIVATE EVENT DIRECT INVITE ---------------- */}
          {isHostUser && eventType === "private" && (
            <PrivateEventInvitePanel event={event} />
          )}

          {/* ---------------- ORGANIZER: ADMITTED & ATTENDING PEOPLE ---------------- */}
          {isHostUser && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 sm:p-5 space-y-3.5">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Admitted &amp; Attending ({admittedPeople.length})
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  People admitted or directly invited to this event. Remove anyone at any time.
                </p>
              </div>

              {admittedPeople.length === 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-3.5 text-center text-xs text-slate-500 dark:text-slate-400">
                  No admitted attendees yet.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {admittedPeople.map((person) => {
                    const rowKey = `admitted:${person.userId}`;
                    const isRemoving = removingPersonKey === rowKey;
                    return (
                      <div
                        key={person.userId}
                        className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/70 rounded-xl px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {person.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <span className="capitalize">
                              {person.isGuestSpeaker ||
                              person.role === "guest_speaker"
                                ? "Guest Speaker"
                                : person.role || "Participant"}
                            </span>
                            {person.email ? ` · ${person.email}` : ""}
                            {person.joinedAt
                              ? ` · ${formatDateTimeCompact(new Date(person.joinedAt))}`
                              : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={async () => {
                            setRemovingPersonKey(rowKey);
                            try {
                              setResolvedWaitingIds((prev) => {
                                const next = { ...prev };
                                delete next[person.userId];
                                return next;
                              });
                              await removeAttendance(event.id, person.userId);
                            } finally {
                              setRemovingPersonKey(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 text-red-600 dark:text-red-400 text-[11px] font-bold transition shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isRemoving ? "Removing..." : "Remove"}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- ORGANIZER: REGISTERED ATTENDEES ---------------- */}
          {isHostUser && (registrationSupported || registeredUsers.length > 0) && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 sm:p-5 space-y-3.5">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                  Registered Attendees ({registrationCount})
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Users who registered before the event start time.
                </p>
              </div>

              {registeredUsers.length === 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-3.5 text-center text-xs text-slate-500 dark:text-slate-400">
                  No registered attendees yet.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {registeredUsers.map((reg) => {
                    const rowKey = `reg:${reg.userId}`;
                    const isRemoving = removingPersonKey === rowKey;
                    return (
                      <div
                        key={reg.userId}
                        className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/70 rounded-xl px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {reg.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <span className="capitalize">{reg.role || "student"}</span>
                            {reg.email ? ` · ${reg.email}` : ""}
                            {reg.registeredAt
                              ? ` · ${formatDateTimeCompact(new Date(reg.registeredAt))}`
                              : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={async () => {
                            setRemovingPersonKey(rowKey);
                            try {
                              await unregisterFromEvent(event.id, reg.userId);
                            } finally {
                              setRemovingPersonKey(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 text-red-600 dark:text-red-400 text-[11px] font-bold transition shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isRemoving ? "Removing..." : "Remove"}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- ORGANIZER WAITING ROOM MODERATION ---------------- */}
          {isHostUser && (eventType === "go_live" || waitingParticipants.length > 0) && (
            <div className="rounded-2xl border border-[#0078d4]/25 bg-[#f0f7fd] dark:bg-[#132838] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Hourglass className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                    Waiting Room ({waitingParticipants.length} waiting)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Accept participants individually or admit everyone waiting into the event.
                  </p>
                </div>

                {waitingParticipants.length > 0 && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      setIsBusy(true);
                      const nowPlus = Date.now() + 1500;
                      const resolved: Record<string, { status: "admitted"; at: number }> = {};
                      waitingParticipants.forEach((wp) => {
                        resolved[wp.userId] = { status: "admitted", at: nowPlus };
                      });
                      setResolvedWaitingIds((prev) => ({ ...prev, ...resolved }));
                      setServerWaitingList([]);
                      await admitServerWaitingRoom(roomSlug, undefined, true, {
                        eventId: event.id,
                        courseId: event.courseId,
                      });
                      await acceptAllWaitingRoom(event.id);
                      setIsBusy(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Accept Everyone ({waitingParticipants.length})
                  </button>
                )}
              </div>

              {waitingParticipants.length === 0 ? (
                <div className="rounded-xl bg-white/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No participants currently waiting. When attendees join this Go Live event, they will appear here for approval.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {waitingParticipants.map((wp) => (
                    <div
                      key={wp.userId}
                      className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/70 rounded-xl px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {wp.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {wp.isGuestSpeaker || (wp.role as string) === "guest_speaker"
                            ? "Guest Speaker 🎙️"
                            : wp.role === "guest"
                            ? "Guest Visitor"
                            : wp.role || "Member"}
                          {wp.email ? ` · ${wp.email}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setIsBusy(true);
                            setResolvedWaitingIds((prev) => ({
                              ...prev,
                              [wp.userId]: { status: "admitted", at: Date.now() + 1500 },
                            }));
                            setServerWaitingList((prev) => prev.filter((p) => p.userId !== wp.userId));
                            await admitServerWaitingRoom(roomSlug, wp.userId, false, {
                              eventId: event.id,
                              courseId: event.courseId,
                            });
                            await acceptWaitingRoomUser(event.id, wp.userId);
                            setIsBusy(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setIsBusy(true);
                            setResolvedWaitingIds((prev) => ({
                              ...prev,
                              [wp.userId]: { status: "rejected", at: Date.now() + 1500 },
                            }));
                            setServerWaitingList((prev) => prev.filter((p) => p.userId !== wp.userId));
                            await rejectServerWaitingRoom(roomSlug, wp.userId, {
                              eventId: event.id,
                              courseId: event.courseId,
                            });
                            await rejectWaitingRoomUser(event.id, wp.userId);
                            setIsBusy(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 text-[11px] font-bold transition cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ---------------- HOST VIEW: LIVE SESSION ATTENDANCE ---------------- */}
          {(isOrganizer || isSuperAdmin) && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                    Host Live Session Attendance ({eventAttendanceSessions.length})
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Automatic check-in, check-out, and duration logs captured for every live session of this event.
                  </p>
                </div>

                {eventAttendanceSessions.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportEventAttendanceCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                    Export CSV
                  </button>
                )}
              </div>

              {eventAttendanceSessions.length === 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No live sessions recorded yet. When you or participants enter the Live Event Room, attendance is logged here automatically.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {eventAttendanceSessions.map((sess, idx) => {
                    const sessKey = sess.id || `${sess.date}_${sess.startMs || idx}`;
                    const entries = sess.entries || [];
                    const isExpanded =
                      expandedSessionId !== null
                        ? expandedSessionId === sessKey
                        : idx === 0;
                    const isLive = sess.sessionStatus === "live";

                    return (
                      <div
                        key={sessKey}
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setExpandedSessionId(isExpanded ? "" : sessKey)
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setExpandedSessionId(isExpanded ? "" : sessKey);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition cursor-pointer"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold font-mono tabular-nums text-slate-800 dark:text-slate-100">
                                {sess.date}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {sess.startTime || "—"}
                                {sess.endTime ? ` – ${sess.endTime}` : ""}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                  isLive
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                                    : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                {isLive ? "Live Now" : "Ended"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {entries.length} participant{entries.length === 1 ? "" : "s"} · Avg {sess.avgEngagementMinutes || 1}m
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {sess.id && (
                              <button
                                type="button"
                                title="Delete session attendance log"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void deleteAttendanceRecord(sess.id!);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-900/90 overflow-x-auto">
                            {entries.length === 0 ? (
                              <p className="p-3 text-[11px] text-slate-500 dark:text-slate-400 text-center">
                                No attendee entries recorded for this session.
                              </p>
                            ) : (
                              <table className="w-full text-left text-[11px]">
                                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] border-b border-slate-100 dark:border-slate-800">
                                  <tr>
                                    <th className="py-2 px-3 font-bold">Participant</th>
                                    <th className="py-2 px-3 font-bold">Role</th>
                                    <th className="py-2 px-3 font-bold">Check-In</th>
                                    <th className="py-2 px-3 font-bold">Check-Out</th>
                                    <th className="py-2 px-3 font-bold text-right">Duration</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {entries.map((entry, eIdx) => (
                                    <tr key={entry.id || `${entry.userId}_${eIdx}`}>
                                      <td className="py-2 px-3">
                                        <p className="font-semibold text-slate-900 dark:text-white">
                                          {entry.userName}
                                        </p>
                                        {entry.userEmail && (
                                          <p className="text-[10px] text-slate-400 truncate max-w-[160px]">
                                            {entry.userEmail}
                                          </p>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                        {entry.participantRoleLabel ||
                                          (entry.role === "instructor" ? "Host / Instructor" : "Attendee")}
                                      </td>
                                      <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                        {entry.checkInTime || "—"}
                                      </td>
                                      <td className="py-2 px-3 font-mono tabular-nums">
                                        {entry.checkOutTime ? (
                                          <span className="text-slate-600 dark:text-slate-300">
                                            {entry.checkOutTime}
                                          </span>
                                        ) : entry.activeInClass ? (
                                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                            In Call
                                          </span>
                                        ) : (
                                          <span className="text-slate-400">—</span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                                        {entry.durationMinutes || 1}m
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- PARTICIPANT STATUS BANNERS ---------------- */}
          {!isOrganizer && eventType === "go_live" && waitingStatus === "waiting" && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-amber-800 dark:text-amber-300">
              <Hourglass className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold">
                  You are in the Waiting Room
                </p>
                <p className="text-[11px] mt-0.5 leading-relaxed">
                  Please stay on this page. As soon as the organizer accepts you (or accepts everyone), your live entry link will unlock automatically.
                </p>
              </div>
            </div>
          )}

          {!isOrganizer && eventType === "go_live" && waitingStatus === "rejected" && (
            <div className="flex items-start gap-3 rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-4 text-red-700 dark:text-red-300">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-xs font-semibold">
                Your request to join this session was declined by the organizer.
              </p>
            </div>
          )}

          {(attending || waitingStatus === "admitted") && eventType === "go_live" && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <p className="text-xs font-semibold">
                You have been accepted into this Go Live event.
              </p>
            </div>
          )}

          {!currentUser && eventType === "go_live" && (
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 p-4 text-xs text-slate-600 dark:text-slate-300">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Sign in to request access to this live event, or join directly using a host invite link.</span>
            </div>
          )}

          {/* ---------------- EVENT REVIEWS & SAFETY ---------------- */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                  Event Reviews ({(event.reviews || []).length})
                  {event.rating ? (
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      · {event.rating} / 5
                    </span>
                  ) : null}
                </h4>
              </div>

              {currentUser && (
                <button
                  type="button"
                  onClick={() => setReportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-xs font-semibold border border-rose-200 dark:border-rose-800/60 transition cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Report Event / Abuse</span>
                </button>
              )}
            </div>

            {(event.reviews || []).length > 0 ? (
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {(event.reviews || []).map((rev) => (
                  <div
                    key={rev.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/70 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {rev.userName}
                        </span>
                        {rev.verified && (
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                            Attended
                          </span>
                        )}
                      </div>
                      <div className="flex text-amber-400 shrink-0">
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3 h-3 ${
                              i < Math.floor(rev.rating)
                                ? "fill-amber-400 text-amber-400"
                                : "text-slate-300 dark:text-slate-600"
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    {rev.title && (
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {rev.title}
                      </p>
                    )}
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rev.comment}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No event reviews submitted yet. Attendees who join this event can leave feedback here.
              </p>
            )}

            {currentUser && (attending || waitingStatus === "admitted") && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (evReviewComment.trim().length < 5) {
                    setEvReviewFeedback({
                      type: "err",
                      text: "Please enter at least 5 characters for your review.",
                    });
                    return;
                  }
                  setEvReviewSubmitting(true);
                  setEvReviewFeedback(null);
                  try {
                    await addEventReview(event.id, {
                      rating: evReviewRating,
                      title: evReviewTitle.trim(),
                      comment: evReviewComment.trim(),
                      verified: true,
                    });
                    setEvReviewTitle("");
                    setEvReviewComment("");
                    setEvReviewFeedback({
                      type: "ok",
                      text: "Your event review has been saved.",
                    });
                  } catch (err) {
                    setEvReviewFeedback({
                      type: "err",
                      text: err instanceof Error ? err.message : "Failed to submit review.",
                    });
                  } finally {
                    setEvReviewSubmitting(false);
                  }
                }}
                className="pt-3 border-t border-slate-200 dark:border-slate-700/70 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  Rate &amp; Review This Event
                </p>
                {evReviewFeedback && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-medium border ${
                      evReviewFeedback.type === "ok"
                        ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {evReviewFeedback.text}
                  </div>
                )}
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setEvReviewRating(star)}
                      className="p-0.5 cursor-pointer"
                      aria-label={`Rate ${star} stars`}
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= evReviewRating
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300 dark:text-slate-600"
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={evReviewTitle}
                  onChange={(e) => setEvReviewTitle(e.target.value)}
                  placeholder="Summary title (optional)"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                />
                <textarea
                  rows={2}
                  required
                  value={evReviewComment}
                  onChange={(e) => setEvReviewComment(e.target.value)}
                  placeholder="Share how this event went..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={evReviewSubmitting}
                    className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                  >
                    {evReviewSubmitting ? "Submitting..." : "Post Review"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* ---------------- Footer ---------------- */}
        <div className="p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-3">

          {isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              {!eventApproved && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    setIsBusy(true);
                    await approveEvent(event.id);
                    setIsBusy(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve Event
                </button>
              )}
              {approvalStatus !== "rejected" && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    setIsBusy(true);
                    await rejectEvent(event.id);
                    setIsBusy(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Decline Event
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setIsBusy(true);
                  await deleteEvent(event.id);
                  setIsBusy(false);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer ml-auto"
              >
                Delete Event
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {!eventApproved && !isSuperAdmin ? (
              <button
                type="button"
                disabled
                className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-sm font-semibold cursor-not-allowed"
              >
                <Hourglass className="w-4 h-4" />
                {approvalStatus === "rejected"
                  ? "Event Declined by Super Admin"
                  : "Waiting for Super Admin Approval"}
              </button>
            ) : !availability.canJoinOrStart ? (
              !availability.isExpired &&
              registrationSupported &&
              registrationWindow.isOpen &&
              !isHostUser ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(getEventDetailsPath(event.id, { register: true }));
                  }}
                  className={`inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition shadow-sm cursor-pointer ${
                    isRegistered
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-[#0078d4] hover:bg-[#006cbd]"
                  }`}
                >
                  {isRegistered ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Registered — View Details
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      Register for this {formatLabel}
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  title={availability.lockReason}
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed border border-slate-200 dark:border-slate-700"
                >
                  <Lock className="w-4 h-4" />
                  {availability.isExpired ? "Event Ended (Disabled)" : availability.statusLabel}
                </button>
              )
            ) : isHostUser ? (
              <button
                type="button"
                onClick={handleEnterLiveRoom}
                className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition shadow-sm cursor-pointer"
              >
                <Video className="w-4 h-4" />
                {isLiveSessionActive ? "Enter Live Event Room" : "Start Live Event Room"}
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : eventType === "go_live" ? (
              /* ---- GO LIVE PARTICIPANT FLOW (Host-started session + Waiting Room) ---- */
              !currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("/login");
                  }}
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  Sign in to Join Event
                </button>
              ) : !isLiveSessionActive ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed"
                >
                  <Hourglass className="w-4 h-4" />
                  Waiting for Host to Start Event
                </button>
              ) : waitingStatus === "admitted" || attending ? (
                <>
                  <button
                    type="button"
                    onClick={handleEnterLiveRoom}
                    className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    Enter Live Event
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleLeave}
                    className="inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                  >
                    Leave
                  </button>
                </>
              ) : waitingStatus === "waiting" ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleLeave}
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 text-sm font-semibold transition cursor-pointer"
                >
                  <Hourglass className="w-4 h-4" />
                  Waiting for Organizer Acceptance (Leave Queue)
                </button>
              ) : waitingStatus === "rejected" ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleJoinWaitingRoom(true)}
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                >
                  <Radio className="w-4 h-4" />
                  Request Access Again
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleJoinWaitingRoom()}
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                >
                  <Radio className="w-4 h-4" />
                  Join Waiting Room
                </button>
              )
            ) : currentUser && (attending || waitingStatus === "admitted") ? (
              !isLiveSessionActive ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed"
                >
                  <Hourglass className="w-4 h-4" />
                  Waiting for Host to Start Event
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleEnterLiveRoom}
                    className="inline-flex items-center justify-center gap-2 flex-1 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    Enter Live Event
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleLeave}
                    className="inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                  >
                    Leave
                  </button>
                </>
              )
            ) : (
              /* ---- PRIVATE EVENT: Admittance via Invite Link Only ---- */
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 py-1">
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Admittance is only available through the host&apos;s invite link.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>

      {/* Embedded Reusable Live Stage for Events */}
      {isLiveStageOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col animate-in fade-in">
          <LiveKitCall
            roomName={roomSlug}
            participantName={displayName}
            userRole={isHostUser ? "instructor" : currentUser?.role || "student"}
            isHost={isHostUser}
            courseId={event.courseId}
            eventId={event.id}
            eventTitle={event.title}
            scheduledEndAtMs={(() => {
              if (availability.endCutoffAt) return availability.endCutoffAt.getTime();
              if (normaliseScheduleType(event) === "continuous_anytime") {
                const mins = resolveEventDurationMinutes(event);
                if (mins && mins > 0 && event.liveStartedAt) {
                  const startMs = new Date(event.liveStartedAt).getTime();
                  if (!Number.isNaN(startMs)) return startMs + mins * 60_000;
                }
              }
              return undefined;
            })()}
            waitingParticipants={waitingParticipants}
            onAcceptWaitingUser={async (uid) => {
              setResolvedWaitingIds((prev) => ({
                ...prev,
                [uid]: { status: "admitted", at: Date.now() + 1500 },
              }));
              setServerWaitingList((prev) => prev.filter((p) => p.userId !== uid));
              await admitServerWaitingRoom(roomSlug, uid, false, {
                eventId: event.id,
                courseId: event.courseId,
              });
              await acceptWaitingRoomUser(event.id, uid);
            }}
            onRejectWaitingUser={async (uid) => {
              setResolvedWaitingIds((prev) => ({
                ...prev,
                [uid]: { status: "rejected", at: Date.now() + 1500 },
              }));
              setServerWaitingList((prev) => prev.filter((p) => p.userId !== uid));
              await rejectServerWaitingRoom(roomSlug, uid, {
                eventId: event.id,
                courseId: event.courseId,
              });
              await rejectWaitingRoomUser(event.id, uid);
            }}
            onAcceptAllWaiting={async () => {
              const nowPlus = Date.now() + 1500;
              const resolved: Record<string, { status: "admitted"; at: number }> = {};
              waitingParticipants.forEach((wp) => {
                resolved[wp.userId] = { status: "admitted", at: nowPlus };
              });
              setResolvedWaitingIds((prev) => ({ ...prev, ...resolved }));
              setServerWaitingList([]);
              await admitServerWaitingRoom(roomSlug, undefined, true, {
                eventId: event.id,
                courseId: event.courseId,
              });
              await acceptAllWaitingRoom(event.id);
            }}
            onLeaveOnly={() => setIsLiveStageOpen(false)}
            onClose={() => {
              setIsLiveStageOpen(false);
              if (!isHostUser) {
                navigate(getEventDetailsPath(event.id));
              }
            }}
          />
        </div>
      )}

      <ReportAbuseModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        targetType="event"
        targetId={event.id}
        targetTitle={event.title}
        targetOwnerId={event.orgId || event.createdBy?.id}
        targetOwnerName={event.orgName || event.facilitatorName}
      />
    </>
  );
};

export default EventDetailsModel;

