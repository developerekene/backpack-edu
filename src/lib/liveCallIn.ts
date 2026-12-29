import { doc, getDoc, setDoc } from "firebase/firestore";
import { db, isFirestoreQuotaCooldownActive } from "./firebase";
import { getFirebaseAuthHeaders } from "./authFetch";
import { normalizeLiveRoomName } from "./liveClass";
import {
  emitServerWaitingRoomAdmitted,
  emitServerWaitingRoomEnded,
} from "./waitingRoomWatcher";

export type LiveCallInStatus =
  | "ringing"
  | "accepted"
  | "declined"
  | "cancelled"
  | "missed";

export interface LiveCallInRecord {
  id: string;
  room: string;
  courseId?: string;
  eventId?: string;
  sessionTitle: string;
  isEventCall: boolean;
  joinUrl: string;
  note?: string;
  targetUserId: string;
  targetName: string;
  targetEmail?: string;
  targetRole?: string;
  callerId: string;
  callerName: string;
  callerRole: "host" | "moderator";
  status: LiveCallInStatus;
  createdAt: number;
  expiresAt: number;
  respondedAt?: number;
}

export interface CallInCandidate {
  id: string;
  name: string;
  email: string;
  role: string;
  inPrimaryGroup: boolean;
  groupLabel?: string;
}

export interface RankedCallInCandidate extends CallInCandidate {
  isAlreadyInCall: boolean;
}

const getSafeRoomDocKey = (roomName: string): string => {
  const normalized = normalizeLiveRoomName(roomName);
  return normalized.replace(/[/#?[\]*]+/g, "_").slice(0, 120) || "default_room";
};

export function buildCallInJoinUrl(params: {
  roomName: string;
  callInId: string;
  courseId?: string;
  eventId?: string;
  isEventCall?: boolean;
}): string {
  const cleanRoom = normalizeLiveRoomName(params.roomName, params.courseId || params.eventId);
  const qs = new URLSearchParams();
  if (params.isEventCall || params.eventId) {
    if (params.eventId) qs.set("eventId", params.eventId);
    qs.set("callInId", params.callInId);
    return `/live/${encodeURIComponent(cleanRoom)}?${qs.toString()}`;
  }
  if (params.courseId) {
    qs.set("courseId", params.courseId);
    qs.set("callInId", params.callInId);
    return `/live/${encodeURIComponent(cleanRoom)}?${qs.toString()}`;
  }
  qs.set("callInId", params.callInId);
  return `/live/${encodeURIComponent(cleanRoom)}?${qs.toString()}`;
}

export function isCallInStillRinging(
  callIn: Pick<LiveCallInRecord, "status" | "expiresAt"> | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!callIn) return false;
  return callIn.status === "ringing" && Number(callIn.expiresAt || 0) > nowMs;
}

export function filterAndRankCallInCandidates(params: {
  candidates: CallInCandidate[];
  query: string;
  scope: "primary" | "all";
  excludeUserId?: string;
  connectedIdentifiers: Set<string>;
}): RankedCallInCandidate[] {
  const normalizedQuery = params.query.trim().toLowerCase();
  const normalizedConnected = new Set<string>();
  for (const id of params.connectedIdentifiers) {
    const clean = String(id || "").trim().toLowerCase();
    if (clean) normalizedConnected.add(clean);
  }

  const seen = new Set<string>();
  const results: RankedCallInCandidate[] = [];

  for (const c of params.candidates) {
    if (!c.id || c.id === params.excludeUserId) continue;
    if (seen.has(c.id)) continue;
    seen.add(c.id);

    const roleLower = String(c.role || "student").toLowerCase();
    const emailLower = String(c.email || "").trim().toLowerCase();
    if (roleLower === "super_admin" || emailLower === "ekenehq@gmail.com") continue;

    if (params.scope === "primary" && !c.inPrimaryGroup) continue;

    if (normalizedQuery) {
      const haystack = `${c.name} ${c.email} ${c.role} ${c.groupLabel || ""}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) continue;
    }

    const nameLower = String(c.name || "").trim().toLowerCase();
    const isAlreadyInCall =
      normalizedConnected.has(c.id.toLowerCase()) ||
      (Boolean(emailLower) && normalizedConnected.has(emailLower)) ||
      (Boolean(nameLower) && normalizedConnected.has(nameLower));

    results.push({
      ...c,
      isAlreadyInCall,
    });
  }

  return results.sort((a, b) => {
    if (a.isAlreadyInCall !== b.isAlreadyInCall) return a.isAlreadyInCall ? 1 : -1;
    if (a.inPrimaryGroup !== b.inPrimaryGroup) return a.inPrimaryGroup ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

async function mirrorCallInToFirestore(record: LiveCallInRecord): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  try {
    const roomKey = getSafeRoomDocKey(record.room);
    await setDoc(
      doc(db, "webrtc_rooms", roomKey, "call_ins", record.id),
      {
        ...record,
        updatedAt: Date.now(),
      },
      { merge: true },
    );
  } catch {
    /* server remains authoritative; ignore Firestore mirror errors */
  }
}

export async function initiateLiveCallIn(params: {
  roomName: string;
  courseId?: string;
  eventId?: string;
  sessionTitle: string;
  isEventCall: boolean;
  targetUserId: string;
  targetName: string;
  targetEmail?: string;
  targetRole?: string;
  callerName: string;
  role: string;
  isHost: boolean;
  isModerator: boolean;
  senderId?: string;
  note?: string;
}): Promise<{ success: boolean; callIn?: LiveCallInRecord; callIns?: LiveCallInRecord[]; error?: string }> {
  const cleanRoom = normalizeLiveRoomName(params.roomName, params.courseId || params.eventId);
  const callInId = `callin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const joinUrl = buildCallInJoinUrl({
    roomName: cleanRoom,
    callInId,
    courseId: params.courseId,
    eventId: params.eventId,
    isEventCall: params.isEventCall,
  });

  try {
    const authHeaders = await getFirebaseAuthHeaders(false);
    const res = await fetch("/api/webrtc/call-in", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({
        id: callInId,
        room: cleanRoom,
        roomName: cleanRoom,
        courseId: params.courseId,
        eventId: params.eventId,
        sessionTitle: params.sessionTitle,
        isEventCall: params.isEventCall,
        joinUrl,
        note: params.note?.trim() || undefined,
        targetUserId: params.targetUserId,
        targetName: params.targetName,
        targetEmail: params.targetEmail,
        targetRole: params.targetRole,
        callerName: params.callerName,
        role: params.role,
        isHost: params.isHost,
        isModerator: params.isModerator,
        senderId: params.senderId,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      callIn?: LiveCallInRecord;
      callIns?: LiveCallInRecord[];
      error?: string;
    };
    if (res.ok && json.success && json.callIn) {
      void mirrorCallInToFirestore(json.callIn);
      return {
        success: true,
        callIn: json.callIn,
        callIns: Array.isArray(json.callIns) ? json.callIns : undefined,
      };
    }
    return {
      success: false,
      error: json.error || `Unable to call user (${res.status})`,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error while calling user",
    };
  }
}

export async function fetchRoomCallIns(
  roomName: string,
  scope?: { courseId?: string; eventId?: string },
): Promise<LiveCallInRecord[]> {
  try {
    const cleanRoom = normalizeLiveRoomName(roomName, scope?.courseId || scope?.eventId);
    const qs = new URLSearchParams({ room: cleanRoom });
    if (scope?.courseId) qs.set("courseId", scope.courseId);
    if (scope?.eventId) qs.set("eventId", scope.eventId);
    const authHeaders = await getFirebaseAuthHeaders(false);
    const res = await fetch(`/api/webrtc/call-in/room?${qs.toString()}`, {
      headers: { Accept: "application/json", ...authHeaders },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { callIns?: LiveCallInRecord[] };
    return Array.isArray(json.callIns) ? json.callIns : [];
  } catch {
    return [];
  }
}

export async function respondToLiveCallIn(params: {
  callInId: string;
  roomName?: string;
  courseId?: string;
  eventId?: string;
  status: "accepted" | "declined" | "cancelled";
  isHost?: boolean;
  isModerator?: boolean;
  senderId?: string;
}): Promise<{ success: boolean; callIn?: LiveCallInRecord; callIns?: LiveCallInRecord[]; error?: string }> {
  try {
    const authHeaders = await getFirebaseAuthHeaders(false);
    const cleanRoom = params.roomName
      ? normalizeLiveRoomName(params.roomName, params.courseId || params.eventId)
      : undefined;
    const res = await fetch("/api/webrtc/call-in/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({
        callInId: params.callInId,
        room: cleanRoom,
        courseId: params.courseId,
        eventId: params.eventId,
        status: params.status,
        isHost: params.isHost,
        isModerator: params.isModerator,
        senderId: params.senderId,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      callIn?: LiveCallInRecord;
      callIns?: LiveCallInRecord[];
      error?: string;
    };
    if (res.ok && json.success && json.callIn) {
      void mirrorCallInToFirestore(json.callIn);
      return {
        success: true,
        callIn: json.callIn,
        callIns: Array.isArray(json.callIns) ? json.callIns : undefined,
      };
    }
    return {
      success: false,
      error: json.error || `Request failed (${res.status})`,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function verifyLiveCallInAdmission(params: {
  callInId: string;
  roomName: string;
  userId?: string;
  courseId?: string;
  eventId?: string;
}): Promise<boolean> {
  const cleanRoom = normalizeLiveRoomName(params.roomName, params.courseId || params.eventId);
  try {
    const qs = new URLSearchParams({
      callInId: params.callInId,
      room: cleanRoom,
    });
    if (params.userId) qs.set("userId", params.userId);
    if (params.courseId) qs.set("courseId", params.courseId);
    if (params.eventId) qs.set("eventId", params.eventId);
    const res = await fetch(`/api/webrtc/call-in/verify?${qs.toString()}`);
    if (res.ok) {
      const json = (await res.json()) as { admitted?: boolean };
      if (json.admitted) return true;
    }
  } catch {
    /* fall back to Firestore check */
  }

  if (isFirestoreQuotaCooldownActive()) return false;
  try {
    const snap = await getDoc(
      doc(db, "webrtc_rooms", getSafeRoomDocKey(cleanRoom), "call_ins", params.callInId),
    );
    if (!snap.exists()) return false;
    const data = snap.data() as Partial<LiveCallInRecord>;
    if (params.userId && data.targetUserId && data.targetUserId !== params.userId) {
      return false;
    }
    return data.status === "ringing" || data.status === "accepted";
  } catch {
    return false;
  }
}

export function subscribeIncomingCallIns(
  userId: string,
  userEmail: string | undefined,
  onChange: (activeCallIns: LiveCallInRecord[]) => void,
): () => void {
  if (typeof window === "undefined" || !userId) return () => {};

  const activeMap = new Map<string, LiveCallInRecord>();
  let closed = false;
  let eventSource: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let expiryTimer: number | null = null;

  const emitActive = () => {
    const now = Date.now();
    const list: LiveCallInRecord[] = [];
    for (const [id, item] of activeMap.entries()) {
      if (isCallInStillRinging(item, now)) {
        list.push(item);
      } else {
        activeMap.delete(id);
      }
    }
    list.sort((a, b) => b.createdAt - a.createdAt);
    onChange(list);
  };

  const applyRecord = (item: LiveCallInRecord | undefined | null) => {
    if (!item?.id) return;
    if (isCallInStillRinging(item)) {
      activeMap.set(item.id, item);
    } else {
      activeMap.delete(item.id);
    }
    emitActive();
  };

  const syncPendingFromApi = async () => {
    try {
      const authHeaders = await getFirebaseAuthHeaders(false);
      if (!authHeaders.Authorization) return;
      const res = await fetch("/api/webrtc/call-in/pending", {
        headers: { Accept: "application/json", ...authHeaders },
      });
      if (!res.ok || closed) return;
      const json = (await res.json()) as { callIns?: LiveCallInRecord[] };
      if (Array.isArray(json.callIns)) {
        activeMap.clear();
        for (const item of json.callIns) {
          if (isCallInStillRinging(item)) {
            activeMap.set(item.id, item);
          }
        }
        emitActive();
      }
    } catch {
      /* ignore transient errors */
    }
  };

  const connect = () => {
    if (closed) return;
    const qs = new URLSearchParams({ userId });
    if (userEmail) qs.set("email", userEmail);
    try {
      eventSource = new EventSource(`/api/webrtc/call-in/stream?${qs.toString()}`);
      eventSource.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as {
            type?: string;
            callIn?: LiveCallInRecord;
            callIns?: LiveCallInRecord[];
            room?: string;
            courseId?: string;
            eventId?: string;
            admittedAt?: number;
            endedAt?: number;
          };
          if (parsed.type === "call-in-init" && Array.isArray(parsed.callIns)) {
            activeMap.clear();
            for (const item of parsed.callIns) {
              if (isCallInStillRinging(item)) {
                activeMap.set(item.id, item);
              }
            }
            emitActive();
          } else if (parsed.type === "incoming-call-in" || parsed.type === "call-in-status") {
            applyRecord(parsed.callIn);
          } else if (parsed.type === "waiting-room-admitted" && parsed.room) {
            emitServerWaitingRoomAdmitted({
              room: parsed.room,
              courseId: parsed.courseId,
              eventId: parsed.eventId,
              admittedAt: parsed.admittedAt,
            });
          } else if (parsed.type === "waiting-room-ended" && parsed.room) {
            emitServerWaitingRoomEnded({
              room: parsed.room,
              courseId: parsed.courseId,
              eventId: parsed.eventId,
              endedAt: parsed.endedAt,
            });
          }
        } catch {
          /* ignore malformed SSE payload */
        }
      };
      eventSource.onerror = () => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        if (!closed) {
          reconnectTimer = window.setTimeout(() => {
            void syncPendingFromApi();
            connect();
          }, 4000);
        }
      };
    } catch {
      /* EventSource unavailable */
    }
  };

  void syncPendingFromApi();
  connect();

  // Prune expired rings every 2 seconds on the client so UI clears promptly at 0s
  expiryTimer = window.setInterval(() => {
    if (activeMap.size > 0) {
      emitActive();
    }
  }, 2000);

  return () => {
    closed = true;
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    if (expiryTimer !== null) {
      window.clearInterval(expiryTimer);
    }
  };
}
