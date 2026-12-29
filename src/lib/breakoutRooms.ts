import { normalizeLiveRoomName } from './liveClass';
import { getFirebaseAuthHeaders } from './authFetch';

export const MAX_BREAKOUT_ROOMS = 20;

export type BreakoutAssignmentMode = 'pre_assigned' | 'manual' | 'auto_shuffle' | 'self_select';
export type BreakoutManagerPersistence = 'persistent' | 'single_round';

export interface BreakoutParticipantMeta {
  participantKey: string;
  identity: string;
  userId?: string;
  email?: string;
  displayName: string;
  isHost?: boolean;
  isModerator?: boolean;
}

export interface BreakoutRoomItem {
  id: string;
  index: number;
  name: string;
  livekitRoomName: string;
  occupantCount: number;
  occupants: BreakoutParticipantMeta[];
  assignedCount: number;
}

export interface BreakoutManagerItem {
  participantKey: string;
  identity: string;
  userId?: string;
  email?: string;
  displayName: string;
  persistence: BreakoutManagerPersistence;
  assignedRound: number;
  assignedAt: number;
}

export interface BreakoutBroadcastBanner {
  id: string;
  message: string;
  senderName: string;
  sentAt: number;
  expiresAt: number;
}

export interface BreakoutSessionState {
  mainRoom: string;
  status: 'idle' | 'active' | 'closing';
  roundNumber: number;
  mode: BreakoutAssignmentMode;
  autoMove: boolean;
  durationMinutes: number | null;
  durationSeconds?: number | null;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  closingStartedAt: number | null;
  closingEndsAt: number | null;
  rooms: BreakoutRoomItem[];
  preAssignedRoomCount: number;
  preAssignedRoomNames: Record<string, string>;
  preAssignments: Record<string, string>;
  assignments: Record<string, string>;
  lockedAssignments: Record<string, string>;
  visitedRoomsByUser: Record<string, string[]>;
  visitedInPriorRoundsByUser: Record<string, string[]>;
  activeRoomByUser: Record<string, string>;
  participantDirectory: Record<string, BreakoutParticipantMeta>;
  managers: BreakoutManagerItem[];
  activeBroadcast: BreakoutBroadcastBanner | null;
  serverNow: number;
}

export interface BreakoutCallerContext {
  room: string;
  courseId?: string;
  eventId?: string;
  role: string;
  isHost: boolean;
  isGuestSpeaker?: boolean;
  identity: string;
  userId?: string;
  rawUserId?: string;
  email?: string;
  displayName: string;
  participantKey?: string;
  cameraOrientation?: 'landscape' | 'portrait';
}

export interface BreakoutTokenResponse {
  success: boolean;
  token?: string;
  wsUrl?: string;
  livekitUrl?: string;
  livekitRoomName?: string;
  breakoutRoom?: {
    id: string;
    index: number;
    name: string;
    livekitRoomName: string;
  };
  isPrivileged?: boolean;
  roundNumber?: number;
  status?: string;
  error?: string;
}

export interface BreakoutLateJoinResponse {
  success: boolean;
  action: 'stay_in_main' | 'route';
  reason?: string;
  roomId?: string;
  room?: {
    id: string;
    index: number;
    name: string;
    livekitRoomName: string;
  };
  autoMove?: boolean;
  closingEndsAt?: number | null;
  error?: string;
}

export interface LocalPreAssignSnapshot {
  roomCount: number;
  roomNames: Record<string, string>;
  preAssignments: Record<string, string>;
  savedAt: number;
}

export const createEmptyBreakoutState = (mainRoom: string): BreakoutSessionState => ({
  mainRoom: normalizeLiveRoomName(mainRoom),
  status: 'idle',
  roundNumber: 0,
  mode: 'auto_shuffle',
  autoMove: true,
  durationMinutes: null,
  durationSeconds: null,
  roundStartedAt: null,
  roundEndsAt: null,
  closingStartedAt: null,
  closingEndsAt: null,
  rooms: [],
  preAssignedRoomCount: 2,
  preAssignedRoomNames: {},
  preAssignments: {},
  assignments: {},
  lockedAssignments: {},
  visitedRoomsByUser: {},
  visitedInPriorRoundsByUser: {},
  activeRoomByUser: {},
  participantDirectory: {},
  managers: [],
  activeBroadcast: null,
  serverNow: Date.now(),
});

export function computeBreakoutParticipantKey(input: {
  participantKey?: string;
  email?: string;
  rawUserId?: string;
  userId?: string;
  identity?: string;
}): string {
  if (input.participantKey && input.participantKey.trim()) {
    return input.participantKey.trim().toLowerCase().slice(0, 160);
  }
  const normEmail = input.email?.trim().toLowerCase();
  if (normEmail && normEmail.includes('@')) {
    return `email:${normEmail}`;
  }
  const rawUid = input.rawUserId?.trim();
  if (rawUid) {
    return `uid:${rawUid.toLowerCase().slice(0, 120)}`;
  }
  const rawIdentity = input.identity?.trim();
  if (rawIdentity) {
    const stripped = rawIdentity
      .replace(/^\[Speaker\]\s*/i, '')
      .replace(/\s+-\s+[a-z0-9]{4,12}$/i, '')
      .trim()
      .toLowerCase();
    if (stripped) {
      return `id:${stripped.slice(0, 120)}`;
    }
  }
  const uid = input.userId?.trim();
  if (uid) {
    const stripped = uid.replace(/_[a-z0-9]{6,10}$/i, '').trim().toLowerCase();
    return `uid:${(stripped || uid).slice(0, 120)}`;
  }
  return '';
}

export function getBreakoutCandidateKeys(input: {
  participantKey?: string;
  email?: string;
  rawUserId?: string;
  userId?: string;
  identity?: string;
}): string[] {
  const keys = new Set<string>();
  const primary = computeBreakoutParticipantKey(input);
  if (primary) keys.add(primary);
  const normEmail = input.email?.trim().toLowerCase();
  if (normEmail && normEmail.includes('@')) keys.add(`email:${normEmail}`);
  const rawUid = input.rawUserId?.trim().toLowerCase().slice(0, 120);
  if (rawUid) keys.add(`uid:${rawUid}`);
  const rawIdentity = input.identity?.trim();
  if (rawIdentity) {
    const stripped = rawIdentity
      .replace(/^\[Speaker\]\s*/i, '')
      .replace(/\s+-\s+[a-z0-9]{4,12}$/i, '')
      .trim()
      .toLowerCase();
    if (stripped) keys.add(`id:${stripped.slice(0, 120)}`);
  }
  return Array.from(keys);
}

export function findBreakoutRoomForKeys(
  map: Record<string, string>,
  keys: string[],
): string | null {
  for (const k of keys) {
    if (map[k]) return map[k];
  }
  return null;
}

export function getVisitedBreakoutRoomsForKeys(
  map: Record<string, string[]>,
  keys: string[],
): string[] {
  const set = new Set<string>();
  for (const k of keys) {
    for (const rmId of map[k] || []) {
      set.add(rmId);
    }
  }
  return Array.from(set);
}

export function findMatchingBreakoutManager(
  managers: BreakoutManagerItem[],
  identity: {
    participantKey?: string;
    email?: string;
    rawUserId?: string;
    identity?: string;
  },
): BreakoutManagerItem | null {
  if (!managers || managers.length === 0) return null;
  const strippedId = identity.identity
    ? identity.identity
        .replace(/^\[Speaker\]\s*/i, '')
        .replace(/\s+-\s+[a-z0-9]{4,12}$/i, '')
        .trim()
        .toLowerCase()
    : '';
  const candidates = [
    identity.participantKey?.trim().toLowerCase(),
    identity.email ? `email:${identity.email.trim().toLowerCase()}` : '',
    identity.rawUserId ? `uid:${identity.rawUserId.trim().toLowerCase()}` : '',
    strippedId ? `id:${strippedId}` : '',
    identity.identity?.trim().toLowerCase() || '',
  ].filter((v): v is string => Boolean(v));

  if (candidates.length === 0) return null;

  for (const mgr of managers) {
    const mgrStripped = mgr.identity
      ? mgr.identity
          .replace(/^\[Speaker\]\s*/i, '')
          .replace(/\s+-\s+[a-z0-9]{4,12}$/i, '')
          .trim()
          .toLowerCase()
      : '';
    const mgrKeys = [
      mgr.participantKey.toLowerCase(),
      mgr.email ? `email:${mgr.email.toLowerCase()}` : '',
      mgr.userId ? `uid:${mgr.userId.toLowerCase()}` : '',
      mgrStripped ? `id:${mgrStripped}` : '',
      mgr.identity?.toLowerCase() || '',
    ].filter((v): v is string => Boolean(v));
    if (candidates.some((c) => mgrKeys.includes(c))) {
      return mgr;
    }
  }
  return null;
}

const getPreAssignStorageKey = (mainRoom: string) =>
  `bp_breakout_preassign_${normalizeLiveRoomName(mainRoom)}`;

export function loadLocalBreakoutPreAssign(mainRoom: string): LocalPreAssignSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getPreAssignStorageKey(mainRoom));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalPreAssignSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      roomCount: Math.max(1, Math.min(MAX_BREAKOUT_ROOMS, Number(parsed.roomCount) || 2)),
      roomNames: parsed.roomNames && typeof parsed.roomNames === 'object' ? parsed.roomNames : {},
      preAssignments:
        parsed.preAssignments && typeof parsed.preAssignments === 'object'
          ? parsed.preAssignments
          : {},
      savedAt: Number(parsed.savedAt || Date.now()),
    };
  } catch {
    return null;
  }
}

export function saveLocalBreakoutPreAssign(
  mainRoom: string,
  snapshot: Omit<LocalPreAssignSnapshot, 'savedAt'>,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getPreAssignStorageKey(mainRoom),
      JSON.stringify({ ...snapshot, savedAt: Date.now() }),
    );
  } catch {
    /* ignore storage quota errors */
  }
}

async function postBreakoutJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const authHeaders = await getFirebaseAuthHeaders(false);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...authHeaders },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { success?: boolean; error?: string };
  if (!res.ok) {
    return { ...data, success: false, error: data.error || `Request failed (${res.status})` };
  }
  return data;
}

export async function fetchBreakoutState(params: {
  room: string;
  courseId?: string;
  eventId?: string;
}): Promise<BreakoutSessionState | null> {
  const qs = new URLSearchParams({ room: normalizeLiveRoomName(params.room) });
  if (params.courseId) qs.set('courseId', params.courseId);
  if (params.eventId) qs.set('eventId', params.eventId);
  try {
    const res = await fetch(`/api/breakout/state?${qs.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; breakout?: BreakoutSessionState };
    return data.success && data.breakout ? data.breakout : null;
  } catch {
    return null;
  }
}

export async function saveBreakoutPreAssignments(
  ctx: BreakoutCallerContext,
  payload: {
    roomCount: number;
    roomNames: Record<string, string>;
    preAssignments: Record<string, string>;
  },
): Promise<{ success: boolean; breakout?: BreakoutSessionState; error?: string }> {
  saveLocalBreakoutPreAssign(ctx.room, payload);
  return postBreakoutJson('/api/breakout/pre-assign', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
    ...payload,
  });
}

export async function startBreakoutRound(
  ctx: BreakoutCallerContext,
  payload: {
    roomCount: number;
    mode: BreakoutAssignmentMode;
    autoMove: boolean;
    durationMinutes: number | null;
    durationSeconds?: number | null;
    roomNames: Record<string, string>;
    manualAssignments?: Record<string, string>;
    participants: BreakoutParticipantMeta[];
  },
): Promise<{ success: boolean; breakout?: BreakoutSessionState; error?: string }> {
  return postBreakoutJson('/api/breakout/start', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
    ...payload,
  });
}

export async function assignBreakoutParticipant(
  ctx: BreakoutCallerContext,
  target: {
    targetParticipantKey: string;
    targetIdentity?: string;
    targetUserId?: string;
    targetEmail?: string;
    targetDisplayName?: string;
    targetRoomId: string;
  },
): Promise<{ success: boolean; breakout?: BreakoutSessionState; error?: string }> {
  return postBreakoutJson('/api/breakout/assign', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
    ...target,
  });
}

export async function updateBreakoutManager(
  ctx: BreakoutCallerContext,
  payload: {
    action: 'grant' | 'revoke';
    persistence?: BreakoutManagerPersistence;
    targetParticipantKey: string;
    targetIdentity?: string;
    targetUserId?: string;
    targetEmail?: string;
    targetDisplayName?: string;
  },
): Promise<{ success: boolean; breakout?: BreakoutSessionState; error?: string }> {
  return postBreakoutJson('/api/breakout/managers', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
    ...payload,
  });
}

export async function checkBreakoutLateJoin(
  ctx: BreakoutCallerContext,
): Promise<BreakoutLateJoinResponse> {
  return postBreakoutJson('/api/breakout/late-join', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
  });
}

export async function requestBreakoutRoomToken(
  ctx: BreakoutCallerContext,
  targetRoomId: string,
): Promise<BreakoutTokenResponse> {
  return postBreakoutJson('/api/breakout/token', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
    participantName: ctx.displayName,
    targetRoomId,
  });
}

export async function leaveBreakoutRoomServer(ctx: BreakoutCallerContext): Promise<void> {
  await postBreakoutJson('/api/breakout/leave-room', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
  }).catch(() => {});
}

export async function sendBreakoutBroadcast(
  ctx: BreakoutCallerContext,
  message: string,
): Promise<{ success: boolean; breakout?: BreakoutSessionState; error?: string }> {
  return postBreakoutJson('/api/breakout/broadcast', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
    senderName: ctx.displayName,
    message,
  });
}

export async function closeBreakoutRooms(
  ctx: BreakoutCallerContext,
): Promise<{ success: boolean; breakout?: BreakoutSessionState; error?: string }> {
  return postBreakoutJson('/api/breakout/close', {
    ...ctx,
    room: normalizeLiveRoomName(ctx.room),
  });
}
