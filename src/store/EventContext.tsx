import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
} from "react";
import { collection, getDocs } from "firebase/firestore";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../lib/firebase";
import type {
  AppEvent,
  CourseReview,
  EventAttendee,
  EventCreator,
  EventFacilitator,
  EventFormatCategory,
  EventRegistration,
  EventVisibilityType,
  EventWaitingParticipant,
  Role,
} from "../types";
import { generateId } from "../lib/id";
import { normaliseEventType, supportsEventRegistration, type EventMode } from "../lib/eventMeta";
import { evaluateEventRegistrationWindow } from "../lib/eventSchedule";
import { useAppContext } from "./AppContext";
import { useAuth } from "./AuthContext";
import { isSuperAdminUser } from "../lib/approval";
import {
  getUserData,
  sanitizeForFirestore,
  updateBackpackUserField,
} from "./utils/backpackUtils";
import {
  requestServerWaitingRoom,
  admitServerWaitingRoom,
  rejectServerWaitingRoom,
} from "../lib/webrtcSignaling";
import { normalizeLiveRoomName } from "../lib/liveClass";
import { markEntityReviewed } from "../lib/testimonials";

export type {
  AppEvent,
  EventAttendee,
  EventCreator,
  EventFacilitator,
  EventFormatCategory,
  EventRegistration,
  EventVisibilityType,
  EventWaitingParticipant,
};

/** Payload accepted when creating an event (id/timestamps are generated). */
export type NewAppEvent = Omit<
  AppEvent,
  "id" | "createdAt" | "updatedAt" | "attendees"
> & {
  attendees?: EventAttendee[];
  waitingRoom?: EventWaitingParticipant[];
  registrations?: EventRegistration[];
  facilitatorId?: string;
  facilitatorName?: string;
  facilitatorEmail?: string;
  facilitators?: EventFacilitator[];
};

/** Minimal attendee info required when marking attendance or joining waiting room. */
export interface EventAttendeeInput {
  id: string;
  name: string;
  email?: string;
  role?: Role | "guest" | "guest_speaker";
  isGuestSpeaker?: boolean;
  status?: "going" | "maybe" | "not_going";
  /** Course the attendee is enrolled in (the one that grants access). */
  courseId?: string;
  /** Course name for display. */
  courseTitle?: string;
}

/** Flat, display-ready view of an event. */
export interface EventSummary {
  date: string;
  time: string;
  createdBy: string;
  title: string;
  subject: string;
  location: string;
  link: string;
  course: string;
  attendance: string;
}

interface EventContextType {
  events: AppEvent[];

  /** Create an event on the backend (`backpack/{uid}.user.course.events`) and return it. */
  addEvent: (input: NewAppEvent) => AppEvent;
  updateEvent: (
    id: string,
    updates: Partial<Omit<AppEvent, "id" | "createdAt">>,
  ) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  approveEvent: (id: string) => Promise<void>;
  rejectEvent: (id: string, reason?: string) => Promise<void>;
  clearEvents: () => void;
  getEventById: (id: string) => AppEvent | undefined;

  /** Events that belong to a specific course. */
  eventsByCourse: (courseId: string) => AppEvent[];
  /** Events sorted chronologically, excluding those already past. */
  upcomingEvents: () => AppEvent[];

  /** Direct attendance (used for Private events or already-admitted Go Live participants). */
  markAttendance: (eventId: string, attendee: EventAttendeeInput) => void;
  removeAttendance: (eventId: string, userId: string) => Promise<void>;
  inviteUserToPrivateEvent: (
    eventId: string,
    participant: {
      id: string;
      name: string;
      email?: string;
      role?: Role;
    },
  ) => Promise<{ ok: boolean; reason?: string }>;
  isAttending: (eventId: string, userId: string) => boolean;
  getAttendees: (eventId: string) => EventAttendee[];
  getAttendanceCount: (eventId: string) => number;

  /** Go Live & Per-Session Waiting Room controls. */
  startEventLiveSession: (eventId: string) => Promise<string>;
  endEventLiveSession: (eventId: string) => Promise<void>;
  requestJoinEvent: (
    eventId: string,
    participant: EventAttendeeInput,
    options?: { forceRequest?: boolean },
  ) => Promise<void>;
  leaveWaitingRoom: (eventId: string, userId: string) => Promise<void>;
  acceptWaitingRoomUser: (eventId: string, userId: string) => Promise<void>;
  acceptAllWaitingRoom: (eventId: string) => Promise<void>;
  rejectWaitingRoomUser: (eventId: string, userId: string) => Promise<void>;
  getWaitingRoomStatus: (
    eventId: string,
    userId?: string,
  ) => "waiting" | "admitted" | "rejected" | null;
  getWaitingParticipants: (eventId: string) => EventWaitingParticipant[];
  addEventReview: (
    eventId: string,
    review: { rating: number; title: string; comment: string; verified?: boolean },
  ) => Promise<void>;

  /** Pre-event registration (for webinars, conferences, summits, workshops, seminars). */
  registerForEvent: (
    eventId: string,
    participant: {
      id: string;
      name: string;
      email?: string;
      role?: Role;
    },
  ) => Promise<{ ok: boolean; reason?: string }>;
  unregisterFromEvent: (eventId: string, userId: string) => Promise<void>;
  isRegisteredForEvent: (eventId: string, userId?: string) => boolean;
  getRegisteredUsers: (eventId: string) => EventRegistration[];
  getRegistrationCount: (eventId: string) => number;
}

const isGuestSpeakerParticipant = (entry?: {
  role?: string;
  isGuestSpeaker?: boolean;
}): boolean =>
  Boolean(
    entry?.isGuestSpeaker ||
      entry?.role === "guest_speaker" ||
      entry?.role === "speaker",
  );

const STORAGE_KEY = "bp_cache_events";

const saveEventsCache = (events: AppEvent[]) => {
  if (typeof window === "undefined") return;
  try {
    const clean = events.filter(
      (evt) => evt && typeof evt.id === "string" && !evt.id.startsWith("evt_seed_"),
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* ignore */
  }
};

const makeRoomSlug = (title: string, id: string): string => {
  const base = (title || "event")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = id.replace(/[^a-z0-9]/gi, "").slice(-6).toLowerCase();
  return `evt-${base || "live"}-${suffix || "room"}`;
};

/* ============================================================= */
/* Display helpers                                               */
/* ============================================================= */

// eslint-disable-next-line react-refresh/only-export-components
export const userToCreator = (user: {
  id: string;
  name: string;
  email?: string;
  role?: Role;
}): EventCreator => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});

// eslint-disable-next-line react-refresh/only-export-components
export const formatEventDate = (date: string): string => {
  if (!date) return "—";
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const parsed = ymdMatch
    ? new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]))
    : new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const eventTimestamp = (event: AppEvent): number => {
  const dateStr = (event.date ?? "").trim();
  const timeStr = (event.time ?? "").trim();
  if (!dateStr) return 0;
  const ymdMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(dateStr);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    let hours = 0;
    let minutes = 0;
    const amPm = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(timeStr);
    const h24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(timeStr);
    if (amPm) {
      hours = Number(amPm[1]) % 12;
      if (amPm[3].toUpperCase() === "PM") hours += 12;
      minutes = Number(amPm[2]);
    } else if (h24) {
      hours = Number(h24[1]);
      minutes = Number(h24[2]);
    }
    const ms = new Date(year, month, day, hours, minutes, 0, 0).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  const isoCandidate = timeStr ? `${dateStr}T${timeStr}` : dateStr;
  const parsedIso = Date.parse(isoCandidate);
  if (!Number.isNaN(parsedIso)) return parsedIso;
  const parsed = Date.parse(`${dateStr} ${timeStr}`.trim());
  return Number.isNaN(parsed) ? 0 : parsed;
};

// eslint-disable-next-line react-refresh/only-export-components
export const getEventSummary = (event: AppEvent): EventSummary => {
  const attending = (event.attendees ?? []).filter((a) => a.status === "going");
  return {
    date: event.date || "—",
    time: event.time || "—",
    createdBy: event.createdBy?.name || "Unknown",
    title: event.title || "Untitled event",
    subject: event.subject || "—",
    location: event.location || "—",
    link: event.link || "—",
    course: event.courseTitle || "General",
    attendance: `${attending.length} attending`,
  };
};

/* ============================================================= */
/* Context + Provider                                            */
/* ============================================================= */

const EventContext = createContext<EventContextType | undefined>(undefined);

export const EventProvider = ({ children }: { children: React.ReactNode }) => {
  const {
    appEvents,
    setAppEvents,
    notifySuperAdmins,
    sendDirectNotification,
  } = useAppContext();
  const { currentUser } = useAuth();

  const events = appEvents;

  /* Mirror state into localStorage cache whenever events update. */
  useEffect(() => {
    saveEventsCache(events);
  }, [events]);

  /** Helper to mutate an event both optimistically and inside its Firestore backpack doc. */
  const mutateEventInBackend = useCallback(
    async (
      eventId: string,
      mutator: (evt: AppEvent) => AppEvent,
    ): Promise<void> => {
      let targetUid = "";
      let previousSnapshot: AppEvent | undefined;
      let updatedSnapshot: AppEvent | undefined;

      setAppEvents((prev) =>
        prev.map((evt) => {
          if (evt.id !== eventId) return evt;
          targetUid =
            evt.storageUid ||
            evt.orgId ||
            evt.createdBy?.id ||
            currentUser?.id ||
            "";
          previousSnapshot = evt;
          updatedSnapshot = mutator(evt);
          return updatedSnapshot;
        }),
      );

      if (
        previousSnapshot &&
        updatedSnapshot &&
        JSON.stringify(sanitizeForFirestore(previousSnapshot)) ===
          JSON.stringify(sanitizeForFirestore(updatedSnapshot))
      ) {
        return;
      }

      if (!targetUid) {
        const found = events.find((e) => e.id === eventId);
        targetUid =
          found?.storageUid ||
          found?.orgId ||
          found?.createdBy?.id ||
          currentUser?.id ||
          "";
      }

      if (!targetUid || isFirestoreQuotaCooldownActive()) return;

      try {
        await updateBackpackUserField<AppEvent>(
          targetUid,
          "course.events",
          (list) => {
            const existsInDoc = list.some((e) => e.id === eventId);
            if (existsInDoc) {
              return list.map((e) =>
                e.id === eventId ? sanitizeForFirestore(mutator(e)) : e,
              );
            }
            if (updatedSnapshot) {
              return [...list, sanitizeForFirestore(updatedSnapshot)];
            }
            return list;
          },
        );
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          triggerFirestoreQuotaCooldown();
          warnFirestoreQuotaOnce(`events/${eventId}`);
          return;
        }
        console.error("Failed to sync event mutation to backend:", err);
      }
    },
    [events, currentUser?.id, setAppEvents],
  );

  const addEvent = useCallback(
    (input: NewAppEvent): AppEvent => {
      const id = generateId("evt");
      const storageUid =
        input.storageUid ||
        input.orgId ||
        input.createdBy?.id ||
        currentUser?.id ||
        "";
      const resolvedEventType = normaliseEventType(input);
      const roomName =
        input.roomName || makeRoomSlug(input.title, id);

      const isSuperAdmin = isSuperAdminUser(currentUser);
      const approvalStatus = isSuperAdmin
        ? "approved"
        : input.approvalStatus || "pending";
      const nowIso = new Date().toISOString();

      const newEvent: AppEvent = sanitizeForFirestore({
        id,
        title: input.title,
        subject: input.subject,
        description: input.description,
        date: input.date,
        endDate: input.endDate,
        time: input.time,
        startTime: input.startTime,
        endTime: input.endTime,
        durationMinutes: input.durationMinutes,
        scheduleType: input.scheduleType || "fixed",
        recurringDays: input.recurringDays,
        bannerUrl: input.bannerUrl,
        bannerSize: input.bannerSize,
        location: input.location,
        link: input.link,
        roomName,
        eventType: resolvedEventType,
        category: input.category || "webinar",
        orgId: input.orgId || storageUid,
        orgName: input.orgName,
        storageUid,
        courseId: input.courseId,
        courseTitle: input.courseTitle,
        courseType: input.courseType,
        privateAudience: input.privateAudience,
        mode: (input.mode || "online") as EventMode,
        facilitatorId: input.facilitatorId,
        facilitatorName: input.facilitatorName,
        facilitatorEmail: input.facilitatorEmail,
        facilitators:
          input.facilitators ??
          (input.facilitatorName
            ? [
                {
                  id: input.facilitatorId || generateId("fac"),
                  name: input.facilitatorName,
                  email: input.facilitatorEmail,
                  role: "instructor",
                },
              ]
            : []),
        createdBy: input.createdBy,
        attendees: input.attendees ?? [],
        waitingRoom: input.waitingRoom ?? [],
        registrations: input.registrations ?? [],
        approvalStatus,
        submittedAt: nowIso,
        approvedAt: approvalStatus === "approved" ? nowIso : undefined,
        approvedBy: approvalStatus === "approved" ? currentUser?.id : undefined,
        createdAt: nowIso,
      });

      setAppEvents((prev) => [newEvent, ...prev.filter((e) => e.id !== id)]);

      if (storageUid) {
        updateBackpackUserField<AppEvent>(
          storageUid,
          "course.events",
          (list) => [
            newEvent,
            ...list.filter((e) => e.id !== newEvent.id),
          ],
        ).catch((err) => {
          console.error("Failed to persist event to backend:", err);
        });
      }

      if (approvalStatus === "pending") {
        notifySuperAdmins({
          title: "Event Awaiting Super Admin Approval",
          message: `"${newEvent.title}" submitted by ${newEvent.orgName || newEvent.createdBy?.name || "an organisation"} needs approval before appearing publicly.`,
          type: "info",
          notificationCategory: "approval_request",
          senderId: currentUser?.id || newEvent.createdBy?.id,
          senderName: currentUser?.name || newEvent.createdBy?.name,
          senderEmail: currentUser?.email || newEvent.createdBy?.email,
          linkUrl: "/admin?tab=events",
        }).catch(console.error);
      }

      return newEvent;
    },
    [currentUser, notifySuperAdmins, setAppEvents],
  );

  const updateEvent = useCallback(
    async (
      id: string,
      updates: Partial<Omit<AppEvent, "id" | "createdAt">>,
    ) => {
      await mutateEventInBackend(id, (evt) => ({
        ...evt,
        ...updates,
        updatedAt: new Date().toISOString(),
      }));
    },
    [mutateEventInBackend],
  );

  const approveEvent = useCallback(
    async (id: string) => {
      const target = events.find((e) => e.id === id);
      const approvedAt = new Date().toISOString();
      await updateEvent(id, {
        approvalStatus: "approved",
        approvedAt,
        approvedBy: currentUser?.id || "super_admin",
        rejectedAt: undefined,
        rejectionReason: undefined,
      });
      if (target) {
        const recipientId =
          target.createdBy?.id ||
          target.storageUid ||
          target.orgId?.replace(/^org_/, "") ||
          "";
        if (recipientId) {
          sendDirectNotification(
            recipientId,
            "Event Approved",
            `Your event "${target.title}" has been approved by Super Admin and is now visible to users across the platform.`,
            "info",
            "/events",
            { notificationCategory: "approval_decision" },
          ).catch(console.error);
        }
      }
    },
    [events, updateEvent, currentUser?.id, sendDirectNotification],
  );

  const rejectEvent = useCallback(
    async (id: string, reason?: string) => {
      const target = events.find((e) => e.id === id);
      const rejectedAt = new Date().toISOString();
      const cleanReason =
        reason?.trim() || "Event did not meet platform publishing requirements.";
      await updateEvent(id, {
        approvalStatus: "rejected",
        rejectedAt,
        rejectionReason: cleanReason,
      });
      if (target) {
        const recipientId =
          target.createdBy?.id ||
          target.storageUid ||
          target.orgId?.replace(/^org_/, "") ||
          "";
        if (recipientId) {
          sendDirectNotification(
            recipientId,
            "Event Not Approved",
            `Your event "${target.title}" was declined by Super Admin: ${cleanReason}`,
            "info",
            "/events",
            { notificationCategory: "approval_decision" },
          ).catch(console.error);
        }
      }
    },
    [events, updateEvent, sendDirectNotification],
  );

  const deleteEvent = useCallback(
    async (id: string) => {
      const existing = events.find((e) => e.id === id);
      setAppEvents((prev) => prev.filter((evt) => evt.id !== id));

      const targetUids = new Set<string>();
      if (existing?.storageUid) targetUids.add(existing.storageUid);
      if (existing?.orgId) {
        targetUids.add(existing.orgId);
        if (existing.orgId.startsWith("org_")) {
          targetUids.add(existing.orgId.replace("org_", ""));
        }
      }
      if (existing?.createdBy?.id) targetUids.add(existing.createdBy.id);
      if (currentUser?.id) targetUids.add(currentUser.id);

      for (const uid of targetUids) {
        try {
          await updateBackpackUserField<AppEvent>(uid, "course.events", (list) =>
            list.filter((evt) => evt.id !== id),
          );
        } catch (err) {
          console.warn(`Could not delete event from backpack/${uid}:`, err);
        }
      }

      // Sweep across backpack docs in case event lived under an alias org/owner doc
      if (!isFirestoreQuotaCooldownActive()) {
        try {
          const snap = await getDocs(collection(db, "backpack"));
          for (const docSnap of snap.docs) {
            if (targetUids.has(docSnap.id)) continue;
            const userObj = getUserData(docSnap.data());
            const courseObj = (userObj.course as Record<string, unknown>) || {};
            if (
              Array.isArray(courseObj.events) &&
              courseObj.events.some((e: AppEvent) => e.id === id)
            ) {
              await updateBackpackUserField<AppEvent>(
                docSnap.id,
                "course.events",
                (list) => list.filter((e) => e.id !== id),
              );
            }
          }
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            triggerFirestoreQuotaCooldown();
            warnFirestoreQuotaOnce("deleteEvent.sweep");
          } else {
            console.warn("Sweep delete event notice:", err);
          }
        }
      }
    },
    [events, currentUser?.id, setAppEvents],
  );

  const clearEvents = useCallback(() => setAppEvents([]), [setAppEvents]);

  const getEventById = useCallback(
    (id: string) => events.find((evt) => evt.id === id),
    [events],
  );

  const eventsByCourse = useCallback(
    (courseId: string) => events.filter((evt) => evt.courseId === courseId),
    [events],
  );

  const upcomingEvents = useCallback(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const threshold = startOfToday.getTime();

    return [...events]
      .filter((evt) => {
        const ts = eventTimestamp(evt);
        return ts === 0 || ts >= threshold;
      })
      .sort((a, b) => eventTimestamp(a) - eventTimestamp(b));
  }, [events]);

  /* ---------------- Direct Attendance ---------------- */

  const markAttendance = useCallback(
    (eventId: string, attendee: EventAttendeeInput) => {
      mutateEventInBackend(eventId, (evt) => {
        const record: EventAttendee = {
          userId: attendee.id,
          name: attendee.name,
          email: attendee.email,
          role: attendee.role,
          status: attendee.status ?? "going",
          courseId: attendee.courseId,
          courseTitle: attendee.courseTitle,
          joinedAt: new Date().toISOString(),
        };

        const attendees = [...(evt.attendees ?? [])];
        const index = attendees.findIndex((a) => a.userId === attendee.id);
        if (index >= 0) {
          attendees[index] = { ...attendees[index], ...record };
        } else {
          attendees.push(record);
        }

        return { ...evt, attendees, updatedAt: new Date().toISOString() };
      });
    },
    [mutateEventInBackend],
  );

  const removeAttendance = useCallback(
    async (eventId: string, userId: string) => {
      const targetEvent = events.find((e) => e.id === eventId);
      const targetRoom = normalizeLiveRoomName(targetEvent?.roomName || `evt-${eventId}`);
      rejectServerWaitingRoom(targetRoom, userId, {
        eventId,
        courseId: targetEvent?.courseId,
      }).catch(() => {});

      await mutateEventInBackend(eventId, (evt) => ({
        ...evt,
        attendees: (evt.attendees ?? []).filter((a) => a.userId !== userId),
        waitingRoom: (evt.waitingRoom ?? []).filter(
          (w) => w.userId !== userId,
        ),
        updatedAt: new Date().toISOString(),
      }));
    },
    [events, mutateEventInBackend],
  );

  const inviteUserToPrivateEvent = useCallback(
    async (
      eventId: string,
      participant: {
        id: string;
        name: string;
        email?: string;
        role?: Role;
      },
    ): Promise<{ ok: boolean; reason?: string }> => {
      const targetEvent = events.find((e) => e.id === eventId);
      if (!targetEvent) {
        return { ok: false, reason: "Event not found." };
      }

      const normalizedEmail = participant.email?.trim().toLowerCase();
      const alreadyAdmitted = (targetEvent.attendees ?? []).some(
        (a) =>
          a.status === "going" &&
          (a.userId === participant.id ||
            (Boolean(normalizedEmail) &&
              a.email?.trim().toLowerCase() === normalizedEmail)),
      );
      if (alreadyAdmitted) {
        return {
          ok: false,
          reason: "This user is already invited and admitted to this event.",
        };
      }

      const nowIso = new Date().toISOString();
      const targetRoom = normalizeLiveRoomName(
        targetEvent.roomName || `evt-${eventId}`,
      );

      admitServerWaitingRoom(targetRoom, participant.id, false, {
        eventId,
        courseId: targetEvent.courseId,
      }).catch(() => {});

      await mutateEventInBackend(eventId, (evt) => {
        const attendees = [...(evt.attendees ?? [])];
        const existingIdx = attendees.findIndex(
          (a) => a.userId === participant.id,
        );
        const record: EventAttendee = {
          userId: participant.id,
          name: participant.name.trim() || participant.email || "Participant",
          email: participant.email?.trim() || undefined,
          role: participant.role || "student",
          status: "going",
          joinedAt: nowIso,
        };
        if (existingIdx >= 0) {
          attendees[existingIdx] = { ...attendees[existingIdx], ...record };
        } else {
          attendees.push(record);
        }

        const updatedWaiting = (evt.waitingRoom ?? []).map((w) =>
          w.userId === participant.id
            ? { ...w, status: "admitted" as const, admittedAt: nowIso }
            : w,
        );

        return {
          ...evt,
          attendees,
          waitingRoom: updatedWaiting,
          updatedAt: nowIso,
        };
      });

      const hostName =
        targetEvent.orgName ||
        targetEvent.createdBy?.name ||
        currentUser?.name ||
        "Event Host";
      sendDirectNotification(
        participant.id,
        "Private Event Invitation",
        `${hostName} invited you directly to the private event "${targetEvent.title}". You can now enter the event when it goes live.`,
        "info",
        `/events/${encodeURIComponent(eventId)}`,
      ).catch(console.error);

      return { ok: true };
    },
    [events, mutateEventInBackend, sendDirectNotification, currentUser?.name],
  );

  /* ---------------- Go Live Session & Waiting Room ---------------- */

  const startEventLiveSession = useCallback(
    async (eventId: string): Promise<string> => {
      const now = new Date().toISOString();
      const generatedSessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let resolvedSessionId = generatedSessionId;

      await mutateEventInBackend(eventId, (evt) => {
        if (evt.liveSessionActive && evt.liveSessionId) {
          resolvedSessionId = evt.liveSessionId;
          if (!evt.liveEndedAt) {
            return evt;
          }
          return {
            ...evt,
            liveSessionActive: true,
            liveEndedAt: undefined,
            updatedAt: now,
          };
        }

        // Starting or restarting a live session resets temporary guest speaker admissions so they enter the waiting room again
        resolvedSessionId = generatedSessionId;
        const filteredWaiting = (evt.waitingRoom ?? []).filter(
          (w) => !isGuestSpeakerParticipant(w),
        );
        const filteredAttendees = (evt.attendees ?? []).filter(
          (a) => !isGuestSpeakerParticipant(a),
        );

        return {
          ...evt,
          liveSessionActive: true,
          liveSessionId: resolvedSessionId,
          liveStartedAt: now,
          liveEndedAt: undefined,
          waitingRoom: filteredWaiting,
          attendees: filteredAttendees,
          updatedAt: now,
        };
      });

      return resolvedSessionId;
    },
    [mutateEventInBackend],
  );

  const endEventLiveSession = useCallback(
    async (eventId: string): Promise<void> => {
      const now = new Date().toISOString();
      await mutateEventInBackend(eventId, (evt) => ({
        ...evt,
        liveSessionActive: false,
        liveEndedAt: now,
        waitingRoom: (evt.waitingRoom ?? []).filter(
          (w) => !isGuestSpeakerParticipant(w),
        ),
        attendees: (evt.attendees ?? []).filter(
          (a) => !isGuestSpeakerParticipant(a),
        ),
        updatedAt: now,
      }));
    },
    [mutateEventInBackend],
  );

  const requestJoinEvent = useCallback(
    async (
      eventId: string,
      participant: EventAttendeeInput,
      options?: { forceRequest?: boolean },
    ) => {
      const isSpeaker = isGuestSpeakerParticipant(participant);
      const forceRequest = Boolean(options?.forceRequest);
      const targetEvent = events.find((e) => e.id === eventId);
      const targetRoom = normalizeLiveRoomName(targetEvent?.roomName || `evt-${eventId}`);

      // Immediately sync waiting request to real-time backend so hosts see it instantly without Firestore lag
      requestServerWaitingRoom(
        targetRoom,
        {
          userId: participant.id,
          name: participant.name,
          email: participant.email,
          role: isSpeaker ? "guest_speaker" : participant.role,
          isGuestSpeaker: isSpeaker,
          forceRequest,
        },
        { eventId, courseId: targetEvent?.courseId },
      ).catch(() => {});

      await mutateEventInBackend(eventId, (evt) => {
        const existingQueue = [...(evt.waitingRoom ?? [])];
        const idx = existingQueue.findIndex(
          (w) => w.userId === participant.id,
        );
        // Preserve already-admitted status unless user explicitly resubmitted / changed info or guest speaker needs per-session admission
        if (!forceRequest && idx >= 0 && existingQueue[idx].status === "admitted") {
          const prevEntry = existingQueue[idx];
          const speakerStillValid =
            evt.liveSessionActive &&
            Boolean(evt.liveSessionId) &&
            prevEntry.sessionId === evt.liveSessionId;
          if (!isSpeaker || speakerStillValid) {
            return evt;
          }
        }
        const entry: EventWaitingParticipant = {
          userId: participant.id,
          name: participant.name,
          email: participant.email,
          role: isSpeaker ? "guest_speaker" : participant.role,
          isGuestSpeaker: isSpeaker,
          sessionId: evt.liveSessionId,
          requestedAt: new Date().toISOString(),
          status: "waiting",
        };
        if (idx >= 0) {
          existingQueue[idx] = entry;
        } else {
          existingQueue.push(entry);
        }
        // When forcing a new waiting list request (e.g. link reuse after kick or info edit), require fresh host approval
        const nextAttendees = forceRequest
          ? (evt.attendees ?? []).filter((a) => a.userId !== participant.id)
          : evt.attendees;
        return {
          ...evt,
          waitingRoom: existingQueue,
          attendees: nextAttendees,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [events, mutateEventInBackend],
  );

  const leaveWaitingRoom = useCallback(
    async (eventId: string, userId: string) => {
      await mutateEventInBackend(eventId, (evt) => ({
        ...evt,
        waitingRoom: (evt.waitingRoom ?? []).filter(
          (w) => w.userId !== userId,
        ),
        attendees: (evt.attendees ?? []).filter((a) => a.userId !== userId),
        updatedAt: new Date().toISOString(),
      }));
    },
    [mutateEventInBackend],
  );

  const acceptWaitingRoomUser = useCallback(
    async (eventId: string, userId: string) => {
      const targetEvent = events.find((e) => e.id === eventId);
      const targetRoom = normalizeLiveRoomName(targetEvent?.roomName || `evt-${eventId}`);
      admitServerWaitingRoom(targetRoom, userId, false, {
        eventId,
        courseId: targetEvent?.courseId,
      }).catch(() => {});

      const now = new Date().toISOString();
      await mutateEventInBackend(eventId, (evt) => {
        const target = (evt.waitingRoom ?? []).find(
          (w) => w.userId === userId,
        );
        const sessionId = evt.liveSessionId || target?.sessionId;
        const targetIsSpeaker = isGuestSpeakerParticipant(target);
        const existingQueue = evt.waitingRoom ?? [];
        const hasExisting = existingQueue.some((w) => w.userId === userId);
        const updatedQueue: EventWaitingParticipant[] = hasExisting
          ? existingQueue.map((w) =>
              w.userId === userId
                ? { ...w, status: "admitted", admittedAt: now, sessionId }
                : w,
            )
          : [
              ...existingQueue,
              {
                userId,
                name: "Participant",
                role: "guest",
                sessionId,
                requestedAt: now,
                admittedAt: now,
                status: "admitted",
              },
            ];

        const attendees = [...(evt.attendees ?? [])];
        if (target) {
          const existingIdx = attendees.findIndex((a) => a.userId === userId);
          const attendeeRecord: EventAttendee = {
            userId: target.userId,
            name: target.name,
            email: target.email,
            role: targetIsSpeaker ? "guest_speaker" : target.role,
            isGuestSpeaker: targetIsSpeaker,
            sessionId,
            status: "going",
            joinedAt: now,
          };
          if (existingIdx >= 0) {
            attendees[existingIdx] = attendeeRecord;
          } else {
            attendees.push(attendeeRecord);
          }
        }

        return {
          ...evt,
          waitingRoom: updatedQueue,
          attendees,
          updatedAt: now,
        };
      });
    },
    [events, mutateEventInBackend],
  );

  const acceptAllWaitingRoom = useCallback(
    async (eventId: string) => {
      const targetEvent = events.find((e) => e.id === eventId);
      const targetRoom = normalizeLiveRoomName(targetEvent?.roomName || `evt-${eventId}`);
      admitServerWaitingRoom(targetRoom, undefined, true, {
        eventId,
        courseId: targetEvent?.courseId,
      }).catch(() => {});

      const now = new Date().toISOString();
      await mutateEventInBackend(eventId, (evt) => {
        const sessionId = evt.liveSessionId;
        const waitingUsers = (evt.waitingRoom ?? []).filter(
          (w) => w.status === "waiting",
        );
        const updatedQueue: EventWaitingParticipant[] = (
          evt.waitingRoom ?? []
        ).map((w) =>
          w.status === "waiting"
            ? { ...w, status: "admitted", admittedAt: now, sessionId }
            : w,
        );

        const attendees = [...(evt.attendees ?? [])];
        waitingUsers.forEach((wu) => {
          const targetIsSpeaker = isGuestSpeakerParticipant(wu);
          const existingIdx = attendees.findIndex(
            (a) => a.userId === wu.userId,
          );
          if (existingIdx >= 0) {
            attendees[existingIdx] = {
              ...attendees[existingIdx],
              role: targetIsSpeaker ? "guest_speaker" : wu.role,
              isGuestSpeaker: targetIsSpeaker,
              sessionId,
              status: "going",
            };
          } else {
            attendees.push({
              userId: wu.userId,
              name: wu.name,
              email: wu.email,
              role: targetIsSpeaker ? "guest_speaker" : wu.role,
              isGuestSpeaker: targetIsSpeaker,
              sessionId,
              status: "going",
              joinedAt: now,
            });
          }
        });

        return {
          ...evt,
          waitingRoom: updatedQueue,
          attendees,
          updatedAt: now,
        };
      });
    },
    [events, mutateEventInBackend],
  );

  const rejectWaitingRoomUser = useCallback(
    async (eventId: string, userId: string) => {
      const targetEvent = events.find((e) => e.id === eventId);
      const targetRoom = normalizeLiveRoomName(targetEvent?.roomName || `evt-${eventId}`);
      rejectServerWaitingRoom(targetRoom, userId, {
        eventId,
        courseId: targetEvent?.courseId,
      }).catch(() => {});

      await mutateEventInBackend(eventId, (evt) => ({
        ...evt,
        waitingRoom: (evt.waitingRoom ?? []).map((w) =>
          w.userId === userId ? { ...w, status: "rejected" } : w,
        ),
        attendees: (evt.attendees ?? []).filter((a) => a.userId !== userId),
        updatedAt: new Date().toISOString(),
      }));
    },
    [events, mutateEventInBackend],
  );

  const getWaitingRoomStatus = useCallback(
    (eventId: string, userId?: string) => {
      if (!userId) return null;
      const evt = events.find((e) => e.id === eventId);
      const entry = (evt?.waitingRoom ?? []).find((w) => w.userId === userId);
      if (!entry) return null;
      if (isGuestSpeakerParticipant(entry)) {
        if (!evt?.liveSessionActive) return null;
        if (evt.liveSessionId && entry.sessionId !== evt.liveSessionId) return null;
      }
      return entry.status ?? null;
    },
    [events],
  );

  const getWaitingParticipants = useCallback(
    (eventId: string) => {
      const evt = events.find((e) => e.id === eventId);
      return (evt?.waitingRoom ?? []).filter((w) => w.status === "waiting");
    },
    [events],
  );

  const getAttendees = useCallback(
    (eventId: string) =>
      events.find((evt) => evt.id === eventId)?.attendees ?? [],
    [events],
  );

  const isAttending = useCallback(
    (eventId: string, userId: string) => {
      const evt = events.find((e) => e.id === eventId);
      if (!evt) return false;
      return (evt.attendees ?? []).some((a) => {
        if (a.userId !== userId || a.status !== "going") return false;
        if (isGuestSpeakerParticipant(a)) {
          return (
            Boolean(evt.liveSessionActive) &&
            (!evt.liveSessionId || a.sessionId === evt.liveSessionId)
          );
        }
        return true;
      });
    },
    [events],
  );

  const getAttendanceCount = useCallback(
    (eventId: string) =>
      (events.find((evt) => evt.id === eventId)?.attendees ?? []).filter(
        (a) => a.status === "going",
      ).length,
    [events],
  );

  const addEventReview = useCallback(
    async (
      eventId: string,
      reviewInput: { rating: number; title: string; comment: string; verified?: boolean },
    ) => {
      if (!currentUser) return;
      const nowIso = new Date().toISOString();
      const clampedRating = Math.min(5, Math.max(1, Math.round(reviewInput.rating || 5)));
      const newReview: CourseReview = {
        id: generateId("evrev"),
        userId: currentUser.id,
        userName: currentUser.name || currentUser.email || "Participant",
        userAvatar: currentUser.logoUrl,
        rating: clampedRating,
        date: nowIso,
        title: reviewInput.title.trim() || "Event Review",
        comment: reviewInput.comment.trim(),
        verified: Boolean(reviewInput.verified ?? true),
        role: currentUser.role,
      };
      await mutateEventInBackend(eventId, (evt) => {
        const existingReviews = evt.reviews || [];
        const withoutUserPrev = existingReviews.filter(
          (r) => !(r.userId && r.userId === currentUser.id),
        );
        const nextReviews = [newReview, ...withoutUserPrev];
        const avg =
          nextReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) /
          nextReviews.length;
        return {
          ...evt,
          reviews: nextReviews,
          reviewCount: nextReviews.length,
          rating: Number(avg.toFixed(1)),
          updatedAt: nowIso,
        };
      });
      markEntityReviewed(currentUser.id, "event", eventId);
    },
    [currentUser, mutateEventInBackend],
  );

  /* ---------------- Pre-Event Registration ---------------- */

  const registerForEvent = useCallback(
    async (
      eventId: string,
      participant: {
        id: string;
        name: string;
        email?: string;
        role?: Role;
      },
    ): Promise<{ ok: boolean; reason?: string }> => {
      const target = events.find((e) => e.id === eventId);
      if (!target) {
        return { ok: false, reason: "Event not found." };
      }
      if (!supportsEventRegistration(target)) {
        return {
          ok: false,
          reason:
            "Pre-event registration is only available for webinars, conferences, summits, workshops, and seminars.",
        };
      }
      const regWindow = evaluateEventRegistrationWindow(target, new Date());
      if (!regWindow.isOpen) {
        return {
          ok: false,
          reason:
            regWindow.closedReason ||
            "Registration is closed because this event has already started.",
        };
      }

      const nowIso = new Date().toISOString();
      const normalizedEmail = participant.email?.trim().toLowerCase();

      await mutateEventInBackend(eventId, (evt) => {
        const existing = [...(evt.registrations ?? [])];
        const idx = existing.findIndex(
          (r) =>
            r.userId === participant.id ||
            (Boolean(normalizedEmail) &&
              r.email?.trim().toLowerCase() === normalizedEmail),
        );
        const record: EventRegistration = {
          userId: participant.id,
          name: participant.name.trim() || participant.email || "Participant",
          email: participant.email?.trim() || undefined,
          role: participant.role,
          registeredAt: idx >= 0 ? existing[idx].registeredAt : nowIso,
        };
        if (idx >= 0) {
          existing[idx] = record;
        } else {
          existing.push(record);
        }
        return {
          ...evt,
          registrations: existing,
          updatedAt: nowIso,
        };
      });

      return { ok: true };
    },
    [events, mutateEventInBackend],
  );

  const unregisterFromEvent = useCallback(
    async (eventId: string, userId: string): Promise<void> => {
      if (!userId) return;
      const nowIso = new Date().toISOString();
      await mutateEventInBackend(eventId, (evt) => ({
        ...evt,
        registrations: (evt.registrations ?? []).filter(
          (r) => r.userId !== userId,
        ),
        updatedAt: nowIso,
      }));
    },
    [mutateEventInBackend],
  );

  const getRegisteredUsers = useCallback(
    (eventId: string): EventRegistration[] =>
      events.find((evt) => evt.id === eventId)?.registrations ?? [],
    [events],
  );

  const isRegisteredForEvent = useCallback(
    (eventId: string, userId?: string): boolean => {
      if (!userId) return false;
      const evt = events.find((e) => e.id === eventId);
      if (!evt) return false;
      return (evt.registrations ?? []).some((r) => r.userId === userId);
    },
    [events],
  );

  const getRegistrationCount = useCallback(
    (eventId: string): number =>
      (events.find((evt) => evt.id === eventId)?.registrations ?? []).length,
    [events],
  );

  const value = useMemo<EventContextType>(
    () => ({
      events,
      addEvent,
      updateEvent,
      deleteEvent,
      approveEvent,
      rejectEvent,
      clearEvents,
      getEventById,
      eventsByCourse,
      upcomingEvents,
      markAttendance,
      removeAttendance,
      inviteUserToPrivateEvent,
      isAttending,
      getAttendees,
      getAttendanceCount,
      startEventLiveSession,
      endEventLiveSession,
      requestJoinEvent,
      leaveWaitingRoom,
      acceptWaitingRoomUser,
      acceptAllWaitingRoom,
      rejectWaitingRoomUser,
      getWaitingRoomStatus,
      getWaitingParticipants,
      addEventReview,
      registerForEvent,
      unregisterFromEvent,
      isRegisteredForEvent,
      getRegisteredUsers,
      getRegistrationCount,
    }),
    [
      events,
      addEvent,
      updateEvent,
      deleteEvent,
      approveEvent,
      rejectEvent,
      clearEvents,
      getEventById,
      eventsByCourse,
      upcomingEvents,
      markAttendance,
      removeAttendance,
      inviteUserToPrivateEvent,
      isAttending,
      getAttendees,
      getAttendanceCount,
      startEventLiveSession,
      endEventLiveSession,
      requestJoinEvent,
      leaveWaitingRoom,
      acceptWaitingRoomUser,
      acceptAllWaitingRoom,
      rejectWaitingRoomUser,
      getWaitingRoomStatus,
      getWaitingParticipants,
      addEventReview,
      registerForEvent,
      unregisterFromEvent,
      isRegisteredForEvent,
      getRegisteredUsers,
      getRegistrationCount,
    ],
  );

  return (
    <EventContext.Provider value={value}>{children}</EventContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useEventContext = () => {
  const context = useContext(EventContext);
  if (!context) {
    throw new Error("useEventContext must be used within an EventProvider");
  }
  return context;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useEvents = useEventContext;
