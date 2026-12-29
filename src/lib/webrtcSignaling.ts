import { normalizeLiveRoomName } from './liveClass';
import { recordPendingWaitingRoom } from './waitingRoomWatcher';
import { getFirebaseAuthHeaders } from './authFetch';
import {
  clearCloudRoomTranscript,
  fetchCloudRoomChat,
  fetchCloudRoomTranscript,
  saveCloudRoomChatMessage,
  saveCloudRoomTranscriptEntry,
  subscribeCloudRoomChat,
  subscribeCloudRoomTranscript,
} from './liveSessionCloudSync';

export interface WebRtcParticipant {
  id: string;
  displayName: string;
  role: string;
  isMuted?: boolean;
  isVideoOff?: boolean;
  isScreenSharing?: boolean;
  handRaised?: boolean;
  cameraOrientation?: 'landscape' | 'portrait';
  isSpeaking?: boolean;
  joinedAt?: number;
  lastSeen?: number;
}

export interface WebRtcSignal {
  id?: string;
  senderId: string;
  senderName: string;
  senderRole?: string;
  targetId: string | null;
  type:
    | 'offer'
    | 'answer'
    | 'candidate'
    | 'candidates'
    | 'mute-state'
    | 'video-state'
    | 'screen-state'
    | 'speaking-state'
    | 'hand-state'
    | 'lower-hand'
    | 'reaction'
    | 'camera-orientation'
    | 'chat'
    | 'caption'
    | 'host-media-control'
    | 'screenshare-auth'
    | 'recording-auth'
    | 'recording-request'
    | 'room-ended';
  data?: unknown;
  createdAt: number;
}

export interface PersistedRoomChatMessage {
  id: string;
  sender: string;
  senderId?: string;
  role?: string;
  text: string;
  time: string;
  createdAt: number;
  isSystem?: boolean;
}

export interface PersistedRoomTranscriptEntry {
  id: string;
  speaker: string;
  role: string;
  text: string;
  timestamp: string;
  createdAt?: number;
  isFinal: boolean;
}

/**
 * Production-ready WebRTC ICE Servers.
 * Combines Google & Cloudflare global STUN with OpenRelay worldwide TURN relays (UDP & TCP port 443)
 * ensuring connections succeed across different networks, mobile carriers, NATs, and firewalls.
 */
export const WEBRTC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

const postJson = async (url: string, body: unknown): Promise<Response | null> => {
  try {
    const authHeaders = await getFirebaseAuthHeaders(false);
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
};

const openRoomBroadcastChannel = (cleanRoom: string): BroadcastChannel | null => {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  try {
    return new BroadcastChannel(`bp_room_${cleanRoom}`);
  } catch {
    return null;
  }
};

/**
 * Marks a live room active on the signaling server without touching Firestore.
 */
export async function markWebRtcRoomActive(
  roomName: string,
  options?: { courseId?: string; eventId?: string; isHost?: boolean; role?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/start-room', {
    room: cleanRoom,
    courseId: options?.courseId,
    eventId: options?.eventId,
    isHost: options?.isHost ?? false,
    role: options?.role || (options?.isHost ? 'host' : undefined),
  });
}

export async function fetchPersistentRoomChat(
  roomName: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<PersistedRoomChatMessage[]> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const fetchFromServer = async (): Promise<PersistedRoomChatMessage[]> => {
    try {
      const qs = new URLSearchParams({ room: cleanRoom });
      if (scope?.courseId) qs.set('courseId', scope.courseId);
      if (scope?.eventId) qs.set('eventId', scope.eventId);
      const res = await fetch(`/api/webrtc/chat?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.messages)) {
          return json.messages as PersistedRoomChatMessage[];
        }
      }
    } catch {
      /* ignore transient signaling fetch errors */
    }
    return [];
  };

  const [serverRes, cloudRes] = await Promise.allSettled([
    fetchFromServer(),
    fetchCloudRoomChat(cleanRoom),
  ]);

  const byId = new Map<string, PersistedRoomChatMessage>();
  const addItems = (items: PersistedRoomChatMessage[]) => {
    for (const m of items) {
      if (!m || !m.text) continue;
      const key = m.id || `${m.createdAt || 0}_${m.sender}_${m.text}`;
      if (!byId.has(key)) {
        byId.set(key, { ...m, id: key, createdAt: Number(m.createdAt || 0) });
      }
    }
  };
  if (cloudRes.status === 'fulfilled') addItems(cloudRes.value);
  if (serverRes.status === 'fulfilled') addItems(serverRes.value);

  return Array.from(byId.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function postPersistentRoomChat(
  roomName: string,
  message: PersistedRoomChatMessage,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await Promise.allSettled([
    postJson('/api/webrtc/chat', {
      room: cleanRoom,
      courseId: scope?.courseId,
      eventId: scope?.eventId,
      id: message.id,
      sender: message.sender,
      senderId: message.senderId,
      role: message.role,
      text: message.text,
      time: message.time,
      createdAt: message.createdAt,
    }),
    saveCloudRoomChatMessage(cleanRoom, message, scope),
  ]);
}

export function subscribePersistentRoomChat(
  roomName: string,
  onMessages: (messages: PersistedRoomChatMessage[]) => void
): () => void {
  const cleanRoom = normalizeLiveRoomName(roomName);
  return subscribeCloudRoomChat(cleanRoom, onMessages);
}

export async function fetchPersistentRoomTranscript(
  roomName: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<PersistedRoomTranscriptEntry[]> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const fetchFromServer = async (): Promise<PersistedRoomTranscriptEntry[]> => {
    try {
      const qs = new URLSearchParams({ room: cleanRoom });
      if (scope?.courseId) qs.set('courseId', scope.courseId);
      if (scope?.eventId) qs.set('eventId', scope.eventId);
      const res = await fetch(`/api/webrtc/transcript?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.entries)) {
          return json.entries as PersistedRoomTranscriptEntry[];
        }
      }
    } catch {
      /* ignore transient signaling fetch errors */
    }
    return [];
  };

  const [serverRes, cloudRes] = await Promise.allSettled([
    fetchFromServer(),
    fetchCloudRoomTranscript(cleanRoom),
  ]);

  const byId = new Map<string, PersistedRoomTranscriptEntry>();
  const addItems = (items: PersistedRoomTranscriptEntry[]) => {
    for (const entry of items) {
      if (!entry || !entry.text) continue;
      const key = entry.id || `${entry.createdAt || 0}_${entry.speaker}_${entry.text}`;
      if (!byId.has(key)) {
        byId.set(key, { ...entry, id: key, isFinal: entry.isFinal !== false });
      }
    }
  };
  if (cloudRes.status === 'fulfilled') addItems(cloudRes.value);
  if (serverRes.status === 'fulfilled') addItems(serverRes.value);

  return Array.from(byId.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

export async function postPersistentRoomTranscript(
  roomName: string,
  entry: PersistedRoomTranscriptEntry,
  senderId?: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const normalizedEntry: PersistedRoomTranscriptEntry = {
    ...entry,
    createdAt: entry.createdAt ?? Date.now(),
    isFinal: entry.isFinal !== false,
  };
  await Promise.allSettled([
    postJson('/api/webrtc/transcript', {
      room: cleanRoom,
      courseId: scope?.courseId,
      eventId: scope?.eventId,
      id: normalizedEntry.id,
      speaker: normalizedEntry.speaker,
      role: normalizedEntry.role,
      text: normalizedEntry.text,
      timestamp: normalizedEntry.timestamp,
      createdAt: normalizedEntry.createdAt,
      isFinal: normalizedEntry.isFinal,
      senderId,
    }),
    saveCloudRoomTranscriptEntry(cleanRoom, normalizedEntry, scope),
  ]);
}

export function subscribePersistentRoomTranscript(
  roomName: string,
  onEntries: (entries: PersistedRoomTranscriptEntry[]) => void
): () => void {
  const cleanRoom = normalizeLiveRoomName(roomName);
  return subscribeCloudRoomTranscript(cleanRoom, onEntries);
}

export async function clearPersistentRoomTranscript(roomName: string): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await clearCloudRoomTranscript(cleanRoom);
}

export async function postLiveRoomCaption(
  roomName: string,
  payload: {
    id?: string;
    senderId: string;
    senderName: string;
    role: string;
    text: string;
    isFinal: boolean;
    timestamp: string;
  },
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/caption', {
    room: cleanRoom,
    courseId: scope?.courseId,
    eventId: scope?.eventId,
    id: payload.id,
    senderId: payload.senderId,
    senderName: payload.senderName,
    role: payload.role,
    text: payload.text,
    isFinal: payload.isFinal,
    timestamp: payload.timestamp,
    createdAt: Date.now(),
  });
}

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read audio blob'));
    reader.readAsDataURL(blob);
  });

export async function transcribeLiveRoomAudio(
  roomName: string,
  payload: {
    blob: Blob;
    senderId: string;
    speaker: string;
    role: string;
    language: string;
    persist?: boolean;
    broadcast?: boolean;
  },
  scope?: { courseId?: string; eventId?: string }
): Promise<{ text: string; entry?: PersistedRoomTranscriptEntry } | null> {
  if (!payload.blob || payload.blob.size < 400) return null;
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const audioBase64 = await blobToBase64(payload.blob);
    if (!audioBase64) return null;
    const res = await postJson('/api/webrtc/transcribe', {
      room: cleanRoom,
      courseId: scope?.courseId,
      eventId: scope?.eventId,
      senderId: payload.senderId,
      speaker: payload.speaker,
      role: payload.role,
      language: payload.language,
      mimeType: payload.blob.type || 'audio/webm',
      audioBase64,
      persist: payload.persist !== false,
      broadcast: payload.broadcast !== false,
      createdAt: Date.now(),
    });
    if (!res || !res.ok) return null;
    const json = (await res.json()) as {
      success?: boolean;
      text?: string;
      entry?: PersistedRoomTranscriptEntry;
    };
    const text = typeof json?.text === 'string' ? json.text.trim() : '';
    if (!text) return null;
    if (payload.persist !== false && json.entry) {
      void saveCloudRoomTranscriptEntry(cleanRoom, json.entry, scope);
    }
    return { text, entry: json.entry };
  } catch {
    return null;
  }
}

/**
 * Zero-Firebase room-closure watcher used by LiveKit Cloud rooms and CourseDetails.
 * Connects over direct Server-Sent Events (/api/webrtc/events) + BroadcastChannel
 * so every participant disconnects immediately when the host ends the call for everyone.
 */
export function watchWebRtcRoomEnd(
  roomName: string,
  onRoomEnded: () => void,
  options?: {
    isHost?: boolean;
    notifyOnEmpty?: boolean;
    watcherId?: string;
    email?: string;
    sessionId?: string;
    inLiveCall?: boolean;
    courseId?: string;
    eventId?: string;
    onTranscriptEntry?: (entry: PersistedRoomTranscriptEntry, senderId?: string) => void;
    onCaption?: (caption: {
      id?: string;
      senderId?: string;
      senderName: string;
      role: string;
      text: string;
      isFinal: boolean;
      timestamp: string;
    }) => void;
    onScreenShareAuth?: (payload: {
      authorizedIds?: string[];
      targetIdentity?: string | null;
      allowed?: boolean;
    }) => void;
    onModeratorsUpdated?: (moderators: RoomModeratorEntry[]) => void;
    onBreakoutState?: (state: unknown) => void;
    onBreakoutBroadcast?: (broadcast: unknown) => void;
    onBreakoutClosing?: (payload: {
      closingStartedAt: number;
      closingEndsAt: number;
      countdownSeconds: number;
    }) => void;
    onHostPresenceChange?: (hostPresent: boolean) => void;
    onBreakoutRoomsDeleted?: (payload: {
      roundNumber: number;
      deletedRoomNames: string[];
    }) => void;
  }
): () => void {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const watcherId = options?.watcherId || `watcher_${Math.random().toString(36).slice(2, 10)}`;
  const isHost = Boolean(options?.isHost);
  const inLiveCall = Boolean(options?.inLiveCall);
  const normalizedEmail = options?.email ? options.email.trim().toLowerCase() : undefined;
  const sessionId = options?.sessionId ? options.sessionId.trim() : undefined;
  const onTranscriptEntry = options?.onTranscriptEntry;
  const onCaption = options?.onCaption;
  const onScreenShareAuth = options?.onScreenShareAuth;
  const onModeratorsUpdated = options?.onModeratorsUpdated;
  const onBreakoutState = options?.onBreakoutState;
  const onBreakoutBroadcast = options?.onBreakoutBroadcast;
  const onBreakoutClosing = options?.onBreakoutClosing;
  const onBreakoutRoomsDeleted = options?.onBreakoutRoomsDeleted;
  const onHostPresenceChange = options?.onHostPresenceChange;
  const sessionStartTime = Date.now();
  let isDisposed = false;
  let notified = false;
  let hasObservedActive = isHost;

  const notifyOnce = () => {
    if (isDisposed || notified) return;
    notified = true;
    onRoomEnded();
  };

  if (isHost) {
    postJson('/api/webrtc/start-room', {
      room: cleanRoom,
      courseId: options?.courseId,
      eventId: options?.eventId,
      isHost: true,
      role: 'host',
    }).catch(() => {});
  }

  const bc = openRoomBroadcastChannel(cleanRoom);
  if (bc) {
    bc.onmessage = (ev) => {
      if (isDisposed) return;
      if (ev.data?.type === 'room-ended') {
        notifyOnce();
      }
    };
  }

  let eventSource: EventSource | null = null;
  if (typeof window !== 'undefined' && typeof EventSource !== 'undefined') {
    const qs = new URLSearchParams({
      room: cleanRoom,
      userId: watcherId,
      watcherOnly: '1',
      isHost: isHost ? '1' : '0',
    });
    if (inLiveCall) qs.set('inLiveCall', '1');
    if (normalizedEmail) qs.set('email', normalizedEmail);
    if (sessionId) qs.set('sessionId', sessionId);
    if (options?.courseId) qs.set('courseId', options.courseId);
    if (options?.eventId) qs.set('eventId', options.eventId);
    eventSource = new EventSource(`/api/webrtc/events?${qs.toString()}`);
    eventSource.onmessage = (event) => {
      if (isDisposed) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'init') {
          if (Array.isArray(msg.moderators)) {
            onModeratorsUpdated?.(msg.moderators as RoomModeratorEntry[]);
          }
          if (msg.breakout) {
            onBreakoutState?.(msg.breakout);
          }
          if (msg.roomStatus === 'active') {
            hasObservedActive = true;
            if (typeof msg.hostPresent === 'boolean') {
              onHostPresenceChange?.(msg.hostPresent);
            }
          } else if (
            !isHost &&
            msg.roomStatus === 'ended' &&
            msg.endedAt &&
            Number(msg.endedAt) > Date.now() - 10 * 60 * 1000 &&
            (!msg.startedAt || Number(msg.endedAt) >= Number(msg.startedAt))
          ) {
            notifyOnce();
          }
        } else if (msg.type === 'room-ended') {
          if (!msg.createdAt || Number(msg.createdAt) >= sessionStartTime - 5000) {
            notifyOnce();
          }
        } else if (msg.type === 'room-status') {
          if (msg.status === 'active') {
            hasObservedActive = true;
            if (typeof msg.hostPresent === 'boolean') {
              onHostPresenceChange?.(msg.hostPresent);
            }
          } else if (msg.status === 'ended' && (hasObservedActive || Number(msg.endedAt || 0) >= sessionStartTime - 5000)) {
            notifyOnce();
          }
        } else if (msg.type === 'transcript-entry' && msg.entry && msg.senderId !== watcherId) {
          onTranscriptEntry?.(msg.entry as PersistedRoomTranscriptEntry, msg.senderId || undefined);
        } else if (msg.type === 'caption' && (msg.text || msg.data?.text) && msg.senderId !== watcherId) {
          const capText = String(msg.text || msg.data?.text || '');
          onCaption?.({
            id: msg.id || msg.data?.id,
            senderId: msg.senderId,
            senderName: msg.senderName || 'Participant',
            role: msg.role || msg.senderRole || msg.data?.role || 'Participant',
            text: capText,
            isFinal: Boolean(msg.isFinal ?? msg.data?.isFinal),
            timestamp:
              msg.timestamp ||
              msg.data?.timestamp ||
              msg.data?.time ||
              new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          });
        } else if (msg.type === 'screenshare-auth' && msg.data && msg.senderId !== watcherId) {
          onScreenShareAuth?.(msg.data as {
            authorizedIds?: string[];
            targetIdentity?: string | null;
            allowed?: boolean;
          });
        } else if (msg.type === 'moderators-updated' && Array.isArray(msg.moderators)) {
          onModeratorsUpdated?.(msg.moderators as RoomModeratorEntry[]);
        } else if (msg.type === 'breakout-state' && msg.breakout) {
          onBreakoutState?.(msg.breakout);
        } else if (msg.type === 'breakout-started' && msg.breakout) {
          onBreakoutState?.(msg.breakout);
        } else if (msg.type === 'breakout-broadcast') {
          if (msg.breakout) onBreakoutState?.(msg.breakout);
          if (msg.broadcast) onBreakoutBroadcast?.(msg.broadcast);
        } else if (msg.type === 'breakout-closing') {
          if (msg.breakout) onBreakoutState?.(msg.breakout);
          onBreakoutClosing?.({
            closingStartedAt: Number(msg.closingStartedAt || Date.now()),
            closingEndsAt: Number(msg.closingEndsAt || Date.now() + 60_000),
            countdownSeconds: Number(msg.countdownSeconds || 60),
          });
        } else if (msg.type === 'breakout-rooms-deleted') {
          if (msg.breakout) onBreakoutState?.(msg.breakout);
          onBreakoutRoomsDeleted?.({
            roundNumber: Number(msg.roundNumber || 0),
            deletedRoomNames: Array.isArray(msg.deletedRoomNames)
              ? msg.deletedRoomNames.map((n: unknown) => String(n))
              : [],
          });
        }
      } catch {
        /* ignore malformed SSE payload */
      }
    };
  }

  // Never send /api/webrtc/leave on pagehide, beforeunload, tab switch, or background PiP —
  // participants stay connected in the call until they explicitly click Leave or End Call.
  return () => {
    isDisposed = true;
    eventSource?.close();
    bc?.close();
  };
}

/**
 * Connects participant directly to the server's zero-Firebase real-time SSE signaling engine.
 */
export function joinWebRtcRoom(
  roomName: string,
  participant: WebRtcParticipant,
  onPeersUpdate: (peers: WebRtcParticipant[], totalPeerCount?: number) => void,
  onSignal: (signal: WebRtcSignal) => void,
  onRoomEnded?: () => void,
  options?: {
    isHost?: boolean;
    notifyOnEmpty?: boolean;
    email?: string;
    sessionId?: string;
    courseId?: string;
    eventId?: string;
    onHostPresenceChange?: (hostPresent: boolean) => void;
    onTranscriptEntry?: (entry: PersistedRoomTranscriptEntry, senderId?: string) => void;
  }
): () => void {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const isHost = Boolean(options?.isHost);
  const normalizedEmail = options?.email ? options.email.trim().toLowerCase() : undefined;
  const sessionId = options?.sessionId ? options.sessionId.trim() : undefined;
  const sessionStartTime = Date.now();
  let isLocallyDisposed = false;
  let roomEndedNotified = false;
  let hasObservedActive = isHost;

  const notifyRoomEndedOnce = () => {
    if (isLocallyDisposed || roomEndedNotified) return;
    roomEndedNotified = true;
    onRoomEnded?.();
  };

  const bc = openRoomBroadcastChannel(cleanRoom);
  if (bc) {
    bc.onmessage = (ev) => {
      if (isLocallyDisposed) return;
      if (ev.data?.type === 'room-ended') {
        notifyRoomEndedOnce();
      }
    };
  }

  let eventSource: EventSource | null = null;
  if (typeof window !== 'undefined' && typeof EventSource !== 'undefined') {
    const qs = new URLSearchParams({
      room: cleanRoom,
      userId: participant.id,
      userName: participant.displayName || 'Participant',
      role: participant.role || 'student',
      isHost: isHost ? '1' : '0',
      isMuted: participant.isMuted ? '1' : '0',
      isVideoOff: participant.isVideoOff ? '1' : '0',
      isScreenSharing: participant.isScreenSharing ? '1' : '0',
      handRaised: participant.handRaised ? '1' : '0',
    });
    if (normalizedEmail) qs.set('email', normalizedEmail);
    if (sessionId) qs.set('sessionId', sessionId);
    if (participant.cameraOrientation) qs.set('cameraOrientation', participant.cameraOrientation);
    if (options?.courseId) qs.set('courseId', options.courseId);
    if (options?.eventId) qs.set('eventId', options.eventId);

    eventSource = new EventSource(`/api/webrtc/events?${qs.toString()}`);
    eventSource.onmessage = (event) => {
      if (isLocallyDisposed) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'init') {
          if (typeof msg.hostPresent === 'boolean') {
            options?.onHostPresenceChange?.(msg.hostPresent);
          }
          if (msg.roomStatus === 'active') {
            hasObservedActive = true;
          } else if (
            !isHost &&
            msg.roomStatus === 'ended' &&
            msg.endedAt &&
            Number(msg.endedAt) > Date.now() - 10 * 60 * 1000 &&
            (!msg.startedAt || Number(msg.endedAt) >= Number(msg.startedAt))
          ) {
            notifyRoomEndedOnce();
            return;
          }
          if (Array.isArray(msg.peers)) {
            const others = (msg.peers as WebRtcParticipant[]).filter((p) => p.id !== participant.id);
            const remoteTotal =
              typeof msg.totalPeerCount === 'number'
                ? Math.max(others.length, msg.totalPeerCount - 1)
                : others.length;
            onPeersUpdate(others, remoteTotal);
          }
        } else if (msg.type === 'peers' && Array.isArray(msg.peers)) {
          const others = (msg.peers as WebRtcParticipant[]).filter((p) => p.id !== participant.id);
          const remoteTotal =
            typeof msg.totalPeerCount === 'number'
              ? Math.max(others.length, msg.totalPeerCount - 1)
              : others.length;
          onPeersUpdate(others, remoteTotal);
        } else if (msg.type === 'room-status') {
          if (typeof msg.hostPresent === 'boolean') {
            options?.onHostPresenceChange?.(msg.hostPresent);
          }
          if (msg.status === 'active') {
            hasObservedActive = true;
          } else if (msg.status === 'ended' && (hasObservedActive || Number(msg.endedAt || 0) >= sessionStartTime - 5000)) {
            notifyRoomEndedOnce();
          }
        } else if (msg.type === 'room-ended') {
          notifyRoomEndedOnce();
          onSignal({
            senderId: msg.senderId || 'host',
            senderName: msg.senderName || 'Host',
            targetId: null,
            type: 'room-ended',
            createdAt: Number(msg.createdAt || Date.now()),
          });
        } else if (msg.type === 'transcript-entry' && msg.entry && msg.senderId !== participant.id) {
          options?.onTranscriptEntry?.(msg.entry as PersistedRoomTranscriptEntry, msg.senderId || undefined);
        } else if (msg.type && msg.senderId && msg.senderId !== participant.id) {
          const normalizedData =
            msg.data !== undefined && msg.data !== null
              ? msg.data
              : msg.type === 'caption'
              ? {
                  id: msg.id,
                  text: msg.text,
                  isFinal: Boolean(msg.isFinal),
                  time: msg.timestamp,
                  timestamp: msg.timestamp,
                  role: msg.role || msg.senderRole,
                }
              : undefined;
          onSignal({
            senderId: msg.senderId,
            senderName: msg.senderName || 'Participant',
            senderRole: msg.senderRole || msg.role || 'Learner',
            targetId: msg.targetId ?? null,
            type: msg.type,
            data: normalizedData,
            createdAt: Number(msg.createdAt || Date.now()),
          });
        }
      } catch {
        /* ignore parse notice */
      }
    };
  }

  // Never auto-leave on pagehide / beforeunload / backgrounding so users stay connected in PiP or when sharing another screen.
  return () => {
    isLocallyDisposed = true;
    eventSource?.close();
    bc?.close();
  };
}

/**
 * Removes a leaving participant via direct server call and checks whether any active participants remain.
 */
export async function leaveWebRtcRoomAndCheckEmpty(
  roomName: string,
  userId: string,
  options?: { isHost?: boolean; courseId?: string; eventId?: string; email?: string; sessionId?: string }
): Promise<{ isRoomNowEmpty: boolean; remainingCount: number }> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const res = await postJson('/api/webrtc/leave', {
      room: cleanRoom,
      courseId: options?.courseId,
      eventId: options?.eventId,
      userId,
      email: options?.email ? options.email.trim().toLowerCase() : undefined,
      sessionId: options?.sessionId,
      isHost: Boolean(options?.isHost),
    });
    if (res && res.ok) {
      const data = await res.json();
      return {
        isRoomNowEmpty: Boolean(data?.isRoomNowEmpty),
        remainingCount: Number(data?.remainingCount || 0),
      };
    }
  } catch {
    /* ignore */
  }
  return { isRoomNowEmpty: false, remainingCount: 0 };
}

/**
 * Sends a WebRTC signal directly through the Express SSE relay (zero Firestore).
 */
export async function sendWebRtcSignal(
  roomName: string,
  signal: Omit<WebRtcSignal, 'createdAt'>,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/signal', {
    room: cleanRoom,
    courseId: scope?.courseId,
    eventId: scope?.eventId,
    senderId: signal.senderId,
    senderName: signal.senderName || 'Participant',
    senderRole: signal.senderRole || 'student',
    targetId: signal.targetId ?? null,
    type: signal.type,
    data: signal.data ?? null,
  });
}

/**
 * Updates participant media/profile state directly in the server room registry.
 */
export async function updateParticipantMediaState(
  roomName: string,
  userId: string,
  state: {
    displayName?: string;
    role?: string;
    isMuted?: boolean;
    isVideoOff?: boolean;
    isScreenSharing?: boolean;
    handRaised?: boolean;
    cameraOrientation?: 'landscape' | 'portrait';
  },
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/state', {
    room: cleanRoom,
    courseId: scope?.courseId,
    eventId: scope?.eventId,
    userId,
    ...state,
  });
}

/**
 * Ends a live room globally across all participants (direct SSE + BroadcastChannel, zero Firestore).
 */
export async function endWebRtcClassroom(
  roomName: string,
  senderId: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const bc = openRoomBroadcastChannel(cleanRoom);
  if (bc) {
    try {
      bc.postMessage({ type: 'room-ended', senderId, createdAt: Date.now() });
    } catch {
      /* ignore */
    } finally {
      bc.close();
    }
  }
  await postJson('/api/webrtc/end-room', {
    room: cleanRoom,
    roomName: cleanRoom,
    courseId: scope?.courseId,
    eventId: scope?.eventId,
    senderId,
  });
}

export interface ServerWaitingRoomEntry {
  userId: string;
  name: string;
  email?: string;
  role: string;
  isGuestSpeaker?: boolean;
  requestedAt: number;
  status: 'waiting' | 'admitted' | 'rejected';
  admittedAt?: number;
}

export async function fetchServerWaitingRoom(
  roomName: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<{
  waiting: ServerWaitingRoomEntry[];
  all: ServerWaitingRoomEntry[];
  roomStatus?: "active" | "ended" | "waiting";
  callInSession: boolean;
}> {
  try {
    const cleanRoom = normalizeLiveRoomName(roomName);
    const qs = new URLSearchParams({ room: cleanRoom });
    if (scope?.courseId) qs.set('courseId', scope.courseId);
    if (scope?.eventId) qs.set('eventId', scope.eventId);
    const res = await fetch(`/api/webrtc/waiting-room?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      const rawStatus = data?.roomStatus;
      const roomStatus: "active" | "ended" | "waiting" | undefined =
        rawStatus === "active" || rawStatus === "ended" || rawStatus === "waiting"
          ? rawStatus
          : undefined;
      return {
        waiting: Array.isArray(data?.waiting) ? data.waiting : [],
        all: Array.isArray(data?.all) ? data.all : [],
        roomStatus,
        callInSession: Boolean(data?.callInSession ?? roomStatus === "active"),
      };
    }
  } catch {
    /* ignore */
  }
  return { waiting: [], all: [], callInSession: false };
}

export async function requestServerWaitingRoom(
  roomName: string,
  participant: {
    userId: string;
    name: string;
    email?: string;
    role?: string;
    isGuestSpeaker?: boolean;
    forceRequest?: boolean;
    sessionId?: string;
  },
  scope?: { courseId?: string; eventId?: string }
): Promise<{ status?: string; error?: string; waiting?: ServerWaitingRoomEntry[] } | null> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const res = await fetch('/api/webrtc/waiting-room/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room: cleanRoom,
        courseId: scope?.courseId,
        eventId: scope?.eventId,
        userId: participant.userId,
        name: participant.name,
        email: participant.email,
        role: participant.role,
        isGuestSpeaker: participant.isGuestSpeaker,
        forceRequest: participant.forceRequest,
        sessionId: participant.sessionId,
      }),
    });
    if (res.ok || res.status === 409) {
      const json = (await res.json()) as {
        status?: string;
        error?: string;
        waiting?: ServerWaitingRoomEntry[];
      };
      if (json.status === 'waiting') {
        recordPendingWaitingRoom({
          roomName: cleanRoom,
          courseId: scope?.courseId,
          eventId: scope?.eventId,
        });
      }
      return json;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function admitServerWaitingRoom(
  roomName: string,
  userId?: string,
  admitAll = false,
  scope?: { courseId?: string; eventId?: string }
): Promise<{ admittedUserIds?: string[]; waiting?: ServerWaitingRoomEntry[] } | null> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const authHeaders = await getFirebaseAuthHeaders(false);
    const res = await fetch('/api/webrtc/waiting-room/admit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        room: cleanRoom,
        courseId: scope?.courseId,
        eventId: scope?.eventId,
        userId: userId || undefined,
        all: admitAll,
      }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function rejectServerWaitingRoom(
  roomName: string,
  userId: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<{ waiting?: ServerWaitingRoomEntry[] } | null> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const authHeaders = await getFirebaseAuthHeaders(false);
    const res = await fetch('/api/webrtc/waiting-room/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        room: cleanRoom,
        courseId: scope?.courseId,
        eventId: scope?.eventId,
        userId,
      }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    /* ignore */
  }
  return null;
}

export const MAX_LIVE_MODERATORS = 5;

export interface RoomModeratorEntry {
  id: string;
  userId?: string;
  displayName: string;
  grantedAt: number;
  grantedBy?: string;
}

export async function fetchRoomModerators(
  roomName: string,
  scope?: { courseId?: string; eventId?: string }
): Promise<RoomModeratorEntry[]> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const qs = new URLSearchParams({ room: cleanRoom });
    if (scope?.courseId) qs.set('courseId', scope.courseId);
    if (scope?.eventId) qs.set('eventId', scope.eventId);
    const res = await fetch(`/api/livekit/moderators?${qs.toString()}`);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.moderators)) {
        return json.moderators as RoomModeratorEntry[];
      }
    }
  } catch {
    /* ignore */
  }
  return [];
}

export async function updateRoomModerator(
  roomName: string,
  params: {
    targetId: string;
    targetUserId?: string;
    displayName?: string;
    action: 'grant' | 'revoke';
    role: string;
    isHost: boolean;
    senderId?: string;
    senderUserId?: string;
    senderIdentity?: string;
  },
  scope?: { courseId?: string; eventId?: string }
): Promise<{ success: boolean; moderators?: RoomModeratorEntry[]; error?: string }> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const authHeaders = await getFirebaseAuthHeaders(false);
    const res = await fetch('/api/livekit/moderators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        roomName: cleanRoom,
        room: cleanRoom,
        courseId: scope?.courseId,
        eventId: scope?.eventId,
        targetId: params.targetId,
        targetUserId: params.targetUserId,
        displayName: params.displayName || 'Participant',
        action: params.action,
        role: params.role,
        isHost: params.isHost,
        senderId: params.senderId,
        senderUserId: params.senderUserId,
        senderIdentity: params.senderIdentity,
      }),
    });
    const json = await res.json().catch(() => ({}));
    return {
      success: Boolean(res.ok && json?.success),
      moderators: Array.isArray(json?.moderators) ? (json.moderators as RoomModeratorEntry[]) : undefined,
      error: json?.error,
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function sendHostHeartbeat(
  roomName: string,
  scope?: {
    courseId?: string;
    eventId?: string;
    isHost?: boolean;
    actingHost?: boolean;
    senderId?: string;
    identity?: string;
    role?: string;
  }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/heartbeat', {
    room: cleanRoom,
    courseId: scope?.courseId,
    eventId: scope?.eventId,
    isHost: scope?.isHost ?? true,
    actingHost: scope?.actingHost ?? false,
    senderId: scope?.senderId,
    identity: scope?.identity,
    role: scope?.role || 'host',
  }).catch(() => {});
}

export type BrowserPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

export type MediaAccessErrorKind =
  | 'denied'
  | 'not_found'
  | 'in_use'
  | 'unsupported'
  | 'iframe_blocked'
  | 'error';

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function queryBrowserPermission(
  name: 'microphone' | 'camera'
): Promise<BrowserPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: name as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
  } catch {
    // Safari / Firefox throw TypeError for camera/microphone in permissions.query
  }
  return 'unknown';
}

export function classifyMediaAccessError(err: unknown): {
  kind: MediaAccessErrorKind;
  message: string;
} {
  const domName =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const rawMsg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';
  const lowerMsg = rawMsg.toLowerCase();

  if (
    lowerMsg.includes('permissions policy') ||
    lowerMsg.includes('disallowed') ||
    (isEmbeddedIframe() && (domName === 'NotAllowedError' || domName === 'SecurityError') && lowerMsg.includes('display'))
  ) {
    return {
      kind: 'iframe_blocked',
      message: 'Browser frame policy blocked capture. Open in a standalone tab to grant permission.',
    };
  }

  if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError' || domName === 'SecurityError' || lowerMsg.includes('permission') || lowerMsg.includes('denied')) {
    return {
      kind: 'denied',
      message: 'Permission was dismissed or blocked. Allow access in your browser site settings and tap Retry.',
    };
  }

  if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError' || lowerMsg.includes('not found') || lowerMsg.includes('requested device not found')) {
    return {
      kind: 'not_found',
      message: 'No working hardware device was detected.',
    };
  }

  if (domName === 'NotReadableError' || domName === 'TrackStartError' || domName === 'AbortError' || lowerMsg.includes('could not start')) {
    return {
      kind: 'in_use',
      message: 'Device is currently busy in another app or tab.',
    };
  }

  return {
    kind: 'error',
    message: rawMsg || 'Could not access device hardware.',
  };
}

/**
 * Triggers a native OS/browser permission dialog inside a user gesture by calling
 * navigator.mediaDevices.getUserMedia with safe fallback constraints for mobile & desktop.
 */
export async function requestUserMediaPermission(
  constraints: MediaStreamConstraints
): Promise<
  | { ok: true; stream: MediaStream }
  | { ok: false; kind: MediaAccessErrorKind; message: string }
> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      ok: false,
      kind: 'unsupported',
      message: 'Media capture requires a modern HTTPS browser.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    return { ok: true, stream };
  } catch (err) {
    const classified = classifyMediaAccessError(err);
    if (classified.kind === 'in_use') {
      await new Promise((resolve) => setTimeout(resolve, 220));
      try {
        const retryStream = await navigator.mediaDevices.getUserMedia(constraints);
        return { ok: true, stream: retryStream };
      } catch (retryErr) {
        return { ok: false, ...classifyMediaAccessError(retryErr) };
      }
    }
    return { ok: false, ...classified };
  }
}

