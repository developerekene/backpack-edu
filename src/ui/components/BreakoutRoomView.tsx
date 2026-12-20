import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
  type TrackReference,
} from '@livekit/components-react';
import { DisconnectReason, Room, Track } from 'livekit-client';
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  Clock,
  DoorOpen,
  LogOut,
  Megaphone,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Send,
  Shield,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  BreakoutBroadcastBanner,
  BreakoutRoomItem,
  BreakoutSessionState,
} from '../../lib/breakoutRooms';

export interface ActiveBreakoutSession {
  roomId: string;
  roomName: string;
  livekitRoomName: string;
  token: string;
  wsUrl: string;
  roundNumber: number;
  usedDualConnection: boolean;
}

interface BreakoutRoomViewProps {
  session: ActiveBreakoutSession;
  breakoutState: BreakoutSessionState;
  isHostOrMod: boolean;
  isManager: boolean;
  managerPersistence?: 'persistent' | 'single_round' | null;
  displayName: string;
  activeBroadcast: BreakoutBroadcastBanner | null;
  onDismissBroadcast: () => void;
  onSwitchRoom: (targetRoomId: string) => Promise<void>;
  onLeaveToMain: () => void;
  onBreakoutRoomDeleted: () => void;
  onSendBroadcast?: (message: string) => Promise<void>;
  onCloseAllRooms?: () => Promise<void>;
  switchingRoomId?: string | null;
}

const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatCountdown = (ms: number) => {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

interface BreakoutStageInnerProps {
  session: ActiveBreakoutSession;
  breakoutState: BreakoutSessionState;
  isHostOrMod: boolean;
  isManager: boolean;
  managerPersistence?: 'persistent' | 'single_round' | null;
  displayName: string;
  activeBroadcast: BreakoutBroadcastBanner | null;
  onDismissBroadcast: () => void;
  onSwitchRoom: (targetRoomId: string) => Promise<void>;
  onLeaveToMain: () => void;
  onSendBroadcast?: (message: string) => Promise<void>;
  onCloseAllRooms?: () => Promise<void>;
  switchingRoomId?: string | null;
}

const BreakoutStageInner: React.FC<BreakoutStageInnerProps> = ({
  session,
  breakoutState,
  isHostOrMod,
  isManager,
  managerPersistence,
  displayName,
  activeBroadcast,
  onDismissBroadcast,
  onSwitchRoom,
  onLeaveToMain,
  onSendBroadcast,
  onCloseAllRooms,
  switchingRoomId,
}) => {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } =
    useLocalParticipant();

  const cameraTracks = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: true }],
    { onlySubscribed: false },
  );
  const screenTracks = useTracks(
    [{ source: Track.Source.ScreenShare, withPlaceholder: false }],
    { onlySubscribed: false },
  );

  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const [broadcastDraft, setBroadcastDraft] = useState('');
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [isClosingAll, setIsClosingAll] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const canSwitchRooms = isHostOrMod || isManager || session.usedDualConnection;

  // Live 1-second ticker for round timer & 60-second closing countdown
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const closingSecondsLeft = useMemo(() => {
    if (breakoutState.status !== 'closing' || !breakoutState.closingEndsAt) return null;
    return Math.max(0, Math.ceil((breakoutState.closingEndsAt - nowTick) / 1000));
  }, [breakoutState.status, breakoutState.closingEndsAt, nowTick]);

  const roundMsLeft = useMemo(() => {
    if (breakoutState.status !== 'active' || !breakoutState.roundEndsAt) return null;
    return Math.max(0, breakoutState.roundEndsAt - nowTick);
  }, [breakoutState.status, breakoutState.roundEndsAt, nowTick]);

  const activeScreenShare = screenTracks[0] as TrackReference | undefined;

  const toggleMic = async () => {
    setMediaError(null);
    try {
      const next = !isMicrophoneEnabled;
      await localParticipant.setMicrophoneEnabled(next);
    } catch {
      setMediaError('Unable to access your microphone. Please check browser permissions.');
    }
  };

  const toggleCam = async () => {
    setMediaError(null);
    try {
      const next = !isCameraEnabled;
      await localParticipant.setCameraEnabled(next);
    } catch {
      setMediaError('Unable to access your camera. Please check browser permissions.');
    }
  };

  const toggleScreenShare = async () => {
    setMediaError(null);
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled);
    } catch {
      setMediaError('Screen sharing was cancelled or blocked by the browser.');
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = broadcastDraft.trim();
    if (!text || !onSendBroadcast) return;
    setIsSendingBroadcast(true);
    try {
      await onSendBroadcast(text);
      setBroadcastDraft('');
      setIsBroadcastOpen(false);
    } finally {
      setIsSendingBroadcast(false);
    }
  };

  const handleCloseAllClick = async () => {
    if (!onCloseAllRooms || breakoutState.status === 'closing') return;
    setIsClosingAll(true);
    try {
      await onCloseAllRooms();
    } finally {
      setIsClosingAll(false);
    }
  };

  const handleSafeLeave = () => {
    try {
      void room.disconnect(true);
    } catch {
      /* ignore */
    }
    onLeaveToMain();
  };

  const gridColsClass =
    participants.length <= 1
      ? 'grid-cols-1 max-w-2xl mx-auto'
      : participants.length === 2
        ? 'grid-cols-1 md:grid-cols-2'
        : participants.length <= 4
          ? 'grid-cols-1 sm:grid-cols-2'
          : participants.length <= 9
            ? 'grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950 text-white flex flex-col select-none">
      <RoomAudioRenderer />

      {/* Top Bar — Backpack Live Call design language */}
      <div className="h-12 px-3 sm:px-4 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
            <DoorOpen className="w-3.5 h-3.5 text-indigo-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                {session.roomName}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 shrink-0">
                Round {session.roundNumber}
              </span>
              {session.usedDualConnection && (
                <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 shrink-0">
                  <Shield className="w-2.5 h-2.5" />
                  {isHostOrMod
                    ? 'Main Call on Standby'
                    : managerPersistence === 'persistent'
                      ? 'Persistent Manager'
                      : 'Single-Round Manager'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Live Round Timer */}
          {roundMsLeft !== null && (
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-xs font-mono font-bold text-[#04a4ec]">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatCountdown(roundMsLeft)}</span>
            </div>
          )}

          {/* Participant Count */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/90 border border-slate-700 text-xs font-semibold text-slate-200">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            <span>{participants.length}</span>
          </div>

          {/* Privileged Switch Room Dropdown (Hosts / Moderators / Breakout Managers ONLY) */}
          {canSwitchRooms && breakoutState.rooms.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsSwitcherOpen((v) => !v);
                  setIsBroadcastOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-200 text-xs font-bold transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Switch Room</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {isSwitcherOpen && (
                <div className="absolute right-0 mt-2 w-64 max-h-80 overflow-y-auto rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-1.5 z-50">
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1">
                    Hop Between Breakout Rooms ({breakoutState.rooms.length})
                  </div>
                  {breakoutState.rooms.map((rm: BreakoutRoomItem) => {
                    const isHere = rm.id === session.roomId;
                    const isBusy = switchingRoomId === rm.id;
                    return (
                      <button
                        key={rm.id}
                        type="button"
                        disabled={isHere || Boolean(switchingRoomId)}
                        onClick={async () => {
                          setIsSwitcherOpen(false);
                          await onSwitchRoom(rm.id);
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                          isHere
                            ? 'bg-indigo-600/25 text-indigo-200 font-bold cursor-default'
                            : 'hover:bg-slate-800 text-slate-200'
                        }`}
                      >
                        <span className="truncate pr-2">{rm.name}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                          {isHere ? 'Here' : isBusy ? 'Joining...' : `${rm.occupantCount}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Host/Moderator Quick Banner Broadcast */}
          {isHostOrMod && onSendBroadcast && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsBroadcastOpen((v) => !v);
                  setIsSwitcherOpen(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition-colors"
                title="Broadcast a banner to all breakout rooms"
              >
                <Megaphone className="w-3.5 h-3.5 text-[#04a4ec]" />
                <span className="hidden md:inline">Broadcast</span>
              </button>

              {isBroadcastOpen && (
                <form
                  onSubmit={handleBroadcastSubmit}
                  className="absolute right-0 mt-2 w-80 rounded-xl bg-slate-900 border border-slate-700 shadow-2xl p-3 z-50 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5 text-[#04a4ec]" />
                      Broadcast to All Breakout Rooms
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsBroadcastOpen(false)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    value={broadcastDraft}
                    onChange={(e) => setBroadcastDraft(e.target.value.slice(0, 280))}
                    rows={2}
                    placeholder="Type an announcement for every breakout room..."
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">
                      {broadcastDraft.length}/280
                    </span>
                    <button
                      type="submit"
                      disabled={!broadcastDraft.trim() || isSendingBroadcast}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white"
                    >
                      <Send className="w-3 h-3" />
                      {isSendingBroadcast ? 'Sending...' : 'Send Banner'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Host/Moderator Close All Rooms (60s Warning) */}
          {isHostOrMod && onCloseAllRooms && (
            <button
              type="button"
              disabled={breakoutState.status === 'closing' || isClosingAll}
              onClick={handleCloseAllClick}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold transition-colors"
            >
              <Clock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {breakoutState.status === 'closing'
                  ? `Closing (${closingSecondsLeft ?? 0}s)`
                  : isClosingAll
                    ? 'Closing...'
                    : 'Close All Rooms'}
              </span>
            </button>
          )}

          {/* Return / Leave Breakout */}
          <button
            type="button"
            onClick={handleSafeLeave}
            className={
              session.usedDualConnection
                ? 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold transition-colors'
                : 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold transition-colors'
            }
          >
            {session.usedDualConnection ? (
              <>
                <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">Main Call</span>
              </>
            ) : (
              <>
                <LogOut className="w-3.5 h-3.5 text-red-500" />
                <span className="hidden sm:inline">Leave Room</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 60-Second Closing Countdown Banner */}
      {breakoutState.status === 'closing' && closingSecondsLeft !== null && (
        <div className="px-4 py-2.5 bg-amber-500 text-slate-950 border-b border-amber-300 flex items-center justify-center gap-3 text-xs sm:text-sm font-bold shadow-lg shrink-0">
          <Clock className="w-4 h-4 shrink-0 animate-pulse" />
          <span>
            Breakout rooms are closing in{' '}
            <span className="font-mono text-base underline decoration-slate-950/40">
              {closingSecondsLeft}s
            </span>
            . Everyone will return to the Main Call automatically when the timer reaches 0.
          </span>
        </div>
      )}

      {/* Host/Moderator Banner Broadcast Popup */}
      {activeBroadcast && (
        <div className="px-4 py-2.5 bg-indigo-600/95 border-b border-indigo-400/50 text-white flex items-center justify-between gap-3 shadow-xl shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-100">
                Broadcast from {activeBroadcast.senderName}
              </div>
              <p className="text-xs sm:text-sm font-semibold text-white break-words">
                {activeBroadcast.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissBroadcast}
            className="p-1 rounded-lg hover:bg-white/15 text-indigo-100 hover:text-white shrink-0"
            aria-label="Dismiss broadcast"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {mediaError && (
        <div className="px-4 py-2 bg-rose-950/90 border-b border-rose-500/40 text-rose-200 text-xs flex items-center justify-between">
          <span>{mediaError}</span>
          <button type="button" onClick={() => setMediaError(null)} className="text-rose-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Breakout Video Stage */}
      <div className="flex-1 min-h-0 p-3 sm:p-4 overflow-y-auto flex flex-col gap-3">
        {activeScreenShare && (
          <div className="w-full h-[52vh] min-h-[260px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 relative shrink-0">
            <VideoTrack
              trackRef={activeScreenShare}
              className="w-full h-full object-contain bg-black"
            />
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-[#04a4ec]" />
              <span>
                {activeScreenShare.participant.name || activeScreenShare.participant.identity} is
                sharing screen
              </span>
            </div>
          </div>
        )}

        <div className={`grid ${gridColsClass} gap-3 flex-1 auto-rows-fr`}>
          {cameraTracks.map((trackRef) => {
            const p = trackRef.participant;
            const pName =
              p.isLocal ? `${displayName} (You)` : p.name || p.identity || 'Participant';
            const hasVideo =
              Boolean(trackRef.publication?.track) && !trackRef.publication?.isMuted;
            const micMuted = !p.isMicrophoneEnabled;

            return (
              <div
                key={p.identity}
                className={`relative rounded-2xl overflow-hidden bg-slate-900 border ${
                  p.isSpeaking
                    ? 'border-[#04a4ec] ring-2 ring-[#04a4ec]/30'
                    : 'border-slate-800'
                } min-h-[190px] flex items-center justify-center`}
              >
                {hasVideo && trackRef.publication ? (
                  <VideoTrack
                    trackRef={trackRef as TrackReference}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2.5 p-4">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-600/40 to-sky-600/30 border border-indigo-400/30 flex items-center justify-center text-lg font-extrabold text-white">
                      {getInitials(p.isLocal ? displayName : p.name || p.identity)}
                    </div>
                    <span className="text-xs font-semibold text-slate-300 truncate max-w-[180px]">
                      {pName}
                    </span>
                  </div>
                )}

                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-800 text-xs font-semibold text-white truncate">
                    {pName}
                  </span>
                  <span
                    className={`p-1.5 rounded-lg border ${
                      micMuted
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                        : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Media Control Bar */}
      <div className="h-[46px] sm:h-14 px-2 sm:px-4 bg-slate-900/95 border-t border-slate-800 flex items-center justify-center gap-1.5 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={toggleMic}
          aria-label={isMicrophoneEnabled ? 'Mute' : 'Unmute'}
          className={`flex items-center justify-center gap-1.5 h-[30px] px-2.5 sm:h-auto sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs transition-colors border cursor-pointer ${
            isMicrophoneEnabled
              ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
              : 'bg-rose-600/20 hover:bg-rose-600/30 border-rose-500/40 text-rose-200'
          }`}
        >
          {isMicrophoneEnabled ? <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <MicOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          <span className="hidden sm:inline">{isMicrophoneEnabled ? 'Mute' : 'Unmute'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          aria-label={isCameraEnabled ? 'Stop Video' : 'Start Video'}
          className={`flex items-center justify-center gap-1.5 h-[30px] px-2.5 sm:h-auto sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs transition-colors border cursor-pointer ${
            isCameraEnabled
              ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
              : 'bg-rose-600/20 hover:bg-rose-600/30 border-rose-500/40 text-rose-200'
          }`}
        >
          {isCameraEnabled ? <Video className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <VideoOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          <span className="hidden sm:inline">{isCameraEnabled ? 'Stop Video' : 'Start Video'}</span>
        </button>

        <button
          type="button"
          onClick={toggleScreenShare}
          aria-label={isScreenShareEnabled ? 'Stop Share' : 'Share Screen'}
          className={`flex items-center justify-center gap-1.5 h-[30px] px-2.5 sm:h-auto sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs transition-colors border cursor-pointer ${
            isScreenShareEnabled
              ? 'bg-[#04a4ec]/20 hover:bg-[#04a4ec]/30 border-[#04a4ec]/50 text-[#04a4ec]'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
          }`}
        >
          {isScreenShareEnabled ? (
            <MonitorOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          ) : (
            <Monitor className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          )}
          <span className="hidden sm:inline">
            {isScreenShareEnabled ? 'Stop Share' : 'Share Screen'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleSafeLeave}
          aria-label={session.usedDualConnection ? 'Back to Main Call' : 'Leave Breakout'}
          className="flex items-center justify-center gap-1.5 h-[30px] px-2.5 sm:h-auto sm:px-3.5 sm:py-2 rounded-lg sm:rounded-xl font-bold text-[11px] sm:text-xs bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span className="hidden xs:inline sm:inline">{session.usedDualConnection ? 'Main Call' : 'Leave'}</span>
        </button>
      </div>
    </div>
  );
};

export const BreakoutRoomView: React.FC<BreakoutRoomViewProps> = ({
  session,
  breakoutState,
  isHostOrMod,
  isManager,
  managerPersistence,
  displayName,
  activeBroadcast,
  onDismissBroadcast,
  onSwitchRoom,
  onLeaveToMain,
  onBreakoutRoomDeleted,
  onSendBroadcast,
  onCloseAllRooms,
  switchingRoomId,
}) => {
  const deletedCallbackFiredRef = useRef(false);

  // Separate LiveKit Room instance per breakout room connection
  const breakoutLkRoom = useMemo(
    () =>
      new Room({
        adaptiveStream: true,
        dynacast: true,
        singlePeerConnection: true,
        stopLocalTrackOnUnpublish: true,
        disconnectOnPageLeave: false,
        publishDefaults: {
          simulcast: true,
          dtx: true,
          red: true,
          stopMicTrackOnMute: true,
        },
      }),
    [],
  );

  useEffect(() => {
    deletedCallbackFiredRef.current = false;
    return () => {
      try {
        void breakoutLkRoom.disconnect(true);
      } catch {
        /* ignore cleanup disconnect errors */
      }
    };
  }, [breakoutLkRoom]);

  const handleDisconnected = (reason?: DisconnectReason) => {
    if (reason === DisconnectReason.ROOM_DELETED) {
      if (!deletedCallbackFiredRef.current) {
        deletedCallbackFiredRef.current = true;
        onBreakoutRoomDeleted();
      }
    }
  };

  const handleError = (err: Error) => {
    const msg = err?.message?.toLowerCase() || '';
    if (
      msg.includes('error reading from signal stream') ||
      msg.includes('received leave request while trying to') ||
      msg.includes('websocket')
    ) {
      return;
    }
    console.warn('[BreakoutRoom] LiveKit warning:', err);
  };

  return (
    <LiveKitRoom
      key={session.livekitRoomName}
      room={breakoutLkRoom}
      token={session.token}
      serverUrl={session.wsUrl}
      connect={true}
      audio={false}
      video={false}
      onDisconnected={handleDisconnected}
      onError={handleError}
    >
      <BreakoutStageInner
        session={session}
        breakoutState={breakoutState}
        isHostOrMod={isHostOrMod}
        isManager={isManager}
        managerPersistence={managerPersistence}
        displayName={displayName}
        activeBroadcast={activeBroadcast}
        onDismissBroadcast={onDismissBroadcast}
        onSwitchRoom={onSwitchRoom}
        onLeaveToMain={onLeaveToMain}
        onSendBroadcast={onSendBroadcast}
        onCloseAllRooms={onCloseAllRooms}
        switchingRoomId={switchingRoomId}
      />
    </LiveKitRoom>
  );
};
