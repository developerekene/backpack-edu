import React, { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { PhoneCall, PhoneOff, Volume2, VolumeX, Video, Building, ShieldCheck } from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { isEventLiveActive, getLiveClassRoomName, normalizeLiveRoomName } from "../../lib/liveClass";
import { endWebRtcClassroom } from "../../lib/webrtcSignaling";
import { evaluateStudentBasicCourseAccess } from "../../lib/basicEnrollment";
import { evaluateStudentHigherProgramAccess } from "../../lib/higherEnrollment";
import { doesOrgMatchId } from "../../lib/orgPermissions";
import {
  isCallInStillRinging,
  respondToLiveCallIn,
  subscribeIncomingCallIns,
  type LiveCallInRecord,
} from "../../lib/liveCallIn";
import { dispatchFeedbackPrompt } from "../../lib/testimonials";
import { useActiveLiveCall } from "../../store/ActiveLiveCallContext";
import { CustomAlert } from "./CustomAlert";

/**
 * Incoming Live Class Ringing Call Modal for Online Enrolled Students.
 * Whenever an organization or instructor starts a live class for a course that the logged-in
 * student is genuinely enrolled in (or assigned to by class/arm or program/level), this popup
 * rings out audibly and lets the student answer and join with a single click.
 */
export const IncomingLiveClassCallModal: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    courses,
    organizations,
    scheduleEvents,
    enrollmentRequests,
    orgMembers,
    endLiveClassSession,
  } = useAppContext();
  const navigate = useNavigate();
  const location = useLocation();
  const { activeCall: persistentActiveCall } = useActiveLiveCall();

  const [dismissedEventKeys, setDismissedEventKeys] = useState<Set<string>>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem("bp_dismissed_live_calls");
        if (saved) return new Set(JSON.parse(saved));
      } catch {
        /* ignore */
      }
    }
    return new Set();
  });

  const [dismissedCallInIds, setDismissedCallInIds] = useState<Set<string>>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = sessionStorage.getItem("bp_dismissed_direct_call_ins");
        if (saved) return new Set(JSON.parse(saved));
      } catch {
        /* ignore */
      }
    }
    return new Set();
  });
  const [incomingDirectCallIns, setIncomingDirectCallIns] = useState<LiveCallInRecord[]>([]);
  const [directNowMs, setDirectNowMs] = useState<number>(() => Date.now());
  const [isRespondingDirectCallIn, setIsRespondingDirectCallIn] = useState<boolean>(false);

  const [isRingMuted, setIsRingMuted] = useState<boolean>(false);
  const [confirmEndOngoingCall, setConfirmEndOngoingCall] = useState<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Subscribe to real-time directed call-ins from live call hosts & moderators (works for all user roles)
  useEffect(() => {
    if (!currentUser?.id) return;
    return subscribeIncomingCallIns(
      currentUser.id,
      currentUser.email,
      (records) => {
        setIncomingDirectCallIns(records);
        setDirectNowMs(Date.now());
      },
    );
  }, [currentUser?.id, currentUser?.email]);

  // Determine ONLY the exact courses the current user is genuinely enrolled in as a student
  const myStudentCourseIds = useMemo(() => {
    const ids = new Set<string>();
    if (!currentUser) return ids;

    const myEmail = currentUser.email?.toLowerCase().trim() || "";

    const findOrgForCourse = (courseOrgId?: string) =>
      courseOrgId
        ? organizations.find((o) => !o.isDeleted && doesOrgMatchId(o, courseOrgId))
        : undefined;

    // 1. Explicit course-level approved enrollments (for vocational / standalone / direct course enrollments)
    for (const req of enrollmentRequests) {
      const isMyReq =
        (currentUser.id && (req.userId === currentUser.id || req.studentId === currentUser.id)) ||
        (myEmail && req.userEmail?.toLowerCase().trim() === myEmail);

      if (!isMyReq || req.status !== "approved" || !req.courseId) continue;

      const course = courses.find((c) => c.id === req.courseId);
      if (!course) continue;
      const org = findOrgForCourse(course.orgId);

      // For Basic Education, enforce strict class + arm matching below so arm isolation is never bypassed
      if (org?.orgType === "basic") continue;

      ids.add(course.id);
    }

    // 2. Explicit courseIds assigned directly to the student on their orgMember record
    for (const member of orgMembers) {
      const isMe =
        (currentUser.id && (member.userId === currentUser.id || member.id === currentUser.id)) ||
        (myEmail && member.email?.toLowerCase().trim() === myEmail);

      if (isMe && member.status !== "invited" && Array.isArray(member.courseIds)) {
        for (const cid of member.courseIds) {
          const course = courses.find((c) => c.id === cid);
          if (!course) continue;
          const org = findOrgForCourse(course.orgId);
          if (org?.orgType === "basic") continue;
          ids.add(cid);
        }
      }
    }

    // 3. Basic & Higher Education: evaluate ONLY against the student's assigned class/arm or program/level
    for (const course of courses) {
      if (ids.has(course.id)) continue;
      const org = findOrgForCourse(course.orgId);
      if (!org) continue;

      if (org.orgType === "basic") {
        const access = evaluateStudentBasicCourseAccess(
          currentUser,
          course,
          org,
          orgMembers,
          enrollmentRequests,
          courses,
        );
        if (access.allowed) {
          ids.add(course.id);
        }
      } else if (org.orgType === "higher") {
        const access = evaluateStudentHigherProgramAccess(
          currentUser,
          course,
          org,
          enrollmentRequests,
        );
        if (!access.allowed) continue;

        // If the course targets a specific academic level (e.g., 100L) and the student has a recorded level,
        // only ring when the level matches (unless explicitly approved for that specific course above)
        const courseLevel = (course.higherLevel || "").trim().toLowerCase();
        if (courseLevel && access.reason === "program_enrolled") {
          const rosterStudent = (org.higherEducationConfig?.students || []).find(
            (s) =>
              s.status !== "withdrawn" &&
              (s.id === currentUser.id ||
                s.userId === currentUser.id ||
                (myEmail && (s.email || "").trim().toLowerCase() === myEmail)),
          );
          const studentLevel = (
            rosterStudent?.currentLevel ||
            access.approvedProgramRequest?.higherEntryLevel ||
            ""
          )
            .trim()
            .toLowerCase();
          if (studentLevel && studentLevel !== courseLevel) {
            continue;
          }
        }

        ids.add(course.id);
      }
    }

    return ids;
  }, [currentUser, enrollmentRequests, orgMembers, courses, organizations]);

  // Check if the user is already inside a live call viewport (expanded or floating PiP)
  const isAlreadyInLiveViewport = useMemo(() => {
    if (persistentActiveCall) return true;
    if (location.pathname.startsWith("/live")) return true;
    const params = new URLSearchParams(location.search);
    if (
      location.pathname.startsWith("/course/") &&
      (params.get("live") === "true" || params.get("joinLive") === "true")
    ) {
      return true;
    }
    return false;
  }, [persistentActiveCall, location.pathname, location.search]);

  // Check if the user is an instructor/organization with an ongoing live class they left running
  const instructorOngoingCall = useMemo(() => {
    if (!currentUser || isAlreadyInLiveViewport) return null;
    // If already on that exact course page, CourseDetails renders its own prominent Live Session Active banner
    for (const evt of scheduleEvents) {
      if (!isEventLiveActive(evt) || !evt.courseId) continue;
      if (location.pathname === `/course/${evt.courseId}`) continue;

      const course = courses.find((c) => c.id === evt.courseId);
      if (!course) continue;

      const isCourseHost =
        course.instructorId === currentUser.id ||
        course.createdBy === currentUser.id ||
        course.orgId === currentUser.id ||
        course.orgId === `org_${currentUser.id}` ||
        (Array.isArray(course.instructors) && course.instructors.includes(currentUser.id)) ||
        orgMembers.some(
          (m) =>
            m.role === "instructor" &&
            (m.userId === currentUser.id ||
              (currentUser.email && m.email?.toLowerCase() === currentUser.email.toLowerCase())) &&
            (m.courseIds?.includes(course.id) ||
              m.orgId === course.orgId ||
              `org_${m.orgId}` === course.orgId)
        );

      if (isCourseHost) {
        return { event: evt, course };
      }
    }
    return null;
  }, [currentUser, isAlreadyInLiveViewport, scheduleEvents, location.pathname, courses, orgMembers]);

  // Find any actively ringing live class event for one of the student's courses
  const incomingCall = useMemo(() => {
    if (!currentUser || isAlreadyInLiveViewport) return null;
    if (currentUser.role === "organization") return null;

    for (const evt of scheduleEvents) {
      if (!isEventLiveActive(evt) || !evt.courseId) continue;
      if (!myStudentCourseIds.has(evt.courseId)) continue;

      const course = courses.find((c) => c.id === evt.courseId);
      if (!course) continue;

      // Do not ring the instructor/creator who started the class
      if (
        course.instructorId === currentUser.id ||
        course.createdBy === currentUser.id ||
        course.orgId === currentUser.id ||
        course.orgId === `org_${currentUser.id}`
      ) {
        continue;
      }

      const callKey = `${evt.id}_${evt.updatedAt || ""}`;
      if (dismissedEventKeys.has(callKey) || dismissedEventKeys.has(evt.id)) {
        continue;
      }

      const org = organizations.find(
        (o) =>
          o.id === course.orgId ||
          `org_${o.id}` === course.orgId ||
          o.id === `org_${course.orgId}`
      );

      return {
        event: evt,
        course,
        org,
        callKey,
      };
    }

    return null;
  }, [
    currentUser,
    isAlreadyInLiveViewport,
    scheduleEvents,
    myStudentCourseIds,
    courses,
    organizations,
    dismissedEventKeys,
  ]);

  // Highest-priority incoming call: an explicit live call-in from a host or moderator
  const activeDirectCallIn = useMemo(() => {
    if (!currentUser?.id) return null;
    for (const record of incomingDirectCallIns) {
      if (!isCallInStillRinging(record, directNowMs)) continue;
      if (dismissedCallInIds.has(record.id)) continue;
      if (record.callerId === currentUser.id) continue;

      // Skip if the user is already inside this exact live room (expanded or floating PiP)
      if (isAlreadyInLiveViewport) {
        const normalizedPath = decodeURIComponent(location.pathname).toLowerCase();
        const normalizedTargetRoom = normalizeLiveRoomName(record.room, record.courseId || record.eventId).toLowerCase();
        if (
          persistentActiveCall?.canonicalRoomName.toLowerCase() === normalizedTargetRoom ||
          normalizedPath.includes(normalizedTargetRoom) ||
          (record.courseId && normalizedPath === `/course/${record.courseId.toLowerCase()}`)
        ) {
          continue;
        }
      }

      return record;
    }
    return null;
  }, [
    currentUser?.id,
    incomingDirectCallIns,
    directNowMs,
    dismissedCallInIds,
    isAlreadyInLiveViewport,
    persistentActiveCall,
    location.pathname,
  ]);

  // Live 1s countdown ticker while a directed call-in is ringing
  useEffect(() => {
    if (!activeDirectCallIn) return;
    const iv = window.setInterval(() => {
      setDirectNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(iv);
  }, [activeDirectCallIn]);

  // Synthesize a pleasant Microsoft Teams-style polyphonic incoming call ringtone using Web Audio API
  const shouldRingAudibly = Boolean(activeDirectCallIn || incomingCall);
  useEffect(() => {
    if (!shouldRingAudibly || isRingMuted) return;

    let isCancelled = false;

    const playTeamsChime = () => {
      if (isCancelled || isRingMuted) return;
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }

        // Teams-inspired warm harmonic arpeggio (D5 -> F#5 -> A5 -> D6 -> A5)
        const notes = [
          { freq: 587.33, delay: 0.0, duration: 0.35 },   // D5
          { freq: 739.99, delay: 0.18, duration: 0.35 },  // F#5
          { freq: 880.0, delay: 0.36, duration: 0.4 },    // A5
          { freq: 1174.66, delay: 0.56, duration: 0.65 }, // D6
          { freq: 880.0, delay: 0.95, duration: 0.55 },   // A5
        ];

        const now = ctx.currentTime;
        for (const n of notes) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(n.freq, now + n.delay);

          gain.gain.setValueAtTime(0.0001, now + n.delay);
          gain.gain.exponentialRampToValueAtTime(0.14, now + n.delay + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.duration);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now + n.delay);
          osc.stop(now + n.delay + n.duration + 0.05);
        }
      } catch {
        // Browser may require gesture before audio playback
      }
    };

    // Play immediately and repeat every 2.8 seconds while ringing
    playTeamsChime();
    const interval = setInterval(playTeamsChime, 2800);

    // Unlock audio context if the user moves/clicks anywhere while ringing
    const unlockOnGesture = () => {
      if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
    };
    window.addEventListener("pointerdown", unlockOnGesture, { passive: true });
    window.addEventListener("keydown", unlockOnGesture, { passive: true });

    return () => {
      isCancelled = true;
      clearInterval(interval);
      window.removeEventListener("pointerdown", unlockOnGesture);
      window.removeEventListener("keydown", unlockOnGesture);
    };
  }, [shouldRingAudibly, isRingMuted]);

  const markDirectCallInHandled = (callInId: string) => {
    setDismissedCallInIds((prev) => {
      const next = new Set(prev);
      next.add(callInId);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem(
            "bp_dismissed_direct_call_ins",
            JSON.stringify(Array.from(next).slice(-40)),
          );
        } catch {
          /* ignore */
        }
      }
      return next;
    });
    setIncomingDirectCallIns((prev) => prev.filter((item) => item.id !== callInId));
  };

  const markCallHandled = (eventId: string, callKey: string) => {
    setDismissedEventKeys((prev) => {
      const next = new Set(prev);
      next.add(eventId);
      next.add(callKey);
      if (typeof window !== "undefined") {
        try {
          sessionStorage.setItem(
            "bp_dismissed_live_calls",
            JSON.stringify(Array.from(next))
          );
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  };

  if (activeDirectCallIn) {
    const remainingSecs = Math.max(
      0,
      Math.ceil((activeDirectCallIn.expiresAt - directNowMs) / 1000),
    );
    const callerRoleLabel =
      activeDirectCallIn.callerRole === "moderator" ? "Moderator" : "Host";

    const handleAcceptDirectCallIn = async () => {
      if (isRespondingDirectCallIn) return;
      setIsRespondingDirectCallIn(true);
      const targetCall = activeDirectCallIn;
      markDirectCallInHandled(targetCall.id);
      try {
        await respondToLiveCallIn({
          callInId: targetCall.id,
          roomName: targetCall.room,
          courseId: targetCall.courseId,
          eventId: targetCall.eventId,
          status: "accepted",
        });
      } finally {
        setIsRespondingDirectCallIn(false);
        navigate(targetCall.joinUrl);
      }
    };

    const handleDeclineDirectCallIn = async () => {
      if (isRespondingDirectCallIn) return;
      setIsRespondingDirectCallIn(true);
      const targetCall = activeDirectCallIn;
      markDirectCallInHandled(targetCall.id);
      try {
        await respondToLiveCallIn({
          callInId: targetCall.id,
          roomName: targetCall.room,
          courseId: targetCall.courseId,
          eventId: targetCall.eventId,
          status: "declined",
        });
      } finally {
        setIsRespondingDirectCallIn(false);
      }
    };

    return (
      <div className="fixed top-4 right-4 z-[10010] max-w-sm w-[calc(100vw-2rem)] animate-in slide-in-from-top-5 fade-in duration-300">
        <div className="bg-slate-950/98 backdrop-blur-xl border-2 border-emerald-500/80 rounded-3xl p-5 shadow-[0_20px_60px_rgba(16,185,129,0.35)] text-white relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-36 h-36 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none animate-pulse" />

          {/* Header Status Bar */}
          <div className="flex items-center justify-between mb-3.5 relative z-10">
            <div className="flex items-center space-x-2">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
              </span>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                Live Call Invitation
              </span>
              <span className="text-[11px] font-mono font-bold tabular-nums text-slate-400">
                · {remainingSecs}s
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsRingMuted((prev) => !prev)}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
              title={isRingMuted ? "Unmute ringtone" : "Mute ringtone"}
            >
              {isRingMuted ? (
                <VolumeX className="w-4 h-4 text-amber-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400 animate-bounce" />
              )}
            </button>
          </div>

          {/* Caller & Session Info */}
          <div className="flex items-start space-x-3.5 mb-4 relative z-10">
            <div className="relative shrink-0">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center font-black text-xl text-white shadow-lg ring-4 ring-emerald-500/30">
                {(activeDirectCallIn.callerName || "H").charAt(0).toUpperCase()}
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-slate-900 border-2 border-emerald-400 flex items-center justify-center">
                <Video className="w-3 h-3 text-emerald-400" />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-emerald-300 truncate">
                  {activeDirectCallIn.callerName}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300 bg-slate-800 border border-slate-700 px-1.5 py-0.5 rounded">
                  <ShieldCheck className="w-2.5 h-2.5 text-emerald-400" />
                  {callerRoleLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                is calling you into
              </p>
              <h4 className="font-extrabold text-sm sm:text-base text-white truncate mt-0.5">
                {activeDirectCallIn.sessionTitle}
              </h4>
              {activeDirectCallIn.note && (
                <p className="text-xs text-slate-300 bg-slate-900/90 border border-slate-800 rounded-xl px-2.5 py-1.5 mt-2 line-clamp-2">
                  &ldquo;{activeDirectCallIn.note}&rdquo;
                </p>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 relative z-10">
            <button
              type="button"
              onClick={handleDeclineDirectCallIn}
              disabled={isRespondingDirectCallIn}
              className="px-4 py-2.5 rounded-2xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 font-bold text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Decline</span>
            </button>

            <button
              type="button"
              onClick={handleAcceptDirectCallIn}
              disabled={isRespondingDirectCallIn}
              className="flex-1 py-2.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm transition shadow-lg shadow-emerald-500/25 flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              <PhoneCall className="w-4 h-4 fill-current" />
              <span>Answer &amp; Join</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!incomingCall && instructorOngoingCall) {
    const { event, course } = instructorOngoingCall;
    const roomName = normalizeLiveRoomName(getLiveClassRoomName(event, course.id), course.id);

    const handleRejoinOngoingCall = () => {
      navigate(`/course/${course.id}?live=true&eventId=${encodeURIComponent(event.id)}`);
    };

    const handleEndOngoingCallForAll = async () => {
      await endWebRtcClassroom(roomName, currentUser?.id || "instructor").catch(() => {});
      if (endLiveClassSession) {
        await endLiveClassSession(course.id, event.id).catch(() => {});
      }
      dispatchFeedbackPrompt({
        kind: "platform_testimonial",
        context: "class_ended",
        sessionTitle: course.title,
      });
    };

    return (
      <>
        <div className="fixed top-4 right-4 z-[10000] max-w-sm w-[calc(100vw-2rem)] animate-in slide-in-from-top-5 fade-in duration-300">
          <div className="bg-slate-900/98 backdrop-blur-xl border border-rose-500/70 rounded-3xl p-4 shadow-2xl text-white">
            <div className="flex items-center space-x-2 mb-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
              </span>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
                Live Call Still Going On
              </span>
            </div>

            <h4 className="font-bold text-sm text-white truncate">{course.title}</h4>
            <p className="text-[11px] text-slate-400 mt-0.5 mb-3.5">
              Participants are still in this live call. You can go back to rejoin or end the call for everyone.
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmEndOngoingCall(true)}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>End Call</span>
              </button>

              <button
                type="button"
                onClick={handleRejoinOngoingCall}
                className="flex-1 py-2 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Go Back to Call</span>
              </button>
            </div>
          </div>
        </div>

        <CustomAlert
          isOpen={confirmEndOngoingCall}
          title="End Live Call for Everyone?"
          message={`Participants are still in "${course.title}". Ending this call will immediately disconnect everyone and close the session.`}
          confirmText="End Call for All"
          cancelText="Cancel"
          type="warning"
          onConfirm={async () => {
            setConfirmEndOngoingCall(false);
            await handleEndOngoingCallForAll();
          }}
          onCancel={() => setConfirmEndOngoingCall(false)}
        />
      </>
    );
  }

  if (!incomingCall) return null;

  const { event, course, org, callKey } = incomingCall;

  const handleAnswerCall = () => {
    markCallHandled(event.id, callKey);
    navigate(`/course/${course.id}?live=true&eventId=${encodeURIComponent(event.id)}`);
  };

  const handleDeclineCall = () => {
    markCallHandled(event.id, callKey);
  };

  return (
    <div className="fixed top-4 right-4 z-[10000] max-w-sm w-[calc(100vw-2rem)] animate-in slide-in-from-top-5 fade-in duration-300">
      <div className="bg-slate-900/98 backdrop-blur-xl border-2 border-indigo-500/80 rounded-3xl p-5 shadow-[0_20px_60px_rgba(79,70,229,0.45)] text-white relative overflow-hidden">
        {/* Ambient pulsing glow background */}
        <div className="absolute -top-12 -right-12 w-36 h-36 bg-indigo-500/20 rounded-full blur-2xl pointer-events-none animate-pulse" />

        {/* Header Status Bar */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
            </span>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
              Incoming Live Class Call...
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsRingMuted((prev) => !prev)}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
            title={isRingMuted ? "Unmute ringtone" : "Mute ringtone"}
          >
            {isRingMuted ? (
              <VolumeX className="w-4 h-4 text-amber-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-indigo-400 animate-bounce" />
            )}
          </button>
        </div>

        {/* Caller / Course Info */}
        <div className="flex items-center space-x-3.5 mb-5">
          <div className="relative shrink-0">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center font-black text-xl text-white shadow-lg ring-4 ring-indigo-500/30 animate-pulse">
              {course.title.charAt(0).toUpperCase()}
            </div>
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-slate-900 flex items-center justify-center">
              <Video className="w-3 h-3 text-slate-950" />
            </div>
          </div>

          <div className="min-w-0 flex-1">
            <h4 className="font-extrabold text-sm sm:text-base text-white truncate">
              {course.title}
            </h4>
            <p className="text-xs text-indigo-300 font-semibold truncate mt-0.5">
              {course.instructorName || org?.name || "Course Instructor"} started a live class
            </p>
            {org && (
              <div className="flex items-center text-[11px] text-slate-400 mt-1 truncate">
                <Building className="w-3 h-3 mr-1 shrink-0 text-slate-500" />
                <span className="truncate">{org.name}</span>
              </div>
            )}
          </div>
        </div>

        {/* Call Action Buttons (Teams / Meet Style) */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleDeclineCall}
            className="px-4 py-2.5 rounded-2xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 font-bold text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Dismiss</span>
          </button>

          <button
            type="button"
            onClick={handleAnswerCall}
            className="flex-1 py-2.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm transition shadow-lg shadow-emerald-500/25 flex items-center justify-center space-x-2 cursor-pointer animate-pulse"
          >
            <PhoneCall className="w-4 h-4 fill-current" />
            <span>Join Live Class</span>
          </button>
        </div>
      </div>
    </div>
  );
};
