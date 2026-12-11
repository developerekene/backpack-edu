import React, { useEffect, useRef } from "react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import { isEventApproved } from "../../lib/approval";
import { getEventDetailsPath, normaliseEventType } from "../../lib/eventMeta";
import {
  canJoinEvent,
  getStoredGuestIdentity,
  isEventOrganizer,
  useMyCourses,
} from "../../lib/eventEligibility";
import {
  computeEndTime24FromDuration,
  formatTime12OrFallback,
  getEventReminderTrigger,
} from "../../lib/eventSchedule";
import { parseScheduleSlotStartMs } from "../../lib/liveClass";
import { sendPushNotification } from "../../lib/pushNotifications";

export const EventReminderWatcher: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    organizations,
    orgMembers,
    enrollmentRequests,
    orgJoinRequests,
    courses,
    scheduleEvents,
    addNotification,
  } = useAppContext();
  const { events, isAttending, isRegisteredForEvent } = useEventContext();
  const { myCourseIds, myCourseTypes } = useMyCourses();

  const firedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const checkReminders = () => {
      const now = new Date();
      const nowMs = now.getTime();
      const guestIdentity = getStoredGuestIdentity();
      const participantId = currentUser?.id || guestIdentity?.id;

      // 1. App Events (Public & Private Events) Reminders
      for (const evt of events) {
        if (!isEventApproved(evt)) continue;

        const isOrgHost = isEventOrganizer(evt, currentUser, organizations);
        const isPublicGoLive = normaliseEventType(evt) === "go_live";
        const isAlreadyAttending = Boolean(
          participantId &&
            (isAttending(evt.id, participantId) ||
              isRegisteredForEvent(evt.id, participantId)),
        );
        const isEligiblePrivate = currentUser
          ? canJoinEvent(evt, myCourseIds, myCourseTypes, {
              currentUser,
              organizations,
              orgMembers,
              enrollmentRequests,
              orgJoinRequests,
              courses,
            })
          : false;

        if (!isOrgHost && !isPublicGoLive && !isAlreadyAttending && !isEligiblePrivate) {
          continue;
        }

        const trigger = getEventReminderTrigger(evt, now);
        if (!trigger) continue;

        const scopedKey = `${trigger.storageKey}_${participantId || "visitor"}`;
        if (firedKeysRef.current.has(scopedKey)) continue;

        try {
          if (localStorage.getItem(scopedKey)) {
            firedKeysRef.current.add(scopedKey);
            continue;
          }
          localStorage.setItem(scopedKey, "1");
        } catch {
          // ignore storage limits
        }
        firedKeysRef.current.add(scopedKey);

        const timeLabel =
          formatTime12OrFallback(evt.startTime || evt.time) || "scheduled time";

        const title =
          trigger.kind === "30min"
            ? isOrgHost
              ? `Event Opens Soon (${trigger.minutesRemaining}m): ${evt.title}`
              : `Starting Soon (${trigger.minutesRemaining}m): ${evt.title}`
            : `Event Starting Now: ${evt.title}`;

        const message =
          trigger.kind === "30min"
            ? isOrgHost
              ? `Your event "${evt.title}" (${timeLabel}) is within 30 minutes. You can now start the session.`
              : `"${evt.title}" begins at ${timeLabel}. Joining is now unlocked.`
            : `"${evt.title}" is starting now (${timeLabel}). Open Events to ${isOrgHost ? "start or enter" : "join"}.`;

        const eventUrlPath = getEventDetailsPath(evt.id);

        if (currentUser?.id) {
          addNotification({
            userId: currentUser.id,
            title,
            message,
            type: "info",
            linkUrl: eventUrlPath,
          });
        } else {
          sendPushNotification(title, {
            body: message,
            linkUrl: eventUrlPath,
            tag: `bp-event-${evt.id}-${trigger.kind}`,
            requireInteraction: true,
          });
        }
      }

      // 2. Course Timetable Reminders (universally for enrolled students, assigned instructors, and org/course owners)
      if (currentUser?.id && scheduleEvents.length > 0) {
        const myOwnedOrgIds = new Set(
          organizations
            .filter((o) => o.ownerId === currentUser.id || o.id === currentUser.id)
            .flatMap((o) => [o.id, o.ownerId, `org_${o.id}`, `org_${o.ownerId}`])
            .filter(Boolean) as string[],
        );

        for (const slot of scheduleEvents) {
          if (!slot?.id || !slot.courseId || slot.id.startsWith("live_") || slot.endedAt) {
            continue;
          }

          const course = courses.find((c) => c.id === slot.courseId);
          const isCourseStaff = Boolean(
            course &&
              (course.createdBy === currentUser.id ||
                course.instructorId === currentUser.id ||
                (Array.isArray(course.instructors) &&
                  course.instructors.includes(currentUser.id)) ||
                (course.orgId && myOwnedOrgIds.has(course.orgId)) ||
                (currentUser.orgId && course.orgId === currentUser.orgId)),
          );
          const isEnrolledOrMember =
            myCourseIds.includes(slot.courseId) ||
            enrollmentRequests.some(
              (r) =>
                r.courseId === slot.courseId &&
                r.status === "approved" &&
                (r.userId === currentUser.id ||
                  (r as unknown as { studentId?: string }).studentId === currentUser.id),
            ) ||
            orgMembers.some(
              (m) =>
                m.status !== "invited" &&
                m.courseIds?.includes(slot.courseId) &&
                (m.userId === currentUser.id || m.id === currentUser.id),
            );

          if (!isCourseStaff && !isEnrolledOrMember) continue;

          const startMs = parseScheduleSlotStartMs(slot.date, slot.time);
          if (!startMs) continue;

          const diffMs = startMs - nowMs;
          const minsRemaining = Math.ceil(diffMs / 60_000);
          let kind: "30min" | "start" | null = null;
          if (diffMs > 0 && diffMs <= 30 * 60 * 1000) {
            kind = "30min";
          } else if (diffMs <= 0 && diffMs >= -15 * 60 * 1000) {
            kind = "start";
          }
          if (!kind) continue;

          const scopedKey = `bp_timetable_rem_${slot.id}_${kind}_${currentUser.id}`;
          if (firedKeysRef.current.has(scopedKey)) continue;

          try {
            if (localStorage.getItem(scopedKey)) {
              firedKeysRef.current.add(scopedKey);
              continue;
            }
            localStorage.setItem(scopedKey, "1");
          } catch {
            // ignore storage limits
          }
          firedKeysRef.current.add(scopedKey);

          const courseTitle = course?.title || "Course";
          const startLabel = formatTime12OrFallback(slot.time) || slot.time || "scheduled time";
          const derivedEnd =
            slot.endTime ||
            computeEndTime24FromDuration(slot.time, slot.durationMins)?.endTime24;
          const endLabel = derivedEnd ? formatTime12OrFallback(derivedEnd) : "";
          const timeLabel = endLabel ? `${startLabel} – ${endLabel}` : startLabel;
          const title =
            kind === "30min"
              ? `⏰ Class Starting in ${Math.max(1, minsRemaining)}m: ${slot.title}`
              : `🔔 Class Starting Now: ${slot.title}`;
          const message =
            kind === "30min"
              ? isCourseStaff
                ? `Your scheduled class "${slot.title}" for "${courseTitle}" runs ${timeLabel}. Open the timetable to start when ready.`
                : `"${slot.title}" for "${courseTitle}" runs ${timeLabel}. Get ready to join from the course timetable.`
              : `"${slot.title}" for "${courseTitle}" is starting now (${timeLabel}). Open the course timetable to ${isCourseStaff ? "start the live class" : "join"}.`;

          addNotification({
            userId: currentUser.id,
            courseId: slot.courseId,
            title,
            message,
            type: "info",
            linkUrl: `/course/${slot.courseId}?tab=schedule`,
          });
        }
      }
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 15_000);
    return () => window.clearInterval(interval);
  }, [
    events,
    scheduleEvents,
    currentUser,
    organizations,
    orgMembers,
    enrollmentRequests,
    orgJoinRequests,
    courses,
    myCourseIds,
    myCourseTypes,
    isAttending,
    isRegisteredForEvent,
    addNotification,
  ]);

  return null;
};

export default EventReminderWatcher;

