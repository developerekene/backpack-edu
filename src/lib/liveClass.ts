import { ScheduleEvent } from '../types';
import { centralApiClient, fetchLiveKitToken } from './centralApiClient';

const registeredShortLinkSignatures = new Map<string, string>();

export const sanitizeRoomName = (name: string): string => {
  return (name || 'backpack-live-class')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '') || 'backpack-live-class';
};

/**
 * Normalizes any course live room name so that all invite links, guest speaker links,
 * student joins, and page refreshes for the same course always converge to the exact
 * same canonical room slug (`course-backpack-<courseId>`).
 */
export const normalizeLiveRoomName = (rawName?: string | null, courseId?: string): string => {
  if (courseId && (!rawName || rawName === 'backpack-live-class' || rawName === 'backpack-public-classroom')) {
    const cleanCourse = sanitizeRoomName(courseId);
    return sanitizeRoomName(`course-backpack-${cleanCourse}`);
  }
  const base = sanitizeRoomName(rawName || (courseId ? `course-backpack-${courseId}` : 'backpack-live-class'));
  if (base.startsWith('course-backpack-')) {
    const sessionIdx = base.indexOf('-session-');
    if (sessionIdx > 'course-backpack-'.length) {
      return base.slice(0, sessionIdx);
    }
  }
  return base;
};

/**
 * Generates a unique, non-guessable, single-use UUID session ID for a specific lecture instance.
 */
export const generateUniqueSessionId = (): string => {
  const randomUuid = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 9)}`;
  return randomUuid;
};

/**
 * Returns a canonical room name for a live class session across all participants.
 * Format: `course-backpack-${courseId}`
 */
export const getLiveClassRoomName = (
  event?: Partial<ScheduleEvent> | null,
  courseId?: string
): string => {
  const effectiveCourseId = event?.courseId || courseId;
  if (effectiveCourseId) {
    const cleanCourseId = sanitizeRoomName(effectiveCourseId);
    return sanitizeRoomName(`course-backpack-${cleanCourseId}`);
  }

  if (event?.meetingUrl) {
    try {
      const parts = event.meetingUrl.split('/');
      const last = parts[parts.length - 1]?.split('#')[0]?.split('?')[0];
      if (last && last.trim().length > 0 && !last.includes('.com') && !last.includes('.org') && !last.includes('http')) {
        return normalizeLiveRoomName(last);
      }
    } catch {
      // fallback
    }
  }

  if (event?.id) {
    return normalizeLiveRoomName(`course-backpack-${sanitizeRoomName(event.id)}`);
  }

  return 'course-backpack-classroom';
};

/**
 * Determines whether a schedule event is genuinely live right now.
 * Protects against stale Firestore documents, ghost sessions, and ended classes.
 */
export const isEventLiveActive = (event?: Partial<ScheduleEvent> | null): boolean => {
  if (!event || !event.isActive || Boolean(event.endedAt)) return false;
  if (!event.courseId) return false;

  if (typeof window !== 'undefined') {
    const courseEndedTime = Number(localStorage.getItem(`bp_course_live_ended_${event.courseId}`) || 0);
    const eventCreatedTime = Number(
      (event.id && event.id.startsWith('live_') ? Number(event.id.split('_').pop()) : 0) ||
      event.createdAt ||
      0
    );
    if (courseEndedTime > 0 && eventCreatedTime > 0 && eventCreatedTime <= courseEndedTime) {
      return false;
    }
    if (courseEndedTime > 0 && (!event.updatedAt || Number(event.updatedAt) <= courseEndedTime)) {
      return false;
    }
  }

  // Ad-hoc live events older than 2 hours are never actively live
  if (event.id && event.id.startsWith('live_')) {
    const parsedTime = Number(event.id.split('_').pop());
    if (parsedTime && !isNaN(parsedTime) && Date.now() - parsedTime > 2 * 60 * 60 * 1000) {
      return false;
    }
  }

  return true;
};

export interface ScheduleSlotWindowEvaluation {
  canStart: boolean;
  status: 'upcoming' | 'open' | 'ended' | 'invalid';
  windowStartMs: number;
  windowEndMs: number;
  earlyOpenMins: number;
  graceEndMins: number;
  message: string;
}

export const parseScheduleSlotStartMs = (dateStr?: string, timeStr?: string): number | null => {
  if (!dateStr || !timeStr) return null;
  const trimmedDate = dateStr.trim();
  const trimmedTime = timeStr.trim();

  // Match YYYY-MM-DD (or YYYY/MM/DD)
  const dateMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmedDate);
  if (!dateMatch) {
    // Cross-browser ISO-safe fallback (Safari rejects "YYYY-MM-DD HH:mm" with space)
    const isoCandidate = `${trimmedDate}T${trimmedTime}`.replace(/\s+/g, 'T');
    const parsedIso = Date.parse(isoCandidate);
    if (!Number.isNaN(parsedIso)) return parsedIso;
    const parsedFallback = Date.parse(`${trimmedDate} ${trimmedTime}`);
    return Number.isNaN(parsedFallback) ? null : parsedFallback;
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]) - 1;
  const day = Number(dateMatch[3]);

  // Support "HH:mm" and "h:mm AM/PM"
  let hours: number;
  let minutes: number;
  const amPmMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmedTime);
  const twentyFourMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmedTime);

  if (amPmMatch) {
    hours = Number(amPmMatch[1]) % 12;
    if (amPmMatch[3].toUpperCase() === 'PM') hours += 12;
    minutes = Number(amPmMatch[2]);
  } else if (twentyFourMatch) {
    hours = Number(twentyFourMatch[1]);
    minutes = Number(twentyFourMatch[2]);
  } else {
    const parsedIso = Date.parse(`${trimmedDate}T${trimmedTime}`);
    if (!Number.isNaN(parsedIso)) return parsedIso;
    const parsedFallback = Date.parse(`${trimmedDate} ${trimmedTime}`);
    return Number.isNaN(parsedFallback) ? null : parsedFallback;
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const dt = new Date(year, month, day, hours, minutes, 0, 0);
  const ms = dt.getTime();
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Computes the exact scheduled end timestamp (ms) for a timetable class slot,
 * honoring explicit `endTime` if set and falling back to `start + durationMins`.
 */
export const getScheduleSlotEndMs = (
  event?: Partial<ScheduleEvent> | null,
): number | null => {
  if (!event || !event.date || !event.time) return null;
  const slotStartMs = parseScheduleSlotStartMs(event.date, event.time);
  if (!slotStartMs) return null;
  if (event.endTime) {
    const parsedEndMs = parseScheduleSlotStartMs(event.date, event.endTime);
    if (parsedEndMs) {
      if (parsedEndMs > slotStartMs) return parsedEndMs;
      return parsedEndMs + 24 * 60 * 60 * 1000;
    }
  }
  const durationMins = Math.max(1, Number(event.durationMins || 60));
  return slotStartMs + durationMins * 60 * 1000;
};

/**
 * Validates whether a preset timetable class can be started at `nowMs`.
 * Enforces that only preset timetable entries (never impromptu/ad-hoc calls)
 * can be started within their scheduled window (up to 10 mins early until scheduled end time).
 */
export const evaluateScheduleSlotWindow = (
  event?: Partial<ScheduleEvent> | null,
  nowMs: number = Date.now(),
): ScheduleSlotWindowEvaluation => {
  const earlyOpenMins = 10;
  const graceEndMins = 0;

  if (!event || !event.id || event.id.startsWith('live_') || !event.date || !event.time) {
    return {
      canStart: false,
      status: 'invalid',
      windowStartMs: 0,
      windowEndMs: 0,
      earlyOpenMins,
      graceEndMins,
      message: 'Only a preset timetable class can be started during its scheduled date and time.',
    };
  }

  if (event.endedAt && !event.isActive) {
    return {
      canStart: false,
      status: 'ended',
      windowStartMs: 0,
      windowEndMs: 0,
      earlyOpenMins,
      graceEndMins,
      message: 'This scheduled session has already been completed.',
    };
  }

  const slotStartMs = parseScheduleSlotStartMs(event.date, event.time);
  const slotEndMs = getScheduleSlotEndMs(event);
  if (!slotStartMs || !slotEndMs) {
    return {
      canStart: false,
      status: 'invalid',
      windowStartMs: 0,
      windowEndMs: 0,
      earlyOpenMins,
      graceEndMins,
      message: 'Scheduled date or start time is invalid.',
    };
  }

  const windowStartMs = slotStartMs - earlyOpenMins * 60 * 1000;
  const windowEndMs = slotEndMs;

  if (nowMs >= windowEndMs) {
    const endLabel = event.endTime
      ? `${event.time} – ${event.endTime}`
      : event.time;
    return {
      canStart: false,
      status: 'ended',
      windowStartMs,
      windowEndMs,
      earlyOpenMins,
      graceEndMins,
      message: `Scheduled window for ${event.date} (${endLabel}) has ended. Schedule a new timetable slot to start a class.`,
    };
  }

  if (isEventLiveActive(event)) {
    return {
      canStart: true,
      status: 'open',
      windowStartMs,
      windowEndMs,
      earlyOpenMins,
      graceEndMins,
      message: 'Live class is currently in progress.',
    };
  }

  if (nowMs < windowStartMs) {
    const minsUntilOpen = Math.ceil((windowStartMs - nowMs) / 60000);
    const openTimeStr = new Date(windowStartMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return {
      canStart: false,
      status: 'upcoming',
      windowStartMs,
      windowEndMs,
      earlyOpenMins,
      graceEndMins,
      message:
        minsUntilOpen >= 60
          ? `Scheduled for ${event.date} at ${event.time} (opens ${earlyOpenMins} mins before at ${openTimeStr}).`
          : `Opens in ${minsUntilOpen} min${minsUntilOpen === 1 ? '' : 's'} at ${openTimeStr} for ${event.date} ${event.time}.`,
    };
  }

  return {
    canStart: true,
    status: 'open',
    windowStartMs,
    windowEndMs,
    earlyOpenMins,
    graceEndMins,
    message: 'Within scheduled timetable window. Ready to start.',
  };
};

export const findStartableTimetableSlot = (
  events: ScheduleEvent[],
  courseId: string,
  nowMs: number = Date.now(),
): { event: ScheduleEvent | null; nextUpcoming: ScheduleEvent | null } => {
  const coursePresets = events.filter(
    (e) => e.courseId === courseId && e.id && !e.id.startsWith('live_'),
  );
  let openEvent: ScheduleEvent | null = null;
  let nextUpcoming: ScheduleEvent | null = null;
  let nextStartMs = Number.POSITIVE_INFINITY;

  for (const evt of coursePresets) {
    const evalResult = evaluateScheduleSlotWindow(evt, nowMs);
    if (evalResult.canStart) {
      if (isEventLiveActive(evt)) return { event: evt, nextUpcoming: null };
      if (!openEvent) openEvent = evt;
    } else if (evalResult.status === 'upcoming') {
      const startMs = parseScheduleSlotStartMs(evt.date, evt.time) ?? Number.POSITIVE_INFINITY;
      if (startMs < nextStartMs) {
        nextStartMs = startMs;
        nextUpcoming = evt;
      }
    }
  }

  return { event: openEvent, nextUpcoming };
};

/**
 * Destroys a LiveKit room permanently on the server and kicks out lingering connections.
 */
export const endLiveClassSessionApi = async (
  roomName: string,
  courseId?: string,
  eventId?: string,
  senderId?: string,
): Promise<{ success: boolean; message?: string; error?: string }> => {
  try {
    const res = await centralApiClient('/api/livekit/end-room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomName,
        courseId,
        eventId,
        senderId,
      }),
    });
    if (res.ok) {
      return await res.json();
    }
    const errText = await res.text();
    return { success: false, error: errText };
  } catch (err) {
    console.warn('[LiveKit API] end-room network notice:', err);
    return { success: false, error: String(err) };
  }
};

/**
 * Returns the primary in-app LiveKit classroom destination route.
 */
export const getLiveKitMeetingUrl = (courseId: string, eventId?: string): string => {
  return `/course/${courseId}?live=true${eventId ? `&eventId=${eventId}` : ''}`;
};

/**
 * Returns the direct standalone room join URL for a live class (full length).
 */
export const getLiveKitDirectUrl = (roomName: string, role?: 'speaker' | 'attendee', courseId?: string): string => {
  const clean = normalizeLiveRoomName(roomName, courseId);
  const params = new URLSearchParams();
  if (role === 'speaker') params.set('role', 'speaker');
  if (courseId) params.set('courseId', courseId);
  const queryStr = params.toString() ? `?${params.toString()}` : '';
  const path = `/live/${clean}${queryStr}`;
  if (typeof window !== 'undefined') {
    return `${window.location.origin}${path}`;
  }
  return path;
};

/**
 * Computes a deterministic 6-character alphanumeric hash for any string.
 */
const hashShortCode = (input: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(6, '0').slice(0, 6);
};

/**
 * Generates a deterministic, ultra-short 6-character code for a course or live room
 * so guest teachers/attendees can easily copy, read, and remember the link (e.g. `/g/050cd1`).
 * Event rooms (`evt-...` or non-course rooms) always derive their code from `cleanRoom`
 * so linked courses never hijack an event's room URL.
 */
export const getShortLiveCode = (roomName?: string | null, courseId?: string): string => {
  const cleanRoom = normalizeLiveRoomName(roomName, courseId);
  const isCourseRoom = !roomName || cleanRoom.startsWith('course-backpack-');

  if (isCourseRoom && courseId) {
    const rawCourse = courseId
      .toLowerCase()
      .replace(/^course-backpack-c-/, '')
      .replace(/^course-backpack-/, '')
      .replace(/^c[-_]/, '')
      .replace(/[^a-z0-9]/g, '');
    if (rawCourse.length >= 6) {
      return rawCourse.slice(0, 6);
    }
    return (rawCourse + 'bpclass').slice(0, 6);
  }

  // Event or custom room: preserve uniqueness per room slug so different events never share a code
  const slugAlpha = cleanRoom
    .toLowerCase()
    .replace(/^evt[-_]/, '')
    .replace(/[^a-z0-9]/g, '');
  const hash = hashShortCode(cleanRoom);
  return `${slugAlpha.slice(0, 2)}${hash}`.slice(0, 6).padEnd(6, '0');
};

/**
 * Persists the short-code -> full-room-link mapping in Firestore and localStorage
 * so that opening `/g/:code` or `/j/:code` on any device expands into the full classroom URL.
 */
export const registerShortLiveLink = async (
  roomName: string,
  courseId?: string,
  eventId?: string
): Promise<{
  code: string;
  shortSpeakerUrl: string;
  shortAttendeeUrl: string;
  fullSpeakerPath: string;
  fullAttendeePath: string;
}> => {
  const cleanRoom = normalizeLiveRoomName(roomName, courseId);
  const code = getShortLiveCode(cleanRoom, courseId);
  const extraParams = new URLSearchParams();
  if (eventId) extraParams.set('eventId', eventId);
  if (courseId) extraParams.set('courseId', courseId);
  const extraStr = extraParams.toString();

  const fullSpeakerPath = `/live/${cleanRoom}?role=speaker${extraStr ? `&${extraStr}` : ''}`;
  const fullAttendeePath = `/live/${cleanRoom}${extraStr ? `?${extraStr}` : ''}`;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shortSpeakerUrl = `${origin}/g/${code}`;
  const shortAttendeeUrl = `${origin}/j/${code}`;

  const payload = {
    code,
    roomName: cleanRoom,
    courseId: courseId || null,
    eventId: eventId || null,
    fullSpeakerPath,
    fullAttendeePath,
    updatedAt: Date.now(),
  };

  const signature = `${cleanRoom}|${courseId || ''}|${eventId || ''}`;
  const cacheKey = `bp_short_link_${code}`;
  let alreadySyncedRemote = registeredShortLinkSignatures.get(code) === signature;

  if (typeof window !== 'undefined') {
    try {
      const existingRaw = localStorage.getItem(cacheKey);
      if (existingRaw) {
        const existingParsed = JSON.parse(existingRaw);
        if (
          existingParsed?.roomName === cleanRoom &&
          (existingParsed?.courseId || null) === (courseId || null) &&
          (existingParsed?.eventId || null) === (eventId || null) &&
          existingParsed?.remoteSyncedAt &&
          Date.now() - Number(existingParsed.remoteSyncedAt) < 12 * 60 * 60 * 1000
        ) {
          alreadySyncedRemote = true;
          registeredShortLinkSignatures.set(code, signature);
        }
      }
      localStorage.setItem(cacheKey, JSON.stringify({ ...payload, remoteSyncedAt: alreadySyncedRemote ? Date.now() : undefined }));
    } catch {
      /* ignore */
    }
  }

  if (!alreadySyncedRemote) {
    try {
      const res = await fetch('/api/livekit/short-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        registeredShortLinkSignatures.set(code, signature);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ ...payload, remoteSyncedAt: Date.now() }));
          } catch {
            /* ignore */
          }
        }
      }
    } catch {
      /* ignore */
    }
  }

  return {
    code,
    shortSpeakerUrl,
    shortAttendeeUrl,
    fullSpeakerPath,
    fullAttendeePath,
  };
};

/**
 * Resolves a short code back to its full-length classroom or event URL path.
 */
export const resolveShortLiveCode = async (
  code: string,
  mode: 'speaker' | 'attendee' = 'speaker',
  knownCourses?: Array<{ id: string }>,
  knownEvents?: Array<{ id: string; roomName?: string; courseId?: string }>
): Promise<string | null> => {
  const cleanCode = (code || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleanCode) return null;

  // 1. Check loaded events first so private/public event invite links always converge to the exact event room
  if (Array.isArray(knownEvents) && knownEvents.length > 0) {
    const matchedEvt = knownEvents.find(
      (evt) =>
        getShortLiveCode(evt.roomName || `evt-${evt.id}`, evt.courseId) === cleanCode ||
        getShortLiveCode(evt.roomName || `evt-${evt.id}`) === cleanCode ||
        getShortLiveCode(`evt-${evt.id}`, evt.courseId) === cleanCode ||
        getShortLiveCode(`evt-${evt.id}`) === cleanCode ||
        getShortLiveCode(evt.id) === cleanCode
    );
    if (matchedEvt) {
      const cleanRoom = normalizeLiveRoomName(matchedEvt.roomName || `evt-${matchedEvt.id}`);
      const params = new URLSearchParams();
      if (mode === 'speaker') params.set('role', 'speaker');
      params.set('eventId', matchedEvt.id);
      if (matchedEvt.courseId) params.set('courseId', matchedEvt.courseId);
      return `/live/${cleanRoom}?${params.toString()}`;
    }
  }

  // 2. Check local cache for 0ms resolution
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(`bp_short_link_${cleanCode}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.fullSpeakerPath && parsed?.fullAttendeePath) {
          return mode === 'speaker' ? parsed.fullSpeakerPath : parsed.fullAttendeePath;
        }
      }
    } catch {
      /* ignore */
    }
  }

  // 3. Look up in server short_links registry (only accept real JSON responses, never SPA HTML fallback)
  try {
    const res = await fetch(`/api/livekit/short-link/${encodeURIComponent(cleanCode)}`);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = await res.json();
      const data = json?.record;
      if (data?.fullSpeakerPath || data?.roomName) {
        const room = normalizeLiveRoomName(data.roomName, data.courseId || undefined);
        const params = new URLSearchParams();
        if (mode === 'speaker') params.set('role', 'speaker');
        if (data.eventId) params.set('eventId', data.eventId);
        if (data.courseId) params.set('courseId', data.courseId);
        const q = params.toString();
        return mode === 'speaker'
          ? data.fullSpeakerPath || `/live/${room}${q ? `?${q}` : ''}`
          : data.fullAttendeePath || `/live/${room}${q ? `?${q}` : ''}`;
      }
    }
  } catch {
    /* ignore */
  }

  // 4. Check loaded courses deterministically
  if (Array.isArray(knownCourses) && knownCourses.length > 0) {
    const matchedCourse = knownCourses.find(
      (c) => getShortLiveCode(undefined, c.id) === cleanCode
    );
    if (matchedCourse) {
      const cleanRoom = normalizeLiveRoomName(undefined, matchedCourse.id);
      return mode === 'speaker'
        ? `/live/${cleanRoom}?role=speaker&courseId=${encodeURIComponent(matchedCourse.id)}`
        : `/live/${cleanRoom}?courseId=${encodeURIComponent(matchedCourse.id)}`;
    }
  }

  return null;
};

/**
 * Synchronous helper to get the shortened Guest Speaker / Teacher URL (`/g/<code>`)
 */
export const getShortSpeakerJoinUrl = (roomName: string, courseId?: string, eventId?: string): string => {
  const code = getShortLiveCode(roomName, courseId);
  const cleanRoom = normalizeLiveRoomName(roomName, courseId);
  const extraParams = new URLSearchParams();
  if (eventId) extraParams.set('eventId', eventId);
  if (courseId) extraParams.set('courseId', courseId);
  const extraStr = extraParams.toString();
  if (typeof window !== 'undefined') {
    try {
      const cacheKey = `bp_short_link_${code}`;
      if (!localStorage.getItem(cacheKey)) {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            code,
            roomName: cleanRoom,
            courseId: courseId || null,
            eventId: eventId || null,
            fullSpeakerPath: `/live/${cleanRoom}?role=speaker${extraStr ? `&${extraStr}` : ''}`,
            fullAttendeePath: `/live/${cleanRoom}${extraStr ? `?${extraStr}` : ''}`,
            updatedAt: Date.now(),
          })
        );
      }
    } catch {
      /* ignore */
    }
    return `${window.location.origin}/g/${code}`;
  }
  return `/g/${code}`;
};

/**
 * Synchronous helper to get the shortened Attendee Join URL (`/j/<code>`)
 */
export const getShortAttendeeJoinUrl = (roomName: string, courseId?: string, eventId?: string): string => {
  const code = getShortLiveCode(roomName, courseId);
  const cleanRoom = normalizeLiveRoomName(roomName, courseId);
  const extraParams = new URLSearchParams();
  if (eventId) extraParams.set('eventId', eventId);
  if (courseId) extraParams.set('courseId', courseId);
  const extraStr = extraParams.toString();
  if (typeof window !== 'undefined') {
    try {
      const cacheKey = `bp_short_link_${code}`;
      if (!localStorage.getItem(cacheKey)) {
        localStorage.setItem(
          cacheKey,
          JSON.stringify({
            code,
            roomName: cleanRoom,
            courseId: courseId || null,
            eventId: eventId || null,
            fullSpeakerPath: `/live/${cleanRoom}?role=speaker${extraStr ? `&${extraStr}` : ''}`,
            fullAttendeePath: `/live/${cleanRoom}${extraStr ? `?${extraStr}` : ''}`,
            updatedAt: Date.now(),
          })
        );
      }
    } catch {
      /* ignore */
    }
    return `${window.location.origin}/j/${code}`;
  }
  return `/j/${code}`;
};

/**
 * Calls the backend /api/livekit/create-url endpoint which triggers a call to
 * the KeySafe Render URL vault (https://keysafe-ntia.onrender.com) and generates
 * the direct room URL and LiveKit token.
 */
export const createLiveKitMeetingUrl = async (params: {
  roomName: string;
  participantName?: string;
  role?: string;
  courseId?: string;
  forceSync?: boolean;
}): Promise<{
  success: boolean;
  url: string;
  joinUrl: string;
  token?: string;
  wsUrl?: string | null;
  renderUrlCalled?: string;
  keySafeStatus?: unknown;
}> => {
  const directUrl = getLiveKitDirectUrl(params.roomName, undefined, params.courseId);
  try {
    const tokenData = await fetchLiveKitToken(params.roomName, params.participantName || 'Instructor');
    if (tokenData && tokenData.token && (tokenData.wsUrl || tokenData.livekitUrl)) {
      return {
        success: true,
        url: directUrl,
        joinUrl: directUrl,
        token: tokenData.token,
        wsUrl: tokenData.wsUrl || tokenData.livekitUrl,
        renderUrlCalled: 'https://keysafe-ntia.onrender.com/api/livekit/token',
      };
    }
  } catch (err) {
    console.warn('[LiveKit API] KeySafe token error:', err);
  }

  return {
    success: false,
    url: directUrl,
    joinUrl: directUrl,
  };
};

/**
 * Returns the meeting URL for the room - defaults to native LiveKit direct URL
 */
export const getJitsiMeetingUrl = (roomName: string): string => {
  return getLiveKitDirectUrl(roomName);
};
