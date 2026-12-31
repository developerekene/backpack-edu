import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useParams, useSearchParams, useNavigate, useLocation, Link } from "react-router-dom";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";
import {
  ArrowLeft,
  Globe,
  Hourglass,
  CheckCircle2,
  XCircle,
  Radio,
  Users,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Volume2,
  Lock,
  Eye,
  EyeOff,
  GraduationCap,
  UserCheck,
  AlertCircle,
  Loader2,
  Maximize2,
} from "lucide-react";
import { useAuth, EMAIL_REGEX } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import {
  getEventDetailsPath,
  normaliseEventType,
} from "../../lib/eventMeta";
import {
  evaluateEventAvailability,
  normaliseScheduleType,
  resolveEventDurationMinutes,
} from "../../lib/eventSchedule";
import {
  getScheduleSlotEndMs,
  getShortLiveCode,
  isEventLiveActive,
  normalizeLiveRoomName,
} from "../../lib/liveClass";
import { isSuperAdminUser } from "../../lib/approval";
import {
  markWebRtcRoomActive,
  sendHostHeartbeat,
  fetchServerWaitingRoom,
  admitServerWaitingRoom,
  rejectServerWaitingRoom,
  requestServerWaitingRoom,
  requestUserMediaPermission,
} from "../../lib/webrtcSignaling";
import { centralApiClient } from "../../lib/centralApiClient";
import {
  clearGuestIdentity,
  getStoredGuestIdentity,
  isEventOrganizer,
  saveGuestIdentity,
} from "../../lib/eventEligibility";
import { verifyLiveCallInAdmission } from "../../lib/liveCallIn";
import { dispatchFeedbackPrompt } from "../../lib/testimonials";
import { clearPendingWaitingRoom } from "../../lib/waitingRoomWatcher";
import { useActiveLiveCall } from "../../store/ActiveLiveCallContext";
import type { EventWaitingParticipant } from "../../types";

export const LiveRoomPage: React.FC = () => {
  const { roomName: paramRoomName } = useParams<{ roomName?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, signup, login } = useAuth();
  const {
    allUsers,
    organizations,
    courses,
    scheduleEvents,
    refreshData,
    isLoadingApp,
  } = useAppContext();
  const {
    events,
    startEventLiveSession,
    requestJoinEvent,
    leaveWaitingRoom,
    acceptWaitingRoomUser,
    acceptAllWaitingRoom,
    rejectWaitingRoomUser,
    getWaitingRoomStatus,
    getWaitingParticipants,
    isAttending,
  } = useEventContext();

  const {
    startOrSyncCall,
    isRoomActive,
    setManualPiP,
    endActiveCall,
  } = useActiveLiveCall();

  const queryName = searchParams.get("name") || "";
  const queryCourseId = searchParams.get("courseId") || undefined;
  const queryEventId = searchParams.get("eventId") || "";
  const queryShort = (searchParams.get("short") || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const queryRole = searchParams.get("role") || "";
  const queryCallInId = (searchParams.get("callInId") || "").trim();
  const [callInVerifiedLocally, setCallInVerifiedLocally] = useState<boolean>(false);
  const queryIsSpeaker =
    queryRole.toLowerCase() === "speaker" ||
    queryRole.toLowerCase() === "guest_speaker" ||
    searchParams.get("speaker") === "true" ||
    searchParams.get("speaker") === "1";

  // Resolved clean room name from URL
  const effectiveRoomName = useMemo(() => {
    const raw =
      paramRoomName || searchParams.get("room") || "backpack-public-classroom";
    return normalizeLiveRoomName(raw, queryCourseId);
  }, [paramRoomName, searchParams, queryCourseId]);

  // Ensure events are hydrated if user landed directly on /live/... from an invite link
  const [hydrationTimedOut, setHydrationTimedOut] = useState(false);
  const hasMatchedQueryEvent = Boolean(queryEventId && events.some((e) => e.id === queryEventId));
  useEffect(() => {
    if (events.length === 0 || (queryEventId && !hasMatchedQueryEvent) || Boolean(queryShort)) {
      refreshData().catch(() => {});
    }
    const timeout = setTimeout(() => setHydrationTimedOut(true), 5000);
    return () => clearTimeout(timeout);
  }, [queryEventId, queryShort, hasMatchedQueryEvent, events.length, refreshData]);

  const isExplicitEventRoute = Boolean(
    queryEventId || effectiveRoomName.startsWith("evt-"),
  );
  const isExplicitClassRoute =
    !isExplicitEventRoute &&
    Boolean(
      queryCourseId ||
        (effectiveRoomName.startsWith("course-backpack-") &&
          !effectiveRoomName.startsWith("course-backpack-c-")),
    );

  // Match any backend AppEvent bound to this eventId, room slug, or legacy ?short= code (never on explicit Live Class routes)
  const matchedEvent = useMemo(() => {
    if (isExplicitClassRoute) return undefined;
    return (
      (queryEventId ? events.find((e) => e.id === queryEventId) : undefined) ||
      events.find(
        (e) =>
          (e.roomName && normalizeLiveRoomName(e.roomName) === effectiveRoomName) ||
          normalizeLiveRoomName(`evt-${e.id}`) === effectiveRoomName,
      ) ||
      (queryShort
        ? events.find(
            (e) =>
              getShortLiveCode(e.roomName || `evt-${e.id}`, e.courseId) === queryShort ||
              getShortLiveCode(e.roomName || `evt-${e.id}`) === queryShort ||
              getShortLiveCode(`evt-${e.id}`, e.courseId) === queryShort ||
              getShortLiveCode(`evt-${e.id}`) === queryShort ||
              getShortLiveCode(e.id) === queryShort,
          )
        : undefined)
    );
  }, [isExplicitClassRoute, events, effectiveRoomName, queryEventId, queryShort]);

  // Canonical room name: lock to the matched event's room so all attendees converge to the exact same live room
  const canonicalRoomName = useMemo(() => {
    if (matchedEvent) {
      return normalizeLiveRoomName(matchedEvent.roomName || `evt-${matchedEvent.id}`);
    }
    return effectiveRoomName;
  }, [matchedEvent, effectiveRoomName]);

  // Match a Course strictly for Live Class routes (never cross-match a Course on a Live Event route)
  const matchedCourse = useMemo(() => {
    if (isExplicitEventRoute || matchedEvent) return undefined;
    return (
      (queryCourseId ? courses.find((c) => c.id === queryCourseId) : undefined) ||
      courses.find(
        (c) =>
          normalizeLiveRoomName(`backpack-${c.id}`, c.id) === canonicalRoomName ||
          normalizeLiveRoomName(`course-${c.id}`, c.id) === canonicalRoomName,
      ) ||
      (queryShort
        ? courses.find((c) => getShortLiveCode(undefined, c.id) === queryShort)
        : undefined)
    );
  }, [isExplicitEventRoute, matchedEvent, courses, queryCourseId, canonicalRoomName, queryShort]);

  const isWaitingForEventHydration =
    !matchedEvent &&
    !matchedCourse &&
    !hydrationTimedOut &&
    (isLoadingApp ||
      events.length === 0 ||
      Boolean(queryEventId || queryShort || effectiveRoomName.startsWith("evt-")));

  // Never drop users into a fabricated fallback room when an invite link or event/course ID fails to resolve
  const isUnresolvedSession =
    !callInVerifiedLocally &&
    !isWaitingForEventHydration &&
    !matchedEvent &&
    !matchedCourse &&
    Boolean(
      queryEventId ||
        queryCourseId ||
        queryShort ||
        effectiveRoomName.startsWith("evt-") ||
        effectiveRoomName.startsWith("course-backpack-c-"),
    );

  const isEventSession = Boolean(
    matchedEvent || isExplicitEventRoute || canonicalRoomName.startsWith("evt-"),
  );
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isOrganizer = matchedEvent
    ? isEventOrganizer(matchedEvent, currentUser, organizations)
    : false;
  const isCourseHost = Boolean(
    matchedCourse &&
      currentUser &&
      currentUser.role !== "student" &&
      (matchedCourse.createdBy === currentUser.id ||
        matchedCourse.instructorId === currentUser.id ||
        (currentUser.orgId && matchedCourse.orgId === currentUser.orgId) ||
        (Array.isArray(matchedCourse.instructors) && matchedCourse.instructors.includes(currentUser.id))),
  );
  // Any non-host user (including registered accounts) joining via a Guest Speaker link keeps the Speaker banner.
  const isGuestSpeaker = Boolean(
    queryIsSpeaker &&
      !isSuperAdmin &&
      !isOrganizer &&
      !isCourseHost,
  );
  const isHostUser = Boolean(
    !isGuestSpeaker &&
      !isUnresolvedSession &&
      (isSuperAdmin ||
        isOrganizer ||
        (!isEventSession && isCourseHost)),
  );

  const [guestIdentity, setGuestIdentity] = useState(() =>
    currentUser ? null : getStoredGuestIdentity(),
  );

  // Google Meet-style Pre-join gate:
  // Guest Speakers enter name/email (recognizing existing accounts automatically); Attendee links require account in-place.
  const [hasEnteredName, setHasEnteredName] = useState<boolean>(() =>
    Boolean(
      currentUser ||
      (queryIsSpeaker &&
        guestIdentity &&
        guestIdentity.name &&
        guestIdentity.name.trim() !== "" &&
        guestIdentity.name !== "Guest Participant")
    )
  );

  // In-place Student / Instructor auth state for attendee links
  const [attendeeAuthMode, setAttendeeAuthMode] = useState<"signup" | "login">("signup");
  const [attendeeRole, setAttendeeRole] = useState<"student" | "instructor">("student");
  const [attendeeName, setAttendeeName] = useState<string>(() => queryName.trim());
  const [attendeeEmail, setAttendeeEmail] = useState<string>("");
  const [attendeePassword, setAttendeePassword] = useState<string>("");
  const [showAttendeePassword, setShowAttendeePassword] = useState<boolean>(false);
  const [attendeeAuthError, setAttendeeAuthError] = useState<string>("");
  const [attendeeAuthLoading, setAttendeeAuthLoading] = useState<boolean>(false);
  const [duplicateJoinError, setDuplicateJoinError] = useState<string | null>(null);

  const [guestNameInput, setGuestNameInput] = useState<string>(() =>
    currentUser
      ? ""
      : queryName.trim() ||
        (guestIdentity?.name !== "Guest Participant" ? guestIdentity?.name || "" : "")
  );
  const [guestEmailInput, setGuestEmailInput] = useState<string>(
    currentUser ? "" : guestIdentity?.email || ""
  );
  const [signedInNameOverride, setSignedInNameOverride] = useState<string | null>(null);
  const [signedInEmailOverride, setSignedInEmailOverride] = useState<string | null>(null);
  const [isEditingSignedInInfo, setIsEditingSignedInInfo] = useState(false);
  const [signedInNameDraft, setSignedInNameDraft] = useState("");
  const [signedInEmailDraft, setSignedInEmailDraft] = useState("");
  const pendingForcedRequestRef = useRef(false);
  const visitRetryKeyRef = useRef<string | null>(null);

  // Void any prior guest details in storage as soon as a user is authenticated so they directly join with their account
  useEffect(() => {
    if (!currentUser?.id) return;
    clearGuestIdentity();
  }, [currentUser?.id]);

  // Recognize existing platform accounts when an email joins via Guest Speaker lobby
  const matchedSpeakerAccountInLobby = useMemo(() => {
    if (currentUser || !isGuestSpeaker) return null;
    const cleanEmail = guestEmailInput.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) return null;
    return (
      allUsers.find(
        (u) => !u.isDeleted && (u.email || "").trim().toLowerCase() === cleanEmail,
      ) || null
    );
  }, [currentUser, isGuestSpeaker, guestEmailInput, allUsers]);

  const activeRecognizedSpeakerAccount = useMemo(() => {
    if (currentUser || !isGuestSpeaker) return null;
    if (matchedSpeakerAccountInLobby) return matchedSpeakerAccountInLobby;
    const storedEmail = (guestIdentity?.email || "").trim().toLowerCase();
    if (storedEmail && EMAIL_REGEX.test(storedEmail)) {
      const byEmail = allUsers.find(
        (u) => !u.isDeleted && (u.email || "").trim().toLowerCase() === storedEmail,
      );
      if (byEmail) return byEmail;
    }
    if (guestIdentity?.recognizedAccountId) {
      const byId = allUsers.find(
        (u) => !u.isDeleted && u.id === guestIdentity.recognizedAccountId,
      );
      if (byId) return byId;
    }
    return null;
  }, [currentUser, isGuestSpeaker, matchedSpeakerAccountInLobby, guestIdentity, allUsers]);

  const showPreJoinLobby = !currentUser && (!isGuestSpeaker || !hasEnteredName);

  // Pre-join camera and mic preview state (all participants start with media off)
  const [previewMicMuted, setPreviewMicMuted] = useState(true);
  const [previewCamOff, setPreviewCamOff] = useState(true);
  const [cameraPermissionError, setCameraPermissionError] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);

  const requestPreviewMedia = useCallback(async (opts: { video?: boolean; audio?: boolean }) => {
    const res = await requestUserMediaPermission({
      video: Boolean(opts.video),
      audio: Boolean(opts.audio),
    });
    if (res.ok) {
      if (previewStreamRef.current) {
        const existing = previewStreamRef.current;
        if (opts.video) {
          existing.getVideoTracks().forEach((t) => {
            existing.removeTrack(t);
            t.stop();
          });
        }
        if (opts.audio) {
          existing.getAudioTracks().forEach((t) => {
            existing.removeTrack(t);
            t.stop();
          });
        }
        res.stream.getTracks().forEach((t) => existing.addTrack(t));
      } else {
        previewStreamRef.current = res.stream;
      }
      if (previewVideoRef.current && previewStreamRef.current) {
        previewVideoRef.current.srcObject = previewStreamRef.current;
      }
      if (opts.video) {
        setCameraPermissionError(false);
      }
      setPermissionNotice(null);
      return true;
    }
    if (opts.video) {
      setCameraPermissionError(true);
    }
    if (res.message) {
      setPermissionNotice(res.message);
    }
    return false;
  }, []);

  // Clean up any user-toggled pre-join preview media tracks when leaving the lobby
  useEffect(() => {
    if (!showPreJoinLobby) {
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
      return;
    }
    return () => {
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
    };
  }, [showPreJoinLobby]);

  const togglePreviewMic = async () => {
    const hasLiveAudio = Boolean(
      previewStreamRef.current?.getAudioTracks().some((t) => t.readyState === "live"),
    );
    if (!hasLiveAudio) {
      const granted = await requestPreviewMedia({ audio: true });
      if (granted) {
        setPreviewMicMuted(false);
      }
      return;
    }
    setPreviewMicMuted((prev) => {
      const next = !prev;
      if (previewStreamRef.current) {
        previewStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = !next;
        });
      }
      return next;
    });
  };

  const togglePreviewCam = async () => {
    const hasLiveVideo = Boolean(
      previewStreamRef.current?.getVideoTracks().some((t) => t.readyState === "live"),
    );
    if (!hasLiveVideo) {
      const granted = await requestPreviewMedia({ video: true });
      if (granted) {
        setPreviewCamOff(false);
      }
      return;
    }
    setPreviewCamOff((prev) => {
      const next = !prev;
      if (previewStreamRef.current) {
        previewStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = !next;
        });
      }
      return next;
    });
  };

  const handlePreJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = guestEmailInput.trim().toLowerCase();
    const recognizedAccount =
      isGuestSpeaker && cleanEmail && EMAIL_REGEX.test(cleanEmail)
        ? allUsers.find(
            (u) => !u.isDeleted && (u.email || "").trim().toLowerCase() === cleanEmail,
          ) || null
        : null;
    const clean = (recognizedAccount?.name || guestNameInput).trim();
    if (!clean) return;

    setDuplicateJoinError(null);

    // Stop preview stream so LiveKit WebRTC engine can acquire clean hardware handles
    const hadPreviewStream = Boolean(previewStreamRef.current);
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    }

    const saved = saveGuestIdentity(
      clean,
      recognizedAccount?.email || guestEmailInput.trim() || undefined,
      isGuestSpeaker ? "guest_speaker" : "guest",
      isGuestSpeaker,
      recognizedAccount
        ? { id: recognizedAccount.id, role: recognizedAccount.role }
        : null,
    );
    setGuestIdentity(saved);
    if (recognizedAccount?.name) {
      setGuestNameInput(recognizedAccount.name);
    }
    if (hadPreviewStream) {
      setTimeout(() => {
        setHasEnteredName(true);
      }, 40);
    } else {
      setHasEnteredName(true);
    }

    // If this room requires host admittance (go_live or temporary guest speaker) and session is live, dispatch entry request
    if (matchedEvent && (eventType === "go_live" || isGuestSpeaker) && !isHostUser && isSessionLive) {
      pendingForcedRequestRef.current = false;
      const reqKey = `${matchedEvent.id}_${matchedEvent.liveSessionId || "s"}_${saved.id}`;
      autoRequestedWaitingIdsRef.current.add(reqKey);
      void (async () => {
        const serverRes = await requestServerWaitingRoom(
          canonicalRoomName,
          {
            userId: saved.id,
            name: saved.name,
            email: saved.email,
            role: isGuestSpeaker ? "guest_speaker" : "guest",
            isGuestSpeaker,
            forceRequest: true,
          },
          {
            eventId: matchedEvent.id,
            courseId: matchedEvent.courseId || queryCourseId,
          },
        );
        if (serverRes?.status === "DUPLICATE_EMAIL_IN_CALL") {
          autoRequestedWaitingIdsRef.current.delete(reqKey);
          setDuplicateJoinError(
            serverRes.error ||
              "This email address is already active in this live call. You cannot join the same live call twice.",
          );
          return;
        }
        requestJoinEvent(
          matchedEvent.id,
          {
            id: saved.id,
            name: saved.name,
            email: saved.email,
            role: isGuestSpeaker ? "guest_speaker" : "guest",
            isGuestSpeaker,
          },
          { forceRequest: true },
        ).catch(() => {
          autoRequestedWaitingIdsRef.current.delete(reqKey);
        });
      })();
    } else if (!isSessionLive) {
      pendingForcedRequestRef.current = true;
    }
  };

  const handleAttendeeAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttendeeAuthError("");
    setDuplicateJoinError(null);

    const cleanEmail = attendeeEmail.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setAttendeeAuthError("Please enter a valid email address (e.g. name@domain.com).");
      return;
    }

    if (attendeeAuthMode === "signup") {
      if (!attendeeName.trim()) {
        setAttendeeAuthError("Please enter your full name.");
        return;
      }
      if (attendeePassword.length < 6) {
        setAttendeeAuthError("Password must be at least 6 characters long.");
        return;
      }
    } else if (!attendeePassword) {
      setAttendeeAuthError("Please enter your password.");
      return;
    }

    setAttendeeAuthLoading(true);
    try {
      if (attendeeAuthMode === "signup") {
        await signup(attendeeName.trim(), cleanEmail, attendeePassword, attendeeRole);
      } else {
        await login(cleanEmail, attendeePassword);
      }
      // Void any prior guest details so the newly signed-in/signed-up user joins strictly with their account
      clearGuestIdentity();
      setGuestIdentity(null);
      setGuestNameInput("");
      setGuestEmailInput("");
      // Stop preview stream once authenticated so LiveKit / WebRTC acquires hardware cleanly
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
      setHasEnteredName(true);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || "Authentication failed.";
      if (msg.includes("email-already-in-use")) {
        setAttendeeAuthError("This email is already registered. Switch to Log In to continue.");
      } else if (msg.includes("weak-password")) {
        setAttendeeAuthError("Password should be at least 6 characters.");
      } else if (
        msg.includes("wrong-password") ||
        msg.includes("invalid-credential") ||
        msg.includes("user-not-found")
      ) {
        setAttendeeAuthError("Incorrect email or password. Please check and try again.");
      } else if (msg.includes("invalid-email")) {
        setAttendeeAuthError("Please enter a valid email address.");
      } else {
        setAttendeeAuthError(msg);
      }
    } finally {
      setAttendeeAuthLoading(false);
    }
  };

  const [isBusy, setIsBusy] = useState(false);
  const [latchedInCallKey, setLatchedInCallKey] = useState<string | null>(null);
  const [hostEndedCallNoticeKey, setHostEndedCallNoticeKey] = useState<string | null>(null);

  // Display name & email for LiveKit call: authenticated accounts always override/void any prior guest details,
  // and registered accounts joining via Guest Speaker link use their actual account details with the Speaker banner.
  const participantName = useMemo(() => {
    if (currentUser) {
      if (signedInNameOverride && signedInNameOverride.trim()) return signedInNameOverride.trim();
      return currentUser.name || currentUser.email || "Participant";
    }
    if (activeRecognizedSpeakerAccount?.name) return activeRecognizedSpeakerAccount.name;
    if (guestNameInput.trim()) return guestNameInput.trim();
    if (guestIdentity?.name) return guestIdentity.name;
    if (queryName.trim()) return queryName.trim();
    return "Guest Participant";
  }, [
    currentUser,
    signedInNameOverride,
    activeRecognizedSpeakerAccount?.name,
    guestNameInput,
    guestIdentity?.name,
    queryName,
  ]);

  const participantEmail = useMemo(() => {
    if (currentUser) {
      if (signedInEmailOverride !== null) return signedInEmailOverride || undefined;
      return currentUser.email || undefined;
    }
    if (activeRecognizedSpeakerAccount?.email) return activeRecognizedSpeakerAccount.email;
    return guestIdentity?.email || guestEmailInput.trim() || undefined;
  }, [
    currentUser,
    signedInEmailOverride,
    activeRecognizedSpeakerAccount?.email,
    guestIdentity?.email,
    guestEmailInput,
  ]);

  const [serverRoomStatus, setServerRoomStatus] = useState<"unknown" | "active" | "empty" | "ended">("unknown");
  const [serverWaitingList, setServerWaitingList] = useState<EventWaitingParticipant[]>([]);
  const [serverAdmittedLocally, setServerAdmittedLocally] = useState<boolean>(false);
  const [serverRejectedLocally, setServerRejectedLocally] = useState<boolean>(false);
  const [resolvedWaitingIds, setResolvedWaitingIds] = useState<
    Record<string, { status: "admitted" | "rejected"; at: number }>
  >({});
  const [waitingSearchQuery, setWaitingSearchQuery] = useState<string>("");

  // Subscribe to real-time room status so non-hosts are gated until the host starts or restarts the session.
  // Once a non-host attendee is latched inside LiveKitCall, LiveKitCall syncs room-ended, moderators, and
  // breakouts natively via Firestore + LiveKit DataChannel, so we close this Express SSE watcher socket.
  useEffect(() => {
    if (!canonicalRoomName) return;
    if (!isHostUser && latchedInCallKey !== null) return;
    let disposed = false;

    const statusParams = new URLSearchParams({
      roomName: canonicalRoomName,
    });
    const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
    const entityEventId = matchedEvent?.id || queryEventId || undefined;
    if (entityCourseId) statusParams.set("courseId", entityCourseId);
    if (entityEventId) statusParams.set("eventId", entityEventId);

    centralApiClient(`/api/webrtc/room-status?${statusParams.toString()}`)
      .then((res) => {
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (!res.ok || ct.includes("text/html")) return null;
        return res.json();
      })
      .then((data) => {
        if (disposed || !data) return;
        const resolvedStatus = data?.status;
        if (resolvedStatus === "active" || resolvedStatus === "ended" || resolvedStatus === "empty") {
          setServerRoomStatus((prev) => {
            if (resolvedStatus === "empty" && (prev === "active" || latchedInCallKey !== null || matchedEvent?.liveSessionActive)) {
              return prev === "active" ? "active" : resolvedStatus;
            }
            return resolvedStatus;
          });
        }
      })
      .catch(() => {});

    const esParams = new URLSearchParams({
      roomName: canonicalRoomName,
      watcherOnly: "1",
      role: isHostUser ? "instructor" : "student",
      isHost: isHostUser ? "1" : "0",
    });
    if (entityCourseId) esParams.set("courseId", entityCourseId);
    if (entityEventId) esParams.set("eventId", entityEventId);

    const es = new EventSource(`/api/webrtc/events?${esParams.toString()}`);
    const applyStatus = (nextStatus?: string) => {
      const resolvedStatus = nextStatus;
      if (resolvedStatus !== "active" && resolvedStatus !== "ended" && resolvedStatus !== "empty") return;
      setServerRoomStatus((prev) => {
        if (resolvedStatus === "empty" && (prev === "active" || latchedInCallKey !== null || matchedEvent?.liveSessionActive)) {
          return prev === "active" ? "active" : resolvedStatus;
        }
        return resolvedStatus;
      });
    };

    es.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as {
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
            status?: string;
          }>;
          userId?: string;
          admittedUserIds?: string[];
          all?: boolean;
        };
        if (parsed.type === "init") {
          applyStatus(parsed.roomStatus);
          if (Array.isArray(parsed.waiting)) {
            setServerWaitingList(
              parsed.waiting.map((w) => ({
                userId: w.userId,
                name: w.name,
                email: w.email,
                role: (w.isGuestSpeaker ? "guest_speaker" : w.role || "guest") as EventWaitingParticipant["role"],
                isGuestSpeaker: Boolean(w.isGuestSpeaker),
                sessionId: matchedEvent?.liveSessionId,
                requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
                status: "waiting",
              })),
            );
          }
        } else if (parsed.type === "room-status") {
          applyStatus(parsed.status);
        } else if (parsed.type === "room-ended") {
          setServerRoomStatus("ended");
        } else if (parsed.type === "waiting-room-updated" && Array.isArray(parsed.waiting)) {
          setServerWaitingList(
            parsed.waiting.map((w) => ({
              userId: w.userId,
              name: w.name,
              email: w.email,
              role: (w.isGuestSpeaker ? "guest_speaker" : w.role || "guest") as EventWaitingParticipant["role"],
              isGuestSpeaker: Boolean(w.isGuestSpeaker),
              sessionId: matchedEvent?.liveSessionId,
              requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
              status: "waiting",
            })),
          );
        } else if (parsed.type === "waiting-room-admitted") {
          const myId = currentUser?.id || guestIdentity?.id;
          const admittedIds = Array.isArray(parsed.admittedUserIds) ? parsed.admittedUserIds : [];
          if (parsed.all || (myId && (parsed.userId === myId || admittedIds.includes(myId)))) {
            setServerAdmittedLocally(true);
            setServerRejectedLocally(false);
            setServerRoomStatus("active");
          }
          if (parsed.all) {
            setServerWaitingList([]);
          } else if (parsed.userId || admittedIds.length > 0) {
            const removeSet = new Set<string>([...admittedIds, ...(parsed.userId ? [parsed.userId] : [])]);
            setServerWaitingList((prev) => prev.filter((p) => !removeSet.has(p.userId)));
          }
        } else if (parsed.type === "waiting-room-rejected") {
          const myId = currentUser?.id || guestIdentity?.id;
          if (myId && parsed.userId === myId) {
            setServerAdmittedLocally(false);
            setServerRejectedLocally(true);
          }
          if (parsed.userId) {
            setServerWaitingList((prev) => prev.filter((p) => p.userId !== parsed.userId));
          }
        }
      } catch {
        /* ignore */
      }
    };
    es.addEventListener("room-status", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { status?: string; hostPresent?: boolean };
        applyStatus(parsed.status);
      } catch {
        /* ignore */
      }
    });
    es.addEventListener("room-ended", () => {
      setServerRoomStatus("ended");
    });

    return () => {
      disposed = true;
      es.close();
    };
  }, [
    canonicalRoomName,
    isHostUser,
    matchedEvent?.id,
    matchedEvent?.courseId,
    matchedEvent?.liveSessionActive,
    matchedEvent?.liveSessionId,
    matchedCourse?.id,
    queryCourseId,
    queryEventId,
    isEventSession,
    latchedInCallKey,
    currentUser?.id,
    guestIdentity?.id,
  ]);

  // Continuous 15s host heartbeat so backend hostPresent never expires while host is present
  useEffect(() => {
    if (!isHostUser || !canonicalRoomName) return;
    const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
    const entityEventId = matchedEvent?.id || queryEventId || undefined;
    const sendBeat = () => {
      void sendHostHeartbeat(canonicalRoomName, {
        courseId: entityCourseId,
        eventId: entityEventId,
        isHost: true,
        role: "host",
      });
    };
    sendBeat();
    const iv = window.setInterval(sendBeat, 15_000);
    return () => window.clearInterval(iv);
  }, [
    isHostUser,
    canonicalRoomName,
    matchedEvent?.courseId,
    matchedCourse?.id,
    queryCourseId,
    matchedEvent?.id,
    queryEventId,
  ]);

  // Real-time fetch & resilient periodic sync of server waiting room so zero backlog is ever unseen or stuck
  useEffect(() => {
    if (!canonicalRoomName) return;
    let active = true;
    const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
    const entityEventId = matchedEvent?.id || queryEventId || undefined;
    const myId = currentUser?.id || activeRecognizedSpeakerAccount?.id || guestIdentity?.id;

    const syncFromServer = () => {
      fetchServerWaitingRoom(canonicalRoomName, {
        eventId: entityEventId,
        courseId: entityCourseId,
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
                sessionId: matchedEvent?.liveSessionId,
                requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
                status: "waiting",
              })),
            );
          }
          if (myId && Array.isArray(res?.all)) {
            const mine = res.all.find((entry) => entry.userId === myId);
            if (mine?.status === "admitted") {
              setServerAdmittedLocally(true);
              setServerRejectedLocally(false);
              setServerRoomStatus("active");
            } else if (mine?.status === "rejected") {
              setServerAdmittedLocally(false);
              setServerRejectedLocally(true);
            }
          }
        })
        .catch(() => {});
    };

    syncFromServer();
    const pollIntervalMs = !isHostUser && !serverAdmittedLocally ? 2_500 : 6_000;
    const pollIv = window.setInterval(syncFromServer, pollIntervalMs);
    return () => {
      active = false;
      window.clearInterval(pollIv);
    };
  }, [
    canonicalRoomName,
    isHostUser,
    serverAdmittedLocally,
    matchedEvent?.id,
    matchedEvent?.courseId,
    matchedEvent?.liveSessionId,
    matchedCourse?.id,
    queryCourseId,
    queryEventId,
    currentUser?.id,
    activeRecognizedSpeakerAccount?.id,
    guestIdentity?.id,
  ]);

  // Event security, host activation & waiting-room state
  const eventType = matchedEvent ? normaliseEventType(matchedEvent) : "go_live";
  const activeParticipantId =
    currentUser?.id ||
    (isGuestSpeaker ? activeRecognizedSpeakerAccount?.id || guestIdentity?.id : undefined);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const eventAvailability = useMemo(
    () =>
      matchedEvent
        ? evaluateEventAvailability(matchedEvent, new Date(nowMs))
        : null,
    [matchedEvent, nowMs],
  );
  const isEventScheduleBlocked = Boolean(
    eventAvailability && !eventAvailability.canJoinOrStart,
  );

  const isCourseLiveActive = Boolean(
    matchedCourse &&
      scheduleEvents.some((evt) => evt.courseId === matchedCourse.id && evt.isActive),
  );
  const isEventLive =
    Boolean(matchedEvent?.liveSessionActive) || serverRoomStatus === "active";
  const isServerEndedWithoutFirestoreRestart =
    serverRoomStatus === "ended" &&
    !(matchedEvent?.liveSessionActive && !matchedEvent?.liveEndedAt);
  const isSessionLive = Boolean(
    !isEventScheduleBlocked &&
      !isServerEndedWithoutFirestoreRestart &&
      (isHostUser ||
        (isEventSession
          ? isEventLive
          : (matchedEvent?.liveSessionActive || isCourseLiveActive || serverRoomStatus === "active"))),
  );

  // Hosts entering LiveRoomPage activate the backend room and event live session automatically
  const hasActivatedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isHostUser || isWaitingForEventHydration || isEventScheduleBlocked || !canonicalRoomName) return;
    const activationKey = `${matchedEvent?.id || canonicalRoomName}_${matchedEvent?.liveSessionId || "init"}`;
    if (hasActivatedSessionRef.current !== activationKey) {
      hasActivatedSessionRef.current = activationKey;
      markWebRtcRoomActive(canonicalRoomName, {
        courseId: matchedEvent?.courseId || matchedCourse?.id || queryCourseId,
        eventId: matchedEvent?.id || queryEventId || undefined,
        isHost: true,
        role: "host",
      }).catch(() => {});
      if (matchedEvent && !matchedEvent.liveSessionActive) {
        startEventLiveSession(matchedEvent.id).catch(() => {});
      }
    }
  }, [
    isHostUser,
    isWaitingForEventHydration,
    isEventScheduleBlocked,
    canonicalRoomName,
    matchedEvent,
    matchedCourse?.id,
    queryCourseId,
    queryEventId,
    startEventLiveSession,
  ]);

  // Verify direct host/moderator call-in invitation (?callInId=...) so called-in users bypass waiting rooms seamlessly
  useEffect(() => {
    if (!queryCallInId || !canonicalRoomName || !activeParticipantId || isHostUser) return;
    let cancelled = false;
    void verifyLiveCallInAdmission({
      callInId: queryCallInId,
      roomName: canonicalRoomName,
      userId: activeParticipantId,
      courseId: matchedEvent?.courseId || matchedCourse?.id || queryCourseId,
      eventId: matchedEvent?.id || queryEventId || undefined,
    }).then((admitted) => {
      if (cancelled || !admitted) return;
      setCallInVerifiedLocally(true);
      setServerAdmittedLocally(true);
      setServerRejectedLocally(false);
      setServerRoomStatus("active");
    });
    return () => {
      cancelled = true;
    };
  }, [
    queryCallInId,
    canonicalRoomName,
    activeParticipantId,
    isHostUser,
    matchedEvent?.courseId,
    matchedEvent?.id,
    matchedCourse?.id,
    queryCourseId,
    queryEventId,
  ]);

  const waitingStatus =
    serverAdmittedLocally || callInVerifiedLocally
      ? "admitted"
      : serverRejectedLocally
      ? "rejected"
      : matchedEvent
      ? getWaitingRoomStatus(matchedEvent.id, activeParticipantId)
      : null;
  const attending = matchedEvent && activeParticipantId
    ? isAttending(matchedEvent.id, activeParticipantId)
    : false;
  // Merge Firestore + real-time server waiting lists so EVERY waiting participant is shown with zero unseen backlog
  const allWaitingParticipants: EventWaitingParticipant[] = useMemo(() => {
    const firestoreWaitingParticipants = matchedEvent
      ? getWaitingParticipants(matchedEvent.id)
      : [];
    const map = new Map<string, EventWaitingParticipant>();
    const isSuppressed = (userId: string, requestedAt?: string) => {
      const resolved = resolvedWaitingIds[userId];
      if (!resolved) return false;
      const reqMs = new Date(requestedAt || 0).getTime();
      return reqMs <= resolved.at;
    };
    for (const wp of firestoreWaitingParticipants) {
      if ((wp.status === "waiting" || !wp.status) && !isSuppressed(wp.userId, wp.requestedAt)) {
        map.set(wp.userId, wp);
      }
    }
    for (const sw of serverWaitingList) {
      if ((sw.status === "waiting" || !sw.status) && !isSuppressed(sw.userId, sw.requestedAt)) {
        const existing = map.get(sw.userId);
        map.set(sw.userId, existing ? { ...existing, ...sw, name: sw.name || existing.name } : sw);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.requestedAt || 0).getTime() - new Date(b.requestedAt || 0).getTime(),
    );
  }, [matchedEvent, getWaitingParticipants, serverWaitingList, resolvedWaitingIds]);

  const filteredWaitingParticipants = useMemo(() => {
    const q = waitingSearchQuery.trim().toLowerCase();
    if (!q) return allWaitingParticipants;
    return allWaitingParticipants.filter((wp) =>
      `${wp.name || ""} ${wp.email || ""} ${wp.role || ""}`.toLowerCase().includes(q),
    );
  }, [allWaitingParticipants, waitingSearchQuery]);

  // Guest speakers MUST go through the waiting room on every session (temporary admittance only)
  const needsWaitingRoom = Boolean(
    matchedEvent && !isHostUser && (eventType === "go_live" || isGuestSpeaker),
  );
  const isAdmittedGoLive =
    !needsWaitingRoom ||
    waitingStatus === "admitted" ||
    serverAdmittedLocally ||
    attending;

  const handleAcceptWaitingUser = useCallback(
    async (userId: string) => {
      setResolvedWaitingIds((prev) => ({
        ...prev,
        [userId]: { status: "admitted", at: Date.now() + 1500 },
      }));
      setServerWaitingList((prev) => prev.filter((p) => p.userId !== userId));
      const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
      const entityEventId = matchedEvent?.id || queryEventId || undefined;
      await admitServerWaitingRoom(canonicalRoomName, userId, false, {
        eventId: entityEventId,
        courseId: entityCourseId,
      });
      if (matchedEvent) {
        await acceptWaitingRoomUser(matchedEvent.id, userId);
      }
    },
    [
      canonicalRoomName,
      matchedEvent,
      matchedCourse?.id,
      queryCourseId,
      queryEventId,
      acceptWaitingRoomUser,
    ],
  );

  const handleAcceptAllWaiting = useCallback(async () => {
    setIsBusy(true);
    try {
      const nowPlus = Date.now() + 1500;
      const idsToResolve: Record<string, { status: "admitted"; at: number }> = {};
      allWaitingParticipants.forEach((wp) => {
        idsToResolve[wp.userId] = { status: "admitted", at: nowPlus };
      });
      setResolvedWaitingIds((prev) => ({ ...prev, ...idsToResolve }));
      setServerWaitingList([]);
      const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
      const entityEventId = matchedEvent?.id || queryEventId || undefined;
      await admitServerWaitingRoom(canonicalRoomName, undefined, true, {
        eventId: entityEventId,
        courseId: entityCourseId,
      });
      if (matchedEvent) {
        await acceptAllWaitingRoom(matchedEvent.id);
      }
    } finally {
      setIsBusy(false);
    }
  }, [
    allWaitingParticipants,
    canonicalRoomName,
    matchedEvent,
    matchedCourse?.id,
    queryCourseId,
    queryEventId,
    acceptAllWaitingRoom,
  ]);

  const handleRejectWaitingUser = useCallback(
    async (userId: string) => {
      setResolvedWaitingIds((prev) => ({
        ...prev,
        [userId]: { status: "rejected", at: Date.now() + 1500 },
      }));
      setServerWaitingList((prev) => prev.filter((p) => p.userId !== userId));
      const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
      const entityEventId = matchedEvent?.id || queryEventId || undefined;
      await rejectServerWaitingRoom(canonicalRoomName, userId, {
        eventId: entityEventId,
        courseId: entityCourseId,
      });
      if (matchedEvent) {
        await rejectWaitingRoomUser(matchedEvent.id, userId);
      }
    },
    [
      canonicalRoomName,
      matchedEvent,
      matchedCourse?.id,
      queryCourseId,
      queryEventId,
      rejectWaitingRoomUser,
    ],
  );

  const roleForWaiting: "guest_speaker" | "student" | "guest" | "instructor" = isGuestSpeaker
    ? "guest_speaker"
    : currentUser
    ? currentUser.role === "instructor" ||
      currentUser.role === "org_admin" ||
      currentUser.role === "organization"
      ? "instructor"
      : "student"
    : "guest";

  const dispatchWaitingRoomRequest = useCallback(
    async (opts?: { forceRequest?: boolean; name?: string; email?: string }) => {
      if (!activeParticipantId) return;
      setIsBusy(true);
      setDuplicateJoinError(null);
      try {
        if (opts?.forceRequest) {
          setServerAdmittedLocally(false);
          setServerRejectedLocally(false);
        }
        const reqName = (opts?.name ?? participantName).trim() || "Participant";
        const reqEmail = opts?.email !== undefined ? opts.email || undefined : participantEmail;
        const entityCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
        const entityEventId = matchedEvent?.id || queryEventId || undefined;

        const serverRes = await requestServerWaitingRoom(
          canonicalRoomName,
          {
            userId: activeParticipantId,
            name: reqName,
            email: reqEmail,
            role: roleForWaiting,
            isGuestSpeaker,
            forceRequest: opts?.forceRequest,
          },
          { eventId: entityEventId, courseId: entityCourseId },
        );

        if (serverRes?.status === "DUPLICATE_EMAIL_IN_CALL") {
          setDuplicateJoinError(
            serverRes.error ||
              "This email address is already active in this live call. You cannot join the same live call twice.",
          );
          return;
        }

        if (matchedEvent) {
          await requestJoinEvent(
            matchedEvent.id,
            {
              id: activeParticipantId,
              name: reqName,
              email: reqEmail,
              role: roleForWaiting,
              isGuestSpeaker,
            },
            { forceRequest: opts?.forceRequest },
          );
        }
      } finally {
        setIsBusy(false);
      }
    },
    [
      canonicalRoomName,
      matchedEvent,
      matchedCourse?.id,
      queryCourseId,
      queryEventId,
      activeParticipantId,
      requestJoinEvent,
      participantName,
      participantEmail,
      roleForWaiting,
      isGuestSpeaker,
    ],
  );

  // Automatically place signed-in or returning attendees/guest speakers into the waiting room once session is live.
  // Also, if a participant was kicked/declined on a prior visit and reuses the invite link (new location.key),
  // automatically send a fresh waiting list request on arrival.
  const autoRequestedWaitingIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!matchedEvent || !needsWaitingRoom || !isSessionLive) return;
    if (isHostUser || isAdmittedGoLive || duplicateJoinError) return;
    if (!activeParticipantId) return;
    if (!currentUser && !(isGuestSpeaker && hasEnteredName)) return;

    const visitKey = `${location.key}:${matchedEvent.id}:${matchedEvent.liveSessionId || "s"}:${activeParticipantId}`;
    const shouldForceRetryOnVisit =
      (waitingStatus === "rejected" && visitRetryKeyRef.current !== visitKey) ||
      pendingForcedRequestRef.current;

    if (waitingStatus !== null && waitingStatus !== "waiting" && !shouldForceRetryOnVisit) {
      return;
    }

    const reqKey = `${matchedEvent.id}_${matchedEvent.liveSessionId || "s"}_${activeParticipantId}`;
    if (!shouldForceRetryOnVisit && autoRequestedWaitingIdsRef.current.has(reqKey)) return;

    autoRequestedWaitingIdsRef.current.add(reqKey);
    if (waitingStatus === "rejected") {
      visitRetryKeyRef.current = visitKey;
    }
    pendingForcedRequestRef.current = false;

    void (async () => {
      const serverRes = await requestServerWaitingRoom(
        canonicalRoomName,
        {
          userId: activeParticipantId,
          name: participantName,
          email: participantEmail,
          role: roleForWaiting,
          isGuestSpeaker,
          forceRequest: shouldForceRetryOnVisit,
        },
        {
          eventId: matchedEvent.id,
          courseId: matchedEvent.courseId || queryCourseId,
        },
      );

      if (serverRes?.status === "DUPLICATE_EMAIL_IN_CALL") {
        autoRequestedWaitingIdsRef.current.delete(reqKey);
        setDuplicateJoinError(
          serverRes.error ||
            "This email address is already active in this live call. You cannot join the same live call twice.",
        );
        return;
      }

      if (waitingStatus !== "waiting" || shouldForceRetryOnVisit) {
        requestJoinEvent(
          matchedEvent.id,
          {
            id: activeParticipantId,
            name: participantName,
            email: participantEmail,
            role: roleForWaiting,
            isGuestSpeaker,
          },
          { forceRequest: shouldForceRetryOnVisit },
        ).catch(() => {
          autoRequestedWaitingIdsRef.current.delete(reqKey);
        });
      }
    })();
  }, [
    location.key,
    canonicalRoomName,
    queryCourseId,
    matchedEvent,
    needsWaitingRoom,
    isSessionLive,
    isHostUser,
    isAdmittedGoLive,
    duplicateJoinError,
    waitingStatus,
    activeParticipantId,
    currentUser,
    hasEnteredName,
    isGuestSpeaker,
    participantName,
    participantEmail,
    roleForWaiting,
    requestJoinEvent,
  ]);

  const currentSessionLatchKey = `${canonicalRoomName}::${matchedEvent?.id || matchedCourse?.id || "open"}`;
  const hasJoinedIdentity = Boolean(currentUser) || (isGuestSpeaker && hasEnteredName);
  const baseInsideCallStage =
    !isEventScheduleBlocked &&
    isSessionLive &&
    hasJoinedIdentity &&
    isAdmittedGoLive &&
    !isWaitingForEventHydration &&
    (!isEventSession || isHostUser || isEventLive);

  const isPersistentCallForThisRoom = isRoomActive(canonicalRoomName);

  // Latch the user inside the live call stage once admitted/entered and NEVER kick them out
  // automatically for any reason (only manual Leave Room / End for All clears the latch).
  const isLatchedInCall =
    latchedInCallKey === currentSessionLatchKey || isPersistentCallForThisRoom;
  useEffect(() => {
    if (baseInsideCallStage) {
      const timer = window.setTimeout(() => {
        setLatchedInCallKey((prev) => (prev === currentSessionLatchKey ? prev : currentSessionLatchKey));
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const hostExplicitlyEndedEvent =
      Boolean(matchedEvent) &&
      matchedEvent?.liveSessionActive === false &&
      Boolean(matchedEvent?.liveEndedAt);

    const participantWasInCallAndHostEnded =
      !isHostUser &&
      isLatchedInCall &&
      (isEventScheduleBlocked ||
        isServerEndedWithoutFirestoreRestart ||
        hostExplicitlyEndedEvent);

    if (participantWasInCallAndHostEnded) {
      const timer = window.setTimeout(() => {
        setHostEndedCallNoticeKey(currentSessionLatchKey);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [
    baseInsideCallStage,
    currentSessionLatchKey,
    isLatchedInCall,
    isEventScheduleBlocked,
    isServerEndedWithoutFirestoreRestart,
    matchedEvent,
    isHostUser,
  ]);

  const isShowingHostEndedCallNotice = hostEndedCallNoticeKey === currentSessionLatchKey;
  const resolvedEventDetailsPath = matchedEvent?.id
    ? getEventDetailsPath(matchedEvent.id)
    : queryEventId
    ? getEventDetailsPath(queryEventId)
    : "/events";

  const anytimeEventDurationMins = useMemo(() => {
    if (!matchedEvent || normaliseScheduleType(matchedEvent) !== "continuous_anytime") {
      return null;
    }
    const mins = resolveEventDurationMinutes(matchedEvent);
    return mins && mins > 0 ? mins : null;
  }, [matchedEvent]);

  const anytimeAnchorKey =
    matchedEvent && anytimeEventDurationMins
      ? `${matchedEvent.id}:${matchedEvent.liveSessionId || "open"}:${anytimeEventDurationMins}`
      : null;

  const [anytimeFallbackEnd, setAnytimeFallbackEnd] = useState<{ key: string; endAtMs: number } | null>(null);
  useEffect(() => {
    if (!anytimeAnchorKey || !anytimeEventDurationMins || matchedEvent?.liveStartedAt) return;
    const timer = window.setTimeout(() => {
      setAnytimeFallbackEnd((prev) =>
        prev?.key === anytimeAnchorKey
          ? prev
          : { key: anytimeAnchorKey, endAtMs: Date.now() + anytimeEventDurationMins * 60_000 },
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [anytimeAnchorKey, anytimeEventDurationMins, matchedEvent?.liveStartedAt]);

  const activeScheduledEndAtMs = useMemo(() => {
    if (matchedEvent) {
      if (eventAvailability?.endCutoffAt) {
        return eventAvailability.endCutoffAt.getTime();
      }
      if (anytimeEventDurationMins) {
        const startedAtMs = matchedEvent.liveStartedAt
          ? new Date(matchedEvent.liveStartedAt).getTime()
          : NaN;
        if (!Number.isNaN(startedAtMs) && startedAtMs > 0) {
          return startedAtMs + anytimeEventDurationMins * 60_000;
        }
        if (anytimeFallbackEnd && anytimeFallbackEnd.key === anytimeAnchorKey) {
          return anytimeFallbackEnd.endAtMs;
        }
      }
      return undefined;
    }
    if (matchedCourse) {
      const activeSlot =
        scheduleEvents.find(
          (evt) => evt.courseId === matchedCourse.id && !evt.id.startsWith("live_") && isEventLiveActive(evt),
        ) || null;
      return getScheduleSlotEndMs(activeSlot) ?? undefined;
    }
    return undefined;
  }, [
    matchedEvent,
    eventAvailability?.endCutoffAt,
    anytimeEventDurationMins,
    anytimeFallbackEnd,
    anytimeAnchorKey,
    matchedCourse,
    scheduleEvents,
  ]);

  const isInsideCallStage =
    baseInsideCallStage ||
    isLatchedInCall ||
    isShowingHostEndedCallNotice;

  const liveUserRole = isGuestSpeaker
    ? "guest_speaker"
    : isHostUser
    ? "instructor"
    : currentUser?.role || "guest";
  const resolvedCourseId = matchedEvent?.courseId || matchedCourse?.id || queryCourseId;
  const resolvedEventId = isEventSession ? matchedEvent?.id || queryEventId || undefined : undefined;
  const liveReturnUrl = `${location.pathname}${location.search || ""}`;

  // Mount & continuously sync this live call into the root PersistentLiveCallHost so moving
  // anywhere in the app transitions the call to floating PiP without ever disconnecting.
  useEffect(() => {
    if (!isInsideCallStage || !canonicalRoomName) return;
    clearPendingWaitingRoom(canonicalRoomName);
    startOrSyncCall(
      {
        canonicalRoomName,
        roomName: canonicalRoomName,
        originPath: location.pathname,
        returnUrl: liveReturnUrl,
        participantName,
        participantEmail,
        participantUserId: activeParticipantId,
        userRole: liveUserRole,
        isHost: isHostUser,
        courseId: resolvedCourseId,
        courseTitle: isEventSession ? undefined : matchedCourse?.title,
        eventId: resolvedEventId,
        eventTitle: isEventSession ? matchedEvent?.title : undefined,
        initialVideoEnabled: false,
        initialAudioEnabled: false,
        isGuestSpeaker,
        waitingParticipants: allWaitingParticipants,
        externalHostEndedCall: isShowingHostEndedCallNotice,
        scheduledEndAtMs: activeScheduledEndAtMs,
      },
      {
        onAcceptWaitingUser: handleAcceptWaitingUser,
        onRejectWaitingUser: handleRejectWaitingUser,
        onAcceptAllWaiting: handleAcceptAllWaiting,
        onHostEndedCall: () => {
          setLatchedInCallKey(null);
          setHostEndedCallNoticeKey(null);
        },
        onLeaveOnly: () => {
          setLatchedInCallKey(null);
          setHostEndedCallNoticeKey(null);
          endActiveCall();
          if (!isHostUser && currentUser) {
            if (isEventSession && matchedEvent) {
              dispatchFeedbackPrompt({
                kind: "event_review",
                eventId: matchedEvent.id,
                eventTitle: matchedEvent.title,
              });
            } else if (matchedCourse) {
              dispatchFeedbackPrompt({
                kind: "course_review",
                courseId: matchedCourse.id,
                courseTitle: matchedCourse.title,
              });
            }
          }
          const currentPath =
            typeof window !== "undefined"
              ? decodeURIComponent(window.location.pathname).replace(/\/+$/, "") || "/"
              : "";
          const originPath = decodeURIComponent(location.pathname).replace(/\/+$/, "") || "/";
          if (!currentPath || currentPath === originPath || currentPath.startsWith("/live")) {
            navigate(
              isEventSession
                ? resolvedEventDetailsPath
                : matchedCourse
                ? `/course/${matchedCourse.id}`
                : "/",
            );
          }
        },
        onClose: () => {
          setLatchedInCallKey(null);
          setHostEndedCallNoticeKey(null);
          endActiveCall();
          if (!isHostUser && currentUser) {
            if (isEventSession && matchedEvent) {
              dispatchFeedbackPrompt({
                kind: "event_review",
                eventId: matchedEvent.id,
                eventTitle: matchedEvent.title,
              });
            } else if (matchedCourse) {
              dispatchFeedbackPrompt({
                kind: "course_review",
                courseId: matchedCourse.id,
                courseTitle: matchedCourse.title,
              });
            }
          }
          navigate(
            isEventSession
              ? resolvedEventDetailsPath
              : matchedCourse
              ? `/course/${matchedCourse.id}`
              : "/",
          );
        },
      },
    );
  }, [
    isInsideCallStage,
    canonicalRoomName,
    location.pathname,
    liveReturnUrl,
    participantName,
    participantEmail,
    activeParticipantId,
    liveUserRole,
    isHostUser,
    resolvedCourseId,
    isEventSession,
    matchedCourse,
    resolvedEventId,
    matchedEvent,
    isGuestSpeaker,
    allWaitingParticipants,
    isShowingHostEndedCallNotice,
    activeScheduledEndAtMs,
    handleAcceptWaitingUser,
    handleRejectWaitingUser,
    handleAcceptAllWaiting,
    currentSessionLatchKey,
    currentUser,
    resolvedEventDetailsPath,
    navigate,
    startOrSyncCall,
    endActiveCall,
  ]);

  return (
    <div className="space-y-3 sm:space-y-5 animate-in fade-in duration-300">
      {/* Top Header & Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs p-3.5 sm:p-5">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1">
          <Link
            to={isEventSession ? "/events" : "/courses"}
            className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700/60 transition shrink-0"
            title={isEventSession ? "Back to Events" : "Back to Courses"}
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <div className="min-w-0 flex-1">
            <div className="flex items-center space-x-2 min-w-0">
              <Radio className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
              <h1 className="text-sm sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
                {matchedEvent?.title ||
                  matchedCourse?.title ||
                  (isEventSession ? "Live Event" : "Live Class")}
              </h1>
            </div>

            <div className="hidden sm:flex items-center space-x-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap gap-y-1">
              <span className="inline-flex items-center text-[#0078d4] dark:text-[#04a4ec] font-semibold">
                <Globe className="w-3.5 h-3.5 mr-1" />
                {matchedEvent
                  ? eventType === "go_live"
                    ? "Live Event Session"
                    : "Private Event Session"
                  : matchedCourse
                  ? "Live Class Session"
                  : isEventSession
                  ? "Live Event Session"
                  : "Live Class Session"}
              </span>
              {!currentUser && isGuestSpeaker && hasEnteredName && (
                <span className="text-slate-400">
                  · Connected as: <strong className="text-slate-700 dark:text-slate-200">{participantName}</strong>
                  <span className="ml-1 text-purple-600 dark:text-purple-400 font-bold">(Guest Speaker 🎙️)</span>
                  <button
                    type="button"
                    onClick={() => {
                      pendingForcedRequestRef.current = true;
                      setLatchedInCallKey(null);
                      setHasEnteredName(false);
                    }}
                    className="ml-2 text-[#0078d4] hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Waiting List Section for Host Moderation */}
      {isHostUser && (isEventSession || allWaitingParticipants.length > 0) && (
        <section
          aria-label="Waiting List"
          className="bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#0078d4]/10 dark:bg-[#0078d4]/20 flex items-center justify-center text-[#0078d4] dark:text-[#04a4ec]">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Waiting List
                  </h2>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${
                      allWaitingParticipants.length > 0
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {allWaitingParticipants.length > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mr-1.5 animate-pulse" />
                    )}
                    {allWaitingParticipants.length} waiting
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Every participant waiting for approval is listed here in real time.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {allWaitingParticipants.length > 4 && (
                <input
                  type="text"
                  value={waitingSearchQuery}
                  onChange={(e) => setWaitingSearchQuery(e.target.value)}
                  placeholder="Filter waiting list..."
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:ring-2 focus:ring-[#0078d4]"
                />
              )}
              {allWaitingParticipants.length > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleAcceptAllWaiting()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Accept Everyone ({allWaitingParticipants.length})</span>
                </button>
              )}
            </div>
          </div>

          {allWaitingParticipants.length === 0 ? (
            <div className="py-2.5 text-center text-xs text-slate-500 dark:text-slate-400">
              No one is waiting right now. Participants who request to join will appear here immediately.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {filteredWaitingParticipants.map((wp) => {
                const requestedLabel = wp.requestedAt
                  ? new Date(wp.requestedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "";
                return (
                  <div
                    key={wp.userId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 rounded-xl p-3 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-[#0078d4]/15 text-[#0078d4] dark:text-[#04a4ec] font-bold text-xs flex items-center justify-center shrink-0">
                        {(wp.name || "P").charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {wp.name}
                        </p>
                        {wp.email && (
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {wp.email}
                          </p>
                        )}
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span
                            className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded ${
                              wp.isGuestSpeaker || (wp.role as string) === "guest_speaker"
                                ? "bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300"
                                : wp.role === "student"
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300"
                                : wp.role === "instructor"
                                ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                                : "bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {wp.isGuestSpeaker || (wp.role as string) === "guest_speaker"
                              ? "Guest Speaker 🎙️"
                              : wp.role === "student"
                              ? "Student"
                              : wp.role === "instructor"
                              ? "Instructor"
                              : wp.role === "guest"
                              ? "Guest"
                              : "Attendee"}
                          </span>
                          {requestedLabel && (
                            <span className="text-[9px] text-slate-400">{requestedLabel}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAcceptWaitingUser(wp.userId)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition shadow-xs cursor-pointer"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRejectWaitingUser(wp.userId)}
                        className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-[11px] font-bold transition cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Main Content:
          Case A: Google Meet-style Pre-Join Lobby (Guest Speaker enters Name/Email; Attendee Invite requires Student or Instructor account in-place)
          Case B: Waiting Room Gate (If host moderation is active)
          Case C: Video Call Viewport (<LiveKitCall>)
      */}
      {!isLatchedInCall && showPreJoinLobby ? (
        <div className="bg-white dark:bg-slate-800 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden max-w-4xl mx-auto p-4 sm:p-10">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8 items-center">
            {/* Left: Video / Audio Preview (Google Meet Style) */}
            <div className="space-y-4">
              <div className="relative aspect-video bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center shadow-inner">
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover mirror ${
                    previewCamOff || cameraPermissionError ? "hidden" : "block"
                  }`}
                />

                {(previewCamOff || cameraPermissionError) && (
                  <div className="text-center p-6 space-y-2">
                    <div className="w-20 h-20 rounded-full bg-indigo-600 text-white font-extrabold text-2xl flex items-center justify-center mx-auto shadow-lg">
                      {((isGuestSpeaker ? guestNameInput : attendeeName).trim().charAt(0) || "B").toUpperCase()}
                    </div>
                    <p className="text-xs text-slate-400 font-medium">
                      {cameraPermissionError ? "Camera unavailable or blocked" : "Camera is off"}
                    </p>
                  </div>
                )}

                {/* Floating Preview Controls at bottom of video */}
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center space-x-3 bg-black/60 backdrop-blur-md px-3.5 py-2 rounded-full border border-white/10 z-10">
                  <button
                    type="button"
                    onClick={togglePreviewMic}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                      previewMicMuted
                        ? "bg-red-600 text-white hover:bg-red-500"
                        : "bg-slate-700/80 text-white hover:bg-slate-600"
                    }`}
                    title={previewMicMuted ? "Unmute Microphone" : "Mute Microphone"}
                  >
                    {previewMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={togglePreviewCam}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                      previewCamOff
                        ? "bg-red-600 text-white hover:bg-red-500"
                        : "bg-slate-700/80 text-white hover:bg-slate-600"
                    }`}
                    title={previewCamOff ? "Turn Camera On" : "Turn Camera Off"}
                  >
                    {previewCamOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
                <span className="flex items-center">
                  <Volume2 className="w-3.5 h-3.5 mr-1 text-slate-400" />
                  {previewMicMuted ? "Mic muted before joining" : "Mic will be live"}
                </span>
                <span>
                  {previewCamOff ? "Camera starts disabled" : "Camera starts live"}
                </span>
              </div>

              {permissionNotice && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                  <span>{permissionNotice}</span>
                  <button
                    type="button"
                    onClick={() => void requestPreviewMedia({ video: true, audio: true })}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-[11px] cursor-pointer shrink-0"
                  >
                    Allow Camera &amp; Mic
                  </button>
                </div>
              )}
            </div>

            {/* Right: Guest Speaker Form OR In-Place Student/Instructor Signup */}
            {isGuestSpeaker ? (
              <div className="space-y-5">
                <div>
                  <span className="px-2.5 py-1 bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center">
                    <Radio className="w-3 h-3 mr-1 animate-pulse" />{" "}
                    Guest Speaker Lobby
                  </span>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white mt-2 tracking-tight">
                    Ready to join?
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Enter your name and optional email to join as a guest speaker for this session.
                  </p>
                </div>

                <form onSubmit={handlePreJoinSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Email Address (Optional — recognises existing Backpack accounts)
                    </label>
                    <input
                      type="email"
                      value={guestEmailInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGuestEmailInput(val);
                        setDuplicateJoinError(null);
                      }}
                      placeholder="you@example.com (optional)"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                    />
                  </div>

                  {matchedSpeakerAccountInLobby && (
                    <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50/80 dark:bg-emerald-950/30 flex items-start gap-2.5">
                      <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 truncate">
                            Account Recognised: {matchedSpeakerAccountInLobby.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-purple-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                            Speaker
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                          Your existing Backpack account will be used to join this live session with the Speaker banner.
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required={!matchedSpeakerAccountInLobby}
                      autoFocus
                      readOnly={Boolean(matchedSpeakerAccountInLobby)}
                      value={matchedSpeakerAccountInLobby ? matchedSpeakerAccountInLobby.name : guestNameInput}
                      onChange={(e) => setGuestNameInput(e.target.value)}
                      placeholder="Enter your full name (e.g. Dr. Sarah Jenkins)"
                      className={`w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4] ${
                        matchedSpeakerAccountInLobby ? "opacity-85 cursor-not-allowed" : ""
                      }`}
                    />
                  </div>

                  <div className="p-3 rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50/50 dark:bg-purple-950/20">
                    <span className="text-xs font-bold text-purple-900 dark:text-purple-200">
                      Joining via Guest Speaker Invite Link 🎙️
                    </span>
                    <p className="text-[11px] text-purple-700 dark:text-purple-300 mt-0.5">
                      Guest speaker admittance is temporary per session and requires host approval in the waiting room.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={!(matchedSpeakerAccountInLobby?.name || guestNameInput.trim())}
                    className="w-full py-3.5 px-6 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white font-bold text-sm transition shadow-md hover:shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>
                      {matchedSpeakerAccountInLobby
                        ? `Join as ${matchedSpeakerAccountInLobby.name} (Speaker)`
                        : isEventSession
                        ? "Join Event"
                        : "Join Class"}
                    </span>
                  </button>
                </form>

                <div className="text-center pt-2">
                  <p className="text-[11px] text-slate-500">
                    Already have an account?{" "}
                    <Link to={buildLoginRedirectUrl()} className="text-[#0078d4] font-semibold hover:underline">
                      Sign in here
                    </Link>
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <span className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center">
                    <Radio className="w-3 h-3 mr-1 animate-pulse" />{" "}
                    {isEventSession ? "Live Event Access" : "Live Class Access"}
                  </span>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white mt-2 tracking-tight">
                    {attendeeAuthMode === "signup"
                      ? "Create a Student or Instructor account to join"
                      : "Sign in to join this session"}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Complete quick sign up right here without leaving this live link.
                  </p>
                </div>

                {/* Mode Switch Tabs */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setAttendeeAuthMode("signup");
                      setAttendeeAuthError("");
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                      attendeeAuthMode === "signup"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttendeeAuthMode("login");
                      setAttendeeAuthError("");
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                      attendeeAuthMode === "login"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    Log In
                  </button>
                </div>

                {attendeeAuthError && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{attendeeAuthError}</span>
                  </div>
                )}

                <form onSubmit={handleAttendeeAuthSubmit} className="space-y-3.5">
                  {attendeeAuthMode === "signup" && (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                          Account Type *
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setAttendeeRole("student")}
                            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                              attendeeRole === "student"
                                ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300"
                            }`}
                          >
                            <GraduationCap className="w-4 h-4" />
                            <span>Student</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttendeeRole("instructor")}
                            className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                              attendeeRole === "instructor"
                                ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300"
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
                          autoFocus
                          value={attendeeName}
                          onChange={(e) => setAttendeeName(e.target.value)}
                          placeholder="Enter your full name"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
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
                      value={attendeeEmail}
                      onChange={(e) => setAttendeeEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showAttendeePassword ? "text" : "password"}
                        required
                        minLength={attendeeAuthMode === "signup" ? 6 : undefined}
                        value={attendeePassword}
                        onChange={(e) => setAttendeePassword(e.target.value)}
                        placeholder={attendeeAuthMode === "signup" ? "At least 6 characters" : "Enter your password"}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAttendeePassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showAttendeePassword ? "Hide password" : "Show password"}
                      >
                        {showAttendeePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={attendeeAuthLoading}
                    className="w-full py-3.5 px-6 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white font-bold text-sm transition shadow-md hover:shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    {attendeeAuthLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{attendeeAuthMode === "signup" ? "Creating account..." : "Signing in..."}</span>
                      </>
                    ) : (
                      <>
                        <Video className="w-4 h-4" />
                        <span>
                          {attendeeAuthMode === "signup"
                            ? isEventSession
                              ? "Create Account & Join Event"
                              : "Create Account & Join Class"
                            : isEventSession
                            ? "Sign In & Join Event"
                            : "Sign In & Join Class"}
                        </span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      ) : !isLatchedInCall && isWaitingForEventHydration ? (
        <div className="rounded-2xl sm:rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-white dark:bg-slate-800/80 p-5 sm:p-10 text-center max-w-xl mx-auto space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-full border-4 border-[#0078d4]/20 border-t-[#0078d4] animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {isEventSession
              ? "Verifying live event & waiting room access..."
              : "Verifying live class access..."}
          </p>
        </div>
      ) : !isLatchedInCall && isUnresolvedSession ? (
        <div className="rounded-2xl sm:rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-white dark:bg-slate-800/80 p-5 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
            {isEventSession ? "Live Event Not Found" : "Live Class Not Found"}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isEventSession
              ? "We could not connect this invite link to an active live event. Check your network connection and try again, or ask the host for a valid event invite link."
              : "We could not connect this link to an active live class. Check your network connection and try again, or ask the instructor for a valid class link."}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setHydrationTimedOut(false);
                refreshData().catch(() => {});
                setTimeout(() => setHydrationTimedOut(true), 5000);
              }}
              className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition cursor-pointer"
            >
              Retry Connection
            </button>
            <Link
              to={isEventSession ? "/events" : "/courses"}
              className="inline-flex items-center px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
            >
              {isEventSession ? "Back to Events" : "Back to Courses"}
            </Link>
          </div>
        </div>
      ) : !isLatchedInCall && isEventScheduleBlocked && eventAvailability && !isShowingHostEndedCallNotice ? (
        <div className="rounded-2xl sm:rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-white dark:bg-slate-800/80 p-5 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
          <div
            className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto ${
              eventAvailability.isExpired
                ? "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400"
                : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400"
            }`}
          >
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
            {eventAvailability.isExpired
              ? "This Event Has Ended"
              : "Event Opens 30 Minutes Before Start Time"}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {eventAvailability.lockReason}
          </p>
          <div className="pt-2">
            <Link
              to="/events"
              className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition"
            >
              Back to Events
            </Link>
          </div>
        </div>
      ) : !isLatchedInCall && !isSessionLive && !isShowingHostEndedCallNotice ? (
        <div className="rounded-2xl sm:rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-white dark:bg-slate-800/80 p-5 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Hourglass className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
            {isEventSession
              ? "Waiting for Host to Start Event"
              : "Waiting for Instructor to Start Class"}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isEventSession
              ? "This live event has not been started or restarted by the host yet. You will be connected automatically as soon as the host starts the session."
              : "This live class has not been started or restarted by the instructor yet. Please wait for the session to begin."}
          </p>
          <div className="pt-2">
            <Link
              to={isEventSession ? "/events" : matchedCourse ? `/course/${matchedCourse.id}` : "/courses"}
              className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition"
            >
              {isEventSession ? "Back to Events" : "Back to Courses"}
            </Link>
          </div>
        </div>
      ) : !isLatchedInCall && duplicateJoinError ? (
        <div className="rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-slate-800/80 p-8 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
            Already Active in This Live Call
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {duplicateJoinError}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setDuplicateJoinError(null);
                void dispatchWaitingRoomRequest({ forceRequest: true });
              }}
              className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition cursor-pointer"
            >
              Try Again
            </button>
            <Link
              to={isEventSession ? resolvedEventDetailsPath : matchedCourse ? `/course/${matchedCourse.id}` : "/"}
              className="inline-flex items-center px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
            >
              Return
            </Link>
          </div>
        </div>
      ) : matchedEvent && !isInsideCallStage && !isAdmittedGoLive && !isShowingHostEndedCallNotice ? (
        <div className="rounded-2xl sm:rounded-3xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-white dark:bg-slate-800/80 p-5 sm:p-10 text-center max-w-xl mx-auto space-y-5 shadow-xs">
          {isGuestSpeaker && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-100 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-700/60 text-purple-700 dark:text-purple-300 text-xs font-bold">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>
                {currentUser || activeRecognizedSpeakerAccount
                  ? "Speaker · Recognised Backpack Account"
                  : "Guest Speaker"}
              </span>
            </div>
          )}
          {waitingStatus === "rejected" ? (
            <>
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                <XCircle className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                Entry Request Declined
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                The event host did not admit your request for this session. You can request access again or update your details to send a new waiting room request.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void dispatchWaitingRoomRequest({ forceRequest: true })}
                  className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                >
                  {isBusy ? "Sending Request..." : "Request Access Again"}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    if (!currentUser) {
                      pendingForcedRequestRef.current = true;
                      setLatchedInCallKey(null);
                      setHasEnteredName(false);
                    } else {
                      setSignedInNameDraft(participantName);
                      setSignedInEmailDraft(participantEmail || "");
                      setIsEditingSignedInInfo(true);
                    }
                  }}
                  className="inline-flex items-center px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                >
                  Change Information
                </button>
                <Link
                  to="/events"
                  className="inline-flex items-center px-4 py-2.5 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white text-xs font-semibold transition"
                >
                  Back to Events
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Hourglass className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                You Are in the Waiting Room
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Welcome, <strong>{participantName}</strong>! Please stay on this screen.
                You will be automatically added into <strong>{matchedEvent.title}</strong> as soon as
                the host accepts you.
              </p>
              <div className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Waiting for host to accept your request…</span>
              </div>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    if (!currentUser) {
                      pendingForcedRequestRef.current = true;
                      setLatchedInCallKey(null);
                      setHasEnteredName(false);
                    } else {
                      setSignedInNameDraft(participantName);
                      setSignedInEmailDraft(participantEmail || "");
                      setIsEditingSignedInInfo((prev) => !prev);
                    }
                  }}
                  className="inline-flex items-center px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                >
                  Change Information
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    if (matchedEvent && activeParticipantId) {
                      setIsBusy(true);
                      await leaveWaitingRoom(matchedEvent.id, activeParticipantId).catch(() => {});
                      setIsBusy(false);
                    }
                    navigate(resolvedEventDetailsPath);
                  }}
                  className="inline-flex items-center px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold transition cursor-pointer"
                >
                  Leave Waiting Room
                </button>
              </div>
            </>
          )}

          {currentUser && isEditingSignedInInfo && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanName = signedInNameDraft.trim();
                if (!cleanName) return;
                const cleanEmail = signedInEmailDraft.trim();
                setSignedInNameOverride(cleanName);
                setSignedInEmailOverride(cleanEmail);
                setIsEditingSignedInInfo(false);
                void dispatchWaitingRoomRequest({
                  forceRequest: true,
                  name: cleanName,
                  email: cleanEmail,
                });
              }}
              className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 text-left space-y-3"
            >
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Update your details &amp; resend waiting room request
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={signedInNameDraft}
                  onChange={(e) => setSignedInNameDraft(e.target.value)}
                  placeholder="Your display name"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                />
                <input
                  type="email"
                  value={signedInEmailDraft}
                  onChange={(e) => setSignedInEmailDraft(e.target.value)}
                  placeholder="Email (optional)"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingSignedInInfo(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBusy || !signedInNameDraft.trim()}
                  className="px-4 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  Save &amp; Send Request
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Connected to {matchedEvent?.title || matchedCourse?.title || "Live Session"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your call stays connected in Picture-in-Picture while you browse Backpack or switch apps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setManualPiP(false)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold shadow-sm transition cursor-pointer shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Expand Full Call</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default LiveRoomPage;
