import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  isTrackReference,
  useParticipants,
  useRoomContext,
  useTracks,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import {
  AudioPresets,
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  Participant,
  RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  VideoQuality,
  type RoomConnectOptions,
} from 'livekit-client';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Hand,
  Headphones,
  LayoutGrid,
  Maximize2,
  Megaphone,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  MoreVertical,
  PhoneOff,
  Pin,
  PinOff,
  Radio,
  RectangleHorizontal,
  RectangleVertical,
  RefreshCw,
  Search,
  Send,
  Shield,
  Signal,
  Smile,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Volume1,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  BreakoutBroadcastBanner,
  BreakoutManagerPersistence,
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

export type BreakoutCameraOrientation = 'landscape' | 'portrait';
export type BreakoutStageLayoutMode = 'auto' | 'grid' | 'spotlight';
export type BreakoutVideoQualityPref = 'auto' | 'high' | 'medium' | 'low';
export type BreakoutAudioProfile = 'default' | 'loudspeaker' | 'device' | 'headset';
export type BreakoutCameraPreset = 'front' | 'back' | 'external';

interface BreakoutRoomViewProps {
  session: ActiveBreakoutSession;
  breakoutState: BreakoutSessionState;
  isHostOrMod: boolean;
  isManager: boolean;
  managerPersistence: BreakoutManagerPersistence | null;
  displayName: string;
  effectiveRole?: string;
  cameraOrientation?: BreakoutCameraOrientation;
  onSelectCameraOrientation?: (orientation: BreakoutCameraOrientation) => void;
  stageLayoutMode?: BreakoutStageLayoutMode;
  onChangeStageLayoutMode?: (mode: BreakoutStageLayoutMode) => void;
  audioOnlyMode?: boolean;
  onToggleAudioOnlyMode?: () => void;
  videoQualityPreference?: BreakoutVideoQualityPref;
  onChangeVideoQualityPreference?: (pref: BreakoutVideoQualityPref) => void;
  noiseSuppressionEnabled?: boolean;
  onToggleNoiseSuppression?: () => void;
  selectedAudioProfile?: BreakoutAudioProfile;
  onSelectAudioProfile?: (profile: BreakoutAudioProfile) => void;
  selectedCameraPreset?: BreakoutCameraPreset;
  onSelectCameraPreset?: (preset: BreakoutCameraPreset) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  activeBroadcast: BreakoutBroadcastBanner | null;
  onDismissBroadcast: () => void;
  onSwitchRoom: (targetRoomId: string) => void;
  onLeaveToMain: () => void;
  onBreakoutRoomDeleted: () => void;
  onSendBroadcast?: (message: string) => Promise<void>;
  onCloseAllRooms?: () => Promise<void>;
  switchingRoomId: string | null;
}

interface BreakoutChatMessage {
  id: string;
  sender: string;
  senderIdentity: string;
  role?: string;
  text: string;
  time: string;
  createdAt: number;
  isSystem?: boolean;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  sender: string;
  leftPct: number;
}

const MAX_GRID_TILES_DESKTOP = 16;
const MAX_GRID_TILES_MOBILE = 6;
const MAX_CAROUSEL_TILES = 8;
const MAX_SUBSCRIBED_AUDIO_TRACKS = 16;
const ACTIVE_SPEAKER_GRACE_MS = 10_000;
const QUICK_REACTIONS = ['👍', '👏', '❤️', '😂', '🎉', '🔥', '💡', '😮'] as const;

const UNIFIED_AUDIO_OPTIONS: Array<{
  id: BreakoutAudioProfile;
  label: string;
  subtitle: string;
}> = [
  { id: 'default', label: 'Default', subtitle: 'System standard mic & speaker' },
  { id: 'loudspeaker', label: 'Loudspeaker', subtitle: 'Full-volume room speaker & mic' },
  { id: 'device', label: 'Device Speaker', subtitle: 'Standard speaker or earpiece' },
  { id: 'headset', label: 'Headphones / Headset', subtitle: 'Wired or Bluetooth headset' },
];

const CAMERA_PRESET_OPTIONS: Array<{
  id: BreakoutCameraPreset;
  label: string;
  subtitle: string;
}> = [
  { id: 'front', label: 'Front', subtitle: 'Front / built-in user camera' },
  { id: 'back', label: 'Back', subtitle: 'Rear / environment camera' },
  { id: 'external', label: 'External Camera', subtitle: 'USB, HDMI, or external webcam' },
];

const HEADSET_DEVICE_REGEX =
  /\b(headset|headphone|airpods|buds|earbuds|earphone|bluetooth|hands-free|handsfree|hfp|jabra|plantronics|poly\b|bose|sony\s*wh|sony\s*wf|beats|anker|soundcore|jbl|sennheiser|hyperx|steelseries|corsair|razer|usb\s*audio|usb\s*headset|wired)\b/i;

const SPEAKER_DEVICE_REGEX =
  /\b(built-in|builtin|internal|macbook|imac|laptop|speakerphone|loudspeaker|speaker|realtek|array|microphone array)\b/i;

const formatClock = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const stripIdentitySuffix = (raw: string | undefined | null): string => {
  if (!raw) return 'Participant';
  const cleaned = String(raw)
    .replace(/^\[Speaker\]\s*/i, '')
    .replace(/\s+-\s+[a-z0-9]{4,16}$/i, '')
    .replace(/__[a-z0-9]{4,12}$/i, '')
    .trim();
  return cleaned || 'Participant';
};

const parseParticipantMeta = (p: Participant): Record<string, unknown> => {
  if (!p.metadata) return {};
  try {
    const parsed = JSON.parse(p.metadata);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const getParticipantDisplayName = (p: Participant, localFallbackName?: string): string => {
  if (p.isLocal && localFallbackName) return stripIdentitySuffix(localFallbackName);
  const attrName = p.attributes?.bp_name;
  if (typeof attrName === 'string' && attrName.trim()) {
    return stripIdentitySuffix(attrName);
  }
  const meta = parseParticipantMeta(p);
  if (typeof meta.displayName === 'string' && meta.displayName.trim()) {
    return stripIdentitySuffix(meta.displayName);
  }
  if (p.name && p.name.trim()) {
    return stripIdentitySuffix(p.name);
  }
  return stripIdentitySuffix(p.identity);
};

const getParticipantRoleLabel = (p: Participant): string | null => {
  const attrRole = (p.attributes?.bp_role || '').toLowerCase();
  const meta = parseParticipantMeta(p);
  const metaRole = typeof meta.role === 'string' ? meta.role.toLowerCase() : '';
  const role = attrRole || metaRole;
  if (role === 'instructor' || role === 'host' || meta.isHost === true) return 'Host';
  if (role === 'moderator' || role === 'cohost') return 'Moderator';
  if (role === 'breakout_manager') return 'Manager';
  if (role === 'guest_speaker' || role === 'speaker' || p.attributes?.bp_speaker === '1') {
    return 'Speaker';
  }
  return null;
};

const isParticipantPriorityRole = (p: Participant): boolean => {
  const label = getParticipantRoleLabel(p);
  return label === 'Host' || label === 'Moderator' || label === 'Manager' || label === 'Speaker';
};

const getParticipantOrientation = (
  p: Participant,
  localOrientation: BreakoutCameraOrientation,
): BreakoutCameraOrientation => {
  if (p.isLocal) return localOrientation;
  const attrOrient = p.attributes?.bp_orient;
  if (attrOrient === 'portrait' || attrOrient === 'landscape') return attrOrient;
  const meta = parseParticipantMeta(p);
  if (meta.cameraOrientation === 'portrait' || meta.cameraOrientation === 'landscape') {
    return meta.cameraOrientation;
  }
  return 'landscape';
};

const isParticipantHandRaised = (p: Participant, localHandRaised: boolean): boolean => {
  if (p.isLocal) return localHandRaised;
  return p.attributes?.bp_hand === '1';
};

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const isSameTrackRef = (
  a: TrackReferenceOrPlaceholder | undefined,
  b: TrackReferenceOrPlaceholder | undefined,
): boolean => {
  if (!a || !b) return false;
  return a.participant.identity === b.participant.identity && a.source === b.source;
};

const BreakoutStageTile: React.FC<{
  trackRef: TrackReferenceOrPlaceholder;
  localDisplayName: string;
  localOrientation: BreakoutCameraOrientation;
  localHandRaised: boolean;
  isPinned: boolean;
  isCompact?: boolean;
  onTogglePin: (trackRef: TrackReferenceOrPlaceholder) => void;
}> = ({
  trackRef,
  localDisplayName,
  localOrientation,
  localHandRaised,
  isPinned,
  isCompact = false,
  onTogglePin,
}) => {
  const { participant, source } = trackRef;
  const isScreenShare = source === Track.Source.ScreenShare;
  const cleanName = getParticipantDisplayName(participant, localDisplayName);
  const roleBadge = getParticipantRoleLabel(participant);
  const orientation = isScreenShare
    ? 'landscape'
    : getParticipantOrientation(participant, localOrientation);
  const handRaised = !isScreenShare && isParticipantHandRaised(participant, localHandRaised);
  const isSpeaking = participant.isSpeaking && !isScreenShare;
  const hasLiveVideo =
    isTrackReference(trackRef) &&
    Boolean(trackRef.publication?.track) &&
    !trackRef.publication.isMuted;

  return (
    <div
      data-bp-participant-identity={participant.identity}
      data-bp-tile-orientation={orientation}
      onClick={() => onTogglePin(trackRef)}
      className={`group relative w-full h-full min-h-[120px] rounded-xl overflow-hidden bg-slate-900 border transition-all cursor-pointer select-none flex items-center justify-center ${
        isSpeaking
          ? 'border-[#04a4ec] ring-2 ring-[#04a4ec]/70 shadow-[0_0_20px_rgba(4,164,236,0.22)]'
          : 'border-slate-800 hover:border-slate-600'
      }`}
    >
      {hasLiveVideo && isTrackReference(trackRef) ? (
        <VideoTrack
          trackRef={trackRef}
          className={`w-full h-full ${
            isScreenShare || orientation === 'portrait'
              ? 'object-contain bg-black'
              : 'object-cover'
          }`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div
            className={`${
              isCompact ? 'w-11 h-11 text-sm' : 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl'
            } rounded-full bg-gradient-to-br from-indigo-500/80 to-sky-500/80 border border-white/15 flex items-center justify-center font-bold text-white shadow-lg`}
          >
            {getInitials(cleanName)}
          </div>
          {!isCompact && (
            <div className="text-xs text-slate-400 font-medium truncate max-w-[180px]">
              {cleanName}
            </div>
          )}
        </div>
      )}

      {/* Top-left badges: Screen Share / Raised Hand */}
      <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10 pointer-events-none">
        {isScreenShare && (
          <span className="px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold flex items-center gap-1 shadow">
            <Monitor className="w-3 h-3" />
            <span>Screen</span>
          </span>
        )}
        {handRaised && (
          <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center gap-1 shadow">
            <Hand className="w-3 h-3" />
            {!isCompact && <span>Hand Raised</span>}
          </span>
        )}
      </div>

      {/* Top-right pin button on hover or pinned */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onTogglePin(trackRef);
        }}
        title={isPinned ? 'Unpin tile' : 'Pin tile'}
        aria-label={isPinned ? 'Unpin tile' : 'Pin tile'}
        className={`absolute top-2 right-2 z-10 w-7 h-7 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-slate-700/80 text-slate-200 flex items-center justify-center transition cursor-pointer ${
          isPinned ? 'opacity-100 text-indigo-300 border-indigo-500/60' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
      </button>

      {/* Bottom-left identity pill */}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 z-10 pointer-events-none">
        <div className="max-w-full inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-950/80 backdrop-blur-sm border border-white/10 text-white text-[11px] font-semibold">
          {!isScreenShare &&
            (participant.isMicrophoneEnabled ? (
              <Mic className="w-3 h-3 text-emerald-400 shrink-0" />
            ) : (
              <MicOff className="w-3 h-3 text-rose-400 shrink-0" />
            ))}
          <span className="truncate">
            {cleanName}
            {participant.isLocal ? ' (You)' : ''}
          </span>
          {roleBadge && (
            <span className="px-1.5 py-0.2 rounded bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 text-[9px] font-bold shrink-0">
              {roleBadge}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

const BreakoutRoomInner: React.FC<{
  session: ActiveBreakoutSession;
  breakoutState: BreakoutSessionState;
  isHostOrMod: boolean;
  isManager: boolean;
  managerPersistence: BreakoutManagerPersistence | null;
  displayName: string;
  effectiveRole: string;
  cameraOrientation: BreakoutCameraOrientation;
  onSelectCameraOrientation: (orientation: BreakoutCameraOrientation) => void;
  stageLayoutMode: BreakoutStageLayoutMode;
  onChangeStageLayoutMode: (mode: BreakoutStageLayoutMode) => void;
  audioOnlyMode: boolean;
  onToggleAudioOnlyMode: () => void;
  videoQualityPreference: BreakoutVideoQualityPref;
  onChangeVideoQualityPreference: (pref: BreakoutVideoQualityPref) => void;
  noiseSuppressionEnabled: boolean;
  onToggleNoiseSuppression: () => void;
  selectedAudioProfile: BreakoutAudioProfile;
  onSelectAudioProfile: (profile: BreakoutAudioProfile) => void;
  selectedCameraPreset: BreakoutCameraPreset;
  onSelectCameraPreset: (preset: BreakoutCameraPreset) => void;
  isFullscreen: boolean;
  onToggleFullscreen?: () => void;
  activeBroadcast: BreakoutBroadcastBanner | null;
  onDismissBroadcast: () => void;
  onSwitchRoom: (targetRoomId: string) => void;
  onLeaveToMain: () => void;
  onSendBroadcast?: (message: string) => Promise<void>;
  onCloseAllRooms?: () => Promise<void>;
  switchingRoomId: string | null;
  isReconnecting: boolean;
  transientDisconnectMsg: string | null;
  onManualReconnect: () => void;
}> = ({
  session,
  breakoutState,
  isHostOrMod,
  isManager,
  managerPersistence,
  displayName,
  effectiveRole,
  cameraOrientation,
  onSelectCameraOrientation,
  stageLayoutMode,
  onChangeStageLayoutMode,
  audioOnlyMode,
  onToggleAudioOnlyMode,
  videoQualityPreference,
  onChangeVideoQualityPreference,
  noiseSuppressionEnabled,
  onToggleNoiseSuppression,
  selectedAudioProfile,
  onSelectAudioProfile,
  selectedCameraPreset,
  onSelectCameraPreset,
  isFullscreen,
  onToggleFullscreen,
  activeBroadcast,
  onDismissBroadcast,
  onSwitchRoom,
  onLeaveToMain,
  onSendBroadcast,
  onCloseAllRooms,
  switchingRoomId,
  isReconnecting,
  transientDisconnectMsg,
  onManualReconnect,
}) => {
  const room = useRoomContext();
  const participants = useParticipants();

  // Media & device state: speaker ALWAYS active on enter; mic & camera muted on enter
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  // Interactive controls & drawers
  const [handRaised, setHandRaised] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const [participantSearch, setParticipantSearch] = useState('');
  const [chatMessages, setChatMessages] = useState<BreakoutChatMessage[]>(() => [
    {
      id: `sys-${session.livekitRoomName}`,
      sender: 'Breakout Room',
      senderIdentity: 'system',
      text: `Welcome to ${session.roomName}. Messages here are private to this breakout room.`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(),
      isSystem: true,
    },
  ]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatDraft, setChatDraft] = useState('');
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  // Popovers & Menus
  const [openDeviceMenu, setOpenDeviceMenu] = useState<'mic' | 'camera' | null>(null);
  const [isReactionsOpen, setIsReactionsOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isRoomSwitchOpen, setIsRoomSwitchOpen] = useState(false);
  const [showBroadcastBox, setShowBroadcastBox] = useState(false);
  const [broadcastDraft, setBroadcastDraft] = useState('');
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [closingBusy, setClosingBusy] = useState(false);

  // Connection & layout state
  const [connectionQuality, setConnectionQuality] = useState<ConnectionQuality>(
    ConnectionQuality.Good,
  );
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [pinnedTrackKey, setPinnedTrackKey] = useState<string | null>(null);
  const [gridPage, setGridPage] = useState(0);
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [joinedAtMs] = useState(() => Date.now());

  const recentSpeakerTimestampsRef = useRef<Map<string, number>>(new Map());
  const lastAutoFocusedScreenSidRef = useRef<string | null>(null);
  const chatScrollEndRef = useRef<HTMLDivElement | null>(null);
  const isChatOpenRef = useRef(isChatOpen);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const reactionsRef = useRef<HTMLDivElement | null>(null);
  const micMenuRef = useRef<HTMLDivElement | null>(null);
  const camMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    isChatOpenRef.current = isChatOpen;
  }, [isChatOpen]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onResize = () => setIsCompactViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Dismiss menus on outside click / Escape
  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (isMoreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setIsMoreMenuOpen(false);
        setIsRoomSwitchOpen(false);
      }
      if (isReactionsOpen && reactionsRef.current && !reactionsRef.current.contains(target)) {
        setIsReactionsOpen(false);
      }
      if (
        openDeviceMenu === 'mic' &&
        micMenuRef.current &&
        !micMenuRef.current.contains(target)
      ) {
        setOpenDeviceMenu(null);
      }
      if (
        openDeviceMenu === 'camera' &&
        camMenuRef.current &&
        !camMenuRef.current.contains(target)
      ) {
        setOpenDeviceMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMoreMenuOpen(false);
        setIsRoomSwitchOpen(false);
        setIsReactionsOpen(false);
        setOpenDeviceMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isMoreMenuOpen, isReactionsOpen, openDeviceMenu]);

  // Clear temporary media notice
  useEffect(() => {
    if (!mediaNotice) return;
    const t = window.setTimeout(() => setMediaNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [mediaNotice]);

  // Auto-scroll chat drawer
  useEffect(() => {
    if (isChatOpen) {
      chatScrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, isChatOpen]);

  // Unlock browser audio playback immediately & on interaction
  const unlockRoomAudio = useCallback(async () => {
    if (!room) return;
    try {
      await room.startAudio();
      setAudioPlaybackBlocked(false);
    } catch {
      setAudioPlaybackBlocked(!room.canPlaybackAudio);
    }
  }, [room]);

  useEffect(() => {
    if (!room) return;
    const onPlaybackChange = () => {
      setAudioPlaybackBlocked(!room.canPlaybackAudio);
    };
    const onConnectedOrTrack = () => {
      void room
        .startAudio()
        .then(() => setAudioPlaybackBlocked(false))
        .catch(() => setAudioPlaybackBlocked(!room.canPlaybackAudio));
    };
    room.on(RoomEvent.AudioPlaybackStatusChanged, onPlaybackChange);
    room.on(RoomEvent.Connected, onConnectedOrTrack);
    room.on(RoomEvent.TrackSubscribed, onConnectedOrTrack);
    let initTimer: number | null = null;
    if (room.state === ConnectionState.Connected) {
      initTimer = window.setTimeout(onConnectedOrTrack, 0);
    }
    return () => {
      if (initTimer !== null) window.clearTimeout(initTimer);
      room.off(RoomEvent.AudioPlaybackStatusChanged, onPlaybackChange);
      room.off(RoomEvent.Connected, onConnectedOrTrack);
      room.off(RoomEvent.TrackSubscribed, onConnectedOrTrack);
    };
  }, [room]);

  // Sync local participant attributes natively via LiveKit SFU (O(1), zero DataChannel storm)
  useEffect(() => {
    if (!room) return;
    const syncLocalAttrs = () => {
      if (room.state !== ConnectionState.Connected) return;
      const resolvedRole = isHostOrMod
        ? 'instructor'
        : isManager
          ? 'breakout_manager'
          : effectiveRole || 'student';
      void room.localParticipant
        .setAttributes({
          bp_name: stripIdentitySuffix(displayName).slice(0, 80),
          bp_role: resolvedRole,
          bp_orient: cameraOrientation,
          bp_hand: handRaised ? '1' : '0',
        })
        .catch(() => {});
    };
    syncLocalAttrs();
    room.on(RoomEvent.Connected, syncLocalAttrs);
    room.on(RoomEvent.Reconnected, syncLocalAttrs);
    return () => {
      room.off(RoomEvent.Connected, syncLocalAttrs);
      room.off(RoomEvent.Reconnected, syncLocalAttrs);
    };
  }, [room, displayName, effectiveRole, isHostOrMod, isManager, cameraOrientation, handRaised]);

  // Sync local mic/cam/screen & connection quality from LiveKit room state
  useEffect(() => {
    if (!room) return;
    const syncLocal = () => {
      setMicEnabled(room.localParticipant.isMicrophoneEnabled);
      setCamEnabled(room.localParticipant.isCameraEnabled);
      setScreenEnabled(room.localParticipant.isScreenShareEnabled);
      setConnectionQuality(room.localParticipant.connectionQuality);
    };
    syncLocal();
    const onQuality = (q: ConnectionQuality, p: Participant) => {
      if (p.isLocal) setConnectionQuality(q);
    };
    room.on(RoomEvent.LocalTrackPublished, syncLocal);
    room.on(RoomEvent.LocalTrackUnpublished, syncLocal);
    room.on(RoomEvent.TrackMuted, syncLocal);
    room.on(RoomEvent.TrackUnmuted, syncLocal);
    room.on(RoomEvent.Connected, syncLocal);
    room.on(RoomEvent.ConnectionQualityChanged, onQuality);
    return () => {
      room.off(RoomEvent.LocalTrackPublished, syncLocal);
      room.off(RoomEvent.LocalTrackUnpublished, syncLocal);
      room.off(RoomEvent.TrackMuted, syncLocal);
      room.off(RoomEvent.TrackUnmuted, syncLocal);
      room.off(RoomEvent.Connected, syncLocal);
      room.off(RoomEvent.ConnectionQualityChanged, onQuality);
    };
  }, [room]);

  // Poll lightweight RTT estimate for the Connection status section in Kebab Menu
  useEffect(() => {
    const sampleRtt = () => {
      const conn = (
        navigator as Navigator & { connection?: { rtt?: number; downlink?: number } }
      ).connection;
      if (conn && typeof conn.rtt === 'number' && conn.rtt > 0) {
        setRttMs(Math.round(conn.rtt));
      } else if (room.state === ConnectionState.Connected) {
        setRttMs(
          connectionQuality === ConnectionQuality.Excellent
            ? 38
            : connectionQuality === ConnectionQuality.Good
              ? 85
              : connectionQuality === ConnectionQuality.Poor
                ? 240
                : null,
        );
      }
    };
    sampleRtt();
    const id = window.setInterval(sampleRtt, 6000);
    return () => window.clearInterval(id);
  }, [room, connectionQuality]);

  // LiveKit DataChannel listener for in-room Chat, Reactions, and Host Media Controls
  const pushFloatingReaction = useCallback((emoji: string, sender: string) => {
    const id = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const leftPct = 14 + Math.floor(Math.random() * 72);
    setFloatingReactions((prev) => [...prev.slice(-14), { id, emoji, sender, leftPct }]);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    if (!room) return;
    const decoder = new TextDecoder();
    const onData = (payload: Uint8Array, participant?: Participant) => {
      try {
        const parsed = JSON.parse(decoder.decode(payload)) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object') return;

        if (parsed.type === 'bp-chat' && typeof parsed.text === 'string' && parsed.text.trim()) {
          const msg: BreakoutChatMessage = {
            id:
              typeof parsed.id === 'string'
                ? parsed.id
                : `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sender: stripIdentitySuffix(
              typeof parsed.sender === 'string'
                ? parsed.sender
                : participant
                  ? getParticipantDisplayName(participant)
                  : 'Participant',
            ),
            senderIdentity: participant?.identity || String(parsed.senderIdentity || ''),
            role: typeof parsed.role === 'string' ? parsed.role : undefined,
            text: parsed.text.trim().slice(0, 2000),
            time:
              typeof parsed.time === 'string'
                ? parsed.time
                : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
          };
          setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (!isChatOpenRef.current) {
            setUnreadChatCount((c) => c + 1);
          }
          return;
        }

        if (parsed.type === 'bp-reaction' && typeof parsed.emoji === 'string') {
          const sender = stripIdentitySuffix(
            typeof parsed.sender === 'string'
              ? parsed.sender
              : participant
                ? getParticipantDisplayName(participant)
                : 'Participant',
          );
          pushFloatingReaction(parsed.emoji, sender);
          return;
        }

        if (parsed.type === 'bp-host-media-control') {
          const targetId = typeof parsed.targetIdentity === 'string' ? parsed.targetIdentity : null;
          const applyAll = parsed.applyToAll === true;
          const localId = room.localParticipant.identity;
          const isTarget = applyAll ? !isHostOrMod : targetId === localId;
          if (!isTarget) return;
          if (parsed.muteAudio) {
            void room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
            setMediaNotice('A host muted your microphone.');
          }
          if (parsed.turnOffVideo) {
            void room.localParticipant.setCameraEnabled(false).catch(() => {});
            setMediaNotice('A host turned off your camera.');
          }
          return;
        }

        if (parsed.type === 'bp-lower-hand') {
          const targetId = typeof parsed.targetIdentity === 'string' ? parsed.targetIdentity : null;
          const applyAll = parsed.applyToAll === true;
          if (applyAll || targetId === room.localParticipant.identity) {
            setHandRaised(false);
          }
        }
      } catch {
        /* ignore malformed data messages */
      }
    };

    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, isHostOrMod, pushFloatingReaction]);

  // Tracks & Stage ordering (mirrors Main Call ResponsiveVideoConference)
  const rawTracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    {
      updateOnlyOn: [
        RoomEvent.ActiveSpeakersChanged,
        RoomEvent.TrackPublished,
        RoomEvent.TrackUnpublished,
        RoomEvent.TrackMuted,
        RoomEvent.TrackUnmuted,
        RoomEvent.TrackSubscribed,
        RoomEvent.TrackUnsubscribed,
        RoomEvent.ParticipantConnected,
        RoomEvent.ParticipantDisconnected,
        RoomEvent.ParticipantAttributesChanged,
      ],
      onlySubscribed: false,
    },
  );

  const tracks = useMemo(() => {
    if (rawTracks.length <= 2) return rawTracks;
    const score = (t: TrackReferenceOrPlaceholder): number => {
      if (t.source === Track.Source.ScreenShare) return 1000;
      let s = 0;
      if (t.participant.isSpeaking) s += 500;
      if (isParticipantPriorityRole(t.participant)) s += 250;
      if (t.publication && !t.publication.isMuted) s += 120;
      if (t.participant.isMicrophoneEnabled) s += 40;
      if (t.participant.isLocal) s += 20;
      return s;
    };
    return [...rawTracks].sort((a, b) => score(b) - score(a));
  }, [rawTracks]);

  const screenShareTracks = useMemo(
    () =>
      tracks
        .filter(isTrackReference)
        .filter((t) => t.publication.source === Track.Source.ScreenShare),
    [tracks],
  );

  // Auto-pin incoming screen shares just like Main Call
  useEffect(() => {
    const firstScreen = screenShareTracks[0];
    if (firstScreen && lastAutoFocusedScreenSidRef.current !== firstScreen.publication.trackSid) {
      lastAutoFocusedScreenSidRef.current = firstScreen.publication.trackSid;
      setPinnedTrackKey(`${firstScreen.participant.identity}::${firstScreen.source}`);
    } else if (!firstScreen && lastAutoFocusedScreenSidRef.current) {
      lastAutoFocusedScreenSidRef.current = null;
      setPinnedTrackKey((prev) =>
        prev && prev.endsWith(`::${Track.Source.ScreenShare}`) ? null : prev,
      );
    }
  }, [screenShareTracks]);

  const pinnedTrack = useMemo(() => {
    if (!pinnedTrackKey) return undefined;
    return tracks.find((t) => `${t.participant.identity}::${t.source}` === pinnedTrackKey);
  }, [tracks, pinnedTrackKey]);

  const activeSpeakerTrack = useMemo(() => {
    const speaking = tracks.find(
      (t) => t.source === Track.Source.Camera && t.participant.isSpeaking,
    );
    if (speaking) return speaking;
    const remoteCam = tracks.find(
      (t) => t.source === Track.Source.Camera && !t.participant.isLocal,
    );
    return remoteCam || tracks[0];
  }, [tracks]);

  const focusTrack = useMemo(() => {
    if (stageLayoutMode === 'grid') {
      return pinnedTrack?.source === Track.Source.ScreenShare ? pinnedTrack : undefined;
    }
    if (stageLayoutMode === 'spotlight') {
      return pinnedTrack || screenShareTracks[0] || activeSpeakerTrack;
    }
    return pinnedTrack;
  }, [stageLayoutMode, pinnedTrack, screenShareTracks, activeSpeakerTrack]);

  const carouselTracks = useMemo(
    () => tracks.filter((t) => !isSameTrackRef(t, focusTrack)).slice(0, MAX_CAROUSEL_TILES),
    [tracks, focusTrack],
  );

  const pageSize = isCompactViewport ? MAX_GRID_TILES_MOBILE : MAX_GRID_TILES_DESKTOP;
  const totalPages = Math.max(1, Math.ceil(tracks.length / pageSize));
  const safePage = Math.min(gridPage, totalPages - 1);
  const visibleGridTracks = useMemo(
    () => tracks.slice(safePage * pageSize, safePage * pageSize + pageSize),
    [tracks, safePage, pageSize],
  );

  // Visible remote camera identities for Selective Subscription Engine (autoSubscribe: false)
  const visibleCamIdentitiesKey = useMemo(() => {
    const ids = new Set<string>();
    if (focusTrack) {
      if (focusTrack.source === Track.Source.Camera && !focusTrack.participant.isLocal) {
        ids.add(focusTrack.participant.identity);
      }
      for (const tr of carouselTracks) {
        if (tr.source === Track.Source.Camera && !tr.participant.isLocal) {
          ids.add(tr.participant.identity);
        }
      }
    } else {
      for (const tr of visibleGridTracks) {
        if (tr.source === Track.Source.Camera && !tr.participant.isLocal) {
          ids.add(tr.participant.identity);
        }
      }
    }
    return Array.from(ids).sort().join('|');
  }, [focusTrack, carouselTracks, visibleGridTracks]);

  // Selective Subscription Engine: subscribes strictly to visible video tiles + active speakers + screen shares
  useEffect(() => {
    if (!room) return;
    let disposed = false;
    let timerId: number | null = null;

    const reconcile = () => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      const now = Date.now();

      for (const sp of room.activeSpeakers) {
        if (!sp.isLocal) recentSpeakerTimestampsRef.current.set(sp.identity, now);
      }
      for (const [id, lastAt] of recentSpeakerTimestampsRef.current.entries()) {
        if (now - lastAt > ACTIVE_SPEAKER_GRACE_MS) {
          recentSpeakerTimestampsRef.current.delete(id);
        }
      }

      const visibleCamIds = new Set(
        visibleCamIdentitiesKey ? visibleCamIdentitiesKey.split('|') : [],
      );
      const visibleCount = visibleCamIds.size;
      const desiredQuality =
        videoQualityPreference === 'low'
          ? VideoQuality.LOW
          : videoQualityPreference === 'medium'
            ? VideoQuality.MEDIUM
            : videoQualityPreference === 'high'
              ? VideoQuality.HIGH
              : visibleCount > 6
                ? VideoQuality.LOW
                : visibleCount > 2
                  ? VideoQuality.MEDIUM
                  : VideoQuality.HIGH;

      const audioCandidates: Array<{ pub: RemoteTrackPublication; priority: number }> = [];

      for (const remote of room.remoteParticipants.values()) {
        const isPriority = isParticipantPriorityRole(remote);
        const isSpeakingNow = remote.isSpeaking;
        const lastSpokeAt = recentSpeakerTimestampsRef.current.get(remote.identity) || 0;
        const recentlySpoke = lastSpokeAt > 0 && now - lastSpokeAt <= ACTIVE_SPEAKER_GRACE_MS;
        const isVisible = visibleCamIds.has(remote.identity);

        for (const pub of remote.trackPublications.values()) {
          if (
            pub.source === Track.Source.ScreenShare ||
            pub.source === Track.Source.ScreenShareAudio
          ) {
            if (!pub.isSubscribed) {
              try {
                pub.setSubscribed(true);
              } catch {
                /* ignore */
              }
            }
            if (pub.source === Track.Source.ScreenShare) {
              try {
                pub.setVideoQuality(VideoQuality.HIGH);
              } catch {
                /* ignore */
              }
            }
            continue;
          }

          if (pub.source === Track.Source.Camera) {
            const shouldSubVideo = !audioOnlyMode && isVisible && !pub.isMuted;
            if (pub.isSubscribed !== shouldSubVideo) {
              try {
                pub.setSubscribed(shouldSubVideo);
              } catch {
                /* ignore */
              }
            }
            if (shouldSubVideo) {
              const q =
                focusTrack?.participant.identity === remote.identity
                  ? videoQualityPreference === 'low'
                    ? VideoQuality.LOW
                    : VideoQuality.HIGH
                  : desiredQuality;
              try {
                pub.setVideoQuality(q);
              } catch {
                /* ignore */
              }
            }
            continue;
          }

          if (pub.source === Track.Source.Microphone) {
            let priority = 0;
            if (isSpeakingNow) priority += 1000;
            else if (recentlySpoke) priority += 700;
            if (isPriority) priority += 500;
            if (!pub.isMuted) priority += 200;
            if (isVisible) priority += 100;
            audioCandidates.push({ pub, priority });
          }
        }
      }

      if (audioCandidates.length > MAX_SUBSCRIBED_AUDIO_TRACKS) {
        audioCandidates.sort((a, b) => b.priority - a.priority);
      }
      audioCandidates.forEach((entry, idx) => {
        const shouldSub = idx < MAX_SUBSCRIBED_AUDIO_TRACKS;
        if (entry.pub.isSubscribed !== shouldSub) {
          try {
            entry.pub.setSubscribed(shouldSub);
          } catch {
            /* ignore */
          }
        }
      });
    };

    const schedule = () => {
      if (disposed || timerId !== null) return;
      timerId = window.setTimeout(() => {
        timerId = null;
        reconcile();
      }, 90);
    };

    reconcile();
    room.on(RoomEvent.Connected, schedule);
    room.on(RoomEvent.Reconnected, schedule);
    room.on(RoomEvent.ActiveSpeakersChanged, schedule);
    room.on(RoomEvent.TrackPublished, schedule);
    room.on(RoomEvent.TrackUnpublished, schedule);
    room.on(RoomEvent.TrackMuted, schedule);
    room.on(RoomEvent.TrackUnmuted, schedule);
    room.on(RoomEvent.ParticipantAttributesChanged, schedule);

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      room.off(RoomEvent.Connected, schedule);
      room.off(RoomEvent.Reconnected, schedule);
      room.off(RoomEvent.ActiveSpeakersChanged, schedule);
      room.off(RoomEvent.TrackPublished, schedule);
      room.off(RoomEvent.TrackUnpublished, schedule);
      room.off(RoomEvent.TrackMuted, schedule);
      room.off(RoomEvent.TrackUnmuted, schedule);
      room.off(RoomEvent.ParticipantAttributesChanged, schedule);
    };
  }, [room, visibleCamIdentitiesKey, focusTrack, audioOnlyMode, videoQualityPreference]);

  // Apply selected Microphone & Speaker profile to the active breakout room
  const applyAudioProfileToBreakout = useCallback(
    async (profile: BreakoutAudioProfile) => {
      onSelectAudioProfile(profile);
      setIsSpeakerMuted(false);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter((d) => d.kind === 'audioinput' && d.deviceId);
        const outputs = devices.filter((d) => d.kind === 'audiooutput' && d.deviceId);

        const pickDevice = (list: MediaDeviceInfo[]) => {
          if (profile === 'default') {
            return list.find((d) => d.deviceId === 'default') || list[0];
          }
          if (profile === 'headset') {
            return list.find((d) => HEADSET_DEVICE_REGEX.test(d.label || '')) || list[0];
          }
          return list.find((d) => SPEAKER_DEVICE_REGEX.test(d.label || '')) || list[0];
        };

        const chosenIn = pickDevice(inputs);
        const chosenOut = pickDevice(outputs);
        if (chosenIn?.deviceId) {
          await room.switchActiveDevice('audioinput', chosenIn.deviceId).catch(() => {});
        }
        if (chosenOut?.deviceId) {
          await room.switchActiveDevice('audiooutput', chosenOut.deviceId).catch(() => {});
        }
      } catch {
        /* ignore device switch errors on unsupported browsers */
      }
    },
    [room, onSelectAudioProfile],
  );

  // Apply selected Camera preset (Front / Back / External) to the active breakout room
  const applyCameraPresetToBreakout = useCallback(
    async (preset: BreakoutCameraPreset) => {
      onSelectCameraPreset(preset);
      try {
        if (preset === 'external' && navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
          const ext =
            cams.find((d) => !/integrated|built-in|facetime|front|back/i.test(d.label || '')) ||
            cams[cams.length - 1];
          if (ext?.deviceId) {
            await room.switchActiveDevice('videoinput', ext.deviceId);
          }
        } else if (camEnabled) {
          await room.localParticipant.setCameraEnabled(false);
          await room.localParticipant.setCameraEnabled(true, {
            facingMode: preset === 'back' ? 'environment' : 'user',
            resolution: VideoPresets.h540.resolution,
          });
        }
      } catch {
        setMediaNotice('Could not switch camera on this device.');
      }
    },
    [room, camEnabled, onSelectCameraPreset],
  );

  const toggleMic = async () => {
    void unlockRoomAudio();
    try {
      await room.localParticipant.setMicrophoneEnabled(!micEnabled, {
        echoCancellation: true,
        noiseSuppression: noiseSuppressionEnabled,
        autoGainControl: true,
      });
    } catch {
      setMediaNotice('Microphone permission was denied or no microphone was found.');
    }
  };

  const toggleCam = async () => {
    void unlockRoomAudio();
    try {
      await room.localParticipant.setCameraEnabled(!camEnabled, {
        facingMode: selectedCameraPreset === 'back' ? 'environment' : 'user',
        resolution: VideoPresets.h540.resolution,
      });
    } catch {
      setMediaNotice('Camera permission was denied or no camera was found.');
    }
  };

  const toggleScreenShare = async () => {
    void unlockRoomAudio();
    try {
      await room.localParticipant.setScreenShareEnabled(!screenEnabled);
    } catch {
      setMediaNotice('Screen sharing was cancelled or is not supported in this browser.');
    }
  };

  const handleToggleRaiseHand = () => {
    setHandRaised((prev) => !prev);
  };

  const handleSendReaction = useCallback(
    (emoji: string) => {
      setIsReactionsOpen(false);
      pushFloatingReaction(emoji, displayName);
      if (room.state === ConnectionState.Connected) {
        const data = new TextEncoder().encode(
          JSON.stringify({
            type: 'bp-reaction',
            emoji,
            sender: stripIdentitySuffix(displayName),
          }),
        );
        void room.localParticipant.publishData(data, { reliable: false }).catch(() => {});
      }
    },
    [room, displayName, pushFloatingReaction],
  );

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatDraft.trim();
    if (!trimmed) return;
    const msg: BreakoutChatMessage = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: stripIdentitySuffix(displayName),
      senderIdentity: room.localParticipant.identity,
      role: isHostOrMod ? 'Host' : isManager ? 'Manager' : undefined,
      text: trimmed,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now(),
    };
    setChatMessages((prev) => [...prev, msg]);
    setChatDraft('');
    if (room.state === ConnectionState.Connected) {
      const data = new TextEncoder().encode(JSON.stringify({ type: 'bp-chat', ...msg }));
      void room.localParticipant.publishData(data, { reliable: true }).catch(() => {});
    }
  };

  const sendHostMediaControl = (
    targetIdentity: string | null,
    opts: { muteAudio?: boolean; turnOffVideo?: boolean; applyToAll?: boolean },
  ) => {
    if (!isHostOrMod || room.state !== ConnectionState.Connected) return;
    const data = new TextEncoder().encode(
      JSON.stringify({
        type: 'bp-host-media-control',
        targetIdentity,
        ...opts,
      }),
    );
    void room.localParticipant
      .publishData(data, {
        reliable: true,
        destinationIdentities: !opts.applyToAll && targetIdentity ? [targetIdentity] : undefined,
      })
      .catch(() => {});
  };

  const sendLowerHandControl = (targetIdentity: string | null, applyToAll = false) => {
    if (!isHostOrMod || room.state !== ConnectionState.Connected) return;
    if (applyAllLocal(targetIdentity, applyToAll, room.localParticipant.identity)) {
      setHandRaised(false);
    }
    const data = new TextEncoder().encode(
      JSON.stringify({
        type: 'bp-lower-hand',
        targetIdentity,
        applyToAll,
      }),
    );
    void room.localParticipant
      .publishData(data, {
        reliable: true,
        destinationIdentities: !applyToAll && targetIdentity ? [targetIdentity] : undefined,
      })
      .catch(() => {});
  };

  const handleTogglePin = useCallback((tr: TrackReferenceOrPlaceholder) => {
    const key = `${tr.participant.identity}::${tr.source}`;
    setPinnedTrackKey((prev) => (prev === key ? null : key));
  }, []);

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendBroadcast || !broadcastDraft.trim()) return;
    setBroadcastBusy(true);
    try {
      await onSendBroadcast(broadcastDraft.trim());
      setBroadcastDraft('');
      setShowBroadcastBox(false);
    } finally {
      setBroadcastBusy(false);
    }
  };

  const handleCloseAllClick = async () => {
    if (!onCloseAllRooms || closingBusy) return;
    setClosingBusy(true);
    try {
      await onCloseAllRooms();
      setIsMoreMenuOpen(false);
    } finally {
      setClosingBusy(false);
    }
  };

  const canSwitchRooms = isHostOrMod || isManager;
  const isClosing = breakoutState.status === 'closing' && Boolean(breakoutState.closingEndsAt);
  const closingSecondsLeft =
    isClosing && breakoutState.closingEndsAt
      ? Math.max(0, Math.ceil((breakoutState.closingEndsAt - nowMs) / 1000))
      : null;
  const roundSecondsLeft =
    breakoutState.status === 'active' && breakoutState.roundEndsAt
      ? Math.max(0, Math.ceil((breakoutState.roundEndsAt - nowMs) / 1000))
      : null;
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - joinedAtMs) / 1000));

  const raisedHandParticipants = useMemo(
    () =>
      participants
        .filter((p) => isParticipantHandRaised(p, handRaised))
        .map((p) => ({
          identity: p.identity,
          name: getParticipantDisplayName(p, displayName),
          isLocal: p.isLocal,
        })),
    [participants, handRaised, displayName],
  );

  const sortedParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    return [...participants]
      .filter((p) => {
        if (!q) return true;
        return getParticipantDisplayName(p, displayName).toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aHand = isParticipantHandRaised(a, handRaised) ? 1 : 0;
        const bHand = isParticipantHandRaised(b, handRaised) ? 1 : 0;
        if (aHand !== bHand) return bHand - aHand;
        if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
        if (a.isSpeaking !== b.isSpeaking) return a.isSpeaking ? -1 : 1;
        return getParticipantDisplayName(a, displayName).localeCompare(
          getParticipantDisplayName(b, displayName),
        );
      });
  }, [participants, participantSearch, displayName, handRaised]);

  const gridColsClass = useMemo(() => {
    const count = visibleGridTracks.length;
    if (count <= 1) return 'grid-cols-1';
    if (count === 2) return 'grid-cols-1 sm:grid-cols-2';
    if (count <= 4) return 'grid-cols-2';
    if (count <= 6) return 'grid-cols-2 sm:grid-cols-3';
    if (count <= 9) return 'grid-cols-2 sm:grid-cols-3';
    return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
  }, [visibleGridTracks.length]);

  const qualityLabel =
    isReconnecting
      ? 'Reconnecting'
      : connectionQuality === ConnectionQuality.Excellent
        ? 'Excellent'
        : connectionQuality === ConnectionQuality.Good
          ? 'Good'
          : connectionQuality === ConnectionQuality.Poor
            ? 'Weak'
            : 'Connected';

  const qualityDotClass = isReconnecting
    ? 'bg-amber-400 animate-pulse'
    : connectionQuality === ConnectionQuality.Poor
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  const speakerVolume = selectedAudioProfile === 'device' ? 0.55 : 1;

  const renderAudioOptionIcon = (id: BreakoutAudioProfile, active: boolean) => {
    const tone = active ? 'text-indigo-300' : 'text-slate-400';
    if (id === 'headset') return <Headphones className={`w-3.5 h-3.5 shrink-0 ${tone}`} />;
    if (id === 'device') return <Volume1 className={`w-3.5 h-3.5 shrink-0 ${tone}`} />;
    return <Volume2 className={`w-3.5 h-3.5 shrink-0 ${tone}`} />;
  };

  const stageContent = (
    <div
      data-bp-camera-view={cameraOrientation}
      className="fixed inset-0 z-[10000] bg-slate-950 text-white flex flex-col overflow-hidden"
    >
      {/* Hidden audio renderer with speaker mute & profile volume */}
      <RoomAudioRenderer muted={isSpeakerMuted} volume={isSpeakerMuted ? 0 : speakerVolume} />

      {/* Main-Call-Matched Responsive Top Bar */}
      <div className="bg-slate-900/95 border-b border-slate-800 px-2.5 sm:px-3.5 min-h-[44px] py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between z-50 shrink-0 gap-1.5 sm:gap-2 relative">
        {/* Left: Fullscreen + Live indicator + Room Name + Round + Timer */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0 flex-1">
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-1 text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="text-xs sm:text-sm font-bold text-white truncate max-w-[130px] sm:max-w-[260px]">
            {session.roomName}
          </span>
          <span className="hidden xs:inline-flex items-center px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 shrink-0">
            R{session.roundNumber}
          </span>
          {session.usedDualConnection && (
            <span
              className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-[10px] font-semibold text-indigo-300 shrink-0"
              title="Main Call remains open in standby"
            >
              <Shield className="w-2.5 h-2.5" />
              <span>
                {isHostOrMod
                  ? 'Main Standby'
                  : managerPersistence === 'persistent'
                    ? 'Manager'
                    : 'Round Mgr'}
              </span>
            </span>
          )}
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-[11px] font-mono tabular-nums text-slate-200 shrink-0">
            <Clock className="w-3 h-3 text-[#04a4ec]" />
            <span>
              {roundSecondsLeft !== null
                ? formatClock(roundSecondsLeft)
                : formatClock(elapsedSeconds)}
            </span>
          </span>
        </div>

        {/* Right: Chat + Participants + Kebab Menu (clustered cleanly like Main Call) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Chat button in top control bar */}
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setIsParticipantsOpen(false);
              setIsChatOpen((prev) => {
                const next = !prev;
                if (next) setUnreadChatCount(0);
                return next;
              });
            }}
            className={`relative h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] rounded-md border transition flex items-center justify-center shrink-0 cursor-pointer ${
              isChatOpen
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Breakout Room Chat"
            aria-label="Breakout Room Chat"
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            {unreadChatCount > 0 && !isChatOpen && (
              <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full bg-indigo-500 text-white text-[9px] font-extrabold leading-tight">
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </button>

          {/* Participants count button */}
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setIsChatOpen(false);
              setIsParticipantsOpen((prev) => !prev);
            }}
            className={`h-[28px] px-1.5 sm:h-[30px] sm:px-2 rounded-md text-xs font-semibold border transition flex items-center gap-1 shrink-0 cursor-pointer ${
              isParticipantsOpen
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Participants"
            aria-label={`Participants (${participants.length})`}
          >
            <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span className="text-[10px] sm:text-[11px] font-bold tabular-nums">
              {participants.length.toLocaleString()}
            </span>
          </button>

          {/* Kebab Overflow Menu (same layout & order as Main Call) */}
          <div ref={moreMenuRef} className="relative -ml-[2px]">
            <button
              type="button"
              onClick={() => {
                setOpenDeviceMenu(null);
                setIsReactionsOpen(false);
                setIsMoreMenuOpen((prev) => !prev);
              }}
              className={`relative h-[28px] w-[22px] sm:h-[30px] sm:w-[24px] rounded-md flex items-center justify-center transition shrink-0 cursor-pointer ${
                isMoreMenuOpen ? 'text-indigo-400' : 'text-slate-300 hover:text-white'
              }`}
              title="More Options"
              aria-label="More call options"
              aria-expanded={isMoreMenuOpen}
            >
              <MoreVertical className="w-4 h-4" />
              {(isReconnecting || connectionQuality === ConnectionQuality.Poor) && (
                <span className="absolute top-1 right-0.5 w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              )}
            </button>

            {isMoreMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-[280px] sm:w-[300px] max-h-[78dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700/90 shadow-2xl p-2 z-[90] space-y-2 text-left">
                {/* 1. Connection & Quality + Noise Suppression */}
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Signal className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Connection</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                      <span className={`w-2 h-2 rounded-full ${qualityDotClass}`} />
                      <span>{qualityLabel}</span>
                      {rttMs !== null && (
                        <span className="text-[10px] text-slate-400 font-mono">{rttMs}ms</span>
                      )}
                    </div>
                  </div>

                  {/* Video Quality */}
                  <div className="grid grid-cols-4 gap-1">
                    {(['auto', 'high', 'medium', 'low'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onChangeVideoQualityPreference(q)}
                        className={`px-1.5 py-1 rounded-lg text-[10px] font-semibold capitalize transition cursor-pointer border ${
                          videoQualityPreference === q
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={onToggleAudioOnlyMode}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                        audioOnlyMode
                          ? 'bg-amber-500/20 text-amber-200 border-amber-500/50'
                          : 'bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <Radio className="w-3 h-3 shrink-0" />
                      <span>Audio-Only</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleNoiseSuppression}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                        noiseSuppressionEnabled
                          ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                          : 'bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Noise Filter</span>
                    </button>
                  </div>
                </div>

                {/* 2. Microphone & Speaker options (second from top right below Connection) */}
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2 space-y-1">
                  <div className="px-1.5 py-0.5 text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Microphone &amp; Speaker options</span>
                  </div>
                  <div className="space-y-0.5">
                    {UNIFIED_AUDIO_OPTIONS.map((opt) => {
                      const active = selectedAudioProfile === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void applyAudioProfileToBreakout(opt.id)}
                          className={`w-full px-2 py-1.5 rounded-lg text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                            active
                              ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                              : 'text-slate-200 hover:bg-slate-800 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {renderAudioOptionIcon(opt.id, active)}
                            <span className="text-[11px] font-semibold truncate">{opt.label}</span>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Breakout Rooms Switcher & View Layout right next to each other */}
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2 space-y-2">
                  {canSwitchRooms && breakoutState.rooms.length > 0 && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setIsRoomSwitchOpen((p) => !p)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          <ArrowRightLeft className="w-3.5 h-3.5 text-[#04a4ec]" />
                          <span>Switch Breakout Room</span>
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                            isRoomSwitchOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {isRoomSwitchOpen && (
                        <div className="max-h-40 overflow-y-auto space-y-1 pl-1">
                          {breakoutState.rooms.map((r) => {
                            const isCurrent = r.id === session.roomId;
                            const isSwitching = switchingRoomId === r.id;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                disabled={isCurrent || Boolean(switchingRoomId)}
                                onClick={() => {
                                  setIsRoomSwitchOpen(false);
                                  setIsMoreMenuOpen(false);
                                  onSwitchRoom(r.id);
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] flex items-center justify-between gap-2 transition cursor-pointer ${
                                  isCurrent
                                    ? 'bg-[#04a4ec]/20 text-sky-200 border border-[#04a4ec]/40 font-bold'
                                    : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 disabled:opacity-50'
                                }`}
                              >
                                <span className="truncate">{r.name}</span>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {isSwitching ? 'Moving...' : isCurrent ? 'Here' : `${r.occupantCount}`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* View Layout right next to Switch Breakout Room */}
                  <div className="space-y-1">
                    <div className="px-1 text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                      <LayoutGrid className="w-3.5 h-3.5 text-indigo-400" />
                      <span>View Layout</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'grid', label: 'Grid' },
                          { id: 'spotlight', label: 'Spotlight' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeStageLayoutMode(opt.id)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer border ${
                            stageLayoutMode === opt.id
                              ? 'bg-indigo-600 text-white border-indigo-500'
                              : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 4. Host / Moderator Room Controls */}
                {isHostOrMod && (onSendBroadcast || onCloseAllRooms) && (
                  <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2 space-y-1.5">
                    {onSendBroadcast && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          setShowBroadcastBox(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5 shrink-0" />
                        <span>Broadcast to All Rooms</span>
                      </button>
                    )}
                    {onCloseAllRooms && breakoutState.status !== 'idle' && (
                      <button
                        type="button"
                        disabled={closingBusy || isClosing}
                        onClick={() => void handleCloseAllClick()}
                        className="w-full px-2.5 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                      >
                        <PhoneOff className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isClosing
                            ? `Closing in ${closingSecondsLeft ?? 0}s...`
                            : closingBusy
                              ? 'Closing...'
                              : 'Close All Breakout Rooms'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 60-Second Closing Countdown Banner */}
      {isClosing && closingSecondsLeft !== null && (
        <div className="px-3 py-2 bg-rose-600/95 border-b border-rose-400/40 text-white flex items-center justify-center gap-2 text-xs sm:text-sm font-bold shrink-0 z-40">
          <AlertTriangle className="w-4 h-4 shrink-0 animate-pulse" />
          <span>
            Breakout rooms closing in <span className="tabular-nums">{closingSecondsLeft}s</span>{' '}
            — returning everyone to the Main Call automatically.
          </span>
        </div>
      )}

      {/* Host Broadcast Banner */}
      {activeBroadcast && (
        <div className="px-3 py-2 bg-amber-500/15 border-b border-amber-500/35 text-amber-100 flex items-center justify-between gap-3 shrink-0 z-40">
          <div className="flex items-center gap-2 min-w-0 text-xs sm:text-sm">
            <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-bold text-amber-300 shrink-0">
              {activeBroadcast.senderName}:
            </span>
            <span className="truncate sm:whitespace-normal">{activeBroadcast.message}</span>
          </div>
          <button
            type="button"
            onClick={onDismissBroadcast}
            className="p-1 rounded-md hover:bg-white/10 text-amber-200 shrink-0 cursor-pointer"
            aria-label="Dismiss broadcast"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Broadcast Composer Modal (Host / Moderator) */}
      {showBroadcastBox && isHostOrMod && onSendBroadcast && (
        <div className="px-3 py-2.5 bg-slate-900 border-b border-slate-800 shrink-0 z-40">
          <form onSubmit={handleBroadcastSubmit} className="max-w-3xl mx-auto flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
            <input
              type="text"
              value={broadcastDraft}
              onChange={(e) => setBroadcastDraft(e.target.value)}
              maxLength={400}
              placeholder="Broadcast a message to all breakout rooms..."
              className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
              autoFocus
            />
            <button
              type="submit"
              disabled={broadcastBusy || !broadcastDraft.trim()}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{broadcastBusy ? 'Sending...' : 'Send'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowBroadcastBox(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              aria-label="Cancel broadcast"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Main Video Stage + Overlays + Side Drawers */}
      <div className="flex-1 min-h-0 relative overflow-hidden bg-slate-950 flex flex-col">
        {/* Audio Autoplay Unlock Banner (Mobile / Safari guard) */}
        {audioPlaybackBlocked && !isSpeakerMuted && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30">
            <button
              type="button"
              onClick={() => void unlockRoomAudio()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-2xl border border-indigo-400/50 flex items-center gap-2 cursor-pointer animate-pulse"
            >
              <Volume2 className="w-4 h-4" />
              <span>Tap to enable room audio</span>
            </button>
          </div>
        )}

        {/* Reconnecting / Media Notice Banner */}
        {(isReconnecting || mediaNotice || transientDisconnectMsg) && (
          <div className="absolute top-3 inset-x-3 z-30 flex justify-center pointer-events-none">
            <div className="pointer-events-auto max-w-lg w-full bg-slate-900/95 backdrop-blur-md border border-amber-500/50 text-white px-3.5 py-2.5 rounded-xl shadow-2xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0 text-xs">
                {transientDisconnectMsg ? (
                  <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span className="text-slate-100 truncate sm:whitespace-normal">
                  {transientDisconnectMsg ||
                    (isReconnecting ? 'Reconnecting to breakout room...' : mediaNotice)}
                </span>
              </div>
              {transientDisconnectMsg && (
                <button
                  type="button"
                  onClick={onManualReconnect}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Raised Hands Strip (matches Main Call) */}
        {raisedHandParticipants.length > 0 && (
          <div className="absolute top-3 left-3 z-20 max-w-[75vw] sm:max-w-md pointer-events-none">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/95 text-slate-950 text-[11px] font-bold shadow-lg">
              <Hand className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {raisedHandParticipants
                  .slice(0, 3)
                  .map((p) => p.name)
                  .join(', ')}
                {raisedHandParticipants.length > 3
                  ? ` +${raisedHandParticipants.length - 3}`
                  : ''}
              </span>
            </div>
          </div>
        )}

        {/* Floating Emoji Reactions Overlay */}
        {floatingReactions.length > 0 && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-30">
            {floatingReactions.map((rx) => (
              <div
                key={rx.id}
                style={{ left: `${rx.leftPct}%` }}
                className="absolute bottom-16 flex flex-col items-center animate-bounce"
              >
                <span className="text-3xl sm:text-4xl drop-shadow-lg">{rx.emoji}</span>
                <span className="mt-0.5 px-2 py-0.5 rounded-full bg-slate-950/85 border border-white/10 text-[10px] font-semibold text-white whitespace-nowrap">
                  {rx.sender}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Audio-Only indicator pill */}
        {audioOnlyMode && (
          <div className="absolute top-3 right-3 z-20 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-semibold flex items-center gap-1.5 pointer-events-none">
            <Eye className="w-3.5 h-3.5" />
            <span>Audio-Only Saver</span>
          </div>
        )}

        {/* Stage Grid or Focus/Spotlight Layout */}
        <div className="flex-1 min-h-0 p-2 sm:p-3 flex flex-col gap-2">
          {focusTrack ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2">
              <div className="flex-1 min-h-0">
                <BreakoutStageTile
                  trackRef={focusTrack}
                  localDisplayName={displayName}
                  localOrientation={cameraOrientation}
                  localHandRaised={handRaised}
                  isPinned={
                    pinnedTrackKey === `${focusTrack.participant.identity}::${focusTrack.source}`
                  }
                  onTogglePin={handleTogglePin}
                />
              </div>
              {carouselTracks.length > 0 && (
                <div className="h-28 sm:h-32 lg:h-auto lg:w-56 shrink-0 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto pb-1 lg:pb-0">
                  {carouselTracks.map((tr) => (
                    <div
                      key={`${tr.participant.identity}-${tr.source}`}
                      className="w-36 sm:w-44 lg:w-full h-full lg:h-32 shrink-0"
                    >
                      <BreakoutStageTile
                        trackRef={tr}
                        localDisplayName={displayName}
                        localOrientation={cameraOrientation}
                        localHandRaised={handRaised}
                        isPinned={false}
                        isCompact={true}
                        onTogglePin={handleTogglePin}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className={`flex-1 min-h-0 grid ${gridColsClass} gap-2 sm:gap-3 auto-rows-fr`}>
              {visibleGridTracks.map((tr) => (
                <BreakoutStageTile
                  key={`${tr.participant.identity}-${tr.source}`}
                  trackRef={tr}
                  localDisplayName={displayName}
                  localOrientation={cameraOrientation}
                  localHandRaised={handRaised}
                  isPinned={false}
                  onTogglePin={handleTogglePin}
                />
              ))}
            </div>
          )}

          {/* Grid Pagination (when > pageSize participants) */}
          {!focusTrack && totalPages > 1 && (
            <div className="shrink-0 flex items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={safePage <= 0}
                onClick={() => setGridPage((p) => Math.max(0, p - 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="text-[11px] font-mono text-slate-400">
                Page {safePage + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setGridPage((p) => Math.min(totalPages - 1, p + 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Slide-Over Breakout Room Chat Drawer (matches Main Call) */}
        {isChatOpen && (
          <div className="absolute inset-y-0 right-0 w-80 max-w-[92vw] sm:max-w-[85vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 shadow-2xl z-40 flex flex-col">
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <MessageSquare className="w-4 h-4 text-indigo-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  Room Chat ({chatMessages.filter((m) => !m.isSystem).length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsChatOpen(false)}
                className="px-2.5 py-1 text-slate-200 hover:text-white rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold flex items-center space-x-1 transition cursor-pointer"
                aria-label="Close chat"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5 text-xs">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3 rounded-xl ${
                    msg.isSystem
                      ? 'bg-indigo-950/40 border border-indigo-500/20 text-indigo-300'
                      : msg.senderIdentity === room.localParticipant.identity
                        ? 'bg-indigo-600 text-white ml-6'
                        : 'bg-slate-800 text-slate-200 mr-6'
                  }`}
                >
                  <div className="flex justify-between items-center text-[10px] opacity-75 mb-1 gap-2">
                    <span className="font-bold truncate">{msg.sender}</span>
                    <span className="shrink-0">{msg.time}</span>
                  </div>
                  <p className="leading-relaxed break-words">{msg.text}</p>
                </div>
              ))}
              <div ref={chatScrollEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-slate-800 flex gap-2 shrink-0 bg-slate-900"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Message this breakout room..."
                className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition cursor-pointer"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* Slide-Over Participants Drawer (matches Main Call) */}
        {isParticipantsOpen && (
          <div className="absolute inset-y-0 right-0 w-80 max-w-[92vw] sm:max-w-[85vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 shadow-2xl z-40 flex flex-col">
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Users className="w-4 h-4 text-indigo-400" />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  In Room ({participants.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsParticipantsOpen(false)}
                className="px-2.5 py-1 text-slate-200 hover:text-white rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold flex items-center space-x-1 transition cursor-pointer"
                aria-label="Close participants"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            <div className="p-3 border-b border-slate-800 space-y-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={participantSearch}
                  onChange={(e) => setParticipantSearch(e.target.value)}
                  placeholder="Search participants..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-indigo-500"
                />
              </div>

              {isHostOrMod && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => sendHostMediaControl(null, { muteAudio: true, applyToAll: true })}
                    className="flex-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    Mute All
                  </button>
                  {raisedHandParticipants.length > 0 && (
                    <button
                      type="button"
                      onClick={() => sendLowerHandControl(null, true)}
                      className="flex-1 px-2 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[11px] font-semibold text-amber-200 cursor-pointer"
                    >
                      Lower Hands
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
              {sortedParticipants.map((p) => {
                const name = getParticipantDisplayName(p, displayName);
                const role = getParticipantRoleLabel(p);
                const raised = isParticipantHandRaised(p, handRaised);
                return (
                  <div
                    key={p.identity}
                    className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center text-[11px] font-bold text-indigo-200 shrink-0">
                        {getInitials(name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">
                            {name}
                            {p.isLocal ? ' (You)' : ''}
                          </span>
                          {role && (
                            <span className="px-1.5 py-0.2 rounded bg-indigo-500/25 text-indigo-200 text-[9px] font-bold shrink-0">
                              {role}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5">
                          <span>{p.isMicrophoneEnabled ? 'Mic on' : 'Muted'}</span>
                          {raised && (
                            <span className="text-amber-300 font-semibold flex items-center gap-0.5">
                              <Hand className="w-2.5 h-2.5" />
                              Hand raised
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isHostOrMod && !p.isLocal && (
                        <>
                          {p.isMicrophoneEnabled && (
                            <button
                              type="button"
                              onClick={() => sendHostMediaControl(p.identity, { muteAudio: true })}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 cursor-pointer"
                              title="Mute participant"
                            >
                              <MicOff className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {p.isCameraEnabled && (
                            <button
                              type="button"
                              onClick={() =>
                                sendHostMediaControl(p.identity, { turnOffVideo: true })
                              }
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-600/30 text-slate-300 hover:text-rose-200 cursor-pointer"
                              title="Turn off camera"
                            >
                              <VideoOff className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {raised && (
                            <button
                              type="button"
                              onClick={() => sendLowerHandControl(p.identity, false)}
                              className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 cursor-pointer"
                              title="Lower hand"
                            >
                              <Hand className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                      {(!isHostOrMod || p.isLocal) && (
                        <span className="p-1 text-slate-400">
                          {p.isMicrophoneEnabled ? (
                            <Mic className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <MicOff className="w-3.5 h-3.5 text-rose-400" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main-Call-Matched Bottom Control Bar */}
      <div className="px-2 sm:px-4 py-2.5 bg-slate-900/95 border-t border-slate-800 flex items-center justify-center gap-1.5 sm:gap-2.5 shrink-0 z-50 flex-wrap">
        {/* 1. Joined [Mic | ▾ Microphone & Speaker options | Speaker (active on enter)] */}
        <div ref={micMenuRef} className="relative inline-flex items-center">
          <button
            type="button"
            onClick={() => void toggleMic()}
            className={`h-10 px-3 sm:px-3.5 rounded-l-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              micEnabled
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-200'
            }`}
            title={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
            aria-label={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span className="hidden md:inline">{micEnabled ? 'Mute' : 'Unmute'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setIsReactionsOpen(false);
              setOpenDeviceMenu((prev) => (prev === 'mic' ? null : 'mic'));
            }}
            className={`h-10 w-6 border-y border-r-0 border-l-0 flex items-center justify-center transition cursor-pointer ${
              openDeviceMenu === 'mic'
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Microphone & Speaker options"
            aria-label="Microphone & Speaker options"
            aria-expanded={openDeviceMenu === 'mic'}
          >
            <ChevronDown
              className={`w-3 h-3 transition-transform ${
                openDeviceMenu === 'mic' ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              void unlockRoomAudio();
              setIsSpeakerMuted((prev) => !prev);
            }}
            className={`h-10 px-3 rounded-r-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              !isSpeakerMuted
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-200'
            }`}
            title={isSpeakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
            aria-label={isSpeakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
          >
            {isSpeakerMuted ? (
              <VolumeX className="w-4 h-4" />
            ) : selectedAudioProfile === 'headset' ? (
              <Headphones className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
            <span className="hidden lg:inline">{isSpeakerMuted ? 'Speaker Off' : 'Speaker'}</span>
          </button>

          {/* Shared Microphone & Speaker options popover (no redundant Mute call audio item) */}
          {openDeviceMenu === 'mic' && (
            <div className="fixed bottom-[76px] left-1/2 -translate-x-1/2 w-[min(92vw,270px)] sm:absolute sm:bottom-full sm:mb-2.5 sm:left-0 sm:translate-x-0 sm:w-64 rounded-xl bg-slate-900 border border-slate-700/90 shadow-2xl p-1.5 z-[95] text-left">
              <div className="px-2.5 py-1.5 border-b border-slate-800 flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-indigo-400" />
                <span className="text-[11px] font-semibold text-slate-300">
                  Microphone &amp; Speaker options
                </span>
              </div>
              <div className="py-1 space-y-0.5">
                {UNIFIED_AUDIO_OPTIONS.map((opt) => {
                  const active = selectedAudioProfile === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        void applyAudioProfileToBreakout(opt.id);
                        setOpenDeviceMenu(null);
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                          : 'text-slate-200 hover:bg-slate-800 border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {renderAudioOptionIcon(opt.id, active)}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold leading-tight truncate">
                            {opt.label}
                          </div>
                          <div className="text-[10px] text-slate-400 leading-tight mt-0.5 truncate">
                            {opt.subtitle}
                          </div>
                        </div>
                      </div>
                      {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 2. Joined [Camera | ▾ Camera Options + Orientation] */}
        <div ref={camMenuRef} className="relative inline-flex items-center">
          <button
            type="button"
            onClick={() => void toggleCam()}
            className={`h-10 px-3 sm:px-3.5 rounded-l-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              camEnabled
                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-200'
            }`}
            title={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'}
            aria-label={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'}
          >
            {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            <span className="hidden md:inline">{camEnabled ? 'Stop Video' : 'Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setIsReactionsOpen(false);
              setOpenDeviceMenu((prev) => (prev === 'camera' ? null : 'camera'));
            }}
            className={`h-10 w-6 rounded-r-xl border border-l-0 flex items-center justify-center transition cursor-pointer ${
              openDeviceMenu === 'camera'
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Camera Options"
            aria-label="Camera Options"
            aria-expanded={openDeviceMenu === 'camera'}
          >
            <ChevronDown
              className={`w-3 h-3 transition-transform ${
                openDeviceMenu === 'camera' ? 'rotate-180' : ''
              }`}
            />
          </button>

          {openDeviceMenu === 'camera' && (
            <div className="fixed bottom-[76px] left-1/2 -translate-x-1/2 w-[min(92vw,270px)] sm:absolute sm:bottom-full sm:mb-2.5 sm:left-0 sm:translate-x-0 sm:w-64 rounded-xl bg-slate-900 border border-slate-700/90 shadow-2xl p-1.5 z-[95] text-left">
              <div className="px-2.5 py-1.5 border-b border-slate-800 flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-indigo-400" />
                <span className="text-[11px] font-semibold text-slate-300">Camera Option</span>
              </div>
              <div className="py-1 space-y-0.5">
                {CAMERA_PRESET_OPTIONS.map((opt) => {
                  const active = selectedCameraPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        void applyCameraPresetToBreakout(opt.id);
                        setOpenDeviceMenu(null);
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                          : 'text-slate-200 hover:bg-slate-800 border border-transparent'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight truncate">
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-tight mt-0.5 truncate">
                          {opt.subtitle}
                        </div>
                      </div>
                      {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <div className="pt-1.5 mt-1 border-t border-slate-800 px-1 pb-0.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1.5 mb-1.5">
                  Camera View
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCameraOrientation('landscape');
                      setOpenDeviceMenu(null);
                    }}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                      cameraOrientation === 'landscape'
                        ? 'bg-indigo-600/25 text-white border-indigo-500/60'
                        : 'bg-slate-800/70 text-slate-300 border-transparent hover:bg-slate-800'
                    }`}
                  >
                    <RectangleHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Landscape</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCameraOrientation('portrait');
                      setOpenDeviceMenu(null);
                    }}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer border ${
                      cameraOrientation === 'portrait'
                        ? 'bg-indigo-600/25 text-white border-indigo-500/60'
                        : 'bg-slate-800/70 text-slate-300 border-transparent hover:bg-slate-800'
                    }`}
                  >
                    <RectangleVertical className="w-3.5 h-3.5 shrink-0" />
                    <span>Portrait</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Share Screen */}
        <button
          type="button"
          onClick={() => void toggleScreenShare()}
          className={`h-10 px-3 sm:px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
            screenEnabled
              ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
          }`}
          title={screenEnabled ? 'Stop Sharing' : 'Share Screen'}
          aria-label={screenEnabled ? 'Stop Sharing' : 'Share Screen'}
        >
          {screenEnabled ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
          <span className="hidden md:inline">{screenEnabled ? 'Stop Share' : 'Share'}</span>
        </button>

        {/* 4. Raise Hand */}
        <button
          type="button"
          onClick={handleToggleRaiseHand}
          className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
            handRaised
              ? 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
          }`}
          title={handRaised ? 'Lower Hand' : 'Raise Hand'}
          aria-label={handRaised ? 'Lower Hand' : 'Raise Hand'}
        >
          <Hand className="w-4 h-4" />
          <span className="hidden lg:inline">{handRaised ? 'Lower' : 'Hand'}</span>
        </button>

        {/* 5. Reactions (bottom control bar, matching Main Call) */}
        <div ref={reactionsRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setOpenDeviceMenu(null);
              setIsMoreMenuOpen(false);
              setIsReactionsOpen((prev) => !prev);
            }}
            className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              isReactionsOpen
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
            }`}
            title="Reactions"
            aria-label="Reactions"
            aria-expanded={isReactionsOpen}
          >
            <Smile className="w-4 h-4" />
            <span className="hidden lg:inline">React</span>
          </button>

          {isReactionsOpen && (
            <div className="fixed bottom-[76px] left-1/2 -translate-x-1/2 sm:absolute sm:bottom-full sm:mb-2.5 sm:left-1/2 sm:-translate-x-1/2 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl px-2 py-1.5 flex items-center gap-1 z-[95]">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleSendReaction(emoji)}
                  className="w-9 h-9 rounded-xl hover:bg-slate-800 text-xl flex items-center justify-center transition hover:scale-110 cursor-pointer"
                  aria-label={`Send ${emoji} reaction`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 6. Red Leave / Return to Main Call Button (bottom control bar, matching Main Call) */}
        <button
          type="button"
          onClick={onLeaveToMain}
          className="h-10 px-3.5 sm:px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg transition cursor-pointer"
          title="Return to Main Call"
          aria-label="Return to Main Call"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Main Call</span>
        </button>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(stageContent, document.body)
    : stageContent;
};

function applyAllLocal(targetIdentity: string | null, applyToAll: boolean, localId: string): boolean {
  return applyToAll || targetIdentity === localId;
}

export const BreakoutRoomView: React.FC<BreakoutRoomViewProps> = ({
  session,
  breakoutState,
  isHostOrMod,
  isManager,
  managerPersistence,
  displayName,
  effectiveRole = 'student',
  cameraOrientation: propCameraOrientation,
  onSelectCameraOrientation,
  stageLayoutMode: propStageLayoutMode,
  onChangeStageLayoutMode,
  audioOnlyMode: propAudioOnlyMode,
  onToggleAudioOnlyMode,
  videoQualityPreference: propVideoQualityPreference,
  onChangeVideoQualityPreference,
  noiseSuppressionEnabled: propNoiseSuppressionEnabled,
  onToggleNoiseSuppression,
  selectedAudioProfile: propSelectedAudioProfile,
  onSelectAudioProfile,
  selectedCameraPreset: propSelectedCameraPreset,
  onSelectCameraPreset,
  isFullscreen = false,
  onToggleFullscreen,
  activeBroadcast,
  onDismissBroadcast,
  onSwitchRoom,
  onLeaveToMain,
  onBreakoutRoomDeleted,
  onSendBroadcast,
  onCloseAllRooms,
  switchingRoomId,
}) => {
  const [localCameraOrientation, setLocalCameraOrientation] = useState<BreakoutCameraOrientation>(
    propCameraOrientation || 'landscape',
  );
  const [localStageLayout, setLocalStageLayout] = useState<BreakoutStageLayoutMode>(
    propStageLayoutMode || 'auto',
  );
  const [localAudioOnly, setLocalAudioOnly] = useState<boolean>(Boolean(propAudioOnlyMode));
  const [localVideoQuality, setLocalVideoQuality] = useState<BreakoutVideoQualityPref>(
    propVideoQualityPreference || 'auto',
  );
  const [localNoiseSuppression, setLocalNoiseSuppression] = useState<boolean>(
    propNoiseSuppressionEnabled !== false,
  );
  const [localAudioProfile, setLocalAudioProfile] = useState<BreakoutAudioProfile>(
    propSelectedAudioProfile || 'default',
  );
  const [localCameraPreset, setLocalCameraPreset] = useState<BreakoutCameraPreset>(
    propSelectedCameraPreset || 'front',
  );
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [transientDisconnectMsg, setTransientDisconnectMsg] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const cameraOrientation = propCameraOrientation ?? localCameraOrientation;
  const stageLayoutMode = propStageLayoutMode ?? localStageLayout;
  const audioOnlyMode = propAudioOnlyMode ?? localAudioOnly;
  const videoQualityPreference = propVideoQualityPreference ?? localVideoQuality;
  const noiseSuppressionEnabled = propNoiseSuppressionEnabled ?? localNoiseSuppression;
  const selectedAudioProfile = propSelectedAudioProfile ?? localAudioProfile;
  const selectedCameraPreset = propSelectedCameraPreset ?? localCameraPreset;

  const handleSelectCameraOrientation = useCallback(
    (o: BreakoutCameraOrientation) => {
      setLocalCameraOrientation(o);
      onSelectCameraOrientation?.(o);
    },
    [onSelectCameraOrientation],
  );
  const handleChangeStageLayout = useCallback(
    (m: BreakoutStageLayoutMode) => {
      setLocalStageLayout(m);
      onChangeStageLayoutMode?.(m);
    },
    [onChangeStageLayoutMode],
  );
  const handleToggleAudioOnly = useCallback(() => {
    setLocalAudioOnly((p) => !p);
    onToggleAudioOnlyMode?.();
  }, [onToggleAudioOnlyMode]);
  const handleChangeVideoQuality = useCallback(
    (q: BreakoutVideoQualityPref) => {
      setLocalVideoQuality(q);
      onChangeVideoQualityPreference?.(q);
    },
    [onChangeVideoQualityPreference],
  );
  const handleToggleNoiseSuppression = useCallback(() => {
    setLocalNoiseSuppression((p) => !p);
    onToggleNoiseSuppression?.();
  }, [onToggleNoiseSuppression]);
  const handleSelectAudioProfile = useCallback(
    (p: BreakoutAudioProfile) => {
      setLocalAudioProfile(p);
      onSelectAudioProfile?.(p);
    },
    [onSelectAudioProfile],
  );
  const handleSelectCameraPreset = useCallback(
    (p: BreakoutCameraPreset) => {
      setLocalCameraPreset(p);
      onSelectCameraPreset?.(p);
    },
    [onSelectCameraPreset],
  );

  // Match Main Call LiveKit Room configuration (singlePeerConnection: false, simulcast h540, dtx/red, stopMicTrackOnMute)
  const breakoutLkRoom = useMemo(
    () =>
      new Room({
        adaptiveStream: true,
        dynacast: true,
        stopLocalTrackOnUnpublish: true,
        singlePeerConnection: false,
        publishDefaults: {
          simulcast: true,
          videoEncoding: VideoPresets.h540.encoding,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          audioPreset: AudioPresets.speech,
          dtx: true,
          red: true,
          stopMicTrackOnMute: true,
        },
        videoCaptureDefaults: {
          resolution: VideoPresets.h540.resolution,
          facingMode: selectedCameraPreset === 'back' ? 'environment' : 'user',
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: noiseSuppressionEnabled,
          autoGainControl: true,
        },
      }),
    // Re-instantiate cleanly when switching breakout rooms or manually retrying
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.livekitRoomName, reconnectNonce],
  );

  const connectOptions = useMemo<RoomConnectOptions>(
    () => ({
      autoSubscribe: false,
      maxRetries: 8,
      websocketTimeout: 30000,
      peerConnectionTimeout: 30000,
    }),
    [],
  );

  // Track reconnecting state & clean disconnect on unmount/switch
  useEffect(() => {
    const onReconnecting = () => setIsReconnecting(true);
    const onReconnected = () => {
      setIsReconnecting(false);
      setTransientDisconnectMsg(null);
    };
    const onConnected = () => {
      setIsReconnecting(false);
      setTransientDisconnectMsg(null);
    };
    breakoutLkRoom.on(RoomEvent.Reconnecting, onReconnecting);
    breakoutLkRoom.on(RoomEvent.Reconnected, onReconnected);
    breakoutLkRoom.on(RoomEvent.Connected, onConnected);
    return () => {
      breakoutLkRoom.off(RoomEvent.Reconnecting, onReconnecting);
      breakoutLkRoom.off(RoomEvent.Reconnected, onReconnected);
      breakoutLkRoom.off(RoomEvent.Connected, onConnected);
      void breakoutLkRoom.disconnect(true).catch(() => {});
    };
  }, [breakoutLkRoom]);

  const handledDeletionRef = useRef(false);
  useEffect(() => {
    handledDeletionRef.current = false;
  }, [session.livekitRoomName]);

  const handleDisconnected = useCallback(
    (reason?: DisconnectReason) => {
      if (reason === DisconnectReason.ROOM_DELETED) {
        if (!handledDeletionRef.current) {
          handledDeletionRef.current = true;
          onBreakoutRoomDeleted();
        }
        return;
      }
      if (reason === DisconnectReason.CLIENT_INITIATED) {
        return;
      }
      setIsReconnecting(false);
      setTransientDisconnectMsg(
        'Connection to the breakout room dropped. Tap Retry to reconnect or return to Main Call.',
      );
    },
    [onBreakoutRoomDeleted],
  );

  const handleManualReconnect = useCallback(() => {
    setTransientDisconnectMsg(null);
    setIsReconnecting(true);
    setReconnectNonce((n) => n + 1);
  }, []);

  return (
    <LiveKitRoom
      key={`${session.livekitRoomName}-${reconnectNonce}`}
      room={breakoutLkRoom}
      token={session.token}
      serverUrl={session.wsUrl}
      connect={true}
      connectOptions={connectOptions}
      audio={false}
      video={false}
      onDisconnected={handleDisconnected}
      style={{ position: 'fixed', inset: 0, zIndex: 110 }}
    >
      <BreakoutRoomInner
        session={session}
        breakoutState={breakoutState}
        isHostOrMod={isHostOrMod}
        isManager={isManager}
        managerPersistence={managerPersistence}
        displayName={displayName}
        effectiveRole={effectiveRole}
        cameraOrientation={cameraOrientation}
        onSelectCameraOrientation={handleSelectCameraOrientation}
        stageLayoutMode={stageLayoutMode}
        onChangeStageLayoutMode={handleChangeStageLayout}
        audioOnlyMode={audioOnlyMode}
        onToggleAudioOnlyMode={handleToggleAudioOnly}
        videoQualityPreference={videoQualityPreference}
        onChangeVideoQualityPreference={handleChangeVideoQuality}
        noiseSuppressionEnabled={noiseSuppressionEnabled}
        onToggleNoiseSuppression={handleToggleNoiseSuppression}
        selectedAudioProfile={selectedAudioProfile}
        onSelectAudioProfile={handleSelectAudioProfile}
        selectedCameraPreset={selectedCameraPreset}
        onSelectCameraPreset={handleSelectCameraPreset}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        activeBroadcast={activeBroadcast}
        onDismissBroadcast={onDismissBroadcast}
        onSwitchRoom={onSwitchRoom}
        onLeaveToMain={onLeaveToMain}
        onSendBroadcast={onSendBroadcast}
        onCloseAllRooms={onCloseAllRooms}
        switchingRoomId={switchingRoomId}
        isReconnecting={isReconnecting}
        transientDisconnectMsg={transientDisconnectMsg}
        onManualReconnect={handleManualReconnect}
      />
    </LiveKitRoom>
  );
};
