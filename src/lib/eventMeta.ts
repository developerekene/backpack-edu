/* ============================================================= */
/* Shared event metadata                                         */
/* Used by EventContext, EventCreation and the Events page.      */
/* ============================================================= */

/** How an event takes place. All events are online. */
export type EventMode = "online";

export const EVENT_MODE_OPTIONS: { value: EventMode; label: string }[] = [
  { value: "online", label: "Online" },
];

export const EVENT_MODE_LABELS: Record<EventMode, string> = {
  online: "Online",
};

export const EVENT_MODE_BADGE_STYLES: Record<EventMode, string> = {
  online:
    "bg-[#0078d4]/10 border-[#0078d4]/25 text-[#0078d4] dark:text-[#04a4ec] dark:bg-[#0078d4]/15 dark:border-[#0078d4]/30",
};

/** Normalize any legacy event mode to "online". */
export const normaliseEventMode = (value?: string): EventMode => {
  void value;
  return "online";
};

/* ------------------------------------------------------------- */
/* Course (qualification) levels                                  */
/* ------------------------------------------------------------- */

/**
 * Course levels an event can target. Selecting one means:
 * "everyone enrolled in a course of this level can participate".
 */
export const COURSE_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "bachelors", label: "Bachelor's Degree" },
  { value: "doctorate", label: "Doctorate Degree" },
  { value: "masters", label: "Master's Degree" },
  { value: "diploma", label: "Diploma" },
  { value: "certificate", label: "Certification" },
  { value: "professional", label: "Professional" },
];

/** Select values for course levels look like `type:bachelors`. */
export const COURSE_TYPE_PREFIX = "type:";

export const courseTypeLabel = (value?: string): string =>
  COURSE_TYPE_OPTIONS.find((option) => option.value === value)?.label ??
  "Course";

export const isCourseTypeValue = (value: string): boolean =>
  value.startsWith(COURSE_TYPE_PREFIX);

export const courseTypeFromValue = (value: string): string | undefined =>
  isCourseTypeValue(value)
    ? value.slice(COURSE_TYPE_PREFIX.length) || undefined
    : undefined;

/* ------------------------------------------------------------- */
/* Event visibility (Go Live vs Private) & formats                */
/* ------------------------------------------------------------- */

import type {
  AppEvent,
  EventBannerSize,
  EventFormatCategory,
  EventVisibilityType,
} from "../types";

export const EVENT_FORMAT_OPTIONS: {
  value: EventFormatCategory;
  label: string;
}[] = [
  { value: "webinar", label: "Webinar" },
  { value: "conference", label: "Conference" },
  { value: "meeting", label: "Meetings" },
  { value: "summit", label: "Summit" },
  { value: "workshop", label: "Workshop" },
  { value: "seminar", label: "Seminar" },
  { value: "lecture", label: "Live Lecture" },
  { value: "other", label: "General Session" },
];

export const EVENT_FORMAT_LABELS: Record<EventFormatCategory, string> = {
  webinar: "Webinar",
  conference: "Conference",
  meeting: "Meetings",
  summit: "Summit",
  workshop: "Workshop",
  seminar: "Seminar",
  lecture: "Live Lecture",
  other: "Session",
};

export const normaliseEventType = (
  event?: Partial<AppEvent>,
): EventVisibilityType => {
  if (event?.eventType === "go_live" || event?.eventType === "private") {
    return event.eventType;
  }
  // Legacy fallback: course/level-restricted events default to private; general events default to go_live
  return event?.courseId || event?.courseType ? "private" : "go_live";
};

export const normaliseEventFormat = (
  value?: string,
): EventFormatCategory => {
  if (
    value === "webinar" ||
    value === "conference" ||
    value === "meeting" ||
    value === "summit" ||
    value === "workshop" ||
    value === "seminar" ||
    value === "lecture" ||
    value === "other"
  ) {
    return value;
  }
  return "webinar";
};

/** Event categories that support pre-event shareable registration links. */
export const REGISTRABLE_EVENT_CATEGORIES: EventFormatCategory[] = [
  "webinar",
  "conference",
  "summit",
  "workshop",
  "seminar",
];

/** Returns true when an event's format supports pre-event registration. */
export const supportsEventRegistration = (
  event?: Partial<AppEvent> | null,
): boolean => {
  if (!event) return false;
  const format = normaliseEventFormat(event.category);
  return REGISTRABLE_EVENT_CATEGORIES.includes(format);
};

/** Relative app path to an event's dedicated details or registration route. */
export const getEventDetailsPath = (
  eventId: string,
  options?: { register?: boolean },
): string => {
  const encodedId = encodeURIComponent(eventId);
  return options?.register
    ? `/events/${encodedId}/register`
    : `/events/${encodedId}`;
};

/** Full shareable URL for an event's details page or pre-event registration page. */
export const getEventDetailsUrl = (
  eventId: string,
  options?: { register?: boolean },
): string => {
  const path = getEventDetailsPath(eventId, options);
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
};

/* ------------------------------------------------------------- */
/* Event banner display sizes                                    */
/* ------------------------------------------------------------- */

export const EVENT_BANNER_SIZE_OPTIONS: {
  value: EventBannerSize;
  label: string;
  dimensions: string;
  hint: string;
  maxWidth: number;
  maxHeight: number;
}[] = [
  {
    value: "standard",
    label: "Standard Banner",
    dimensions: "1200 × 630 px",
    hint: "Wide landscape banner (16:9 / 1.9:1)",
    maxWidth: 1200,
    maxHeight: 630,
  },
  {
    value: "full",
    label: "Full Poster",
    dimensions: "1080 × 1350 px",
    hint: "Portrait flyer shown uncropped (4:5)",
    maxWidth: 1080,
    maxHeight: 1350,
  },
];

export const normaliseEventBannerSize = (value?: string): EventBannerSize => {
  return value === "full" ? "full" : "standard";
};

export type EventBannerDisplayContext =
  | "preview"
  | "card"
  | "home"
  | "detail";

export const getEventBannerClasses = (
  size?: EventBannerSize,
  context: EventBannerDisplayContext = "detail",
): { container: string; image: string } => {
  const resolved = normaliseEventBannerSize(size);
  const hoverZoom =
    context === "card" || context === "home"
      ? " group-hover:scale-[1.02] transition-transform duration-300"
      : "";

  if (resolved === "full") {
    const maxHeightByContext: Record<EventBannerDisplayContext, string> = {
      preview: "max-h-96",
      card: "max-h-72",
      home: "max-h-64",
      detail: "max-h-[36rem]",
    };
    const maxH = maxHeightByContext[context];
    return {
      container: `flex items-center justify-center ${maxH}`,
      image: `w-full ${maxH} object-contain${hoverZoom}`,
    };
  }

  const standardHeights: Record<EventBannerDisplayContext, string> = {
    preview: "aspect-[1200/630]",
    card: "h-40",
    home: "h-36",
    detail: "h-52 sm:h-72",
  };

  return {
    container: standardHeights[context],
    image: `w-full h-full object-cover${hoverZoom}`,
  };
};



