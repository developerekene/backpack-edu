import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Clock,
  Crown,
  DoorOpen,
  Lock,
  Megaphone,
  Play,
  Plus,
  Save,
  Send,
  Shield,
  Shuffle,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_BREAKOUT_ROOMS,
  computeBreakoutParticipantKey,
  findBreakoutRoomForKeys,
  getVisitedBreakoutRoomsForKeys,
  loadLocalBreakoutPreAssign,
  type BreakoutAssignmentMode,
  type BreakoutManagerItem,
  type BreakoutManagerPersistence,
  type BreakoutParticipantMeta,
  type BreakoutSessionState,
} from '../../lib/breakoutRooms';

const MODE_OPTIONS: Array<{
  id: BreakoutAssignmentMode;
  title: string;
  description: string;
}> = [
  {
    id: 'pre_assigned',
    title: 'Pre-Assigned',
    description: 'Use assignments saved before the call or round.',
  },
  {
    id: 'manual',
    title: 'Manual Assign',
    description: 'Pick which participant goes into each room.',
  },
  {
    id: 'auto_shuffle',
    title: 'Auto-Shuffle',
    description: 'Randomly split active participants evenly across rooms.',
  },
  {
    id: 'self_select',
    title: 'Let Participants Choose',
    description: 'Participants see open rooms and pick one themselves.',
  },
];

const TIMER_PRESETS = [
  { label: 'No Timer', value: '' },
  { label: '5 min', value: '5' },
  { label: '10 min', value: '10' },
  { label: '15 min', value: '15' },
  { label: '20 min', value: '20' },
  { label: '30 min', value: '30' },
];

const formatRemaining = (ms: number) => {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

interface BreakoutRoomsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  mainRoom: string;
  breakoutState: BreakoutSessionState;
  isHost: boolean;
  isModerator: boolean;
  localManager: BreakoutManagerItem | null;
  localCandidateKeys: string[];
  mainCallParticipants: BreakoutParticipantMeta[];
  activeBreakoutRoomId: string | null;
  busyRoomId: string | null;
  errorMessage: string | null;
  onClearError: () => void;
  onSavePreAssign: (payload: {
    roomCount: number;
    roomNames: Record<string, string>;
    preAssignments: Record<string, string>;
  }) => Promise<boolean>;
  onStartRound: (payload: {
    roomCount: number;
    mode: BreakoutAssignmentMode;
    autoMove: boolean;
    durationMinutes: number | null;
    durationSeconds: number | null;
    roomNames: Record<string, string>;
    manualAssignments: Record<string, string>;
    participants: BreakoutParticipantMeta[];
  }) => Promise<boolean>;
  onAssignParticipant: (target: {
    targetParticipantKey: string;
    targetIdentity?: string;
    targetUserId?: string;
    targetEmail?: string;
    targetDisplayName?: string;
    targetRoomId: string;
  }) => Promise<void>;
  onUpdateManager: (payload: {
    action: 'grant' | 'revoke';
    persistence?: BreakoutManagerPersistence;
    targetParticipantKey: string;
    targetIdentity?: string;
    targetUserId?: string;
    targetEmail?: string;
    targetDisplayName?: string;
  }) => Promise<void>;
  onJoinBreakoutRoom: (roomId: string) => Promise<void>;
  onSendBroadcast: (message: string) => Promise<void>;
  onCloseAllRooms: () => Promise<void>;
}

export const BreakoutRoomsPanel: React.FC<BreakoutRoomsPanelProps> = ({
  isOpen,
  onClose,
  mainRoom,
  breakoutState,
  isHost,
  isModerator,
  localManager,
  localCandidateKeys,
  mainCallParticipants,
  activeBreakoutRoomId,
  busyRoomId,
  errorMessage,
  onClearError,
  onSavePreAssign,
  onStartRound,
  onAssignParticipant,
  onUpdateManager,
  onJoinBreakoutRoom,
  onSendBroadcast,
  onCloseAllRooms,
}) => {
  const isHostOrMod = isHost || isModerator;
  const savedLocalPre = useMemo(() => loadLocalBreakoutPreAssign(mainRoom), [mainRoom]);

  const [roomCount, setRoomCount] = useState<number>(() =>
    Math.max(
      1,
      Math.min(
        MAX_BREAKOUT_ROOMS,
        breakoutState.preAssignedRoomCount || savedLocalPre?.roomCount || 2,
      ),
    ),
  );
  const [mode, setMode] = useState<BreakoutAssignmentMode>(breakoutState.mode || 'auto_shuffle');
  const [autoMove, setAutoMove] = useState<boolean>(breakoutState.autoMove ?? true);
  const [timerHours, setTimerHours] = useState<string>('0');
  const [timerMinutes, setTimerMinutes] = useState<string>('0');
  const [timerSeconds, setTimerSeconds] = useState<string>('0');
  const [roomNames, setRoomNames] = useState<Record<string, string>>(() => ({
    ...(savedLocalPre?.roomNames || {}),
    ...(breakoutState.preAssignedRoomNames || {}),
  }));
  const [manualAssignments, setManualAssignments] = useState<Record<string, string>>({});
  const [preAssignments, setPreAssignments] = useState<Record<string, string>>(() => ({
    ...(savedLocalPre?.preAssignments || {}),
    ...(breakoutState.preAssignments || {}),
  }));
  const [customPreEmail, setCustomPreEmail] = useState('');
  const [customPreRoomId, setCustomPreRoomId] = useState('room-1');
  const [preAssignSavedBanner, setPreAssignSavedBanner] = useState(false);

  const [activeTab, setActiveTab] = useState<'rooms' | 'managers'>('rooms');
  const [broadcastText, setBroadcastText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isOpen]);

  const managerKeys = useMemo(() => {
    const s = new Set<string>();
    for (const m of breakoutState.managers) {
      s.add(m.participantKey.toLowerCase());
      if (m.email) s.add(`email:${m.email.toLowerCase()}`);
    }
    return s;
  }, [breakoutState.managers]);

  const regularMainParticipants = useMemo(
    () =>
      mainCallParticipants.filter((p) => {
        if (p.isHost || p.isModerator) return false;
        if (managerKeys.has(p.participantKey.toLowerCase())) return false;
        if (p.email && managerKeys.has(`email:${p.email.toLowerCase()}`)) return false;
        return true;
      }),
    [mainCallParticipants, managerKeys],
  );

  const assignableManagers = useMemo(
    () => mainCallParticipants.filter((p) => !p.isHost && !p.isModerator),
    [mainCallParticipants],
  );

  const roomSlots = useMemo(
    () =>
      Array.from({ length: roomCount }, (_, idx) => {
        const id = `room-${idx + 1}`;
        return {
          id,
          index: idx + 1,
          name: roomNames[id]?.trim() || `Breakout Room ${idx + 1}`,
        };
      }),
    [roomCount, roomNames],
  );

  const closingSecondsLeft = useMemo(() => {
    if (breakoutState.status !== 'closing' || !breakoutState.closingEndsAt) return null;
    return Math.max(0, Math.ceil((breakoutState.closingEndsAt - nowTick) / 1000));
  }, [breakoutState.status, breakoutState.closingEndsAt, nowTick]);

  const roundMsLeft = useMemo(() => {
    if (breakoutState.status !== 'active' || !breakoutState.roundEndsAt) return null;
    return Math.max(0, breakoutState.roundEndsAt - nowTick);
  }, [breakoutState.status, breakoutState.roundEndsAt, nowTick]);

  const myPriorVisitedSet = useMemo(
    () =>
      new Set(
        getVisitedBreakoutRoomsForKeys(
          breakoutState.visitedInPriorRoundsByUser,
          localCandidateKeys,
        ),
      ),
    [breakoutState.visitedInPriorRoundsByUser, localCandidateKeys],
  );

  const myLockedRoomId = findBreakoutRoomForKeys(
    breakoutState.lockedAssignments,
    localCandidateKeys,
  );
  const myAssignedRoomId = findBreakoutRoomForKeys(
    breakoutState.assignments,
    localCandidateKeys,
  );

  if (!isOpen) return null;

  const handleSavePreAssignments = async () => {
    setIsSubmitting(true);
    setPreAssignSavedBanner(false);
    try {
      const ok = await onSavePreAssign({
        roomCount,
        roomNames,
        preAssignments,
      });
      if (ok) {
        setPreAssignSavedBanner(true);
        window.setTimeout(() => setPreAssignSavedBanner(false), 3000);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddCustomPreEmail = () => {
    const cleanEmail = customPreEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    const key = computeBreakoutParticipantKey({ email: cleanEmail });
    if (!key) return;
    const targetSlot = roomSlots.some((r) => r.id === customPreRoomId) ? customPreRoomId : 'room-1';
    setPreAssignments((prev) => ({ ...prev, [key]: targetSlot }));
    setCustomPreEmail('');
  };

  const handleStartClick = async () => {
    setIsSubmitting(true);
    try {
      const h = Math.max(0, Math.min(23, Math.floor(Number(timerHours) || 0)));
      const m = Math.max(0, Math.min(59, Math.floor(Number(timerMinutes) || 0)));
      const s = Math.max(0, Math.min(59, Math.floor(Number(timerSeconds) || 0)));
      const totalSeconds = h * 3600 + m * 60 + s;
      const durationSeconds = totalSeconds > 0 ? totalSeconds : null;
      const durationMinutes = durationSeconds !== null ? Math.max(1, Math.round(durationSeconds / 60)) : null;

      await onStartRound({
        roomCount,
        mode,
        autoMove: mode === 'self_select' ? false : autoMove,
        durationMinutes,
        durationSeconds,
        roomNames,
        manualAssignments: mode === 'pre_assigned' ? preAssignments : manualAssignments,
        participants: mainCallParticipants,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = broadcastText.trim();
    if (!msg) return;
    setIsSendingBroadcast(true);
    try {
      await onSendBroadcast(msg);
      setBroadcastText('');
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const renderManagersSection = () => (
    <div className="space-y-3">
      <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-300 space-y-1">
        <div className="font-bold text-white flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          Breakout Managers (Dual-Connection Access)
        </div>
        <p className="text-slate-400 leading-relaxed">
          Appointed managers stay connected to the Main Call in low-bandwidth standby and can hop
          freely across all breakout rooms. Choose <span className="text-slate-200 font-semibold">Persistent</span>{' '}
          (all rounds) or <span className="text-slate-200 font-semibold">Single-Round</span> (reverts
          to a regular participant next round).
        </p>
      </div>

      {breakoutState.managers.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Active Managers ({breakoutState.managers.length})
          </div>
          {breakoutState.managers.map((mgr) => (
            <div
              key={mgr.participantKey}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{mgr.displayName}</div>
                <div className="text-[10px] font-semibold text-emerald-300">
                  {mgr.persistence === 'persistent'
                    ? 'Persistent Manager (All Rounds)'
                    : `Single-Round Manager (Round ${mgr.assignedRound})`}
                </div>
              </div>
              {isHost && (
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateManager({
                      action: 'revoke',
                      targetParticipantKey: mgr.participantKey,
                      targetIdentity: mgr.identity,
                      targetEmail: mgr.email,
                      targetUserId: mgr.userId,
                      targetDisplayName: mgr.displayName,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-[11px] font-bold shrink-0"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {isHost && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Appoint From Active Participants
          </div>
          {assignableManagers.length === 0 ? (
            <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800 text-xs text-slate-400">
              No eligible regular participants are currently in the Main Call.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {assignableManagers.map((p) => {
                const existing = breakoutState.managers.find(
                  (m) => m.participantKey.toLowerCase() === p.participantKey.toLowerCase(),
                );
                return (
                  <div
                    key={p.participantKey}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {p.displayName}
                      </div>
                      {p.email && (
                        <div className="text-[10px] text-slate-400 truncate">{p.email}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateManager({
                            action: 'grant',
                            persistence: 'single_round',
                            targetParticipantKey: p.participantKey,
                            targetIdentity: p.identity,
                            targetEmail: p.email,
                            targetUserId: p.userId,
                            targetDisplayName: p.displayName,
                          })
                        }
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                          existing?.persistence === 'single_round'
                            ? 'bg-indigo-600 border-indigo-400 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                        }`}
                      >
                        1 Round
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateManager({
                            action: 'grant',
                            persistence: 'persistent',
                            targetParticipantKey: p.participantKey,
                            targetIdentity: p.identity,
                            targetEmail: p.email,
                            targetUserId: p.userId,
                            targetDisplayName: p.displayName,
                          })
                        }
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                          existing?.persistence === 'persistent'
                            ? 'bg-emerald-600 border-emerald-400 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                        }`}
                      >
                        Persistent
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const modalContent = (
    <div className="fixed inset-0 z-[10000] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-3xl max-h-[90dvh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-white">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-900/95 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0 mt-0.5">
              <DoorOpen className="w-4 h-4 text-indigo-300" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  Breakout Rooms
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 whitespace-nowrap">
                  {breakoutState.status === 'idle'
                    ? `Next: Round ${breakoutState.roundNumber + 1}`
                    : `Round ${breakoutState.roundNumber}`}
                </span>
                {breakoutState.status === 'active' && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                    Live
                  </span>
                )}
                {breakoutState.status === 'closing' && closingSecondsLeft !== null && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300">
                    Closing in {closingSecondsLeft}s
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                Separate breakout rooms (up to {MAX_BREAKOUT_ROOMS}) · Multi-round visited history
                enforced
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
            aria-label="Close Breakout Rooms panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error notice */}
        {errorMessage && (
          <div className="px-5 py-2.5 bg-rose-950/80 border-b border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2 shrink-0">
            <span>{errorMessage}</span>
            <button type="button" onClick={onClearError} className="text-rose-300 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Host/Moderator Sub-tabs */}
        {isHost && (
          <div className="px-5 pt-3 bg-slate-900 border-b border-slate-800 flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('rooms')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors ${
                activeTab === 'rooms'
                  ? 'border-[#04a4ec] text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Rooms & Assignments
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('managers')}
              className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                activeTab === 'managers'
                  ? 'border-[#04a4ec] text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Breakout Managers
              {breakoutState.managers.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                  {breakoutState.managers.length}
                </span>
              )}
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isHost && activeTab === 'managers' ? (
            renderManagersSection()
          ) : isHostOrMod && breakoutState.status === 'idle' ? (
            /* HOST / MODERATOR SETUP VIEW */
            <>
              {/* Room Count & Timer Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-200">
                      Number of Rooms (1–{MAX_BREAKOUT_ROOMS})
                    </label>
                    <span className="text-xs font-mono font-extrabold text-[#04a4ec]">
                      {roomCount}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={1}
                      max={MAX_BREAKOUT_ROOMS}
                      value={roomCount}
                      onChange={(e) => setRoomCount(Number(e.target.value))}
                      className="flex-1 accent-indigo-500"
                    />
                    <input
                      type="number"
                      min={1}
                      max={MAX_BREAKOUT_ROOMS}
                      value={roomCount}
                      onChange={(e) => {
                        const n = Math.floor(Number(e.target.value) || 1);
                        setRoomCount(Math.max(1, Math.min(MAX_BREAKOUT_ROOMS, n)));
                      }}
                      className="w-16 rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 text-xs font-bold text-center text-white"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#04a4ec]" />
                      Round Timer (Optional)
                    </label>
                    <span className="text-[11px] font-mono font-bold text-[#04a4ec]">
                      {(Number(timerHours) || 0) === 0 &&
                      (Number(timerMinutes) || 0) === 0 &&
                      (Number(timerSeconds) || 0) === 0
                        ? 'Off'
                        : `${String(Math.max(0, Math.min(23, Math.floor(Number(timerHours) || 0)))).padStart(2, '0')}:${String(Math.max(0, Math.min(59, Math.floor(Number(timerMinutes) || 0)))).padStart(2, '0')}:${String(Math.max(0, Math.min(59, Math.floor(Number(timerSeconds) || 0)))).padStart(2, '0')}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TIMER_PRESETS.map((preset) => {
                      const presetMins = preset.value ? Number(preset.value) : 0;
                      const isPresetActive =
                        Math.floor(Number(timerHours) || 0) === 0 &&
                        Math.floor(Number(timerMinutes) || 0) === presetMins &&
                        Math.floor(Number(timerSeconds) || 0) === 0;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setTimerHours('0');
                            setTimerMinutes(String(presetMins));
                            setTimerSeconds('0');
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                            isPresetActive
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-0.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Hours
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={timerHours}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setTimerHours('');
                            return;
                          }
                          const n = Math.max(0, Math.min(23, Math.floor(Number(raw) || 0)));
                          setTimerHours(String(n));
                        }}
                        placeholder="00"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 focus:border-indigo-500 focus:outline-none px-2 py-1.5 text-xs font-mono font-bold text-center text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Minutes
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={timerMinutes}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setTimerMinutes('');
                            return;
                          }
                          const n = Math.max(0, Math.min(59, Math.floor(Number(raw) || 0)));
                          setTimerMinutes(String(n));
                        }}
                        placeholder="00"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 focus:border-indigo-500 focus:outline-none px-2 py-1.5 text-xs font-mono font-bold text-center text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Seconds
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={timerSeconds}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setTimerSeconds('');
                            return;
                          }
                          const n = Math.max(0, Math.min(59, Math.floor(Number(raw) || 0)));
                          setTimerSeconds(String(n));
                        }}
                        placeholder="00"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 focus:border-indigo-500 focus:outline-none px-2 py-1.5 text-xs font-mono font-bold text-center text-white"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 4 Setup Modes */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-200">Assignment Mode</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MODE_OPTIONS.map((opt) => {
                    const selected = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMode(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          selected
                            ? 'bg-indigo-600/20 border-indigo-400 ring-1 ring-indigo-400/40'
                            : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-white">{opt.title}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#04a4ec]" />}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">{opt.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auto-Move Toggle (for assigned/shuffled modes) */}
              {mode !== 'self_select' && (
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-white">
                      Auto-Move Participants Into Assigned Rooms
                    </div>
                    <div className="text-[11px] text-slate-400">
                      When disabled, participants receive a Join popup in the Main Call instead.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoMove}
                    onChange={(e) => setAutoMove(e.target.checked)}
                    className="w-4 h-4 accent-indigo-500 rounded"
                  />
                </label>
              )}

              {/* Editable Room Names */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-200">Room Names</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {roomSlots.map((slot) => (
                    <input
                      key={slot.id}
                      type="text"
                      value={roomNames[slot.id] ?? `Breakout Room ${slot.index}`}
                      onChange={(e) =>
                        setRoomNames((prev) => ({
                          ...prev,
                          [slot.id]: e.target.value.slice(0, 60),
                        }))
                      }
                      placeholder={`Breakout Room ${slot.index}`}
                      className="rounded-lg bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:outline-none px-3 py-1.5 text-xs text-white"
                    />
                  ))}
                </div>
              </div>

              {/* Mode-Specific Assignment Editor */}
              {mode === 'pre_assigned' && (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="text-xs font-bold text-white">Pre-Assigned Roster</div>
                      <div className="text-[11px] text-slate-400">
                        Assign current participants or pre-register emails before the round starts.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSavePreAssignments}
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white"
                    >
                      <Save className="w-3.5 h-3.5 text-[#04a4ec]" />
                      {preAssignSavedBanner ? 'Saved!' : 'Save Pre-Assignments'}
                    </button>
                  </div>

                  {/* Add email before they join */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={customPreEmail}
                      onChange={(e) => setCustomPreEmail(e.target.value)}
                      placeholder="Pre-assign by participant email (e.g. student@school.edu)"
                      className="flex-1 min-w-0 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                    <select
                      value={customPreRoomId}
                      onChange={(e) => setCustomPreRoomId(e.target.value)}
                      className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                    >
                      {roomSlots.map((slot) => (
                        <option key={slot.id} value={slot.id}>
                          {slot.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCustomPreEmail}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>

                  {/* Active regular participants quick pre-assign */}
                  {regularMainParticipants.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {regularMainParticipants.map((p) => {
                        const priorVisited = new Set(
                          breakoutState.visitedRoomsByUser[p.participantKey] || [],
                        );
                        return (
                          <div
                            key={p.participantKey}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800"
                          >
                            <span className="text-xs font-semibold text-slate-200 truncate">
                              {p.displayName}
                            </span>
                            <select
                              value={preAssignments[p.participantKey] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setPreAssignments((prev) => {
                                  const next = { ...prev };
                                  if (!val) delete next[p.participantKey];
                                  else next[p.participantKey] = val;
                                  return next;
                                });
                              }}
                              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white"
                            >
                              <option value="">Unassigned</option>
                              {roomSlots.map((slot) => (
                                <option
                                  key={slot.id}
                                  value={slot.id}
                                  disabled={priorVisited.has(slot.id)}
                                >
                                  {slot.name}
                                  {priorVisited.has(slot.id) ? ' (Visited)' : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Custom pre-assigned email rows */}
                  {Object.entries(preAssignments).filter(
                    ([k]) => !regularMainParticipants.some((p) => p.participantKey === k),
                  ).length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Saved Email Assignments
                      </div>
                      {Object.entries(preAssignments)
                        .filter(
                          ([k]) => !regularMainParticipants.some((p) => p.participantKey === k),
                        )
                        .map(([k, slotId]) => (
                          <div
                            key={k}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-xs"
                          >
                            <span className="text-slate-300 truncate">
                              {k.replace(/^email:/, '')}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-bold text-[#04a4ec]">
                                {roomSlots.find((s) => s.id === slotId)?.name || slotId}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreAssignments((prev) => {
                                    const next = { ...prev };
                                    delete next[k];
                                    return next;
                                  })
                                }
                                className="text-slate-400 hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {mode === 'manual' && (
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-white">
                      Manual Assignment ({regularMainParticipants.length} active participants)
                    </div>
                    <span className="text-[10px] text-slate-400">
                      Previously visited rooms are disabled
                    </span>
                  </div>
                  {regularMainParticipants.length === 0 ? (
                    <div className="text-xs text-slate-400 py-2">
                      Waiting for regular participants to join the Main Call. You can also start now
                      and assign participants live.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {regularMainParticipants.map((p) => {
                        const priorVisited = new Set(
                          breakoutState.visitedRoomsByUser[p.participantKey] || [],
                        );
                        return (
                          <div
                            key={p.participantKey}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white truncate">
                                {p.displayName}
                              </div>
                              {priorVisited.size > 0 && (
                                <div className="text-[10px] text-slate-400">
                                  Visited {priorVisited.size} room
                                  {priorVisited.size > 1 ? 's' : ''} earlier
                                </div>
                              )}
                            </div>
                            <select
                              value={manualAssignments[p.participantKey] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setManualAssignments((prev) => {
                                  const next = { ...prev };
                                  if (!val) delete next[p.participantKey];
                                  else next[p.participantKey] = val;
                                  return next;
                                });
                              }}
                              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs text-white"
                            >
                              <option value="">Select room...</option>
                              {roomSlots.map((slot) => (
                                <option
                                  key={slot.id}
                                  value={slot.id}
                                  disabled={priorVisited.has(slot.id)}
                                >
                                  {slot.name}
                                  {priorVisited.has(slot.id) ? ' (Visited)' : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {mode === 'auto_shuffle' && (
                <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-start gap-2.5 text-xs text-indigo-100">
                  <Shuffle className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
                  <div>
                    The server will evenly shuffle{' '}
                    <span className="font-bold">{regularMainParticipants.length}</span> active
                    regular participant{regularMainParticipants.length === 1 ? '' : 's'} across{' '}
                    <span className="font-bold">{roomCount}</span> breakout room
                    {roomCount === 1 ? '' : 's'}, automatically excluding any room a participant
                    visited in a previous round.
                  </div>
                </div>
              )}

              {mode === 'self_select' && (
                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-start gap-2.5 text-xs text-sky-100">
                  <UserCheck className="w-4 h-4 text-[#04a4ec] shrink-0 mt-0.5" />
                  <div>
                    Participants will see the open breakout rooms in the Main Call and pick one
                    themselves. Once they enter a room, they are locked into it for this round and
                    cannot pick rooms they joined in earlier rounds.
                  </div>
                </div>
              )}
            </>
          ) : isHostOrMod && breakoutState.status !== 'idle' ? (
            /* HOST / MODERATOR ACTIVE DASHBOARD */
            <>
              {/* Active Round Status Bar */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-bold text-white">
                    {breakoutState.rooms.length} Active Room
                    {breakoutState.rooms.length === 1 ? '' : 's'}
                  </span>
                  {roundMsLeft !== null && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 font-mono font-bold text-[#04a4ec]">
                      <Clock className="w-3 h-3" />
                      {formatRemaining(roundMsLeft)}
                    </span>
                  )}
                  {closingSecondsLeft !== null && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono font-extrabold">
                      <Clock className="w-3 h-3" />
                      Closing in {closingSecondsLeft}s
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={breakoutState.status === 'closing'}
                  onClick={() => void onCloseAllRooms()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-xs font-bold text-white transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" />
                  {breakoutState.status === 'closing'
                    ? `Closing All (${closingSecondsLeft ?? 0}s)`
                    : 'Close All Rooms (60s Warning)'}
                </button>
              </div>

              {/* Banner Broadcast Bar */}
              <form
                onSubmit={handleSendBroadcastSubmit}
                className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2"
              >
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Megaphone className="w-3.5 h-3.5 text-[#04a4ec]" />
                  Banner Broadcast to All Breakout Rooms
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={broadcastText}
                    onChange={(e) => setBroadcastText(e.target.value.slice(0, 280))}
                    placeholder="Send a live banner announcement to every breakout room simultaneously..."
                    className="flex-1 min-w-0 rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={!broadcastText.trim() || isSendingBroadcast}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isSendingBroadcast ? 'Sending...' : 'Broadcast'}
                  </button>
                </div>
              </form>

              {/* Breakout Room Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {breakoutState.rooms.map((rm) => {
                  const isHere = activeBreakoutRoomId === rm.id;
                  const isBusy = busyRoomId === rm.id;
                  return (
                    <div
                      key={rm.id}
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        isHere
                          ? 'bg-indigo-600/15 border-indigo-400'
                          : 'bg-slate-950/60 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">{rm.name}</div>
                          <div className="text-[11px] text-slate-400">
                            {rm.occupantCount} in room · {rm.assignedCount} assigned
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isHere || Boolean(busyRoomId)}
                          onClick={() => void onJoinBreakoutRoom(rm.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-colors ${
                            isHere
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50'
                          }`}
                        >
                          {isHere ? 'Currently Here' : isBusy ? 'Joining...' : 'Join Room'}
                        </button>
                      </div>

                      {rm.occupants.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {rm.occupants.map((occ) => (
                            <span
                              key={occ.participantKey}
                              className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] font-semibold text-slate-300"
                            >
                              {occ.displayName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Live Assign Unassigned Regular Participants */}
              {breakoutState.status === 'active' && regularMainParticipants.length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-[#04a4ec]" />
                    Main Call Regular Participants
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {regularMainParticipants.map((p) => {
                      const locked = breakoutState.lockedAssignments[p.participantKey];
                      const assigned = breakoutState.assignments[p.participantKey];
                      const priorVisited = new Set(
                        breakoutState.visitedInPriorRoundsByUser[p.participantKey] || [],
                      );
                      return (
                        <div
                          key={p.participantKey}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800"
                        >
                          <span className="text-xs font-semibold text-slate-200 truncate">
                            {p.displayName}
                          </span>
                          {locked ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300">
                              <Lock className="w-3 h-3" />
                              Locked to{' '}
                              {breakoutState.rooms.find((r) => r.id === locked)?.name || locked}
                            </span>
                          ) : (
                            <select
                              value={assigned || ''}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                void onAssignParticipant({
                                  targetParticipantKey: p.participantKey,
                                  targetIdentity: p.identity,
                                  targetUserId: p.userId,
                                  targetEmail: p.email,
                                  targetDisplayName: p.displayName,
                                  targetRoomId: e.target.value,
                                });
                              }}
                              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-white"
                            >
                              <option value="">Assign room...</option>
                              {breakoutState.rooms.map((rm) => (
                                <option
                                  key={rm.id}
                                  value={rm.id}
                                  disabled={priorVisited.has(rm.id)}
                                >
                                  {rm.name}
                                  {priorVisited.has(rm.id) ? ' (Visited)' : ''}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : localManager ? (
            /* ACTIVE BREAKOUT MANAGER HOPPER PANEL */
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    {localManager.persistence === 'persistent'
                      ? 'Persistent Breakout Manager'
                      : 'Single-Round Breakout Manager'}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Your Main Call connection stays active in low-bandwidth standby while you hop
                    between breakout rooms.
                  </div>
                </div>
              </div>

              {breakoutState.status === 'idle' ? (
                <div className="p-6 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                  No breakout round is currently active. Once the host starts a round, all rooms
                  will appear here.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {breakoutState.rooms.map((rm) => {
                    const isHere = activeBreakoutRoomId === rm.id;
                    const isBusy = busyRoomId === rm.id;
                    return (
                      <div
                        key={rm.id}
                        className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{rm.name}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            {rm.occupantCount} active
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isHere || Boolean(busyRoomId)}
                          onClick={() => void onJoinBreakoutRoom(rm.id)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white shrink-0"
                        >
                          {isHere ? 'Here' : isBusy ? 'Joining...' : 'Join Room'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* REGULAR PARTICIPANT VIEW */
            <div className="space-y-3">
              {breakoutState.status === 'idle' ? (
                <div className="p-6 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400">
                  Breakout rooms are not currently open.
                </div>
              ) : breakoutState.status === 'closing' ? (
                <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200 font-semibold">
                  Breakout rooms are closing in {closingSecondsLeft ?? 0}s. Please stay in the Main
                  Call until everyone returns.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {myLockedRoomId && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        You are locked to{' '}
                        <strong>
                          {breakoutState.rooms.find((r) => r.id === myLockedRoomId)?.name ||
                            myLockedRoomId}
                        </strong>{' '}
                        for Round {breakoutState.roundNumber}.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {breakoutState.rooms.map((rm) => {
                      const alreadyVisited = myPriorVisitedSet.has(rm.id);
                      const blockedByLock = Boolean(myLockedRoomId && myLockedRoomId !== rm.id);
                      const blockedByAssign =
                        breakoutState.mode !== 'self_select' &&
                        Boolean(myAssignedRoomId && myAssignedRoomId !== rm.id);
                      const disabled =
                        alreadyVisited || blockedByLock || blockedByAssign || Boolean(busyRoomId);

                      return (
                        <div
                          key={rm.id}
                          className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{rm.name}</div>
                            <div className="text-[11px] text-slate-400">
                              {alreadyVisited
                                ? 'Already visited in an earlier round'
                                : `${rm.occupantCount} in room`}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => void onJoinBreakoutRoom(rm.id)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-bold text-white shrink-0"
                          >
                            {alreadyVisited
                              ? 'Visited'
                              : busyRoomId === rm.id
                                ? 'Joining...'
                                : 'Join'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer for Host/Mod idle setup */}
        {isHostOrMod && breakoutState.status === 'idle' && activeTab === 'rooms' && (
          <div className="px-4 sm:px-5 py-3.5 bg-slate-900/95 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
            <div className="text-[11px] text-slate-400">
              {roomCount} separate breakout room{roomCount === 1 ? '' : 's'} will open for Round{' '}
              {breakoutState.roundNumber + 1}
            </div>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleStartClick}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-extrabold text-white transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {isSubmitting
                ? 'Opening Rooms...'
                : `Start Breakout Rooms (Round ${breakoutState.roundNumber + 1})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
};

interface BreakoutParticipantPromptProps {
  breakoutState: BreakoutSessionState;
  localCandidateKeys: string[];
  busyRoomId: string | null;
  errorMessage: string | null;
  onJoinBreakoutRoom: (roomId: string) => Promise<void>;
  onDismiss: () => void;
}

export const BreakoutParticipantPrompt: React.FC<BreakoutParticipantPromptProps> = ({
  breakoutState,
  localCandidateKeys,
  busyRoomId,
  errorMessage,
  onJoinBreakoutRoom,
  onDismiss,
}) => {
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const myPriorVisitedSet = useMemo(
    () =>
      new Set(
        getVisitedBreakoutRoomsForKeys(
          breakoutState.visitedInPriorRoundsByUser,
          localCandidateKeys,
        ),
      ),
    [breakoutState.visitedInPriorRoundsByUser, localCandidateKeys],
  );
  const myLockedRoomId = findBreakoutRoomForKeys(
    breakoutState.lockedAssignments,
    localCandidateKeys,
  );
  const myAssignedRoomId = findBreakoutRoomForKeys(
    breakoutState.assignments,
    localCandidateKeys,
  );
  const assignedRoom = breakoutState.rooms.find(
    (r) => r.id === (myLockedRoomId || myAssignedRoomId),
  );

  const closingSecondsLeft =
    breakoutState.status === 'closing' && breakoutState.closingEndsAt
      ? Math.max(0, Math.ceil((breakoutState.closingEndsAt - nowTick) / 1000))
      : null;

  if (breakoutState.status === 'idle') return null;

  const promptContent = (
    <div className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-4 z-[9995] sm:w-[calc(100vw-2rem)] sm:max-w-sm rounded-2xl bg-slate-900/95 border border-indigo-500/50 shadow-2xl p-4 text-white space-y-3 backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-600/25 border border-indigo-400/40 flex items-center justify-center shrink-0">
            <DoorOpen className="w-4 h-4 text-indigo-300" />
          </div>
          <div>
            <div className="text-xs font-extrabold text-white">
              Breakout Rooms Open · Round {breakoutState.roundNumber}
            </div>
            <div className="text-[11px] text-slate-400">
              {breakoutState.status === 'closing'
                ? 'Final 60-second closing countdown'
                : breakoutState.mode === 'self_select'
                  ? 'Choose a breakout room to join'
                  : 'You have been invited to a breakout room'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
          aria-label="Hide breakout prompt"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {errorMessage && (
        <div className="px-2.5 py-1.5 rounded-lg bg-rose-950/90 border border-rose-500/40 text-[11px] text-rose-200">
          {errorMessage}
        </div>
      )}

      {breakoutState.status === 'closing' ? (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200 font-semibold">
          Breakout rooms are closing in{' '}
          <span className="font-mono font-bold">{closingSecondsLeft ?? 0}s</span>. Please remain in
          the Main Call while everyone returns.
        </div>
      ) : breakoutState.mode !== 'self_select' && assignedRoom ? (
        <div className="space-y-2.5">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                Your Assigned Room
              </div>
              <div className="text-sm font-extrabold text-white">{assignedRoom.name}</div>
            </div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              {assignedRoom.occupantCount} in room
            </span>
          </div>
          <button
            type="button"
            disabled={Boolean(busyRoomId)}
            onClick={() => void onJoinBreakoutRoom(assignedRoom.id)}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-extrabold text-white transition-colors"
          >
            {busyRoomId === assignedRoom.id ? 'Joining Breakout Room...' : `Join ${assignedRoom.name}`}
          </button>
        </div>
      ) : (
        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
          {breakoutState.rooms.map((rm) => {
            const alreadyVisited = myPriorVisitedSet.has(rm.id);
            const blockedByLock = Boolean(myLockedRoomId && myLockedRoomId !== rm.id);
            const disabled = alreadyVisited || blockedByLock || Boolean(busyRoomId);

            return (
              <div
                key={rm.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{rm.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {alreadyVisited
                      ? 'Already visited'
                      : blockedByLock
                        ? 'Locked to another room this round'
                        : `${rm.occupantCount} participant${rm.occupantCount === 1 ? '' : 's'}`}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void onJoinBreakoutRoom(rm.id)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-xs font-bold text-white shrink-0"
                >
                  {alreadyVisited ? 'Visited' : busyRoomId === rm.id ? 'Joining...' : 'Join'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(promptContent, document.body)
    : promptContent;
};
