import { normalizeLiveRoomName } from "./liveClass";

export interface PendingWaitingRoomEntry {
  roomName: string;
  eventId?: string;
  courseId?: string;
  title?: string;
  joinUrl: string;
  requestedAt: number;
}

export interface WaitingRoomAdmittedAlert {
  id: string;
  roomName: string;
  eventId?: string;
  courseId?: string;
  title: string;
  isEvent: boolean;
  joinUrl: string;
  admittedAt: number;
}

const PENDING_WAITING_ROOMS_KEY = "bp_pending_waiting_rooms_v1";
const PENDING_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const ADMITTED_EVENT_NAME = "bp:waiting-room-admitted";
const ENDED_EVENT_NAME = "bp:waiting-room-ended";

const safeGet = (key: string): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeSet = (key: string, value: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
};

export const buildWaitingRoomJoinUrl = (params: {
  roomName: string;
  eventId?: string;
  courseId?: string;
}): string => {
  const cleanRoom = normalizeLiveRoomName(params.roomName, params.courseId || params.eventId);
  const qs = new URLSearchParams();
  if (params.eventId) {
    qs.set("eventId", params.eventId);
  } else if (params.courseId) {
    qs.set("courseId", params.courseId);
  }
  qs.set("admitted", "1");
  return `/live/${encodeURIComponent(cleanRoom)}?${qs.toString()}`;
};

export const readPendingWaitingRooms = (nowMs = Date.now()): PendingWaitingRoomEntry[] => {
  const raw = safeGet(PENDING_WAITING_ROOMS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as PendingWaitingRoomEntry[]).filter(
      (item) =>
        Boolean(item?.roomName) &&
        nowMs - Number(item.requestedAt || 0) < PENDING_TTL_MS,
    );
  } catch {
    return [];
  }
};

export const recordPendingWaitingRoom = (params: {
  roomName: string;
  eventId?: string;
  courseId?: string;
  title?: string;
}): void => {
  const cleanRoom = normalizeLiveRoomName(params.roomName, params.courseId || params.eventId);
  if (!cleanRoom) return;
  const now = Date.now();
  const prev = readPendingWaitingRooms(now).filter((e) => e.roomName !== cleanRoom);
  const next: PendingWaitingRoomEntry = {
    roomName: cleanRoom,
    eventId: params.eventId,
    courseId: params.courseId,
    title: params.title,
    joinUrl: buildWaitingRoomJoinUrl({
      roomName: cleanRoom,
      eventId: params.eventId,
      courseId: params.courseId,
    }),
    requestedAt: now,
  };
  safeSet(PENDING_WAITING_ROOMS_KEY, JSON.stringify([next, ...prev].slice(0, 12)));
};

export const clearPendingWaitingRoom = (roomNameOrId?: string | null): void => {
  if (!roomNameOrId) return;
  const normalized = normalizeLiveRoomName(roomNameOrId);
  const prev = readPendingWaitingRooms();
  const next = prev.filter(
    (e) =>
      e.roomName !== normalized &&
      e.roomName !== roomNameOrId &&
      e.eventId !== roomNameOrId &&
      e.courseId !== roomNameOrId,
  );
  safeSet(PENDING_WAITING_ROOMS_KEY, JSON.stringify(next));
};

export interface ServerWaitingRoomAdmittedPayload {
  room: string;
  courseId?: string;
  eventId?: string;
  admittedAt?: number;
}

export const emitServerWaitingRoomAdmitted = (
  payload: ServerWaitingRoomAdmittedPayload,
): void => {
  if (typeof window === "undefined" || !payload?.room) return;
  window.dispatchEvent(
    new CustomEvent<ServerWaitingRoomAdmittedPayload>(ADMITTED_EVENT_NAME, {
      detail: payload,
    }),
  );
};

export const subscribeServerWaitingRoomAdmitted = (
  handler: (payload: ServerWaitingRoomAdmittedPayload) => void,
): (() => void) => {
  if (typeof window === "undefined") return () => {};
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<ServerWaitingRoomAdmittedPayload>;
    if (custom.detail?.room) {
      handler(custom.detail);
    }
  };
  window.addEventListener(ADMITTED_EVENT_NAME, listener);
  return () => {
    window.removeEventListener(ADMITTED_EVENT_NAME, listener);
  };
};

export interface ServerWaitingRoomEndedPayload {
  room: string;
  courseId?: string;
  eventId?: string;
  endedAt?: number;
}

export const emitServerWaitingRoomEnded = (
  payload: ServerWaitingRoomEndedPayload,
): void => {
  if (typeof window === "undefined" || !payload?.room) return;
  window.dispatchEvent(
    new CustomEvent<ServerWaitingRoomEndedPayload>(ENDED_EVENT_NAME, {
      detail: payload,
    }),
  );
};

export const subscribeServerWaitingRoomEnded = (
  handler: (payload: ServerWaitingRoomEndedPayload) => void,
): (() => void) => {
  if (typeof window === "undefined") return () => {};
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<ServerWaitingRoomEndedPayload>;
    if (custom.detail?.room) {
      handler(custom.detail);
    }
  };
  window.addEventListener(ENDED_EVENT_NAME, listener);
  return () => {
    window.removeEventListener(ENDED_EVENT_NAME, listener);
  };
};

/**
 * Pure helper determining whether an accepted waiting-room alert should be shown
 * to the user on their current screen. Strictly requires the call to be actively in session.
 */
export const shouldDisplayAcceptedWaitingRoomAlert = (params: {
  alertRoomName: string;
  alertEventId?: string;
  alertCourseId?: string;
  alertKey: string;
  isCallInSession: boolean;
  dismissedKeys: Set<string>;
  currentPathname: string;
  currentSearch: string;
  activeCallRoomName?: string | null;
}): boolean => {
  if (!params.alertRoomName) return false;
  if (!params.isCallInSession) return false;
  if (params.dismissedKeys.has(params.alertKey)) return false;

  const targetRoom = normalizeLiveRoomName(
    params.alertRoomName,
    params.alertCourseId || params.alertEventId,
  ).toLowerCase();

  // Suppress if already connected to this exact live call (expanded OR floating PiP)
  if (params.activeCallRoomName) {
    const activeNorm = normalizeLiveRoomName(params.activeCallRoomName).toLowerCase();
    if (activeNorm === targetRoom) return false;
  }

  // Suppress if user is currently on this exact live room / active course live viewport
  const decodedPath = decodeURIComponent(params.currentPathname || "").toLowerCase();
  const searchParams = new URLSearchParams(params.currentSearch || "");
  if (decodedPath.startsWith("/live/")) {
    const pathRoom = normalizeLiveRoomName(
      decodedPath.replace(/^\/live\//, ""),
      searchParams.get("courseId") || searchParams.get("eventId") || undefined,
    ).toLowerCase();
    if (
      pathRoom === targetRoom ||
      (params.alertEventId && searchParams.get("eventId") === params.alertEventId)
    ) {
      return false;
    }
  }

  if (
    params.alertCourseId &&
    decodedPath === `/course/${params.alertCourseId.toLowerCase()}` &&
    (searchParams.get("live") === "true" || searchParams.get("joinLive") === "true")
  ) {
    return false;
  }

  return true;
};
