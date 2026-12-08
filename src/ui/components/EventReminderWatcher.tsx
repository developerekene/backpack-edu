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
  formatTime12OrFallback,
  getEventReminderTrigger,
} from "../../lib/eventSchedule";
import { sendPushNotification } from "../../lib/pushNotifications";

export const EventReminderWatcher: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    organizations,
    orgMembers,
    enrollmentRequests,
    orgJoinRequests,
    courses,
    addNotification,
  } = useAppContext();
  const { events, isAttending, isRegisteredForEvent } = useEventContext();
  const { myCourseIds, myCourseTypes } = useMyCourses();

  const firedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const checkReminders = () => {
      const now = new Date();
      const guestIdentity = getStoredGuestIdentity();
      const participantId = currentUser?.id || guestIdentity?.id;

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
            type: "live_class",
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
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 15_000);
    return () => window.clearInterval(interval);
  }, [
    events,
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
