import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Globe,
  GraduationCap,
  Hourglass,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Radio,
  Share2,
  Shield,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  XCircle,
} from "lucide-react";
import { EMAIL_REGEX, useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import type { AttendanceRecord } from "../../types";
import { normalizeLiveRoomName } from "../../lib/liveClass";
import { resolveAttendanceSessionState } from "../../lib/attendanceSessionStatus";
import {
  admitServerWaitingRoom,
  fetchServerWaitingRoom,
  markWebRtcRoomActive,
  rejectServerWaitingRoom,
  requestServerWaitingRoom,
} from "../../lib/webrtcSignaling";
import type { EventWaitingParticipant } from "../../types";
import {
  courseTypeLabel,
  EVENT_FORMAT_LABELS,
  getEventBannerClasses,
  getEventDetailsUrl,
  normaliseEventFormat,
  normaliseEventType,
  supportsEventRegistration,
} from "../../lib/eventMeta";
import {
  evaluateEventAvailability,
  evaluateEventRegistrationWindow,
  formatDateTimeCompact,
  formatEventCalendarBadge,
  formatEventScheduleSummary,
  formatEventTimeRangeLabel,
  isEventDateToday,
} from "../../lib/eventSchedule";
import { isEventOrganizer } from "../../lib/eventEligibility";
import {
  getEventApprovalStatus,
  isEventApproved,
  isSuperAdminUser,
} from "../../lib/approval";
import { EventCreation } from "../components/EventCreation";
import { CustomAlert } from "../components/CustomAlert";
import { ReportAbuseModal } from "../components/ReportAbuseModal";
import { PrivateEventInvitePanel } from "../components/PrivateEventInvitePanel";
import Footer from "../components/Footer";

interface EventDetailsPageProps {
  autoOpenRegister?: boolean;
}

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
  <div className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-700/60 bg-white dark:bg-slate-800/60 p-4">
    <span className="shrink-0 w-9 h-9 rounded-xl bg-[#d6e9f8]/60 dark:bg-[#0078d4]/15 border border-[#0078d4]/20 dark:border-[#0078d4]/30 flex items-center justify-center text-[#0078d4] dark:text-[#04a4ec]">
      <Icon className="w-4 h-4" />
    </span>
    <div className="min-w-0">
      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p
        className={`mt-0.5 text-sm font-semibold text-slate-900 dark:text-white wrap-break-word ${
          mono ? "font-mono text-xs sm:text-[13px] tabular-nums" : ""
        }`}
      >
        {value}
      </p>
    </div>
  </div>
);

export const EventDetailsPage: React.FC<EventDetailsPageProps> = ({
  autoOpenRegister = false,
}) => {
  const { eventId } = useParams<{ eventId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const { currentUser, signup, login } = useAuth();
  const {
    organizations,
    attendanceRecords,
    deleteAttendanceRecord,
    refreshData,
    isLoadingApp,
  } = useAppContext();
  const {
    events,
    isAttending,
    removeAttendance,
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
    registerForEvent,
    unregisterFromEvent,
    isRegisteredForEvent,
    getRegisteredUsers,
    getRegistrationCount,
  } = useEventContext();

  const decodedEventId = eventId ? decodeURIComponent(eventId) : "";
  const isRegisterIntent =
    autoOpenRegister || searchParams.get("register") === "1";

  const [hydrationDone, setHydrationDone] = useState(false);
  const event = useMemo(
    () => events.find((e) => e.id === decodedEventId),
    [events, decodedEventId],
  );

  // Hydrate events from Firestore when landing directly on a shared /events/:eventId URL
  useEffect(() => {
    if (event) return;
    let active = true;
    refreshData()
      .catch(() => {})
      .finally(() => {
        if (active) setHydrationDone(true);
      });
    const timer = window.setTimeout(() => {
      if (active) setHydrationDone(true);
    }, 3500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [decodedEventId, event, refreshData]);

  const [isBusy, setIsBusy] = useState(false);
  const [removingPersonKey, setRemovingPersonKey] = useState<string | null>(
    null,
  );
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    null,
  );
  const [serverRoomActive, setServerRoomActive] = useState(false);
  const [serverRoomEnded, setServerRoomEnded] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Share link feedback
  const [copiedEventLink, setCopiedEventLink] = useState(false);
  const [copiedRegisterLink, setCopiedRegisterLink] = useState(false);

  // Pre-event registration & in-place signup/login (mirrors LiveRoomPage flow)
  const [showAuthPrompt, setShowAuthPrompt] = useState<boolean>(false);
  const effectiveShowAuthPrompt = showAuthPrompt || isRegisterIntent;
  const [authMode, setAuthMode] = useState<"signup" | "login">("signup");
  const [authRole, setAuthRole] = useState<"student" | "instructor">("student");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [registrationFeedback, setRegistrationFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [registrationBusy, setRegistrationBusy] = useState(false);
  const registrationPanelRef = useRef<HTMLDivElement>(null);

  // Reviews state
  const [evReviewRating, setEvReviewRating] = useState(5);
  const [evReviewTitle, setEvReviewTitle] = useState("");
  const [evReviewComment, setEvReviewComment] = useState("");
  const [evReviewSubmitting, setEvReviewSubmitting] = useState(false);
  const [evReviewFeedback, setEvReviewFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (isRegisterIntent) {
      const t = window.setTimeout(() => {
        registrationPanelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [isRegisterIntent, event?.id]);

  const roomSlug = event
    ? normalizeLiveRoomName(event.roomName || `evt-${event.id}`)
    : "";

  const [serverWaitingList, setServerWaitingList] = useState<
    EventWaitingParticipant[]
  >([]);
  const [serverAdmittedLocally, setServerAdmittedLocally] = useState(false);
  const [serverRejectedLocally, setServerRejectedLocally] = useState(false);
  const [resolvedWaitingIds, setResolvedWaitingIds] = useState<
    Record<string, { status: "admitted" | "rejected"; at: number }>
  >({});

  const isHostForSync = Boolean(
    event &&
      (isEventOrganizer(event, currentUser, organizations) ||
        isSuperAdminUser(currentUser)),
  );
  const mySyncUserId = currentUser?.id;
  const syncEventId = event?.id;
  const syncCourseId = event?.courseId;
  const syncSessionId = event?.liveSessionId;

  // Real-time room status & waiting room SSE subscription
  useEffect(() => {
    if (!syncEventId || !roomSlug) return;
    let active = true;

    const qs = new URLSearchParams({
      room: roomSlug,
      eventId: syncEventId,
    });
    if (syncCourseId) qs.set("courseId", syncCourseId);

    fetch(`/api/webrtc/room-status?${qs.toString()}`)
      .then((res) => {
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (!res.ok || ct.includes("text/html")) return null;
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setServerRoomActive(data.status === "active");
        setServerRoomEnded(data.status === "ended");
      })
      .catch(() => {});

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      const esQs = new URLSearchParams({
        room: roomSlug,
        userId: `evt_page_${Math.random().toString(36).slice(2, 8)}`,
        watcherOnly: "1",
        role: isHostForSync ? "instructor" : "student",
        isHost: isHostForSync ? "1" : "0",
        eventId: syncEventId,
      });
      if (syncCourseId) esQs.set("courseId", syncCourseId);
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
            setServerRoomActive(msg.roomStatus === "active");
            setServerRoomEnded(msg.roomStatus === "ended");
            if (Array.isArray(msg.waiting)) {
              setServerWaitingList(
                msg.waiting.map((w) => ({
                  userId: w.userId,
                  name: w.name,
                  email: w.email,
                  role: (w.isGuestSpeaker
                    ? "guest_speaker"
                    : w.role || "guest") as EventWaitingParticipant["role"],
                  isGuestSpeaker: Boolean(w.isGuestSpeaker),
                  sessionId: syncSessionId,
                  requestedAt: w.requestedAt
                    ? new Date(w.requestedAt).toISOString()
                    : new Date().toISOString(),
                  status: "waiting",
                })),
              );
            }
          } else if (msg.type === "room-status") {
            setServerRoomActive(msg.status === "active");
            setServerRoomEnded(msg.status === "ended");
          } else if (msg.type === "room-ended") {
            setServerRoomActive(false);
            setServerRoomEnded(true);
          } else if (
            msg.type === "waiting-room-updated" &&
            Array.isArray(msg.waiting)
          ) {
            setServerWaitingList(
              msg.waiting.map((w) => ({
                userId: w.userId,
                name: w.name,
                email: w.email,
                role: (w.isGuestSpeaker
                  ? "guest_speaker"
                  : w.role || "guest") as EventWaitingParticipant["role"],
                isGuestSpeaker: Boolean(w.isGuestSpeaker),
                sessionId: syncSessionId,
                requestedAt: w.requestedAt
                  ? new Date(w.requestedAt).toISOString()
                  : new Date().toISOString(),
                status: "waiting",
              })),
            );
          } else if (msg.type === "waiting-room-admitted") {
            const admittedIds = Array.isArray(msg.admittedUserIds)
              ? msg.admittedUserIds
              : [];
            if (
              msg.all ||
              (mySyncUserId &&
                (msg.userId === mySyncUserId ||
                  admittedIds.includes(mySyncUserId)))
            ) {
              setServerAdmittedLocally(true);
              setServerRejectedLocally(false);
              setServerRoomActive(true);
            }
            if (msg.all) {
              setServerWaitingList([]);
            } else if (msg.userId || admittedIds.length > 0) {
              const removeSet = new Set<string>([
                ...admittedIds,
                ...(msg.userId ? [msg.userId] : []),
              ]);
              setServerWaitingList((prev) =>
                prev.filter((p) => !removeSet.has(p.userId)),
              );
            }
          } else if (msg.type === "waiting-room-rejected") {
            if (mySyncUserId && msg.userId === mySyncUserId) {
              setServerAdmittedLocally(false);
              setServerRejectedLocally(true);
            }
            if (msg.userId) {
              setServerWaitingList((prev) =>
                prev.filter((p) => p.userId !== msg.userId),
              );
            }
          }
        } catch {
          /* ignore */
        }
      };
    }

    const syncServerWaiting = () => {
      fetchServerWaitingRoom(roomSlug, {
        eventId: syncEventId,
        courseId: syncCourseId,
      })
        .then((res) => {
          if (!active) return;
          if (Array.isArray(res?.waiting)) {
            setServerWaitingList(
              res.waiting.map((w) => ({
                userId: w.userId,
                name: w.name,
                email: w.email,
                role: (w.isGuestSpeaker
                  ? "guest_speaker"
                  : w.role || "guest") as EventWaitingParticipant["role"],
                isGuestSpeaker: Boolean(w.isGuestSpeaker),
                sessionId: syncSessionId,
                requestedAt: w.requestedAt
                  ? new Date(w.requestedAt).toISOString()
                  : new Date().toISOString(),
                status: "waiting",
              })),
            );
          }
          if (mySyncUserId && Array.isArray(res?.all)) {
            const mine = res.all.find((entry) => entry.userId === mySyncUserId);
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
  }, [
    roomSlug,
    syncEventId,
    syncCourseId,
    syncSessionId,
    isHostForSync,
    mySyncUserId,
  ]);

  const eventAttendanceSessions = useMemo(() => {
    if (!event) return [];
    return attendanceRecords
      .filter(
        (r) =>
          r.eventId === event.id ||
          r.courseId === event.id ||
          (roomSlug && r.roomName === roomSlug) ||
          (roomSlug && r.location?.includes(roomSlug)),
      )
      .sort((a, b) => (b.startMs || 0) - (a.startMs || 0));
  }, [attendanceRecords, event, roomSlug]);

  const uniqueLiveAttendeesCount = useMemo(() => {
    const ids = new Set<string>();
    eventAttendanceSessions.forEach((sess) => {
      (sess.entries || []).forEach((e) => {
        if (e.userId) ids.add(e.userId);
      });
    });
    return ids.size;
  }, [eventAttendanceSessions]);

  const copyToClipboard = async (
    value: string,
    which: "event" | "register",
  ) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (which === "event") {
        setCopiedEventLink(true);
        window.setTimeout(() => setCopiedEventLink(false), 2200);
      } else {
        setCopiedRegisterLink(true);
        window.setTimeout(() => setCopiedRegisterLink(false), 2200);
      }
    } catch {
      /* ignore */
    }
  };

  if (!event && (!hydrationDone || isLoadingApp)) {
    return (
      <div className="w-full py-16 flex flex-col items-center justify-center gap-3 text-center">
        <div className="w-11 h-11 rounded-full border-4 border-[#0078d4]/20 border-t-[#0078d4] animate-spin" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Loading event details...
        </p>
      </div>
    );
  }

  if (!event) {
    return (
      <div className="w-full py-12 flex flex-col items-center justify-center">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#d6e9f8]/60 dark:bg-[#0f2231] border border-[#0078d4]/20 flex items-center justify-center mx-auto text-[#0078d4] dark:text-[#04a4ec]">
            <CalendarDays className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-heading text-slate-900 dark:text-white">
            Event Not Found
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            This event link may have expired, been removed by its organiser, or
            is no longer available.
          </p>
          <div className="pt-2">
            <Link
              to="/events"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Browse All Events</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const eventType = normaliseEventType(event);
  const formatLabel = EVENT_FORMAT_LABELS[normaliseEventFormat(event.category)];
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isOrganizer = isEventOrganizer(event, currentUser, organizations);
  const isHostUser = isOrganizer || isSuperAdmin;
  const eventApproved = isEventApproved(event);
  const approvalStatus = getEventApprovalStatus(event);

  const activeParticipantId = currentUser?.id;
  const attending = Boolean(
    activeParticipantId && isAttending(event.id, activeParticipantId),
  );
  const attendanceCount = getAttendanceCount(event.id);
  const waitingStatus = serverAdmittedLocally
    ? "admitted"
    : serverRejectedLocally
      ? "rejected"
      : getWaitingRoomStatus(event.id, activeParticipantId);
  const firestoreWaitingParticipants = getWaitingParticipants(event.id);
  const waitingParticipants = (() => {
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
        map.set(
          sw.userId,
          existing ? { ...existing, ...sw, name: sw.name || existing.name } : sw,
        );
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        new Date(a.requestedAt || 0).getTime() -
        new Date(b.requestedAt || 0).getTime(),
    );
  })();

  const nowDate = new Date(nowMs);
  const availability = evaluateEventAvailability(event, nowDate);
  const dateBadge = formatEventCalendarBadge(event);

  const registrationSupported = supportsEventRegistration(event);
  const registrationWindow = evaluateEventRegistrationWindow(event, nowDate);
  const registeredUsers = getRegisteredUsers(event.id);
  const registrationCount = getRegistrationCount(event.id);
  const isRegistered = Boolean(
    activeParticipantId && isRegisteredForEvent(event.id, activeParticipantId),
  );

  const admittedPeople = (() => {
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
  })();
  const myRegistrationRecord = activeParticipantId
    ? registeredUsers.find((r) => r.userId === activeParticipantId)
    : undefined;

  const shareableEventUrl = getEventDetailsUrl(event.id);
  const shareableRegisterUrl = getEventDetailsUrl(event.id, { register: true });

  const isLiveSessionActive =
    Boolean(event.liveSessionActive) || (!serverRoomEnded && serverRoomActive);

  const displayName = currentUser?.name || "Participant";

  const courseLabel =
    eventType === "go_live"
      ? "Open Access (Waiting Room)"
      : event.courseTitle ||
        (event.privateAudience === "org_affiliates"
          ? `All Organisation Affiliates (${event.orgName || event.createdBy?.name || "Organisation"})`
          : event.courseType
            ? `${courseTypeLabel(event.courseType)} members`
            : "Anyone Invited (Direct Invite or Invite Link)");

  /* ---- Actions ---- */

  const handleEnterLiveRoom = async () => {
    if (!availability.canJoinOrStart) return;
    if (!isHostUser && !isLiveSessionActive) return;

    if (isHostUser) {
      await startEventLiveSession(event.id).catch(() => {});
      await markWebRtcRoomActive(roomSlug, {
        eventId: event.id,
        courseId: event.courseId,
        isHost: true,
        role: "host",
      }).catch(() => {});
    }
    const params = new URLSearchParams();
    params.set("eventId", event.id);
    params.set("name", displayName);
    if (event.courseId) {
      params.set("courseId", event.courseId);
    }
    navigate(`/live/${roomSlug}?${params.toString()}`);
  };

  const navigateToWaitingRoomScreen = () => {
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
      navigate(buildLoginRedirectUrl());
      return;
    }

    const shouldForce = Boolean(
      forceOverride || waitingStatus === "rejected",
    );

    setIsBusy(true);
    setServerAdmittedLocally(false);
    setServerRejectedLocally(false);
    const waitingRole =
      currentUser.role === "instructor" ||
      currentUser.role === "org_admin" ||
      currentUser.role === "organization"
        ? "instructor"
        : "student";
    void requestServerWaitingRoom(
      roomSlug,
      {
        userId: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        role: waitingRole,
        forceRequest: shouldForce,
      },
      { eventId: event.id, courseId: event.courseId },
    );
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
    navigateToWaitingRoomScreen();
  };

  const handleLeave = async () => {
    if (!activeParticipantId) return;
    setIsBusy(true);
    setServerAdmittedLocally(false);
    setServerRejectedLocally(false);
    await leaveWaitingRoom(event.id, activeParticipantId);
    setIsBusy(false);
  };

  const handleRegisterSignedIn = async () => {
    if (!currentUser) {
      setShowAuthPrompt(true);
      return;
    }
    setRegistrationBusy(true);
    setRegistrationFeedback(null);
    const res = await registerForEvent(event.id, {
      id: currentUser.id,
      name: currentUser.name,
      email: currentUser.email,
      role: currentUser.role,
    });
    setRegistrationBusy(false);
    if (res.ok) {
      setRegistrationFeedback({
        type: "ok",
        text: `You are registered for "${event.title}".`,
      });
    } else {
      setRegistrationFeedback({
        type: "err",
        text: res.reason || "Could not complete registration.",
      });
    }
  };

  const handleCancelRegistration = async () => {
    if (!currentUser) return;
    setRegistrationBusy(true);
    setRegistrationFeedback(null);
    await unregisterFromEvent(event.id, currentUser.id);
    setRegistrationBusy(false);
    setRegistrationFeedback({
      type: "ok",
      text: "Your registration has been cancelled.",
    });
  };

  const handleInlineAuthAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setRegistrationFeedback(null);

    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setAuthError("Please enter a valid email address (e.g. name@domain.com).");
      return;
    }

    if (authMode === "signup") {
      if (!authName.trim()) {
        setAuthError("Please enter your full name.");
        return;
      }
      if (authPassword.length < 6) {
        setAuthError("Password must be at least 6 characters long.");
        return;
      }
    } else if (!authPassword) {
      setAuthError("Please enter your password.");
      return;
    }

    setAuthSubmitting(true);
    try {
      const authRes =
        authMode === "signup"
          ? await signup(authName.trim(), cleanEmail, authPassword, authRole)
          : await login(cleanEmail, authPassword);

      const resolvedName =
        authMode === "signup"
          ? authName.trim()
          : authRes.user.displayName || cleanEmail.split("@")[0] || "Participant";

      const regRes = await registerForEvent(event.id, {
        id: authRes.user.uid,
        name: resolvedName,
        email: cleanEmail,
        role: authRes.role,
      });

      if (regRes.ok) {
        setRegistrationFeedback({
          type: "ok",
          text:
            authMode === "signup"
              ? `Account created and you are now registered for "${event.title}".`
              : `Signed in and registered for "${event.title}".`,
        });
        setShowAuthPrompt(false);
      } else {
        setRegistrationFeedback({
          type: "err",
          text: regRes.reason || "Signed in, but registration could not be completed.",
        });
      }
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Authentication failed.";
      if (msg.includes("email-already-in-use")) {
        setAuthError(
          "This email is already registered. Switch to Log In to continue.",
        );
      } else if (msg.includes("weak-password")) {
        setAuthError("Password should be at least 6 characters.");
      } else if (
        msg.includes("wrong-password") ||
        msg.includes("invalid-credential") ||
        msg.includes("user-not-found")
      ) {
        setAuthError(
          "Incorrect email or password. Please check and try again.",
        );
      } else if (msg.includes("invalid-email")) {
        setAuthError("Please enter a valid email address.");
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleExportRegisteredCsv = () => {
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? "");
      return `"${s.replace(/"/g, '""')}"`;
    };
    const headers = [
      "Event Title",
      "Format",
      "Participant Name",
      "Email",
      "Role",
      "Registered At",
    ];
    const rows = [headers.map(escapeCsv).join(",")];
    registeredUsers.forEach((reg) => {
      rows.push(
        [
          event.title,
          formatLabel,
          reg.name,
          reg.email || "—",
          reg.role || "student",
          reg.registeredAt
            ? new Date(reg.registeredAt).toLocaleString()
            : "—",
        ]
          .map(escapeCsv)
          .join(","),
      );
    });
    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${roomSlug || event.id}_registrations.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportEventAttendanceCsv = (
    targetSessions?: AttendanceRecord[],
    filenameSuffix?: string,
  ) => {
    const sessionsToExport =
      targetSessions && targetSessions.length > 0
        ? targetSessions
        : eventAttendanceSessions;
    const escapeCsv = (val: unknown) => {
      const raw = String(val ?? "");
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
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
    sessionsToExport.forEach((sess, sIdx) => {
      const idxInAll = eventAttendanceSessions.findIndex((x) => x.id === sess.id);
      const resolvedIdx = idxInAll >= 0 ? idxInAll : sIdx;
      const resolvedState = resolveAttendanceSessionState(sess, {
        isRoomCurrentlyLive: isLiveSessionActive,
        hasNewerSession: resolvedIdx > 0,
        fallbackEndIso: resolvedIdx === 0 ? event.liveEndedAt : undefined,
      });
      const entries = sess.entries || [];
      if (entries.length === 0) {
        rows.push(
          [
            event.title,
            sess.date,
            sess.sessionTitle || event.title,
            resolvedState.effectiveStatus,
            "—",
            "—",
            "—",
            "—",
            sess.startTime || "—",
            resolvedState.resolvedEndTime || sess.endTime || "—",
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
              resolvedState.effectiveStatus,
              entry.userName,
              entry.userEmail || "—",
              entry.participantRoleLabel || entry.role,
              entry.status,
              entry.checkInTime || "—",
              entry.checkOutTime ||
                (resolvedState.isLive && entry.activeInClass
                  ? "In Call"
                  : resolvedState.resolvedEndTime || "—"),
              entry.durationMinutes || 0,
            ]
              .map(escapeCsv)
              .join(","),
          );
        });
      }
    });
    const blob = new Blob([rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const suffixPart = filenameSuffix
      ? `_${filenameSuffix.replace(/[^a-zA-Z0-9_-]+/g, "_")}`
      : "";
    link.download = `${roomSlug || event.id}${suffixPart}_attendance.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full text-slate-900 dark:text-slate-100 flex flex-col pb-16">
      {/* Top Breadcrumb & Share Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <Link
          to="/events"
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Events</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyToClipboard(shareableEventUrl, "event")}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#0078d4] text-slate-700 dark:text-slate-200 hover:text-[#0078d4] dark:hover:text-[#04a4ec] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
          >
            {copiedEventLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400">
                  Event Link Copied
                </span>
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
              onClick={() =>
                void copyToClipboard(shareableRegisterUrl, "register")
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0078d4]/10 hover:bg-[#0078d4]/15 border border-[#0078d4]/25 text-[#0078d4] dark:text-[#04a4ec] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              {copiedRegisterLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Registration Link Copied
                  </span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copy Registration Link</span>
                </>
              )}
            </button>
          )}

          {isOrganizer && (
            <div className="flex items-center gap-1.5 sm:pl-2 sm:border-l border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#0078d4] hover:text-[#0078d4] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Hero Header Card */}
      <div className="mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div
          className={`h-1.5 w-full bg-gradient-to-r ${
            eventType === "go_live"
              ? "from-[#0078d4] via-[#04a4ec] to-[#0078d4]"
              : "from-emerald-600 via-teal-500 to-emerald-600"
          }`}
        />

        {event.bannerUrl &&
          !bannerFailed &&
          (() => {
            const bannerStyle = getEventBannerClasses(
              event.bannerSize,
              "detail",
            );
            return (
              <div
                className={`relative w-full overflow-hidden bg-slate-900 border-b border-slate-200 dark:border-slate-800 ${bannerStyle.container}`}
              >
                <img
                  src={event.bannerUrl}
                  alt={event.title}
                  referrerPolicy="no-referrer"
                  onError={() => setBannerFailed(true)}
                  className={bannerStyle.image}
                />
              </div>
            );
          })()}

        <div className="p-4 sm:p-8 flex flex-col md:flex-row md:items-start justify-between gap-4 sm:gap-6">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            <div className="shrink-0 w-16 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden text-center shadow-2xs">
              <div className="bg-[#0078d4] text-white text-[11px] font-heading font-extrabold uppercase tracking-wider py-1">
                {dateBadge.top}
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/80 py-1.5">
                <p className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white leading-tight tabular-nums">
                  {dateBadge.main}
                </p>
                <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  {dateBadge.bottom}
                </p>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span
                  className={
                    eventType === "go_live"
                      ? "text-[#0078d4] dark:text-[#04a4ec]"
                      : "text-emerald-700 dark:text-emerald-400"
                  }
                >
                  {eventType === "go_live" ? "Go Live" : "Private"}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatLabel}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    availability.isExpired
                      ? "text-rose-600 dark:text-rose-400"
                      : availability.isWithinPreStartWindow
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-600 dark:text-slate-300"
                  }
                >
                  {availability.isExpired
                    ? "Ended"
                    : isEventDateToday(event)
                      ? "Today"
                      : availability.statusLabel}
                </span>
                {registrationSupported && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-800 dark:text-slate-200 tabular-nums">
                      {registrationCount} registered
                    </span>
                  </>
                )}
              </div>

              <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight leading-snug text-balance">
                {event.title}
              </h1>
              <p className="mt-1 text-sm sm:text-base text-slate-500 dark:text-slate-400 font-body">
                {event.subject}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Two-Column Main Content & Sticky Registration / Action Rail */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (Details, Description, Waiting Room, Registered List, Attendance, Reviews) */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-6">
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

          {/* Primary Facts */}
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
              value={event.location || "Online"}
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
                label="Pre-Event Registrations"
                value={`${registrationCount} ${
                  registrationCount === 1 ? "person" : "people"
                } registered`}
                mono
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
              label="Host / Organiser"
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
          <section className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-5 sm:p-6 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white font-heading">
              <FileText className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
              <span>About This Event</span>
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line font-body">
              {event.description || event.subject}
            </p>
          </section>

          {/* ORGANIZER: PRIVATE EVENT DIRECT INVITE (REGISTERED BACKPACK USERS) */}
          {isHostUser && eventType === "private" && (
            <PrivateEventInvitePanel event={event} />
          )}

          {/* ORGANIZER: ADMITTED / ATTENDING PEOPLE LIST */}
          {isHostUser && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 font-heading">
                    <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Admitted &amp; Attending ({admittedPeople.length})
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    People currently admitted or invited to this event. You can remove anyone at any time.
                  </p>
                </div>
              </div>

              {admittedPeople.length === 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No admitted attendees yet.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/70">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 text-[11px] border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3.5 font-semibold">Person</th>
                        <th className="py-2.5 px-3.5 font-semibold">Role</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">
                          Admitted
                        </th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900/40">
                      {admittedPeople.map((person) => {
                        const rowKey = `admitted:${person.userId}`;
                        const isRemoving = removingPersonKey === rowKey;
                        return (
                          <tr key={person.userId}>
                            <td className="py-2.5 px-3.5">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {person.name}
                              </p>
                              {person.email && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px] sm:max-w-[220px]">
                                  {person.email}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 capitalize text-slate-600 dark:text-slate-300">
                              {person.isGuestSpeaker ||
                              person.role === "guest_speaker"
                                ? "Guest Speaker"
                                : person.role || "participant"}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                              {person.joinedAt
                                ? formatDateTimeCompact(new Date(person.joinedAt))
                                : "—"}
                            </td>
                            <td className="py-2.5 px-3.5 text-right">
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
                                    await removeAttendance(
                                      event.id,
                                      person.userId,
                                    );
                                  } finally {
                                    setRemovingPersonKey(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 text-red-600 dark:text-red-400 text-[11px] font-bold transition cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isRemoving ? "Removing..." : "Remove"}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* ORGANIZER: REGISTERED ATTENDEES LIST */}
          {isHostUser && (registrationSupported || registeredUsers.length > 0) && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 font-heading">
                    <UserPlus className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                    <span>
                      Registered Attendees ({registrationCount})
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Users who registered via the shareable registration link before the event start time.
                  </p>
                </div>

                {registeredUsers.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportRegisteredCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                    <span>Export CSV</span>
                  </button>
                )}
              </div>

              {registeredUsers.length === 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  No one has registered yet. Share the registration link so attendees can sign up before the event starts.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700/70">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-500 dark:text-slate-400 text-[11px] border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3.5 font-semibold">Attendee</th>
                        <th className="py-2.5 px-3.5 font-semibold">Role</th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">
                          Registered
                        </th>
                        <th className="py-2.5 px-3.5 font-semibold text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900/40">
                      {registeredUsers.map((reg) => {
                        const rowKey = `reg:${reg.userId}`;
                        const isRemoving = removingPersonKey === rowKey;
                        return (
                          <tr key={reg.userId}>
                            <td className="py-2.5 px-3.5">
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {reg.name}
                              </p>
                              {reg.email && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px] sm:max-w-[220px]">
                                  {reg.email}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 capitalize text-slate-600 dark:text-slate-300">
                              {reg.role || "student"}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                              {reg.registeredAt
                                ? formatDateTimeCompact(new Date(reg.registeredAt))
                                : "—"}
                            </td>
                            <td className="py-2.5 px-3.5 text-right">
                              <button
                                type="button"
                                disabled={isRemoving}
                                onClick={async () => {
                                  setRemovingPersonKey(rowKey);
                                  try {
                                    await unregisterFromEvent(
                                      event.id,
                                      reg.userId,
                                    );
                                  } finally {
                                    setRemovingPersonKey(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 disabled:opacity-50 text-red-600 dark:text-red-400 text-[11px] font-bold transition cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isRemoving ? "Removing..." : "Remove"}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* ORGANIZER: WAITING ROOM MODERATION */}
          {isHostUser &&
            (eventType === "go_live" || waitingParticipants.length > 0) && (
              <section className="rounded-2xl border border-[#0078d4]/25 bg-[#f0f7fd] dark:bg-[#132838] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 font-heading">
                      <Hourglass className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                      <span>
                        Waiting Room ({waitingParticipants.length} waiting)
                      </span>
                    </h2>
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
                        const resolved: Record<
                          string,
                          { status: "admitted"; at: number }
                        > = {};
                        waitingParticipants.forEach((wp) => {
                          resolved[wp.userId] = { status: "admitted", at: nowPlus };
                        });
                        setResolvedWaitingIds((prev) => ({
                          ...prev,
                          ...resolved,
                        }));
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
                      <span>Accept Everyone ({waitingParticipants.length})</span>
                    </button>
                  )}
                </div>

                {waitingParticipants.length === 0 ? (
                  <div className="rounded-xl bg-white/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/60 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                    No participants currently waiting. When attendees join this Go Live event, they will appear here for approval.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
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
                            {wp.isGuestSpeaker ||
                            (wp.role as string) === "guest_speaker"
                              ? "Guest Speaker"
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
                                [wp.userId]: {
                                  status: "admitted",
                                  at: Date.now() + 1500,
                                },
                              }));
                              setServerWaitingList((prev) =>
                                prev.filter((p) => p.userId !== wp.userId),
                              );
                              await admitServerWaitingRoom(
                                roomSlug,
                                wp.userId,
                                false,
                                { eventId: event.id, courseId: event.courseId },
                              );
                              await acceptWaitingRoomUser(event.id, wp.userId);
                              setIsBusy(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setIsBusy(true);
                              setResolvedWaitingIds((prev) => ({
                                ...prev,
                                [wp.userId]: {
                                  status: "rejected",
                                  at: Date.now() + 1500,
                                },
                              }));
                              setServerWaitingList((prev) =>
                                prev.filter((p) => p.userId !== wp.userId),
                              );
                              await rejectServerWaitingRoom(
                                roomSlug,
                                wp.userId,
                                { eventId: event.id, courseId: event.courseId },
                              );
                              await rejectWaitingRoomUser(event.id, wp.userId);
                              setIsBusy(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 text-[11px] font-bold transition cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Decline</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

          {/* ORGANIZER: HOST LIVE SESSION ATTENDANCE */}
          {(isOrganizer || isSuperAdmin) && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 font-heading">
                    <Users className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                    <span>
                      Host Live Session Attendance (
                      {eventAttendanceSessions.length})
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Automatic check-in, check-out, and duration logs captured for every live session of this event.
                  </p>
                </div>

                {eventAttendanceSessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExportEventAttendanceCsv()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                    <span>Export All CSV</span>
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
                    const sessKey =
                      sess.id || `${sess.date}_${sess.startMs || idx}`;
                    const entries = sess.entries || [];
                    const isExpanded =
                      expandedSessionId !== null
                        ? expandedSessionId === sessKey
                        : idx === 0;
                    const resolvedState = resolveAttendanceSessionState(sess, {
                      isRoomCurrentlyLive: isLiveSessionActive,
                      hasNewerSession: idx > 0,
                      fallbackEndIso: idx === 0 ? event.liveEndedAt : undefined,
                    });
                    const isLive = resolvedState.isLive;
                    const displayEndTime = resolvedState.resolvedEndTime;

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
                                {!isLive && displayEndTime
                                  ? ` – ${displayEndTime}`
                                  : ""}
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  isLive
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-slate-500 dark:text-slate-400"
                                }`}
                              >
                                · {isLive ? "Live Now" : "Ended"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {entries.length} participant
                              {entries.length === 1 ? "" : "s"} · Avg{" "}
                              {sess.avgEngagementMinutes || 1}m
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              title="Export this session's attendance CSV"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleExportEventAttendanceCsv(
                                  [sess],
                                  `${sess.date}_session_${idx + 1}`,
                                );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                            >
                              <Download className="w-3 h-3 text-[#0078d4] dark:text-[#04a4ec]" />
                              <span>Export CSV</span>
                            </button>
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
                                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 text-[10px] border-b border-slate-100 dark:border-slate-800">
                                  <tr>
                                    <th className="py-2 px-3 font-bold">
                                      Participant
                                    </th>
                                    <th className="py-2 px-3 font-bold">Role</th>
                                    <th className="py-2 px-3 font-bold">
                                      Check-In
                                    </th>
                                    <th className="py-2 px-3 font-bold">
                                      Check-Out
                                    </th>
                                    <th className="py-2 px-3 font-bold text-right">
                                      Duration
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {entries.map((entry, eIdx) => (
                                    <tr
                                      key={entry.id || `${entry.userId}_${eIdx}`}
                                    >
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
                                          (entry.role === "instructor"
                                            ? "Host / Instructor"
                                            : "Attendee")}
                                      </td>
                                      <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                        {entry.checkInTime || "—"}
                                      </td>
                                      <td className="py-2 px-3 font-mono tabular-nums">
                                        {entry.checkOutTime ? (
                                          <span className="text-slate-600 dark:text-slate-300">
                                            {entry.checkOutTime}
                                          </span>
                                        ) : isLive && entry.activeInClass ? (
                                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                            In Call
                                          </span>
                                        ) : displayEndTime ? (
                                          <span className="text-slate-500 dark:text-slate-400">
                                            {displayEndTime}
                                          </span>
                                        ) : (
                                          <span className="text-slate-400">
                                            —
                                          </span>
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
            </section>
          )}

          {/* EVENT REVIEWS & SAFETY */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 font-heading">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span>Event Reviews ({(event.reviews || []).length})</span>
                {event.rating ? (
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    · {event.rating} / 5
                  </span>
                ) : null}
              </h2>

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
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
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
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            · Attended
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
                      text:
                        err instanceof Error
                          ? err.message
                          : "Failed to submit review.",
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
          </section>
        </div>

        {/* RIGHT COLUMN: Pre-Event Registration Panel + Live Access Controls */}
        <div
          ref={registrationPanelRef}
          className="lg:col-span-5 xl:col-span-4 space-y-5 lg:sticky lg:top-6"
        >
          {/* PRE-EVENT REGISTRATION CARD (Webinars, Conferences, Summits, Workshops, Seminars) */}
          {registrationSupported && (
            <section className="rounded-3xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold font-heading text-slate-900 dark:text-white flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                    <span>Event Registration</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {registrationWindow.isOpen
                      ? registrationWindow.statusLabel
                      : registrationWindow.statusLabel}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-2xl font-extrabold font-heading text-slate-900 dark:text-white tabular-nums leading-none">
                    {registrationCount}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                    Registered
                  </p>
                </div>
              </div>

              {/* Shareable Registration URL Box */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Shareable Registration Link
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyToClipboard(shareableRegisterUrl, "register")
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                  >
                    {copiedRegisterLink ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Copied
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/70 rounded-lg px-2.5 py-1.5 select-all">
                  {shareableRegisterUrl}
                </p>
              </div>

              {registrationFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium border flex items-start gap-2 ${
                    registrationFeedback.type === "ok"
                      ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                      : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {registrationFeedback.type === "ok" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{registrationFeedback.text}</span>
                </div>
              )}

              {!eventApproved && !isSuperAdmin ? (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                  <Hourglass className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Registration will open once this event is approved by Super Admin.
                  </span>
                </div>
              ) : !registrationWindow.isOpen ? (
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3.5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-100">
                      {registrationWindow.statusLabel}
                    </p>
                    <p className="mt-0.5 leading-relaxed">
                      {registrationWindow.closedReason}
                    </p>
                  </div>
                </div>
              ) : currentUser ? (
                isRegistered ? (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-1">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>You are registered for this {formatLabel}</span>
                      </p>
                      <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/80">
                        Registered as{" "}
                        <strong className="font-semibold">
                          {currentUser.name}
                        </strong>
                        {myRegistrationRecord?.registeredAt
                          ? ` on ${formatDateTimeCompact(new Date(myRegistrationRecord.registeredAt))}`
                          : ""}
                        .
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={registrationBusy}
                      onClick={() => void handleCancelRegistration()}
                      className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
                    >
                      {registrationBusy ? "Updating..." : "Cancel Registration"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={registrationBusy}
                    onClick={() => void handleRegisterSignedIn()}
                    className="w-full py-3 px-5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-sm font-bold font-heading transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {registrationBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Registering...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Register for this {formatLabel}</span>
                      </>
                    )}
                  </button>
                )
              ) : !effectiveShowAuthPrompt ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Reserve your seat before the start time. New users will be prompted to create a free Backpack account to complete registration.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAuthPrompt(true)}
                    className="w-full py-3 px-5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-bold font-heading transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Register for this {formatLabel}</span>
                  </button>
                </div>
              ) : (
                /* In-place Sign Up / Log In Prompt (matching LiveRoomPage event URL flow) */
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight font-heading">
                      {authMode === "signup"
                        ? "Create an account to register"
                        : "Sign in to complete registration"}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Sign up on Backpack right here without leaving this event link.
                    </p>
                  </div>

                  {/* Mode Switch Tabs */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("signup");
                        setAuthError("");
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                        authMode === "signup"
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                          : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("login");
                        setAuthError("");
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                        authMode === "login"
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                          : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      Log In
                    </button>
                  </div>

                  {authError && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <form
                    onSubmit={handleInlineAuthAndRegister}
                    className="space-y-3"
                  >
                    {authMode === "signup" && (
                      <>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                            Account Type *
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setAuthRole("student")}
                              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                authRole === "student"
                                  ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                              }`}
                            >
                              <GraduationCap className="w-4 h-4" />
                              <span>Student</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setAuthRole("instructor")}
                              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                authRole === "instructor"
                                  ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                              }`}
                            >
                              <UserCheck className="w-4 h-4" />
                              <span>Instructor</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Full Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={authName}
                            onChange={(e) => setAuthName(e.target.value)}
                            placeholder="Enter your full name"
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Password *
                      </label>
                      <div className="relative">
                        <input
                          type={showAuthPassword ? "text" : "password"}
                          required
                          minLength={authMode === "signup" ? 6 : undefined}
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder={
                            authMode === "signup"
                              ? "At least 6 characters"
                              : "Enter your password"
                          }
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAuthPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          aria-label={
                            showAuthPassword ? "Hide password" : "Show password"
                          }
                        >
                          {showAuthPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full py-3 px-5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white font-bold text-sm transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {authSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {authMode === "signup"
                              ? "Creating account & registering..."
                              : "Signing in & registering..."}
                          </span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          <span>
                            {authMode === "signup"
                              ? "Create Account & Register"
                              : "Sign In & Register"}
                          </span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              )}
            </section>
          )}

          {/* LIVE EVENT ACCESS & PARTICIPATION CARD (Preserves 100% of existing event flow) */}
          <section className="rounded-3xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xs space-y-4">
            <div>
              <h2 className="text-base font-bold font-heading text-slate-900 dark:text-white flex items-center gap-2">
                {eventType === "go_live" ? (
                  <Radio className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                ) : (
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>Live Session Access</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {availability.statusLabel}
              </p>
            </div>

            {/* Participant Status Banners */}
            {!isOrganizer &&
              eventType === "go_live" &&
              waitingStatus === "rejected" && (
                <div className="flex items-start gap-3 rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-3.5 text-red-700 dark:text-red-300">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold">
                    Your request to join this session was declined by the organiser.
                  </p>
                </div>
              )}

            {(attending || waitingStatus === "admitted") &&
              eventType === "go_live" && (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 p-3.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <p className="text-xs font-semibold">
                    You have been accepted into this Go Live event.
                  </p>
                </div>
              )}

            {!currentUser && eventType === "go_live" && (
              <div className="flex items-start gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  Sign in to request access to this live event, or join directly using a host invite link.
                </span>
              </div>
            )}

            {/* Super Admin Approval Controls */}
            {isSuperAdmin && (
              <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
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
                    <span>Approve Event</span>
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
                    <span>Decline Event</span>
                  </button>
                )}
              </div>
            )}

            {/* Primary Live Action Button */}
            <div className="flex flex-col gap-2.5">
              {!eventApproved && !isSuperAdmin ? (
                <button
                  type="button"
                  disabled
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-sm font-semibold cursor-not-allowed"
                >
                  <Hourglass className="w-4 h-4" />
                  <span>
                    {approvalStatus === "rejected"
                      ? "Event Declined by Super Admin"
                      : "Waiting for Super Admin Approval"}
                  </span>
                </button>
              ) : !availability.canJoinOrStart ? (
                <button
                  type="button"
                  disabled
                  title={availability.lockReason}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed border border-slate-200 dark:border-slate-700"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {availability.isExpired
                      ? "Event Ended (Disabled)"
                      : availability.statusLabel}
                  </span>
                </button>
              ) : isHostUser ? (
                <button
                  type="button"
                  onClick={() => void handleEnterLiveRoom()}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>
                    {isLiveSessionActive
                      ? "Enter Live Event Room"
                      : "Start Live Event Room"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : eventType === "go_live" ? (
                !currentUser ? (
                  <button
                    type="button"
                    onClick={() => navigate(buildLoginRedirectUrl())}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Sign in to Join Event</span>
                  </button>
                ) : !isLiveSessionActive ? (
                  <button
                    type="button"
                    disabled
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed"
                  >
                    <Hourglass className="w-4 h-4" />
                    <span>Waiting for Host to Start Event</span>
                  </button>
                ) : waitingStatus === "admitted" || attending ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleEnterLiveRoom()}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                      <span>Enter Live Event</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleLeave()}
                      className="w-full inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      Leave
                    </button>
                  </>
                ) : waitingStatus === "waiting" ? (
                  <>
                    <button
                      type="button"
                      onClick={navigateToWaitingRoomScreen}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                    >
                      <Hourglass className="w-4 h-4" />
                      <span>Return to Waiting Room</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleLeave()}
                      className="w-full inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-xs font-semibold transition cursor-pointer"
                    >
                      Leave Waiting Room
                    </button>
                  </>
                ) : waitingStatus === "rejected" ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleJoinWaitingRoom(true)}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                  >
                    <Radio className="w-4 h-4" />
                    <span>Request Access Again</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleJoinWaitingRoom()}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                  >
                    <Radio className="w-4 h-4" />
                    <span>Join Waiting Room</span>
                  </button>
                )
              ) : currentUser && (attending || waitingStatus === "admitted") ? (
                !isLiveSessionActive ? (
                  <button
                    type="button"
                    disabled
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-semibold cursor-not-allowed"
                  >
                    <Hourglass className="w-4 h-4" />
                    <span>Waiting for Host to Start Event</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleEnterLiveRoom()}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition shadow-sm cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                      <span>Enter Live Event</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleLeave()}
                      className="w-full inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      Leave
                    </button>
                  </>
                )
              ) : (
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 py-1">
                  <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    Admittance is only available through the host&apos;s invite link.
                  </span>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Modals */}
      {showEditModal && isOrganizer && (
        <EventCreation event={event} onClose={() => setShowEditModal(false)} />
      )}

      {showDeleteConfirm && isOrganizer && (
        <CustomAlert
          isOpen={showDeleteConfirm}
          title="Delete Event Permanently?"
          message={`Are you sure you want to delete "${event.title}"? This cannot be undone.`}
          confirmText="Yes, Delete Event"
          cancelText="Cancel"
          type="danger"
          onConfirm={async () => {
            await deleteEvent(event.id);
            setShowDeleteConfirm(false);
            navigate("/events", { replace: true });
          }}
          onCancel={() => setShowDeleteConfirm(false)}
        />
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

      <Footer />
    </div>
  );
};

export default EventDetailsPage;
