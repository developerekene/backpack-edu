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
  Sparkles,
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
} from 'lucide-react';
import { LiveClassRecorder } from './LiveClassRecorder';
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
  WEBRTC_ICE_SERVERS,
} from '../../lib/webrtcSignaling';
import { centralApiClient } from '../../lib/centralApiClient';
import { isSuperAdminUser } from '../../lib/approval';
import { useAppContext } from '../../store/AppContext';
import { useEventContext } from '../../store/EventContext';
import { useAuth } from '../../store/AuthContext';
import { getStoredGuestIdentity } from '../../lib/eventEligibility';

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
}

const stripParticipantIdentitySuffix = (raw: string): string =>
  raw
    .replace(/^\[Speaker\]\s*/i, '')
    .replace(/\s+-\s+[a-z0-9]{4,6}$/i, '')
    .trim();

/**
 * Portals our single bottom Leave (and host-only End for All) button cleanly into
 * LiveKit's `.lk-control-bar`, guarantees `.lk-chat-header .lk-close-button` is visible
 * and labeled "Close", and strips internal random suffixes from rendered participant names
 * without altering LiveKit's blue speaking tile frame.
 */
const LiveKitDomPortalController: React.FC<{
  containerRef: React.RefObject<HTMLDivElement | null>;
  onLeave: () => void;
  onEndForAll: () => void;
  canEndCallForEveryone: boolean;
}> = ({ containerRef, onLeave, onEndForAll, canEndCallForEveryone }) => {
  const [controlBarTarget, setControlBarTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const syncDom = () => {
      const bar = root.querySelector('.lk-video-conference .lk-control-bar') as HTMLElement | null;
      setControlBarTarget((prev) => (prev === bar ? prev : bar));

      // Ensure LiveKit Chat drawer header always renders a visible Close button
      const closeBtns = root.querySelectorAll('.lk-chat-header .lk-close-button');
      closeBtns.forEach((el) => {
        const btn = el as HTMLElement;
        btn.setAttribute('aria-label', 'Close chat');
        btn.setAttribute('title', 'Close chat');
        if (!btn.querySelector('.bp-chat-close-label')) {
          const span = document.createElement('span');
          span.className = 'bp-chat-close-label';
          span.textContent = 'Close';
          span.style.marginLeft = '4px';
          btn.appendChild(span);
        }
      });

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

  if (!controlBarTarget) return null;

  return createPortal(
    <div className="flex items-center gap-1 sm:gap-1.5 ml-0.5 sm:ml-1 shrink-0" data-bp-bottom-leave="true">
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
    controlBarTarget,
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
}> = ({ isOpen, onClose, effectiveRole, syncedProfiles, localDisplayName, isEventCall = false }) => {
  const participants = useParticipants();

  if (!isOpen) return null;

  return (
    <div className="absolute right-0 top-0 bottom-0 w-80 max-w-[85vw] bg-slate-900/98 backdrop-blur-md border-l border-slate-800 z-30 flex flex-col shadow-2xl animate-in slide-in-from-right duration-200">
      <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Users className="w-4 h-4 text-indigo-400" />
          <h4 className="text-xs font-bold text-white uppercase tracking-wider">
            {isEventCall ? `In Event (${participants.length})` : `In Classroom (${participants.length})`}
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

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {participants.map((p) => {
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
            .replace(/\s+-\s+[a-z0-9]{4,6}$/i, '');

          const nameToDisplay =
            (p.isLocal ? localDisplayName : undefined) ||
            synced.displayName ||
            metadata.displayName ||
            cleanedIdentity ||
            'Participant';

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
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-1.5 shrink-0">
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
              </div>
            </div>
          );
        })}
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
                Share direct links. External participants join without creating an account.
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

        {/* Participant Notice */}
        <div className="p-3 rounded-2xl bg-emerald-950/30 border border-emerald-800/50 text-[11px] text-emerald-200 leading-relaxed">
          {isEventCall ? (
            <>
              <strong className="text-emerald-300 font-bold">Event Session Rules:</strong> Attendees can join only once you start the event. Guest speakers arriving via the speaker link are admitted temporarily per session through the waiting room.
            </>
          ) : (
            <>
              <strong className="text-emerald-300 font-bold">Note for Course Students:</strong> Enrolled students on your course do not need an invite link — their screen automatically rings when you start a live class so they can join with one click.
            </>
          )}
        </div>

        {/* 1. Guest Teacher / Guest Speaker Short Link (Host Only) */}
        <div className="space-y-2 p-3.5 bg-purple-950/30 rounded-2xl border border-purple-900/60">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-200 flex items-center">
              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-purple-400" />
              {isEventCall ? 'Guest Speaker Invite Link 🎙️' : 'Short Guest Teacher / Speaker Link 🎙️'}
            </span>
            <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2 py-0.5 rounded-full font-extrabold uppercase">
              Host Invite Only
            </span>
          </div>
          <p className="text-[11px] text-purple-300">
            {isEventCall
              ? 'Only people joining with this Guest Speaker link can request guest speaker access for the current session.'
              : 'Easy to copy and remember. When the guest teacher clicks or enters this short link, it automatically expands to the full classroom URL.'}
          </p>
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
              <span>{copiedSpeakerUrl ? "Copied" : "Copy Short Link"}</span>
            </button>
          </div>
        </div>

        {/* 2. Attendee / Guest Short Link */}
        <div className="space-y-2 p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center">
              <Users className="w-3.5 h-3.5 mr-1.5 text-blue-400" />
              {isEventCall ? 'Attendee Direct Join Link' : 'External Attendee Short Link'}
            </span>
            <span className="text-[10px] bg-blue-500/20 text-blue-300 border border-blue-500/30 px-2 py-0.5 rounded-full font-semibold">
              {isEventCall ? 'Attendees' : 'External Guests'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            {isEventCall
              ? 'Share with attendees joining this live event.'
              : 'Short link for external guests who are not enrolled in the course.'}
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

  if (canPlayAudio && !mediaWarning) return null;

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
        <div className="pointer-events-auto max-w-md bg-slate-900/95 border border-amber-500/40 text-amber-200 px-3.5 py-2 rounded-xl text-[11px] flex items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{mediaWarning}</span>
          </div>
          <button
            type="button"
            onClick={onDismissMediaWarning}
            className="text-slate-400 hover:text-white font-bold px-1.5 cursor-pointer"
          >
            &times;
          </button>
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
  sender: string;
  text: string;
  time: string;
  isSystem?: boolean;
}

/**
 * Registers LiveKit Cloud room disconnect callback, immediately publishes pre-captured
 * audio & video tracks in parallel once connected (without premature track reservations),
 * unlocks speaker playback, and syncs participant metadata / room-ended events over DataChannel.
 */
const LiveKitRoomController: React.FC<{
  initialAudioEnabled: boolean;
  initialVideoEnabled: boolean;
  preCapturedAudioTrackRef: React.MutableRefObject<LocalAudioTrack | null>;
  preCapturedVideoTrackRef: React.MutableRefObject<LocalVideoTrack | null>;
  preCaptureAudioPromiseRef: React.MutableRefObject<Promise<LocalAudioTrack | null> | null>;
  preCaptureVideoPromiseRef: React.MutableRefObject<Promise<LocalVideoTrack | null> | null>;
  disconnectRef: React.MutableRefObject<(() => void) | null>;
  localProfile: LiveKitSyncedProfile;
  onProfileReceived: (identity: string, profile: LiveKitSyncedProfile) => void;
  onRoomEndedSignal: () => void;
  onMediaWarning: (warning: string) => void;
}> = ({
  initialAudioEnabled,
  initialVideoEnabled,
  preCapturedAudioTrackRef,
  preCapturedVideoTrackRef,
  preCaptureAudioPromiseRef,
  preCaptureVideoPromiseRef,
  disconnectRef,
  localProfile,
  onProfileReceived,
  onRoomEndedSignal,
  onMediaWarning,
}) => {
  const room = useRoomContext();
  const hasPublishedAudioRef = useRef(false);
  const hasPublishedVideoRef = useRef(false);
  const isPublishingInitialRef = useRef(false);
  const onProfileReceivedRef = useRef(onProfileReceived);
  const onRoomEndedSignalRef = useRef(onRoomEndedSignal);
  const onMediaWarningRef = useRef(onMediaWarning);
  const localProfileRef = useRef(localProfile);

  useEffect(() => {
    onProfileReceivedRef.current = onProfileReceived;
    onRoomEndedSignalRef.current = onRoomEndedSignal;
    onMediaWarningRef.current = onMediaWarning;
    localProfileRef.current = localProfile;
  }, [onProfileReceived, onRoomEndedSignal, onMediaWarning, localProfile]);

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

    const publishInitialTracks = async () => {
      if (disposed || room.state !== ConnectionState.Connected || isPublishingInitialRef.current) {
        return;
      }
      isPublishingInitialRef.current = true;
      try {
        await Promise.allSettled([publishInitialAudio(), publishInitialVideo()]);
      } finally {
        isPublishingInitialRef.current = false;
      }
    };

    const handleConnected = () => {
      void publishInitialTracks();
      unlockAudioElements();
      broadcastLocalProfile();
    };

    const handleParticipantConnected = () => {
      broadcastLocalProfile();
    };

    const handleTrackSubscribed = () => {
      unlockAudioElements();
    };

    const handleDataReceived = (payloadBytes: Uint8Array, participant?: RemoteParticipant) => {
      try {
        const text = new TextDecoder().decode(payloadBytes);
        const parsed = JSON.parse(text) as {
          kind?: string;
          identity?: string;
          displayName?: string;
          role?: string;
          isGuestSpeaker?: boolean;
          isGuest?: boolean;
        };
        if (parsed.kind === 'bp-room-ended') {
          onRoomEndedSignalRef.current();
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

    if (room.state === ConnectionState.Connected) {
      handleConnected();
    }

    return () => {
      disposed = true;
      room.off(RoomEvent.Connected, handleConnected);
      room.off(RoomEvent.ParticipantConnected, handleParticipantConnected);
      room.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
      room.off(RoomEvent.DataReceived, handleDataReceived);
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
}) => {
  const wsUrlFromEnv = import.meta.env.VITE_LIVEKIT_URL || null;
  const [token, setToken] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState<boolean>(true);
  const [resolvedWsUrl, setResolvedWsUrl] = useState<string | null>(wsUrlFromEnv || DEFAULT_LIVEKIT_CLOUD_URL);
  const [useLiveKitRoom, setUseLiveKitRoom] = useState<boolean>(true);
  const [sessionAccessError, setSessionAccessError] = useState<string | null>(null);
  const [callEndedByHostNotice, setCallEndedByHostNotice] = useState<boolean>(false);
  const [mediaDeviceWarning, setMediaDeviceWarning] = useState<string | null>(null);
  const [isNativeAudioBlocked, setIsNativeAudioBlocked] = useState<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState<boolean>(false);
  const [sessionInstanceId] = useState<string>(() => Math.random().toString(36).substring(2, 7));
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [liveKitProfiles, setLiveKitProfiles] = useState<Record<string, LiveKitSyncedProfile>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const isEndingSessionRef = useRef<boolean>(false);
  const useLiveKitRoomRef = useRef<boolean>(true);
  useEffect(() => {
    useLiveKitRoomRef.current = useLiveKitRoom;
  }, [useLiveKitRoom]);
  const preCapturedAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const preCapturedVideoTrackRef = useRef<LocalVideoTrack | null>(null);
  const preCaptureAudioPromiseRef = useRef<Promise<LocalAudioTrack | null> | null>(null);
  const preCaptureVideoPromiseRef = useRef<Promise<LocalVideoTrack | null> | null>(null);

  // Online class attendance & engagement duration tracking
  const { recordLiveOnlineEngagement, endLiveClassSession, scheduleEvents, setScheduleEvents, updateScheduleEvent } = useAppContext();
  const { endEventLiveSession } = useEventContext();
  const { currentUser } = useAuth();
  const sessionStartTimeRef = useRef<number>(0);

  // Participants drawer and Invite modal states
  const [isParticipantsDrawerOpen, setIsParticipantsDrawerOpen] = useState<boolean>(false);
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
  const [handRaised, setHandRaised] = useState<boolean>(false);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'chat' | 'participants' | 'settings' | null>(null);

  // Participant Name (reactive so auth or pre-join name changes propagate immediately)
  const displayName = participantName || currentUser?.name || currentUser?.email || 'Guest Participant';
  const displayNameRef = useRef<string>(displayName);
  useEffect(() => {
    displayNameRef.current = displayName;
  }, [displayName]);

  // Classroom / Event Features
  const [captionsLanguage, setCaptionsLanguage] = useState<string>('en-US');
  const [showSubtitles, setShowSubtitles] = useState<boolean>(false);
  const [showScreenShareNotice, setShowScreenShareNotice] = useState<boolean>(false);

  const cleanRoomName = useMemo(() => {
    return normalizeLiveRoomName(roomName, eventId ? undefined : courseId);
  }, [roomName, courseId, eventId]);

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
  const canInvite = canEndCallForEveryone;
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

  // In-Room Chat State
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => [
    { 
      sender: isEventCall ? 'Live Event' : 'Live Classroom', 
      text: `Connected to "${sessionDisplayTitle}". Live ${isEventCall ? 'event' : 'session'} active.`, 
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isSystem: true
    }
  ]);
  const [newMessage, setNewMessage] = useState<string>('');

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

  // Derived array for participants drawer & badge counter
  const remoteParticipants = useMemo(() => {
    return Array.from(remotePeers.values());
  }, [remotePeers]);

  const myUserId = useMemo(() => {
    return `${(currentUser?.id || displayName || 'guest')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 24)}_${sessionInstanceId}`;
  }, [currentUser?.id, displayName, sessionInstanceId]);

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

  // Dedicated LiveKit Room instance pre-configured for <1s audio/video connection
  const lkRoom = useMemo(() => {
    return new Room({
      adaptiveStream: true,
      dynacast: false,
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
        dtx: false,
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
            roomName: cleanRoomName,
            participantName: currentName,
            role: effectiveRole,
            isGuestSpeaker: isSpeaker,
            isGuest: effectiveRole === 'guest',
            courseId,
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
  }, [cleanRoomName, uniqueParticipantIdentity, effectiveRole, wsUrlFromEnv, courseId, isSpeaker, isEventCall]);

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
          roomName: cleanRoomName,
          participantName: displayNameRef.current,
          role: effectiveRole,
          isGuestSpeaker: isSpeaker,
          isGuest: effectiveRole === 'guest',
          courseId,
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

  // End-Call-for-Everyone watcher for LiveKit Cloud rooms (Native WebRTC already subscribes inside joinWebRtcRoom)
  useEffect(() => {
    if (!useLiveKitRoom || isConnecting || !cleanRoomName) return;
    return watchWebRtcRoomEnd(
      cleanRoomName,
      () => {
        handleRemoteHostEndedCallRef.current();
      },
      { isHost: effectiveRole === 'instructor' }
    );
  }, [useLiveKitRoom, isConnecting, cleanRoomName, effectiveRole]);

  // Native WebRTC peer-to-peer signaling over Firestore real-time engine + STUN/TURN relays (works in production & localhost)
  useEffect(() => {
    if (useLiveKitRoom || !cleanRoomName) return;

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
      type: 'offer' | 'answer' | 'candidate' | 'candidates' | 'mute-state' | 'video-state' | 'hand-state' | 'chat' | 'room-ended',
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
        role: roleLabel,
        isMuted: isMutedRef.current,
        isVideoOff: isVideoOffRef.current,
        handRaised: handRaisedRef.current,
      },
      async (activePeers) => {
        if (!isSubscribed) return;
        const activeIds = new Set(activePeers.map((p) => p.id));

        // 1. Clean up peers that actually left the Firestore room
        for (const existingId of Array.from(peerConnectionsRef.current.keys())) {
          if (!activeIds.has(existingId)) {
            removePeer(existingId);
          }
        }
        setRemotePeers((prev) => {
          const next = new Map(prev);
          for (const existingId of Array.from(next.keys())) {
            if (!activeIds.has(existingId)) {
              next.delete(existingId);
            }
          }
          // 2. Immediately register or update all active peers in remotePeers so UI & participant drawer update instantly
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

        // 3. Establish RTCPeerConnection for all new peers concurrently
        await Promise.all(
          activePeers.map(async (p) => {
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
            text?: string;
            time?: string;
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
            setChatMessages((prev) => [
              ...prev,
              {
                sender: msg.senderName || 'Participant',
                text: payload.text || '',
                time:
                  payload.time ||
                  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ]);
          }
        } catch (err) {
          console.warn('[WebRTC Signaling] Notice:', err);
        }
      },
      () => {
        handleRemoteHostEndedCallRef.current();
      },
      { isHost: effectiveRole === 'instructor' }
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
  }, [useLiveKitRoom, cleanRoomName, myUserId, displayName, roleLabel, effectiveRole, unlockNativeAudio]);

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
  const pushVideoTrackToAllPeers = async (
    newTrack: MediaStreamTrack | null,
    ownerStream?: MediaStream | null
  ) => {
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
  };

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
      try {
        let screenStream: MediaStream;
        try {
          screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
          });
        } catch (firstErr) {
          const name = firstErr instanceof DOMException ? firstErr.name : '';
          if (name === 'NotSupportedError' || name === 'OverconstrainedError') {
            screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
          } else {
            throw firstErr;
          }
        }

        screenStreamRef.current = screenStream;
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = screenStream;
        }
        wasVideoOffBeforeShareRef.current = isVideoOffRef.current;
        setIsScreenSharing(true);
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
        if (
          typeof window !== 'undefined' &&
          window.self !== window.top &&
          (name === 'NotAllowedError' || name === 'SecurityError')
        ) {
          setShowScreenShareNotice(true);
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
    if (!newMessage.trim()) return;

    const messageObj: ChatMessage = {
      sender: displayName,
      text: newMessage.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, messageObj]);
    setNewMessage('');

    sendWebRtcSignal(cleanRoomName, {
      senderId: myUserId,
      senderName: displayName,
      senderRole: roleLabel,
      targetId: null,
      type: 'chat',
      data: { text: messageObj.text, time: messageObj.time },
    });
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
      if (isLiveKitNowEmpty) {
        terminateCourseLiveSession().catch(() => {});
      }
    } else {
      leaveWebRtcRoomAndCheckEmpty(cleanRoomName, myUserId)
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

  const liveKitConnectOptions = useMemo(
    () => ({
      autoSubscribe: true,
      maxRetries: 3,
      websocketTimeout: 15000,
      peerConnectionTimeout: 15000,
    }),
    []
  );

  const handleLiveKitDisconnected = useCallback((reason?: DisconnectReason) => {
    if (isEndingSessionRef.current) return;
    if (reason === DisconnectReason.ROOM_DELETED) {
      handleRemoteHostEndedCallRef.current();
      return;
    }
    handleLeaveRef.current();
  }, []);

  const handleLiveKitMediaDeviceFailure = useCallback((failure?: unknown) => {
    console.warn('LiveKit media device issue:', failure);
    setMediaDeviceWarning(
      'Camera was not detected or was blocked. Your microphone and audio remain active.'
    );
  }, []);

  const handleLiveKitError = useCallback((err: Error) => {
    console.warn('LiveKit connection warning:', err);
    const msg = err?.message?.toLowerCase() || '';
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

  const handleDismissMediaWarning = useCallback(() => {
    setMediaDeviceWarning(null);
  }, []);

  const handleToggleParticipantsDrawer = useCallback(() => {
    setIsParticipantsDrawerOpen((prev) => !prev);
  }, []);

  const handleCloseParticipantsDrawer = useCallback(() => {
    setIsParticipantsDrawerOpen(false);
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
        <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-4 h-13 flex items-center justify-between z-20 shrink-0 gap-2">
          <div className="flex items-center space-x-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <h3 className="font-bold text-white text-xs sm:text-sm truncate max-w-[140px] sm:max-w-xs" title={sessionDisplayTitle}>
              {sessionDisplayTitle}
            </h3>
            <LiveElapsedTimer />
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            {canInvite && (
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition shrink-0 cursor-pointer"
                title="Invite People / External Guest Speaker"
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
            />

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
            {/* Top Right Participants Drawer Trigger */}
            <div className="absolute top-2.5 right-3 z-30 flex items-center space-x-2">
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
              onProfileReceived={handleProfileReceived}
              onRoomEndedSignal={handleLiveKitRoomEndedSignal}
              onMediaWarning={handleLiveKitMediaWarning}
            />
            <MobileAudioPlaybackGuard
              mediaWarning={mediaDeviceWarning}
              onDismissMediaWarning={handleDismissMediaWarning}
              isEventCall={isEventCall}
            />
            <VideoConference />
            <LiveKitDomPortalController
              containerRef={containerRef}
              onLeave={stableHandleLeave}
              onEndForAll={stableHandleEndForAll}
              canEndCallForEveryone={canEndCallForEveryone}
            />
            <LiveKitParticipantsPanel
              isOpen={isParticipantsDrawerOpen}
              onClose={handleCloseParticipantsDrawer}
              effectiveRole={effectiveRole}
              syncedProfiles={liveKitProfiles}
              localDisplayName={displayName}
              isEventCall={isEventCall}
            />
          </LiveKitRoom>
        </div>

        {/* Host-Only Invite Modal */}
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
      <div className="bg-slate-900/95 border-b border-slate-800 px-3 sm:px-4 h-13 flex items-center justify-between z-30 shrink-0 gap-2 relative">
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
            <span className="text-[11px] font-bold tabular-nums">{1 + remoteParticipants.length}</span>
          </button>

          {/* Chat Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setActiveSidebarTab(activeSidebarTab === 'chat' ? null : 'chat');
            }}
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg text-xs font-semibold border transition flex items-center justify-center relative cursor-pointer ${
              activeSidebarTab === 'chat' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            title="Chat"
          >
            <MessageSquare className="w-4 h-4" />
          </button>

          {/* Single Host-Only Invite Button right beside Recorder */}
          {canInvite && (
            <button
              type="button"
              onClick={() => setIsInviteModalOpen(true)}
              className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer shrink-0"
              title="Invite People / External Guest Speaker"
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
          />

          {/* Desktop-only Secondary Controls */}
          <div className="hidden md:flex items-center space-x-1.5">
            <button
              type="button"
              onClick={() => setShowSubtitles(!showSubtitles)}
              className={`p-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                showSubtitles ? 'bg-indigo-600/30 text-indigo-300 border-indigo-500/40' : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
              title="Toggle Status Notice"
            >
              <Volume2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveSidebarTab(activeSidebarTab === 'settings' ? null : 'settings')}
              className={`p-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                activeSidebarTab === 'settings' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}
              title="Call Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Mobile Overflow Menu Button */}
          <div className="relative md:hidden">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition cursor-pointer"
              title="More options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {isMoreMenuOpen && (
              <div className="absolute right-0 top-12 w-56 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-2 space-y-1 z-50">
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
                <button
                  type="button"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    toggleFullscreen();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center space-x-2.5 cursor-pointer"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4 text-slate-400" /> : <Maximize2 className="w-4 h-4 text-slate-400" />}
                  <span>{isFullscreen ? "Exit Fullscreen" : "Fullscreen Mode"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Center Stage & Sidebar Layout */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <RemoteAudioRack
          participants={remoteParticipants}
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
              <div className="relative w-full h-full flex items-center justify-center bg-black rounded-xl overflow-hidden">
                <video
                  ref={screenVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain"
                />
                {/* Floating Self Camera PiP in Corner */}
                <div className="absolute bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 w-28 sm:w-48 aspect-video bg-slate-900 rounded-xl overflow-hidden border border-slate-700 shadow-2xl z-20">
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
              <div className="relative w-full h-full rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center">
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

                {/* Remote Participants Tiles */}
                {remoteParticipants.map((p) => (
                  <RemoteVideoTile
                    key={p.id}
                    participant={p}
                  />
                ))}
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

            {/* Optional Subtitles / Live Status Bar */}
            {showSubtitles && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-slate-950/85 backdrop-blur-md border border-slate-700/60 px-3.5 py-1.5 rounded-xl text-center max-w-sm w-[90%] shadow-2xl pointer-events-none z-10">
                <span className="text-[11px] text-slate-200">
                  {isMuted
                    ? 'Microphone muted. Tap Unmute to speak.'
                    : 'Microphone live. Speak clearly.'}
                </span>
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
                {activeSidebarTab === 'settings' && <Settings className="w-4 h-4 text-indigo-400" />}
                <span>{activeSidebarTab}</span>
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
                    {chatMessages.map((msg, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl ${
                          msg.isSystem
                            ? 'bg-indigo-950/40 border border-indigo-500/20 text-indigo-300'
                            : msg.sender === displayName
                              ? 'bg-indigo-600 text-white ml-6'
                              : 'bg-slate-800 text-slate-200 mr-6'
                        }`}
                      >
                        <div className="flex justify-between items-center text-[10px] opacity-75 mb-1">
                          <span className="font-bold">{msg.sender}</span>
                          <span>{msg.time}</span>
                        </div>
                        <p className="leading-relaxed">{msg.text}</p>
                      </div>
                    ))}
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

              {activeSidebarTab === 'participants' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <span>
                      {isEventCall
                        ? `In Event (${1 + remoteParticipants.length})`
                        : `In Classroom (${1 + remoteParticipants.length})`}
                    </span>
                  </div>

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
                  {remoteParticipants.map((p) => {
                    const isParticipantSpeaker =
                      p.role === 'speaker' ||
                      p.role === 'guest_speaker' ||
                      p.displayName.toLowerCase().includes('speaker');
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
                            <span className="text-[10px] text-purple-400">
                              {isParticipantSpeaker ? 'Guest Speaker 🎙️' : p.role || 'Connected'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center space-x-1.5 text-slate-400 shrink-0">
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
                        </div>
                      </div>
                    );
                  })}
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
      <div className="bg-slate-900 border-t border-slate-800 px-2 sm:px-5 py-2 sm:py-2.5 flex items-center justify-center sm:justify-between gap-1.5 sm:gap-2 z-20 shrink-0">
        <div className="flex flex-nowrap sm:flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={toggleMute}
            className={`h-9 px-2.5 sm:h-10 sm:px-3 flex items-center justify-center gap-1.5 rounded-lg sm:rounded-xl border transition-all cursor-pointer shrink-0 ${isMuted ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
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

          <button
            type="button"
            onClick={toggleVideo}
            className={`h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-lg sm:rounded-xl border transition-all cursor-pointer shrink-0 ${isVideoOff ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
            title={isVideoOff ? 'Turn Video On' : 'Turn Video Off'}
          >
            {isVideoOff ? <VideoOff className="w-4 h-4 sm:w-[18px] sm:h-[18px]" /> : <Video className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={toggleScreenShare}
            className={`h-9 w-9 sm:h-10 sm:w-10 flex items-center justify-center rounded-lg sm:rounded-xl border transition-all cursor-pointer shrink-0 ${isScreenSharing ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
            title="Share Screen"
          >
            <Monitor className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>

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

      {/* Host-Only Invite Modal for Native WebRTC fallback */}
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
        />
      )}
    </div>
  );
};
