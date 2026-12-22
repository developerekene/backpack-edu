import {
  collection,
  doc,
  getDocs,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "./firebase";
import { normalizeLiveRoomName } from "./liveClass";
import type {
  PersistedRoomChatMessage,
  PersistedRoomTranscriptEntry,
} from "./webrtcSignaling";

const MAX_CLOUD_CHAT_MESSAGES = 250;
const MAX_CLOUD_TRANSCRIPT_ENTRIES = 400;
const METADATA_TOUCH_THROTTLE_MS = 15_000;

const lastRoomMetadataTouchAt = new Map<string, number>();

function getSafeRoomDocKey(roomName: string): string {
  const normalized = normalizeLiveRoomName(roomName);
  return normalized.replace(/[/#?[\]*]+/g, "_").slice(0, 120) || "default_room";
}

function getSafeDocId(rawId: string | undefined, prefix: string): string {
  const cleaned = (rawId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 100);
  if (cleaned) return cleaned;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function handleCloudSyncError(err: unknown, context: string): void {
  if (isFirestoreQuotaError(err)) {
    triggerFirestoreQuotaCooldown();
    warnFirestoreQuotaOnce(context);
    return;
  }
  // Keep live calls resilient even on transient network drops
  console.warn(`[LiveSessionCloudSync] ${context} failed:`, err);
}

async function touchRoomMetadata(
  roomKey: string,
  roomName: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const now = Date.now();
  const prev = lastRoomMetadataTouchAt.get(roomKey) || 0;
  if (now - prev < METADATA_TOUCH_THROTTLE_MS) return;
  lastRoomMetadataTouchAt.set(roomKey, now);

  try {
    await setDoc(
      doc(db, "webrtc_rooms", roomKey),
      {
        roomName: normalizeLiveRoomName(roomName),
        courseId: scope?.courseId || null,
        eventId: scope?.eventId || null,
        lastActivityAt: now,
      },
      { merge: true }
    );
  } catch (err) {
    handleCloudSyncError(err, "room-metadata");
  }
}

export async function fetchCloudRoomChat(
  roomName: string
): Promise<PersistedRoomChatMessage[]> {
  if (isFirestoreQuotaCooldownActive()) return [];
  const roomKey = getSafeRoomDocKey(roomName);
  try {
    const q = query(
      collection(db, "webrtc_rooms", roomKey, "messages"),
      orderBy("createdAt", "asc"),
      limitToLast(MAX_CLOUD_CHAT_MESSAGES)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Partial<PersistedRoomChatMessage>;
        if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
        return {
          id: data.id || d.id,
          sender: String(data.sender || "Participant").slice(0, 120),
          senderId: data.senderId ? String(data.senderId).slice(0, 120) : undefined,
          role: data.role ? String(data.role).slice(0, 60) : undefined,
          text: data.text.slice(0, 2000),
          time: String(data.time || "").slice(0, 32),
          createdAt: Number(data.createdAt || 0),
          isSystem: Boolean(data.isSystem),
        } as PersistedRoomChatMessage;
      })
      .filter((m): m is PersistedRoomChatMessage => m !== null);
  } catch (err) {
    handleCloudSyncError(err, "fetch-chat");
    return [];
  }
}

export async function saveCloudRoomChatMessage(
  roomName: string,
  message: PersistedRoomChatMessage,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const text = (message.text || "").trim();
  if (!text) return;

  const roomKey = getSafeRoomDocKey(roomName);
  const docId = getSafeDocId(message.id, "msg");
  const createdAt = Number(message.createdAt || Date.now());

  try {
    await setDoc(
      doc(db, "webrtc_rooms", roomKey, "messages", docId),
      {
        id: docId,
        sender: String(message.sender || "Participant").slice(0, 120),
        senderId: message.senderId ? String(message.senderId).slice(0, 120) : null,
        role: message.role ? String(message.role).slice(0, 60) : null,
        text: text.slice(0, 2000),
        time: String(message.time || "").slice(0, 32),
        createdAt,
        isSystem: Boolean(message.isSystem),
        courseId: scope?.courseId || null,
        eventId: scope?.eventId || null,
      },
      { merge: true }
    );
    void touchRoomMetadata(roomKey, roomName, scope);
  } catch (err) {
    handleCloudSyncError(err, "save-chat");
  }
}

export function subscribeCloudRoomChat(
  roomName: string,
  onMessages: (messages: PersistedRoomChatMessage[]) => void
): () => void {
  if (isFirestoreQuotaCooldownActive()) return () => {};
  const roomKey = getSafeRoomDocKey(roomName);
  try {
    const q = query(
      collection(db, "webrtc_rooms", roomKey, "messages"),
      orderBy("createdAt", "asc"),
      limitToLast(MAX_CLOUD_CHAT_MESSAGES)
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: PersistedRoomChatMessage[] = snap.docs
          .map((d) => {
            const data = d.data() as Partial<PersistedRoomChatMessage>;
            if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
            return {
              id: data.id || d.id,
              sender: String(data.sender || "Participant").slice(0, 120),
              senderId: data.senderId ? String(data.senderId).slice(0, 120) : undefined,
              role: data.role ? String(data.role).slice(0, 60) : undefined,
              text: data.text.slice(0, 2000),
              time: String(data.time || "").slice(0, 32),
              createdAt: Number(data.createdAt || 0),
              isSystem: Boolean(data.isSystem),
            } as PersistedRoomChatMessage;
          })
          .filter((m): m is PersistedRoomChatMessage => m !== null);
        onMessages(items);
      },
      (err) => {
        handleCloudSyncError(err, "subscribe-chat");
      }
    );
  } catch (err) {
    handleCloudSyncError(err, "subscribe-chat-init");
    return () => {};
  }
}

export async function fetchCloudRoomTranscript(
  roomName: string
): Promise<PersistedRoomTranscriptEntry[]> {
  if (isFirestoreQuotaCooldownActive()) return [];
  const roomKey = getSafeRoomDocKey(roomName);
  try {
    const q = query(
      collection(db, "webrtc_rooms", roomKey, "transcripts"),
      orderBy("createdAt", "asc"),
      limitToLast(MAX_CLOUD_TRANSCRIPT_ENTRIES)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Partial<PersistedRoomTranscriptEntry>;
        if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
        return {
          id: data.id || d.id,
          speaker: String(data.speaker || "Participant").slice(0, 120),
          role: String(data.role || "Attendee").slice(0, 60),
          text: data.text.slice(0, 3000),
          timestamp: String(data.timestamp || "").slice(0, 32),
          createdAt: Number(data.createdAt || 0),
          isFinal: data.isFinal !== false,
        } as PersistedRoomTranscriptEntry;
      })
      .filter((e): e is PersistedRoomTranscriptEntry => e !== null);
  } catch (err) {
    handleCloudSyncError(err, "fetch-transcript");
    return [];
  }
}

export async function saveCloudRoomTranscriptEntry(
  roomName: string,
  entry: PersistedRoomTranscriptEntry,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const text = (entry.text || "").trim();
  if (!text || entry.isFinal === false) return;

  const roomKey = getSafeRoomDocKey(roomName);
  const docId = getSafeDocId(entry.id, "tr");
  const createdAt = Number(entry.createdAt || Date.now());

  try {
    await setDoc(
      doc(db, "webrtc_rooms", roomKey, "transcripts", docId),
      {
        id: docId,
        speaker: String(entry.speaker || "Participant").slice(0, 120),
        role: String(entry.role || "Attendee").slice(0, 60),
        text: text.slice(0, 3000),
        timestamp: String(entry.timestamp || "").slice(0, 32),
        createdAt,
        isFinal: true,
        courseId: scope?.courseId || null,
        eventId: scope?.eventId || null,
      },
      { merge: true }
    );
    void touchRoomMetadata(roomKey, roomName, scope);
  } catch (err) {
    handleCloudSyncError(err, "save-transcript");
  }
}

export function subscribeCloudRoomTranscript(
  roomName: string,
  onEntries: (entries: PersistedRoomTranscriptEntry[]) => void
): () => void {
  if (isFirestoreQuotaCooldownActive()) return () => {};
  const roomKey = getSafeRoomDocKey(roomName);
  try {
    const q = query(
      collection(db, "webrtc_rooms", roomKey, "transcripts"),
      orderBy("createdAt", "asc"),
      limitToLast(MAX_CLOUD_TRANSCRIPT_ENTRIES)
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: PersistedRoomTranscriptEntry[] = snap.docs
          .map((d) => {
            const data = d.data() as Partial<PersistedRoomTranscriptEntry>;
            if (!data || typeof data.text !== "string" || !data.text.trim()) return null;
            return {
              id: data.id || d.id,
              speaker: String(data.speaker || "Participant").slice(0, 120),
              role: String(data.role || "Attendee").slice(0, 60),
              text: data.text.slice(0, 3000),
              timestamp: String(data.timestamp || "").slice(0, 32),
              createdAt: Number(data.createdAt || 0),
              isFinal: data.isFinal !== false,
            } as PersistedRoomTranscriptEntry;
          })
          .filter((e): e is PersistedRoomTranscriptEntry => e !== null);
        onEntries(items);
      },
      (err) => {
        handleCloudSyncError(err, "subscribe-transcript");
      }
    );
  } catch (err) {
    handleCloudSyncError(err, "subscribe-transcript-init");
    return () => {};
  }
}

export async function clearCloudRoomTranscript(roomName: string): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const roomKey = getSafeRoomDocKey(roomName);
  try {
    const snap = await getDocs(collection(db, "webrtc_rooms", roomKey, "transcripts"));
    if (snap.empty) return;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 400)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (err) {
    handleCloudSyncError(err, "clear-transcript");
  }
}

export interface CloudLiveRoomState {
  status?: "active" | "ended";
  updatedAt?: number;
  startedAt?: number;
  endedAt?: number | null;
  hostIdentity?: string | null;
  moderators?: Array<{
    id: string;
    userId?: string;
    displayName: string;
    grantedAt: number;
    grantedBy?: string;
  }>;
  authorizedScreenSharers?: string[];
  recordingPermissionMode?: "none" | "moderators" | "all";
  breakoutState?: unknown;
  breakoutStateJson?: string | null;
  breakoutBroadcast?: unknown;
  breakoutBroadcastJson?: string | null;
  breakoutDeletedAt?: number;
}

export async function publishCloudRoomState(
  roomName: string,
  patch: CloudLiveRoomState,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  if (isFirestoreQuotaCooldownActive()) return;
  const roomKey = getSafeRoomDocKey(roomName);
  const now = Date.now();
  try {
    const payload: Record<string, unknown> = {
      roomName: normalizeLiveRoomName(roomName),
      courseId: scope?.courseId || null,
      eventId: scope?.eventId || null,
      lastActivityAt: now,
      ...patch,
      updatedAt: patch.updatedAt ?? now,
    };
    if (patch.breakoutState !== undefined) {
      delete payload.breakoutState;
      payload.breakoutStateJson =
        patch.breakoutState === null ? null : JSON.stringify(patch.breakoutState);
    }
    if (patch.breakoutBroadcast !== undefined) {
      delete payload.breakoutBroadcast;
      payload.breakoutBroadcastJson =
        patch.breakoutBroadcast === null ? null : JSON.stringify(patch.breakoutBroadcast);
    }
    await setDoc(doc(db, "webrtc_rooms", roomKey), payload, { merge: true });
  } catch (err) {
    handleCloudSyncError(err, "publish-room-state");
  }
}

export function subscribeCloudRoomStatus(
  roomName: string,
  onState: (state: CloudLiveRoomState) => void
): () => void {
  if (isFirestoreQuotaCooldownActive()) return () => {};
  const roomKey = getSafeRoomDocKey(roomName);
  try {
    return onSnapshot(
      doc(db, "webrtc_rooms", roomKey),
      (snap) => {
        if (!snap.exists()) return;
        const rawData = snap.data() as CloudLiveRoomState | undefined;
        if (!rawData) return;
        const normalized: CloudLiveRoomState = { ...rawData };
        if (typeof rawData.breakoutStateJson === "string" && rawData.breakoutStateJson.trim()) {
          try {
            normalized.breakoutState = JSON.parse(rawData.breakoutStateJson);
          } catch {
            /* ignore malformed breakoutStateJson */
          }
        }
        if (
          typeof rawData.breakoutBroadcastJson === "string" &&
          rawData.breakoutBroadcastJson.trim()
        ) {
          try {
            normalized.breakoutBroadcast = JSON.parse(rawData.breakoutBroadcastJson);
          } catch {
            /* ignore malformed breakoutBroadcastJson */
          }
        }
        onState(normalized);
      },
      (err) => {
        handleCloudSyncError(err, "subscribe-room-status");
      }
    );
  } catch (err) {
    handleCloudSyncError(err, "subscribe-room-status-init");
    return () => {};
  }
}


