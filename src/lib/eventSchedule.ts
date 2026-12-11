import type { AppEvent, EventScheduleType } from "../types";

export const WEEKDAY_OPTIONS: { day: number; short: string; label: string }[] = [
  { day: 0, short: "Sun", label: "Sunday" },
  { day: 1, short: "Mon", label: "Monday" },
  { day: 2, short: "Tue", label: "Tuesday" },
  { day: 3, short: "Wed", label: "Wednesday" },
  { day: 4, short: "Thu", label: "Thursday" },
  { day: 5, short: "Fri", label: "Friday" },
  { day: 6, short: "Sat", label: "Saturday" },
];

export const JOIN_WINDOW_BEFORE_START_MS = 30 * 60 * 1000;

export const normaliseScheduleType = (
  event?: Partial<AppEvent>,
): EventScheduleType => {
  if (
    event?.scheduleType === "fixed" ||
    event?.scheduleType === "continuous_anytime" ||
    event?.scheduleType === "continuous_weekly"
  ) {
    return event.scheduleType;
  }
  return "fixed";
};

/** Parse YYYY-MM-DD in the user's local timezone (avoids UTC day-shift bugs). */
export const parseLocalDateYmd = (ymd?: string): Date | null => {
  if (!ymd) return null;
  const trimmed = ymd.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const dt = new Date(year, month, day, 0, 0, 0, 0);
    if (!Number.isNaN(dt.getTime())) return dt;
  }
  const fallback = new Date(trimmed);
  if (Number.isNaN(fallback.getTime())) return null;
  return new Date(
    fallback.getFullYear(),
    fallback.getMonth(),
    fallback.getDate(),
    0,
    0,
    0,
    0,
  );
};

export const formatLocalDateYmd = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const parseTimeToHoursMinutes = (
  timeStr?: string,
): { hours: number; minutes: number } | null => {
  if (!timeStr) return null;
  const match = timeStr
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  const suffix = match[3]?.toUpperCase();
  if (suffix === "PM" && hours < 12) hours += 12;
  if (suffix === "AM" && hours === 12) hours = 0;
  if (hours < 0 || hours > 23) return null;
  return { hours, minutes };
};

export const combineLocalDateAndTime = (
  dateObj: Date,
  timeStr?: string,
  fallbackHours = 0,
  fallbackMinutes = 0,
): Date => {
  const parsedTime = parseTimeToHoursMinutes(timeStr);
  const h = parsedTime ? parsedTime.hours : fallbackHours;
  const m = parsedTime ? parsedTime.minutes : fallbackMinutes;
  return new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    h,
    m,
    0,
    0,
  );
};

export const getEndOfDayLocal = (dateObj: Date): Date =>
  new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    23,
    59,
    59,
    999,
  );

export const formatDateTimeCompact = (date: Date): string =>
  date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export const formatTime12OrFallback = (raw?: string): string => {
  if (!raw) return "";
  const parsed = parseTimeToHoursMinutes(raw);
  if (!parsed) return raw;
  const suffix = parsed.hours >= 12 ? "PM" : "AM";
  const h12 = parsed.hours % 12 === 0 ? 12 : parsed.hours % 12;
  return `${h12}:${String(parsed.minutes).padStart(2, "0")} ${suffix}`;
};

export const splitDurationHoursMinutes = (
  totalMinutes?: number | null,
): { hours: number; minutes: number } => {
  const safe =
    typeof totalMinutes === "number" && Number.isFinite(totalMinutes) && totalMinutes > 0
      ? Math.round(totalMinutes)
      : 0;
  return {
    hours: Math.floor(safe / 60),
    minutes: safe % 60,
  };
};

export const formatDurationHoursMinutes = (
  totalMinutes?: number | null,
): string => {
  const { hours, minutes } = splitDurationHoursMinutes(totalMinutes);
  if (hours === 0 && minutes === 0) return "";
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
};

export const computeEndTime24FromDuration = (
  startTimeStr?: string,
  durationMinutes?: number | null,
): { endTime24: string; dayOffset: number } | null => {
  const parsedStart = parseTimeToHoursMinutes(startTimeStr);
  if (!parsedStart) return null;
  const safeDuration =
    typeof durationMinutes === "number" && Number.isFinite(durationMinutes) && durationMinutes > 0
      ? Math.round(durationMinutes)
      : 0;
  if (safeDuration <= 0) return null;
  const startTotal = parsedStart.hours * 60 + parsedStart.minutes;
  const rawEndTotal = startTotal + safeDuration;
  const dayOffset = Math.floor(rawEndTotal / 1440);
  const wrapped = rawEndTotal % 1440;
  const endHours = Math.floor(wrapped / 60);
  const endMins = wrapped % 60;
  return {
    endTime24: `${String(endHours).padStart(2, "0")}:${String(endMins).padStart(2, "0")}`,
    dayOffset,
  };
};

export const computeDurationMinutesFromTimes = (
  startTimeStr?: string,
  endTimeStr?: string,
  dayOffset = 0,
): number | null => {
  const parsedStart = parseTimeToHoursMinutes(startTimeStr);
  const parsedEnd = parseTimeToHoursMinutes(endTimeStr);
  if (!parsedStart || !parsedEnd) return null;
  const startTotal = parsedStart.hours * 60 + parsedStart.minutes;
  const endTotal = parsedEnd.hours * 60 + parsedEnd.minutes + Math.max(0, dayOffset) * 1440;
  const diff = endTotal - startTotal;
  return diff > 0 ? diff : null;
};

export const resolveEventDurationMinutes = (
  event: Partial<AppEvent>,
): number | null => {
  if (
    typeof event.durationMinutes === "number" &&
    Number.isFinite(event.durationMinutes) &&
    event.durationMinutes > 0
  ) {
    return Math.round(event.durationMinutes);
  }
  const startTime = event.startTime || event.time;
  if (startTime && event.endTime) {
    const startDay = parseLocalDateYmd(event.date);
    const endDay = parseLocalDateYmd(event.endDate || event.date);
    const dayDiff =
      startDay && endDay
        ? Math.max(0, Math.round((endDay.getTime() - startDay.getTime()) / (24 * 60 * 60 * 1000)))
        : 0;
    const derived = computeDurationMinutesFromTimes(startTime, event.endTime, dayDiff);
    if (derived && derived > 0) return derived;
  }
  return null;
};

const resolveOccurrenceEndAt = (
  startAt: Date,
  endDayObj: Date,
  event: Partial<AppEvent>,
  hasStartTime: boolean,
): { endAt: Date; hasExplicitEnd: boolean } => {
  const parsedEndTime = parseTimeToHoursMinutes(event.endTime);
  const durationMins =
    typeof event.durationMinutes === "number" &&
    Number.isFinite(event.durationMinutes) &&
    event.durationMinutes > 0
      ? Math.round(event.durationMinutes)
      : null;

  if (parsedEndTime) {
    const candidate = combineLocalDateAndTime(endDayObj, event.endTime, 23, 59);
    if (candidate.getTime() > startAt.getTime()) {
      return { endAt: candidate, hasExplicitEnd: true };
    }
    if (durationMins && hasStartTime) {
      return {
        endAt: new Date(startAt.getTime() + durationMins * 60_000),
        hasExplicitEnd: true,
      };
    }
    return {
      endAt: new Date(candidate.getTime() + 24 * 60 * 60 * 1000),
      hasExplicitEnd: true,
    };
  }

  if (durationMins && hasStartTime) {
    return {
      endAt: new Date(startAt.getTime() + durationMins * 60_000),
      hasExplicitEnd: true,
    };
  }

  return { endAt: getEndOfDayLocal(endDayObj), hasExplicitEnd: false };
};

export interface EventAvailability {
  scheduleType: EventScheduleType;
  status: "active" | "upcoming_locked" | "expired";
  canJoinOrStart: boolean;
  isExpired: boolean;
  isUpcomingLocked: boolean;
  isWithinPreStartWindow: boolean;
  startAt: Date | null;
  endCutoffAt: Date | null;
  unlocksAt: Date | null;
  statusLabel: string;
  lockReason: string;
}

export const evaluateEventAvailability = (
  event: Partial<AppEvent>,
  now = new Date(),
): EventAvailability => {
  const scheduleType = normaliseScheduleType(event);
  const nowMs = now.getTime();
  const effectiveStartTime = event.startTime || event.time;
  const hasStartTime = Boolean(parseTimeToHoursMinutes(effectiveStartTime));

  if (scheduleType === "continuous_anytime") {
    return {
      scheduleType,
      status: "active",
      canJoinOrStart: true,
      isExpired: false,
      isUpcomingLocked: false,
      isWithinPreStartWindow: true,
      startAt: null,
      endCutoffAt: null,
      unlocksAt: null,
      statusLabel: "Open Anytime",
      lockReason: "",
    };
  }

  if (scheduleType === "continuous_weekly") {
    const allowedDays = Array.isArray(event.recurringDays)
      ? event.recurringDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : [];

    if (allowedDays.length === 0) {
      return {
        scheduleType,
        status: "active",
        canJoinOrStart: true,
        isExpired: false,
        isUpcomingLocked: false,
        isWithinPreStartWindow: true,
        startAt: null,
        endCutoffAt: null,
        unlocksAt: null,
        statusLabel: "Weekly Schedule",
        lockReason: "",
      };
    }

    const todayMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );
    const todayDay = now.getDay();

    // Check if an overnight weekly occurrence started yesterday and is still within its end time
    const yesterdayMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
      0,
      0,
      0,
      0,
    );
    if (allowedDays.includes(yesterdayMidnight.getDay()) && hasStartTime) {
      const startYesterday = combineLocalDateAndTime(
        yesterdayMidnight,
        effectiveStartTime,
        0,
        0,
      );
      const { endAt: endYesterday, hasExplicitEnd } = resolveOccurrenceEndAt(
        startYesterday,
        yesterdayMidnight,
        event,
        hasStartTime,
      );
      if (hasExplicitEnd && nowMs >= startYesterday.getTime() && nowMs < endYesterday.getTime()) {
        return {
          scheduleType,
          status: "active",
          canJoinOrStart: true,
          isExpired: false,
          isUpcomingLocked: false,
          isWithinPreStartWindow: false,
          startAt: startYesterday,
          endCutoffAt: endYesterday,
          unlocksAt: new Date(startYesterday.getTime() - JOIN_WINDOW_BEFORE_START_MS),
          statusLabel: "Active Now",
          lockReason: "",
        };
      }
    }

    if (allowedDays.includes(todayDay)) {
      const startToday = combineLocalDateAndTime(
        todayMidnight,
        effectiveStartTime,
        0,
        0,
      );
      const { endAt: endToday } = resolveOccurrenceEndAt(
        startToday,
        todayMidnight,
        event,
        hasStartTime,
      );
      const unlocksToday = hasStartTime
        ? new Date(startToday.getTime() - JOIN_WINDOW_BEFORE_START_MS)
        : todayMidnight;

      if (nowMs >= unlocksToday.getTime() && nowMs < endToday.getTime()) {
        return {
          scheduleType,
          status: "active",
          canJoinOrStart: true,
          isExpired: false,
          isUpcomingLocked: false,
          isWithinPreStartWindow:
            hasStartTime && nowMs < startToday.getTime() && nowMs >= unlocksToday.getTime(),
          startAt: startToday,
          endCutoffAt: endToday,
          unlocksAt: unlocksToday,
          statusLabel:
            hasStartTime && nowMs < startToday.getTime()
              ? "Opens Now (30m Window)"
              : "Active Today",
          lockReason: "",
        };
      }

      if (nowMs < unlocksToday.getTime()) {
        return {
          scheduleType,
          status: "upcoming_locked",
          canJoinOrStart: false,
          isExpired: false,
          isUpcomingLocked: true,
          isWithinPreStartWindow: false,
          startAt: startToday,
          endCutoffAt: endToday,
          unlocksAt: unlocksToday,
          statusLabel: `Opens at ${unlocksToday.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
          lockReason: `Can only be joined or started within 30 minutes of start time (${formatTime12OrFallback(effectiveStartTime)}). Unlocks at ${unlocksToday.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`,
        };
      }
    }

    // Current occurrence end time exceeded or not scheduled today -> find next scheduled weekday (1..7 days ahead)
    let nextOccurrenceDate: Date | null = null;
    for (let offset = 1; offset <= 7; offset++) {
      const candidate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        0,
        0,
        0,
        0,
      );
      if (allowedDays.includes(candidate.getDay())) {
        nextOccurrenceDate = candidate;
        break;
      }
    }

    const nextStart = nextOccurrenceDate
      ? combineLocalDateAndTime(nextOccurrenceDate, effectiveStartTime, 0, 0)
      : null;
    const nextEnd =
      nextOccurrenceDate && nextStart
        ? resolveOccurrenceEndAt(nextStart, nextOccurrenceDate, event, hasStartTime).endAt
        : null;
    const nextUnlock = nextStart
      ? hasStartTime
        ? new Date(nextStart.getTime() - JOIN_WINDOW_BEFORE_START_MS)
        : nextStart
      : null;

    const daysLabel = allowedDays
      .slice()
      .sort((a, b) => a - b)
      .map((d) => WEEKDAY_OPTIONS.find((w) => w.day === d)?.short ?? "")
      .filter(Boolean)
      .join(", ");

    return {
      scheduleType,
      status: "upcoming_locked",
      canJoinOrStart: false,
      isExpired: false,
      isUpcomingLocked: true,
      isWithinPreStartWindow: false,
      startAt: nextStart,
      endCutoffAt: nextEnd,
      unlocksAt: nextUnlock,
      statusLabel: nextUnlock
        ? `Next: ${formatDateTimeCompact(nextUnlock)}`
        : `Runs ${daysLabel}`,
      lockReason: `Scheduled weekly (${daysLabel})${hasStartTime ? ` at ${formatTime12OrFallback(effectiveStartTime)}` : ""}. Access reopens 30 minutes before the next session${nextUnlock ? ` (${formatDateTimeCompact(nextUnlock)})` : ""}.`,
    };
  }

  // Fixed date & time schedule
  const startDay = parseLocalDateYmd(event.date);
  const endDay = parseLocalDateYmd(event.endDate || event.date) || startDay;

  if (!startDay || !endDay) {
    return {
      scheduleType: "fixed",
      status: "active",
      canJoinOrStart: true,
      isExpired: false,
      isUpcomingLocked: false,
      isWithinPreStartWindow: false,
      startAt: null,
      endCutoffAt: null,
      unlocksAt: null,
      statusLabel: "Scheduled",
      lockReason: "",
    };
  }

  const startAt = combineLocalDateAndTime(startDay, effectiveStartTime, 0, 0);
  const { endAt: endCutoffAt, hasExplicitEnd } = resolveOccurrenceEndAt(
    startAt,
    endDay,
    event,
    hasStartTime,
  );
  const unlocksAt = hasStartTime
    ? new Date(startAt.getTime() - JOIN_WINDOW_BEFORE_START_MS)
    : startDay;

  if (nowMs >= endCutoffAt.getTime()) {
    return {
      scheduleType: "fixed",
      status: "expired",
      canJoinOrStart: false,
      isExpired: true,
      isUpcomingLocked: false,
      isWithinPreStartWindow: false,
      startAt,
      endCutoffAt,
      unlocksAt,
      statusLabel: "Ended",
      lockReason: hasExplicitEnd
        ? `This event ended on ${formatDateTimeCompact(endCutoffAt)} and live call access has expired.`
        : `This event passed at the end of ${endDay.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} and has been disabled.`,
    };
  }

  if (nowMs < unlocksAt.getTime()) {
    return {
      scheduleType: "fixed",
      status: "upcoming_locked",
      canJoinOrStart: false,
      isExpired: false,
      isUpcomingLocked: true,
      isWithinPreStartWindow: false,
      startAt,
      endCutoffAt,
      unlocksAt,
      statusLabel: `Opens ${formatDateTimeCompact(unlocksAt)}`,
      lockReason: `This event can only be joined or started starting 30 minutes before its scheduled time (${formatDateTimeCompact(unlocksAt)}).`,
    };
  }

  const withinPreWindow = hasStartTime && nowMs < startAt.getTime();
  return {
    scheduleType: "fixed",
    status: "active",
    canJoinOrStart: true,
    isExpired: false,
    isUpcomingLocked: false,
    isWithinPreStartWindow: withinPreWindow,
    startAt,
    endCutoffAt,
    unlocksAt,
    statusLabel: withinPreWindow ? "Opens Now (Starting Soon)" : "Open / Active",
    lockReason: "",
  };
};

export const formatEventScheduleSummary = (event: Partial<AppEvent>): string => {
  const scheduleType = normaliseScheduleType(event);
  const durationMins = resolveEventDurationMinutes(event);
  const durationLabel = formatDurationHoursMinutes(durationMins);
  const rawStart = event.startTime || event.time;
  const derivedEnd24 =
    !event.endTime && rawStart && durationMins
      ? computeEndTime24FromDuration(rawStart, durationMins)?.endTime24
      : undefined;

  if (scheduleType === "continuous_anytime") {
    return durationLabel
      ? `Continuous · Any day & time (${durationLabel})`
      : "Continuous · Any day & time";
  }

  if (scheduleType === "continuous_weekly") {
    const days = Array.isArray(event.recurringDays)
      ? event.recurringDays
          .slice()
          .sort((a, b) => a - b)
          .map((d) => WEEKDAY_OPTIONS.find((w) => w.day === d)?.short)
          .filter(Boolean)
          .join(", ")
      : "";
    const startLabel = formatTime12OrFallback(rawStart);
    const endLabel = formatTime12OrFallback(event.endTime || derivedEnd24);
    const timeRange = startLabel
      ? endLabel
        ? `${startLabel} – ${endLabel}`
        : startLabel
      : "All day";
    const suffix = durationLabel ? ` (${durationLabel})` : "";
    return `Every ${days || "Week"} · ${timeRange}${suffix}`;
  }

  const startDay = parseLocalDateYmd(event.date);
  const endDay = parseLocalDateYmd(event.endDate || event.date);
  const datePart = startDay
    ? startDay.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : event.date || "Scheduled";
  const endDatePart =
    endDay && startDay && formatLocalDateYmd(endDay) !== formatLocalDateYmd(startDay)
      ? ` – ${endDay.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}`
      : "";
  const startTimeLabel = formatTime12OrFallback(rawStart);
  const endTimeLabel = formatTime12OrFallback(event.endTime || derivedEnd24);
  const timePart = startTimeLabel
    ? endTimeLabel
      ? `${startTimeLabel} – ${endTimeLabel}`
      : startTimeLabel
    : "";
  const suffix = durationLabel ? ` (${durationLabel})` : "";

  return timePart ? `${datePart}${endDatePart} · ${timePart}${suffix}` : `${datePart}${endDatePart}${suffix}`;
};

export const formatEventTimeRangeLabel = (event: Partial<AppEvent>): string => {
  const scheduleType = normaliseScheduleType(event);
  const durationMins = resolveEventDurationMinutes(event);
  const durationLabel = formatDurationHoursMinutes(durationMins);
  if (scheduleType === "continuous_anytime") {
    return durationLabel ? `Any day & time (${durationLabel})` : "Any day & time";
  }
  const rawStart = event.startTime || event.time;
  const derivedEnd24 =
    !event.endTime && rawStart && durationMins
      ? computeEndTime24FromDuration(rawStart, durationMins)?.endTime24
      : undefined;
  const startLabel = formatTime12OrFallback(rawStart);
  const endLabel = formatTime12OrFallback(event.endTime || derivedEnd24);
  const suffix = durationLabel ? ` (${durationLabel})` : "";
  if (startLabel && endLabel) return `${startLabel} – ${endLabel}${suffix}`;
  if (startLabel) return `${startLabel}${suffix}`;
  if (scheduleType === "continuous_weekly") return `Scheduled weekly days${suffix}`;
  return "Scheduled";
};

export const formatEventCalendarBadge = (
  event: Partial<AppEvent>,
): { top: string; main: string; bottom: string } => {
  const scheduleType = normaliseScheduleType(event);
  if (scheduleType === "continuous_anytime") {
    return { top: "OPEN", main: "24/7", bottom: "ANYTIME" };
  }
  if (scheduleType === "continuous_weekly") {
    const days = Array.isArray(event.recurringDays) ? event.recurringDays : [];
    const first =
      days.length > 0
        ? WEEKDAY_OPTIONS.find((w) => w.day === days[0])?.short.toUpperCase() || "DAY"
        : "WK";
    return {
      top: "WEEKLY",
      main: days.length > 1 ? `${days.length}d` : first,
      bottom: days.length > 1 ? "RECUR" : "WEEK",
    };
  }
  const parsed = parseLocalDateYmd(event.date);
  if (!parsed) {
    return { top: "---", main: "--", bottom: "---" };
  }
  return {
    top: parsed.toLocaleDateString(undefined, { month: "short" }).toUpperCase(),
    main: parsed.toLocaleDateString(undefined, { day: "2-digit" }),
    bottom: parsed.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase(),
  };
};

export const isEventDateToday = (event: Partial<AppEvent>): boolean => {
  const scheduleType = normaliseScheduleType(event);
  if (scheduleType === "continuous_anytime") return true;
  if (scheduleType === "continuous_weekly") {
    return (
      Array.isArray(event.recurringDays) &&
      event.recurringDays.includes(new Date().getDay())
    );
  }
  const parsed = parseLocalDateYmd(event.date);
  if (!parsed) return false;
  return parsed.toDateString() === new Date().toDateString();
};

export const isEventDateTomorrow = (event: Partial<AppEvent>): boolean => {
  const scheduleType = normaliseScheduleType(event);
  if (scheduleType !== "fixed") return false;
  const parsed = parseLocalDateYmd(event.date);
  if (!parsed) return false;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return parsed.toDateString() === tomorrow.toDateString();
};

export const getEventSortScore = (event: AppEvent, now = new Date()): number => {
  const availability = evaluateEventAvailability(event, now);
  if (availability.isExpired) return Number.MAX_SAFE_INTEGER - 1000;
  if (availability.scheduleType === "continuous_anytime") {
    return now.getTime();
  }
  if (availability.startAt) {
    return availability.startAt.getTime();
  }
  const fallback = parseLocalDateYmd(event.date);
  return fallback ? fallback.getTime() : Number.MAX_SAFE_INTEGER - 2000;
};

export interface EventReminderMatch {
  storageKey: string;
  kind: "30min" | "start";
  occurrenceStartAt: Date;
  minutesRemaining: number;
}

export const getEventReminderTrigger = (
  event: AppEvent,
  now = new Date(),
): EventReminderMatch | null => {
  const availability = evaluateEventAvailability(event, now);
  if (availability.isExpired || !availability.startAt) return null;
  if (availability.scheduleType === "continuous_anytime") return null;

  const effectiveTime = event.startTime || event.time;
  if (!parseTimeToHoursMinutes(effectiveTime)) return null;

  const startMs = availability.startAt.getTime();
  const nowMs = now.getTime();
  const diffMs = startMs - nowMs;
  const dayKey = formatLocalDateYmd(availability.startAt);

  // Within [0, 30 minutes] before scheduled start
  if (diffMs > 0 && diffMs <= JOIN_WINDOW_BEFORE_START_MS) {
    return {
      storageKey: `bp_evt_rem_${event.id}_${dayKey}_30m`,
      kind: "30min",
      occurrenceStartAt: availability.startAt,
      minutesRemaining: Math.max(1, Math.ceil(diffMs / 60_000)),
    };
  }

  // Within [0, 15 minutes] after scheduled start (exact start alert)
  if (diffMs <= 0 && diffMs >= -15 * 60 * 1000) {
    return {
      storageKey: `bp_evt_rem_${event.id}_${dayKey}_start`,
      kind: "start",
      occurrenceStartAt: availability.startAt,
      minutesRemaining: 0,
    };
  }

  return null;
};

export interface EventRegistrationWindow {
  supported: boolean;
  isOpen: boolean;
  hasStarted: boolean;
  isExpired: boolean;
  closesAt: Date | null;
  statusLabel: string;
  closedReason: string;
}

const REGISTRABLE_CATEGORIES = new Set([
  "webinar",
  "conference",
  "summit",
  "workshop",
  "seminar",
]);

/**
 * Evaluates whether pre-event registration is open for an event.
 * Supported only for webinars, conferences, summits, workshops, and seminars,
 * and open strictly before the event's scheduled start date and time.
 */
export const evaluateEventRegistrationWindow = (
  event: Partial<AppEvent>,
  now = new Date(),
): EventRegistrationWindow => {
  const normalizedCategory = event.category || "webinar";
  if (!REGISTRABLE_CATEGORIES.has(normalizedCategory)) {
    return {
      supported: false,
      isOpen: false,
      hasStarted: false,
      isExpired: false,
      closesAt: null,
      statusLabel: "Registration Not Applicable",
      closedReason:
        "Pre-event registration is available for webinars, conferences, summits, workshops, and seminars.",
    };
  }

  const scheduleType = normaliseScheduleType(event);
  const nowMs = now.getTime();
  const availability = evaluateEventAvailability(event, now);

  if (availability.isExpired) {
    return {
      supported: true,
      isOpen: false,
      hasStarted: true,
      isExpired: true,
      closesAt: availability.startAt,
      statusLabel: "Event Ended",
      closedReason: "Registration is closed because this event has already ended.",
    };
  }

  if (scheduleType === "continuous_anytime") {
    return {
      supported: true,
      isOpen: true,
      hasStarted: false,
      isExpired: false,
      closesAt: null,
      statusLabel: "Registration Open",
      closedReason: "",
    };
  }

  if (scheduleType === "continuous_weekly") {
    const nextStart = availability.startAt;
    if (nextStart && nowMs < nextStart.getTime()) {
      return {
        supported: true,
        isOpen: true,
        hasStarted: false,
        isExpired: false,
        closesAt: nextStart,
        statusLabel: `Registration Open until ${formatDateTimeCompact(nextStart)}`,
        closedReason: "",
      };
    }
    return {
      supported: true,
      isOpen: false,
      hasStarted: true,
      isExpired: false,
      closesAt: nextStart,
      statusLabel: "Registration Closed (In Session)",
      closedReason:
        "Registration for the current session closed at its scheduled start time.",
    };
  }

  // Fixed date & time schedule: registration stays open strictly before start date & time
  const startDay = parseLocalDateYmd(event.date);
  if (!startDay) {
    return {
      supported: true,
      isOpen: true,
      hasStarted: false,
      isExpired: false,
      closesAt: null,
      statusLabel: "Registration Open",
      closedReason: "",
    };
  }

  const effectiveStartTime = event.startTime || event.time;
  const hasStartTime = Boolean(parseTimeToHoursMinutes(effectiveStartTime));
  const startAt = hasStartTime
    ? combineLocalDateAndTime(startDay, effectiveStartTime, 0, 0)
    : startDay;

  if (nowMs < startAt.getTime()) {
    return {
      supported: true,
      isOpen: true,
      hasStarted: false,
      isExpired: false,
      closesAt: startAt,
      statusLabel: `Open until ${formatDateTimeCompact(startAt)}`,
      closedReason: "",
    };
  }

  return {
    supported: true,
    isOpen: false,
    hasStarted: true,
    isExpired: false,
    closesAt: startAt,
    statusLabel: "Registration Closed",
    closedReason: `Registration closed when this event started (${formatDateTimeCompact(startAt)}).`,
  };
};

