import { normalizeLiveRoomName } from './liveClass';

export interface WebRtcParticipant {
  id: string;
  displayName: string;
  role: string;
  isMuted?: boolean;
  isVideoOff?: boolean;
  handRaised?: boolean;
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
    | 'hand-state'
    | 'chat'
    | 'room-ended';
  data?: unknown;
  createdAt: number;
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
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
export async function markWebRtcRoomActive(roomName: string): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/start-room', { room: cleanRoom });
}

/**
 * Zero-Firebase room-closure watcher used by LiveKit Cloud rooms and CourseDetails.
 * Connects over direct Server-Sent Events (/api/webrtc/events) + BroadcastChannel
 * so every participant disconnects immediately when the host ends the call for everyone.
 */
export function watchWebRtcRoomEnd(
  roomName: string,
  onRoomEnded: () => void,
  options?: { isHost?: boolean; notifyOnEmpty?: boolean }
): () => void {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const watcherId = `watcher_${Math.random().toString(36).slice(2, 10)}`;
  const isHost = Boolean(options?.isHost);
  const notifyOnEmpty = Boolean(options?.notifyOnEmpty);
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
    postJson('/api/webrtc/start-room', { room: cleanRoom }).catch(() => {});
  }

  const bc = openRoomBroadcastChannel(cleanRoom);
  if (bc) {
    bc.onmessage = (ev) => {
      if (isDisposed) return;
      if (ev.data?.type === 'room-ended') {
        notifyOnce();
      } else if (ev.data?.type === 'room-status' && ev.data?.status === 'empty' && notifyOnEmpty && hasObservedActive) {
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
    eventSource = new EventSource(`/api/webrtc/events?${qs.toString()}`);
    eventSource.onmessage = (event) => {
      if (isDisposed) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'init') {
          if (msg.roomStatus === 'active') {
            hasObservedActive = true;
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
          } else if (msg.status === 'ended' && (hasObservedActive || Number(msg.endedAt || 0) >= sessionStartTime - 5000)) {
            notifyOnce();
          } else if (msg.status === 'empty' && notifyOnEmpty && hasObservedActive) {
            notifyOnce();
          }
        }
      } catch {
        /* ignore malformed SSE payload */
      }
    };
  }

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
  onPeersUpdate: (peers: WebRtcParticipant[]) => void,
  onSignal: (signal: WebRtcSignal) => void,
  onRoomEnded?: () => void,
  options?: { isHost?: boolean }
): () => void {
  const cleanRoom = normalizeLiveRoomName(roomName);
  const isHost = Boolean(options?.isHost);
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
      handRaised: participant.handRaised ? '1' : '0',
    });

    eventSource = new EventSource(`/api/webrtc/events?${qs.toString()}`);
    eventSource.onmessage = (event) => {
      if (isLocallyDisposed) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'init') {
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
            onPeersUpdate(msg.peers);
          }
        } else if (msg.type === 'peers' && Array.isArray(msg.peers)) {
          onPeersUpdate(msg.peers);
        } else if (msg.type === 'room-status') {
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
        } else if (msg.type && msg.senderId && msg.senderId !== participant.id) {
          onSignal({
            senderId: msg.senderId,
            senderName: msg.senderName || 'Participant',
            senderRole: msg.senderRole || 'Learner',
            targetId: msg.targetId ?? null,
            type: msg.type,
            data: msg.data,
            createdAt: Number(msg.createdAt || Date.now()),
          });
        }
      } catch {
        /* ignore parse notice */
      }
    };
  }

  const handleBeforeUnload = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try {
        const blob = new Blob(
          [JSON.stringify({ room: cleanRoom, userId: participant.id })],
          { type: 'application/json' }
        );
        navigator.sendBeacon('/api/webrtc/leave', blob);
      } catch {
        /* ignore */
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
  }

  return () => {
    isLocallyDisposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    }
    eventSource?.close();
    bc?.close();
    postJson('/api/webrtc/leave', { room: cleanRoom, userId: participant.id }).catch(() => {});
  };
}

/**
 * Removes a leaving participant via direct server call and checks whether any active participants remain.
 */
export async function leaveWebRtcRoomAndCheckEmpty(
  roomName: string,
  userId: string
): Promise<{ isRoomNowEmpty: boolean; remainingCount: number }> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  try {
    const res = await postJson('/api/webrtc/leave', { room: cleanRoom, userId });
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
  signal: Omit<WebRtcSignal, 'createdAt'>
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/signal', {
    room: cleanRoom,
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
    handRaised?: boolean;
  }
): Promise<void> {
  const cleanRoom = normalizeLiveRoomName(roomName);
  await postJson('/api/webrtc/state', {
    room: cleanRoom,
    userId,
    ...state,
  });
}

/**
 * Ends a live room globally across all participants (direct SSE + BroadcastChannel, zero Firestore).
 */
export async function endWebRtcClassroom(
  roomName: string,
  senderId: string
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
    senderId,
  });
}
