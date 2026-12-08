import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  LiveKitRoom,
  VideoConference,
  useAudioPlayback,
  useRoomContext,
  useParticipants,
} from '@livekit/components-react';
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  createLocalAudioTrack,
  createLocalVideoTrack,
  LocalAudioTrack,
  LocalVideoTrack,
  RemoteParticipant,
  DisconnectReason,
  ConnectionState,
  ConnectionError,
  type TranscriptionSegment,
  type Participant,
} from 'livekit-client';
import '@livekit/components-styles';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Monitor,
  MessageSquare,
  Users,
  Hand,
  Settings,
  Send,
  Check,
  Copy,
  Volume2,
  AlertTriangle,
  RefreshCw,
  Maximize2,
  Minimize2,
  UserPlus,
  X,
  MoreVertical,
  LogOut,
  Subtitles,
  Search,
  Circle,
  Square,
  Eye,
  Languages,
  ChevronDown,
  Headphones,
  FileText,
} from 'lucide-react';
import { LiveClassRecorder, type LiveClassRecorderHandle } from './LiveClassRecorder';
import { LiveClassTranscript, type TranscriptEntry } from './LiveClassTranscript';
import {
  endLiveClassSessionApi,
  normalizeLiveRoomName,
  getShortSpeakerJoinUrl,
  getShortAttendeeJoinUrl,
  registerShortLiveLink,
} from '../../lib/liveClass';
import {
  joinWebRtcRoom,
  leaveWebRtcRoomAndCheckEmpty,
  sendWebRtcSignal,
  updateParticipantMediaState,
  endWebRtcClassroom,
  watchWebRtcRoomEnd,
  fetchPersistentRoomChat,
  postPersistentRoomChat,
  fetchPersistentRoomTranscript,
  postPersistentRoomTranscript,
  postLiveRoomCaption,
  transcribeLiveRoomAudio,
  sendHostHeartbeat,
  requestUserMediaPermission,
  WEBRTC_ICE_SERVERS,
  type PersistedRoomChatMessage,
} from '../../lib/webrtcSignaling';
import {
  TRANSLATION_LANGUAGES,
  translateLiveText,
  speakTranslatedText,
  stopTranslatedSpeech,
  warmUpTranslatedSpeech,
} from '../../lib/liveTranslation';
import { centralApiClient } from '../../lib/centralApiClient';
import { isSuperAdminUser } from '../../lib/approval';
import { useAppContext } from '../../store/AppContext';
import { useEventContext } from '../../store/EventContext';
import { useAuth } from '../../store/AuthContext';
import { getStoredGuestIdentity } from '../../lib/eventEligibility';
import type { EventWaitingParticipant } from '../../types';

interface LiveKitCallProps {
  roomName: string;
  participantName?: string;
  userRole?: string;
  isHost?: boolean;
  courseId?: string;
  courseTitle?: string;
  eventId?: string;
  eventTitle?: string;
  onClose?: () => void;
  onLeaveOnly?: () => void;
  initialVideoEnabled?: boolean;
  initialAudioEnabled?: boolean;
  isGuestSpeaker?: boolean;
  waitingParticipants?: EventWaitingParticipant[];
  onAcceptWaitingUser?: (userId: string) => Promise<void> | void;
  onRejectWaitingUser?: (userId: string) => Promise<void> | void;
  onAcceptAllWaiting?: () => Promise<void> | void;
}

const stripParticipantIdentitySuffix = (raw: string): string =>
  raw
    .replace(/^\[Speaker\]\s*/i, '')
    .replace(/\s+-\s+[a-z0-9]{4,9}$/i, '')
    .trim();

/**
 * Portals our single bottom Leave (and host-only End for All) button cleanly into
 * LiveKit's `.lk-control-bar`, guarantees `.lk-chat-header .lk-close-button` is visible
 * and labeled "Close", and strips internal random suffixes from rendered participant names
 * without altering LiveKit's blue speaking tile frame.
 */
type MicAudioPreset = 'default' | 'speaker' | 'headset';
type CameraPreset = 'front' | 'back' | 'external';

const MIC_PRESET_OPTIONS: Array<{ id: MicAudioPreset; label: string; subtitle: string }> = [
  { id: 'default', label: 'Default', subtitle: 'System standard microphone & audio' },
  { id: 'speaker', label: 'Speaker', subtitle: 'Built-in device mic & speaker' },
  { id: 'headset', label: 'Headset', subtitle: 'Wired or Bluetooth headset' },
];

const CAMERA_PRESET_OPTIONS: Array<{ id: CameraPreset; label: string; subtitle: string }> = [
  { id: 'front', label: 'Front', subtitle: 'Front / built-in user camera' },
  { id: 'back', label: 'Back', subtitle: 'Rear / environment camera' },
  { id: 'external', label: 'External Camera', subtitle: 'USB, HDMI, or external webcam' },
];

const VIRTUAL_DEVICE_REGEX =
  /\b(microsoft teams|teams audio|zoom\s*audio|zoomaudio|obs\b|virtual|blackhole|soundflower|vb-cable|cable output|cable input|voicemeeter|krisp|loopback|ndi\b|snap camera|manycam|droidcam|iriun|epoccam|mmhmm|camo|stereo mix|what u hear)\b/i;

const HEADSET_DEVICE_REGEX =
  /\b(headset|headphone|airpods|buds|earbuds|earphone|bluetooth|hands-free|handsfree|hfp|jabra|plantronics|poly\b|bose|sony\s*wh|sony\s*wf|beats|anker|soundcore|jbl|sennheiser|hyperx|steelseries|corsair|razer|usb\s*audio|usb\s*headset|wired)\b/i;

const SPEAKER_DEVICE_REGEX =
  /\b(built-in|builtin|internal|macbook|imac|laptop|speakerphone|speaker|realtek|array|microphone array)\b/i;

const FRONT_CAMERA_REGEX =
  /\b(front|user|facetime|integrated|internal|built-in|builtin|selfie|truedepth|hd webcam|laptop)\b/i;

const BACK_CAMERA_REGEX =
  /\b(back|rear|environment|world|telephoto|ultra\s*wide|triple|dual\s*back|camera2\s*0)\b/i;

const EXTERNAL_CAMERA_REGEX =
  /\b(external|usb|logitech|c920|c922|c930|brio|elgato|cam\s*link|razer\s*kiyo|anker|insta360|obsbot|sony|canon|nikon|capture|hdmi|webcam)\b/i;

const StandardizedPresetDropdown: React.FC<{
  kind: 'mic' | 'camera';
  selectedId: string;
  isOpen: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onClose: () => void;
  compact?: boolean;
}> = ({ kind, selectedId, isOpen, onToggle, onSelect, onClose, compact = false }) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const options = kind === 'mic' ? MIC_PRESET_OPTIONS : CAMERA_PRESET_OPTIONS;

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={
          compact
            ? `h-9 w-6 sm:h-10 sm:w-7 flex items-center justify-center rounded-r-lg sm:rounded-r-xl border border-l-0 transition-all cursor-pointer shrink-0 ${
                isOpen
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`
            : `lk-button !rounded-l-none !rounded-r-lg !px-1.5 !min-w-[28px] !border-l !border-slate-600/80 flex items-center justify-center cursor-pointer shrink-0 ${
                isOpen ? '!bg-indigo-600 !text-white' : ''
              }`
        }
        title={kind === 'mic' ? 'Microphone options (Default, Speaker, Headset)' : 'Camera options (Front, Back, External Camera)'}
        aria-label={kind === 'mic' ? 'Microphone options' : 'Camera options'}
        aria-expanded={isOpen}
      >
        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="fixed bottom-[76px] left-1/2 -translate-x-1/2 w-[min(92vw,270px)] sm:absolute sm:bottom-full sm:mb-2.5 sm:left-0 sm:translate-x-0 sm:w-60 rounded-xl bg-slate-900 border border-slate-700/90 shadow-2xl p-1.5 z-[99999] text-left"
        >
          <div className="px-2.5 py-1.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
              {kind === 'mic' ? (
                <>
                  <Headphones className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Microphone Option</span>
                </>
              ) : (
                <>
                  <Video className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Camera Option</span>
                </>
              )}
            </span>
          </div>
          <div className="py-1 space-y-0.5">
            {options.map((opt) => {
              const active = selectedId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(opt.id);
                    onClose();
                  }}
                  className={`w-full px-2.5 py-2 rounded-lg text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                      : 'text-slate-200 hover:bg-slate-800 border border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                    <div className="text-[10px] text-slate-400 leading-tight mt-0.5 truncate">{opt.subtitle}</div>
                  </div>
                  {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Portals Backpack controls directly into LiveKit's bottom control bar so standardized
 * Mic/Camera menus, Share Screen, Chat, Leave, and End for All stay aligned on every device.
 */
const LiveKitDomPortalController: React.FC<{
  containerRef: React.RefObject<HTMLDivElement | null>;
  onLeave: () => void;
  onEndForAll: () => void;
  canEndCallForEveryone: boolean;
  canShareScreen?: boolean;
  isScreenSharing?: boolean;
  onToggleScreenShare?: () => void;
  isChatOpen?: boolean;
  onToggleChat?: () => void;
  unreadChatCount?: number;
  selectedMicPreset: MicAudioPreset;
  selectedCameraPreset: CameraPreset;
  openDeviceMenu: 'mic' | 'camera' | null;
  onToggleDeviceMenu: (menu: 'mic' | 'camera') => void;
  onCloseDeviceMenu: () => void;
  onSelectMicPreset: (preset: MicAudioPreset) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
}> = ({
  containerRef,
  onLeave,
  onEndForAll,
  canEndCallForEveryone,
  canShareScreen = false,
  isScreenSharing = false,
  onToggleScreenShare,
  isChatOpen = false,
  onToggleChat,
  unreadChatCount = 0,
  selectedMicPreset,
  selectedCameraPreset,
  openDeviceMenu,
  onToggleDeviceMenu,
  onCloseDeviceMenu,
  onSelectMicPreset,
  onSelectCameraPreset,
}) => {
  const [controlBarTarget, setControlBarTarget] = useState<HTMLElement | null>(null);
  const [micGroupTarget, setMicGroupTarget] = useState<HTMLElement | null>(null);
  const [camGroupTarget, setCamGroupTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const syncDom = () => {
      const bar = root.querySelector('.lk-video-conference .lk-control-bar') as HTMLElement | null;
      setControlBarTarget((prev) => (prev === bar ? prev : bar));

      if (bar) {
        const micBtn = bar.querySelector('[data-lk-source="microphone"]');
        const micGroup = (micBtn?.closest('.lk-button-group') as HTMLElement | null) || null;
        setMicGroupTarget((prev) => (prev === micGroup ? prev : micGroup));

        const camBtn = bar.querySelector('[data-lk-source="camera"]');
        const camGroup = (camBtn?.closest('.lk-button-group') as HTMLElement | null) || null;
        setCamGroupTarget((prev) => (prev === camGroup ? prev : camGroup));
      } else {
        setMicGroupTarget(null);
        setCamGroupTarget(null);
      }

      // Strip internal suffix hashes from rendered participant name labels
      const nameNodes = root.querySelectorAll('.lk-participant-name');
      nameNodes.forEach((node) => {
        const current = node.textContent || '';
        const cleaned = stripParticipantIdentitySuffix(current);
        if (cleaned && cleaned !== current) {
          node.textContent = cleaned;
        }
      });
    };

    syncDom();
    const observer = new MutationObserver(syncDom);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [containerRef]);

  return (
    <>
      {micGroupTarget &&
        createPortal(
          <StandardizedPresetDropdown
            kind="mic"
            selectedId={selectedMicPreset}
            isOpen={openDeviceMenu === 'mic'}
            onToggle={() => onToggleDeviceMenu('mic')}
            onSelect={(id) => onSelectMicPreset(id as MicAudioPreset)}
            onClose={onCloseDeviceMenu}
          />,
          micGroupTarget
        )}

      {camGroupTarget &&
        createPortal(
          <StandardizedPresetDropdown
            kind="camera"
            selectedId={selectedCameraPreset}
            isOpen={openDeviceMenu === 'camera'}
            onToggle={() => onToggleDeviceMenu('camera')}
            onSelect={(id) => onSelectCameraPreset(id as CameraPreset)}
            onClose={onCloseDeviceMenu}
          />,
          camGroupTarget
        )}

      {controlBarTarget &&
        createPortal(
          <div className="flex items-center gap-1 sm:gap-1.5 ml-0.5 sm:ml-1 shrink-0" data-bp-bottom-leave="true">
            {canShareScreen && onToggleScreenShare && (
              <button
                type="button"
                onClick={onToggleScreenShare}
                className={`lk-button !border !rounded-lg !px-2 !py-1.5 sm:!px-3 sm:!py-2 text-xs font-bold flex items-center justify-center sm:space-x-1.5 cursor-pointer shrink-0 ${
                  isScreenSharing
                    ? '!bg-indigo-600 hover:!bg-indigo-500 !text-white !border-indigo-500'
                    : '!bg-slate-800 hover:!bg-slate-700 !text-white !border-slate-600'
                }`}
                title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
                aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">{isScreenSharing ? 'Stop Share' : 'Share Screen'}</span>
              </button>
            )}

            {onToggleChat && (
              <button
                type="button"
                onClick={onToggleChat}
                className={`lk-button relative !border !rounded-lg !px-2 !py-1.5 sm:!px-3 sm:!py-2 text-xs font-bold flex items-center justify-center sm:space-x-1.5 cursor-pointer shrink-0 ${
                  isChatOpen
                    ? '!bg-indigo-600 hover:!bg-indigo-500 !text-white !border-indigo-500'
                    : '!bg-slate-800 hover:!bg-slate-700 !text-white !border-slate-600'
                }`}
                title="Toggle Persistent Call Chat"
                aria-label="Toggle call chat"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Chat</span>
                {unreadChatCount > 0 && !isChatOpen && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-indigo-500 text-white text-[10px] font-extrabold leading-tight">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onLeave}
              className="lk-button !bg-slate-700 hover:!bg-slate-600 !text-white !border !border-slate-600 !rounded-lg !px-2 !py-1.5 sm:!px-3 sm:!py-2 text-xs font-bold flex items-center justify-center sm:space-x-1.5 cursor-pointer shrink-0"
              title="Leave call (call stays open for others)"
              aria-label="Leave call"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Leave</span>
            </button>

            {canEndCallForEveryone && (
              <button
                type="button"
                onClick={onEndForAll}
                className="lk-button !bg-red-600 hover:!bg-red-500 !text-white !border !border-red-500 !rounded-lg !px-2 !py-1.5 sm:!px-3 sm:!py-2 text-xs font-bold flex items-center justify-center sm:space-x-1.5 cursor-pointer shrink-0"
                title="End call for everyone permanently"
                aria-label="End call for everyone"
              >
                <PhoneOff className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">End for All</span>
              </button>
            )}
          </div>,
          controlBarTarget
        )}
    </>
  );
};

interface LiveKitSyncedProfile {
  displayName?: string;
  role?: string;
  isGuestSpeaker?: boolean;
  isGuest?: boolean;
}

const DEFAULT_LIVEKIT_CLOUD_URL = 'wss://backpack-442s1fsa.livekit.cloud';

/**
 * Real-time reactive participants drawer for the LiveKit Cloud room.
 * Displays all active participants, dynamically updating as people join and leave,
 * showing speaking state, mic/cam statuses, and role tags (Lead Instructor, Guest Speaker 🎙️, Guest, Learner).
 */
const LiveKitParticipantsPanel: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  effectiveRole: string;
  syncedProfiles: Record<string, LiveKitSyncedProfile>;
  localDisplayName: string;
  isEventCall?: boolean;
  canManageParticipants?: boolean;
  authorizedScreenSharers?: string[];
  waitingParticipants?: EventWaitingParticipant[];
  onAcceptWaitingUser?: (userId: string) => Promise<void> | void;
  onRejectWaitingUser?: (userId: string) => Promise<void> | void;
  onAcceptAllWaiting?: () => Promise<void> | void;
  onToggleScreenShareAuth?: (identity: string, allow: boolean) => void;
  onMuteParticipant?: (identity: string) => void;
  onVideoOffParticipant?: (identity: string) => void;
  onMuteAllParticipants?: () => void;
  onVideoOffAllParticipants?: () => void;
}> = ({
  isOpen,
  onClose,
  effectiveRole,
  syncedProfiles,
  localDisplayName,
  isEventCall = false,
  canManageParticipants = false,
  authorizedScreenSharers = [],
  waitingParticipants = [],
  onAcceptWaitingUser,
  onRejectWaitingUser,
  onAcceptAllWaiting,
  onToggleScreenShareAuth,
  onMuteParticipant,
  onVideoOffParticipant,
  onMuteAllParticipants,
  onVideoOffAllParticipants,
}) => {
  const participants = useParticipants();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(80);

  const prioritizedParticipants = useMemo(() => {
    if (!isOpen) return [];
    const query = searchQuery.trim().toLowerCase();
    const list = query
      ? participants.filter((p) => {
          const synced = syncedProfiles[p.identity];
          const label = `${p.name || ''} ${p.identity || ''} ${synced?.displayName || ''}`.toLowerCase();
          return label.includes(query);
        })
      : [...participants];

    return list.sort((a, b) => {
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      if (a.isSpeaking !== b.isSpeaking) return a.isSpeaking ? -1 : 1;
      if (a.isMicrophoneEnabled !== b.isMicrophoneEnabled) return a.isMicrophoneEnabled ? -1 : 1;
      if (a.isCameraEnabled !== b.isCameraEnabled) return a.isCameraEnabled ? -1 : 1;
      return 0;
    });
  }, [isOpen, participants, searchQuery, syncedProfiles]);

  if (!isOpen) return null;

  const remoteCount = Math.max(0, participants.length - 1);
  const displayedParticipants = prioritizedParticipants.slice(0, visibleLimit);
  const hasMoreParticipants = prioritizedParticipants.length > visibleLimit;

  return (
    <div className="absolute right-0 top-0 bottom-0 w-80 max-w-[85vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 z-30 flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
      <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Users className="w-4 h-4 text-indigo-400" />
          <h4 className="text-xs font-bold text-white uppercase tracking-wider">
            {isEventCall
              ? `In Event (${participants.length.toLocaleString()})`
              : `In Classroom (${participants.length.toLocaleString()})`}
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
          aria-label="Close participants"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Dedicated Waiting List Section inside Live Call (shows EVERY waiting participant) */}
      {canManageParticipants && waitingParticipants.length > 0 && (
        <div className="p-3 border-b border-slate-800 bg-amber-950/25 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              Waiting List ({waitingParticipants.length})
            </span>
            {onAcceptAllWaiting && (
              <button
                type="button"
                onClick={() => void onAcceptAllWaiting()}
                className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer transition"
              >
                Accept All ({waitingParticipants.length})
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {waitingParticipants.map((wp) => (
              <div
                key={wp.userId}
                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate text-[11px]">{wp.name}</p>
                  {wp.email && (
                    <p className="text-[9px] text-slate-400 truncate">{wp.email}</p>
                  )}
                  <p className="text-[9px] text-amber-300/90 truncate">
                    {wp.isGuestSpeaker || (wp.role as string) === 'guest_speaker'
                      ? 'Guest Speaker 🎙️'
                      : wp.role === 'student'
                      ? 'Student'
                      : wp.role === 'instructor'
                      ? 'Instructor'
                      : 'Attendee'}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onAcceptWaitingUser && (
                    <button
                      type="button"
                      onClick={() => void onAcceptWaitingUser(wp.userId)}
                      className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Accept
                    </button>
                  )}
                  {onRejectWaitingUser && (
                    <button
                      type="button"
                      onClick={() => void onRejectWaitingUser(wp.userId)}
                      className="px-1.5 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-bold cursor-pointer"
                      title="Decline"
                    >
                      &times;
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {canManageParticipants && remoteCount > 0 && (
        <div className="px-3 py-2.5 border-b border-slate-800 bg-slate-950/70 flex items-center gap-2">
          <button
            type="button"
            onClick={onMuteAllParticipants}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[11px] font-bold flex items-center justify-center space-x-1 transition cursor-pointer"
            title="Mute all participants' microphones"
          >
            <MicOff className="w-3.5 h-3.5 shrink-0" />
            <span>Mute All</span>
          </button>
          <button
            type="button"
            onClick={onVideoOffAllParticipants}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center justify-center space-x-1 transition cursor-pointer"
            title="Turn off all participants' cameras"
          >
            <VideoOff className="w-3.5 h-3.5 shrink-0" />
            <span>Videos Off</span>
          </button>
        </div>
      )}

      {participants.length > 10 && (
        <div className="px-3 pt-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(80);
              }}
              placeholder="Search participants..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {displayedParticipants.map((p) => {
          let metadata: LiveKitSyncedProfile = {};
          try {
            if (p.metadata) metadata = JSON.parse(p.metadata);
          } catch {
            /* ignore */
          }
          const synced = syncedProfiles[p.identity] || {};
          const resolvedRole = synced.role || metadata.role;

          const isSpeaker =
            Boolean(synced.isGuestSpeaker) ||
            Boolean(metadata.isGuestSpeaker) ||
            resolvedRole === 'guest_speaker' ||
            resolvedRole === 'speaker' ||
            p.identity.startsWith('[Speaker]');
          const isLead =
            resolvedRole === 'instructor' ||
            resolvedRole === 'teacher' ||
            resolvedRole === 'super_admin' ||
            (!resolvedRole && p.isLocal && effectiveRole === 'instructor');
          const isGuest =
            Boolean(synced.isGuest) ||
            Boolean(metadata.isGuest) ||
            resolvedRole === 'guest' ||
            p.identity.startsWith('guest_');

          const cleanedIdentity = (p.name || p.identity || 'Participant')
            .replace(/^\[Speaker\]\s*/i, '')
            .replace(/\s+-\s+[a-z0-9]{4,9}$/i, '');

          const nameToDisplay =
            (p.isLocal ? localDisplayName : undefined) ||
            synced.displayName ||
            metadata.displayName ||
            cleanedIdentity ||
            'Participant';

          const isAuthorizedSharer = authorizedScreenSharers.includes(p.identity);
          const participantHasDefaultShare = isSpeaker || isLead;

          return (
            <div
              key={p.sid || p.identity}
              className="p-2.5 rounded-xl border bg-slate-950/60 border-slate-800/80 hover:border-slate-700 flex items-center justify-between transition"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 relative ${
                    isSpeaker
                      ? 'bg-purple-600 text-white shadow-xs'
                      : isLead
                      ? 'bg-blue-600 text-white shadow-xs'
                      : isGuest
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-700 text-slate-200'
                  }`}
                >
                  {nameToDisplay.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-bold text-white truncate max-w-[130px]">
                      {nameToDisplay}
                    </span>
                    {p.isLocal && (
                      <span className="text-[10px] text-slate-400 font-normal">
                        (You)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center space-x-1 mt-0.5">
                    {isSpeaker ? (
                      <span className="px-1.5 py-0.2 bg-purple-500/20 text-purple-300 border border-purple-500/30 rounded text-[9px] font-extrabold uppercase tracking-wider">
                        Guest Speaker 🎙️
                      </span>
                    ) : isLead ? (
                      <span className="px-1.5 py-0.2 bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded text-[9px] font-bold">
                        {isEventCall ? 'Host' : 'Lead Instructor'}
                      </span>
                    ) : isGuest ? (
                      <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded text-[9px] font-bold">
                        Guest
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.2 bg-slate-800 text-slate-400 rounded text-[9px]">
                        {isEventCall ? 'Attendee' : 'Learner'}
                      </span>
                    )}
                    {!participantHasDefaultShare && isAuthorizedSharer && (
                      <span className="px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded text-[9px] font-bold">
                        Presenter
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-1 shrink-0">
                {canManageParticipants && !p.isLocal ? (
                  <>
                    {!participantHasDefaultShare && onToggleScreenShareAuth && (
                      <button
                        type="button"
                        onClick={() => onToggleScreenShareAuth(p.identity, !isAuthorizedSharer)}
                        title={
                          isAuthorizedSharer
                            ? `Revoke screen share permission from ${nameToDisplay}`
                            : `Allow ${nameToDisplay} to share screen`
                        }
                        className={`p-1.5 rounded-lg border transition cursor-pointer ${
                          isAuthorizedSharer
                            ? 'bg-indigo-500/25 hover:bg-red-500/20 border-indigo-500/50 hover:border-red-500/40 text-indigo-300 hover:text-red-300'
                            : 'bg-slate-900 hover:bg-indigo-500/20 border-slate-800 hover:border-indigo-500/40 text-slate-400 hover:text-indigo-300'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onMuteParticipant?.(p.identity)}
                      disabled={!p.isMicrophoneEnabled}
                      title={p.isMicrophoneEnabled ? `Mute ${nameToDisplay}` : `${nameToDisplay} is muted`}
                      className={`p-1.5 rounded-lg border transition ${
                        p.isMicrophoneEnabled
                          ? 'bg-emerald-500/10 hover:bg-red-500/20 border-emerald-500/30 hover:border-red-500/40 text-emerald-400 hover:text-red-300 cursor-pointer'
                          : 'bg-slate-900 border-slate-800 text-red-400/70 cursor-default'
                      }`}
                    >
                      {p.isMicrophoneEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onVideoOffParticipant?.(p.identity)}
                      disabled={!p.isCameraEnabled}
                      title={p.isCameraEnabled ? `Turn off ${nameToDisplay}'s camera` : `${nameToDisplay}'s camera is off`}
                      className={`p-1.5 rounded-lg border transition ${
                        p.isCameraEnabled
                          ? 'bg-emerald-500/10 hover:bg-amber-500/20 border-emerald-500/30 hover:border-amber-500/40 text-emerald-400 hover:text-amber-300 cursor-pointer'
                          : 'bg-slate-900 border-slate-800 text-slate-500 cursor-default'
                      }`}
                    >
                      {p.isCameraEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                    </button>
                  </>
                ) : (
                  <>
                    {p.isMicrophoneEnabled ? (
                      <Mic className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <MicOff className="w-3.5 h-3.5 text-red-400" />
                    )}
                    {p.isCameraEnabled ? (
                      <Video className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <VideoOff className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}

        {hasMoreParticipants && (
          <button
            type="button"
            onClick={() => setVisibleLimit((n) => n + 80)}
            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 text-xs font-bold border border-slate-700 transition cursor-pointer"
          >
            Show 80 more ({(prioritizedParticipants.length - displayedParticipants.length).toLocaleString()} remaining)
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * Trigger component rendered inside LiveKitRoom to access useParticipants()
 */
const LiveKitParticipantsTrigger: React.FC<{
  onToggleDrawer: () => void;
  isEventCall?: boolean;
}> = ({ onToggleDrawer, isEventCall = false }) => {
  const participants = useParticipants();
  return (
    <div className="flex items-center space-x-1.5">
      <button
        type="button"
        onClick={onToggleDrawer}
        className="px-2.5 py-1.5 bg-slate-800/95 hover:bg-slate-700 text-slate-200 border border-slate-700/80 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition shrink-0 cursor-pointer shadow-sm"
        title={isEventCall ? 'View Event Participants' : 'View Classroom Participants'}
      >
        <Users className="w-3.5 h-3.5 text-indigo-400" />
        <span>Participants ({participants.length})</span>
      </button>
    </div>
  );
};

/**
 * Host-Only Invite Modal supporting Attendee & Guest Speaker Links
 */
const InvitePeopleModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  attendeeJoinUrl: string;
  speakerJoinUrl: string;
  copiedAttendeeUrl: boolean;
  copiedSpeakerUrl: boolean;
  onCopyAttendee: () => void;
  onCopySpeaker: () => void;
  sessionTitle: string;
  isEventCall?: boolean;
  canInviteSpeakers?: boolean;
}> = ({
  isOpen,
  onClose,
  attendeeJoinUrl,
  speakerJoinUrl,
  copiedAttendeeUrl,
  copiedSpeakerUrl,
  onCopyAttendee,
  onCopySpeaker,
  sessionTitle,
  isEventCall = false,
  canInviteSpeakers = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200 text-left">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">
                Invite to &ldquo;{sessionTitle}&rdquo;
              </h3>
              <p className="text-xs text-slate-400">
                {canInviteSpeakers
                  ? 'Share an attendee or guest speaker invite link for this session.'
                  : 'Share the attendee invite link so others can sign up or sign in to join.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Host-Only Guest Teacher / Guest Speaker Short Link */}
        {canInviteSpeakers && (
          <div className="space-y-2 p-3.5 bg-purple-950/30 rounded-2xl border border-purple-900/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-purple-200">
                {isEventCall ? 'Guest Speaker Invite Link' : 'Guest Teacher / Speaker Link'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={speakerJoinUrl}
                className="flex-1 bg-slate-900 border border-purple-800 rounded-xl px-3 py-2 text-xs font-mono font-bold text-purple-200 outline-none"
              />
              <button
                type="button"
                onClick={onCopySpeaker}
                className="px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1 shrink-0 cursor-pointer"
              >
                {copiedSpeakerUrl ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSpeakerUrl ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Attendee Invite Short Link */}
        <div className="space-y-2 p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center">
              <Users className="w-3.5 h-3.5 mr-1.5 text-blue-400" />
              Attendee Invite Link
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Invited attendees sign up or sign in as a Student or Instructor on the event link to join.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={attendeeJoinUrl}
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-300 outline-none"
            />
            <button
              type="button"
              onClick={onCopyAttendee}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1 shrink-0 cursor-pointer"
            >
              {copiedAttendeeUrl ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAttendeeUrl ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Unlocks remote WebRTC audio playback inside mobile & strict-autoplay browsers.
 * Automatically calls `room.startAudio()` on any touch/pointer/key gesture and shows
 * a prominent tap-to-enable audio banner whenever `canPlaybackAudio` is blocked.
 */
const MobileAudioPlaybackGuard: React.FC<{
  mediaWarning: string | null;
  onDismissMediaWarning: () => void;
  isEventCall?: boolean;
}> = ({ mediaWarning, onDismissMediaWarning, isEventCall = false }) => {
  const room = useRoomContext();
  const { canPlayAudio, startAudio } = useAudioPlayback(room);
  const [unlocking, setUnlocking] = useState(false);

  const handleUnlockAudio = useCallback(async () => {
    setUnlocking(true);
    try {
      await startAudio();
      // Also resume any unmuted <audio> elements created by LiveKit in this room
      if (typeof document !== 'undefined') {
        document.querySelectorAll('audio').forEach((el) => {
          try {
            el.muted = false;
            el.volume = 1;
            const playPromise = el.play();
            if (playPromise && typeof playPromise.catch === 'function') {
              playPromise.catch(() => {});
            }
          } catch {
            // ignore
          }
        });
      }
    } catch {
      // browser may still require direct tap on the button
    } finally {
      setUnlocking(false);
    }
  }, [startAudio]);

  // Whenever a remote audio track is subscribed, ensure playback elements aren't stuck paused
  useEffect(() => {
    if (!room) return;
    const onTrackSubscribed = () => {
      if (room.canPlaybackAudio) {
        document.querySelectorAll('audio').forEach((el) => {
          el.muted = false;
          el.volume = 1;
          el.play().catch(() => {});
        });
      }
    };
    room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
    return () => {
      room.off(RoomEvent.TrackSubscribed, onTrackSubscribed);
    };
  }, [room]);

  // Unlock on first user interaction anywhere in the viewport if autoplay was blocked
  useEffect(() => {
    if (canPlayAudio) return;
    const triggerOnGesture = () => {
      handleUnlockAudio();
    };
    window.addEventListener('touchend', triggerOnGesture, { passive: true });
    window.addEventListener('pointerup', triggerOnGesture, { passive: true });
    window.addEventListener('click', triggerOnGesture, { passive: true });
    window.addEventListener('keydown', triggerOnGesture, { passive: true });
    return () => {
      window.removeEventListener('touchend', triggerOnGesture);
      window.removeEventListener('pointerup', triggerOnGesture);
      window.removeEventListener('click', triggerOnGesture);
      window.removeEventListener('keydown', triggerOnGesture);
    };
  }, [canPlayAudio, handleUnlockAudio]);

  const handleRequestDevicePermission = useCallback(
    async (kind: 'audio' | 'video') => {
      const res = await requestUserMediaPermission(
        kind === 'audio' ? { audio: true, video: false } : { audio: false, video: true }
      );
      if (res.stream) {
        res.stream.getTracks().forEach((t) => t.stop());
        try {
          if (kind === 'audio') {
            await room.localParticipant.setMicrophoneEnabled(true);
          } else {
            await room.localParticipant.setCameraEnabled(true);
          }
          onDismissMediaWarning();
        } catch {
          /* ignore */
        }
      }
    },
    [room, onDismissMediaWarning]
  );

  if (canPlayAudio && !mediaWarning) return null;

  const lowerWarning = (mediaWarning || '').toLowerCase();
  const showMicAllowBtn = lowerWarning.includes('microphone') || lowerWarning.includes('mic');
  const showCamAllowBtn = lowerWarning.includes('camera');

  return (
    <div className="absolute top-3 inset-x-3 z-40 flex flex-col items-center gap-2 pointer-events-none">
      {!canPlayAudio && (
        <button
          type="button"
          onClick={handleUnlockAudio}
          className="pointer-events-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center space-x-2 animate-bounce cursor-pointer border border-amber-300"
        >
          <Volume2 className="w-4 h-4 shrink-0" />
          <span>
            {unlocking
              ? 'Enabling Call Audio...'
              : isEventCall
              ? 'Audio Blocked by Browser — Tap Here to Hear Event'
              : 'Audio Blocked by Browser — Tap Here to Hear Class'}
          </span>
        </button>
      )}
      {mediaWarning && (
        <div className="pointer-events-auto max-w-lg bg-slate-900/95 border border-amber-500/40 text-amber-200 px-3.5 py-2 rounded-xl text-[11px] flex flex-wrap items-center justify-between gap-2.5 shadow-lg">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{mediaWarning}</span>
          </div>
          <div className="flex items-center gap-1.5 ml-auto">
            {showMicAllowBtn && (
              <button
                type="button"
                onClick={() => void handleRequestDevicePermission('audio')}
                className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] cursor-pointer"
              >
                Allow Mic
              </button>
            )}
            {showCamAllowBtn && (
              <button
                type="button"
                onClick={() => void handleRequestDevicePermission('video')}
                className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] cursor-pointer"
              >
                Allow Camera
              </button>
            )}
            <button
              type="button"
              onClick={onDismissMediaWarning}
              className="text-slate-400 hover:text-white font-bold px-1.5 cursor-pointer"
            >
              &times;
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const LIVEKIT_ROOM_STYLE: React.CSSProperties = { height: '100%', width: '100%' };

const LiveElapsedTimer: React.FC = React.memo(() => {
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
      {Math.floor(elapsedSeconds / 60)}m {elapsedSeconds % 60}s
    </span>
  );
});

LiveElapsedTimer.displayName = 'LiveElapsedTimer';

interface ChatMessage {
  id: string;
  sender: string;
  senderId?: string;
  role?: string;
  text: string;
  time: string;
  createdAt: number;
  isSystem?: boolean;
}

/**
 * Registers LiveKit Cloud room disconnect callback, immediately publishes pre-captured
 * audio & video tracks in parallel once connected (without premature track reservations),
 * unlocks speaker playback, and syncs participant metadata / room-ended events over DataChannel.
 */
const LARGE_CALL_RESERVE_THRESHOLD = 50;

const LiveKitRoomController: React.FC<{
  initialAudioEnabled: boolean;
  initialVideoEnabled: boolean;
  preCapturedAudioTrackRef: React.MutableRefObject<LocalAudioTrack | null>;
  preCapturedVideoTrackRef: React.MutableRefObject<LocalVideoTrack | null>;
  preCaptureAudioPromiseRef: React.MutableRefObject<Promise<LocalAudioTrack | null> | null>;
  preCaptureVideoPromiseRef: React.MutableRefObject<Promise<LocalVideoTrack | null> | null>;
  disconnectRef: React.MutableRefObject<(() => void) | null>;
  localProfile: LiveKitSyncedProfile;
  canManageParticipants: boolean;
  isSpeakerRole: boolean;
  canShareScreen: boolean;
  authorizedScreenSharers: string[];
  onProfileReceived: (identity: string, profile: LiveKitSyncedProfile) => void;
  onScreenShareAuthReceived?: (payload: {
    authorizedIds?: string[];
    targetIdentity?: string | null;
    allowed?: boolean;
  }) => void;
  onCaptionReceived?: (caption: {
    id?: string;
    identity: string;
    speaker: string;
    role: string;
    text: string;
    isFinal: boolean;
    timestamp: string;
    fromLiveKitStt?: boolean;
  }) => void;
  onChatReceived?: (msg: ChatMessage) => void;
  onRoomEndedSignal: () => void;
  onMediaWarning: (warning: string) => void;
  onLocalMediaStateChange?: (state: { isMuted: boolean; isVideoOff: boolean; isScreenSharing?: boolean }) => void;
}> = ({
  initialAudioEnabled,
  initialVideoEnabled,
  preCapturedAudioTrackRef,
  preCapturedVideoTrackRef,
  preCaptureAudioPromiseRef,
  preCaptureVideoPromiseRef,
  disconnectRef,
  localProfile,
  canManageParticipants,
  isSpeakerRole,
  canShareScreen,
  authorizedScreenSharers,
  onProfileReceived,
  onScreenShareAuthReceived,
  onCaptionReceived,
  onChatReceived,
  onRoomEndedSignal,
  onMediaWarning,
  onLocalMediaStateChange,
}) => {
  const room = useRoomContext();
  const hasPublishedAudioRef = useRef(false);
  const hasPublishedVideoRef = useRef(false);
  const isPublishingInitialRef = useRef(false);
  const hasAppliedLargeCallReserveRef = useRef(false);
  const onProfileReceivedRef = useRef(onProfileReceived);
  const onScreenShareAuthReceivedRef = useRef(onScreenShareAuthReceived);
  const onCaptionReceivedRef = useRef(onCaptionReceived);
  const onChatReceivedRef = useRef(onChatReceived);
  const onRoomEndedSignalRef = useRef(onRoomEndedSignal);
  const onMediaWarningRef = useRef(onMediaWarning);
  const onLocalMediaStateChangeRef = useRef(onLocalMediaStateChange);
  const localProfileRef = useRef(localProfile);
  const canManageParticipantsRef = useRef(canManageParticipants);
  const isSpeakerRoleRef = useRef(isSpeakerRole);
  const canShareScreenRef = useRef(canShareScreen);
  const authorizedScreenSharersRef = useRef(authorizedScreenSharers);

  useEffect(() => {
    onProfileReceivedRef.current = onProfileReceived;
    onScreenShareAuthReceivedRef.current = onScreenShareAuthReceived;
    onCaptionReceivedRef.current = onCaptionReceived;
    onChatReceivedRef.current = onChatReceived;
    onRoomEndedSignalRef.current = onRoomEndedSignal;
    onMediaWarningRef.current = onMediaWarning;
    onLocalMediaStateChangeRef.current = onLocalMediaStateChange;
    localProfileRef.current = localProfile;
    canManageParticipantsRef.current = canManageParticipants;
    isSpeakerRoleRef.current = isSpeakerRole;
    canShareScreenRef.current = canShareScreen;
    authorizedScreenSharersRef.current = authorizedScreenSharers;
  }, [
    onProfileReceived,
    onScreenShareAuthReceived,
    onCaptionReceived,
    onChatReceived,
    onRoomEndedSignal,
    onMediaWarning,
    onLocalMediaStateChange,
    localProfile,
    canManageParticipants,
    isSpeakerRole,
    canShareScreen,
    authorizedScreenSharers,
  ]);

  useEffect(() => {
    if (!canShareScreen && room.state === ConnectionState.Connected && room.localParticipant.isScreenShareEnabled) {
      room.localParticipant
        .setScreenShareEnabled(false)
        .then(() => {
          onLocalMediaStateChangeRef.current?.({
            isMuted: !room.localParticipant.isMicrophoneEnabled,
            isVideoOff: !room.localParticipant.isCameraEnabled,
            isScreenSharing: false,
          });
        })
        .catch(() => {});
    }
  }, [canShareScreen, room]);

  useEffect(() => {
    disconnectRef.current = () => {
      if (room.state !== ConnectionState.Disconnected) {
        room.disconnect().catch(() => {});
      }
    };
    return () => {
      if (disconnectRef.current) {
        disconnectRef.current = null;
      }
    };
  }, [room, disconnectRef]);

  useEffect(() => {
    if (!room) return;
    let disposed = false;

    const unlockAudioElements = () => {
      room.startAudio().catch(() => {});
      if (typeof document !== 'undefined') {
        document.querySelectorAll('audio').forEach((el) => {
          try {
            el.muted = false;
            el.volume = 1;
            const playPromise = el.play();
            if (playPromise && typeof playPromise.catch === 'function') {
              playPromise.catch(() => {});
            }
          } catch {
            /* ignore */
          }
        });
      }
    };

    const broadcastLocalProfile = () => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      try {
        const payload = JSON.stringify({
          kind: 'bp-profile',
          identity: room.localParticipant.identity,
          ...localProfileRef.current,
        });
        room.localParticipant
          .publishData(new TextEncoder().encode(payload), { reliable: true })
          .catch(() => {});
      } catch {
        /* ignore */
      }
    };

    const acquireInitialAudioTrack = async (): Promise<LocalAudioTrack | null> => {
      const existingCached = preCapturedAudioTrackRef.current;
      if (existingCached && existingCached.mediaStreamTrack?.readyState === 'live') {
        preCapturedAudioTrackRef.current = null;
        return existingCached;
      }
      if (preCaptureAudioPromiseRef.current) {
        try {
          const awaited = await preCaptureAudioPromiseRef.current;
          preCapturedAudioTrackRef.current = null;
          if (awaited && awaited.mediaStreamTrack?.readyState === 'live') {
            return awaited;
          }
        } catch {
          /* fallback below */
        }
      }
      if (disposed || room.state !== ConnectionState.Connected) return null;
      return createLocalAudioTrack({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
    };

    const acquireInitialVideoTrack = async (): Promise<LocalVideoTrack | null> => {
      const existingCached = preCapturedVideoTrackRef.current;
      if (existingCached && existingCached.mediaStreamTrack?.readyState === 'live') {
        preCapturedVideoTrackRef.current = null;
        return existingCached;
      }
      if (preCaptureVideoPromiseRef.current) {
        try {
          const awaited = await preCaptureVideoPromiseRef.current;
          preCapturedVideoTrackRef.current = null;
          if (awaited && awaited.mediaStreamTrack?.readyState === 'live') {
            return awaited;
          }
        } catch {
          /* fallback below */
        }
      }
      if (disposed || room.state !== ConnectionState.Connected) return null;
      return createLocalVideoTrack({
        resolution: VideoPresets.h540.resolution,
      });
    };

    const publishInitialAudio = async () => {
      if (
        disposed ||
        room.state !== ConnectionState.Connected ||
        initialAudioEnabled === false ||
        hasPublishedAudioRef.current
      ) {
        return;
      }
      hasPublishedAudioRef.current = true;
      const existingMic = room.localParticipant.getTrackPublication(Track.Source.Microphone);
      if (room.localParticipant.isMicrophoneEnabled || existingMic) {
        return;
      }

      let track: LocalAudioTrack | null;
      try {
        track = await acquireInitialAudioTrack();
      } catch {
        onMediaWarningRef.current(
          'Microphone access was unavailable. Tap the mic button to speak.'
        );
        return;
      }
      if (!track || track.mediaStreamTrack?.readyState !== 'live') {
        track?.stop();
        return;
      }
      if (disposed || room.state !== ConnectionState.Connected) {
        track.stop();
        return;
      }
      track.source = Track.Source.Microphone;
      try {
        await room.localParticipant.publishTrack(track, {
          source: Track.Source.Microphone,
        });
      } catch (err) {
        track.stop();
        if (!disposed && room.state === ConnectionState.Connected && !(err instanceof ConnectionError)) {
          onMediaWarningRef.current(
            'Microphone access was unavailable. Tap the mic button to speak.'
          );
        }
      }
    };

    const publishInitialVideo = async () => {
      if (
        disposed ||
        room.state !== ConnectionState.Connected ||
        initialVideoEnabled === false ||
        hasPublishedVideoRef.current
      ) {
        return;
      }
      hasPublishedVideoRef.current = true;
      const existingCam = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (room.localParticipant.isCameraEnabled || existingCam) {
        return;
      }

      let track: LocalVideoTrack | null;
      try {
        track = await acquireInitialVideoTrack();
      } catch {
        onMediaWarningRef.current(
          'Camera was not detected or was blocked. Your microphone remains active.'
        );
        return;
      }
      if (!track || track.mediaStreamTrack?.readyState !== 'live') {
        track?.stop();
        return;
      }
      if (disposed || room.state !== ConnectionState.Connected) {
        track.stop();
        return;
      }
      track.source = Track.Source.Camera;
      try {
        await room.localParticipant.publishTrack(track, {
          source: Track.Source.Camera,
        });
      } catch (err) {
        track.stop();
        if (!disposed && room.state === ConnectionState.Connected && !(err instanceof ConnectionError)) {
          onMediaWarningRef.current(
            'Camera was not detected or was blocked. Your microphone remains active.'
          );
        }
      }
    };

    const applyLargeCallReserveIfNeeded = () => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      const totalParticipants = room.remoteParticipants.size + 1;
      if (
        totalParticipants >= LARGE_CALL_RESERVE_THRESHOLD &&
        !canManageParticipantsRef.current &&
        !isSpeakerRoleRef.current &&
        !hasAppliedLargeCallReserveRef.current
      ) {
        hasAppliedLargeCallReserveRef.current = true;
        room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        room.localParticipant.setCameraEnabled(false).catch(() => {});
        onMediaWarningRef.current(
          'Large call mode active: your microphone and camera are turned off by default. You can turn them back on anytime.'
        );
      }
    };

    const publishInitialTracks = async () => {
      if (disposed || room.state !== ConnectionState.Connected || isPublishingInitialRef.current) {
        return;
      }
      isPublishingInitialRef.current = true;
      try {
        const totalParticipants = room.remoteParticipants.size + 1;
        if (
          totalParticipants >= LARGE_CALL_RESERVE_THRESHOLD &&
          !canManageParticipantsRef.current &&
          !isSpeakerRoleRef.current
        ) {
          hasAppliedLargeCallReserveRef.current = true;
          hasPublishedAudioRef.current = true;
          hasPublishedVideoRef.current = true;
          // Release any pre-warmed mic/cam hardware immediately when reserving off
          if (preCapturedAudioTrackRef.current) {
            preCapturedAudioTrackRef.current.stop();
            preCapturedAudioTrackRef.current = null;
          }
          if (preCapturedVideoTrackRef.current) {
            preCapturedVideoTrackRef.current.stop();
            preCapturedVideoTrackRef.current = null;
          }
          preCaptureAudioPromiseRef.current?.then((t) => t?.stop()).catch(() => {});
          preCaptureVideoPromiseRef.current?.then((t) => t?.stop()).catch(() => {});
          preCaptureAudioPromiseRef.current = null;
          preCaptureVideoPromiseRef.current = null;
          onMediaWarningRef.current(
            'Large call mode active: your microphone and camera start off by default. Turn them on anytime using the buttons below.'
          );
          return;
        }
        await Promise.allSettled([publishInitialAudio(), publishInitialVideo()]);
      } finally {
        isPublishingInitialRef.current = false;
      }
    };

    const syncLocalMediaState = () => {
      if (disposed) return;
      onLocalMediaStateChangeRef.current?.({
        isMuted: !room.localParticipant.isMicrophoneEnabled,
        isVideoOff: !room.localParticipant.isCameraEnabled,
        isScreenSharing: room.localParticipant.isScreenShareEnabled,
      });
    };

    const handleConnected = () => {
      void publishInitialTracks().then(syncLocalMediaState);
      if (initialAudioEnabled === false && initialVideoEnabled === false) {
        syncLocalMediaState();
      }
      unlockAudioElements();
      broadcastLocalProfile();
    };

    const handleParticipantConnected = () => {
      if (room.remoteParticipants.size < LARGE_CALL_RESERVE_THRESHOLD) {
        broadcastLocalProfile();
      }
      if (
        canManageParticipantsRef.current &&
        authorizedScreenSharersRef.current.length > 0 &&
        room.state === ConnectionState.Connected
      ) {
        try {
          const authPacket = JSON.stringify({
            kind: 'bp-screenshare-auth',
            authorizedIds: authorizedScreenSharersRef.current,
          });
          room.localParticipant
            .publishData(new TextEncoder().encode(authPacket), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      }
      applyLargeCallReserveIfNeeded();
    };

    const handleTrackSubscribed = () => {
      unlockAudioElements();
    };

    const handleLocalMediaEvent = (_pub?: unknown, participant?: unknown) => {
      if (participant && participant !== room.localParticipant) {
        return;
      }
      if (!canShareScreenRef.current && room.localParticipant.isScreenShareEnabled) {
        room.localParticipant.setScreenShareEnabled(false).then(syncLocalMediaState).catch(() => {});
      }
      syncLocalMediaState();
    };

    const handleTranscriptionReceived = (
      segments: TranscriptionSegment[],
      participant?: Participant
    ) => {
      if (disposed || !Array.isArray(segments) || segments.length === 0) return;
      const pIdentity = participant?.identity || 'livekit_stt';
      let metadata: LiveKitSyncedProfile = {};
      try {
        if (participant?.metadata) {
          metadata = JSON.parse(participant.metadata);
        }
      } catch {
        /* ignore */
      }
      const speakerName =
        metadata.displayName ||
        stripParticipantIdentitySuffix(participant?.name || participant?.identity || 'Speaker') ||
        'Speaker';
      const speakerRole =
        metadata.isGuestSpeaker || metadata.role === 'guest_speaker' || metadata.role === 'speaker'
          ? 'Guest Speaker'
          : metadata.role === 'instructor' || metadata.role === 'super_admin'
          ? 'Host / Instructor'
          : 'Participant';
      const ts = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      for (const seg of segments) {
        const segText = String(seg.text || '').trim();
        if (!segText) continue;
        onCaptionReceivedRef.current?.({
          id: seg.id ? `lkstt_${seg.id}` : undefined,
          identity: pIdentity,
          speaker: speakerName,
          role: speakerRole,
          text: segText,
          isFinal: Boolean(seg.final),
          timestamp: ts,
          fromLiveKitStt: true,
        });
      }
    };

    const handleDataReceived = (payloadBytes: Uint8Array, participant?: RemoteParticipant) => {
      try {
        const text = new TextDecoder().decode(payloadBytes);
        const parsed = JSON.parse(text) as {
          kind?: string;
          id?: string;
          identity?: string;
          targetIdentity?: string | null;
          allowed?: boolean;
          authorizedIds?: string[];
          applyToAll?: boolean;
          muteAudio?: boolean;
          turnOffVideo?: boolean;
          displayName?: string;
          sender?: string;
          senderId?: string;
          speaker?: string;
          role?: string;
          text?: string;
          message?: string;
          time?: string;
          createdAt?: number;
          isFinal?: boolean;
          timestamp?: string;
          isGuestSpeaker?: boolean;
          isGuest?: boolean;
        };
        if (parsed.kind === 'bp-room-ended') {
          onRoomEndedSignalRef.current();
          return;
        }
        if (parsed.kind === 'bp-screenshare-auth') {
          onScreenShareAuthReceivedRef.current?.({
            authorizedIds: Array.isArray(parsed.authorizedIds) ? parsed.authorizedIds : undefined,
            targetIdentity: parsed.targetIdentity ?? null,
            allowed: typeof parsed.allowed === 'boolean' ? parsed.allowed : undefined,
          });
          return;
        }
        if (parsed.kind === 'bp-host-media-control') {
          if (
            !canManageParticipantsRef.current &&
            (parsed.applyToAll || parsed.targetIdentity === room.localParticipant.identity)
          ) {
            if (parsed.muteAudio) {
              room.localParticipant.setMicrophoneEnabled(false).then(syncLocalMediaState).catch(() => {});
            }
            if (parsed.turnOffVideo) {
              room.localParticipant.setCameraEnabled(false).then(syncLocalMediaState).catch(() => {});
            }
            if (parsed.muteAudio && parsed.turnOffVideo) {
              onMediaWarningRef.current(
                'The host muted your microphone and turned off your camera. You can turn them back on anytime.'
              );
            } else if (parsed.muteAudio) {
              onMediaWarningRef.current(
                'The host muted your microphone. You can turn it back on anytime.'
              );
            } else if (parsed.turnOffVideo) {
              onMediaWarningRef.current(
                'The host turned off your camera. You can turn it back on anytime.'
              );
            }
          }
          return;
        }
        if (parsed.kind === 'bp-chat' && parsed.text) {
          const createdAt = Number(parsed.createdAt || Date.now());
          onChatReceivedRef.current?.({
            id: parsed.id || `lkchat_${createdAt}_${Math.random().toString(36).slice(2, 6)}`,
            sender:
              parsed.sender ||
              stripParticipantIdentitySuffix(participant?.name || participant?.identity || 'Participant') ||
              'Participant',
            senderId: parsed.senderId || participant?.identity,
            role: parsed.role,
            text: parsed.text,
            time:
              parsed.time ||
              new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            createdAt,
          });
          return;
        }
        if (parsed.kind === 'bp-caption' && parsed.text) {
          onCaptionReceivedRef.current?.({
            id: parsed.id,
            identity: parsed.identity || participant?.identity || '',
            speaker:
              parsed.speaker ||
              stripParticipantIdentitySuffix(participant?.name || participant?.identity || 'Speaker') ||
              'Speaker',
            role: parsed.role || 'Participant',
            text: parsed.text,
            isFinal: Boolean(parsed.isFinal),
            timestamp:
              parsed.timestamp ||
              new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          });
          return;
        }
        if (parsed.kind === 'bp-profile') {
          const id = parsed.identity || participant?.identity;
          if (id) {
            onProfileReceivedRef.current(id, {
              displayName: parsed.displayName,
              role: parsed.role,
              isGuestSpeaker: parsed.isGuestSpeaker,
              isGuest: parsed.isGuest,
            });
          }
        }
      } catch {
        /* ignore non-JSON data packets */
      }
    };

    room.on(RoomEvent.Connected, handleConnected);
    room.on(RoomEvent.ParticipantConnected, handleParticipantConnected);
    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    room.on(RoomEvent.DataReceived, handleDataReceived);
    room.on(RoomEvent.TranscriptionReceived, handleTranscriptionReceived);
    room.on(RoomEvent.TrackMuted, handleLocalMediaEvent);
    room.on(RoomEvent.TrackUnmuted, handleLocalMediaEvent);
    room.on(RoomEvent.LocalTrackPublished, handleLocalMediaEvent);
    room.on(RoomEvent.LocalTrackUnpublished, handleLocalMediaEvent);

    if (room.state === ConnectionState.Connected) {
      handleConnected();
    }

    return () => {
      disposed = true;
      room.off(RoomEvent.Connected, handleConnected);
      room.off(RoomEvent.ParticipantConnected, handleParticipantConnected);
      room.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
      room.off(RoomEvent.DataReceived, handleDataReceived);
      room.off(RoomEvent.TranscriptionReceived, handleTranscriptionReceived);
      room.off(RoomEvent.TrackMuted, handleLocalMediaEvent);
      room.off(RoomEvent.TrackUnmuted, handleLocalMediaEvent);
      room.off(RoomEvent.LocalTrackPublished, handleLocalMediaEvent);
      room.off(RoomEvent.LocalTrackUnpublished, handleLocalMediaEvent);
    };
  }, [
    room,
    initialAudioEnabled,
    initialVideoEnabled,
    preCapturedAudioTrackRef,
    preCapturedVideoTrackRef,
    preCaptureAudioPromiseRef,
    preCaptureVideoPromiseRef,
  ]);

  return null;
};

/**
 * Dedicated audio-only player for a single remote WebRTC peer.
 * Keeps a single stable audio-only MediaStream and audioElement.srcObject so mobile browsers
 * do not suffer AbortError / autoplay resets when video or metadata tracks renegotiate.
 */
const RemoteAudioItem: React.FC<{
  stream: MediaStream;
  trackVersion?: number;
  onAudioBlocked?: () => void;
  onAudioUnlocked?: () => void;
}> = ({ stream, trackVersion = 0, onAudioBlocked, onAudioUnlocked }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioOnlyStreamRef = useRef<MediaStream | null>(null);
  const syncAudioTracksRef = useRef<(() => void) | null>(null);
  const onBlockedRef = useRef(onAudioBlocked);
  const onUnlockedRef = useRef(onAudioUnlocked);

  useEffect(() => {
    onBlockedRef.current = onAudioBlocked;
    onUnlockedRef.current = onAudioUnlocked;
  }, [onAudioBlocked, onAudioUnlocked]);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !stream) return;

    if (!audioOnlyStreamRef.current) {
      audioOnlyStreamRef.current = new MediaStream();
    }
    const audioOnlyStream = audioOnlyStreamRef.current;

    const tryPlay = () => {
      audioEl.muted = false;
      audioEl.volume = 1;
      if (audioOnlyStream.getAudioTracks().length === 0) return;
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            onUnlockedRef.current?.();
          })
          .catch((err) => {
            if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
              onBlockedRef.current?.();
            }
          });
      }
    };

    const syncAudioTracks = () => {
      const incoming = stream.getAudioTracks().filter((t) => t.readyState !== 'ended');
      const currentIds = new Set(audioOnlyStream.getAudioTracks().map((t) => t.id));
      const desiredIds = new Set(incoming.map((t) => t.id));

      audioOnlyStream.getAudioTracks().forEach((t) => {
        if (!desiredIds.has(t.id)) {
          audioOnlyStream.removeTrack(t);
        }
      });
      incoming.forEach((t) => {
        if (!currentIds.has(t.id)) {
          audioOnlyStream.addTrack(t);
        }
      });

      if (audioEl.srcObject !== audioOnlyStream) {
        audioEl.srcObject = audioOnlyStream;
      }

      if (incoming.length > 0 && (audioEl.paused || audioEl.ended)) {
        tryPlay();
      } else if (incoming.length > 0) {
        audioEl.muted = false;
        audioEl.volume = 1;
        onUnlockedRef.current?.();
      }
    };

    syncAudioTracksRef.current = syncAudioTracks;

    const handleTrackUnmute = () => {
      syncAudioTracks();
    };

    const bindTrackListeners = () => {
      stream.getAudioTracks().forEach((t) => {
        t.removeEventListener('unmute', handleTrackUnmute);
        t.addEventListener('unmute', handleTrackUnmute);
      });
    };

    const handleStreamTrackChange = () => {
      bindTrackListeners();
      syncAudioTracks();
    };

    bindTrackListeners();
    syncAudioTracks();
    stream.addEventListener('addtrack', handleStreamTrackChange);
    stream.addEventListener('removetrack', handleStreamTrackChange);
    audioEl.addEventListener('canplay', tryPlay);

    return () => {
      syncAudioTracksRef.current = null;
      stream.removeEventListener('addtrack', handleStreamTrackChange);
      stream.removeEventListener('removetrack', handleStreamTrackChange);
      audioEl.removeEventListener('canplay', tryPlay);
      stream.getAudioTracks().forEach((t) => {
        t.removeEventListener('unmute', handleTrackUnmute);
      });
    };
  }, [stream]);

  useEffect(() => {
    syncAudioTracksRef.current?.();
  }, [trackVersion]);

  return <audio data-bp-remote-audio="true" ref={audioRef} autoPlay playsInline />;
};

const RemoteAudioRack: React.FC<{
  participants: Array<{ id: string; stream: MediaStream; trackVersion?: number }>;
  onAudioBlocked?: () => void;
  onAudioUnlocked?: () => void;
}> = ({ participants, onAudioBlocked, onAudioUnlocked }) => {
  if (participants.length === 0) return null;
  return (
    <div className="sr-only" aria-hidden="true">
      {participants.map((p) => (
        <RemoteAudioItem
          key={`audio_${p.id}`}
          stream={p.stream}
          trackVersion={p.trackVersion}
          onAudioBlocked={onAudioBlocked}
          onAudioUnlocked={onAudioUnlocked}
        />
      ))}
    </div>
  );
};

/**
 * Remote Participant Video Tile for Backpack Native WebRTC Classroom
 */
const RemoteVideoTile: React.FC<{
  participant: {
    id: string;
    displayName: string;
    role?: string;
    stream: MediaStream;
    trackVersion?: number;
    isSpeaking?: boolean;
    isMuted?: boolean;
    isVideoOff?: boolean;
  };
}> = ({ participant }) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  const hasVideoTrack =
    !participant.isVideoOff &&
    participant.stream &&
    participant.stream.getVideoTracks().length > 0 &&
    participant.stream.getVideoTracks().some((t) => t.enabled !== false && t.readyState !== 'ended');

  useEffect(() => {
    const stream = participant.stream;
    const videoEl = videoRef.current;
    if (!stream || !videoEl || !hasVideoTrack) return;

    const syncVideo = () => {
      videoEl.muted = true;
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
      }
      videoEl.play().catch(() => {});
    };

    syncVideo();
    stream.addEventListener('addtrack', syncVideo);
    return () => {
      stream.removeEventListener('addtrack', syncVideo);
    };
  }, [participant.stream, participant.isVideoOff, participant.trackVersion, hasVideoTrack]);

  return (
    <div
      data-bp-tile={participant.displayName}
      className="relative w-full h-full min-h-[160px] sm:min-h-[220px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 shadow-lg flex items-center justify-center transition"
    >
      {hasVideoTrack ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover rounded-2xl"
        />
      ) : (
        <div className="flex flex-col items-center justify-center text-center p-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-purple-600 flex items-center justify-center font-bold text-white text-lg sm:text-xl shadow-lg mb-2">
            {(participant.displayName || "G").charAt(0).toUpperCase()}
          </div>
          <span className="text-sm font-bold text-white">{participant.displayName}</span>
          <span className="text-xs text-purple-400 mt-0.5">{participant.role || "Connected"}</span>
        </div>
      )}

      {/* Name and Mic Status Overlay */}
      <div className="absolute bottom-2.5 left-2.5 bg-slate-950/80 backdrop-blur-md border border-slate-700/60 px-2.5 py-1 rounded-xl flex items-center space-x-1.5 text-white text-xs shadow-lg">
        <span className="font-bold truncate max-w-[120px] sm:max-w-[160px]">{participant.displayName}</span>
        {participant.isMuted ? (
          <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
        ) : (
          <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        )}
      </div>
    </div>
  );
};

export const LiveKitCall: React.FC<LiveKitCallProps> = ({
  roomName,
  participantName = 'Guest Learner',
  userRole = 'student',
  isHost = false,
  courseId,
  courseTitle,
  eventId,
  eventTitle,
  onClose,
  onLeaveOnly,
  initialVideoEnabled = true,
  initialAudioEnabled = true,
  isGuestSpeaker = false,
  waitingParticipants = [],
  onAcceptWaitingUser,
  onRejectWaitingUser,
  onAcceptAllWaiting,
}) => {
  const wsUrlFromEnv = import.meta.env.VITE_LIVEKIT_URL || null;
  const [token, setToken] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState<boolean>(true);
  const [resolvedWsUrl, setResolvedWsUrl] = useState<string | null>(wsUrlFromEnv || DEFAULT_LIVEKIT_CLOUD_URL);
  const [useLiveKitRoom, setUseLiveKitRoom] = useState<boolean>(true);
  const [sessionAccessError, setSessionAccessError] = useState<string | null>(null);
  const [callEndedByHostNotice, setCallEndedByHostNotice] = useState<boolean>(false);
  const [mediaDeviceWarning, setMediaDeviceWarning] = useState<string | null>(null);
  const [selectedMicPreset, setSelectedMicPreset] = useState<MicAudioPreset>('default');
  const [selectedCameraPreset, setSelectedCameraPreset] = useState<CameraPreset>('front');
  const [openDeviceMenu, setOpenDeviceMenu] = useState<'mic' | 'camera' | null>(null);
  const [isNativeAudioBlocked, setIsNativeAudioBlocked] = useState<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState<boolean>(false);
  const [sessionInstanceId] = useState<string>(() => Math.random().toString(36).substring(2, 10));
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [liveKitProfiles, setLiveKitProfiles] = useState<Record<string, LiveKitSyncedProfile>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const liveKitMoreMenuRef = useRef<HTMLDivElement>(null);
  const nativeMoreMenuRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<LiveClassRecorderHandle | null>(null);
  const [recorderUiState, setRecorderUiState] = useState<{
    recordingState: 'idle' | 'recording' | 'paused' | 'stopped';
    hasRecording: boolean;
    recordingTimeSec: number;
  }>({ recordingState: 'idle', hasRecording: false, recordingTimeSec: 0 });
  const isEndingSessionRef = useRef<boolean>(false);
  const useLiveKitRoomRef = useRef<boolean>(true);
  useEffect(() => {
    useLiveKitRoomRef.current = useLiveKitRoom;
  }, [useLiveKitRoom]);
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inLk = liveKitMoreMenuRef.current?.contains(target);
      const inNative = nativeMoreMenuRef.current?.contains(target);
      if (!inLk && !inNative) {
        setIsMoreMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isMoreMenuOpen]);
  const preCapturedAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const preCapturedVideoTrackRef = useRef<LocalVideoTrack | null>(null);
  const preCaptureAudioPromiseRef = useRef<Promise<LocalAudioTrack | null> | null>(null);
  const preCaptureVideoPromiseRef = useRef<Promise<LocalVideoTrack | null> | null>(null);

  // Online class attendance & engagement duration tracking
  const { recordLiveOnlineEngagement, endLiveClassSession, scheduleEvents, setScheduleEvents, updateScheduleEvent } = useAppContext();
  const { endEventLiveSession } = useEventContext();
  const { currentUser } = useAuth();
  const sessionStartTimeRef = useRef<number>(0);

  // Participants drawer, Chat drawer, Transcript drawer and Invite modal states
  const [isParticipantsDrawerOpen, setIsParticipantsDrawerOpen] = useState<boolean>(false);
  const [isTranscriptDrawerOpen, setIsTranscriptDrawerOpen] = useState<boolean>(false);
  const [isLiveKitChatOpen, setIsLiveKitChatOpen] = useState<boolean>(false);
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState<boolean>(false);
  const [copiedAttendeeUrl, setCopiedAttendeeUrl] = useState<boolean>(false);
  const [copiedSpeakerUrl, setCopiedSpeakerUrl] = useState<boolean>(false);

  useEffect(() => {
    sessionStartTimeRef.current = Date.now();
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // In-Call Controls State
  const [isMuted, setIsMuted] = useState<boolean>(!initialAudioEnabled);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(!initialVideoEnabled);
  const isMutedRef = useRef<boolean>(!initialAudioEnabled);
  const isVideoOffRef = useRef<boolean>(!initialVideoEnabled);
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [authorizedScreenSharers, setAuthorizedScreenSharers] = useState<string[]>([]);
  const authorizedScreenSharersRef = useRef<string[]>([]);
  useEffect(() => {
    authorizedScreenSharersRef.current = authorizedScreenSharers;
  }, [authorizedScreenSharers]);
  const [handRaised, setHandRaised] = useState<boolean>(false);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'chat' | 'participants' | 'transcript' | 'settings' | null>(null);

  // Participant Name (reactive so auth or pre-join name changes propagate immediately)
  const displayName = participantName || currentUser?.name || currentUser?.email || 'Guest Participant';
  const displayNameRef = useRef<string>(displayName);
  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);

  const cleanRoomName = useMemo(() => {
    return normalizeLiveRoomName(roomName, eventId ? undefined : courseId);
  }, [roomName, courseId, eventId]);
  const [serverCanonicalRoomName, setServerCanonicalRoomName] = useState<string | null>(null);
  const effectiveRoomName = serverCanonicalRoomName || cleanRoomName;

  // Classroom / Event Captions & Live Transcript (hydrated from localStorage + server store so transcripts survive reloads/rejoins)
  const transcriptStorageKey = `bp_live_transcript_${cleanRoomName}`;
  const [captionsLanguage, setCaptionsLanguage] = useState<string>('en-US');
  const [showSubtitles, setShowSubtitles] = useState<boolean>(false);
  const [transcriptEntries, setTranscriptEntries] = useState<TranscriptEntry[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(transcriptStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as TranscriptEntry[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } catch {
        /* ignore malformed cached transcript */
      }
    }
    return [];
  });

  const mergeDeduplicatedTranscript = useCallback(
    (existing: TranscriptEntry[], incoming: TranscriptEntry[]): TranscriptEntry[] => {
      const seen = new Set<string>();
      const combined: TranscriptEntry[] = [];
      for (const entry of existing) {
        if (!entry?.id || seen.has(entry.id)) continue;
        seen.add(entry.id);
        combined.push(entry);
      }
      for (const entry of incoming) {
        if (!entry?.id || seen.has(entry.id)) continue;
        seen.add(entry.id);
        combined.push(entry);
      }
      return combined.length > 2000 ? combined.slice(combined.length - 2000) : combined;
    },
    []
  );

  useEffect(() => {
    let active = true;
    fetchPersistentRoomTranscript(effectiveRoomName, { courseId, eventId }).then((serverEntries) => {
      if (!active || serverEntries.length === 0) return;
      const mapped: TranscriptEntry[] = serverEntries.map((item) => ({
        id: item.id,
        speaker: item.speaker,
        role: item.role,
        text: item.text,
        timestamp: item.timestamp,
        isFinal: item.isFinal !== false,
      }));
      setTranscriptEntries((prev) => mergeDeduplicatedTranscript(mapped, prev));
    });
    return () => {
      active = false;
    };
  }, [effectiveRoomName, courseId, eventId, mergeDeduplicatedTranscript]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(transcriptStorageKey, JSON.stringify(transcriptEntries.slice(-2000)));
    } catch {
      /* ignore quota limits */
    }
  }, [transcriptEntries, transcriptStorageKey]);

  const [liveCaptionBanner, setLiveCaptionBanner] = useState<{
    speaker: string;
    role?: string;
    text: string;
    isFinal: boolean;
    updatedAt: number;
    identity?: string;
  } | null>(null);
  const lastInterimCaptionSentAtRef = useRef<number>(0);
  const lastSseInterimCaptionSentAtRef = useRef<number>(0);
  const lastRemoteCaptionAtRef = useRef<number>(0);
  const isScreenShareActionRef = useRef<boolean>(false);
  const screenShareErrorSuppressUntilRef = useRef<number>(0);
  const activeLiveKitScreenStreamRef = useRef<MediaStream | null>(null);
  const lastSrResultAtRef = useRef<number>(0);
  const speechRecFatalRef = useRef<boolean>(false);
  const suppressLocalSttUntilRef = useRef<number>(0);
  const [showScreenShareNotice, setShowScreenShareNotice] = useState<boolean>(false);

  const [isTranscriptionEnabled, setIsTranscriptionEnabled] = useState<boolean>(false);
  const [localInterimCaption, setLocalInterimCaption] = useState<string>('');
  const [speechStatusError, setSpeechStatusError] = useState<string | null>(null);
  const [speechRetryNonce, setSpeechRetryNonce] = useState<number>(0);

  const [translateToLang, setTranslateToLang] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('bp_live_translate_lang') || 'off';
    }
    return 'off';
  });
  const [audioTranslationEnabled, setAudioTranslationEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('bp_live_audio_translate') === 'true';
    }
    return false;
  });
  const [translatedEntriesMap, setTranslatedEntriesMap] = useState<Record<string, string>>({});
  const [translatedBannerState, setTranslatedBannerState] = useState<{
    sourceText: string;
    targetLang: string;
    translatedText: string;
  } | null>(null);
  const translateToLangRef = useRef<string>(translateToLang);
  const audioTranslationEnabledRef = useRef<boolean>(audioTranslationEnabled);
  const requestedTranslationKeysRef = useRef<Set<string>>(new Set());
  const inFlightTranslationKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    translateToLangRef.current = translateToLang;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('bp_live_translate_lang', translateToLang);
      } catch {
        /* ignore */
      }
    }
    if (translateToLang === 'off') {
      stopTranslatedSpeech();
    }
  }, [translateToLang]);

  useEffect(() => {
    audioTranslationEnabledRef.current = audioTranslationEnabled;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('bp_live_audio_translate', audioTranslationEnabled ? 'true' : 'false');
      } catch {
        /* ignore */
      }
    }
    if (!audioTranslationEnabled) {
      stopTranslatedSpeech();
    } else if (translateToLangRef.current !== 'off') {
      warmUpTranslatedSpeech();
    }
  }, [audioTranslationEnabled]);

  // Unlock browser speech/audio playback on first user gesture if persisted translation audio is enabled
  useEffect(() => {
    if (!audioTranslationEnabled || translateToLang === 'off' || typeof window === 'undefined') return;
    const handleUnlock = () => {
      warmUpTranslatedSpeech();
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true, passive: true });
    window.addEventListener('keydown', handleUnlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, [audioTranslationEnabled, translateToLang]);

  useEffect(() => {
    return () => {
      stopTranslatedSpeech();
    };
  }, []);

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isEventCall = Boolean(
    eventId || eventTitle || cleanRoomName.startsWith('evt-')
  );
  const sessionDisplayTitle =
    eventTitle || courseTitle || (isEventCall ? 'Live Event' : 'Live Class');

  const isSpeaker = Boolean(
    currentUser?.role !== 'student' &&
    !isSuperAdmin &&
    (isGuestSpeaker || userRole === 'guest_speaker' || userRole === 'speaker')
  );

  const lowerRole = (userRole || '').toLowerCase();
  const canEndCallForEveryone = Boolean(isHost || isSuperAdmin) && !isSpeaker;
  const canInvite = true;
  const effectiveRole = isSpeaker
    ? 'guest_speaker'
    : canEndCallForEveryone
    ? 'instructor'
    : lowerRole === 'guest'
    ? 'guest'
    : 'student';

  const roleLabel = isSpeaker
    ? 'Guest Speaker 🎙️'
    : canEndCallForEveryone
    ? 'Host / Admin'
    : effectiveRole === 'guest'
    ? 'Guest'
    : isEventCall
    ? 'Attendee'
    : 'Learner';

  // Register short links locally/in-memory on mount so `/g/<code>` and `/j/<code>` resolve without touching Firestore
  useEffect(() => {
    registerShortLiveLink(cleanRoomName, courseId, eventId).catch(() => {});
  }, [cleanRoomName, courseId, eventId]);

  const attendeeJoinUrl = useMemo(
    () => getShortAttendeeJoinUrl(cleanRoomName, courseId, eventId),
    [cleanRoomName, courseId, eventId]
  );

  const speakerJoinUrl = useMemo(
    () => getShortSpeakerJoinUrl(cleanRoomName, courseId, eventId),
    [cleanRoomName, courseId, eventId]
  );

  const handleCopyAttendeeLink = async () => {
    try {
      await navigator.clipboard.writeText(attendeeJoinUrl);
      setCopiedAttendeeUrl(true);
      setTimeout(() => setCopiedAttendeeUrl(false), 2500);
    } catch {
      // Fallback
    }
  };

  const handleCopySpeakerLink = async () => {
    try {
      await navigator.clipboard.writeText(speakerJoinUrl);
      setCopiedSpeakerUrl(true);
      setTimeout(() => setCopiedSpeakerUrl(false), 2500);
    } catch {
      // Fallback
    }
  };

  // In-Room Persistent Chat State (hydrated from localStorage + server store so chat survives reloads/rejoins)
  const chatStorageKey = `bp_live_chat_${cleanRoomName}`;
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => {
    const welcomeMsg: ChatMessage = {
      id: `sys_welcome_${cleanRoomName}`,
      sender: isEventCall ? 'Live Event' : 'Live Classroom',
      text: `Connected to "${sessionDisplayTitle}". Live ${isEventCall ? 'event' : 'session'} active.`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAt: 0,
      isSystem: true,
    };
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(chatStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as ChatMessage[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } catch {
        /* ignore malformed cached chat */
      }
    }
    return [welcomeMsg];
  });
  const [newMessage, setNewMessage] = useState<string>('');
  const chatScrollEndRef = useRef<HTMLDivElement>(null);

  const mergeDeduplicatedChat = useCallback((existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] => {
    const byId = new Map<string, ChatMessage>();
    for (const m of existing) {
      const key = m.id || `${m.createdAt || 0}_${m.sender}_${m.text}`;
      byId.set(key, { ...m, id: key, createdAt: Number(m.createdAt || 0) });
    }
    for (const m of incoming) {
      const key = m.id || `${m.createdAt || 0}_${m.sender}_${m.text}`;
      if (!byId.has(key)) {
        byId.set(key, { ...m, id: key, createdAt: Number(m.createdAt || Date.now()) });
      }
    }
    return Array.from(byId.values())
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
      .slice(-1000);
  }, []);

  useEffect(() => {
    let active = true;
    fetchPersistentRoomChat(effectiveRoomName, { courseId, eventId }).then((serverMessages) => {
      if (!active || serverMessages.length === 0) return;
      const mapped: ChatMessage[] = serverMessages.map((m) => ({
        id: m.id,
        sender: m.sender,
        senderId: m.senderId,
        role: m.role,
        text: m.text,
        time: m.time,
        createdAt: m.createdAt,
        isSystem: m.isSystem,
      }));
      setChatMessages((prev) => mergeDeduplicatedChat(prev, mapped));
    });
    return () => {
      active = false;
    };
  }, [effectiveRoomName, courseId, eventId, mergeDeduplicatedChat]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(chatMessages.slice(-1000)));
    } catch {
      /* ignore quota limits */
    }
  }, [chatMessages, chatStorageKey]);

  useEffect(() => {
    if (isLiveKitChatOpen || activeSidebarTab === 'chat') {
      chatScrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, isLiveKitChatOpen, activeSidebarTab]);

  // Native WebRTC Media & Signaling Refs (Zero third-party popups, 100% Backpack-controlled)
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const pendingIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const pendingRenegotiatePeersRef = useRef<Set<string>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wasVideoOffBeforeShareRef = useRef<boolean>(false);
  const mediaWarmupPromiseRef = useRef<Promise<void> | null>(null);
  const webrtcCleanupRef = useRef<(() => void) | null>(null);
  const liveKitDisconnectRef = useRef<(() => void) | null>(null);
  const handRaisedRef = useRef<boolean>(handRaised);
  const handleRemoteHostEndedCallRef = useRef<() => void>(() => {});
  const handleRemoteCaptionReceivedRef = useRef<
    (caption: {
      id?: string;
      identity: string;
      speaker: string;
      role: string;
      text: string;
      isFinal: boolean;
      timestamp: string;
      fromLiveKitStt?: boolean;
    }) => void
  >(() => {});
  const handleRemoteTranscriptEntryRef = useRef<
    (
      entry: { id: string; speaker: string; role: string; text: string; timestamp: string; isFinal?: boolean },
      senderId?: string
    ) => void
  >(() => {});
  const handleScreenShareAuthReceivedRef = useRef<
    (payload: { authorizedIds?: string[]; targetIdentity?: string | null; allowed?: boolean }) => void
  >(() => {});

  useEffect(() => {
    handRaisedRef.current = handRaised;
  }, [handRaised]);

  const [isLocalMediaReady, setIsLocalMediaReady] = useState<boolean>(false);
  const [localMediaRevision, setLocalMediaRevision] = useState<number>(0);
  const [localIsSpeaking, setLocalIsSpeaking] = useState<boolean>(false);
  const [remotePeers, setRemotePeers] = useState<
    Map<string, {
      id: string;
      displayName: string;
      role?: string;
      stream: MediaStream;
      trackVersion?: number;
      isSpeaking?: boolean;
      isMuted?: boolean;
      isVideoOff?: boolean;
    }>
  >(new Map());

  const [remoteTotalPeerCount, setRemoteTotalPeerCount] = useState<number>(0);
  const [nativeParticipantSearch, setNativeParticipantSearch] = useState<string>('');
  const [nativeParticipantLimit, setNativeParticipantLimit] = useState<number>(80);

  // Derived arrays for scaled grid tiles, audio playback & participants drawer
  const remoteParticipants = useMemo(() => {
    return Array.from(remotePeers.values());
  }, [remotePeers]);

  const prioritizedRemoteParticipants = useMemo(() => {
    return [...remoteParticipants].sort((a, b) => {
      if (Boolean(a.isSpeaking) !== Boolean(b.isSpeaking)) return a.isSpeaking ? -1 : 1;
      const aVideo = !a.isVideoOff && a.stream.getVideoTracks().some((t) => t.readyState === 'live');
      const bVideo = !b.isVideoOff && b.stream.getVideoTracks().some((t) => t.readyState === 'live');
      if (aVideo !== bVideo) return aVideo ? -1 : 1;
      if (Boolean(a.isMuted) !== Boolean(b.isMuted)) return a.isMuted ? 1 : -1;
      return 0;
    });
  }, [remoteParticipants]);

  const totalNativeParticipants = 1 + Math.max(remoteParticipants.length, remoteTotalPeerCount);
  const visibleGridRemotePeers = useMemo(
    () => prioritizedRemoteParticipants.slice(0, 23),
    [prioritizedRemoteParticipants]
  );
  const audioPlaybackParticipants = useMemo(
    () => prioritizedRemoteParticipants.filter((p) => p.stream.getAudioTracks().length > 0).slice(0, 40),
    [prioritizedRemoteParticipants]
  );

  const myUserId = useMemo(() => {
    return `${(currentUser?.id || displayName || 'guest')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 24)}_${sessionInstanceId}`;
  }, [currentUser?.id, displayName, sessionInstanceId]);

  const isChatVisible = useLiveKitRoom ? isLiveKitChatOpen : activeSidebarTab === 'chat';
  const isChatVisibleRef = useRef(isChatVisible);
  useEffect(() => {
    isChatVisibleRef.current = isChatVisible;
  }, [isChatVisible]);

  const appendRemoteChatMessage = useCallback(
    (incoming: ChatMessage) => {
      setChatMessages((prev) => mergeDeduplicatedChat(prev, [incoming]));
      if (!isChatVisibleRef.current && incoming.senderId !== myUserId) {
        setUnreadChatCount((n) => n + 1);
      }
    },
    [mergeDeduplicatedChat, myUserId],
  );
  const appendRemoteChatMessageRef = useRef(appendRemoteChatMessage);
  useEffect(() => {
    appendRemoteChatMessageRef.current = appendRemoteChatMessage;
  }, [appendRemoteChatMessage]);

  // Human-readable LiveKit identity stabilized at mount so auth refreshes never trigger mid-call reconnects
  const [uniqueParticipantIdentity] = useState<string>(() => {
    const cleanBase =
      (participantName || currentUser?.name || currentUser?.email || 'Participant')
        .replace(/[^\w\s.-]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 26) || 'Participant';
    const speakerPrefix = isGuestSpeaker || userRole === 'guest_speaker' || userRole === 'speaker' ? '[Speaker] ' : '';
    return `${speakerPrefix}${cleanBase} - ${sessionInstanceId}`;
  });

  const canShareScreen = useMemo(() => {
    if (canEndCallForEveryone || isSpeaker) return true;
    return authorizedScreenSharers.some(
      (id) =>
        id === myUserId ||
        id === uniqueParticipantIdentity ||
        (Boolean(currentUser?.id) && id === currentUser?.id)
    );
  }, [canEndCallForEveryone, isSpeaker, authorizedScreenSharers, myUserId, uniqueParticipantIdentity, currentUser?.id]);

  // Dedicated LiveKit Room instance pre-configured for high-scale (80+) audio/video efficiency
  const lkRoom = useMemo(() => {
    return new Room({
      adaptiveStream: true,
      dynacast: true,
      singlePeerConnection: true,
      stopLocalTrackOnUnpublish: true,
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      videoCaptureDefaults: {
        resolution: VideoPresets.h540.resolution,
      },
      publishDefaults: {
        simulcast: true,
        backupCodec: false,
        dtx: true,
        red: true,
        stopMicTrackOnMute: false,
      },
    });
  }, []);

  const lkRoomRef = useRef<Room>(lkRoom);
  useEffect(() => {
    lkRoomRef.current = lkRoom;
  }, [lkRoom]);

  const isMountedActiveRef = useRef<boolean>(false);
  useEffect(() => {
    isMountedActiveRef.current = true;
    return () => {
      isMountedActiveRef.current = false;
      setTimeout(() => {
        if (!isMountedActiveRef.current) {
          preCaptureAudioPromiseRef.current = null;
          preCaptureVideoPromiseRef.current = null;
          if (preCapturedAudioTrackRef.current) {
            preCapturedAudioTrackRef.current.stop();
            preCapturedAudioTrackRef.current = null;
          }
          if (preCapturedVideoTrackRef.current) {
            preCapturedVideoTrackRef.current.stop();
            preCapturedVideoTrackRef.current = null;
          }
        }
      }, 0);
    };
  }, []);

  // StrictMode-safe connect gate: prevents synthetic mount-1 connect() + immediate unmount disconnect() while WS is opening
  const [canConnectLiveKit, setCanConnectLiveKit] = useState<boolean>(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setCanConnectLiveKit(Boolean(useLiveKitRoom && token && resolvedWsUrl));
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [useLiveKitRoom, token, resolvedWsUrl]);

  // StrictMode-safe parallel pre-warm: DNS/TLS warmup + single-attempt mic/camera hardware capture
  useEffect(() => {
    if (!useLiveKitRoom) {
      preCaptureAudioPromiseRef.current = null;
      preCaptureVideoPromiseRef.current = null;
      if (preCapturedAudioTrackRef.current) {
        preCapturedAudioTrackRef.current.stop();
        preCapturedAudioTrackRef.current = null;
      }
      if (preCapturedVideoTrackRef.current) {
        preCapturedVideoTrackRef.current.stop();
        preCapturedVideoTrackRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const warmupTimer = setTimeout(() => {
      if (cancelled || !useLiveKitRoomRef.current || !isMountedActiveRef.current) return;

      const warmupWsUrl = wsUrlFromEnv || DEFAULT_LIVEKIT_CLOUD_URL;
      lkRoom.prepareConnection(warmupWsUrl).catch(() => {});

      if (initialAudioEnabled !== false && !preCapturedAudioTrackRef.current && !preCaptureAudioPromiseRef.current) {
        const audioPromise = createLocalAudioTrack({
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        })
          .then((track) => {
            if (
              cancelled ||
              !useLiveKitRoomRef.current ||
              !isMountedActiveRef.current ||
              lkRoomRef.current.localParticipant.isMicrophoneEnabled ||
              lkRoomRef.current.localParticipant.getTrackPublication(Track.Source.Microphone)
            ) {
              track.stop();
              return null;
            }
            track.source = Track.Source.Microphone;
            preCapturedAudioTrackRef.current = track;
            return track;
          })
          .catch(() => null);
        preCaptureAudioPromiseRef.current = audioPromise;
      }

      if (initialVideoEnabled !== false && !preCapturedVideoTrackRef.current && !preCaptureVideoPromiseRef.current) {
        const videoPromise = createLocalVideoTrack({
          resolution: VideoPresets.h540.resolution,
        })
          .then((track) => {
            if (
              cancelled ||
              !useLiveKitRoomRef.current ||
              !isMountedActiveRef.current ||
              lkRoomRef.current.localParticipant.isCameraEnabled ||
              lkRoomRef.current.localParticipant.getTrackPublication(Track.Source.Camera)
            ) {
              track.stop();
              return null;
            }
            track.source = Track.Source.Camera;
            preCapturedVideoTrackRef.current = track;
            return track;
          })
          .catch(() => null);
        preCaptureVideoPromiseRef.current = videoPromise;
      }
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(warmupTimer);
    };
  }, [useLiveKitRoom, lkRoom, wsUrlFromEnv, initialAudioEnabled, initialVideoEnabled]);

  const tokenRef = useRef<string | null>(null);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  const loadedTokenKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const tokenKey = `${cleanRoomName}::${uniqueParticipantIdentity}`;
    if (tokenRef.current && loadedTokenKeyRef.current === tokenKey) {
      return;
    }
    let isMounted = true;

    async function loadToken() {
      setSessionAccessError(null);
      setIsConnecting(true);
      try {
        const currentName = displayNameRef.current;
        const res = await centralApiClient('/api/livekit/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            room: cleanRoomName,
            identity: uniqueParticipantIdentity,
            userId: myUserId,
            roomName: cleanRoomName,
            participantName: currentName,
            role: effectiveRole,
            isHost: canEndCallForEveryone,
            isGuestSpeaker: isSpeaker,
            isGuest: effectiveRole === 'guest',
            courseId,
            eventId,
          }),
        });

        const data = await res.json();
        if (!isMounted) return;

        if (!res.ok || !data.token) {
          if (data.status === 'INACTIVE_STUDENT_REJECTED' || data.error?.includes('Students cannot start')) {
            setSessionAccessError(
              isEventCall
                ? 'This live event has not been started or restarted by the host yet. Please wait until the host activates the session.'
                : 'Students cannot start live classes. Please wait until your instructor starts or restarts the session.'
            );
          } else if (data.status === 'ENDED' || data.error?.includes('ended')) {
            setSessionAccessError(
              isEventCall
                ? 'This live event session has been ended by the host.'
                : 'This live class session has been ended by the instructor.'
            );
          }
          setUseLiveKitRoom(false);
          return;
        }

        const targetWs = data.livekitUrl || data.wsUrl || wsUrlFromEnv || DEFAULT_LIVEKIT_CLOUD_URL;
        if (data.roomName) {
          setServerCanonicalRoomName(String(data.roomName));
        }
        if (targetWs) {
          loadedTokenKeyRef.current = tokenKey;
          lkRoomRef.current.prepareConnection(targetWs, data.token).catch(() => {});
          setToken(data.token);
          setResolvedWsUrl(targetWs);
          setUseLiveKitRoom(true);
        } else {
          setUseLiveKitRoom(false);
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        const message = err instanceof Error ? err.message : 'Failed to fetch token';
        console.warn('LiveKit token fallback to SSE WebRTC:', message);
        setUseLiveKitRoom(false);
      } finally {
        if (isMounted) {
          setIsConnecting(false);
        }
      }
    }

    loadToken();

    return () => {
      isMounted = false;
    };
  }, [cleanRoomName, uniqueParticipantIdentity, myUserId, effectiveRole, canEndCallForEveryone, wsUrlFromEnv, courseId, eventId, isSpeaker, isEventCall]);

  useEffect(() => {
    if (!canEndCallForEveryone || !cleanRoomName || callEndedByHostNotice) return;
    const ping = () => {
      sendHostHeartbeat(cleanRoomName, {
        courseId,
        eventId,
        isHost: true,
        role: effectiveRole || 'host',
      }).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, 15000);
    return () => window.clearInterval(timer);
  }, [canEndCallForEveryone, cleanRoomName, callEndedByHostNotice, courseId, eventId, effectiveRole]);

  const handleRegenerateToken = async () => {
    setIsConnecting(true);
    setSessionAccessError(null);
    try {
      const res = await centralApiClient('/api/livekit/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: cleanRoomName,
          identity: uniqueParticipantIdentity,
          userId: myUserId,
          roomName: cleanRoomName,
          participantName: displayNameRef.current,
          role: effectiveRole,
          isHost: canEndCallForEveryone,
          isGuestSpeaker: isSpeaker,
          isGuest: effectiveRole === 'guest',
          courseId,
          eventId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        if (data.status === 'INACTIVE_STUDENT_REJECTED' || data.error?.includes('Students cannot start')) {
          setSessionAccessError(
            isEventCall
              ? 'This live event has not been started or restarted by the host yet. Please wait until the host activates the session.'
              : 'Students cannot start live classes. Please wait until your instructor starts or restarts the session.'
          );
        } else if (data.status === 'ENDED' || data.error?.includes('ended')) {
          setSessionAccessError(
            isEventCall
              ? 'This live event session has been ended by the host.'
              : 'This live class session has been ended by the instructor.'
          );
        }
        setUseLiveKitRoom(false);
        return;
      }
      const targetWs = data.livekitUrl || data.wsUrl || wsUrlFromEnv || DEFAULT_LIVEKIT_CLOUD_URL;
      if (data.roomName) {
        setServerCanonicalRoomName(String(data.roomName));
      }
      loadedTokenKeyRef.current = `${cleanRoomName}::${uniqueParticipantIdentity}`;
      lkRoomRef.current.prepareConnection(targetWs, data.token).catch(() => {});
      setToken(data.token);
      setResolvedWsUrl(targetWs);
      setUseLiveKitRoom(true);
    } catch {
      setUseLiveKitRoom(false);
    } finally {
      setIsConnecting(false);
    }
  };

  const unlockNativeAudio = useCallback(async () => {
    if (typeof window !== 'undefined') {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
          }
          if (audioCtxRef.current.state === 'suspended') {
            await audioCtxRef.current.resume().catch(() => {});
          }
        }
      } catch {
        // ignore audio context failure
      }
    }

    const audioEls = Array.from(
      document.querySelectorAll<HTMLAudioElement>('audio[data-bp-remote-audio="true"]'),
    );
    let anyBlocked = false;
    await Promise.all(
      audioEls.map(async (el) => {
        el.muted = false;
        el.volume = 1;
        try {
          if (el.srcObject && (el.paused || el.ended)) {
            await el.play();
          }
        } catch {
          anyBlocked = true;
        }
      }),
    );
    if (!anyBlocked) {
      setIsNativeAudioBlocked(false);
    }
  }, []);

  // Proactively unlock WebAudio & <audio> playback on any user gesture inside Native WebRTC calls
  useEffect(() => {
    if (useLiveKitRoom) return;
    const handleGestureUnlock = () => {
      unlockNativeAudio();
    };
    window.addEventListener('touchend', handleGestureUnlock, { passive: true });
    window.addEventListener('pointerup', handleGestureUnlock, { passive: true });
    window.addEventListener('click', handleGestureUnlock, { passive: true });
    window.addEventListener('keydown', handleGestureUnlock, { passive: true });
    return () => {
      window.removeEventListener('touchend', handleGestureUnlock);
      window.removeEventListener('pointerup', handleGestureUnlock);
      window.removeEventListener('click', handleGestureUnlock);
      window.removeEventListener('keydown', handleGestureUnlock);
    };
  }, [useLiveKitRoom, unlockNativeAudio]);

  // Lightweight voice-activity feedback for Native WebRTC (local AudioContext RMS + remote RTCPeerConnection audioLevel)
  useEffect(() => {
    if (useLiveKitRoom || !isLocalMediaReady) return;
    let disposed = false;
    let analyser: AnalyserNode | null = null;
    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let attachedTrackId: string | null = null;
    let timeData: Uint8Array<ArrayBuffer> | null = null;

    const ensureLocalAnalyser = () => {
      if (isMutedRef.current || !localStreamRef.current) return null;
      const track = localStreamRef.current.getAudioTracks().find((t) => t.readyState === 'live');
      if (!track) return null;
      if (analyser && attachedTrackId === track.id) return analyser;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state !== 'running') {
          return null;
        }
        sourceNode?.disconnect();
        analyser?.disconnect();
        const micOnlyStream = new MediaStream([track]);
        sourceNode = audioCtxRef.current.createMediaStreamSource(micOnlyStream);
        analyser = audioCtxRef.current.createAnalyser();
        analyser.fftSize = 256;
        sourceNode.connect(analyser);
        timeData = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;
        attachedTrackId = track.id;
        return analyser;
      } catch {
        return null;
      }
    };

    const interval = setInterval(async () => {
      if (disposed) return;

      // 1. Local mic RMS check
      if (isMutedRef.current) {
        setLocalIsSpeaking((prev) => (prev ? false : prev));
      } else {
        const activeAnalyser = ensureLocalAnalyser();
        if (activeAnalyser && timeData) {
          activeAnalyser.getByteTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            const norm = (timeData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const speakingNow = rms > 0.025;
          setLocalIsSpeaking((prev) => (prev !== speakingNow ? speakingNow : prev));
        }
      }

      // 2. Remote peer audioLevel check via getStats (iOS-safe, never hijacks <audio> track)
      const updates = new Map<string, boolean>();
      await Promise.all(
        Array.from(peerConnectionsRef.current.entries()).map(async ([peerId, pc]) => {
          try {
            const stats = await pc.getStats();
            let speaking = false;
            stats.forEach((report) => {
              if (
                report.type === 'inbound-rtp' &&
                (report.kind === 'audio' || report.mediaType === 'audio')
              ) {
                const level = Number((report as { audioLevel?: number }).audioLevel || 0);
                if (level > 0.015) {
                  speaking = true;
                }
              }
            });
            updates.set(peerId, speaking);
          } catch {
            /* ignore */
          }
        })
      );

      if (!disposed && updates.size > 0) {
        setRemotePeers((prev) => {
          let changed = false;
          for (const [peerId, speaking] of updates.entries()) {
            const existing = prev.get(peerId);
            const effectiveSpeaking = existing?.isMuted ? false : speaking;
            if (existing && Boolean(existing.isSpeaking) !== effectiveSpeaking) {
              changed = true;
              break;
            }
          }
          if (!changed) return prev;
          const next = new Map(prev);
          for (const [peerId, speaking] of updates.entries()) {
            const existing = next.get(peerId);
            if (!existing) continue;
            const effectiveSpeaking = existing.isMuted ? false : speaking;
            if (Boolean(existing.isSpeaking) !== effectiveSpeaking) {
              next.set(peerId, { ...existing, isSpeaking: effectiveSpeaking });
            }
          }
          return next;
        });
      }
    }, 450);

    return () => {
      disposed = true;
      clearInterval(interval);
      sourceNode?.disconnect();
      analyser?.disconnect();
    };
  }, [useLiveKitRoom, isLocalMediaReady]);

  // Fast parallel Native WebRTC local media acquisition: audio starts immediately (~60ms) while video warms up in parallel
  useEffect(() => {
    if (useLiveKitRoom) return;

    let isSubscribed = true;
    let resolveWarmup!: () => void;
    let warmupResolved = false;
    const finishWarmup = () => {
      if (!warmupResolved) {
        warmupResolved = true;
        resolveWarmup();
      }
    };
    mediaWarmupPromiseRef.current = new Promise<void>((resolve) => {
      resolveWarmup = resolve;
    });

    async function requestWithRetry(constraints: MediaStreamConstraints): Promise<MediaStream> {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotReadableError' || name === 'AbortError') {
          await new Promise((resolve) => setTimeout(resolve, 250));
          return await navigator.mediaDevices.getUserMedia(constraints);
        }
        throw err;
      }
    }

    async function initNativeMedia() {
      const wantInitialVideo = !isVideoOffRef.current;
      const audioPromise = requestWithRetry({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const videoPromise = wantInitialVideo
        ? requestWithRetry({
            video: {
              width: { ideal: 640, max: 1280 },
              height: { ideal: 360, max: 720 },
              frameRate: { ideal: 24, max: 30 },
            },
          })
        : Promise.resolve<MediaStream | null>(null);

      // Process audio as soon as mic resolves so voice transmission begins immediately
      let audioStream: MediaStream | null = null;
      try {
        audioStream = await audioPromise;
        if (!isSubscribed) {
          audioStream.getTracks().forEach((t) => t.stop());
          finishWarmup();
          return;
        }
        audioStream.getAudioTracks().forEach((track) => {
          track.enabled = !isMutedRef.current;
        });
        if (!localStreamRef.current) {
          localStreamRef.current = audioStream;
        } else {
          audioStream.getAudioTracks().forEach((t) => localStreamRef.current?.addTrack(t));
        }
      } catch {
        if (isSubscribed) {
          isMutedRef.current = true;
          setIsMuted(true);
        }
      }

      // Give camera up to 300ms after audio to join the initial WebRTC Offer #1 without renegotiation
      let videoSettled = false;
      const attachVideoStream = (camStream: MediaStream | null) => {
        if (!camStream) return;
        if (!isSubscribed) {
          camStream.getTracks().forEach((t) => t.stop());
          return;
        }
        camStream.getVideoTracks().forEach((track) => {
          track.enabled = !isVideoOffRef.current;
        });
        if (!localStreamRef.current) {
          localStreamRef.current = camStream;
        } else {
          camStream.getVideoTracks().forEach((t) => {
            if (!localStreamRef.current?.getVideoTracks().some((existing) => existing.id === t.id)) {
              localStreamRef.current?.addTrack(t);
            }
          });
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      };

      const boundedVideo = videoPromise
        .then((camStream) => {
          videoSettled = true;
          attachVideoStream(camStream);
          return camStream;
        })
        .catch(() => {
          videoSettled = true;
          if (isSubscribed) {
            isVideoOffRef.current = true;
            setIsVideoOff(true);
            setMediaDeviceWarning(
              audioStream
                ? 'Camera unavailable — audio microphone is active.'
                : 'Joined in listen-only mode (tap the mic button to grant microphone access).'
            );
          }
          return null;
        });

      if (wantInitialVideo) {
        await Promise.race([
          boundedVideo,
          new Promise<void>((resolve) => setTimeout(resolve, 300)),
        ]);
      }

      if (!isSubscribed) {
        finishWarmup();
        return;
      }

      if (!audioStream && !wantInitialVideo) {
        isVideoOffRef.current = true;
        setIsVideoOff(true);
        setMediaDeviceWarning('Joined in listen-only mode (tap the mic button to grant microphone access).');
      }

      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }

      finishWarmup();
      setIsLocalMediaReady(true);

      // If camera took >300ms, let it attach seamlessly once ready without delaying audio
      if (wantInitialVideo && !videoSettled) {
        boundedVideo.then((camStream) => {
          if (isSubscribed && camStream) {
            if (localVideoRef.current && localStreamRef.current) {
              localVideoRef.current.srcObject = localStreamRef.current;
            }
            setLocalMediaRevision((n) => n + 1);
          }
        });
      }
    }

    initNativeMedia();

    return () => {
      isSubscribed = false;
      finishWarmup();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
    };
  }, [useLiveKitRoom]);

  // Bind local stream to local video element whenever ready or re-mounted
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [isLocalMediaReady, isVideoOff, isScreenSharing, remoteParticipants.length]);

  // Bind screen stream to screen video element when sharing
  useEffect(() => {
    if (screenVideoRef.current && screenStreamRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
    }
  }, [isScreenSharing]);

  // End-Call-for-Everyone + Real-time SSE Captions & Transcript watcher for LiveKit Cloud rooms
  useEffect(() => {
    if (!useLiveKitRoom || isConnecting || !effectiveRoomName) return;
    return watchWebRtcRoomEnd(
      effectiveRoomName,
      () => {
        handleRemoteHostEndedCallRef.current();
      },
      {
        isHost: canEndCallForEveryone,
        notifyOnEmpty: isEventCall && !canEndCallForEveryone,
        watcherId: myUserId,
        courseId,
        eventId,
        onTranscriptEntry: (entry, senderId) => {
          handleRemoteTranscriptEntryRef.current(entry, senderId);
        },
        onCaption: (caption) => {
          handleRemoteCaptionReceivedRef.current({
            id: caption.id,
            identity: caption.senderId || 'remote',
            speaker: caption.senderName || 'Participant',
            role: caption.role || 'Participant',
            text: caption.text,
            isFinal: caption.isFinal,
            timestamp: caption.timestamp,
          });
        },
        onScreenShareAuth: (payload) => {
          handleScreenShareAuthReceivedRef.current(payload);
        },
      }
    );
  }, [useLiveKitRoom, isConnecting, effectiveRoomName, courseId, eventId, canEndCallForEveryone, isEventCall, myUserId]);

  // Native WebRTC peer-to-peer signaling over Firestore real-time engine + STUN/TURN relays (works in production & localhost)
  useEffect(() => {
    if (useLiveKitRoom || !cleanRoomName || isConnecting || Boolean(sessionAccessError)) return;

    let isSubscribed = true;

    const peerConnectionsMap = peerConnectionsRef.current;
    const remoteStreamsMap = remoteStreamsRef.current;
    const pendingIceMap = pendingIceCandidatesRef.current;
    const pendingRenegSet = pendingRenegotiatePeersRef.current;
    const disconnectTimersMap = new Map<string, ReturnType<typeof setTimeout>>();
    const iceBatchQueueMap = new Map<string, RTCIceCandidateInit[]>();
    const iceBatchTimersMap = new Map<string, ReturnType<typeof setTimeout>>();

    const getOrCreateRemoteStream = (peerId: string): MediaStream => {
      let stream = remoteStreamsMap.get(peerId);
      if (!stream) {
        stream = new MediaStream();
        remoteStreamsMap.set(peerId, stream);
      }
      return stream;
    };

    const sendSignal = async (
      targetId: string | null,
      type: 'offer' | 'answer' | 'candidate' | 'candidates' | 'mute-state' | 'video-state' | 'hand-state' | 'chat' | 'screenshare-auth' | 'room-ended',
      data?: unknown
    ) => {
      await sendWebRtcSignal(cleanRoomName, {
        senderId: myUserId,
        senderName: displayName,
        senderRole: roleLabel,
        targetId,
        type,
        data,
      });
    };

    const flushIceBatch = (targetUserId: string) => {
      const existingTimer = iceBatchTimersMap.get(targetUserId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        iceBatchTimersMap.delete(targetUserId);
      }
      const batch = iceBatchQueueMap.get(targetUserId);
      if (batch && batch.length > 0 && isSubscribed) {
        iceBatchQueueMap.delete(targetUserId);
        sendSignal(targetUserId, 'candidates', batch);
      }
    };

    const queueIceCandidate = (targetUserId: string, candInit: RTCIceCandidateInit) => {
      const q = iceBatchQueueMap.get(targetUserId) || [];
      q.push(candInit);
      iceBatchQueueMap.set(targetUserId, q);
      if (!iceBatchTimersMap.has(targetUserId)) {
        const t = setTimeout(() => {
          flushIceBatch(targetUserId);
        }, 35);
        iceBatchTimersMap.set(targetUserId, t);
      }
    };

    const findBestTransceiver = (pc: RTCPeerConnection, kind: 'audio' | 'video') => {
      const transceivers = pc.getTransceivers();
      return (
        transceivers.find(
          (t) =>
            t.currentDirection !== 'stopped' &&
            t.direction !== 'stopped' &&
            t.mid !== null &&
            (t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind)
        ) ||
        transceivers.find(
          (t) =>
            t.currentDirection !== 'stopped' &&
            t.direction !== 'stopped' &&
            (t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind)
        )
      );
    };

    const attachLocalTracksToPc = async (pc: RTCPeerConnection, createIfMissing = true) => {
      let modified = false;
      const micStream = localStreamRef.current;
      const screenStream = screenStreamRef.current;

      // 1. Always keep microphone audio attached (even while screen sharing)
      const micAudioTrack = micStream?.getAudioTracks()[0] || null;
      const existingAudioTransceiver = findBestTransceiver(pc, 'audio');

      if (micAudioTrack && micStream) {
        if (existingAudioTransceiver) {
          if (existingAudioTransceiver.sender.track?.id !== micAudioTrack.id) {
            await existingAudioTransceiver.sender.replaceTrack(micAudioTrack).catch(() => {});
            modified = true;
          }
          if (existingAudioTransceiver.direction === 'recvonly' || existingAudioTransceiver.direction === 'inactive') {
            existingAudioTransceiver.direction = 'sendrecv';
            modified = true;
          }
        } else if (createIfMissing) {
          try {
            pc.addTrack(micAudioTrack, micStream);
            modified = true;
          } catch {
            /* ignore */
          }
        }
      } else if (createIfMissing && !existingAudioTransceiver) {
        // Ensure even listen-only peers negotiate audio reception so they hear speakers
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
          modified = true;
        } catch {
          /* ignore */
        }
      }

      // 2. Attach active video track (screen share takes priority over camera)
      const activeVideoStream = screenStream?.getVideoTracks().length
        ? screenStream
        : micStream;
      const activeVideoTrack = activeVideoStream?.getVideoTracks()[0] || null;
      const existingVideoTransceiver = findBestTransceiver(pc, 'video');

      if (activeVideoTrack && activeVideoStream) {
        if (existingVideoTransceiver) {
          if (existingVideoTransceiver.sender.track?.id !== activeVideoTrack.id) {
            await existingVideoTransceiver.sender.replaceTrack(activeVideoTrack).catch(() => {});
            modified = true;
          }
          if (existingVideoTransceiver.direction === 'recvonly' || existingVideoTransceiver.direction === 'inactive') {
            existingVideoTransceiver.direction = 'sendrecv';
            modified = true;
          }
        } else if (createIfMissing) {
          try {
            pc.addTrack(activeVideoTrack, activeVideoStream);
            modified = true;
          } catch {
            /* ignore */
          }
        }
      } else if (createIfMissing && !existingVideoTransceiver) {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
          modified = true;
        } catch {
          /* ignore */
        }
      }

      return modified;
    };

    const negotiateOfferWithPeer = async (targetUserId: string, pc: RTCPeerConnection) => {
      try {
        if (!isSubscribed) return;
        if (mediaWarmupPromiseRef.current) {
          await Promise.race([
            mediaWarmupPromiseRef.current,
            new Promise<void>((resolve) => setTimeout(resolve, 450)),
          ]);
        }
        if (!isSubscribed) return;
        if (pc.signalingState !== 'stable') {
          pendingRenegotiatePeersRef.current.add(targetUserId);
          return;
        }
        await attachLocalTracksToPc(pc, true);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        if (pc.signalingState !== 'stable') {
          pendingRenegotiatePeersRef.current.add(targetUserId);
          return;
        }
        await pc.setLocalDescription(offer);
        await sendSignal(targetUserId, 'offer', {
          type: offer.type,
          sdp: offer.sdp,
        });
      } catch (err) {
        console.warn('[WebRTC] Offer negotiation notice:', err);
      }
    };

    const createPeerConnection = (
      targetUserId: string,
      targetUserName: string,
      targetRole: string,
      attachImmediately = false
    ) => {
      if (peerConnectionsRef.current.has(targetUserId)) {
        const existingPc = peerConnectionsRef.current.get(targetUserId)!;
        if (attachImmediately) {
          attachLocalTracksToPc(existingPc, true).catch(() => {});
        }
        return existingPc;
      }

      const pc = new RTCPeerConnection({
        iceServers: WEBRTC_ICE_SERVERS,
        iceCandidatePoolSize: 2,
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require',
      });

      peerConnectionsRef.current.set(targetUserId, pc);
      if (attachImmediately) {
        attachLocalTracksToPc(pc, true).catch(() => {});
      }

      pc.onsignalingstatechange = () => {
        if (
          isSubscribed &&
          pc.signalingState === 'stable' &&
          pendingRenegotiatePeersRef.current.has(targetUserId)
        ) {
          pendingRenegotiatePeersRef.current.delete(targetUserId);
          negotiateOfferWithPeer(targetUserId, pc);
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          queueIceCandidate(
            targetUserId,
            event.candidate.toJSON ? event.candidate.toJSON() : event.candidate
          );
        } else {
          flushIceBatch(targetUserId);
        }
      };

      pc.ontrack = (event) => {
        if (!isSubscribed) return;
        const incomingTrack = event.track;
        const updatePeerStream = () => {
          if (!isSubscribed) return;
          const peerStream = getOrCreateRemoteStream(targetUserId);
          if (!peerStream.getTracks().some((t) => t.id === incomingTrack.id)) {
            peerStream.addTrack(incomingTrack);
          }
          setRemotePeers((prev) => {
            const next = new Map(prev);
            const existing = next.get(targetUserId);
            next.set(targetUserId, {
              id: targetUserId,
              displayName: existing?.displayName || targetUserName,
              role: existing?.role || targetRole,
              stream: peerStream,
              trackVersion: (existing?.trackVersion || 0) + 1,
              isSpeaking: existing?.isSpeaking || false,
              isMuted: existing?.isMuted || false,
              isVideoOff: existing?.isVideoOff || false,
            });
            return next;
          });
          if (incomingTrack.kind === 'audio') {
            unlockNativeAudio().catch(() => {});
          }
        };

        updatePeerStream();
        incomingTrack.addEventListener('unmute', updatePeerStream);
      };

      const triggerIceRestart = async () => {
        if (!isSubscribed || peerConnectionsRef.current.get(targetUserId) !== pc) return;
        try {
          if (pc.signalingState === 'stable') {
            const restartOffer = await pc.createOffer({
              iceRestart: true,
              offerToReceiveAudio: true,
              offerToReceiveVideo: true,
            });
            await pc.setLocalDescription(restartOffer);
            sendSignal(targetUserId, 'offer', {
              type: restartOffer.type,
              sdp: restartOffer.sdp,
            });
          }
        } catch {
          /* ignore */
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (!isSubscribed) return;
        const existingTimer = disconnectTimersMap.get(targetUserId);
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          if (existingTimer) {
            clearTimeout(existingTimer);
            disconnectTimersMap.delete(targetUserId);
          }
          return;
        }
        if (pc.iceConnectionState === 'failed') {
          if (existingTimer) {
            clearTimeout(existingTimer);
            disconnectTimersMap.delete(targetUserId);
          }
          triggerIceRestart();
        } else if (pc.iceConnectionState === 'disconnected' && !existingTimer) {
          const timer = setTimeout(() => {
            disconnectTimersMap.delete(targetUserId);
            if (
              isSubscribed &&
              peerConnectionsRef.current.get(targetUserId) === pc &&
              (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed')
            ) {
              triggerIceRestart();
            }
          }, 3000);
          disconnectTimersMap.set(targetUserId, timer);
        }
      };

      return pc;
    };

    const removePeer = (targetUserId: string) => {
      const timer = disconnectTimersMap.get(targetUserId);
      if (timer) {
        clearTimeout(timer);
        disconnectTimersMap.delete(targetUserId);
      }
      const batchTimer = iceBatchTimersMap.get(targetUserId);
      if (batchTimer) {
        clearTimeout(batchTimer);
        iceBatchTimersMap.delete(targetUserId);
      }
      iceBatchQueueMap.delete(targetUserId);
      const pc = peerConnectionsRef.current.get(targetUserId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(targetUserId);
      }
      remoteStreamsMap.delete(targetUserId);
      pendingIceCandidatesRef.current.delete(targetUserId);
      pendingRenegotiatePeersRef.current.delete(targetUserId);
      setRemotePeers((prev) => {
        if (!prev.has(targetUserId)) return prev;
        const next = new Map(prev);
        next.delete(targetUserId);
        return next;
      });
    };

    const leaveFirestoreRoom = joinWebRtcRoom(
      cleanRoomName,
      {
        id: myUserId,
        displayName,
        role: isSpeaker ? 'guest_speaker' : canEndCallForEveryone ? 'host' : effectiveRole,
        isMuted: isMutedRef.current,
        isVideoOff: isVideoOffRef.current,
        handRaised: handRaisedRef.current,
      },
      async (activePeers, serverTotalPeerCount) => {
        if (!isSubscribed) return;
        const reportedRemoteTotal =
          typeof serverTotalPeerCount === 'number' ? serverTotalPeerCount : activePeers.length;
        setRemoteTotalPeerCount(reportedRemoteTotal);

        const activeIds = new Set(activePeers.map((p) => p.id));

        if (reportedRemoteTotal >= 25 && !canEndCallForEveryone) {
          let changedMedia = false;
          if (!isMutedRef.current) {
            isMutedRef.current = true;
            setIsMuted(true);
            setLocalIsSpeaking(false);
            localStreamRef.current?.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
            changedMedia = true;
          }
          if (!isVideoOffRef.current) {
            isVideoOffRef.current = true;
            setIsVideoOff(true);
            localStreamRef.current?.getVideoTracks().forEach((t) => {
              t.enabled = false;
            });
            changedMedia = true;
          }
          if (changedMedia) {
            updateParticipantMediaState(cleanRoomName, myUserId, {
              isMuted: true,
              isVideoOff: true,
            });
            setMediaDeviceWarning(
              'Large call mode active: your microphone and camera were turned off by default. Turn them back on anytime.'
            );
          }
        }

        // Prioritize up to 36 WebRTC mesh connections (hosts, speakers, active media first) for 10,000+ scaling
        const sortedForMesh = [...activePeers].sort((a, b) => {
          const aHostOrSpeaker = /host|instructor|admin|speaker/i.test(a.role || '') ? 1 : 0;
          const bHostOrSpeaker = /host|instructor|admin|speaker/i.test(b.role || '') ? 1 : 0;
          if (aHostOrSpeaker !== bHostOrSpeaker) return bHostOrSpeaker - aHostOrSpeaker;
          const aActive = (!a.isMuted ? 2 : 0) + (!a.isVideoOff ? 1 : 0);
          const bActive = (!b.isMuted ? 2 : 0) + (!b.isVideoOff ? 1 : 0);
          return bActive - aActive;
        });
        const meshPeers = sortedForMesh.slice(0, 36);
        const meshIds = new Set(meshPeers.map((p) => p.id));

        // 1. Clean up peers that left OR were demoted outside the active 36-peer media mesh
        for (const existingId of Array.from(peerConnectionsRef.current.keys())) {
          if (!meshIds.has(existingId)) {
            if (!activeIds.has(existingId)) {
              removePeer(existingId);
            } else {
              const pc = peerConnectionsRef.current.get(existingId);
              if (pc) {
                pc.close();
                peerConnectionsRef.current.delete(existingId);
              }
            }
          }
        }
        setRemotePeers((prev) => {
          const next = new Map(prev);
          for (const existingId of Array.from(next.keys())) {
            if (!activeIds.has(existingId)) {
              next.delete(existingId);
            }
          }
          // 2. Immediately register or update active peers in remotePeers so participant drawer & chat stay accurate
          for (const p of activePeers) {
            const existing = next.get(p.id);
            next.set(p.id, {
              id: p.id,
              displayName: p.displayName || existing?.displayName || 'Participant',
              role: p.role || existing?.role || 'Learner',
              stream: existing?.stream || getOrCreateRemoteStream(p.id),
              trackVersion: existing?.trackVersion || 0,
              isSpeaking: existing?.isSpeaking || false,
              isMuted: p.isMuted ?? existing?.isMuted ?? false,
              isVideoOff: p.isVideoOff ?? existing?.isVideoOff ?? false,
            });
          }
          return next;
        });

        // 3. Establish RTCPeerConnection only for prioritized mesh peers
        await Promise.all(
          meshPeers.map(async (p) => {
            const isNewPeer = !peerConnectionsRef.current.has(p.id);
            const isOfferer = myUserId > p.id;
            const pc = createPeerConnection(p.id, p.displayName, p.role, isOfferer && isNewPeer);
            if (isNewPeer) {
              if (isOfferer) {
                await negotiateOfferWithPeer(p.id, pc);
              } else {
                // Fast fallback if the higher-ID peer hasn't sent an offer within 1.2s
                setTimeout(() => {
                  if (
                    isSubscribed &&
                    peerConnectionsRef.current.get(p.id) === pc &&
                    pc.signalingState === 'stable' &&
                    !pc.remoteDescription
                  ) {
                    negotiateOfferWithPeer(p.id, pc);
                  }
                }, 1200);
              }
            }
          })
        );
      },
      async (msg) => {
        if (!isSubscribed) return;
        try {
          const payload = (msg.data || {}) as {
            type?: RTCSdpType;
            sdp?: string;
            isMuted?: boolean;
            isVideoOff?: boolean;
            applyToAll?: boolean;
            muteAudio?: boolean;
            turnOffVideo?: boolean;
            text?: string;
            time?: string;
            id?: string;
            isFinal?: boolean;
            role?: string;
          };

          if (msg.type === 'offer' && payload.sdp) {
            // Ensure sender is visible in remotePeers immediately
            setRemotePeers((prev) => {
              if (prev.has(msg.senderId)) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, {
                id: msg.senderId,
                displayName: msg.senderName || 'Participant',
                role: msg.senderRole || 'Learner',
                stream: getOrCreateRemoteStream(msg.senderId),
                trackVersion: 0,
                isSpeaking: false,
                isMuted: false,
                isVideoOff: false,
              });
              return next;
            });

            const pc = createPeerConnection(
              msg.senderId,
              msg.senderName || 'Participant',
              msg.senderRole || 'Learner',
              false
            );

            // Polite peer glare collision resolution
            if (pc.signalingState !== 'stable') {
              if (myUserId > msg.senderId) {
                pendingRenegotiatePeersRef.current.add(msg.senderId);
                return; // Our in-flight offer takes priority
              }
              await pc.setLocalDescription({ type: 'rollback' });
            }

            await pc.setRemoteDescription(
              new RTCSessionDescription({ type: payload.type || 'offer', sdp: payload.sdp })
            );

            // Drain queued ICE candidates
            const queued = pendingIceCandidatesRef.current.get(msg.senderId) || [];
            for (const cand of queued) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              } catch {
                /* ignore */
              }
            }
            pendingIceCandidatesRef.current.delete(msg.senderId);

            if (mediaWarmupPromiseRef.current) {
              await Promise.race([
                mediaWarmupPromiseRef.current,
                new Promise<void>((resolve) => setTimeout(resolve, 450)),
              ]);
            }
            await attachLocalTracksToPc(pc, false);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(msg.senderId, 'answer', {
              type: answer.type,
              sdp: answer.sdp,
            });
          } else if (msg.type === 'answer' && payload.sdp) {
            const pc = peerConnectionsRef.current.get(msg.senderId);
            if (pc && pc.signalingState === 'have-local-offer') {
              await pc.setRemoteDescription(
                new RTCSessionDescription({ type: payload.type || 'answer', sdp: payload.sdp })
              );

              // Drain queued ICE candidates
              const queued = pendingIceCandidatesRef.current.get(msg.senderId) || [];
              for (const cand of queued) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                } catch {
                  /* ignore */
                }
              }
              pendingIceCandidatesRef.current.delete(msg.senderId);
            }
          } else if (msg.type === 'candidates' && Array.isArray(msg.data)) {
            const cands = msg.data as RTCIceCandidateInit[];
            const pc = peerConnectionsRef.current.get(msg.senderId);
            if (pc && pc.remoteDescription && pc.remoteDescription.type) {
              for (const cand of cands) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                } catch {
                  /* ignore */
                }
              }
            } else {
              const queue = pendingIceCandidatesRef.current.get(msg.senderId) || [];
              queue.push(...cands);
              pendingIceCandidatesRef.current.set(msg.senderId, queue);
            }
          } else if (msg.type === 'candidate' && msg.data) {
            const candidateInit = msg.data as RTCIceCandidateInit;
            const pc = peerConnectionsRef.current.get(msg.senderId);
            if (pc && pc.remoteDescription && pc.remoteDescription.type) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
              } catch {
                /* ignore */
              }
            } else {
              const queue = pendingIceCandidatesRef.current.get(msg.senderId) || [];
              queue.push(candidateInit);
              pendingIceCandidatesRef.current.set(msg.senderId, queue);
            }
          } else if (msg.type === 'room-ended') {
            handleRemoteHostEndedCallRef.current();
          } else if (msg.type === 'host-media-control') {
            if (!canEndCallForEveryone && (payload.applyToAll || msg.targetId === myUserId)) {
              const stateUpdate: { isMuted?: boolean; isVideoOff?: boolean } = {};
              if (payload.muteAudio) {
                isMutedRef.current = true;
                setIsMuted(true);
                setLocalIsSpeaking(false);
                localStreamRef.current?.getAudioTracks().forEach((t) => {
                  t.enabled = false;
                });
                stateUpdate.isMuted = true;
              }
              if (payload.turnOffVideo) {
                isVideoOffRef.current = true;
                setIsVideoOff(true);
                localStreamRef.current?.getVideoTracks().forEach((t) => {
                  t.enabled = false;
                });
                if (!screenStreamRef.current) {
                  stateUpdate.isVideoOff = true;
                }
              }
              if (Object.keys(stateUpdate).length > 0) {
                updateParticipantMediaState(cleanRoomName, myUserId, stateUpdate);
              }
              if (payload.muteAudio && payload.turnOffVideo) {
                setMediaDeviceWarning(
                  'The host muted your microphone and turned off your camera. You can turn them back on anytime.'
                );
              } else if (payload.muteAudio) {
                setMediaDeviceWarning(
                  'The host muted your microphone. You can turn it back on anytime.'
                );
              } else if (payload.turnOffVideo) {
                setMediaDeviceWarning(
                  'The host turned off your camera. You can turn it back on anytime.'
                );
              }
            }
          } else if (msg.type === 'mute-state') {
            setRemotePeers((prev) => {
              const existing = prev.get(msg.senderId);
              if (!existing) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, { ...existing, isMuted: Boolean(payload.isMuted) });
              return next;
            });
          } else if (msg.type === 'video-state') {
            setRemotePeers((prev) => {
              const existing = prev.get(msg.senderId);
              if (!existing) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, { ...existing, isVideoOff: Boolean(payload.isVideoOff) });
              return next;
            });
          } else if (msg.type === 'chat' && payload.text) {
            const createdAt = Number(
              (payload as { createdAt?: number }).createdAt || msg.createdAt || Date.now(),
            );
            const incomingMsg: ChatMessage = {
              id:
                payload.id ||
                `rtcchat_${msg.senderId}_${createdAt}_${Math.random().toString(36).slice(2, 6)}`,
              sender: msg.senderName || 'Participant',
              senderId: msg.senderId,
              role: msg.senderRole,
              text: payload.text || '',
              time:
                payload.time ||
                new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              createdAt,
            };
            appendRemoteChatMessageRef.current(incomingMsg);
          } else if (msg.type === 'caption' && payload.text) {
            handleRemoteCaptionReceivedRef.current({
              id: payload.id,
              identity: msg.senderId,
              speaker: msg.senderName || 'Participant',
              role: payload.role || msg.senderRole || 'Participant',
              text: payload.text,
              isFinal: Boolean(payload.isFinal),
              timestamp:
                payload.time ||
                new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            });
          } else if (msg.type === 'screenshare-auth' && msg.data) {
            handleScreenShareAuthReceivedRef.current(
              msg.data as {
                authorizedIds?: string[];
                targetIdentity?: string | null;
                allowed?: boolean;
              }
            );
          }
        } catch (err) {
          console.warn('[WebRTC Signaling] Notice:', err);
        }
      },
      () => {
        handleRemoteHostEndedCallRef.current();
      },
      {
        isHost: canEndCallForEveryone,
        notifyOnEmpty: isEventCall && !canEndCallForEveryone,
        courseId,
        eventId,
        onTranscriptEntry: (entry, senderId) => {
          handleRemoteTranscriptEntryRef.current(entry, senderId);
        },
      }
    );

    webrtcCleanupRef.current = leaveFirestoreRoom;

    return () => {
      isSubscribed = false;
      leaveFirestoreRoom();
      webrtcCleanupRef.current = null;
      for (const timer of disconnectTimersMap.values()) {
        clearTimeout(timer);
      }
      disconnectTimersMap.clear();
      for (const batchTimer of iceBatchTimersMap.values()) {
        clearTimeout(batchTimer);
      }
      iceBatchTimersMap.clear();
      iceBatchQueueMap.clear();
      for (const pc of peerConnectionsMap.values()) {
        pc.close();
      }
      peerConnectionsMap.clear();
      remoteStreamsMap.clear();
      pendingIceMap.clear();
      pendingRenegSet.clear();
    };
  }, [useLiveKitRoom, isConnecting, sessionAccessError, cleanRoomName, courseId, eventId, isEventCall, myUserId, displayName, roleLabel, effectiveRole, canEndCallForEveryone, isSpeaker, unlockNativeAudio]);

  // When local camera/mic finishes initializing, attach tracks to all already-connected peers and renegotiate cleanly
  useEffect(() => {
    if (useLiveKitRoom || !isLocalMediaReady || !localStreamRef.current) return;
    const micStream = localStreamRef.current;

    const findNegotiatedTransceiver = (pc: RTCPeerConnection, kind: 'audio' | 'video') => {
      const transceivers = pc.getTransceivers();
      return (
        transceivers.find(
          (t) =>
            t.currentDirection !== 'stopped' &&
            t.direction !== 'stopped' &&
            t.mid !== null &&
            (t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind)
        ) ||
        transceivers.find(
          (t) =>
            t.currentDirection !== 'stopped' &&
            t.direction !== 'stopped' &&
            (t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind)
        )
      );
    };

    peerConnectionsRef.current.forEach(async (pc, targetUserId) => {
      // Do not prematurely create uncommitted mid:null transceivers on an answerer still awaiting the remote offer
      if (!pc.remoteDescription && myUserId < targetUserId) {
        return;
      }

      let modified = false;

      const micAudioTrack = micStream.getAudioTracks()[0] || null;
      if (micAudioTrack) {
        const audioTransceiver = findNegotiatedTransceiver(pc, 'audio');
        if (audioTransceiver) {
          if (audioTransceiver.sender.track?.id !== micAudioTrack.id) {
            await audioTransceiver.sender.replaceTrack(micAudioTrack).catch(() => {});
            modified = true;
          }
          if (audioTransceiver.direction === 'recvonly' || audioTransceiver.direction === 'inactive') {
            audioTransceiver.direction = 'sendrecv';
            modified = true;
          }
        } else {
          try {
            pc.addTrack(micAudioTrack, micStream);
            modified = true;
          } catch {
            /* ignore */
          }
        }
      }

      const activeVideoStream = screenStreamRef.current?.getVideoTracks().length
        ? screenStreamRef.current
        : micStream;
      const activeVideoTrack = activeVideoStream.getVideoTracks()[0] || null;
      if (activeVideoTrack) {
        const videoTransceiver = findNegotiatedTransceiver(pc, 'video');
        if (videoTransceiver) {
          if (videoTransceiver.sender.track?.id !== activeVideoTrack.id) {
            await videoTransceiver.sender.replaceTrack(activeVideoTrack).catch(() => {});
            modified = true;
          }
          if (videoTransceiver.direction === 'recvonly' || videoTransceiver.direction === 'inactive') {
            videoTransceiver.direction = 'sendrecv';
            modified = true;
          }
        } else {
          try {
            pc.addTrack(activeVideoTrack, activeVideoStream);
            modified = true;
          } catch {
            /* ignore */
          }
        }
      }

      if (modified) {
        if (pc.signalingState === 'stable') {
          try {
            const offer = await pc.createOffer({
              offerToReceiveAudio: true,
              offerToReceiveVideo: true,
            });
            await pc.setLocalDescription(offer);
            await sendWebRtcSignal(cleanRoomName, {
              senderId: myUserId,
              senderName: displayName,
              senderRole: roleLabel,
              targetId: targetUserId,
              type: 'offer',
              data: { type: offer.type, sdp: offer.sdp },
            });
          } catch {
            /* ignore */
          }
        } else {
          pendingRenegotiatePeersRef.current.add(targetUserId);
        }
      }
    });
  }, [useLiveKitRoom, isLocalMediaReady, localMediaRevision, cleanRoomName, myUserId, displayName, roleLabel]);

  // Fast frontend mic mute control with automatic listen-only microphone acquisition on unmute
  const toggleMute = async () => {
    const nextMuted = !isMutedRef.current;

    if (!nextMuted && (!localStreamRef.current || localStreamRef.current.getAudioTracks().length === 0)) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const newAudioTrack = audioStream.getAudioTracks()[0];
        if (newAudioTrack) {
          if (!localStreamRef.current) {
            localStreamRef.current = audioStream;
          } else {
            localStreamRef.current.addTrack(newAudioTrack);
          }
          setMediaDeviceWarning(null);
          for (const [targetUserId, pc] of peerConnectionsRef.current.entries()) {
            const transceivers = pc.getTransceivers();
            const audioTransceiver =
              transceivers.find(
                (t) =>
                  t.currentDirection !== 'stopped' &&
                  t.direction !== 'stopped' &&
                  t.mid !== null &&
                  (t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio')
              ) ||
              transceivers.find(
                (t) =>
                  t.currentDirection !== 'stopped' &&
                  t.direction !== 'stopped' &&
                  (t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio')
              );
            let needsOffer = false;
            if (audioTransceiver) {
              await audioTransceiver.sender.replaceTrack(newAudioTrack).catch(() => {});
              if (audioTransceiver.direction === 'recvonly' || audioTransceiver.direction === 'inactive') {
                audioTransceiver.direction = 'sendrecv';
                needsOffer = true;
              }
            } else {
              pc.addTrack(newAudioTrack, localStreamRef.current);
              needsOffer = true;
            }
            if (needsOffer) {
              if (pc.signalingState === 'stable') {
                try {
                  const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
                  await pc.setLocalDescription(offer);
                  await sendWebRtcSignal(cleanRoomName, {
                    senderId: myUserId,
                    senderName: displayName,
                    senderRole: roleLabel,
                    targetId: targetUserId,
                    type: 'offer',
                    data: { type: offer.type, sdp: offer.sdp },
                  });
                } catch {
                  /* ignore */
                }
              } else {
                pendingRenegotiatePeersRef.current.add(targetUserId);
              }
            }
          }
        }
      } catch {
        setMediaDeviceWarning('Microphone access was denied. Allow mic permission in browser settings to speak.');
        return;
      }
    }

    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (nextMuted) {
      setLocalIsSpeaking(false);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    updateParticipantMediaState(cleanRoomName, myUserId, { isMuted: nextMuted });
  };

  // Helper to push any video track (camera or screen share) onto every peer's video transceiver with renegotiation when needed
  const pushVideoTrackToAllPeers = useCallback(
    async (newTrack: MediaStreamTrack | null, ownerStream?: MediaStream | null) => {
      for (const [targetUserId, pc] of peerConnectionsRef.current.entries()) {
        const transceivers = pc.getTransceivers();
        const videoTransceiver =
          transceivers.find(
            (t) =>
              t.currentDirection !== 'stopped' &&
              t.direction !== 'stopped' &&
              t.mid !== null &&
              (t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video')
          ) ||
          transceivers.find(
            (t) =>
              t.currentDirection !== 'stopped' &&
              t.direction !== 'stopped' &&
              (t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video')
          );

        let needsOffer = false;
        if (videoTransceiver) {
          await videoTransceiver.sender.replaceTrack(newTrack).catch(() => {});
          if (
            newTrack &&
            (videoTransceiver.direction === 'recvonly' || videoTransceiver.direction === 'inactive')
          ) {
            videoTransceiver.direction = 'sendrecv';
            needsOffer = true;
          }
        } else if (newTrack && ownerStream) {
          try {
            pc.addTrack(newTrack, ownerStream);
            needsOffer = true;
          } catch {
            /* ignore */
          }
        }

        if (needsOffer) {
          if (pc.signalingState === 'stable') {
            try {
              const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
              await pc.setLocalDescription(offer);
              await sendWebRtcSignal(cleanRoomName, {
                senderId: myUserId,
                senderName: displayName,
                senderRole: roleLabel,
                targetId: targetUserId,
                type: 'offer',
                data: { type: offer.type, sdp: offer.sdp },
              });
            } catch {
              /* ignore */
            }
          } else {
            pendingRenegotiatePeersRef.current.add(targetUserId);
          }
        }
      }
    },
    [cleanRoomName, myUserId, displayName, roleLabel]
  );

  // Fast camera toggle control with automatic camera acquisition when user joined audio-only
  const toggleVideo = async () => {
    const next = !isVideoOffRef.current;

    if (!next) {
      const hasLiveCam = Boolean(
        localStreamRef.current?.getVideoTracks().some((t) => t.readyState !== 'ended')
      );
      if (!hasLiveCam) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          });
          const newCamTrack = camStream.getVideoTracks()[0];
          if (newCamTrack) {
            if (!localStreamRef.current) {
              localStreamRef.current = camStream;
            } else {
              localStreamRef.current.addTrack(newCamTrack);
            }
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = localStreamRef.current;
            }
            setMediaDeviceWarning(null);
            if (!screenStreamRef.current) {
              await pushVideoTrackToAllPeers(newCamTrack, localStreamRef.current);
            }
          }
        } catch {
          setMediaDeviceWarning('Camera permission denied or no camera detected. Audio remains active.');
          return;
        }
      }
    }

    isVideoOffRef.current = next;
    setIsVideoOff(next);
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = !next;
      });
    }
    if (!screenStreamRef.current) {
      updateParticipantMediaState(cleanRoomName, myUserId, { isVideoOff: next });
    }
  };

  // Standardized Microphone Option switcher (Default / Speaker / Headset) — filters out virtual OS drivers like Microsoft Teams Audio
  const handleSelectMicPreset = useCallback(async (preset: MicAudioPreset) => {
    setSelectedMicPreset(preset);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) return;

    try {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
      const realInputs = devices.filter(
        (d) => d.kind === 'audioinput' && d.deviceId && !VIRTUAL_DEVICE_REGEX.test(d.label || '')
      );
      const realOutputs = devices.filter(
        (d) => d.kind === 'audiooutput' && d.deviceId && !VIRTUAL_DEVICE_REGEX.test(d.label || '')
      );

      let targetInput: MediaDeviceInfo | undefined;
      let targetOutput: MediaDeviceInfo | undefined;
      let fallbackNotice: string | null = null;

      if (preset === 'headset') {
        targetInput = realInputs.find((d) => HEADSET_DEVICE_REGEX.test(d.label || ''));
        targetOutput = realOutputs.find((d) => HEADSET_DEVICE_REGEX.test(d.label || ''));
        if (!targetInput && !targetOutput) {
          targetInput = realInputs.find((d) => d.deviceId === 'default') || realInputs[0];
          targetOutput = realOutputs.find((d) => d.deviceId === 'default') || realOutputs[0];
          fallbackNotice = 'Headset selected — using default audio until a wired or Bluetooth headset is connected.';
        }
      } else if (preset === 'speaker') {
        targetInput =
          realInputs.find(
            (d) =>
              SPEAKER_DEVICE_REGEX.test(d.label || '') &&
              !HEADSET_DEVICE_REGEX.test(d.label || '')
          ) ||
          realInputs.find((d) => !HEADSET_DEVICE_REGEX.test(d.label || '') && d.deviceId !== 'communications') ||
          realInputs[0];
        targetOutput =
          realOutputs.find(
            (d) =>
              SPEAKER_DEVICE_REGEX.test(d.label || '') &&
              !HEADSET_DEVICE_REGEX.test(d.label || '')
          ) ||
          realOutputs.find((d) => d.deviceId === 'default') ||
          realOutputs[0];
      } else {
        targetInput =
          realInputs.find((d) => d.deviceId === 'default' && !VIRTUAL_DEVICE_REGEX.test(d.label || '')) ||
          realInputs.find((d) => d.deviceId !== 'communications') ||
          realInputs[0];
        targetOutput =
          realOutputs.find((d) => d.deviceId === 'default' && !VIRTUAL_DEVICE_REGEX.test(d.label || '')) ||
          realOutputs[0];
      }

      if (useLiveKitRoomRef.current && lkRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        const room = lkRoomRef.current;
        if (targetInput?.deviceId) {
          await room.switchActiveDevice('audioinput', targetInput.deviceId).catch(async () => {
            const micPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
            const micTrack = micPub?.track as LocalAudioTrack | undefined;
            if (micTrack) {
              await micTrack.restartTrack({
                deviceId: { ideal: targetInput!.deviceId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              });
            }
          });
        }
        if (targetOutput?.deviceId && 'setSinkId' in HTMLMediaElement.prototype) {
          await room.switchActiveDevice('audiooutput', targetOutput.deviceId).catch(() => {});
        }
      } else {
        const audioConstraints: MediaTrackConstraints = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(targetInput?.deviceId ? { deviceId: { ideal: targetInput.deviceId } } : {}),
        };
        const result = await requestUserMediaPermission({ audio: audioConstraints });
        if (result.ok) {
          const newAudioTrack = result.stream.getAudioTracks()[0];
          if (newAudioTrack) {
            newAudioTrack.enabled = !isMutedRef.current;
            if (localStreamRef.current) {
              localStreamRef.current.getAudioTracks().forEach((old) => {
                localStreamRef.current?.removeTrack(old);
                old.stop();
              });
              localStreamRef.current.addTrack(newAudioTrack);
            } else {
              localStreamRef.current = result.stream;
            }
            for (const pc of peerConnectionsRef.current.values()) {
              const audioSender = pc.getSenders().find((s) => s.track?.kind === 'audio');
              if (audioSender) {
                await audioSender.replaceTrack(newAudioTrack).catch(() => {});
              }
            }
          }
        }
        if (targetOutput?.deviceId && typeof document !== 'undefined') {
          const mediaEls = document.querySelectorAll('audio, video');
          mediaEls.forEach((el) => {
            const sinkEl = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
            if (typeof sinkEl.setSinkId === 'function') {
              void sinkEl.setSinkId(targetOutput!.deviceId).catch(() => {});
            }
          });
        }
      }

      if (fallbackNotice) {
        setMediaDeviceWarning(fallbackNotice);
      } else {
        setMediaDeviceWarning(null);
      }
    } catch {
      setMediaDeviceWarning('Could not switch microphone option right now. Your current audio remains active.');
    }
  }, []);

  // Standardized Camera Option switcher (Front / Back / External Camera) — excludes virtual cameras
  const handleSelectCameraPreset = useCallback(
    async (preset: CameraPreset) => {
      setSelectedCameraPreset(preset);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices) return;

      try {
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
        const realCameras = devices.filter(
          (d) => d.kind === 'videoinput' && d.deviceId && !VIRTUAL_DEVICE_REGEX.test(d.label || '')
        );

        let targetCam: MediaDeviceInfo | undefined;
        let facingMode: 'user' | 'environment' | undefined;

        if (preset === 'front') {
          facingMode = 'user';
          targetCam =
            realCameras.find(
              (d) =>
                FRONT_CAMERA_REGEX.test(d.label || '') &&
                !BACK_CAMERA_REGEX.test(d.label || '') &&
                !EXTERNAL_CAMERA_REGEX.test(d.label || '')
            ) || realCameras.find((d) => !BACK_CAMERA_REGEX.test(d.label || ''));
        } else if (preset === 'back') {
          facingMode = 'environment';
          targetCam = realCameras.find((d) => BACK_CAMERA_REGEX.test(d.label || ''));
        } else {
          targetCam =
            realCameras.find((d) => EXTERNAL_CAMERA_REGEX.test(d.label || '')) ||
            realCameras.find(
              (d) => !FRONT_CAMERA_REGEX.test(d.label || '') && !BACK_CAMERA_REGEX.test(d.label || '')
            ) ||
            (realCameras.length > 1 ? realCameras[realCameras.length - 1] : undefined);

          if (!targetCam) {
            setMediaDeviceWarning(
              'No external camera detected. Connect a USB or external webcam and select External Camera again.'
            );
            return;
          }
        }

        if (useLiveKitRoomRef.current && lkRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
          const room = lkRoomRef.current;
          const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
          const camTrack = camPub?.track as LocalVideoTrack | undefined;

          if (targetCam?.deviceId && preset === 'external') {
            await room.switchActiveDevice('videoinput', targetCam.deviceId).catch(async () => {
              if (camTrack) {
                await camTrack.restartTrack({ deviceId: { exact: targetCam!.deviceId } });
              }
            });
          } else if (camTrack) {
            await camTrack
              .restartTrack(
                targetCam?.deviceId
                  ? { deviceId: { ideal: targetCam.deviceId }, ...(facingMode ? { facingMode } : {}) }
                  : { facingMode: facingMode || 'user' }
              )
              .catch(async () => {
                if (targetCam?.deviceId) {
                  await room.switchActiveDevice('videoinput', targetCam.deviceId).catch(() => {});
                }
              });
          } else if (targetCam?.deviceId) {
            await room.switchActiveDevice('videoinput', targetCam.deviceId).catch(() => {});
          }
          setMediaDeviceWarning(null);
          return;
        }

        const videoConstraints: MediaTrackConstraints =
          preset === 'external' && targetCam?.deviceId
            ? { deviceId: { exact: targetCam.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : targetCam?.deviceId
              ? {
                  deviceId: { ideal: targetCam.deviceId },
                  ...(facingMode ? { facingMode: { ideal: facingMode } } : {}),
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                }
              : {
                  facingMode: { ideal: facingMode || 'user' },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                };

        const result = await requestUserMediaPermission({ video: videoConstraints });
        if (!result.ok) {
          setMediaDeviceWarning(
            preset === 'back'
              ? 'Back camera is not available on this device. Keeping your current camera active.'
              : 'Could not switch camera. Please check camera permission and try again.'
          );
          return;
        }

        const newCamTrack = result.stream.getVideoTracks()[0];
        if (newCamTrack) {
          newCamTrack.enabled = !isVideoOffRef.current;
          if (localStreamRef.current) {
            localStreamRef.current.getVideoTracks().forEach((old) => {
              localStreamRef.current?.removeTrack(old);
              old.stop();
            });
            localStreamRef.current.addTrack(newCamTrack);
          } else {
            localStreamRef.current = result.stream;
          }
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
          }
          if (!screenStreamRef.current) {
            await pushVideoTrackToAllPeers(newCamTrack, localStreamRef.current);
          }
          setMediaDeviceWarning(null);
        }
      } catch {
        setMediaDeviceWarning('Could not switch camera option right now. Your current video remains active.');
      }
    },
    [pushVideoTrackToAllPeers]
  );

  // Native browser screen share control
  const toggleScreenShare = async () => {
    const stopSharingCleanup = async () => {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      setIsScreenSharing(false);
      const camTrack = localStreamRef.current?.getVideoTracks().find((t) => t.readyState !== 'ended') || null;
      await pushVideoTrackToAllPeers(camTrack, localStreamRef.current);
      const restoreVideoOff = isVideoOffRef.current;
      wasVideoOffBeforeShareRef.current = false;
      updateParticipantMediaState(cleanRoomName, myUserId, { isVideoOff: restoreVideoOff });
    };

    if (isScreenSharing) {
      await stopSharingCleanup();
    } else {
      if (!canShareScreen) {
        setMediaDeviceWarning('Screen sharing is restricted to hosts, guest speakers, and host-authorized participants.');
        return;
      }
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getDisplayMedia !== 'function'
      ) {
        setMediaDeviceWarning('Screen sharing is not supported in this browser. Try Chrome or Edge on desktop.');
        return;
      }
      try {
        let screenStream: MediaStream;
        try {
          screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
          });
        } catch (firstErr) {
          const name = firstErr instanceof DOMException ? firstErr.name : '';
          if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'AbortError') {
            throw firstErr;
          }
          screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        }

        screenStreamRef.current = screenStream;
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = screenStream;
        }
        wasVideoOffBeforeShareRef.current = isVideoOffRef.current;
        setIsScreenSharing(true);
        setMediaDeviceWarning(null);
        // Ensure remote tiles show the shared screen even if sender's camera was off
        updateParticipantMediaState(cleanRoomName, myUserId, { isVideoOff: false });

        const screenTrack = screenStream.getVideoTracks()[0];
        if (screenTrack) {
          screenTrack.onended = () => {
            stopSharingCleanup().catch(() => {});
          };
          await pushVideoTrackToAllPeers(screenTrack, screenStream);
        }
      } catch (err) {
        console.warn('Screen share cancelled or restricted:', err);
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          if (typeof window !== 'undefined' && window.self !== window.top) {
            setShowScreenShareNotice(true);
          } else {
            setMediaDeviceWarning('Screen sharing permission was cancelled or blocked by your browser.');
          }
        } else if (name === 'NotFoundError') {
          setMediaDeviceWarning('No shareable screen or window source was found.');
        }
      }
    }
  };

  // Hand raise control: toggles state and notifies room
  const toggleRaiseHand = () => {
    setHandRaised((prev) => !prev);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedText = newMessage.trim();
    if (!cleanedText) return;

    const now = Date.now();
    const senderIdentity =
      useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected
        ? lkRoomRef.current.localParticipant.identity
        : myUserId;
    const msgId = `msg_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const timeStr = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const messageObj: ChatMessage = {
      id: msgId,
      sender: displayName,
      senderId: senderIdentity,
      role: roleLabel,
      text: cleanedText,
      time: timeStr,
      createdAt: now,
    };

    setChatMessages((prev) => mergeDeduplicatedChat(prev, [messageObj]));
    setNewMessage('');

    const persistedPayload: PersistedRoomChatMessage = {
      id: msgId,
      sender: displayName,
      senderId: senderIdentity,
      role: roleLabel,
      text: cleanedText,
      time: timeStr,
      createdAt: now,
    };
    void postPersistentRoomChat(effectiveRoomName, persistedPayload, { courseId, eventId });

    if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
      try {
        const packet = JSON.stringify({
          kind: 'bp-chat',
          ...persistedPayload,
        });
        lkRoomRef.current.localParticipant
          .publishData(new TextEncoder().encode(packet), { reliable: true })
          .catch(() => {});
      } catch {
        /* ignore */
      }
    } else {
      void sendWebRtcSignal(cleanRoomName, {
        senderId: myUserId,
        senderName: displayName,
        senderRole: roleLabel,
        targetId: null,
        type: 'chat',
        data: { id: msgId, text: cleanedText, time: timeStr, createdAt: now },
      });
    }
  };

  const syncAttendanceEngagement = useCallback(
    (opts?: { isLeaving?: boolean; endClass?: boolean }) => {
      const elapsedMs = Date.now() - sessionStartTimeRef.current;
      const durationMins = Math.max(1, Math.round(elapsedMs / 60000));
      const targetCourseId = courseId || eventId || cleanRoomName;
      const guestIdentity = !currentUser ? getStoredGuestIdentity() : null;
      const targetUserId =
        currentUser?.id ||
        guestIdentity?.id ||
        `guest_${(displayName || 'Guest').replace(/\s+/g, '_')}`;
      const targetUserName = currentUser?.name || displayName || 'Learner';
      const targetUserEmail = currentUser?.email || guestIdentity?.email || undefined;
      const targetRole: "student" | "instructor" = effectiveRole === "instructor" ? "instructor" : "student";
      const targetRoleLabel =
        isHost || effectiveRole === "instructor"
          ? "Host / Instructor"
          : isSpeaker
          ? "Guest Speaker"
          : effectiveRole === "guest" || !currentUser
          ? "Guest"
          : "Attendee";
      const checkInIso = new Date(sessionStartTimeRef.current).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const checkOutIso = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      return recordLiveOnlineEngagement({
        courseId: targetCourseId,
        eventId,
        roomName: cleanRoomName,
        courseTitle: eventTitle || courseTitle || undefined,
        sessionTitle: isEventCall
          ? `Live Event: ${sessionDisplayTitle}`
          : `Live Online Class: ${sessionDisplayTitle}`,
        userId: targetUserId,
        userName: targetUserName,
        userEmail: targetUserEmail,
        role: targetRole,
        participantRoleLabel: targetRoleLabel,
        durationMinutes: durationMins,
        checkInTime: checkInIso,
        checkOutTime: checkOutIso,
        location: isEventCall ? 'Live Event' : 'Live Online Classroom',
        isLeaving: opts?.isLeaving,
        endClass: opts?.endClass,
      }).catch(() => {});
    },
    [courseId, courseTitle, eventId, eventTitle, isEventCall, sessionDisplayTitle, cleanRoomName, currentUser, displayName, effectiveRole, isHost, isSpeaker, recordLiveOnlineEngagement],
  );

  // Record check-in ONCE when entering and check-out ONCE when leaving/ending (never loops on context re-renders)
  const syncAttendanceEngagementRef = useRef(syncAttendanceEngagement);
  useEffect(() => {
    syncAttendanceEngagementRef.current = syncAttendanceEngagement;
  }, [syncAttendanceEngagement]);
  const hasCheckedInRef = useRef(false);
  const hasCheckedOutRef = useRef(false);

  const recordCheckOutOnce = useCallback((opts?: { endClass?: boolean }) => {
    if (hasCheckedOutRef.current) return Promise.resolve();
    hasCheckedOutRef.current = true;
    return syncAttendanceEngagementRef.current({ isLeaving: true, endClass: opts?.endClass });
  }, []);

  useEffect(() => {
    if (!hasCheckedInRef.current) {
      hasCheckedInRef.current = true;
      void syncAttendanceEngagementRef.current();
    }
    return () => {
      void recordCheckOutOnce();
    };
  }, [recordCheckOutOnce]);

  // Clean up local streams, pre-captured tracks, WebRTC connections, and storage
  const cleanupLocalMediaAndConnections = useCallback(() => {
    preCaptureAudioPromiseRef.current = null;
    preCaptureVideoPromiseRef.current = null;
    if (preCapturedAudioTrackRef.current) {
      preCapturedAudioTrackRef.current.stop();
      preCapturedAudioTrackRef.current = null;
    }
    if (preCapturedVideoTrackRef.current) {
      preCapturedVideoTrackRef.current.stop();
      preCapturedVideoTrackRef.current = null;
    }
    if (webrtcCleanupRef.current) {
      webrtcCleanupRef.current();
      webrtcCleanupRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (activeLiveKitScreenStreamRef.current) {
      activeLiveKitScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      activeLiveKitScreenStreamRef.current = null;
    }
    for (const pc of peerConnectionsRef.current.values()) {
      pc.close();
    }
    peerConnectionsRef.current.clear();
    remoteStreamsRef.current.clear();
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(`bp_active_room_${cleanRoomName}`);
        if (courseId) sessionStorage.removeItem(`bp_active_room_${courseId}`);
      } catch {
        /* ignore */
      }
    }
  }, [cleanRoomName, courseId]);

  // Terminates the course's or event's active live session in global state & backend
  const terminateCourseLiveSession = async () => {
    await endLiveClassSessionApi(cleanRoomName, eventId ? undefined : courseId).catch(console.error);
    if (eventId) {
      await endEventLiveSession(eventId).catch(console.error);
    }
    if (courseId && !eventId) {
      const now = Date.now();
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(`bp_course_live_ended_${courseId}`, String(now));
        } catch {
          /* ignore */
        }
      }
      if (endLiveClassSession) {
        await endLiveClassSession(courseId).catch(console.error);
      } else {
        setScheduleEvents((prev) =>
          prev.map((e) =>
            e.courseId === courseId
              ? { ...e, isActive: false, endedAt: now, updatedAt: now }
              : e,
          ),
        );
        const activeEvts = scheduleEvents.filter(
          (e) => e.courseId === courseId && e.isActive,
        );
        for (const evt of activeEvts) {
          await updateScheduleEvent(evt.id, {
            isActive: false,
            endedAt: now,
            updatedAt: now,
          }).catch(console.error);
        }
      }
    }
  };

  // Handles host ending the call remotely for everyone else
  const handleRemoteHostEndedCall = useCallback(() => {
    if (isEndingSessionRef.current) return;
    isEndingSessionRef.current = true;
    liveKitDisconnectRef.current?.();
    cleanupLocalMediaAndConnections();
    recordCheckOutOnce();

    if (courseId && !eventId) {
      const now = Date.now();
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(`bp_course_live_ended_${courseId}`, String(now));
        } catch {
          /* ignore */
        }
      }
      setScheduleEvents((prev) =>
        prev.map((e) =>
          e.courseId === courseId
            ? { ...e, isActive: false, endedAt: now, updatedAt: now }
            : e,
        ),
      );
    }

    const isStandaloneLivePage =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/live');

    if (!isStandaloneLivePage && !eventId && courseId && onClose) {
      onClose();
      return;
    }

    setCallEndedByHostNotice(true);
  }, [cleanupLocalMediaAndConnections, courseId, eventId, onClose, setScheduleEvents, recordCheckOutOnce]);

  useEffect(() => {
    handleRemoteHostEndedCallRef.current = handleRemoteHostEndedCall;
  }, [handleRemoteHostEndedCall]);

  // Leave Only (Any participant leaving the call while keeping it open for others unless the room is now empty)
  const handleLeave = async () => {
    if (isEndingSessionRef.current) return;
    isEndingSessionRef.current = true;

    const wasUsingLiveKit = useLiveKitRoomRef.current;
    const isLiveKitNowEmpty = wasUsingLiveKit
      ? lkRoomRef.current.remoteParticipants.size === 0
      : false;

    liveKitDisconnectRef.current?.();
    cleanupLocalMediaAndConnections();
    const checkoutPromise = recordCheckOutOnce();

    if (wasUsingLiveKit) {
      leaveWebRtcRoomAndCheckEmpty(cleanRoomName, myUserId, { isHost: canEndCallForEveryone }).catch(() => {});
      if (isLiveKitNowEmpty) {
        terminateCourseLiveSession().catch(() => {});
      }
    } else {
      leaveWebRtcRoomAndCheckEmpty(cleanRoomName, myUserId, { isHost: canEndCallForEveryone })
        .then(({ isRoomNowEmpty }) => {
          if (isRoomNowEmpty) {
            terminateCourseLiveSession().catch(() => {});
          }
        })
        .catch(() => {});
    }

    // Guest teachers / guest speakers redirect to the home page on leave
    if (isSpeaker && typeof window !== 'undefined' && window.location.pathname.startsWith('/live')) {
      await Promise.race([checkoutPromise, new Promise((resolve) => setTimeout(resolve, 800))]);
      window.location.href = '/';
      return;
    }

    if (onLeaveOnly) {
      onLeaveOnly();
    } else if (onClose) {
      onClose();
    }
  };

  // End Call for Everyone (Strictly restricted to the event/classroom admin):
  // Broadcasts room-ended immediately over LiveKit DataChannel + SSE and persists room/session closure
  const handleEndClassForEveryone = async () => {
    if (!canEndCallForEveryone) {
      void handleLeave();
      return;
    }
    if (isEndingSessionRef.current) return;
    isEndingSessionRef.current = true;

    // Instant DataChannel broadcast to all LiveKit participants before disconnecting
    try {
      if (lkRoomRef.current && lkRoomRef.current.state === 'connected') {
        const endSignal = JSON.stringify({
          kind: 'bp-room-ended',
          senderIdentity: lkRoomRef.current.localParticipant.identity,
        });
        await lkRoomRef.current.localParticipant.publishData(
          new TextEncoder().encode(endSignal),
          { reliable: true }
        );
      }
    } catch {
      /* ignore */
    }

    // Immediately stop camera/mic hardware lights
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
    }

    liveKitDisconnectRef.current?.();
    cleanupLocalMediaAndConnections();

    await Promise.race([
      Promise.allSettled([
        endWebRtcClassroom(cleanRoomName, myUserId),
        terminateCourseLiveSession(),
        recordCheckOutOnce({ endClass: true }),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);

    if (onClose) {
      onClose();
    } else if (onLeaveOnly) {
      onLeaveOnly();
    }
  };

  const handleProfileReceived = useCallback((identity: string, profile: LiveKitSyncedProfile) => {
    setLiveKitProfiles((prev) => ({
      ...prev,
      [identity]: profile,
    }));
  }, []);

  const localProfilePayload = useMemo<LiveKitSyncedProfile>(
    () => ({
      displayName,
      role: effectiveRole,
      isGuestSpeaker: isSpeaker,
      isGuest: effectiveRole === 'guest',
    }),
    [displayName, effectiveRole, isSpeaker]
  );

  const handleLeaveRef = useRef<() => void>(() => {});
  const handleEndClassForEveryoneRef = useRef<() => void>(() => {});
  useEffect(() => {
    handleLeaveRef.current = () => {
      void handleLeave();
    };
    handleEndClassForEveryoneRef.current = () => {
      void handleEndClassForEveryone();
    };
  });

  const stableHandleLeave = useCallback(() => {
    handleLeaveRef.current();
  }, []);

  const stableHandleEndForAll = useCallback(() => {
    handleEndClassForEveryoneRef.current();
  }, []);

  const handleHostControlParticipantMedia = useCallback(
    async (
      targetId: string | null,
      options: { muteAudio?: boolean; turnOffVideo?: boolean; applyToAll?: boolean },
    ) => {
      if (!canEndCallForEveryone) return;
      const applyToAll = Boolean(options.applyToAll);
      const muteAudio = Boolean(options.muteAudio);
      const turnOffVideo = Boolean(options.turnOffVideo);
      if (!muteAudio && !turnOffVideo) return;

      const senderIdentity =
        useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected
          ? lkRoomRef.current.localParticipant.identity
          : myUserId;

      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-host-media-control',
            targetIdentity: applyToAll ? null : targetId,
            applyToAll,
            muteAudio,
            turnOffVideo,
            senderIdentity,
            senderName: displayNameRef.current,
          });
          await lkRoomRef.current.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore data channel notice */
        }
      } else {
        setRemotePeers((prev) => {
          const next = new Map(prev);
          next.forEach((peer, id) => {
            if (applyToAll || id === targetId) {
              next.set(id, {
                ...peer,
                isMuted: muteAudio ? true : peer.isMuted,
                isVideoOff: turnOffVideo ? true : peer.isVideoOff,
              });
            }
          });
          return next;
        });

        void sendWebRtcSignal(cleanRoomName, {
          senderId: myUserId,
          senderName: displayNameRef.current,
          senderRole: roleLabel,
          targetId: applyToAll ? null : targetId,
          type: 'host-media-control',
          data: { applyToAll, muteAudio, turnOffVideo },
        });
      }

      void centralApiClient('/api/livekit/mute-participant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: cleanRoomName,
          room: cleanRoomName,
          participantIdentity: applyToAll ? undefined : targetId,
          targetId: applyToAll ? undefined : targetId,
          role: effectiveRole,
          isHost: canEndCallForEveryone,
          isGuestSpeaker: isSpeaker,
          applyToAll,
          muteAll: applyToAll && muteAudio,
          videoOffAll: applyToAll && turnOffVideo,
          mediaKind: muteAudio && turnOffVideo ? 'all' : turnOffVideo ? 'video' : 'audio',
          muted: muteAudio,
          videoOff: turnOffVideo,
          senderId: senderIdentity,
          senderName: displayNameRef.current,
        }),
      }).catch(() => {});
    },
    [canEndCallForEveryone, cleanRoomName, effectiveRole, isSpeaker, myUserId, roleLabel],
  );

  const liveKitConnectOptions = useMemo(
    () => ({
      autoSubscribe: true,
      maxRetries: 8,
      websocketTimeout: 25000,
      peerConnectionTimeout: 25000,
    }),
    []
  );

  const handleRegenerateTokenRef = useRef<() => void>(() => {});
  useEffect(() => {
    handleRegenerateTokenRef.current = () => {
      void handleRegenerateToken();
    };
  });

  const handleLiveKitDisconnected = useCallback((reason?: DisconnectReason) => {
    if (isEndingSessionRef.current) return;
    if (reason === DisconnectReason.ROOM_DELETED) {
      handleRemoteHostEndedCallRef.current();
      return;
    }
    if (reason === DisconnectReason.CLIENT_INITIATED) {
      return;
    }
    // Never kick participants out on transient connection drops or large-room SFU hiccups; reconnect automatically
    setMediaDeviceWarning('Connection interrupted — reconnecting to live call...');
    setTimeout(() => {
      if (!isEndingSessionRef.current && isMountedActiveRef.current) {
        handleRegenerateTokenRef.current();
      }
    }, 650);
  }, []);

  const handleLiveKitMediaDeviceFailure = useCallback((failure?: unknown, kind?: unknown) => {
    console.warn('LiveKit media device issue:', failure, kind);
    if (isScreenShareActionRef.current || Date.now() < screenShareErrorSuppressUntilRef.current) {
      return;
    }
    // LiveKit components sometimes emit MediaDevicesError with kind === undefined during screen share or device menu switches
    if (kind === undefined || kind === null) {
      return;
    }
    if (kind === 'audioinput') {
      setMediaDeviceWarning(
        'Microphone was not detected or was blocked. Tap Allow Mic to grant permission.'
      );
      return;
    }
    if (kind === 'videoinput') {
      setMediaDeviceWarning(
        'Camera was not detected or was blocked. Tap Allow Camera to grant permission. Your microphone remains active.'
      );
    }
  }, []);

  const handleLiveKitError = useCallback((err: Error) => {
    console.warn('LiveKit connection warning:', err);
    if (isScreenShareActionRef.current || Date.now() < screenShareErrorSuppressUntilRef.current) {
      return;
    }
    const msg = err?.message?.toLowerCase() || '';
    if (msg.includes('screen') || msg.includes('display')) {
      return;
    }
    const isMediaErr =
      msg.includes('permission') ||
      msg.includes('device') ||
      msg.includes('notfound') ||
      msg.includes('notreadable') ||
      msg.includes('notallowed') ||
      msg.includes('overconstrained') ||
      msg.includes('could not start') ||
      msg.includes('camera') ||
      msg.includes('microphone') ||
      msg.includes('abort');
    if (isMediaErr) {
      setMediaDeviceWarning(
        'Camera or microphone could not be started automatically. Use the controls below to enable it.'
      );
      return;
    }
    if (lkRoomRef.current.state === ConnectionState.Disconnected && !isEndingSessionRef.current) {
      setUseLiveKitRoom(false);
      setToken(null);
    }
  }, []);

  const handleLiveKitRoomEndedSignal = useCallback(() => {
    handleRemoteHostEndedCallRef.current();
  }, []);

  const handleLiveKitMediaWarning = useCallback((msg: string) => {
    setMediaDeviceWarning(msg);
  }, []);

  const handleLiveKitLocalMediaStateChange = useCallback(
    (state: { isMuted: boolean; isVideoOff: boolean; isScreenSharing?: boolean }) => {
      const wasMuted = isMutedRef.current;
      isMutedRef.current = state.isMuted;
      setIsMuted(state.isMuted);
      isVideoOffRef.current = state.isVideoOff;
      setIsVideoOff(state.isVideoOff);
      if (typeof state.isScreenSharing === 'boolean') {
        setIsScreenSharing(state.isScreenSharing);
      }
      if (wasMuted && !state.isMuted) {
        setSpeechRetryNonce((n) => n + 1);
      }
    },
    []
  );

  const cleanupLiveKitScreenShare = useCallback(async (targetRoom?: Room) => {
    const room = targetRoom || lkRoomRef.current;
    if (room && room.state === ConnectionState.Connected) {
      const pubVideo = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      if (pubVideo?.track) {
        await room.localParticipant.unpublishTrack(pubVideo.track, true).catch(() => {});
      }
      const pubAudio = room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio);
      if (pubAudio?.track) {
        await room.localParticipant.unpublishTrack(pubAudio.track, true).catch(() => {});
      }
      if (room.localParticipant.isScreenShareEnabled) {
        await room.localParticipant.setScreenShareEnabled(false).catch(() => {});
      }
    }
    if (activeLiveKitScreenStreamRef.current) {
      activeLiveKitScreenStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          /* ignore */
        }
      });
      activeLiveKitScreenStreamRef.current = null;
    }
    setIsScreenSharing(false);
  }, []);

  const handleScreenShareAuthReceived = useCallback(
    (payload: { authorizedIds?: string[]; targetIdentity?: string | null; allowed?: boolean }) => {
      let nextList: string[] = authorizedScreenSharersRef.current;
      if (Array.isArray(payload.authorizedIds)) {
        nextList = payload.authorizedIds;
      } else if (payload.targetIdentity) {
        nextList = payload.allowed
          ? Array.from(new Set([...authorizedScreenSharersRef.current, payload.targetIdentity]))
          : authorizedScreenSharersRef.current.filter((id) => id !== payload.targetIdentity);
      }
      authorizedScreenSharersRef.current = nextList;
      setAuthorizedScreenSharers(nextList);

      const isSelfAllowed =
        canEndCallForEveryone ||
        isSpeaker ||
        nextList.some(
          (id) =>
            id === myUserId ||
            id === uniqueParticipantIdentity ||
            (Boolean(currentUser?.id) && id === currentUser?.id)
        );
      if (!isSelfAllowed) {
        if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
          if (lkRoomRef.current.localParticipant.isScreenShareEnabled || activeLiveKitScreenStreamRef.current) {
            void cleanupLiveKitScreenShare(lkRoomRef.current);
            setMediaDeviceWarning('The host revoked your screen sharing permission.');
          }
        } else if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((t) => t.stop());
          screenStreamRef.current = null;
          setIsScreenSharing(false);
          const camTrack = localStreamRef.current?.getVideoTracks().find((t) => t.readyState !== 'ended') || null;
          void pushVideoTrackToAllPeers(camTrack, localStreamRef.current);
          updateParticipantMediaState(cleanRoomName, myUserId, { isVideoOff: isVideoOffRef.current });
          setMediaDeviceWarning('The host revoked your screen sharing permission.');
        }
      }
    },
    [canEndCallForEveryone, isSpeaker, myUserId, uniqueParticipantIdentity, currentUser?.id, cleanRoomName, pushVideoTrackToAllPeers, cleanupLiveKitScreenShare]
  );

  useEffect(() => {
    handleScreenShareAuthReceivedRef.current = handleScreenShareAuthReceived;
  }, [handleScreenShareAuthReceived]);

  const handleHostToggleScreenShareAuth = useCallback(
    async (targetIdentity: string, allow: boolean) => {
      if (!canEndCallForEveryone || !targetIdentity) return;
      const nextList = allow
        ? Array.from(new Set([...authorizedScreenSharers, targetIdentity]))
        : authorizedScreenSharers.filter((id) => id !== targetIdentity);
      setAuthorizedScreenSharers(nextList);

      if (useLiveKitRoom && lkRoom.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-screenshare-auth',
            authorizedIds: nextList,
            targetIdentity,
            allowed: allow,
          });
          await lkRoom.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      }

      void sendWebRtcSignal(effectiveRoomName, {
        senderId: myUserId,
        senderName: displayName,
        senderRole: roleLabel,
        targetId: null,
        type: 'screenshare-auth',
        data: { authorizedIds: nextList, targetIdentity, allowed: allow },
      });
    },
    [canEndCallForEveryone, authorizedScreenSharers, useLiveKitRoom, lkRoom, effectiveRoomName, myUserId, displayName, roleLabel]
  );

  const handleToggleLiveKitScreenShare = useCallback(async () => {
    const room = lkRoomRef.current;
    if (!room || room.state !== ConnectionState.Connected) return;
    const currentlySharing = Boolean(
      room.localParticipant.isScreenShareEnabled || activeLiveKitScreenStreamRef.current
    );
    if (!currentlySharing && !canShareScreen) {
      setMediaDeviceWarning('Screen sharing is restricted to hosts, guest speakers, and host-authorized participants.');
      return;
    }

    if (currentlySharing) {
      await cleanupLiveKitScreenShare(room);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setMediaDeviceWarning('Screen sharing is not supported in this browser. Try Chrome or Edge on desktop.');
      return;
    }

    isScreenShareActionRef.current = true;
    screenShareErrorSuppressUntilRef.current = Date.now() + 3000;
    let screenStream: MediaStream | null = null;
    try {
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 24, max: 30 } },
          audio: true,
        });
      } catch (firstErr) {
        const name = firstErr instanceof DOMException ? firstErr.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'AbortError') {
          throw firstErr;
        }
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      }

      const videoTrack = screenStream.getVideoTracks()[0];
      if (!videoTrack) {
        screenStream.getTracks().forEach((t) => t.stop());
        setMediaDeviceWarning('No screen video track was returned by your browser.');
        return;
      }

      // userProvidedTrack = true ensures LiveKit treats this as a browser-owned display track and NEVER falls back to camera getUserMedia
      const localVideoTrack = new LocalVideoTrack(videoTrack, undefined, true);
      localVideoTrack.source = Track.Source.ScreenShare;
      await room.localParticipant.publishTrack(localVideoTrack, {
        source: Track.Source.ScreenShare,
        simulcast: false,
      });

      const audioTrack = screenStream.getAudioTracks()[0];
      if (audioTrack) {
        const localAudioTrack = new LocalAudioTrack(audioTrack, undefined, true);
        localAudioTrack.source = Track.Source.ScreenShareAudio;
        await room.localParticipant
          .publishTrack(localAudioTrack, { source: Track.Source.ScreenShareAudio })
          .catch(() => {});
      }

      videoTrack.addEventListener('ended', () => {
        screenShareErrorSuppressUntilRef.current = Date.now() + 2500;
        void cleanupLiveKitScreenShare(room);
      });

      activeLiveKitScreenStreamRef.current = screenStream;
      setIsScreenSharing(true);
      setMediaDeviceWarning(null);
    } catch (err) {
      console.warn('LiveKit screen share cancelled or restricted:', err);
      if (screenStream) {
        screenStream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            /* ignore */
          }
        });
      }
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        if (typeof window !== 'undefined' && window.self !== window.top) {
          setShowScreenShareNotice(true);
        } else {
          setMediaDeviceWarning('Screen sharing permission was cancelled or blocked by your browser.');
        }
      } else if (name === 'NotFoundError') {
        setMediaDeviceWarning('No shareable screen or window source was found.');
      } else if (name && name !== 'AbortError') {
        setMediaDeviceWarning('Unable to start screen sharing on this device.');
      }
    } finally {
      screenShareErrorSuppressUntilRef.current = Date.now() + 2000;
      isScreenShareActionRef.current = false;
    }
  }, [canShareScreen, cleanupLiveKitScreenShare]);

  const handleDismissMediaWarning = useCallback(() => {
    setMediaDeviceWarning(null);
  }, []);

  const applyRemoteAudioDucking = useCallback((duck: boolean) => {
    if (typeof document === 'undefined') return;
    const targetVolume = duck ? 0.25 : 1;
    const rootEl = containerRef.current;
    if (rootEl) {
      rootEl.querySelectorAll<HTMLAudioElement>('audio').forEach((el) => {
        el.volume = targetVolume;
      });
    }
    document.querySelectorAll<HTMLAudioElement>('audio[data-bp-remote-audio="true"]').forEach((el) => {
      el.volume = targetVolume;
    });
  }, []);

  useEffect(() => {
    if (!audioTranslationEnabled || translateToLang === 'off') {
      applyRemoteAudioDucking(false);
    }
  }, [audioTranslationEnabled, translateToLang, applyRemoteAudioDucking]);

  const roleLabelRef = useRef<string>(roleLabel);
  useEffect(() => {
    roleLabelRef.current = roleLabel;
  }, [roleLabel]);

  const appendTranscriptEntry = useCallback(
    (entry: TranscriptEntry, persistToServer = false) => {
      setTranscriptEntries((prev) => {
        const existingIdx = prev.findIndex((item) => item.id === entry.id);
        if (existingIdx !== -1) {
          if (prev[existingIdx].text === entry.text && prev[existingIdx].isFinal === entry.isFinal) {
            return prev;
          }
          return prev.map((item, idx) => (idx === existingIdx ? entry : item));
        }
        const next = [...prev, entry];
        return next.length > 2000 ? next.slice(next.length - 2000) : next;
      });
      if (persistToServer && entry.isFinal) {
        void postPersistentRoomTranscript(
          effectiveRoomName,
          {
            id: entry.id,
            speaker: entry.speaker,
            role: entry.role,
            text: entry.text,
            timestamp: entry.timestamp,
            createdAt: Date.now(),
            isFinal: true,
          },
          myUserId,
          { courseId, eventId }
        );
      }
    },
    [effectiveRoomName, courseId, eventId, myUserId]
  );

  const appendTranscriptEntryRef = useRef(appendTranscriptEntry);
  useEffect(() => {
    appendTranscriptEntryRef.current = appendTranscriptEntry;
  }, [appendTranscriptEntry]);

  const broadcastLiveCaption = useCallback(
    (payload: { id?: string; text: string; isFinal: boolean; timestamp: string }) => {
      const cleanedText = payload.text.trim();
      if (!cleanedText) return;

      const now = Date.now();
      if (!payload.isFinal && now - lastInterimCaptionSentAtRef.current < 320) {
        return;
      }
      lastInterimCaptionSentAtRef.current = now;

      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-caption',
            id: payload.id,
            identity: lkRoomRef.current.localParticipant.identity,
            speaker: displayNameRef.current,
            role: roleLabelRef.current,
            text: cleanedText,
            isFinal: payload.isFinal,
            timestamp: payload.timestamp,
          });
          lkRoomRef.current.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: payload.isFinal })
            .catch(() => {});
        } catch {
          /* ignore caption publish error */
        }

        // SSE parallel relay for LiveKit Cloud (ensures watchers / late joiners / packet-loss users receive live captions)
        if (payload.isFinal || now - lastSseInterimCaptionSentAtRef.current >= 500) {
          lastSseInterimCaptionSentAtRef.current = now;
          void postLiveRoomCaption(
            effectiveRoomName,
            {
              id: payload.id,
              senderId: myUserId,
              senderName: displayNameRef.current,
              role: roleLabelRef.current,
              text: cleanedText,
              isFinal: payload.isFinal,
              timestamp: payload.timestamp,
            },
            { courseId, eventId }
          );
        }
      } else {
        sendWebRtcSignal(cleanRoomName, {
          senderId: myUserId,
          senderName: displayNameRef.current,
          senderRole: roleLabelRef.current,
          targetId: null,
          type: 'caption',
          data: {
            id: payload.id,
            text: cleanedText,
            isFinal: payload.isFinal,
            time: payload.timestamp,
            role: roleLabelRef.current,
          },
        }).catch(() => {});

        if (payload.isFinal || now - lastSseInterimCaptionSentAtRef.current >= 500) {
          lastSseInterimCaptionSentAtRef.current = now;
          void postLiveRoomCaption(
            effectiveRoomName,
            {
              id: payload.id,
              senderId: myUserId,
              senderName: displayNameRef.current,
              role: roleLabelRef.current,
              text: cleanedText,
              isFinal: payload.isFinal,
              timestamp: payload.timestamp,
            },
            { courseId, eventId }
          );
        }
      }
    },
    [cleanRoomName, effectiveRoomName, courseId, eventId, myUserId]
  );

  const broadcastLiveCaptionRef = useRef(broadcastLiveCaption);
  useEffect(() => {
    broadcastLiveCaptionRef.current = broadcastLiveCaption;
  }, [broadcastLiveCaption]);

  const recentTranscriptTextsRef = useRef<string[]>([]);
  useEffect(() => {
    recentTranscriptTextsRef.current = transcriptEntries.slice(-3).map((e) => e.text);
  }, [transcriptEntries]);

  const speakRemoteTranslationIfEnabled = useCallback(
    async (text: string, dedupeKey: string) => {
      const target = translateToLangRef.current;
      if (!audioTranslationEnabledRef.current || !target || target === 'off') return;
      const translated =
        (await translateLiveText(text, target, 'auto', recentTranscriptTextsRef.current)) || text;
      if (!audioTranslationEnabledRef.current || translateToLangRef.current !== target) return;
      speakTranslatedText(translated, target, {
        key: dedupeKey,
        onSpeakingChange: (speaking) => {
          applyRemoteAudioDucking(speaking);
          suppressLocalSttUntilRef.current = speaking ? Date.now() + 8000 : Date.now() + 700;
        },
      });
    },
    [applyRemoteAudioDucking]
  );

  const pendingRemoteInterimFlushRef = useRef<
    Map<
      string,
      {
        timer: number;
        id: string;
        speaker: string;
        role: string;
        text: string;
        timestamp: string;
      }
    >
  >(new Map());

  useEffect(() => {
    const timersMap = pendingRemoteInterimFlushRef.current;
    return () => {
      for (const item of timersMap.values()) {
        window.clearTimeout(item.timer);
      }
      timersMap.clear();
    };
  }, []);

  const handledCaptionSignaturesRef = useRef<Map<string, number>>(new Map());

  const handleRemoteCaptionReceived = useCallback(
    (caption: {
      id?: string;
      identity: string;
      speaker: string;
      role: string;
      text: string;
      isFinal: boolean;
      timestamp: string;
      fromLiveKitStt?: boolean;
    }) => {
      const cleaned = caption.text.trim();
      if (!cleaned) return;

      const localLkIdentity = lkRoomRef.current?.localParticipant?.identity;
      const isFromSelf =
        Boolean(caption.identity) &&
        (caption.identity === myUserId || (Boolean(localLkIdentity) && caption.identity === localLkIdentity));
      if (isFromSelf && !caption.fromLiveKitStt) return;

      const now = Date.now();
      const speakerKey = caption.speaker || caption.identity || 'remote';
      if (caption.isFinal) {
        const sigKey = caption.id ? `id:${caption.id}` : `txt:${speakerKey.toLowerCase()}::${cleaned.toLowerCase()}`;
        const textSigKey = `txt:${speakerKey.toLowerCase()}::${cleaned.toLowerCase()}`;
        const prevSeenAt =
          handledCaptionSignaturesRef.current.get(sigKey) ||
          handledCaptionSignaturesRef.current.get(textSigKey) ||
          0;
        if (now - prevSeenAt < 3000) {
          return;
        }
        handledCaptionSignaturesRef.current.set(sigKey, now);
        handledCaptionSignaturesRef.current.set(textSigKey, now);
        if (handledCaptionSignaturesRef.current.size > 400) {
          const oldest = handledCaptionSignaturesRef.current.keys().next().value;
          if (oldest) handledCaptionSignaturesRef.current.delete(oldest);
        }
      }

      lastRemoteCaptionAtRef.current = now;
      const pendingKey = caption.identity || caption.speaker || 'remote';
      const pendingRemote = pendingRemoteInterimFlushRef.current.get(pendingKey);

      setLiveCaptionBanner({
        speaker: caption.speaker || 'Participant',
        role: caption.role,
        text: cleaned,
        isFinal: caption.isFinal,
        updatedAt: now,
        identity: caption.identity,
      });

      if (caption.isFinal) {
        if (pendingRemote) {
          window.clearTimeout(pendingRemote.timer);
          pendingRemoteInterimFlushRef.current.delete(pendingKey);
        }
        const canMergePending =
          pendingRemote &&
          cleaned.toLowerCase().startsWith(pendingRemote.text.toLowerCase().slice(0, Math.min(18, pendingRemote.text.length)));
        const entryId =
          caption.id ||
          (canMergePending ? pendingRemote!.id : `cap_${now}_${Math.random().toString(36).slice(2, 6)}`);
        appendTranscriptEntry({
          id: entryId,
          speaker: caption.speaker || 'Participant',
          role: caption.role || 'Participant',
          text: cleaned,
          timestamp:
            caption.timestamp ||
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          isFinal: true,
        });
        void speakRemoteTranslationIfEnabled(cleaned, entryId);
      } else {
        if (pendingRemote) {
          window.clearTimeout(pendingRemote.timer);
        }
        const entryId =
          caption.id ||
          pendingRemote?.id ||
          `rmt_int_${now}_${Math.random().toString(36).slice(2, 6)}`;
        const ts =
          caption.timestamp ||
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const timer = window.setTimeout(() => {
          pendingRemoteInterimFlushRef.current.delete(pendingKey);
          appendTranscriptEntry({
            id: entryId,
            speaker: caption.speaker || 'Participant',
            role: caption.role || 'Participant',
            text: cleaned,
            timestamp: ts,
            isFinal: true,
          });
          void speakRemoteTranslationIfEnabled(cleaned, entryId);
        }, 2800);
        pendingRemoteInterimFlushRef.current.set(pendingKey, {
          timer,
          id: entryId,
          speaker: caption.speaker || 'Participant',
          role: caption.role || 'Participant',
          text: cleaned,
          timestamp: ts,
        });
      }
    },
    [appendTranscriptEntry, myUserId, speakRemoteTranslationIfEnabled]
  );

  const handleRemoteTranscriptEntry = useCallback(
    (entry: { id: string; speaker: string; role: string; text: string; timestamp: string; isFinal?: boolean }, senderId?: string) => {
      if (senderId && senderId === myUserId) return;
      const cleaned = (entry.text || '').trim();
      if (!cleaned) return;
      const now = Date.now();
      const speakerKey = entry.speaker || senderId || 'remote';
      const sigKey = `id:${entry.id}`;
      const textSigKey = `txt:${speakerKey.toLowerCase()}::${cleaned.toLowerCase()}`;
      const prevSeenAt =
        handledCaptionSignaturesRef.current.get(sigKey) ||
        handledCaptionSignaturesRef.current.get(textSigKey) ||
        0;
      if (now - prevSeenAt < 3000) {
        return;
      }
      handledCaptionSignaturesRef.current.set(sigKey, now);
      handledCaptionSignaturesRef.current.set(textSigKey, now);

      lastRemoteCaptionAtRef.current = now;
      const pendingKey = senderId || entry.speaker || 'remote';
      const pendingRemote = pendingRemoteInterimFlushRef.current.get(pendingKey);
      if (pendingRemote) {
        window.clearTimeout(pendingRemote.timer);
        pendingRemoteInterimFlushRef.current.delete(pendingKey);
      }
      appendTranscriptEntry({
        id: entry.id,
        speaker: entry.speaker || 'Participant',
        role: entry.role || 'Participant',
        text: cleaned,
        timestamp:
          entry.timestamp ||
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        isFinal: entry.isFinal !== false,
      });
      setLiveCaptionBanner({
        speaker: entry.speaker || 'Participant',
        role: entry.role,
        text: cleaned,
        isFinal: true,
        updatedAt: now,
        identity: senderId,
      });
      void speakRemoteTranslationIfEnabled(cleaned, entry.id);
    },
    [appendTranscriptEntry, myUserId, speakRemoteTranslationIfEnabled]
  );

  useEffect(() => {
    handleRemoteTranscriptEntryRef.current = handleRemoteTranscriptEntry;
  }, [handleRemoteTranscriptEntry]);

  useEffect(() => {
    handleRemoteCaptionReceivedRef.current = handleRemoteCaptionReceived;
  }, [handleRemoteCaptionReceived]);

  const handleTranscriptCaptionChange = useCallback(
    (payload: { text: string; isFinal: boolean; entry?: TranscriptEntry }) => {
      const trimmed = payload.text.trim();
      if (!trimmed) return;

      const timestamp =
        payload.entry?.timestamp ||
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      setLiveCaptionBanner({
        speaker: displayNameRef.current,
        role: roleLabelRef.current,
        text: trimmed,
        isFinal: payload.isFinal,
        updatedAt: Date.now(),
        identity: myUserId,
      });

      if (payload.isFinal && payload.entry) {
        appendTranscriptEntry(payload.entry, true);
      }

      broadcastLiveCaption({
        id: payload.entry?.id,
        text: trimmed,
        isFinal: payload.isFinal,
        timestamp,
      });
    },
    [appendTranscriptEntry, broadcastLiveCaption, myUserId]
  );

  // Translate active Live Caption Banner asynchronously when translation language is enabled
  useEffect(() => {
    if (!liveCaptionBanner || translateToLang === 'off') return;
    let cancelled = false;
    const sourceText = liveCaptionBanner.text;
    const targetLang = translateToLang;

    const timer = window.setTimeout(
      () => {
        const sourceHint =
          liveCaptionBanner.speaker === displayName ? captionsLanguage || 'auto' : 'auto';
        translateLiveText(
          sourceText,
          targetLang,
          sourceHint,
          recentTranscriptTextsRef.current
        ).then((translated) => {
          if (cancelled || !translated) return;
          setTranslatedBannerState({
            sourceText,
            targetLang,
            translatedText: translated,
          });
        });
      },
      liveCaptionBanner.isFinal ? 0 : 280
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [liveCaptionBanner, translateToLang, displayName, captionsLanguage]);

  // Translate persisted/incoming Transcript Entries asynchronously in batches with preceding context
  useEffect(() => {
    if (translateToLang === 'off' || transcriptEntries.length === 0) return;
    let cancelled = false;
    const targetLang = translateToLang;
    const recentSlice = transcriptEntries.slice(-160);
    const pendingItems = recentSlice
      .map((entry, idx) => ({
        entry,
        context: recentSlice
          .slice(Math.max(0, idx - 2), idx)
          .map((prev) => prev.text),
      }))
      .filter(({ entry }) => {
        const key = `${targetLang}::${entry.id}`;
        return !requestedTranslationKeysRef.current.has(key) && !inFlightTranslationKeysRef.current.has(key);
      });

    if (pendingItems.length === 0) return;

    void (async () => {
      // Process newest entries first so visible bottom items translate right away, then backfill older ones
      const ordered = [...pendingItems].reverse();
      for (let i = 0; i < ordered.length; i += 8) {
        if (cancelled) return;
        const chunk = ordered.slice(i, i + 8);
        const results = await Promise.all(
          chunk.map(async ({ entry, context }) => {
            const key = `${targetLang}::${entry.id}`;
            inFlightTranslationKeysRef.current.add(key);
            try {
              const sourceHint = entry.speaker === displayName ? captionsLanguage || 'auto' : 'auto';
              const translated = await translateLiveText(entry.text, targetLang, sourceHint, context);
              if (translated) {
                requestedTranslationKeysRef.current.add(key);
              }
              return { id: entry.id, translated };
            } finally {
              inFlightTranslationKeysRef.current.delete(key);
            }
          })
        );
        if (cancelled) return;
        const updates: Record<string, string> = {};
        for (const item of results) {
          if (item.translated) {
            updates[item.id] = item.translated;
          }
        }
        if (Object.keys(updates).length > 0) {
          setTranslatedEntriesMap((prev) => ({ ...prev, ...updates }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [transcriptEntries, translateToLang, displayName, captionsLanguage]);

  const displayedLiveCaptionText = useMemo(() => {
    if (!liveCaptionBanner) return '';
    if (translateToLang === 'off') return liveCaptionBanner.text;
    if (
      translatedBannerState &&
      translatedBannerState.targetLang === translateToLang &&
      translatedBannerState.sourceText === liveCaptionBanner.text
    ) {
      return translatedBannerState.translatedText;
    }
    return liveCaptionBanner.text;
  }, [liveCaptionBanner, translateToLang, translatedBannerState]);

  // Fade out settled final captions smoothly after 7s of silence
  useEffect(() => {
    if (!liveCaptionBanner || !liveCaptionBanner.isFinal) return;
    const timer = window.setTimeout(() => {
      setLiveCaptionBanner((prev) =>
        prev && prev.updatedAt === liveCaptionBanner.updatedAt ? null : prev
      );
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [liveCaptionBanner]);

  const isTranscriptionActive =
    showSubtitles ||
    isTranscriptionEnabled ||
    translateToLang !== 'off' ||
    audioTranslationEnabled ||
    !isMuted;
  const visibleInterimCaption =
    !isMuted && !callEndedByHostNotice ? localInterimCaption : '';
  const handleRetrySpeechCapture = useCallback(() => {
    speechRecFatalRef.current = false;
    setSpeechStatusError(null);
    setSpeechRetryNonce((n) => n + 1);
  }, []);

  const prioritizedRemoteParticipantsRef = useRef(prioritizedRemoteParticipants);
  useEffect(() => {
    prioritizedRemoteParticipantsRef.current = prioritizedRemoteParticipants;
  }, [prioritizedRemoteParticipants]);

  // Helper to commit a finalized local speech phrase to transcript, banner, broadcast, and solo translated audio preview
  const commitLocalFinalCaptionPhrase = useCallback(
    (rawText: string, reuseProvisionalId?: string | null): string | null => {
      const finalTrimmed = rawText.trim();
      if (!finalTrimmed) return null;
      const now = Date.now();
      const entryId =
        reuseProvisionalId || `tr_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const entry: TranscriptEntry = {
        id: entryId,
        speaker: displayNameRef.current || 'Participant',
        role: roleLabelRef.current,
        text: finalTrimmed,
        timestamp: new Date(now).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        isFinal: true,
      };
      appendTranscriptEntryRef.current(entry, true);
      setLiveCaptionBanner({
        speaker: entry.speaker,
        role: entry.role,
        text: entry.text,
        isFinal: true,
        updatedAt: now,
        identity: myUserId,
      });
      broadcastLiveCaptionRef.current({
        id: entry.id,
        text: entry.text,
        isFinal: true,
        timestamp: entry.timestamp,
      });

      // Allow solo users testing translation audio to hear spoken translation without multi-party echo
      const hasRemotes = useLiveKitRoomRef.current
        ? lkRoomRef.current.remoteParticipants.size > 0
        : prioritizedRemoteParticipantsRef.current.length > 0;
      if (!hasRemotes && audioTranslationEnabledRef.current && translateToLangRef.current !== 'off') {
        void speakRemoteTranslationIfEnabled(finalTrimmed, entry.id);
      }
      return entry.id;
    },
    [myUserId, speakRemoteTranslationIfEnabled]
  );

  // 1) Fast browser SpeechRecognition for instant desktop Chrome interim captions (when unmuted)
  useEffect(() => {
    if (callEndedByHostNotice || typeof window === 'undefined' || isMuted) {
      return;
    }

    const isMobileBrowser =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRecognition || isMobileBrowser) {
      // Server-side Whisper STT handles mobile/Firefox/Safari cleanly without microphone audio-focus conflicts
      speechRecFatalRef.current = true;
      return;
    }

    let active = true;
    let initialStartTimer: number | null = null;
    let restartTimer: number | null = null;
    let interimFlushTimer: number | null = null;
    let pendingInterimText = '';
    let flushedEntryId: string | null = null;
    let flushedTextNormalized = '';
    let flushedAt = 0;
    let lastCommittedNormalized = '';
    let lastCommittedAt = 0;
    let consecutiveErrorCount = 0;
    let lastErrorDelayMs = 350;
    let fatalErrorStopped = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let recognition: any = null;

    const commitSrPhrase = (rawText: string, reuseProvisionalId?: string | null) => {
      const finalTrimmed = rawText.trim();
      if (!finalTrimmed) return null;
      const normalized = finalTrimmed.toLowerCase();
      const now = Date.now();
      if (!reuseProvisionalId && normalized === lastCommittedNormalized && now - lastCommittedAt < 2500) {
        return null;
      }
      lastCommittedNormalized = normalized;
      lastCommittedAt = now;
      return commitLocalFinalCaptionPhrase(finalTrimmed, reuseProvisionalId);
    };

    const flushPendingInterim = () => {
      if (interimFlushTimer !== null) {
        window.clearTimeout(interimFlushTimer);
        interimFlushTimer = null;
      }
      const leftover = pendingInterimText.trim();
      pendingInterimText = '';
      if (leftover) {
        setLocalInterimCaption('');
        const id = commitSrPhrase(leftover, flushedEntryId);
        if (id) {
          flushedEntryId = id;
          flushedTextNormalized = leftover.toLowerCase();
          flushedAt = Date.now();
        }
      }
    };

    const startRecognizer = () => {
      if (!active || fatalErrorStopped) return;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition = new (SpeechRecognition as any)();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = captionsLanguage;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onresult = (event: any) => {
          if (!active) return;
          if (Date.now() < suppressLocalSttUntilRef.current) return;
          lastSrResultAtRef.current = Date.now();
          speechRecFatalRef.current = false;
          consecutiveErrorCount = 0;
          lastErrorDelayMs = 350;
          setSpeechStatusError(null);

          let interim = '';
          const baseIndex = typeof event.resultIndex === 'number' ? event.resultIndex : 0;
          for (let i = baseIndex; i < event.results.length; ++i) {
            const piece = String(event.results[i]?.[0]?.transcript || '');
            if (!piece.trim()) continue;
            if (event.results[i].isFinal) {
              pendingInterimText = '';
              if (interimFlushTimer !== null) {
                window.clearTimeout(interimFlushTimer);
                interimFlushTimer = null;
              }
              const pieceNorm = piece.trim().toLowerCase();
              const canUpgradeFlushed =
                Boolean(flushedEntryId) &&
                Date.now() - flushedAt < 6000 &&
                flushedTextNormalized.length > 0 &&
                (pieceNorm.startsWith(flushedTextNormalized.slice(0, Math.min(18, flushedTextNormalized.length))) ||
                  flushedTextNormalized.startsWith(pieceNorm));
              commitSrPhrase(piece, canUpgradeFlushed ? flushedEntryId : null);
              flushedEntryId = null;
              flushedTextNormalized = '';
            } else {
              interim += `${piece} `;
            }
          }

          const interimTrimmed = interim.trim();
          pendingInterimText = interimTrimmed;
          setLocalInterimCaption(interimTrimmed);

          if (interimTrimmed) {
            if (interimFlushTimer !== null) {
              window.clearTimeout(interimFlushTimer);
            }
            interimFlushTimer = window.setTimeout(() => {
              if (active) {
                flushPendingInterim();
              }
            }, 1900);

            setLiveCaptionBanner({
              speaker: displayNameRef.current || 'Participant',
              role: roleLabelRef.current,
              text: interimTrimmed,
              isFinal: false,
              updatedAt: Date.now(),
              identity: myUserId,
            });
            broadcastLiveCaptionRef.current({
              id: flushedEntryId || undefined,
              text: interimTrimmed,
              isFinal: false,
              timestamp: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
            });
          }
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onerror = (event: any) => {
          if (!active) return;
          const errCode = String(event?.error || '');
          if (errCode === 'no-speech') {
            lastErrorDelayMs = 450;
            return;
          }
          consecutiveErrorCount += 1;
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            fatalErrorStopped = true;
            speechRecFatalRef.current = true;
          } else if (errCode === 'language-not-supported' && captionsLanguage !== 'en-US') {
            setCaptionsLanguage('en-US');
          } else if (errCode === 'audio-capture') {
            // Common on Android/iframes where WebRTC holds OS mic exclusively; server Whisper STT handles mic track instead
            speechRecFatalRef.current = true;
            lastErrorDelayMs = Math.min(8000, 1500 * consecutiveErrorCount);
          } else if (errCode === 'network') {
            lastErrorDelayMs = Math.min(10000, 1500 * Math.pow(2, Math.min(3, consecutiveErrorCount - 1)));
          } else if (errCode === 'aborted') {
            lastErrorDelayMs = 550;
          }
        };

        recognition.onend = () => {
          flushPendingInterim();
          if (!active || fatalErrorStopped) return;
          if (restartTimer !== null) window.clearTimeout(restartTimer);
          const delay = lastErrorDelayMs;
          restartTimer = window.setTimeout(() => {
            if (active && !fatalErrorStopped) {
              startRecognizer();
            }
          }, delay);
        };

        recognition.start();
      } catch {
        speechRecFatalRef.current = true;
      }
    };

    initialStartTimer = window.setTimeout(() => {
      if (active) {
        setSpeechStatusError(null);
        startRecognizer();
      }
    }, 180);

    return () => {
      active = false;
      if (initialStartTimer !== null) window.clearTimeout(initialStartTimer);
      if (restartTimer !== null) window.clearTimeout(restartTimer);
      flushPendingInterim();
      setLocalInterimCaption('');
      try {
        recognition?.abort?.();
      } catch {
        try {
          recognition?.stop?.();
        } catch {
          /* ignore */
        }
      }
    };
  }, [
    isMuted,
    callEndedByHostNotice,
    captionsLanguage,
    myUserId,
    speechRetryNonce,
    commitLocalFinalCaptionPhrase,
  ]);

  // 2) Reliable Backend Whisper STT Fallback on the live microphone track (handles Android Chrome, iframes, Firefox/Safari, or stalled Web Speech API)
  useEffect(() => {
    if (callEndedByHostNotice || typeof window === 'undefined' || isMuted) {
      return;
    }

    let disposed = false;
    let audioCtx: AudioContext | null = null;
    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let attachedTrackId: string | null = null;
    let activeRecorder: MediaRecorder | null = null;
    let recorderStartedAt = 0;
    let lastSpeechPeakAt = 0;
    let speechDetectedInSegment = false;
    let srWasHealthyDuringSegment = false;
    let vadDelayStartAt = 0;

    const pickMimeType = () => {
      if (typeof MediaRecorder === 'undefined') return '';
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      for (const mime of candidates) {
        try {
          if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
            return mime;
          }
        } catch {
          /* ignore */
        }
      }
      return '';
    };
    const preferredMime = pickMimeType();

    const getLocalMicTrack = (): MediaStreamTrack | null => {
      if (useLiveKitRoomRef.current) {
        const pub = lkRoomRef.current?.localParticipant?.getTrackPublication(Track.Source.Microphone);
        const track = pub?.track?.mediaStreamTrack;
        if (track && track.readyState === 'live' && track.enabled) return track;
      } else {
        const track = localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live' && t.enabled);
        if (track) return track;
      }
      return null;
    };

    const ensureLocalAnalyser = () => {
      const micTrack = getLocalMicTrack();
      if (!micTrack) return null;
      if (attachedTrackId === micTrack.id && audioCtx && analyser) {
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }
        return { micTrack, analyser };
      }

      try {
        sourceNode?.disconnect();
      } catch {
        /* ignore */
      }
      try {
        audioCtx?.close().catch(() => {});
      } catch {
        /* ignore */
      }
      sourceNode = null;
      analyser = null;
      audioCtx = null;
      attachedTrackId = null;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        audioCtx = new AudioCtx();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        sourceNode = audioCtx.createMediaStreamSource(new MediaStream([micTrack]));
        sourceNode.connect(analyser);
        attachedTrackId = micTrack.id;
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }
        return { micTrack, analyser };
      } catch {
        return null;
      }
    };

    const stopCurrentSegment = () => {
      if (activeRecorder && activeRecorder.state === 'recording') {
        try {
          activeRecorder.stop();
        } catch {
          /* ignore */
        }
      }
    };

    const resumeLocalAudioContext = () => {
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', resumeLocalAudioContext, { passive: true });
    window.addEventListener('touchstart', resumeLocalAudioContext, { passive: true });
    window.addEventListener('keydown', resumeLocalAudioContext, { passive: true });

    const startNewSegment = (micTrack: MediaStreamTrack) => {
      if (disposed || typeof MediaRecorder === 'undefined' || activeRecorder) return;
      let clonedTrack: MediaStreamTrack | null = null;
      try {
        clonedTrack = typeof micTrack.clone === 'function' ? micTrack.clone() : null;
        const recStream = new MediaStream([clonedTrack || micTrack]);
        const recorder = preferredMime
          ? new MediaRecorder(recStream, { mimeType: preferredMime })
          : new MediaRecorder(recStream);
        const chunks: BlobPart[] = [];
        const capturedSpeechFlag = { hadSpeech: true, srHealthy: Date.now() - lastSrResultAtRef.current < 4000 };
        speechDetectedInSegment = true;
        srWasHealthyDuringSegment = capturedSpeechFlag.srHealthy;
        recorderStartedAt = Date.now();
        lastSpeechPeakAt = Date.now();
        activeRecorder = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data);
          }
        };

        recorder.onstop = () => {
          if (clonedTrack) {
            try {
              clonedTrack.stop();
            } catch {
              /* ignore */
            }
          }
          if (activeRecorder === recorder) {
            activeRecorder = null;
          }
          if (disposed) return;
          if (chunks.length === 0 || !speechDetectedInSegment) return;
          // Skip backend STT if browser SpeechRecognition actively produced captions during this segment
          if (srWasHealthyDuringSegment || Date.now() - lastSrResultAtRef.current < 2200) {
            return;
          }
          const blob = new Blob(chunks, { type: recorder.mimeType || preferredMime || 'audio/webm' });
          if (blob.size < 600) return;

          setSpeechStatusError(null);
          setLocalInterimCaption((prev) => prev || 'Transcribing speech...');

          void transcribeLiveRoomAudio(
            effectiveRoomName,
            {
              blob,
              senderId: myUserId,
              speaker: displayNameRef.current || 'Participant',
              role: roleLabelRef.current,
              language: captionsLanguage,
              persist: true,
              broadcast: true,
            },
            { courseId, eventId }
          ).then((res) => {
            if (disposed) return;
            setLocalInterimCaption((prev) => (prev === 'Transcribing speech...' ? '' : prev));
            if (!res?.text) return;
            commitLocalFinalCaptionPhrase(res.text, res.entry?.id || null);
          });
        };

        recorder.start();
      } catch {
        if (clonedTrack) {
          try {
            clonedTrack.stop();
          } catch {
            /* ignore */
          }
        }
        activeRecorder = null;
      }
    };

    const vadInterval = window.setInterval(() => {
      if (disposed) return;
      const now = Date.now();
      if (now < suppressLocalSttUntilRef.current) {
        stopCurrentSegment();
        return;
      }

      const micTrack = getLocalMicTrack();
      if (!micTrack) return;

      // If Web Speech API is currently healthy (< 5s since last result), wait briefly before spinning up backend recorder
      const srHealthy = !speechRecFatalRef.current && now - lastSrResultAtRef.current < 5000;

      const ctxInfo = ensureLocalAnalyser();
      const analyserReady = Boolean(ctxInfo && audioCtx && audioCtx.state === 'running');

      // Fallback when AudioContext is suspended (e.g., mobile/strict autoplay): capture rolling 3.2s segments directly
      if (!analyserReady) {
        if (activeRecorder) {
          if (srHealthy && now - lastSrResultAtRef.current < 1500) {
            srWasHealthyDuringSegment = true;
          }
          if (now - recorderStartedAt >= 3200) {
            stopCurrentSegment();
          }
        } else if (!srHealthy) {
          startNewSegment(micTrack);
        }
        return;
      }

      const data = new Float32Array(ctxInfo!.analyser.fftSize);
      ctxInfo!.analyser.getFloatTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        sumSq += data[i] * data[i];
      }
      const rms = Math.sqrt(sumSq / data.length);
      const isSpeakingNow = rms > 0.004;

      if (activeRecorder) {
        if (srHealthy && now - lastSrResultAtRef.current < 1500) {
          srWasHealthyDuringSegment = true;
        }
        if (isSpeakingNow) {
          lastSpeechPeakAt = now;
          speechDetectedInSegment = true;
        }
        const elapsed = now - recorderStartedAt;
        const silenceMs = now - lastSpeechPeakAt;
        if ((elapsed >= 1000 && silenceMs >= 750) || elapsed >= 3600) {
          stopCurrentSegment();
        }
      } else if (isSpeakingNow && !srHealthy) {
        if (speechRecFatalRef.current || now - lastSrResultAtRef.current >= 5000) {
          vadDelayStartAt = 0;
          startNewSegment(ctxInfo!.micTrack);
        } else {
          if (!vadDelayStartAt) vadDelayStartAt = now;
          if (now - vadDelayStartAt >= 1200) {
            vadDelayStartAt = 0;
            startNewSegment(ctxInfo!.micTrack);
          }
        }
      } else {
        vadDelayStartAt = 0;
      }
    }, 160);

    return () => {
      disposed = true;
      window.clearInterval(vadInterval);
      window.removeEventListener('pointerdown', resumeLocalAudioContext);
      window.removeEventListener('touchstart', resumeLocalAudioContext);
      window.removeEventListener('keydown', resumeLocalAudioContext);
      stopCurrentSegment();
      setLocalInterimCaption((prev) => (prev === 'Transcribing speech...' ? '' : prev));
      try {
        sourceNode?.disconnect();
      } catch {
        /* ignore */
      }
      audioCtx?.close().catch(() => {});
    };
  }, [
    isMuted,
    callEndedByHostNotice,
    effectiveRoomName,
    courseId,
    eventId,
    captionsLanguage,
    myUserId,
    localMediaRevision,
    commitLocalFinalCaptionPhrase,
  ]);

  // 3) Receiver-side Backend Whisper STT for incoming remote speaker audio (works even when local participant is muted!)
  useEffect(() => {
    const wantsRemoteCaptions =
      showSubtitles ||
      isTranscriptionEnabled ||
      translateToLang !== 'off' ||
      audioTranslationEnabled;
    if (callEndedByHostNotice || typeof window === 'undefined' || !wantsRemoteCaptions) {
      return;
    }

    let disposed = false;
    let mixerCtx: AudioContext | null = null;
    let mixerDest: MediaStreamAudioDestinationNode | null = null;
    let mixerAnalyser: AnalyserNode | null = null;
    const attachedSourceMap = new Map<string, MediaStreamAudioSourceNode>();
    let remoteRecorder: MediaRecorder | null = null;
    let remoteRecStartedAt = 0;
    let remoteLastSpeechAt = 0;

    const pickMimeType = () => {
      if (typeof MediaRecorder === 'undefined') return '';
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      for (const mime of candidates) {
        try {
          if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
            return mime;
          }
        } catch {
          /* ignore */
        }
      }
      return '';
    };
    const preferredMime = pickMimeType();

    const resumeMixerContext = () => {
      if (mixerCtx && mixerCtx.state === 'suspended') {
        mixerCtx.resume().catch(() => {});
      }
    };

    const getActiveRemoteSpeakerMeta = () => {
      if (useLiveKitRoomRef.current) {
        const activeSpeaker =
          lkRoomRef.current.activeSpeakers.find(
            (p) => p.identity !== lkRoomRef.current.localParticipant.identity
          ) || Array.from(lkRoomRef.current.remoteParticipants.values())[0];
        if (activeSpeaker) {
          const cleanName = stripParticipantIdentitySuffix(activeSpeaker.name || activeSpeaker.identity) || 'Speaker';
          return { identity: activeSpeaker.identity, speaker: cleanName };
        }
      } else {
        const speaking =
          prioritizedRemoteParticipantsRef.current.find((p) => p.isSpeaking && !p.isMuted) ||
          prioritizedRemoteParticipantsRef.current.find((p) => !p.isMuted) ||
          prioritizedRemoteParticipantsRef.current[0];
        if (speaking) {
          return { identity: speaking.id, speaker: speaking.displayName || 'Speaker' };
        }
      }
      return { identity: 'remote_speaker', speaker: 'Speaker' };
    };

    let latestRemoteTracks: MediaStreamTrack[] = [];

    const syncRemoteAudioSources = () => {
      const desiredTracks = new Map<string, MediaStreamTrack>();
      if (useLiveKitRoomRef.current) {
        lkRoomRef.current.remoteParticipants.forEach((p) => {
          p.audioTrackPublications.forEach((pub) => {
            const mediaTrack = pub.track?.mediaStreamTrack;
            if (pub.isSubscribed && !pub.isMuted && mediaTrack && mediaTrack.readyState === 'live') {
              desiredTracks.set(mediaTrack.id, mediaTrack);
            }
          });
        });
      } else {
        remoteStreamsRef.current.forEach((stream) => {
          stream.getAudioTracks().forEach((t) => {
            if (t.readyState === 'live' && t.enabled) {
              desiredTracks.set(t.id, t);
            }
          });
        });
      }
      latestRemoteTracks = Array.from(desiredTracks.values());
      if (!mixerCtx || !mixerDest) return;

      for (const [id, node] of attachedSourceMap.entries()) {
        if (!desiredTracks.has(id)) {
          try {
            node.disconnect();
          } catch {
            /* ignore */
          }
          attachedSourceMap.delete(id);
        }
      }

      for (const [id, track] of desiredTracks.entries()) {
        if (!attachedSourceMap.has(id)) {
          try {
            const src = mixerCtx.createMediaStreamSource(new MediaStream([track]));
            src.connect(mixerDest);
            attachedSourceMap.set(id, src);
          } catch {
            /* ignore track attach failure */
          }
        }
      }
    };

    const stopRemoteSegment = () => {
      if (remoteRecorder && remoteRecorder.state === 'recording') {
        try {
          remoteRecorder.stop();
        } catch {
          /* ignore */
        }
      }
    };

    const startRemoteSegment = (directTrack?: MediaStreamTrack) => {
      if (disposed || remoteRecorder || typeof MediaRecorder === 'undefined') return;
      let clonedTrack: MediaStreamTrack | null = null;
      let recordStream: MediaStream | null = null;

      if (directTrack && directTrack.readyState === 'live') {
        clonedTrack = typeof directTrack.clone === 'function' ? directTrack.clone() : null;
        recordStream = new MediaStream([clonedTrack || directTrack]);
      } else if (mixerDest && attachedSourceMap.size > 0 && mixerDest.stream.getAudioTracks()[0]) {
        recordStream = mixerDest.stream;
      }
      if (!recordStream) return;

      try {
        const recorder = preferredMime
          ? new MediaRecorder(recordStream, { mimeType: preferredMime })
          : new MediaRecorder(recordStream);
        const chunks: BlobPart[] = [];
        const snapshotMeta = getActiveRemoteSpeakerMeta();
        remoteRecStartedAt = Date.now();
        remoteLastSpeechAt = Date.now();
        remoteRecorder = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data);
          }
        };

        recorder.onstop = () => {
          if (clonedTrack) {
            try {
              clonedTrack.stop();
            } catch {
              /* ignore */
            }
          }
          if (remoteRecorder === recorder) {
            remoteRecorder = null;
          }
          if (disposed || chunks.length === 0) return;
          // Avoid duplicate captions if sender already delivered DataChannel/SSE captions recently
          if (Date.now() - lastRemoteCaptionAtRef.current < 3200) return;
          const blob = new Blob(chunks, { type: recorder.mimeType || preferredMime || 'audio/webm' });
          if (blob.size < 600) return;

          const activeMeta = getActiveRemoteSpeakerMeta();
          const chosenMeta = activeMeta.identity !== 'remote_speaker' ? activeMeta : snapshotMeta;

          void transcribeLiveRoomAudio(
            effectiveRoomName,
            {
              blob,
              senderId: chosenMeta.identity,
              speaker: chosenMeta.speaker,
              role: 'Speaker',
              language: captionsLanguage,
              persist: false,
              broadcast: false,
            },
            { courseId, eventId }
          ).then((res) => {
            if (disposed || !res?.text) return;
            if (Date.now() - lastRemoteCaptionAtRef.current < 2400) return;
            const now = Date.now();
            const entryId = `rmt_stt_${now}_${Math.random().toString(36).slice(2, 6)}`;
            const entry: TranscriptEntry = {
              id: entryId,
              speaker: chosenMeta.speaker,
              role: 'Speaker',
              text: res.text,
              timestamp: new Date(now).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
              isFinal: true,
            };
            appendTranscriptEntry(entry, false);
            setLiveCaptionBanner({
              speaker: chosenMeta.speaker,
              role: 'Speaker',
              text: res.text,
              isFinal: true,
              updatedAt: now,
              identity: chosenMeta.identity,
            });
            void speakRemoteTranslationIfEnabled(res.text, entryId);
          });
        };

        recorder.start();
      } catch {
        if (clonedTrack) {
          try {
            clonedTrack.stop();
          } catch {
            /* ignore */
          }
        }
        remoteRecorder = null;
      }
    };

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        mixerCtx = new AudioCtx();
        mixerDest = mixerCtx.createMediaStreamDestination();
        mixerAnalyser = mixerCtx.createAnalyser();
        mixerAnalyser.fftSize = 1024;
        const mixSource = mixerCtx.createMediaStreamSource(mixerDest.stream);
        mixSource.connect(mixerAnalyser);
        resumeMixerContext();
        syncRemoteAudioSources();
      }
    } catch {
      /* ignore WebAudio init error */
    }

    const lk = lkRoomRef.current;
    lk.on(RoomEvent.TrackSubscribed, syncRemoteAudioSources);
    lk.on(RoomEvent.TrackUnsubscribed, syncRemoteAudioSources);
    lk.on(RoomEvent.TrackMuted, syncRemoteAudioSources);
    lk.on(RoomEvent.TrackUnmuted, syncRemoteAudioSources);

    window.addEventListener('pointerdown', resumeMixerContext, { passive: true });
    window.addEventListener('touchstart', resumeMixerContext, { passive: true });
    window.addEventListener('keydown', resumeMixerContext, { passive: true });

    const pollSources = window.setInterval(syncRemoteAudioSources, 2000);
    const remoteVadInterval = window.setInterval(() => {
      if (disposed) return;
      if (latestRemoteTracks.length === 0) {
        syncRemoteAudioSources();
        if (latestRemoteTracks.length === 0) return;
      }
      resumeMixerContext();
      const now = Date.now();
      const hasRemoteCaptionsAlready = now - lastRemoteCaptionAtRef.current < 3500;
      const mixerReady = Boolean(mixerCtx && mixerCtx.state === 'running' && mixerAnalyser && attachedSourceMap.size > 0);

      // Direct-track fallback when mixer AudioContext is suspended so incoming speech still captions & translates
      if (!mixerReady) {
        const directTrack = latestRemoteTracks.find((t) => t.readyState === 'live');
        if (!directTrack) return;
        if (remoteRecorder) {
          if (now - remoteRecStartedAt >= 3200 || hasRemoteCaptionsAlready) {
            stopRemoteSegment();
          }
        } else if (!hasRemoteCaptionsAlready) {
          startRemoteSegment(directTrack);
        }
        return;
      }

      const data = new Float32Array(mixerAnalyser!.fftSize);
      mixerAnalyser!.getFloatTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        sumSq += data[i] * data[i];
      }
      const rms = Math.sqrt(sumSq / data.length);

      if (remoteRecorder) {
        if (rms > 0.004) {
          remoteLastSpeechAt = now;
        }
        const elapsed = now - remoteRecStartedAt;
        const silenceMs = now - remoteLastSpeechAt;
        if ((elapsed >= 1000 && silenceMs >= 750) || elapsed >= 3600 || hasRemoteCaptionsAlready) {
          stopRemoteSegment();
        }
      } else if (rms > 0.004 && !hasRemoteCaptionsAlready) {
        startRemoteSegment();
      }
    }, 180);

    return () => {
      disposed = true;
      window.clearInterval(pollSources);
      window.clearInterval(remoteVadInterval);
      window.removeEventListener('pointerdown', resumeMixerContext);
      window.removeEventListener('touchstart', resumeMixerContext);
      window.removeEventListener('keydown', resumeMixerContext);
      lk.off(RoomEvent.TrackSubscribed, syncRemoteAudioSources);
      lk.off(RoomEvent.TrackUnsubscribed, syncRemoteAudioSources);
      lk.off(RoomEvent.TrackMuted, syncRemoteAudioSources);
      lk.off(RoomEvent.TrackUnmuted, syncRemoteAudioSources);
      stopRemoteSegment();
      for (const node of attachedSourceMap.values()) {
        try {
          node.disconnect();
        } catch {
          /* ignore */
        }
      }
      attachedSourceMap.clear();
      mixerCtx?.close().catch(() => {});
    };
  }, [
    callEndedByHostNotice,
    showSubtitles,
    isTranscriptionEnabled,
    translateToLang,
    audioTranslationEnabled,
    effectiveRoomName,
    courseId,
    eventId,
    captionsLanguage,
    appendTranscriptEntry,
    speakRemoteTranslationIfEnabled,
  ]);

  const handleToggleParticipantsDrawer = useCallback(() => {
    setIsTranscriptDrawerOpen(false);
    setIsLiveKitChatOpen(false);
    setIsMoreMenuOpen(false);
    setIsParticipantsDrawerOpen((prev) => !prev);
  }, []);

  const handleCloseParticipantsDrawer = useCallback(() => {
    setIsParticipantsDrawerOpen(false);
  }, []);

  const handleToggleTranscriptDrawer = useCallback(() => {
    setIsParticipantsDrawerOpen(false);
    setIsLiveKitChatOpen(false);
    setIsMoreMenuOpen(false);
    setIsTranscriptDrawerOpen((prev) => {
      const next = !prev;
      if (next) {
        setIsTranscriptionEnabled(true);
      }
      return next;
    });
  }, []);

  const handleCloseTranscriptDrawer = useCallback(() => {
    setIsTranscriptDrawerOpen(false);
  }, []);

  const handleToggleLiveKitChat = useCallback(() => {
    setIsParticipantsDrawerOpen(false);
    setIsTranscriptDrawerOpen(false);
    setIsLiveKitChatOpen((prev) => {
      const next = !prev;
      if (next) setUnreadChatCount(0);
      return next;
    });
  }, []);

  // 0a. Call Ended by Host Notice View
  if (callEndedByHostNotice) {
    return (
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-8 text-center max-w-lg mx-auto shadow-2xl space-y-5 my-6">
        <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto">
          <PhoneOff className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h3 className="text-lg font-bold text-white">Live Call Ended</h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            The host has ended this session for everyone.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              if (onClose) onClose();
              else if (onLeaveOnly) onLeaveOnly();
            }}
            className="px-5 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Return
          </button>
        </div>
      </div>
    );
  }

  // 0b. Session Access Error View (Student restriction / Ended room)
  if (sessionAccessError) {
    return (
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-8 text-center max-w-lg mx-auto shadow-2xl space-y-5 my-6">
        <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h3 className="text-lg font-bold text-white">
            {isEventCall ? 'Event Session Status' : 'Class Session Status'}
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            {sessionAccessError}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => handleRegenerateToken()}
            disabled={isConnecting}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition flex items-center space-x-1.5 shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
            <span>Check Status</span>
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition"
            >
              Return
            </button>
          )}
        </div>
      </div>
    );
  }

  // 0c. Fast Connecting State (prevents booting Native WebRTC & avoids StrictMode mount-1 disconnect churn)
  if (useLiveKitRoom && (isConnecting || !token || !canConnectLiveKit)) {
    return (
      <div
        ref={containerRef}
        className={`bg-slate-950 overflow-hidden shadow-2xl border border-slate-800 relative w-full flex flex-col items-center justify-center p-6 text-center ${
          isFullscreen ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-none' : 'rounded-2xl min-h-[460px]'
        }`}
        style={{ height: isFullscreen ? '100dvh' : '78dvh' }}
      >
        <div className="w-12 h-12 rounded-full border-4 border-indigo-500/20 border-t-indigo-500 animate-spin mb-4" />
        <h3 className="text-white font-bold text-sm sm:text-base">
          Connecting to {sessionDisplayTitle}...
        </h3>
        <p className="text-slate-400 text-xs mt-1">
          Preparing instant audio &amp; video stream
        </p>
        {(onLeaveOnly || onClose) && (
          <button
            type="button"
            onClick={handleLeave}
            className="mt-5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition flex items-center space-x-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        )}
      </div>
    );
  }

  // 1. Official LiveKit Cloud Room View
  if (useLiveKitRoom && resolvedWsUrl && token && canConnectLiveKit) {
    return (
      <div
        ref={containerRef}
        className={`bg-slate-950 overflow-hidden shadow-2xl border border-slate-800 relative w-full flex flex-col transition-all duration-300 ${
          isFullscreen ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-none' : 'rounded-2xl min-h-[460px]'
        }`}
        style={{ height: isFullscreen ? '100dvh' : '78dvh' }}
      >
        {/* Clean Single-Row Top Bar */}
        <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-4 h-13 flex items-center justify-between relative z-50 shrink-0 gap-2">
          <div className="flex items-center space-x-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <h3 className="font-bold text-white text-xs sm:text-sm truncate max-w-[140px] sm:max-w-xs" title={sessionDisplayTitle}>
              {sessionDisplayTitle}
            </h3>
            <LiveElapsedTimer />
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            {canEndCallForEveryone && waitingParticipants.length > 0 && (
              <button
                type="button"
                onClick={() => setIsParticipantsDrawerOpen(true)}
                className="px-2.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-extrabold flex items-center space-x-1.5 transition shrink-0 cursor-pointer shadow-sm"
                title="View Waiting List"
              >
                <span className="w-2 h-2 rounded-full bg-slate-950 animate-pulse shrink-0" />
                <span>Waiting ({waitingParticipants.length})</span>
              </button>
            )}
            {canInvite && (
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition shrink-0 cursor-pointer"
                title={canEndCallForEveryone ? 'Invite People / Guest Speaker' : 'Invite Attendees'}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Invite</span>
              </button>
            )}

            <LiveClassRecorder
              roomName={cleanRoomName}
              courseId={courseId}
              isInstructor={effectiveRole === 'instructor'}
              isEvent={isEventCall}
              sessionTitle={sessionDisplayTitle}
              stageContainerRef={containerRef}
              lkRoom={lkRoom}
              getLocalMediaStream={() => localStreamRef.current}
              getScreenMediaStream={() => screenStreamRef.current}
              hideIdleTrigger={true}
              recorderRef={recorderRef}
              onStateChange={setRecorderUiState}
            />

            {/* Kebab Overflow Menu (Captions, Transcript & Record) */}
            <div ref={liveKitMoreMenuRef} className="sm:relative">
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                className={`p-2 rounded-lg text-xs font-semibold border transition shrink-0 cursor-pointer ${
                  isMoreMenuOpen || showSubtitles || isTranscriptDrawerOpen
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
                title="Captions, Transcript & Recording"
                aria-label="More call options"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {isMoreMenuOpen && (
                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-[calc(100%-1.5rem)] max-w-xs sm:left-auto sm:translate-x-0 sm:right-0 sm:top-11 sm:mt-0 sm:w-64 sm:max-w-none max-h-[min(65dvh,420px)] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-2 space-y-1 z-[60]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setShowSubtitles((prev) => {
                        const next = !prev;
                        if (next && !isMutedRef.current) {
                          setSpeechRetryNonce((n) => n + 1);
                        }
                        return next;
                      });
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center space-x-2.5">
                      <Subtitles className="w-4 h-4 text-indigo-400" />
                      <span>Live Captions (CC)</span>
                    </span>
                    <span className={`text-[10px] font-bold ${showSubtitles ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {showSubtitles ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleTranscriptDrawer}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center space-x-2.5">
                      <Subtitles className="w-4 h-4 text-emerald-400" />
                      <span>Live Transcript</span>
                    </span>
                    <span className={`text-[10px] font-bold ${isTranscriptDrawerOpen ? 'text-emerald-400' : 'text-slate-500'}`}>
                      {isTranscriptDrawerOpen ? 'OPEN' : 'VIEW'}
                    </span>
                  </button>

                  {recorderUiState.recordingState === 'recording' || recorderUiState.recordingState === 'paused' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        recorderRef.current?.stopRecording();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15 flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center space-x-2.5">
                        <Square className="w-4 h-4 fill-rose-500 text-rose-500" />
                        <span>Stop Recording</span>
                      </span>
                      <span className="text-[10px] font-bold text-rose-400">REC</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        void recorderRef.current?.startRecording();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center space-x-2.5">
                        <Circle className="w-4 h-4 fill-rose-500 text-rose-500" />
                        <span>{isEventCall ? 'Record Event' : 'Record Class'}</span>
                      </span>
                    </button>
                  )}

                  {recorderUiState.hasRecording && recorderUiState.recordingState === 'stopped' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        recorderRef.current?.openPreview();
                      }}
                      className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-indigo-300 hover:bg-slate-800 flex items-center space-x-2.5 cursor-pointer"
                    >
                      <Eye className="w-4 h-4 text-indigo-400" />
                      <span>View Recording</span>
                    </button>
                  )}

                  <div className="pt-1.5 mt-1 border-t border-slate-800 px-2 py-1.5 space-y-2.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Spoken Input Language
                      </label>
                      <select
                        value={captionsLanguage}
                        onChange={(e) => setCaptionsLanguage(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none cursor-pointer"
                      >
                        <option value="en-US">English (US)</option>
                        <option value="en-GB">English (UK)</option>
                        <option value="en-NG">English (NG)</option>
                        <option value="es-ES">Spanish</option>
                        <option value="fr-FR">French</option>
                        <option value="de-DE">German</option>
                        <option value="pt-BR">Portuguese</option>
                        <option value="zh-CN">Chinese</option>
                        <option value="hi-IN">Hindi</option>
                        <option value="ar-SA">Arabic</option>
                      </select>
                    </div>

                    <div>
                      <label className="flex items-center space-x-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        <Languages className="w-3 h-3 text-indigo-400" />
                        <span>Translate Captions &amp; Audio</span>
                      </label>
                      <select
                        value={translateToLang}
                        onChange={(e) => {
                          const nextLang = e.target.value;
                          setTranslateToLang(nextLang);
                          if (nextLang === 'off') {
                            setTranslatedBannerState(null);
                          } else {
                            setShowSubtitles(true);
                            setIsTranscriptionEnabled(true);
                            setSpeechRetryNonce((n) => n + 1);
                            if (audioTranslationEnabled) {
                              warmUpTranslatedSpeech();
                            }
                          }
                        }}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none cursor-pointer"
                      >
                        {TRANSLATION_LANGUAGES.map((lang) => (
                          <option key={lang.code} value={lang.code}>
                            {lang.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={translateToLang === 'off'}
                      onClick={() => {
                        setAudioTranslationEnabled((prev) => {
                          const next = !prev;
                          if (next) warmUpTranslatedSpeech();
                          return next;
                        });
                      }}
                      className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold bg-slate-950/70 hover:bg-slate-800 disabled:opacity-45 text-slate-200 border border-slate-800 flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center space-x-2">
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Speak Translated Audio</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold ${
                          translateToLang !== 'off' && audioTranslationEnabled ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {translateToLang !== 'off' && audioTranslationEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={toggleFullscreen}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer"
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen View"}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* LiveKit Official Room and Video Conference */}
        <div className="flex-1 min-h-0 relative overflow-hidden bg-slate-950">
          <LiveKitRoom
            room={lkRoom}
            connect={true}
            video={false}
            audio={false}
            token={token}
            serverUrl={resolvedWsUrl}
            connectOptions={liveKitConnectOptions}
            data-lk-theme="default"
            style={LIVEKIT_ROOM_STYLE}
            onDisconnected={handleLiveKitDisconnected}
            onMediaDeviceFailure={handleLiveKitMediaDeviceFailure}
            onError={handleLiveKitError}
          >
            {/* Top Right Stage Utility (Participants) */}
            <div className="absolute top-2.5 right-3 z-20 flex items-center space-x-1.5">
              <LiveKitParticipantsTrigger
                onToggleDrawer={handleToggleParticipantsDrawer}
                isEventCall={isEventCall}
              />
            </div>

            <LiveKitRoomController
              initialAudioEnabled={initialAudioEnabled !== false}
              initialVideoEnabled={initialVideoEnabled !== false}
              preCapturedAudioTrackRef={preCapturedAudioTrackRef}
              preCapturedVideoTrackRef={preCapturedVideoTrackRef}
              preCaptureAudioPromiseRef={preCaptureAudioPromiseRef}
              preCaptureVideoPromiseRef={preCaptureVideoPromiseRef}
              disconnectRef={liveKitDisconnectRef}
              localProfile={localProfilePayload}
              canManageParticipants={canEndCallForEveryone}
              isSpeakerRole={isSpeaker}
              canShareScreen={canShareScreen}
              authorizedScreenSharers={authorizedScreenSharers}
              onProfileReceived={handleProfileReceived}
              onScreenShareAuthReceived={handleScreenShareAuthReceived}
              onCaptionReceived={handleRemoteCaptionReceived}
              onChatReceived={appendRemoteChatMessage}
              onRoomEndedSignal={handleLiveKitRoomEndedSignal}
              onMediaWarning={handleLiveKitMediaWarning}
              onLocalMediaStateChange={handleLiveKitLocalMediaStateChange}
            />
            <MobileAudioPlaybackGuard
              mediaWarning={mediaDeviceWarning}
              onDismissMediaWarning={handleDismissMediaWarning}
              isEventCall={isEventCall}
            />
            <VideoConference />

            {/* Floating Live Captions Overlay */}
            {(showSubtitles || (translateToLang !== 'off' && Boolean(liveCaptionBanner))) && (
              <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none max-w-xl w-[92%] flex justify-center">
                <div className="bg-slate-950/90 backdrop-blur-md border border-slate-700/70 px-4 py-2 rounded-xl text-center shadow-2xl">
                  {liveCaptionBanner ? (
                    <p data-bp-live-caption="true" className="text-xs sm:text-sm text-white leading-snug">
                      <span className="font-bold text-indigo-300 mr-1.5">{liveCaptionBanner.speaker}:</span>
                      <span className={liveCaptionBanner.isFinal ? 'text-slate-100' : 'text-slate-300 italic'}>
                        {displayedLiveCaptionText}
                      </span>
                    </p>
                  ) : speechStatusError && !isMuted ? (
                    <p className="text-[11px] text-amber-300">
                      {speechStatusError}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-300">
                      {isMuted
                        ? 'Live Captions on — captions appear automatically as speakers talk.'
                        : 'Live Captions on — listening for speech...'}
                    </p>
                  )}
                </div>
              </div>
            )}

            <LiveKitDomPortalController
              containerRef={containerRef}
              onLeave={stableHandleLeave}
              onEndForAll={stableHandleEndForAll}
              canEndCallForEveryone={canEndCallForEveryone}
              canShareScreen={canShareScreen}
              isScreenSharing={isScreenSharing}
              onToggleScreenShare={handleToggleLiveKitScreenShare}
              isChatOpen={isLiveKitChatOpen}
              onToggleChat={handleToggleLiveKitChat}
              unreadChatCount={unreadChatCount}
              selectedMicPreset={selectedMicPreset}
              selectedCameraPreset={selectedCameraPreset}
              openDeviceMenu={openDeviceMenu}
              onToggleDeviceMenu={(menu) => setOpenDeviceMenu((prev) => (prev === menu ? null : menu))}
              onCloseDeviceMenu={() => setOpenDeviceMenu(null)}
              onSelectMicPreset={(preset) => void handleSelectMicPreset(preset)}
              onSelectCameraPreset={(preset) => void handleSelectCameraPreset(preset)}
            />
            <LiveKitParticipantsPanel
              isOpen={isParticipantsDrawerOpen}
              onClose={handleCloseParticipantsDrawer}
              effectiveRole={effectiveRole}
              syncedProfiles={liveKitProfiles}
              localDisplayName={displayName}
              isEventCall={isEventCall}
              canManageParticipants={canEndCallForEveryone}
              authorizedScreenSharers={authorizedScreenSharers}
              waitingParticipants={waitingParticipants}
              onAcceptWaitingUser={onAcceptWaitingUser}
              onRejectWaitingUser={onRejectWaitingUser}
              onAcceptAllWaiting={onAcceptAllWaiting}
              onToggleScreenShareAuth={(identity, allow) =>
                void handleHostToggleScreenShareAuth(identity, allow)
              }
              onMuteParticipant={(identity) =>
                void handleHostControlParticipantMedia(identity, { muteAudio: true })
              }
              onVideoOffParticipant={(identity) =>
                void handleHostControlParticipantMedia(identity, { turnOffVideo: true })
              }
              onMuteAllParticipants={() =>
                void handleHostControlParticipantMedia(null, { muteAudio: true, applyToAll: true })
              }
              onVideoOffAllParticipants={() =>
                void handleHostControlParticipantMedia(null, { turnOffVideo: true, applyToAll: true })
              }
            />

            {/* Slide-Over Persistent Live Chat Drawer */}
            {isLiveKitChatOpen && (
              <div className="absolute inset-y-0 right-0 w-80 max-w-[92vw] sm:max-w-[85vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 shadow-2xl z-40 flex flex-col animate-in slide-in-from-right duration-200">
                <div className="p-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
                  <div className="flex items-center space-x-2">
                    <MessageSquare className="w-4 h-4 text-indigo-400" />
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Call Chat ({chatMessages.filter((m) => !m.isSystem).length})
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLiveKitChatOpen(false)}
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
                          : msg.sender === displayName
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

                <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-800 flex gap-2 shrink-0 bg-slate-900">
                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Type a message..."
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs outline-none focus:border-indigo-500"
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

            {/* Slide-Over Official Meeting Minutes Drawer */}
            {isTranscriptDrawerOpen && (
              <div className="absolute inset-y-0 right-0 w-96 max-w-[92vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 shadow-2xl z-40 flex flex-col animate-in slide-in-from-right duration-200">
                <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-indigo-400" />
                    <h4 className="text-xs font-bold text-white tracking-wide">
                      Meeting Minutes
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseTranscriptDrawer}
                    className="px-2.5 py-1 text-slate-300 hover:text-white rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold flex items-center space-x-1 transition cursor-pointer"
                    aria-label="Close meeting minutes"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close</span>
                  </button>
                </div>
                <div className="flex-1 min-h-0 p-3 flex flex-col">
                  <LiveClassTranscript
                    courseId={courseId}
                    sessionTitle={sessionDisplayTitle}
                    speakerName={displayName}
                    speakerRole={roleLabel}
                    initialLanguage={captionsLanguage}
                    externalEntries={transcriptEntries}
                    externalControlled={true}
                    externalIsListening={isTranscriptionActive}
                    externalIsMuted={isMuted}
                    externalInterimText={visibleInterimCaption}
                    externalSpeechError={speechStatusError}
                    translateToLang={translateToLang}
                    translatedTexts={translatedEntriesMap}
                    onPlayTranslatedText={(text, key) => {
                      warmUpTranslatedSpeech();
                      const target =
                        translateToLangRef.current !== 'off'
                          ? translateToLangRef.current
                          : captionsLanguage.split('-')[0] || 'en';
                      speakTranslatedText(text, target, {
                        key: key || `replay_${Date.now()}`,
                        onSpeakingChange: (speaking) => {
                          applyRemoteAudioDucking(speaking);
                          suppressLocalSttUntilRef.current = speaking ? Date.now() + 8000 : Date.now() + 700;
                        },
                      });
                    }}
                    onRetrySpeechCapture={handleRetrySpeechCapture}
                    onToggleExternalListening={() => {
                      if (isTranscriptionEnabled) {
                        setIsTranscriptionEnabled(false);
                      } else {
                        setIsTranscriptionEnabled(true);
                      }
                    }}
                    onLanguageChange={setCaptionsLanguage}
                    onClearTranscript={() => {
                      setTranscriptEntries([]);
                      try {
                        localStorage.removeItem(transcriptStorageKey);
                      } catch {
                        /* ignore */
                      }
                    }}
                    onCaptionChange={handleTranscriptCaptionChange}
                  />
                </div>
              </div>
            )}
          </LiveKitRoom>
        </div>

        {/* Screen Share Notice Modal (LiveKit) */}
        {showScreenShareNotice && (
          <div className="absolute inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 text-center shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="w-14 h-14 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mx-auto">
                <Monitor className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Screen Capture Restricted</h3>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Browser security rules restrict live screen sharing inside embedded preview frames. To present your screen, open the application directly in a standalone browser tab.
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition shadow-lg flex items-center justify-center space-x-2"
                >
                  <Monitor className="w-4 h-4" />
                  <span>Open App in Standalone Tab</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowScreenShareNotice(false)}
                  className="w-full py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Dismiss Notice
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Invite Modal (Host sees Speaker + Attendee links; Participants see Attendee link only) */}
        {canInvite && (
          <InvitePeopleModal
            isOpen={isInviteModalOpen}
            onClose={() => setIsInviteModalOpen(false)}
            attendeeJoinUrl={attendeeJoinUrl}
            speakerJoinUrl={speakerJoinUrl}
            copiedAttendeeUrl={copiedAttendeeUrl}
            copiedSpeakerUrl={copiedSpeakerUrl}
            onCopyAttendee={handleCopyAttendeeLink}
            onCopySpeaker={handleCopySpeakerLink}
            sessionTitle={sessionDisplayTitle}
            isEventCall={isEventCall}
            canInviteSpeakers={canEndCallForEveryone}
          />
        )}
      </div>
    );
  }

  // 2. Native Embedded Conference Stage
  return (
    <div
      ref={containerRef}
      className={`bg-slate-950 overflow-hidden shadow-2xl border border-slate-800 relative w-full flex flex-col transition-all duration-300 ${
        isFullscreen ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-none' : 'rounded-2xl min-h-[460px]'
      }`}
      style={{ height: isFullscreen ? '100dvh' : '74dvh' }}
    >
      {/* Streamlined Responsive Top Bar */}
      <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-4 h-13 flex items-center justify-between z-50 shrink-0 gap-2 relative">
        {/* Left: Live indicator + truncated title + tabular timer */}
        <div className="flex items-center space-x-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <h3 className="font-bold text-white text-xs sm:text-sm truncate max-w-[130px] sm:max-w-xs" title={sessionDisplayTitle}>
            {sessionDisplayTitle}
          </h3>
          <LiveElapsedTimer />
        </div>

        {/* Right: Primary utility buttons + Desktop actions + Mobile More menu */}
        <div className="flex items-center space-x-1.5 shrink-0">
          {canEndCallForEveryone && waitingParticipants.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setIsMoreMenuOpen(false);
                setActiveSidebarTab('participants');
              }}
              className="min-h-[40px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center space-x-1.5 transition cursor-pointer shadow-sm"
              title="View Waiting List"
            >
              <span className="w-2 h-2 rounded-full bg-slate-950 animate-pulse shrink-0" />
              <span>Waiting ({waitingParticipants.length})</span>
            </button>
          )}
          {/* Participants Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setActiveSidebarTab(activeSidebarTab === 'participants' ? null : 'participants');
            }}
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg text-xs font-semibold border transition flex items-center justify-center space-x-1.5 cursor-pointer ${
              activeSidebarTab === 'participants' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            title="Participants"
          >
            <Users className="w-4 h-4" />
            <span className="text-[11px] font-bold tabular-nums">{totalNativeParticipants.toLocaleString()}</span>
          </button>

          {/* Chat Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              if (activeSidebarTab !== 'chat') {
                setUnreadChatCount(0);
              }
              setActiveSidebarTab(activeSidebarTab === 'chat' ? null : 'chat');
            }}
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg text-xs font-semibold border transition flex items-center justify-center relative cursor-pointer ${
              activeSidebarTab === 'chat' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            title="Chat"
          >
            <MessageSquare className="w-4 h-4" />
            {unreadChatCount > 0 && activeSidebarTab !== 'chat' && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-indigo-500 text-white text-[9px] font-extrabold leading-tight">
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </button>

          {/* Invite Button (Host sees Speaker + Attendee links; Participants see Attendee link only) */}
          {canInvite && (
            <button
              type="button"
              onClick={() => setIsInviteModalOpen(true)}
              className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer shrink-0"
              title={canEndCallForEveryone ? 'Invite People / External Guest Speaker' : 'Invite Attendees'}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Invite</span>
            </button>
          )}

          <LiveClassRecorder
            roomName={cleanRoomName}
            courseId={courseId}
            isInstructor={effectiveRole === 'instructor'}
            isEvent={isEventCall}
            sessionTitle={sessionDisplayTitle}
            stageContainerRef={containerRef}
            lkRoom={null}
            getLocalMediaStream={() => localStreamRef.current}
            getScreenMediaStream={() => screenStreamRef.current}
            hideIdleTrigger={true}
            recorderRef={recorderRef}
            onStateChange={setRecorderUiState}
          />

          {/* Kebab Overflow Menu (Captions, Transcript, Record & Settings) */}
          <div ref={nativeMoreMenuRef} className="sm:relative">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition cursor-pointer ${
                isMoreMenuOpen || showSubtitles || activeSidebarTab === 'transcript' || activeSidebarTab === 'settings'
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
              title="Captions, Transcript & Recording"
              aria-label="More call options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {isMoreMenuOpen && (
              <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-[calc(100%-1.5rem)] max-w-xs sm:left-auto sm:translate-x-0 sm:right-0 sm:top-12 sm:mt-0 sm:w-64 sm:max-w-none max-h-[min(65dvh,420px)] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-2 space-y-1 z-[60]">
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setShowSubtitles((prev) => {
                      const next = !prev;
                      if (next && !isMutedRef.current) {
                        setSpeechRetryNonce((n) => n + 1);
                      }
                      return next;
                    });
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center space-x-2.5">
                    <Subtitles className="w-4 h-4 text-indigo-400" />
                    <span>Live Captions (CC)</span>
                  </span>
                  <span className={`text-[10px] font-bold ${showSubtitles ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {showSubtitles ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    const nextOpen = activeSidebarTab !== 'transcript';
                    if (nextOpen) {
                      setIsTranscriptionEnabled(true);
                    }
                    setActiveSidebarTab(nextOpen ? 'transcript' : null);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center space-x-2.5">
                    <Subtitles className="w-4 h-4 text-emerald-400" />
                    <span>Live Transcript</span>
                  </span>
                  <span className={`text-[10px] font-bold ${activeSidebarTab === 'transcript' ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {activeSidebarTab === 'transcript' ? 'OPEN' : 'VIEW'}
                  </span>
                </button>

                {recorderUiState.recordingState === 'recording' || recorderUiState.recordingState === 'paused' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      recorderRef.current?.stopRecording();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center space-x-2.5">
                      <Square className="w-4 h-4 fill-rose-500 text-rose-500" />
                      <span>Stop Recording</span>
                    </span>
                    <span className="text-[10px] font-bold text-rose-400">REC</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      void recorderRef.current?.startRecording();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center space-x-2.5">
                      <Circle className="w-4 h-4 fill-rose-500 text-rose-500" />
                      <span>{isEventCall ? 'Record Event' : 'Record Class'}</span>
                    </span>
                  </button>
                )}

                {recorderUiState.hasRecording && recorderUiState.recordingState === 'stopped' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      recorderRef.current?.openPreview();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-indigo-300 hover:bg-slate-800 flex items-center space-x-2.5 cursor-pointer"
                  >
                    <Eye className="w-4 h-4 text-indigo-400" />
                    <span>View Recording</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    setActiveSidebarTab(activeSidebarTab === 'settings' ? null : 'settings');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center space-x-2.5 cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-slate-400" />
                  <span>Audio &amp; Caption Settings</span>
                </button>

                <div className="pt-1.5 mt-1 border-t border-slate-800 px-2 py-1.5 space-y-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      Spoken Input Language
                    </label>
                    <select
                      value={captionsLanguage}
                      onChange={(e) => setCaptionsLanguage(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="en-US">English (US)</option>
                      <option value="en-GB">English (UK)</option>
                      <option value="en-NG">English (NG)</option>
                      <option value="es-ES">Spanish</option>
                      <option value="fr-FR">French</option>
                      <option value="de-DE">German</option>
                      <option value="pt-BR">Portuguese</option>
                      <option value="zh-CN">Chinese</option>
                      <option value="hi-IN">Hindi</option>
                      <option value="ar-SA">Arabic</option>
                    </select>
                  </div>

                  <div>
                    <label className="flex items-center space-x-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                      <Languages className="w-3 h-3 text-indigo-400" />
                      <span>Translate Captions &amp; Audio</span>
                    </label>
                    <select
                      value={translateToLang}
                      onChange={(e) => {
                        const nextLang = e.target.value;
                        setTranslateToLang(nextLang);
                        if (nextLang === 'off') {
                          setTranslatedBannerState(null);
                        } else {
                          setShowSubtitles(true);
                          setIsTranscriptionEnabled(true);
                          setSpeechRetryNonce((n) => n + 1);
                          if (audioTranslationEnabled) {
                            warmUpTranslatedSpeech();
                          }
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-slate-200 outline-none cursor-pointer"
                    >
                      {TRANSLATION_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={translateToLang === 'off'}
                    onClick={() => {
                      setAudioTranslationEnabled((prev) => {
                        const next = !prev;
                        if (next) warmUpTranslatedSpeech();
                        return next;
                      });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold bg-slate-950/70 hover:bg-slate-800 disabled:opacity-45 text-slate-200 border border-slate-800 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Speak Translated Audio</span>
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        translateToLang !== 'off' && audioTranslationEnabled ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {translateToLang !== 'off' && audioTranslationEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>


        </div>
      </div>

      {/* Center Stage & Sidebar Layout */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <RemoteAudioRack
          participants={audioPlaybackParticipants}
          onAudioBlocked={() => setIsNativeAudioBlocked(true)}
          onAudioUnlocked={() => setIsNativeAudioBlocked(false)}
        />
        {/* Video Canvas Stage */}
        <div className="flex-1 bg-slate-950 flex flex-col items-center justify-center p-2 sm:p-4 relative overflow-hidden">
          {/* Native Audio Autoplay Unlock & Device Notice Banners */}
          {(isNativeAudioBlocked || mediaDeviceWarning) && (
            <div className="absolute top-3 inset-x-3 z-30 flex flex-col items-center gap-2 pointer-events-none">
              {isNativeAudioBlocked && (
                <button
                  type="button"
                  onClick={() => unlockNativeAudio()}
                  className="pointer-events-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center space-x-2 animate-bounce cursor-pointer border border-amber-300"
                >
                  <Volume2 className="w-4 h-4 shrink-0" />
                  <span>Audio Blocked — Tap Here to Hear Call</span>
                </button>
              )}
              {mediaDeviceWarning && (
                <div className="pointer-events-auto max-w-md bg-slate-900/95 border border-amber-500/40 text-amber-200 px-3 py-1.5 rounded-xl text-[11px] flex items-center justify-between gap-2.5 shadow-lg">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>{mediaDeviceWarning}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMediaDeviceWarning(null)}
                    className="text-slate-400 hover:text-white font-bold px-1 cursor-pointer"
                  >
                    &times;
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Main Presenter / Multi-User WebRTC Stage */}
          <div className="w-full h-full max-w-6xl rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 shadow-xl relative flex items-center justify-center p-1.5 sm:p-3">
            {/* If screen sharing is active: full center display of screen */}
            {isScreenSharing ? (
              <div data-bp-screen-share="true" data-bp-tile={`${displayName} (Screen)`} className="relative w-full h-full flex items-center justify-center bg-black rounded-xl overflow-hidden">
                <video
                  ref={screenVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain"
                />
                {/* Floating Self Camera PiP in Corner */}
                <div data-bp-tile={`${displayName} (You)`} className="absolute bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 w-28 sm:w-48 aspect-video bg-slate-900 rounded-xl overflow-hidden border border-slate-700 shadow-2xl z-20">
                  {!isVideoOff ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover -scale-x-100"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800 text-slate-300">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-xs sm:text-sm">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : remoteParticipants.length === 0 ? (
              /* Solo view (Local user is alone in the room) */
              <div data-bp-tile={`${displayName} (You)`} className="relative w-full h-full rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center">
                {!isVideoOff ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover -scale-x-100 rounded-xl"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center p-6 space-y-3">
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center font-black text-white text-3xl sm:text-4xl shadow-2xl">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-white font-bold text-base">{displayName}</h4>
                      <p className="text-xs text-slate-400">{roleLabel} · Waiting for others</p>
                    </div>
                  </div>
                )}

                {/* Local user identity & mic badge */}
                <div className="absolute bottom-3 left-3 bg-slate-950/80 backdrop-blur-md border border-slate-700/60 px-3 py-1.5 rounded-xl flex items-center space-x-2 text-white text-xs shadow-lg">
                  <span className="font-bold truncate max-w-[160px]">{displayName} (You)</span>
                  {isMuted ? (
                    <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                </div>
              </div>
            ) : (
              /* Multi-user Grid Stage (Local user + remote participants) */
              <div
                className={`w-full h-full grid gap-2 sm:gap-3 overflow-y-auto p-1 ${
                  remoteParticipants.length === 1
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : remoteParticipants.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {/* Local User Tile */}
                <div
                  data-bp-tile={`${displayName} (You)`}
                  className="relative w-full h-full min-h-[160px] sm:min-h-[220px] rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-lg flex items-center justify-center transition"
                >
                  {!isVideoOff ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover -scale-x-100 rounded-2xl"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center p-4">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-lg sm:text-xl shadow-lg mb-2">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-bold text-white">{displayName} (You)</span>
                      <span className="text-xs text-slate-400 mt-0.5">{roleLabel}</span>
                    </div>
                  )}
                  <div className="absolute bottom-2.5 left-2.5 bg-slate-950/80 backdrop-blur-md border border-slate-700/60 px-2.5 py-1 rounded-xl flex items-center space-x-1.5 text-white text-xs shadow-lg">
                    <span className="font-bold truncate max-w-[120px] sm:max-w-[160px]">{displayName} (You)</span>
                    {isMuted ? (
                      <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                  </div>
                </div>

                {/* Remote Participants Tiles (capped at 24 total grid tiles for 10,000+ scaling) */}
                {visibleGridRemotePeers.map((p) => (
                  <RemoteVideoTile
                    key={p.id}
                    participant={p}
                  />
                ))}

                {totalNativeParticipants - 1 > visibleGridRemotePeers.length && (
                  <div className="relative w-full h-full min-h-[160px] sm:min-h-[220px] rounded-2xl overflow-hidden bg-slate-900/80 border border-slate-800 shadow-lg flex flex-col items-center justify-center p-4 text-center">
                    <div className="w-12 h-12 rounded-full bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 flex items-center justify-center font-black text-sm mb-2">
                      +{(totalNativeParticipants - 1 - visibleGridRemotePeers.length).toLocaleString()}
                    </div>
                    <span className="text-xs font-bold text-white">More Participants</span>
                    <span className="text-[11px] text-slate-400 mt-0.5">Listening in large call mode</span>
                  </div>
                )}
              </div>
            )}

            {/* Connecting State while Camera/Mic initializes */}
            {!isLocalMediaReady && (
              <div className="absolute inset-0 bg-slate-950 flex flex-col items-center justify-center space-y-4 p-8 text-center z-10 animate-in fade-in duration-200">
                <div className="w-12 h-12 rounded-full border-4 border-indigo-500/20 border-t-indigo-500 animate-spin" />
                <div>
                  <h4 className="text-white font-bold text-sm">
                    {isEventCall ? 'Connecting Live Event...' : 'Connecting Live Classroom...'}
                  </h4>
                  <p className="text-slate-400 text-xs mt-1">Starting audio &amp; video</p>
                </div>
              </div>
            )}

            {/* Hand Raised Badge */}
            {handRaised && (
              <div className="absolute top-3 left-3 bg-amber-500 text-slate-950 font-black text-xs px-3 py-1.5 rounded-xl flex items-center space-x-1.5 shadow-lg animate-bounce pointer-events-none z-10">
                <Hand className="w-4 h-4" />
                <span>Hand Raised</span>
              </div>
            )}

            {/* Live Captions Overlay */}
            {(showSubtitles || (translateToLang !== 'off' && Boolean(liveCaptionBanner))) && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-slate-950/90 backdrop-blur-md border border-slate-700/70 px-4 py-2 rounded-xl text-center max-w-lg w-[92%] shadow-2xl pointer-events-none z-20">
                {liveCaptionBanner ? (
                  <p data-bp-live-caption="true" className="text-xs sm:text-sm text-white leading-snug">
                    <span className="font-bold text-indigo-300 mr-1.5">{liveCaptionBanner.speaker}:</span>
                    <span className={liveCaptionBanner.isFinal ? 'text-slate-100' : 'text-slate-300 italic'}>
                      {displayedLiveCaptionText}
                    </span>
                  </p>
                ) : speechStatusError && !isMuted ? (
                  <span className="text-[11px] text-amber-300">{speechStatusError}</span>
                ) : (
                  <span className="text-[11px] text-slate-300">
                    {isMuted
                      ? 'Live Captions on — captions appear automatically as speakers talk.'
                      : 'Live Captions on — listening for speech...'}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Dynamic Sidebar Drawer: Full Overlay on Mobile (< md), Docked Right Column on Desktop */}
        {activeSidebarTab && (
          <div className="absolute inset-0 md:static md:w-80 lg:w-96 bg-slate-900 md:border-l border-slate-800 flex flex-col z-40 animate-in slide-in-from-right duration-200">
            {/* Sidebar Header */}
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-bold text-white capitalize flex items-center space-x-2">
                {activeSidebarTab === 'chat' && <MessageSquare className="w-4 h-4 text-indigo-400" />}
                {activeSidebarTab === 'participants' && <Users className="w-4 h-4 text-indigo-400" />}
                {activeSidebarTab === 'transcript' && <FileText className="w-4 h-4 text-indigo-400" />}
                {activeSidebarTab === 'settings' && <Settings className="w-4 h-4 text-indigo-400" />}
                <span>{activeSidebarTab === 'transcript' ? 'Meeting Minutes' : activeSidebarTab}</span>
              </h4>
              <button
                type="button"
                onClick={() => setActiveSidebarTab(null)}
                className="min-h-[34px] px-2.5 flex items-center justify-center space-x-1 text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                title={`Close ${activeSidebarTab}`}
                aria-label={`Close ${activeSidebarTab}`}
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            {/* Sidebar Tab Contents */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
              {activeSidebarTab === 'chat' && (
                <div className="flex flex-col h-full justify-between space-y-3">
                  <div className="space-y-3 overflow-y-auto pr-1">
                    {chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-3 rounded-xl ${
                          msg.isSystem
                            ? 'bg-indigo-950/40 border border-indigo-500/20 text-indigo-300'
                            : msg.sender === displayName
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

                  <form onSubmit={handleSendMessage} className="flex gap-2 pt-2 border-t border-slate-800">
                    <input
                      type="text"
                      value={newMessage}
                      onChange={e => setNewMessage(e.target.value)}
                      placeholder="Type a message..."
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-xs outline-none focus:border-indigo-500"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}

              {activeSidebarTab === 'participants' && (() => {
                const nQuery = nativeParticipantSearch.trim().toLowerCase();
                const filteredNative = nQuery
                  ? prioritizedRemoteParticipants.filter((p) =>
                      `${p.displayName} ${p.role || ''}`.toLowerCase().includes(nQuery)
                    )
                  : prioritizedRemoteParticipants;
                const displayedNative = filteredNative.slice(0, nativeParticipantLimit);
                return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <span>
                      {isEventCall
                        ? `In Event (${totalNativeParticipants.toLocaleString()})`
                        : `In Classroom (${totalNativeParticipants.toLocaleString()})`}
                    </span>
                  </div>

                  {canEndCallForEveryone && waitingParticipants.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                          Waiting List ({waitingParticipants.length})
                        </span>
                        {onAcceptAllWaiting && (
                          <button
                            type="button"
                            onClick={() => void onAcceptAllWaiting()}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Accept All ({waitingParticipants.length})
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {waitingParticipants.map((wp) => (
                          <div
                            key={wp.userId}
                            className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate text-[11px]">{wp.name}</p>
                              {wp.email && (
                                <p className="text-[9px] text-slate-400 truncate">{wp.email}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {onAcceptWaitingUser && (
                                <button
                                  type="button"
                                  onClick={() => void onAcceptWaitingUser(wp.userId)}
                                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Accept
                                </button>
                              )}
                              {onRejectWaitingUser && (
                                <button
                                  type="button"
                                  onClick={() => void onRejectWaitingUser(wp.userId)}
                                  className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-bold cursor-pointer"
                                  title="Decline"
                                >
                                  &times;
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {canEndCallForEveryone && remoteParticipants.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleHostControlParticipantMedia(null, { muteAudio: true, applyToAll: true })
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[11px] font-bold flex items-center justify-center space-x-1 transition cursor-pointer"
                        title="Mute all participants' microphones"
                      >
                        <MicOff className="w-3.5 h-3.5 shrink-0" />
                        <span>Mute All</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleHostControlParticipantMedia(null, { turnOffVideo: true, applyToAll: true })
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-bold flex items-center justify-center space-x-1 transition cursor-pointer"
                        title="Turn off all participants' cameras"
                      >
                        <VideoOff className="w-3.5 h-3.5 shrink-0" />
                        <span>Videos Off</span>
                      </button>
                    </div>
                  )}

                  {remoteParticipants.length > 10 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                      <input
                        type="text"
                        value={nativeParticipantSearch}
                        onChange={(e) => {
                          setNativeParticipantSearch(e.target.value);
                          setNativeParticipantLimit(80);
                        }}
                        placeholder="Search participants..."
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}

                  {/* Local User Tile */}
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-xs shrink-0">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-white block text-xs truncate">{displayName} (You)</span>
                        <span className="text-[10px] text-slate-400">{roleLabel}</span>
                      </div>
                    </div>
                    <div className="flex items-center space-x-1.5 text-slate-400 shrink-0">
                      {isMuted ? <MicOff className="w-3.5 h-3.5 text-red-400" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                      {isVideoOff ? <VideoOff className="w-3.5 h-3.5 text-red-400" /> : <Video className="w-3.5 h-3.5 text-emerald-400" />}
                    </div>
                  </div>

                  {/* Remote Connected Participants / Guests */}
                  {displayedNative.map((p) => {
                    const isParticipantSpeaker =
                      p.role === 'speaker' ||
                      p.role === 'guest_speaker' ||
                      p.displayName.toLowerCase().includes('speaker');
                    const isParticipantHost =
                      p.role === 'instructor' || p.role === 'teacher' || p.role === 'super_admin';
                    const isNativeParticipantAuthSharer = authorizedScreenSharers.includes(p.id);
                    const nativeAlreadyHasShare = isParticipantSpeaker || isParticipantHost;
                    return (
                      <div
                        key={p.id}
                        className="p-3 bg-slate-950/80 rounded-xl border border-slate-800/80 flex items-center justify-between animate-in fade-in"
                      >
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-white text-xs shrink-0 ${
                              isParticipantSpeaker ? 'bg-purple-600' : 'bg-indigo-600'
                            }`}
                          >
                            {(p.displayName || 'G').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-white block text-xs truncate">{p.displayName}</span>
                            <div className="flex items-center space-x-1">
                              <span className="text-[10px] text-purple-400">
                                {isParticipantSpeaker ? 'Guest Speaker 🎙️' : p.role || 'Connected'}
                              </span>
                              {!nativeAlreadyHasShare && isNativeParticipantAuthSharer && (
                                <span className="px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded text-[9px] font-bold">
                                  Presenter
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-1 text-slate-400 shrink-0">
                          {canEndCallForEveryone ? (
                            <>
                              {!nativeAlreadyHasShare && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleHostToggleScreenShareAuth(p.id, !isNativeParticipantAuthSharer)
                                  }
                                  title={
                                    isNativeParticipantAuthSharer
                                      ? `Revoke screen share permission from ${p.displayName}`
                                      : `Allow ${p.displayName} to share screen`
                                  }
                                  className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                    isNativeParticipantAuthSharer
                                      ? 'bg-indigo-500/25 hover:bg-red-500/20 border-indigo-500/50 hover:border-red-500/40 text-indigo-300 hover:text-red-300'
                                      : 'bg-slate-900 hover:bg-indigo-500/20 border-slate-800 hover:border-indigo-500/40 text-slate-400 hover:text-indigo-300'
                                  }`}
                                >
                                  <Monitor className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void handleHostControlParticipantMedia(p.id, { muteAudio: true })
                                }
                                disabled={Boolean(p.isMuted)}
                                title={p.isMuted ? `${p.displayName} is muted` : `Mute ${p.displayName}`}
                                className={`p-1.5 rounded-lg border transition ${
                                  !p.isMuted
                                    ? 'bg-emerald-500/10 hover:bg-red-500/20 border-emerald-500/30 hover:border-red-500/40 text-emerald-400 hover:text-red-300 cursor-pointer'
                                    : 'bg-slate-900 border-slate-800 text-red-400/70 cursor-default'
                                }`}
                              >
                                {p.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleHostControlParticipantMedia(p.id, { turnOffVideo: true })
                                }
                                disabled={Boolean(p.isVideoOff)}
                                title={
                                  p.isVideoOff
                                    ? `${p.displayName}'s camera is off`
                                    : `Turn off ${p.displayName}'s camera`
                                }
                                className={`p-1.5 rounded-lg border transition ${
                                  !p.isVideoOff
                                    ? 'bg-emerald-500/10 hover:bg-amber-500/20 border-emerald-500/30 hover:border-amber-500/40 text-emerald-400 hover:text-amber-300 cursor-pointer'
                                    : 'bg-slate-900 border-slate-800 text-slate-500 cursor-default'
                                }`}
                              >
                                {p.isVideoOff ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                              </button>
                            </>
                          ) : (
                            <>
                              {p.isMuted ? (
                                <MicOff className="w-3.5 h-3.5 text-red-400" />
                              ) : (
                                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                              {p.isVideoOff ? (
                                <VideoOff className="w-3.5 h-3.5 text-red-400" />
                              ) : (
                                <Video className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {filteredNative.length > nativeParticipantLimit && (
                    <button
                      type="button"
                      onClick={() => setNativeParticipantLimit((n) => n + 80)}
                      className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 text-xs font-bold border border-slate-700 transition cursor-pointer"
                    >
                      Show 80 more ({(filteredNative.length - displayedNative.length).toLocaleString()} remaining)
                    </button>
                  )}

                  {remoteTotalPeerCount > remoteParticipants.length && (
                    <p className="text-[11px] text-center text-slate-400 pt-1">
                      Showing top {remoteParticipants.length} active of {totalNativeParticipants.toLocaleString()} total participants
                    </p>
                  )}
                </div>
                );
              })()}

              {activeSidebarTab === 'transcript' && (
                <div className="h-full flex flex-col min-h-0">
                  <LiveClassTranscript
                    courseId={courseId}
                    sessionTitle={sessionDisplayTitle}
                    speakerName={displayName}
                    speakerRole={roleLabel}
                    initialLanguage={captionsLanguage}
                    externalEntries={transcriptEntries}
                    externalControlled={true}
                    externalIsListening={isTranscriptionActive}
                    externalIsMuted={isMuted}
                    externalInterimText={visibleInterimCaption}
                    externalSpeechError={speechStatusError}
                    translateToLang={translateToLang}
                    translatedTexts={translatedEntriesMap}
                    onPlayTranslatedText={(text, key) => {
                      warmUpTranslatedSpeech();
                      const target =
                        translateToLangRef.current !== 'off'
                          ? translateToLangRef.current
                          : captionsLanguage.split('-')[0] || 'en';
                      speakTranslatedText(text, target, {
                        key: key || `replay_${Date.now()}`,
                        onSpeakingChange: (speaking) => {
                          applyRemoteAudioDucking(speaking);
                          suppressLocalSttUntilRef.current = speaking ? Date.now() + 8000 : Date.now() + 700;
                        },
                      });
                    }}
                    onRetrySpeechCapture={handleRetrySpeechCapture}
                    onToggleExternalListening={() => {
                      if (isTranscriptionEnabled) {
                        setIsTranscriptionEnabled(false);
                      } else {
                        setIsTranscriptionEnabled(true);
                      }
                    }}
                    onLanguageChange={setCaptionsLanguage}
                    onClearTranscript={() => {
                      setTranscriptEntries([]);
                      try {
                        localStorage.removeItem(transcriptStorageKey);
                      } catch {
                        /* ignore */
                      }
                    }}
                    onCaptionChange={handleTranscriptCaptionChange}
                  />
                </div>
              )}

              {activeSidebarTab === 'settings' && (
                <div className="space-y-4">
                  <div>
                    <label className="text-slate-300 font-semibold block mb-1.5">
                      Live Subtitles &amp; Captions Language:
                    </label>
                    <select
                      value={captionsLanguage}
                      onChange={e => setCaptionsLanguage(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-white outline-none focus:border-indigo-500"
                    >
                      <option value="en-US">English (United States)</option>
                      <option value="en-NG">English (Nigeria)</option>
                      <option value="es-ES">Spanish (Español)</option>
                      <option value="fr-FR">French (Français)</option>
                      <option value="ar-SA">Arabic (العربية)</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => unlockNativeAudio()}
                    className="w-full py-2.5 px-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-xl text-xs font-bold flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                    <span>Test / Unblock Speaker Audio</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Thumb-Friendly Call Control Bar */}
      <div className="bg-slate-900 border-t border-slate-800 px-2 sm:px-5 py-2 sm:py-2.5 flex items-center justify-center sm:justify-between gap-1.5 sm:gap-2 z-20 shrink-0 overflow-visible">
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 max-w-full overflow-visible">
          <div className="inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              className={`h-9 px-2.5 sm:h-10 sm:px-3 flex items-center justify-center gap-1.5 rounded-l-lg sm:rounded-l-xl border transition-all cursor-pointer shrink-0 ${isMuted ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
              title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
            >
              {isMuted ? <MicOff className="w-4 h-4 sm:w-[18px] sm:h-[18px]" /> : <Mic className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}
              {!isMuted && (
                <span className="flex items-end space-x-0.5 h-3.5" aria-hidden="true">
                  <span className={`w-0.5 rounded-full transition-all duration-150 ${localIsSpeaking ? 'h-3 bg-emerald-400' : 'h-1 bg-slate-500'}`} />
                  <span className={`w-0.5 rounded-full transition-all duration-150 ${localIsSpeaking ? 'h-3.5 bg-emerald-400' : 'h-1.5 bg-slate-500'}`} />
                  <span className={`w-0.5 rounded-full transition-all duration-150 ${localIsSpeaking ? 'h-2 bg-emerald-400' : 'h-1 bg-slate-500'}`} />
                </span>
              )}
            </button>
            <StandardizedPresetDropdown
              kind="mic"
              compact={true}
              selectedId={selectedMicPreset}
              isOpen={openDeviceMenu === 'mic'}
              onToggle={() => setOpenDeviceMenu((prev) => (prev === 'mic' ? null : 'mic'))}
              onSelect={(id) => void handleSelectMicPreset(id as MicAudioPreset)}
              onClose={() => setOpenDeviceMenu(null)}
            />
          </div>

          <div className="inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleVideo}
              className={`h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-l-lg sm:rounded-l-xl border transition-all cursor-pointer shrink-0 ${isVideoOff ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
              title={isVideoOff ? 'Turn Video On' : 'Turn Video Off'}
            >
              {isVideoOff ? <VideoOff className="w-4 h-4 sm:w-[18px] sm:h-[18px]" /> : <Video className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}
            </button>
            <StandardizedPresetDropdown
              kind="camera"
              compact={true}
              selectedId={selectedCameraPreset}
              isOpen={openDeviceMenu === 'camera'}
              onToggle={() => setOpenDeviceMenu((prev) => (prev === 'camera' ? null : 'camera'))}
              onSelect={(id) => void handleSelectCameraPreset(id as CameraPreset)}
              onClose={() => setOpenDeviceMenu(null)}
            />
          </div>

          {(canShareScreen || isScreenSharing) && (
            <button
              type="button"
              onClick={toggleScreenShare}
              className={`h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-lg sm:rounded-xl border transition-all cursor-pointer shrink-0 ${isScreenSharing ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
              title={isScreenSharing ? 'Stop sharing screen' : 'Share Screen'}
            >
              <Monitor className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleRaiseHand}
            className={`h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-lg sm:rounded-xl border transition-all cursor-pointer shrink-0 ${handRaised ? 'bg-amber-500/20 border-amber-500 text-amber-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
            title="Raise Hand"
          >
            <Hand className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>

          {/* Leave Call Button (Exit Door Icon) — available to all participants */}
          <button
            type="button"
            onClick={handleLeave}
            className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3.5 bg-slate-700 hover:bg-slate-600 text-white rounded-lg sm:rounded-xl transition shadow-sm border border-slate-600 flex items-center justify-center sm:space-x-1.5 font-bold text-xs cursor-pointer shrink-0"
            title="Leave call (only you leave)"
            aria-label="Leave call"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Leave</span>
          </button>

          {/* End Call for Everyone Button (Cancel Call Icon) — strictly restricted to event/classroom admin */}
          {canEndCallForEveryone && (
            <button
              type="button"
              onClick={handleEndClassForEveryone}
              className="h-9 w-9 sm:w-auto sm:h-10 sm:px-3.5 bg-red-600 hover:bg-red-500 text-white rounded-lg sm:rounded-xl transition shadow-md border border-red-500 flex items-center justify-center sm:space-x-1.5 font-bold text-xs cursor-pointer shrink-0"
              title="End call for everyone"
              aria-label="End call for everyone"
            >
              <PhoneOff className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">End for All</span>
            </button>
          )}
        </div>

        <div className="hidden md:flex items-center space-x-2">
          <button
            type="button"
            onClick={handleRegenerateToken}
            disabled={isConnecting}
            className="text-xs text-slate-400 hover:text-white flex items-center space-x-1 p-1.5 rounded-lg hover:bg-slate-800 transition cursor-pointer"
            title="Refresh Connection"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Screen Share Notice Modal */}
      {showScreenShareNotice && (
        <div className="absolute inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 text-center shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mx-auto">
              <Monitor className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Screen Capture Restricted</h3>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                Browser security rules restrict live screen recording inside embedded preview frames. To present your screen, open the application directly in a standalone browser tab.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition shadow-lg flex items-center justify-center space-x-2"
              >
                <Monitor className="w-4 h-4" />
                <span>Open App in Standalone Tab</span>
              </a>
              <button
                onClick={() => setShowScreenShareNotice(false)}
                className="w-full py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                Dismiss Notice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite Modal for Native WebRTC fallback */}
      {canInvite && (
        <InvitePeopleModal
          isOpen={isInviteModalOpen}
          onClose={() => setIsInviteModalOpen(false)}
          attendeeJoinUrl={attendeeJoinUrl}
          speakerJoinUrl={speakerJoinUrl}
          copiedAttendeeUrl={copiedAttendeeUrl}
          copiedSpeakerUrl={copiedSpeakerUrl}
          onCopyAttendee={handleCopyAttendeeLink}
          onCopySpeaker={handleCopySpeakerLink}
          sessionTitle={sessionDisplayTitle}
          isEventCall={isEventCall}
          canInviteSpeakers={canEndCallForEveryone}
        />
      )}
    </div>
  );
};
