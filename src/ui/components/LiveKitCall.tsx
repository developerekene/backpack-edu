import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  LiveKitRoom,
  LayoutContextProvider,
  FocusLayoutContainer,
  CarouselLayout,
  FocusLayout,
  ParticipantTile,
  TrackLoop,
  ControlBar,
  RoomAudioRenderer,
  ConnectionStateToast,
  useAudioPlayback,
  useRoomContext,
  useParticipants,
  useTracks,
  useEnsureTrackRef,
  useCreateLayoutContext,
  usePinnedTracks,
  useGridLayout,
  usePagination,
  useSwipe,
  isTrackReference,
  type GridLayoutDefinition,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  AudioPresets,
  createLocalAudioTrack,
  createLocalVideoTrack,
  LocalAudioTrack,
  LocalVideoTrack,
  RemoteParticipant,
  DisconnectReason,
  ConnectionState,
  ConnectionQuality,
  VideoQuality,
  ConnectionError,
  ConnectionErrorReason,
  LogLevel,
  setLogLevel,
  type RemoteTrackPublication,
  type TranscriptionSegment,
  type Participant,
} from 'livekit-client';

// Prevent livekit-client's internal logger from emitting console.error during recoverable
// WebSocket drops and STATE_MISMATCH resume-to-full-reconnect escalations.
// All real room errors are still captured and handled via RoomEvent / onError / onDisconnected.
setLogLevel(LogLevel.silent);
import '@livekit/components-styles';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  PhoneOutgoing,
  Monitor,
  MessageSquare,
  Users,
  Hand,
  Settings,
  Send,
  Check,
  Copy,
  Volume1,
  Volume2,
  VolumeX,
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
  ChevronLeft,
  ChevronRight,
  Headphones,
  FileText,
  RectangleHorizontal,
  RectangleVertical,
  Shield,
  ShieldCheck,
  LayoutGrid,
  DoorOpen,
  Wifi,
  WifiOff,
  Sparkles,
  Keyboard,
  Lock,
  BarChart3,
  PictureInPicture2,
} from 'lucide-react';
import { LiveClassRecorder, type LiveClassRecorderHandle } from './LiveClassRecorder';
import { LiveClassTranscript, type TranscriptEntry } from './LiveClassTranscript';
import { BreakoutRoomView, type ActiveBreakoutSession } from './BreakoutRoomView';
import { BreakoutRoomsPanel, BreakoutParticipantPrompt } from './BreakoutRoomsPanel';
import { LiveCallPollsDrawer } from './polls/LiveCallPollsDrawer';
import { usePollContext } from '../../store/PollContext';
import { isPollClosed } from '../../lib/pollStore';
import {
  assignBreakoutParticipant,
  checkBreakoutLateJoin,
  closeBreakoutRooms,
  computeBreakoutParticipantKey,
  createEmptyBreakoutState,
  fetchBreakoutState,
  findBreakoutRoomForKeys,
  findMatchingBreakoutManager,
  getBreakoutCandidateKeys,
  leaveBreakoutRoomServer,
  requestBreakoutRoomToken,
  saveBreakoutPreAssignments,
  sendBreakoutBroadcast,
  startBreakoutRound,
  updateBreakoutManager,
  type BreakoutAssignmentMode,
  type BreakoutBroadcastBanner,
  type BreakoutCallerContext,
  type BreakoutManagerPersistence,
  type BreakoutParticipantMeta,
  type BreakoutSessionState,
} from '../../lib/breakoutRooms';
import {
  endLiveClassSessionApi,
  normalizeLiveRoomName,
  getShortSpeakerJoinUrl,
  getShortAttendeeJoinUrl,
  registerShortLiveLink,
} from '../../lib/liveClass';
import { dispatchFeedbackPrompt } from '../../lib/testimonials';
import {
  selectActingHostModerator,
  isLocalUserActingHost,
  type ActingHostCandidate,
  type PresentParticipantRef,
} from '../../lib/actingHostElection';
import {
  joinWebRtcRoom,
  leaveWebRtcRoomAndCheckEmpty,
  sendWebRtcSignal,
  updateParticipantMediaState,
  endWebRtcClassroom,
  fetchPersistentRoomChat,
  postPersistentRoomChat,
  subscribePersistentRoomChat,
  fetchPersistentRoomTranscript,
  postPersistentRoomTranscript,
  subscribePersistentRoomTranscript,
  clearPersistentRoomTranscript,
  postLiveRoomCaption,
  transcribeLiveRoomAudio,
  sendHostHeartbeat,
  requestUserMediaPermission,
  fetchServerWaitingRoom,
  admitServerWaitingRoom,
  rejectServerWaitingRoom,
  fetchRoomModerators,
  updateRoomModerator,
  MAX_LIVE_MODERATORS,
  WEBRTC_ICE_SERVERS,
  type PersistedRoomChatMessage,
  type RoomModeratorEntry,
} from '../../lib/webrtcSignaling';
import {
  TRANSLATION_LANGUAGES,
  translateLiveText,
  translateLiveTextBatch,
  speakTranslatedText,
  stopTranslatedSpeech,
  warmUpTranslatedSpeech,
} from '../../lib/liveTranslation';
import { centralApiClient } from '../../lib/centralApiClient';
import {
  publishCloudRoomState,
  subscribeCloudRoomStatus,
  type CloudLiveRoomState,
} from '../../lib/liveSessionCloudSync';
import {
  attachSpeakerVoiceProfiler,
  clearSpeakerVoiceProfilers,
} from '../../lib/localVoiceClone';
import {
  createFileScreenShareController,
  type FileScreenShareController,
} from '../../lib/liveScreenPresentation';
import { isSuperAdminUser } from '../../lib/approval';
import { useAppContext } from '../../store/AppContext';
import { useEventContext } from '../../store/EventContext';
import { useAuth } from '../../store/AuthContext';
import { getStoredGuestIdentity } from '../../lib/eventEligibility';
import { LiveCallInModal } from './LiveCallInModal';
import type { EventWaitingParticipant } from '../../types';

interface LiveKitCallProps {
  roomName: string;
  participantName?: string;
  participantEmail?: string;
  participantUserId?: string;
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
  externalHostEndedCall?: boolean;
  onHostEndedCall?: () => void;
  scheduledEndAtMs?: number;
  isInAppPiP?: boolean;
  onMinimizeToPiP?: () => void;
  onExpandFromPiP?: () => void;
  pipControlsRef?: React.MutableRefObject<{
    toggleMic: () => void;
    toggleCam: () => void;
    enterSystemPiP: () => Promise<boolean>;
  } | null>;
  onPiPMediaStateChange?: (state: { micEnabled: boolean; camEnabled: boolean }) => void;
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
type SpeakerOutputMode = 'loudspeaker' | 'earpiece' | 'headphones' | 'muted';
type UnifiedAudioProfile = 'default' | 'loudspeaker' | 'device' | 'headset';
type CameraPreset = 'front' | 'back' | 'external';
type CameraOrientation = 'landscape' | 'portrait';

const RESPONSIVE_GRID_LAYOUTS: GridLayoutDefinition[] = [
  { columns: 1, rows: 1 },
  { columns: 1, rows: 2, orientation: 'portrait' },
  { columns: 2, rows: 1, orientation: 'landscape' },
  { columns: 2, rows: 2 },
  { columns: 2, rows: 3, orientation: 'portrait' },
  { columns: 3, rows: 2, orientation: 'landscape' },
  { columns: 3, rows: 3, minWidth: 700 },
  { columns: 4, rows: 3, minWidth: 960 },
  { columns: 4, rows: 4, minWidth: 1180 },
];

const MAX_CAROUSEL_TILES = 8;
const MAX_SUBSCRIBED_AUDIO_TRACKS = 12;
const ACTIVE_SPEAKER_GRACE_MS = 10_000;
const AUDIO_UNSUB_GRACE_MS = 8_000;

const HOST_PRIVILEGED_ROLES = new Set([
  'host',
  'instructor',
  'teacher',
  'admin',
  'org_admin',
  'organization',
  'organizer',
  'super_admin',
]);

const extractLiveKitParticipantProfile = (participant?: Participant | null): LiveKitSyncedProfile => {
  if (!participant) return {};
  const attrs = participant.attributes || {};
  let parsedMeta: Record<string, unknown> = {};
  if (participant.metadata) {
    try {
      const parsed = JSON.parse(participant.metadata);
      if (parsed && typeof parsed === 'object') {
        parsedMeta = parsed as Record<string, unknown>;
      }
    } catch {
      /* ignore non-JSON metadata */
    }
  }
  const displayName =
    (typeof attrs.bp_name === 'string' && attrs.bp_name.trim()) ||
    (typeof parsedMeta.displayName === 'string' && parsedMeta.displayName.trim()) ||
    stripParticipantIdentitySuffix(participant.name || participant.identity || '') ||
    undefined;
  const role =
    (typeof attrs.bp_role === 'string' && attrs.bp_role.trim()) ||
    (typeof parsedMeta.role === 'string' && parsedMeta.role.trim()) ||
    undefined;
  const isGuestSpeaker =
    attrs.bp_speaker === '1' ||
    parsedMeta.isGuestSpeaker === true ||
    role === 'guest_speaker' ||
    role === 'speaker' ||
    /^\[Speaker\]/i.test(participant.identity || '');
  const isGuest =
    attrs.bp_guest === '1' ||
    parsedMeta.isGuest === true ||
    role === 'guest';
  const rawOrient = attrs.bp_orient || parsedMeta.cameraOrientation;
  const cameraOrientation: CameraOrientation | undefined =
    rawOrient === 'portrait' || rawOrient === 'landscape' ? rawOrient : undefined;

  return {
    displayName,
    role,
    isGuestSpeaker,
    isGuest,
    cameraOrientation,
  };
};

const isParticipantHostOrSpeaker = (
  participant: Participant,
  syncedProfiles?: Record<string, LiveKitSyncedProfile>
): boolean => {
  const native = extractLiveKitParticipantProfile(participant);
  const synced = syncedProfiles?.[participant.identity];
  const role = String(native.role || synced?.role || '').toLowerCase();
  if (HOST_PRIVILEGED_ROLES.has(role)) return true;
  if (native.isGuestSpeaker || synced?.isGuestSpeaker) return true;
  return false;
};

const isSameTrackRef = (
  a?: TrackReferenceOrPlaceholder | null,
  b?: TrackReferenceOrPlaceholder | null
): boolean => {
  if (!a || !b) return false;
  if (a.participant.identity !== b.participant.identity || a.source !== b.source) return false;
  if (a.publication && b.publication) {
    return a.publication.trackSid === b.publication.trackSid;
  }
  return true;
};

const ResponsiveGridLayout: React.FC<{
  tracks: TrackReferenceOrPlaceholder[];
  onVisibleTracksChange?: (visibleTracks: TrackReferenceOrPlaceholder[]) => void;
  children: React.ReactNode;
}> = ({ tracks, onVisibleTracksChange, children }) => {
  const gridEl = useRef<HTMLDivElement>(null);
  const { layout } = useGridLayout(gridEl as React.RefObject<HTMLDivElement>, tracks.length, {
    gridLayouts: RESPONSIVE_GRID_LAYOUTS,
  });
  const pagination = usePagination(layout.maxTiles, tracks);

  useSwipe(gridEl as React.RefObject<HTMLElement>, {
    onLeftSwipe: pagination.nextPage,
    onRightSwipe: pagination.prevPage,
  });

  const visibleKey = pagination.tracks
    .map((t) => `${t.participant.identity}::${t.source}::${t.publication?.trackSid || ''}`)
    .join('|');

  useEffect(() => {
    onVisibleTracksChange?.(pagination.tracks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey, onVisibleTracksChange]);

  return (
    <div
      ref={gridEl}
      data-lk-pagination={pagination.totalPageCount > 1}
      className="lk-grid-layout"
    >
      <TrackLoop tracks={pagination.tracks}>{children}</TrackLoop>
      {tracks.length > layout.maxTiles && (
        <>
          <div className="lk-pagination-indicator">
            {Array.from({ length: Math.min(pagination.totalPageCount, 12) }).map((_, idx) => (
              <span
                key={idx}
                data-lk-active={idx + 1 === pagination.currentPage}
              />
            ))}
          </div>
          <div className="lk-pagination-control">
            <button
              type="button"
              className="lk-button"
              onClick={pagination.prevPage}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="lk-pagination-count">
              {pagination.currentPage} / {pagination.totalPageCount}
            </span>
            <button
              type="button"
              className="lk-button"
              onClick={pagination.nextPage}
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

const resolveTrackTileOrientation = (
  trackRef: TrackReferenceOrPlaceholder | undefined,
  localCameraOrientation: CameraOrientation,
  syncedProfiles: Record<string, LiveKitSyncedProfile>
): CameraOrientation | undefined => {
  if (!trackRef || trackRef.source === Track.Source.ScreenShare) return undefined;
  if (trackRef.participant.isLocal) {
    return localCameraOrientation;
  }
  const nativeOrient = extractLiveKitParticipantProfile(trackRef.participant).cameraOrientation;
  if (nativeOrient) return nativeOrient;

  const identity = trackRef.participant.identity;
  const direct = identity ? syncedProfiles[identity]?.cameraOrientation : undefined;
  if (direct) return direct;

  const dims = trackRef.publication?.dimensions;
  if (dims && dims.width > 0 && dims.height > 0) {
    return dims.height > dims.width ? 'portrait' : 'landscape';
  }
  return undefined;
};

const OrientedParticipantTile: React.FC<{
  cameraOrientation: CameraOrientation;
  syncedProfiles: Record<string, LiveKitSyncedProfile>;
}> = ({ cameraOrientation, syncedProfiles }) => {
  const trackRef = useEnsureTrackRef();
  const resolvedOrientation = resolveTrackTileOrientation(trackRef, cameraOrientation, syncedProfiles);
  const tileDataAttrs: Record<string, string | undefined> = {
    'data-bp-participant-identity': trackRef.participant.identity,
    ...(resolvedOrientation ? { 'data-bp-tile-orientation': resolvedOrientation } : {}),
  };
  return <ParticipantTile trackRef={trackRef} {...tileDataAttrs} />;
};

const ResponsiveVideoConference: React.FC<{
  cameraOrientation: CameraOrientation;
  syncedProfiles: Record<string, LiveKitSyncedProfile>;
  layoutMode?: 'auto' | 'grid' | 'spotlight';
  callAudioMuted?: boolean;
  callAudioVolume?: number;
  audioOnlyMode?: boolean;
  videoQualityPreference?: VideoQualityPreference;
  suspended?: boolean;
}> = ({
  cameraOrientation,
  syncedProfiles,
  layoutMode = 'auto',
  callAudioMuted = false,
  callAudioVolume = 1,
  audioOnlyMode = false,
  videoQualityPreference = 'auto',
  suspended = false,
}) => {
  const room = useRoomContext();
  const lastAutoFocusedScreenShareTrack = useRef<TrackReferenceOrPlaceholder | null>(null);
  const recentSpeakerTimestampsRef = useRef<Map<string, number>>(new Map());
  const visibleCameraIdentitiesRef = useRef<Set<string>>(new Set());
  const [visibleGridIdentitiesKey, setVisibleGridIdentitiesKey] = useState<string>('');
  const syncedProfilesRef = useRef(syncedProfiles);
  useEffect(() => {
    syncedProfilesRef.current = syncedProfiles;
  }, [syncedProfiles]);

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
      ],
      onlySubscribed: false,
    }
  );

  // Prioritize active speakers, screen shares, hosts/speakers, and active cameras so they
  // naturally surface on Page 1 even in 10,000+ participant rooms.
  const tracks = useMemo(() => {
    if (rawTracks.length <= 2) return rawTracks;
    const scoreTrack = (t: TrackReferenceOrPlaceholder): number => {
      if (t.source === Track.Source.ScreenShare) return 1000;
      let score = 0;
      if (t.participant.isSpeaking) score += 500;
      if (isParticipantHostOrSpeaker(t.participant, syncedProfilesRef.current)) score += 250;
      if (t.publication && !t.publication.isMuted) score += 120;
      if (t.participant.isMicrophoneEnabled) score += 40;
      if (t.participant.isLocal) score += 20;
      return score;
    };
    return [...rawTracks].sort((a, b) => scoreTrack(b) - scoreTrack(a));
  }, [rawTracks]);

  const layoutContext = useCreateLayoutContext();
  const screenShareTracks = tracks
    .filter(isTrackReference)
    .filter((track) => track.publication.source === Track.Source.ScreenShare);
  const pinnedFocusTrack = usePinnedTracks(layoutContext)?.[0];
  const activeSpeakerTrack = useMemo(() => {
    const speaking = tracks.find(
      (t) => t.source === Track.Source.Camera && t.participant.isSpeaking
    );
    if (speaking) return speaking;
    const remoteCam = tracks.find(
      (t) => t.source === Track.Source.Camera && !t.participant.isLocal
    );
    return remoteCam || tracks[0];
  }, [tracks]);
  const focusTrack = useMemo(() => {
    if (layoutMode === 'grid') {
      return pinnedFocusTrack?.source === Track.Source.ScreenShare ? pinnedFocusTrack : undefined;
    }
    if (layoutMode === 'spotlight') {
      return pinnedFocusTrack || screenShareTracks[0] || activeSpeakerTrack;
    }
    return pinnedFocusTrack;
  }, [layoutMode, pinnedFocusTrack, screenShareTracks, activeSpeakerTrack]);

  // Cap focus carousel DOM & subscriptions to MAX_CAROUSEL_TILES (8) so 10,000-user calls
  // never mount thousands of hidden carousel tiles.
  const carouselTracks = useMemo(
    () => tracks.filter((track) => !isSameTrackRef(track, focusTrack)).slice(0, MAX_CAROUSEL_TILES),
    [tracks, focusTrack]
  );

  const handleVisibleGridTracksChange = useCallback((visibleTracks: TrackReferenceOrPlaceholder[]) => {
    const nextIds = new Set<string>();
    for (const tr of visibleTracks) {
      if (tr.source === Track.Source.Camera && !tr.participant.isLocal) {
        nextIds.add(tr.participant.identity);
      }
    }
    const key = Array.from(nextIds).sort().join('|');
    visibleCameraIdentitiesRef.current = nextIds;
    setVisibleGridIdentitiesKey((prev) => (prev === key ? prev : key));
  }, []);

  const focusVisibleIdentitiesKey = useMemo(() => {
    if (!focusTrack) return '';
    const ids = new Set<string>();
    if (focusTrack.source === Track.Source.Camera && !focusTrack.participant.isLocal) {
      ids.add(focusTrack.participant.identity);
    }
    for (const tr of carouselTracks) {
      if (tr.source === Track.Source.Camera && !tr.participant.isLocal) {
        ids.add(tr.participant.identity);
      }
    }
    return Array.from(ids).sort().join('|');
  }, [focusTrack, carouselTracks]);

  // Selective Subscription Engine (autoSubscribe: false):
  // - Screen share video & audio: ALWAYS subscribed
  // - Camera video: strictly subscribed ONLY for the currently visible grid page / focus+carousel (6-16 tiles max)
  // - Microphone audio: subscribed for active speakers (with 10s grace window), hosts/speakers, and visible unmuted tiles up to MAX_SUBSCRIBED_AUDIO_TRACKS
  useEffect(() => {
    if (!room) return;
    let disposed = false;
    let timerId: number | null = null;
    const mutedSince = new Map<string, number>();

    const reconcileSubscriptions = () => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      if (suspended) {
        for (const remote of room.remoteParticipants.values()) {
          for (const pub of remote.trackPublications.values()) {
            if (pub.isSubscribed) {
              try {
                pub.setSubscribed(false);
              } catch {
                /* ignore */
              }
            }
          }
        }
        return;
      }
      const now = Date.now();

      // Refresh active speaker sticky grace map
      for (const sp of room.activeSpeakers) {
        if (!sp.isLocal) {
          recentSpeakerTimestampsRef.current.set(sp.identity, now);
        }
      }
      for (const [id, lastAt] of recentSpeakerTimestampsRef.current.entries()) {
        if (now - lastAt > ACTIVE_SPEAKER_GRACE_MS) {
          recentSpeakerTimestampsRef.current.delete(id);
        }
      }

      const visibleCamIds = focusTrack
        ? new Set(focusVisibleIdentitiesKey ? focusVisibleIdentitiesKey.split('|') : [])
        : visibleCameraIdentitiesRef.current;

      const visibleCount = visibleCamIds.size;
      const desiredVideoQuality =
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

      // 1. Collect and prioritize remote microphone publications for active-speaker audio budget
      const audioCandidates: Array<{ pub: RemoteTrackPublication; priority: number }> = [];
      const activeMicKeys = new Set<string>();

      for (const remote of room.remoteParticipants.values()) {
        const isHostOrSpeaker = isParticipantHostOrSpeaker(remote, syncedProfilesRef.current);
        const isSpeakingNow = remote.isSpeaking;
        const lastSpokeAt = recentSpeakerTimestampsRef.current.get(remote.identity) || 0;
        const recentlySpoke = lastSpokeAt > 0 && now - lastSpokeAt <= ACTIVE_SPEAKER_GRACE_MS;
        const isVisible = visibleCamIds.has(remote.identity);

        // Screen shares (video + audio) are ALWAYS subscribed
        for (const pub of remote.trackPublications.values()) {
          if (pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio) {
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
            const shouldSubscribeVideo = !audioOnlyMode && !pub.isMuted && isVisible;
            if (pub.isSubscribed !== shouldSubscribeVideo) {
              try {
                pub.setSubscribed(shouldSubscribeVideo);
              } catch {
                /* ignore */
              }
            }
            if (shouldSubscribeVideo) {
              try {
                pub.setVideoQuality(desiredVideoQuality);
              } catch {
                /* ignore */
              }
            }
            continue;
          }

          if (pub.source === Track.Source.Microphone) {
            const micKey = `${remote.identity}::${pub.trackSid}`;
            activeMicKeys.add(micKey);
            if (pub.isMuted) {
              if (pub.isSubscribed) {
                const firstMutedAt = mutedSince.get(micKey) ?? now;
                if (!mutedSince.has(micKey)) mutedSince.set(micKey, firstMutedAt);
                // Keep recently muted mic tracks subscribed briefly to prevent SDP renegotiation churn
                if (now - firstMutedAt < AUDIO_UNSUB_GRACE_MS) {
                  audioCandidates.push({ pub, priority: isHostOrSpeaker ? 120 : 5 });
                } else {
                  try {
                    pub.setSubscribed(false);
                  } catch {
                    /* ignore */
                  }
                }
              }
              continue;
            }
            mutedSince.delete(micKey);
            let priority = 10;
            if (isSpeakingNow) priority += 1000;
            else if (recentlySpoke) priority += 600;
            if (isHostOrSpeaker) priority += 400;
            if (isVisible) priority += 150;
            audioCandidates.push({ pub, priority });
          }
        }
      }

      for (const key of mutedSince.keys()) {
        if (!activeMicKeys.has(key)) mutedSince.delete(key);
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

    const scheduleReconcile = () => {
      if (disposed || timerId !== null) return;
      timerId = window.setTimeout(() => {
        timerId = null;
        reconcileSubscriptions();
      }, 450);
    };

    reconcileSubscriptions();
    room.on(RoomEvent.Connected, scheduleReconcile);
    room.on(RoomEvent.Reconnected, scheduleReconcile);
    room.on(RoomEvent.ActiveSpeakersChanged, scheduleReconcile);
    room.on(RoomEvent.TrackPublished, scheduleReconcile);
    room.on(RoomEvent.TrackUnpublished, scheduleReconcile);
    room.on(RoomEvent.TrackMuted, scheduleReconcile);
    room.on(RoomEvent.TrackUnmuted, scheduleReconcile);

    return () => {
      disposed = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      room.off(RoomEvent.Connected, scheduleReconcile);
      room.off(RoomEvent.Reconnected, scheduleReconcile);
      room.off(RoomEvent.ActiveSpeakersChanged, scheduleReconcile);
      room.off(RoomEvent.TrackPublished, scheduleReconcile);
      room.off(RoomEvent.TrackUnpublished, scheduleReconcile);
      room.off(RoomEvent.TrackMuted, scheduleReconcile);
      room.off(RoomEvent.TrackUnmuted, scheduleReconcile);
    };
  }, [
    room,
    focusTrack,
    visibleGridIdentitiesKey,
    focusVisibleIdentitiesKey,
    audioOnlyMode,
    videoQualityPreference,
    suspended,
  ]);

  const focusTrackOrientation = resolveTrackTileOrientation(
    focusTrack,
    cameraOrientation,
    syncedProfiles
  );
  const focusTileDataAttrs: Record<string, string | undefined> = focusTrack
    ? {
        'data-bp-participant-identity': focusTrack.participant.identity,
        ...(focusTrackOrientation ? { 'data-bp-tile-orientation': focusTrackOrientation } : {}),
      }
    : {};
  const screenShareKey = screenShareTracks
    .map((t) => `${t.publication.trackSid}_${t.publication.isSubscribed}`)
    .join(',');

  useEffect(() => {
    if (
      screenShareTracks.some((t) => t.publication.isSubscribed) &&
      lastAutoFocusedScreenShareTrack.current === null
    ) {
      layoutContext.pin.dispatch?.({ msg: 'set_pin', trackReference: screenShareTracks[0] });
      lastAutoFocusedScreenShareTrack.current = screenShareTracks[0];
    } else if (
      lastAutoFocusedScreenShareTrack.current &&
      !screenShareTracks.some(
        (t) =>
          t.publication.trackSid === lastAutoFocusedScreenShareTrack.current?.publication?.trackSid
      )
    ) {
      layoutContext.pin.dispatch?.({ msg: 'clear_pin' });
      lastAutoFocusedScreenShareTrack.current = null;
    }

    if (pinnedFocusTrack && !isTrackReference(pinnedFocusTrack)) {
      const updated = tracks.find(
        (tr) =>
          tr.participant.identity === pinnedFocusTrack.participant.identity &&
          tr.source === pinnedFocusTrack.source
      );
      if (updated && updated !== pinnedFocusTrack && isTrackReference(updated)) {
        layoutContext.pin.dispatch?.({ msg: 'set_pin', trackReference: updated });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenShareKey, pinnedFocusTrack?.publication?.trackSid, tracks]);

  return (
    <div className="lk-video-conference">
      <LayoutContextProvider value={layoutContext}>
        <div className="lk-video-conference-inner">
          {focusTrack ? (
            <div className="lk-focus-layout-wrapper">
              <FocusLayoutContainer>
                <CarouselLayout tracks={carouselTracks}>
                  <OrientedParticipantTile
                    cameraOrientation={cameraOrientation}
                    syncedProfiles={syncedProfiles}
                  />
                </CarouselLayout>
                <FocusLayout trackRef={focusTrack} {...focusTileDataAttrs} />
              </FocusLayoutContainer>
            </div>
          ) : (
            <div className="lk-grid-layout-wrapper">
              <ResponsiveGridLayout
                tracks={tracks}
                onVisibleTracksChange={handleVisibleGridTracksChange}
              >
                <OrientedParticipantTile
                  cameraOrientation={cameraOrientation}
                  syncedProfiles={syncedProfiles}
                />
              </ResponsiveGridLayout>
            </div>
          )}
          <ControlBar controls={{ chat: true, settings: false }} />
        </div>
      </LayoutContextProvider>
      <RoomAudioRenderer muted={callAudioMuted} volume={callAudioMuted ? 0 : callAudioVolume} />
      <ConnectionStateToast />
    </div>
  );
};

const UNIFIED_AUDIO_OPTIONS: Array<{
  id: UnifiedAudioProfile;
  label: string;
  subtitle: string;
}> = [
  { id: 'default', label: 'Default', subtitle: 'System standard mic & speaker' },
  { id: 'loudspeaker', label: 'Loudspeaker', subtitle: 'Full-volume room speaker & mic' },
  { id: 'device', label: 'Device Speaker', subtitle: 'Standard speaker or earpiece' },
  { id: 'headset', label: 'Headphones / Headset', subtitle: 'Wired or Bluetooth headset' },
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
  /\b(built-in|builtin|internal|macbook|imac|laptop|speakerphone|loudspeaker|speaker|realtek|array|microphone array)\b/i;

const EARPIECE_DEVICE_REGEX =
  /\b(earpiece|receiver|handset|phone\s*speaker|voice\s*call|communications|telephony|call\s*audio)\b/i;

const LIVE_REACTION_EMOJIS = ['👍', '👏', '❤️', '😂', '🎉', '🔥', '💡', '😮'] as const;

const FRONT_CAMERA_REGEX =
  /\b(front|user|facetime|integrated|internal|built-in|builtin|selfie|truedepth|hd webcam|laptop)\b/i;

const BACK_CAMERA_REGEX =
  /\b(back|rear|environment|world|telephoto|ultra\s*wide|triple|dual\s*back|camera2\s*0)\b/i;

const EXTERNAL_CAMERA_REGEX =
  /\b(external|usb|logitech|c920|c922|c930|brio|elgato|cam\s*link|razer\s*kiyo|anker|insta360|obsbot|sony|canon|nikon|capture|hdmi|webcam)\b/i;

const renderSpeakerModeIcon = (mode: SpeakerOutputMode, cls = 'w-3.5 h-3.5 shrink-0') => {
  if (mode === 'muted') return <VolumeX className={cls} />;
  if (mode === 'headphones') return <Headphones className={cls} />;
  if (mode === 'earpiece') return <Volume1 className={cls} />;
  return <Volume2 className={cls} />;
};

const StandardizedPresetDropdown: React.FC<{
  kind: 'mic' | 'camera';
  selectedId: string;
  isOpen: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onClose: () => void;
  compact?: boolean;
  middleSegment?: boolean;
  cameraOrientation?: CameraOrientation;
  onSelectCameraOrientation?: (orientation: CameraOrientation) => void;
}> = ({
  kind,
  selectedId,
  isOpen,
  onToggle,
  onSelect,
  onClose,
  compact = false,
  middleSegment = false,
  cameraOrientation = 'landscape',
  onSelectCameraOrientation,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const options = kind === 'mic' ? UNIFIED_AUDIO_OPTIONS : CAMERA_PRESET_OPTIONS;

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

  const renderAudioOptionIcon = (id: string, active: boolean) => {
    const tone = active ? 'text-indigo-300' : 'text-slate-400';
    if (id === 'headset') return <Headphones className={`w-3.5 h-3.5 shrink-0 ${tone}`} />;
    if (id === 'device') return <Volume1 className={`w-3.5 h-3.5 shrink-0 ${tone}`} />;
    return <Volume2 className={`w-3.5 h-3.5 shrink-0 ${tone}`} />;
  };

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center">
      <button
        type="button"
        data-bp-preset-trigger="true"
        data-bp-middle={middleSegment ? 'true' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={
          compact
            ? `h-[28px] w-[18px] sm:h-[32px] sm:w-[20px] flex items-center justify-center ${
                middleSegment ? 'rounded-none' : 'rounded-r-lg'
              } border border-l-0 transition-all cursor-pointer shrink-0 ${
                isOpen
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`
            : `lk-button ${
                middleSegment ? '!rounded-none' : '!rounded-l-none !rounded-r-lg'
              } !border-l !border-slate-600/80 flex items-center justify-center cursor-pointer shrink-0 ${
                isOpen ? '!bg-indigo-600 !text-white' : ''
              }`
        }
        data-bp-tip={kind === 'mic' ? 'Microphone & Speaker options' : 'Camera Options'}
        aria-label={kind === 'mic' ? 'Microphone & Speaker options' : 'Camera options'}
        aria-expanded={isOpen}
      >
        <ChevronDown className={`w-2.5 h-2.5 sm:w-3 sm:h-3 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="fixed bottom-[76px] left-1/2 -translate-x-1/2 w-[min(92vw,270px)] sm:absolute sm:bottom-full sm:mb-2.5 sm:left-0 sm:translate-x-0 sm:w-64 rounded-xl bg-slate-900 border border-slate-700/90 shadow-2xl p-1.5 z-[99999] text-left"
        >
          <div className="px-2.5 py-1.5 border-b border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
              {kind === 'mic' ? (
                <>
                  <Headphones className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Microphone &amp; Speaker options</span>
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
                  <div className="flex items-center gap-2 min-w-0">
                    {kind === 'mic' && renderAudioOptionIcon(opt.id, active)}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight truncate">{opt.label}</div>
                      <div className="text-[10px] text-slate-400 leading-tight mt-0.5 truncate">{opt.subtitle}</div>
                    </div>
                  </div>
                  {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                </button>
              );
            })}
          </div>
          {kind === 'camera' && onSelectCameraOrientation && (
            <div className="pt-1.5 mt-1 border-t border-slate-800 px-1 pb-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1.5 mb-1.5">
                Camera View
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCameraOrientation('landscape');
                    onClose();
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
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCameraOrientation('portrait');
                    onClose();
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
          )}
        </div>
      )}
    </div>
  );
};

const SmileyRaisedHandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4 shrink-0' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Smiley face */}
    <circle cx="9" cy="13.5" r="6.2" />
    <circle cx="7" cy="12" r="0.75" fill="currentColor" stroke="none" />
    <circle cx="11" cy="12" r="0.75" fill="currentColor" stroke="none" />
    <path d="M6.8 15.2a3.1 3.1 0 0 0 4.4 0" />
    {/* One raised hand beside the face */}
    <path d="M17.2 10.5V5.2a.95.95 0 1 1 1.9 0v4.1" />
    <path d="M19.1 9.2V4.1a.95.95 0 1 1 1.9 0v5.4" />
    <path d="M21 9.6V6.2a.95.95 0 1 1 1.85 0v5.7a4.1 4.1 0 0 1-4.1 4.1h-.4a3.2 3.2 0 0 1-2.85-1.8l-.8-1.5a.9.9 0 0 1 1.55-.9l.95 1.25" />
  </svg>
);

type KebabAccordionSection = 'layout' | 'captions' | 'connection' | null;

const SPOKEN_INPUT_LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto-Detect (All Languages)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'en-NG', label: 'English (NG)' },
  { value: 'es-ES', label: 'Spanish' },
  { value: 'fr-FR', label: 'French' },
  { value: 'de-DE', label: 'German' },
  { value: 'pt-BR', label: 'Portuguese' },
  { value: 'it-IT', label: 'Italian' },
  { value: 'ru-RU', label: 'Russian' },
  { value: 'zh-CN', label: 'Chinese' },
  { value: 'ja-JP', label: 'Japanese' },
  { value: 'ko-KR', label: 'Korean' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'ar-SA', label: 'Arabic' },
  { value: 'ig-NG', label: 'Igbo' },
  { value: 'yo-NG', label: 'Yoruba' },
  { value: 'ha-NG', label: 'Hausa' },
  { value: 'sw-KE', label: 'Swahili' },
] as const;

const KebabToggleSwitch: React.FC<{ active: boolean; accent?: 'indigo' | 'emerald' | 'sky' }> = ({
  active,
  accent = 'indigo',
}) => {
  const activeBg =
    accent === 'emerald'
      ? 'bg-emerald-500'
      : accent === 'sky'
      ? 'bg-sky-500'
      : 'bg-indigo-500';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-[18px] w-8 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150 ${
        active ? activeBg : 'bg-slate-700'
      }`}
    >
      <span
        className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          active ? 'translate-x-[14px]' : 'translate-x-0'
        }`}
      />
    </span>
  );
};

type VideoQualityPreference = 'auto' | 'low' | 'medium' | 'high';

interface LiveCallMoreMenuProps {
  isEventCall: boolean;
  networkHealthLevel: 'excellent' | 'good' | 'weak' | 'critical' | 'offline';
  networkRttMs: number | null;
  networkDownlinkMbps: number | null;
  networkEffectiveType: string | null;
  isReconnecting?: boolean;
  videoQualityPreference?: VideoQualityPreference;
  onChangeVideoQualityPreference?: (quality: VideoQualityPreference) => void;
  showBreakoutRooms?: boolean;
  breakoutRoomsOpenCount?: number;
  isBreakoutActive?: boolean;
  onOpenBreakoutRooms?: () => void;
  showSubtitles: boolean;
  onToggleSubtitles: () => void;
  isTranscriptOpen: boolean;
  onToggleTranscript: () => void;
  recordingState: 'idle' | 'recording' | 'paused' | 'stopped';
  hasRecording: boolean;
  canRecordSession: boolean;
  canManageRecordingPermission?: boolean;
  recordingPermissionMode?: 'none' | 'moderators' | 'all';
  recordingRequestStatus?: 'idle' | 'pending' | 'declined';
  onStartRecording: () => void;
  onStopRecording: () => void;
  onViewRecording: () => void;
  onRequestRecordingPermission?: () => void;
  onChangeRecordingPermissionMode?: (mode: 'none' | 'moderators' | 'all') => void;
  stageLayoutMode?: 'auto' | 'grid' | 'spotlight';
  onChangeStageLayoutMode?: (mode: 'auto' | 'grid' | 'spotlight') => void;
  audioOnlyMode?: boolean;
  onToggleAudioOnlyMode?: () => void;
  noiseSuppressionEnabled?: boolean;
  onToggleNoiseSuppression?: () => void;
  onOpenNativeAudioSettings?: () => void;
  onOpenKeyboardShortcuts?: () => void;
  captionsLanguage: string;
  onChangeCaptionsLanguage: (lang: string) => void;
  translateToLang: string;
  onChangeTranslateToLang: (lang: string) => void;
  audioTranslationEnabled: boolean;
  onToggleAudioTranslation: () => void;
}

const LiveCallMoreMenu: React.FC<LiveCallMoreMenuProps> = ({
  isEventCall,
  networkHealthLevel,
  networkRttMs,
  networkDownlinkMbps,
  networkEffectiveType,
  isReconnecting = false,
  videoQualityPreference,
  onChangeVideoQualityPreference,
  showBreakoutRooms = false,
  breakoutRoomsOpenCount = 0,
  isBreakoutActive = false,
  onOpenBreakoutRooms,
  showSubtitles,
  onToggleSubtitles,
  isTranscriptOpen,
  onToggleTranscript,
  recordingState,
  hasRecording,
  canRecordSession,
  canManageRecordingPermission = false,
  recordingPermissionMode = 'none',
  recordingRequestStatus = 'idle',
  onStartRecording,
  onStopRecording,
  onViewRecording,
  onRequestRecordingPermission,
  onChangeRecordingPermissionMode,
  stageLayoutMode,
  onChangeStageLayoutMode,
  audioOnlyMode,
  onToggleAudioOnlyMode,
  noiseSuppressionEnabled,
  onToggleNoiseSuppression,
  onOpenNativeAudioSettings,
  onOpenKeyboardShortcuts,
  captionsLanguage,
  onChangeCaptionsLanguage,
  translateToLang,
  onChangeTranslateToLang,
  audioTranslationEnabled,
  onToggleAudioTranslation,
}) => {
  const isNetworkDegraded =
    isReconnecting ||
    networkHealthLevel === 'weak' ||
    networkHealthLevel === 'critical' ||
    networkHealthLevel === 'offline';

  const [openSection, setOpenSection] = useState<KebabAccordionSection>(
    isNetworkDegraded ? 'connection' : null
  );

  const toggleSection = (section: Exclude<KebabAccordionSection, null>) => {
    setOpenSection((prev) => (prev === section ? null : section));
  };

  const layoutSummary =
    stageLayoutMode === 'grid'
      ? 'Grid'
      : stageLayoutMode === 'spotlight'
      ? 'Spotlight'
      : 'Auto';

  const translationSummary =
    translateToLang === 'off'
      ? 'Off'
      : TRANSLATION_LANGUAGES.find((lang) => lang.code === translateToLang)?.label.split(' ')[0] || 'On';

  const connectionSummary = isReconnecting
    ? 'Reconnecting'
    : networkHealthLevel === 'offline'
    ? 'Offline'
    : networkHealthLevel === 'critical'
    ? 'Very Weak'
    : networkHealthLevel === 'weak'
    ? 'Low Internet'
    : networkHealthLevel === 'excellent'
    ? 'Excellent'
    : 'Good';

  const connectionGuidance = isReconnecting
    ? 'Reconnecting to the live session. Keep this tab open.'
    : networkHealthLevel === 'offline'
    ? 'Your device appears offline. Check Wi-Fi or mobile data.'
    : networkHealthLevel === 'critical'
    ? 'Very weak signal. Turn on Audio-Only Data Saver to keep voice steady.'
    : networkHealthLevel === 'weak'
    ? 'Signal is slow. Lower video quality or turn on Data Saver.'
    : networkHealthLevel === 'excellent'
    ? 'Strong, stable connection for clear video and audio.'
    : 'Connection is stable for live video and audio.';

  const connectionToneClass =
    isReconnecting
      ? 'text-amber-400'
      : networkHealthLevel === 'offline' || networkHealthLevel === 'critical'
      ? 'text-rose-400'
      : networkHealthLevel === 'weak'
      ? 'text-amber-400'
      : 'text-emerald-400';

  const signalLabel =
    networkHealthLevel === 'offline'
      ? 'Lost'
      : networkHealthLevel === 'critical'
      ? 'Poor'
      : networkHealthLevel === 'weak'
      ? 'Fair'
      : networkHealthLevel === 'excellent'
      ? 'Strong'
      : 'Good';

  const isRecordingActive = recordingState === 'recording' || recordingState === 'paused';
  const isAudioTranslationActive = translateToLang !== 'off' && audioTranslationEnabled;

  return (
    <div
      role="menu"
      aria-label="Call options"
      className="absolute left-2 right-2 top-full mt-2 sm:left-auto sm:right-0 sm:top-10 sm:mt-0 sm:w-[310px] max-h-[min(70dvh,520px)] overflow-y-auto rounded-2xl bg-slate-900/98 backdrop-blur-xl border border-slate-700/90 shadow-2xl p-2 z-[60] text-left"
    >
      {/* 1. Connection (Top of Menu) */}
      <div>
        <button
          type="button"
          aria-expanded={openSection === 'connection'}
          onClick={() => toggleSection('connection')}
          className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {networkHealthLevel === 'offline' ? (
              <WifiOff className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Wifi className={`w-4 h-4 shrink-0 ${connectionToneClass}`} />
            )}
            <span className="truncate">Connection</span>
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-medium shrink-0">
            <span className={connectionToneClass}>{connectionSummary}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 ${
                openSection === 'connection' ? 'rotate-180 text-slate-300' : ''
              }`}
            />
          </span>
        </button>

        {openSection === 'connection' && (
          <div className="px-2.5 pb-2.5 pt-1 space-y-2.5">
            <p className="text-[11px] text-slate-400 px-0.5 leading-snug">
              {connectionGuidance}
            </p>

            {/* Live Connection Metrics (clean 3-col grid so units never wrap awkwardly) */}
            <div className="grid grid-cols-3 gap-1.5 px-1.5 py-2 border-y border-slate-800/80 text-center tabular-nums">
              <div className="min-w-0">
                <span className="block text-[10px] text-slate-400">Latency</span>
                <strong className="block text-[11px] font-semibold text-slate-100 whitespace-nowrap mt-0.5">
                  {networkRttMs !== null ? `${networkRttMs} ms` : 'Checking...'}
                </strong>
              </div>
              <div className="min-w-0 border-x border-slate-800/80 px-1">
                <span className="block text-[10px] text-slate-400">Speed</span>
                <strong className="block text-[11px] font-semibold text-slate-100 whitespace-nowrap mt-0.5">
                  {networkDownlinkMbps !== null && networkDownlinkMbps > 0
                    ? `${networkDownlinkMbps.toFixed(1)} Mbps`
                    : networkEffectiveType
                    ? networkEffectiveType.toUpperCase()
                    : 'Stable'}
                </strong>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] text-slate-400">Signal</span>
                <strong className={`block text-[11px] font-semibold whitespace-nowrap mt-0.5 ${connectionToneClass}`}>
                  {signalLabel}
                </strong>
              </div>
            </div>

            {/* Video Receive Quality Selector */}
            {videoQualityPreference && onChangeVideoQualityPreference && (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-medium text-slate-300">Video Quality</span>
                  {audioOnlyMode && (
                    <span className="text-[10px] text-sky-400">Paused in Audio-Only</span>
                  )}
                </div>
                <div
                  className={`grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/90 ${
                    audioOnlyMode ? 'opacity-50' : ''
                  }`}
                >
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'low', label: 'Low' },
                      { id: 'medium', label: 'Std' },
                      { id: 'high', label: 'HD' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(audioOnlyMode)}
                      onClick={() => onChangeVideoQualityPreference(opt.id)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                        videoQualityPreference === opt.id
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Audio-Only Data Saver & Noise Suppression Toggles */}
            {(onToggleAudioOnlyMode || onToggleNoiseSuppression) && (
              <div className="space-y-0.5">
                {onToggleAudioOnlyMode && (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={Boolean(audioOnlyMode)}
                    onClick={onToggleAudioOnlyMode}
                    className="w-full px-2 py-2 rounded-lg text-left text-[11px] font-semibold text-slate-200 hover:bg-slate-800/80 transition flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Headphones className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span className="min-w-0">
                        <span className="block">Audio-Only Data Saver</span>
                        <span className="block text-[10px] font-normal text-slate-400 leading-snug mt-0.5">
                          Pauses video to keep voice steady
                        </span>
                      </span>
                    </span>
                    <KebabToggleSwitch active={Boolean(audioOnlyMode)} accent="sky" />
                  </button>
                )}

                {onToggleNoiseSuppression && (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={Boolean(noiseSuppressionEnabled)}
                    onClick={onToggleNoiseSuppression}
                    className="w-full px-2 py-2 rounded-lg text-left text-[11px] font-semibold text-slate-200 hover:bg-slate-800/80 transition flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="min-w-0">
                        <span className="block">Noise Suppression</span>
                        <span className="block text-[10px] font-normal text-slate-400 leading-snug mt-0.5">
                          Reduces background noise on your mic
                        </span>
                      </span>
                    </span>
                    <KebabToggleSwitch active={Boolean(noiseSuppressionEnabled)} accent="emerald" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {onOpenNativeAudioSettings && (
        <button
          type="button"
          role="menuitem"
          onClick={onOpenNativeAudioSettings}
          className="mt-0.5 w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Settings className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">Advanced Audio Panel</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        </button>
      )}

      <div className="my-1.5 border-t border-slate-800/90" />

      {/* Primary Quick Actions */}
      <div className="space-y-0.5">
        {showBreakoutRooms && onOpenBreakoutRooms && (
          <button
            type="button"
            role="menuitem"
            onClick={onOpenBreakoutRooms}
            className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <DoorOpen className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="truncate">Breakout Rooms</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] font-medium shrink-0">
              {isBreakoutActive && (
                <span className="text-emerald-400 tabular-nums">{breakoutRoomsOpenCount} open</span>
              )}
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            </span>
          </button>
        )}

        {/* Stage Layout (LiveKit Cloud) — right beside Breakout Rooms */}
        {stageLayoutMode && onChangeStageLayoutMode && (
          <div>
            <button
              type="button"
              aria-expanded={openSection === 'layout'}
              onClick={() => toggleSection('layout')}
              className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <LayoutGrid className="w-4 h-4 text-slate-300 shrink-0" />
                <span className="truncate">View Layout</span>
              </span>
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 shrink-0">
                <span>{layoutSummary}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 ${
                    openSection === 'layout' ? 'rotate-180 text-slate-300' : ''
                  }`}
                />
              </span>
            </button>

            {openSection === 'layout' && (
              <div className="px-2.5 pb-2 pt-1 space-y-1.5">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/90">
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
                      className={`py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                        stageLayoutMode === opt.id
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-400 px-1 leading-snug">
                  {stageLayoutMode === 'grid'
                    ? 'Shows everyone in evenly sized video tiles.'
                    : stageLayoutMode === 'spotlight'
                    ? 'Keeps the active speaker or shared screen large.'
                    : 'Automatically adapts layout when someone shares.'}
                </p>
              </div>
            )}
          </div>
        )}

        {isRecordingActive ? (
          <button
            type="button"
            role="menuitem"
            onClick={onStopRecording}
            className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-rose-300 hover:bg-rose-500/15 transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Square className="w-4 h-4 fill-rose-500 text-rose-500 shrink-0" />
              <span className="truncate">Stop Recording</span>
            </span>
            <span className="text-[11px] font-semibold text-rose-400">Recording</span>
          </button>
        ) : canRecordSession ? (
          <button
            type="button"
            role="menuitem"
            onClick={onStartRecording}
            className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Circle className="w-4 h-4 fill-rose-500 text-rose-500 shrink-0" />
              <span className="truncate">{isEventCall ? 'Record Event' : 'Record Class'}</span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            role="menuitem"
            disabled={recordingRequestStatus === 'pending'}
            onClick={onRequestRecordingPermission}
            className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-200 hover:bg-slate-800/90 disabled:opacity-65 disabled:cursor-not-allowed transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate">
                  {recordingRequestStatus === 'pending'
                    ? 'Recording Requested'
                    : isEventCall
                    ? 'Request to Record Event'
                    : 'Request to Record Class'}
                </span>
                <span className="block text-[10px] font-normal text-slate-400 truncate">
                  {recordingRequestStatus === 'pending'
                    ? 'Waiting for host permission'
                    : recordingRequestStatus === 'declined'
                    ? 'Request declined — tap to ask again'
                    : recordingPermissionMode === 'moderators'
                    ? 'Moderators only — tap to ask host'
                    : 'Host permission required'}
                </span>
              </span>
            </span>
          </button>
        )}

        {canManageRecordingPermission && onChangeRecordingPermissionMode && (
          <div className="px-2.5 py-2 space-y-1.5 rounded-xl bg-slate-950/60 border border-slate-800/80 mx-1 my-1">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <Lock
                  className={`w-3.5 h-3.5 shrink-0 ${
                    recordingPermissionMode === 'all'
                      ? 'text-emerald-400'
                      : recordingPermissionMode === 'moderators'
                      ? 'text-sky-400'
                      : 'text-amber-400'
                  }`}
                />
                <span>Who Can Record</span>
              </span>
              <span className="text-[10px] font-medium text-slate-400">
                {recordingPermissionMode === 'all'
                  ? 'All'
                  : recordingPermissionMode === 'moderators'
                  ? 'Moderators'
                  : 'None'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/90">
              {(
                [
                  { id: 'none', label: 'None' },
                  { id: 'moderators', label: 'Moderators' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeRecordingPermissionMode(opt.id)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    recordingPermissionMode === opt.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-slate-400 px-0.5 leading-snug">
              {recordingPermissionMode === 'all'
                ? 'All participants can record this session.'
                : recordingPermissionMode === 'moderators'
                ? 'Only the host and moderators can record.'
                : 'No participants can record (host only).'}
            </p>
          </div>
        )}

        {hasRecording && recordingState === 'stopped' && (
          <button
            type="button"
            role="menuitem"
            onClick={onViewRecording}
            className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-indigo-300 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Eye className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="truncate">View Recording</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </button>
        )}

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={showSubtitles}
          onClick={onToggleSubtitles}
          className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Subtitles className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="truncate">Live Captions</span>
          </span>
          <KebabToggleSwitch active={showSubtitles} accent="emerald" />
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={onToggleTranscript}
          className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">Live Transcript</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] font-medium shrink-0">
            <span className={isTranscriptOpen ? 'text-emerald-400' : 'text-slate-400'}>
              {isTranscriptOpen ? 'Open' : 'View'}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          </span>
        </button>
      </div>

      {/* Expandable Preferences & Diagnostics */}
      <div className="my-1.5 border-t border-slate-800/90" />

      <div className="space-y-0.5">
        {/* Captions & Translation */}
        <div>
          <button
            type="button"
            aria-expanded={openSection === 'captions'}
            onClick={() => toggleSection('captions')}
            className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold text-slate-100 hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Languages className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="truncate">Language &amp; Translation</span>
            </span>
            <span className="flex items-center gap-1.5 text-[11px] font-medium shrink-0">
              <span className={translateToLang !== 'off' ? 'text-emerald-400' : 'text-slate-400'}>
                {translationSummary}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-150 ${
                  openSection === 'captions' ? 'rotate-180 text-slate-300' : ''
                }`}
              />
            </span>
          </button>

          {openSection === 'captions' && (
            <div className="px-2.5 pb-2 pt-1 space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Spoken language
                </label>
                <select
                  value={captionsLanguage}
                  onChange={(e) => onChangeCaptionsLanguage(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {SPOKEN_INPUT_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Translate captions to
                </label>
                <select
                  value={translateToLang}
                  onChange={(e) => onChangeTranslateToLang(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-indigo-500 cursor-pointer"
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
                role="menuitemcheckbox"
                aria-checked={isAudioTranslationActive}
                onClick={onToggleAudioTranslation}
                className="w-full px-2 py-1.5 rounded-lg text-left text-[11px] font-semibold text-slate-200 hover:bg-slate-800/80 transition flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">Read translations aloud</span>
                </span>
                <KebabToggleSwitch active={isAudioTranslationActive} accent="emerald" />
              </button>
            </div>
          )}
        </div>

      </div>

      {/* Desktop-only Keyboard Shortcuts */}
      {onOpenKeyboardShortcuts && (
        <div className="hidden sm:block mt-1.5 pt-1.5 border-t border-slate-800/90">
          <button
            type="button"
            role="menuitem"
            onClick={onOpenKeyboardShortcuts}
            className="w-full px-3 py-2 rounded-xl text-left text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800/90 transition flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Keyboard className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Keyboard Shortcuts</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
          </button>
        </div>
      )}
    </div>
  );
};

const ReactionAndHandControl: React.FC<{
  handRaised: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onToggleRaiseHand: () => void;
  onSendReaction: (emoji: string) => void;
  variant?: 'lk-bottom' | 'native-bottom';
}> = ({
  handRaised,
  isOpen,
  onToggleOpen,
  onClose,
  onToggleRaiseHand,
  onSendReaction,
  variant = 'native-bottom',
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);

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

  const isLkBottom = variant === 'lk-bottom';

  return (
    <div ref={wrapperRef} className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        data-bp-icon-btn={isLkBottom ? 'true' : undefined}
        onClick={(e) => {
          e.stopPropagation();
          onToggleOpen();
        }}
        className={
          isLkBottom
            ? `lk-button relative !border !rounded-lg flex items-center justify-center shrink-0 cursor-pointer ${
                handRaised
                  ? '!bg-amber-500/25 !border-amber-400 !text-amber-300'
                  : isOpen
                  ? '!bg-indigo-600 !text-white !border-indigo-500'
                  : '!bg-slate-800 hover:!bg-slate-700 !text-white !border-slate-600'
              }`
            : `relative h-[28px] w-[28px] sm:h-[32px] sm:w-[32px] rounded-lg border transition flex items-center justify-center shrink-0 cursor-pointer ${
                handRaised
                  ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                  : isOpen
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`
        }
        data-bp-tip={handRaised ? 'Hand Raised · Reactions' : 'Reactions & Raise Hand'}
        aria-label={handRaised ? 'Hand raised and reactions menu' : 'Reactions and raise hand menu'}
        aria-expanded={isOpen}
      >
        <SmileyRaisedHandIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
        {handRaised && (
          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-slate-900" />
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 w-[min(92vw,288px)] sm:absolute sm:bottom-full sm:mb-2 sm:left-1/2 sm:-translate-x-1/2 sm:w-64 rounded-2xl bg-slate-900/98 backdrop-blur-md border border-slate-700/90 shadow-2xl p-2 z-[99999] space-y-2 text-left"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleRaiseHand();
              onClose();
            }}
            className={`w-full px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-between transition cursor-pointer ${
              handRaised
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/60 text-amber-200'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-white'
            }`}
          >
            <span className="flex items-center gap-2">
              <Hand className={`w-4 h-4 ${handRaised ? 'text-amber-300' : 'text-amber-400'}`} />
              <span>{handRaised ? 'Lower Hand' : 'Raise Hand'}</span>
            </span>
            <span
              className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-md ${
                handRaised ? 'bg-amber-400/20 text-amber-300' : 'bg-slate-700 text-slate-300'
              }`}
            >
              {handRaised ? 'Raised' : 'H'}
            </span>
          </button>

          <div className="pt-1 border-t border-slate-800">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-1">
              Reactions
            </p>
            <div className="grid grid-cols-4 gap-1">
              {LIVE_REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSendReaction(emoji);
                    onClose();
                  }}
                  className="h-9 rounded-xl hover:bg-slate-800 hover:scale-110 active:scale-95 transition-transform flex items-center justify-center text-lg cursor-pointer"
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Portals Backpack controls directly into LiveKit's bottom control bar so standardised
 * Mic/Speaker & Camera menus, Share Screen, Reactions, and Leave/End stay aligned on every device.
 */
const LiveKitDomPortalController: React.FC<{
  containerRef: React.RefObject<HTMLDivElement | null>;
  onLeave: () => void;
  onOpenExitMenu: () => void;
  canEndCallForEveryone: boolean;
  canShareScreen?: boolean;
  isScreenSharing?: boolean;
  onToggleScreenShare?: () => void;
  isMuted?: boolean;
  isVideoOff?: boolean;
  onToggleMic?: () => void;
  onToggleCamera?: () => void;
  selectedAudioProfile: UnifiedAudioProfile;
  speakerOutputMode: SpeakerOutputMode;
  onToggleSpeakerMute: () => void;
  selectedCameraPreset: CameraPreset;
  openDeviceMenu: 'mic' | 'camera' | 'reactions' | null;
  onToggleDeviceMenu: (menu: 'mic' | 'camera' | 'reactions') => void;
  onCloseDeviceMenu: () => void;
  onSelectAudioProfile: (profile: UnifiedAudioProfile) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  cameraOrientation?: CameraOrientation;
  onSelectCameraOrientation?: (orientation: CameraOrientation) => void;
  onToggleCameraOrientation?: () => void;
  onNaturalLocalOrientationDetected?: (orientation: CameraOrientation) => void;
  syncedProfiles?: Record<string, LiveKitSyncedProfile>;
  handRaised: boolean;
  onToggleRaiseHand: () => void;
  onSendReaction: (emoji: string) => void;
}> = ({
  containerRef,
  onLeave,
  onOpenExitMenu,
  canEndCallForEveryone,
  canShareScreen = false,
  isScreenSharing = false,
  onToggleScreenShare,
  isMuted = false,
  isVideoOff = false,
  onToggleMic,
  onToggleCamera,
  selectedAudioProfile,
  speakerOutputMode,
  onToggleSpeakerMute,
  selectedCameraPreset,
  openDeviceMenu,
  onToggleDeviceMenu,
  onCloseDeviceMenu,
  onSelectAudioProfile,
  onSelectCameraPreset,
  cameraOrientation = 'landscape',
  onSelectCameraOrientation,
  onToggleCameraOrientation,
  onNaturalLocalOrientationDetected,
  syncedProfiles = {},
  handRaised,
  onToggleRaiseHand,
  onSendReaction,
}) => {
  const [controlBarTarget, setControlBarTarget] = useState<HTMLElement | null>(null);
  const [micGroupTarget, setMicGroupTarget] = useState<HTMLElement | null>(null);
  const [camGroupTarget, setCamGroupTarget] = useState<HTMLElement | null>(null);
  const [localTileTarget, setLocalTileTarget] = useState<HTMLElement | null>(null);
  const cameraOrientationPropRef = useRef<CameraOrientation>(cameraOrientation);
  const syncedProfilesPropRef = useRef<Record<string, LiveKitSyncedProfile>>(syncedProfiles);
  const onNaturalLocalOrientationDetectedRef = useRef(onNaturalLocalOrientationDetected);
  const syncTileOrientationsRef = useRef<() => void>(() => {});

  useEffect(() => {
    cameraOrientationPropRef.current = cameraOrientation;
    syncedProfilesPropRef.current = syncedProfiles;
    onNaturalLocalOrientationDetectedRef.current = onNaturalLocalOrientationDetected;
    syncTileOrientationsRef.current();
  }, [cameraOrientation, syncedProfiles, onNaturalLocalOrientationDetected]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const boundVideos = new WeakSet<HTMLVideoElement>();

    const syncTileOrientations = () => {
      const profilesMap = syncedProfilesPropRef.current;
      const profilesByName = new Map<string, CameraOrientation>();
      Object.values(profilesMap).forEach((profile) => {
        const cleanName = stripParticipantIdentitySuffix(profile.displayName || '').toLowerCase();
        if (cleanName && profile.cameraOrientation) {
          profilesByName.set(cleanName, profile.cameraOrientation);
        }
      });

      const cameraTiles = root.querySelectorAll(
        '.lk-participant-tile:not([data-lk-source="screen_share"])'
      );
      cameraTiles.forEach((tileNode) => {
        const tile = tileNode as HTMLElement;
        const isLocal = tile.getAttribute('data-lk-local-participant') === 'true';
        const videoEl = tile.querySelector('video.lk-participant-media-video, video') as HTMLVideoElement | null;

        if (videoEl && !boundVideos.has(videoEl)) {
          boundVideos.add(videoEl);
          videoEl.addEventListener('loadedmetadata', syncTileOrientations);
          videoEl.addEventListener('resize', syncTileOrientations);
        }

        let resolved: CameraOrientation = 'landscape';
        if (isLocal) {
          if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
            const natural: CameraOrientation =
              videoEl.videoHeight > videoEl.videoWidth ? 'portrait' : 'landscape';
            onNaturalLocalOrientationDetectedRef.current?.(natural);
          }
          resolved = cameraOrientationPropRef.current;
        } else {
          const identityAttr = tile.getAttribute('data-bp-participant-identity') || '';
          const byIdentity = identityAttr ? profilesMap[identityAttr]?.cameraOrientation : undefined;
          const nameText = stripParticipantIdentitySuffix(
            tile.querySelector('.lk-participant-name')?.textContent || ''
          ).toLowerCase();
          const syncedOrientation = byIdentity || (nameText ? profilesByName.get(nameText) : undefined);
          if (syncedOrientation) {
            resolved = syncedOrientation;
          } else if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > videoEl.videoWidth) {
            resolved = 'portrait';
          }
        }

        if (tile.getAttribute('data-bp-tile-orientation') !== resolved) {
          tile.setAttribute('data-bp-tile-orientation', resolved);
        }
      });
    };

    syncTileOrientationsRef.current = syncTileOrientations;

    const syncDom = () => {
      const bar = root.querySelector('.lk-video-conference .lk-control-bar') as HTMLElement | null;
      setControlBarTarget((prev) => (prev === bar ? prev : bar));

      if (bar) {
        const micBtn = bar.querySelector('[data-lk-source="microphone"]') as HTMLElement | null;
        const micVisible = Boolean(micBtn && micBtn.offsetParent !== null);
        const micGroup = micVisible
          ? ((micBtn?.closest('.lk-button-group') as HTMLElement | null) || null)
          : null;
        setMicGroupTarget((prev) => (prev === micGroup ? prev : micGroup));

        const camBtn = bar.querySelector('[data-lk-source="camera"]') as HTMLElement | null;
        const camVisible = Boolean(camBtn && camBtn.offsetParent !== null);
        const camGroup = camVisible
          ? ((camBtn?.closest('.lk-button-group') as HTMLElement | null) || null)
          : null;
        setCamGroupTarget((prev) => (prev === camGroup ? prev : camGroup));
      } else {
        setMicGroupTarget(null);
        setCamGroupTarget(null);
      }

      const localTile = root.querySelector(
        '.lk-participant-tile[data-lk-local-participant="true"]:not([data-lk-source="screen_share"])'
      ) as HTMLElement | null;
      setLocalTileTarget((prev) => (prev === localTile ? prev : localTile));

      // Strip internal suffix hashes from rendered participant name labels
      const nameNodes = root.querySelectorAll('.lk-participant-name');
      nameNodes.forEach((node) => {
        const current = node.textContent || '';
        const cleaned = stripParticipantIdentitySuffix(current);
        if (cleaned && cleaned !== current) {
          node.textContent = cleaned;
        }
      });

      syncTileOrientations();
    };

    let rafId: number | null = null;
    const scheduleSyncDom = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncDom();
      });
    };

    syncDom();
    const observer = new MutationObserver(scheduleSyncDom);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      observer.disconnect();
      syncTileOrientationsRef.current = () => {};
    };
  }, [containerRef]);

  return (
    <>
      {localTileTarget &&
        onToggleCameraOrientation &&
        createPortal(
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCameraOrientation();
            }}
            className="bp-tile-orientation-btn"
            data-bp-tip={cameraOrientation === 'portrait' ? 'Switch to Landscape' : 'Switch to Portrait'}
            data-bp-tip-pos="bottom"
            data-bp-tip-align="left"
            aria-label={cameraOrientation === 'portrait' ? 'Switch to Landscape camera view' : 'Switch to Portrait camera view'}
          >
            {cameraOrientation === 'portrait' ? (
              <RectangleVertical className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <RectangleHorizontal className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>,
          localTileTarget
        )}

      {micGroupTarget &&
        createPortal(
          <>
            <StandardizedPresetDropdown
              kind="mic"
              middleSegment={true}
              selectedId={selectedAudioProfile}
              isOpen={openDeviceMenu === 'mic'}
              onToggle={() => onToggleDeviceMenu('mic')}
              onSelect={(id) => onSelectAudioProfile(id as UnifiedAudioProfile)}
              onClose={onCloseDeviceMenu}
            />
            <button
              type="button"
              data-bp-icon-btn="true"
              data-bp-speaker-btn="true"
              aria-pressed={speakerOutputMode !== 'muted'}
              data-lk-enabled={speakerOutputMode !== 'muted' ? 'true' : 'false'}
              onClick={onToggleSpeakerMute}
              className={`lk-button !rounded-l-none !rounded-r-lg !border-l !border-slate-600/80 flex items-center justify-center cursor-pointer shrink-0 ${
                speakerOutputMode === 'muted'
                  ? '!bg-red-500/20 hover:!bg-red-500/30 !text-red-300 !border !border-red-500/60'
                  : ''
              }`}
              data-bp-tip={
                speakerOutputMode === 'muted'
                  ? 'Unmute Speaker'
                  : speakerOutputMode === 'headphones'
                  ? 'Mute Speaker (Headphones)'
                  : speakerOutputMode === 'earpiece'
                  ? 'Mute Speaker (Device)'
                  : 'Mute Speaker'
              }
              aria-label={speakerOutputMode === 'muted' ? 'Unmute call speaker' : 'Mute call speaker'}
            >
              {renderSpeakerModeIcon(speakerOutputMode, 'w-3.5 h-3.5 shrink-0')}
            </button>
          </>,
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
            cameraOrientation={cameraOrientation}
            onSelectCameraOrientation={onSelectCameraOrientation}
          />,
          camGroupTarget
        )}

      {controlBarTarget &&
        createPortal(
          <div className="contents" data-bp-bottom-leave="true">
            {!micGroupTarget && onToggleMic && (
              <div className="inline-flex items-center shrink-0">
                <button
                  type="button"
                  data-bp-icon-btn="true"
                  onClick={onToggleMic}
                  className={`lk-button !border !rounded-l-lg !rounded-r-none flex items-center justify-center cursor-pointer shrink-0 ${
                    isMuted
                      ? '!bg-red-500/20 hover:!bg-red-500/30 !text-red-300 !border-red-500/60'
                      : '!bg-slate-800 hover:!bg-slate-700 !text-white !border-slate-600'
                  }`}
                  data-bp-tip={isMuted ? 'Unmute Mic' : 'Mute Mic'}
                  aria-label={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                >
                  {isMuted ? <MicOff className="w-3.5 h-3.5 shrink-0" /> : <Mic className="w-3.5 h-3.5 shrink-0" />}
                </button>
                <StandardizedPresetDropdown
                  kind="mic"
                  middleSegment={true}
                  selectedId={selectedAudioProfile}
                  isOpen={openDeviceMenu === 'mic'}
                  onToggle={() => onToggleDeviceMenu('mic')}
                  onSelect={(id) => onSelectAudioProfile(id as UnifiedAudioProfile)}
                  onClose={onCloseDeviceMenu}
                />
                <button
                  type="button"
                  data-bp-icon-btn="true"
                  data-bp-speaker-btn="true"
                  aria-pressed={speakerOutputMode !== 'muted'}
                  data-lk-enabled={speakerOutputMode !== 'muted' ? 'true' : 'false'}
                  onClick={onToggleSpeakerMute}
                  className={`lk-button !border !border-l-0 !rounded-l-none !rounded-r-lg flex items-center justify-center cursor-pointer shrink-0 ${
                    speakerOutputMode === 'muted'
                      ? '!bg-red-500/20 hover:!bg-red-500/30 !text-red-300 !border-red-500/60'
                      : '!bg-slate-700 hover:!bg-slate-600 !text-white !border-slate-500'
                  }`}
                  data-bp-tip={
                    speakerOutputMode === 'muted'
                      ? 'Unmute Speaker'
                      : speakerOutputMode === 'headphones'
                      ? 'Mute Speaker (Headphones)'
                      : speakerOutputMode === 'earpiece'
                      ? 'Mute Speaker (Device)'
                      : 'Mute Speaker'
                  }
                  aria-label={speakerOutputMode === 'muted' ? 'Unmute call speaker' : 'Mute call speaker'}
                >
                  {renderSpeakerModeIcon(speakerOutputMode, 'w-3.5 h-3.5 shrink-0')}
                </button>
              </div>
            )}

            {!camGroupTarget && onToggleCamera && (
              <div className="inline-flex items-center shrink-0">
                <button
                  type="button"
                  data-bp-icon-btn="true"
                  onClick={onToggleCamera}
                  className={`lk-button !border !rounded-l-lg !rounded-r-none flex items-center justify-center cursor-pointer shrink-0 ${
                    isVideoOff
                      ? '!bg-red-500/20 hover:!bg-red-500/30 !text-red-300 !border-red-500/60'
                      : '!bg-slate-800 hover:!bg-slate-700 !text-white !border-slate-600'
                  }`}
                  data-bp-tip={isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
                  aria-label={isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
                >
                  {isVideoOff ? <VideoOff className="w-3.5 h-3.5 shrink-0" /> : <Video className="w-3.5 h-3.5 shrink-0" />}
                </button>
                <StandardizedPresetDropdown
                  kind="camera"
                  selectedId={selectedCameraPreset}
                  isOpen={openDeviceMenu === 'camera'}
                  onToggle={() => onToggleDeviceMenu('camera')}
                  onSelect={(id) => onSelectCameraPreset(id as CameraPreset)}
                  onClose={onCloseDeviceMenu}
                  cameraOrientation={cameraOrientation}
                  onSelectCameraOrientation={onSelectCameraOrientation}
                />
              </div>
            )}

            {canShareScreen && onToggleScreenShare && (
              <button
                type="button"
                data-bp-icon-btn="true"
                onClick={onToggleScreenShare}
                className={`lk-button !border !rounded-lg flex items-center justify-center cursor-pointer shrink-0 ${
                  isScreenSharing
                    ? '!bg-indigo-600 hover:!bg-indigo-500 !text-white !border-indigo-500'
                    : '!bg-slate-800 hover:!bg-slate-700 !text-white !border-slate-600'
                }`}
                data-bp-tip={isScreenSharing ? 'Stop Share' : 'Share Screen'}
                aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}

            <ReactionAndHandControl
              variant="lk-bottom"
              handRaised={handRaised}
              isOpen={openDeviceMenu === 'reactions'}
              onToggleOpen={() => onToggleDeviceMenu('reactions')}
              onClose={onCloseDeviceMenu}
              onToggleRaiseHand={onToggleRaiseHand}
              onSendReaction={onSendReaction}
            />

            <button
              type="button"
              data-bp-icon-btn="true"
              onClick={canEndCallForEveryone ? onOpenExitMenu : onLeave}
              className="lk-button !bg-red-600 hover:!bg-red-500 !text-white !border !border-red-500 !rounded-lg flex items-center justify-center cursor-pointer shrink-0"
              data-bp-tip={canEndCallForEveryone ? 'Leave or End Call' : 'Leave Call'}
              aria-label={canEndCallForEveryone ? 'Leave or end call' : 'Leave call'}
            >
              <PhoneOff className="w-3.5 h-3.5 shrink-0" />
            </button>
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
  cameraOrientation?: CameraOrientation;
}

/**
 * Real-time reactive participants drawer for the LiveKit Cloud room.
 * Displays all active participants, dynamically updating as people join and leave,
 * showing speaking state, raised hands, mic/cam statuses, and role tags.
 */
const matchesModeratorEntry = (
  moderators: RoomModeratorEntry[],
  ...candidateIds: Array<string | undefined | null>
): boolean => {
  if (!moderators.length) return false;
  const cleanedCandidates = candidateIds
    .filter((v): v is string => Boolean(v && String(v).trim()))
    .map((v) => String(v).trim());
  if (!cleanedCandidates.length) return false;
  const stripKey = (val: string) =>
    val.replace(/\s+-\s+[a-z0-9]{4,9}$/i, '').trim().toLowerCase();
  return moderators.some((mod) => {
    const modIdLower = mod.id.toLowerCase();
    const modUserLower = (mod.userId || '').toLowerCase();
    const modStripped = stripKey(mod.id);
    return cleanedCandidates.some((cand) => {
      const candLower = cand.toLowerCase();
      const candStripped = stripKey(cand);
      return (
        candLower === modIdLower ||
        (Boolean(modUserLower) && candLower === modUserLower) ||
        (Boolean(modStripped) && Boolean(candStripped) && modStripped === candStripped)
      );
    });
  });
};

const enforceLiveKitLocalMicMuted = async (room: Room): Promise<void> => {
  try {
    await room.localParticipant.setMicrophoneEnabled(false);
  } catch {
    /* continue to hard-silence all local mic tracks */
  }
  const micPubs = Array.from(room.localParticipant.audioTrackPublications.values()).filter(
    (pub) => pub.source !== Track.Source.ScreenShareAudio
  );
  for (const pub of micPubs) {
    try {
      if (pub.track?.mediaStreamTrack) {
        pub.track.mediaStreamTrack.enabled = false;
      }
      if (!pub.isMuted) {
        await pub.mute();
      }
      if (pub.track) {
        try {
          pub.track.mediaStreamTrack?.stop();
        } catch {
          /* ignore */
        }
        await room.localParticipant.unpublishTrack(pub.track, true);
      }
    } catch {
      /* ignore individual track errors */
    }
  }
};

const LiveKitParticipantsPanel: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  effectiveRole: string;
  syncedProfiles: Record<string, LiveKitSyncedProfile>;
  localDisplayName: string;
  localHandRaised?: boolean;
  localHandRaisedAt?: number | null;
  handRaisedMap?: Record<string, boolean>;
  handRaisedOrderMap?: Record<string, number>;
  isEventCall?: boolean;
  canManageParticipants?: boolean;
  canAssignModerators?: boolean;
  canManageScreenShare?: boolean;
  canManageRecording?: boolean;
  recordingPermissionMode?: 'none' | 'moderators' | 'all';
  pendingRecordingRequests?: Array<{
    identity: string;
    userId?: string;
    displayName: string;
    role?: string;
    isModerator?: boolean;
    requestedAt: number;
  }>;
  isLocalModerator?: boolean;
  moderators?: RoomModeratorEntry[];
  maxModerators?: number;
  authorizedScreenSharers?: string[];
  waitingParticipants?: EventWaitingParticipant[];
  onAcceptWaitingUser?: (userId: string) => Promise<void> | void;
  onRejectWaitingUser?: (userId: string) => Promise<void> | void;
  onAcceptAllWaiting?: () => Promise<void> | void;
  onToggleScreenShareAuth?: (identity: string, allow: boolean) => void;
  onChangeRecordingPermissionMode?: (mode: 'none' | 'moderators' | 'all') => void;
  onDeclineRecordingRequest?: (identity: string) => void;
  onToggleModerator?: (identity: string, displayName: string, grant: boolean) => void;
  onMuteParticipant?: (identity: string) => void;
  onVideoOffParticipant?: (identity: string) => void;
  onMuteAllParticipants?: () => void;
  onVideoOffAllParticipants?: () => void;
  onLowerParticipantHand?: (identity: string) => void;
  onLowerAllHands?: () => void;
  onLowerLocalHand?: () => void;
  onOpenCallIn?: () => void;
}> = ({
  isOpen,
  onClose,
  effectiveRole,
  syncedProfiles,
  localDisplayName,
  localHandRaised = false,
  localHandRaisedAt = null,
  handRaisedMap = {},
  handRaisedOrderMap = {},
  isEventCall = false,
  canManageParticipants = false,
  canAssignModerators = false,
  canManageScreenShare = false,
  canManageRecording = false,
  recordingPermissionMode = 'none',
  pendingRecordingRequests = [],
  isLocalModerator = false,
  moderators = [],
  maxModerators = MAX_LIVE_MODERATORS,
  authorizedScreenSharers = [],
  waitingParticipants = [],
  onAcceptWaitingUser,
  onRejectWaitingUser,
  onAcceptAllWaiting,
  onToggleScreenShareAuth,
  onChangeRecordingPermissionMode,
  onDeclineRecordingRequest,
  onToggleModerator,
  onMuteParticipant,
  onVideoOffParticipant,
  onMuteAllParticipants,
  onVideoOffAllParticipants,
  onLowerParticipantHand,
  onLowerAllHands,
  onLowerLocalHand,
  onOpenCallIn,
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
      const aHand = a.isLocal ? localHandRaised : Boolean(handRaisedMap[a.identity]);
      const bHand = b.isLocal ? localHandRaised : Boolean(handRaisedMap[b.identity]);
      if (aHand !== bHand) return aHand ? -1 : 1;
      if (aHand && bHand) {
        const aAt = a.isLocal ? (localHandRaisedAt ?? Number.MAX_SAFE_INTEGER) : (handRaisedOrderMap[a.identity] ?? Number.MAX_SAFE_INTEGER);
        const bAt = b.isLocal ? (localHandRaisedAt ?? Number.MAX_SAFE_INTEGER) : (handRaisedOrderMap[b.identity] ?? Number.MAX_SAFE_INTEGER);
        if (aAt !== bAt) return aAt - bAt;
      }
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      if (a.isSpeaking !== b.isSpeaking) return a.isSpeaking ? -1 : 1;
      if (a.isMicrophoneEnabled !== b.isMicrophoneEnabled) return a.isMicrophoneEnabled ? -1 : 1;
      if (a.isCameraEnabled !== b.isCameraEnabled) return a.isCameraEnabled ? -1 : 1;
      return 0;
    });
  }, [
    isOpen,
    participants,
    searchQuery,
    syncedProfiles,
    localHandRaised,
    localHandRaisedAt,
    handRaisedMap,
    handRaisedOrderMap,
  ]);

  if (!isOpen) return null;

  const remoteCount = Math.max(0, participants.length - 1);
  const raisedHandsCount = participants.reduce((acc, p) => {
    const raised = p.isLocal ? localHandRaised : Boolean(handRaisedMap[p.identity]);
    return acc + (raised ? 1 : 0);
  }, 0);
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
        <div className="flex items-center gap-1.5">
          {canManageParticipants && onOpenCallIn && (
            <button
              type="button"
              onClick={onOpenCallIn}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              title="Call in a user to this live call"
            >
              <PhoneOutgoing className="w-3 h-3" />
              <span>Call In</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close participants"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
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

      {/* Pending Recording Requests (Host Only) */}
      {canManageRecording && pendingRecordingRequests.length > 0 && (
        <div className="p-3 border-b border-slate-800 bg-rose-950/25 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5">
              <Circle className="w-2.5 h-2.5 fill-rose-500 text-rose-500 animate-pulse" />
              Recording Requests ({pendingRecordingRequests.length})
            </span>
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {pendingRecordingRequests.map((req) => {
              const reqIsMod =
                Boolean(req.isModerator) ||
                matchesModeratorEntry(moderators, req.identity, req.userId, req.displayName);
              return (
                <div
                  key={req.identity}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate text-[11px]">{req.displayName}</p>
                    <p className="text-[9px] text-rose-300/90 truncate">
                      {reqIsMod ? 'Moderator · wants to record' : 'Wants to record'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onChangeRecordingPermissionMode && reqIsMod && (
                      <button
                        type="button"
                        onClick={() => onChangeRecordingPermissionMode('moderators')}
                        className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Moderators
                      </button>
                    )}
                    {onChangeRecordingPermissionMode && (
                      <button
                        type="button"
                        onClick={() => onChangeRecordingPermissionMode('all')}
                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Allow All
                      </button>
                    )}
                    {onDeclineRecordingRequest && (
                      <button
                        type="button"
                        onClick={() => onDeclineRecordingRequest(req.identity)}
                        className="px-1.5 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-bold cursor-pointer"
                        title="Decline"
                      >
                        &times;
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {canManageRecording && onChangeRecordingPermissionMode && (
        <div className="px-3 py-2.5 border-b border-slate-800 bg-slate-950/50 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <Lock
                className={`w-3.5 h-3.5 shrink-0 ${
                  recordingPermissionMode === 'all'
                    ? 'text-emerald-400'
                    : recordingPermissionMode === 'moderators'
                    ? 'text-sky-400'
                    : 'text-amber-400'
                }`}
              />
              <span>Recording Permission</span>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
            {(
              [
                { id: 'none', label: 'None' },
                { id: 'moderators', label: 'Moderators' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeRecordingPermissionMode(opt.id)}
                className={`py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                  recordingPermissionMode === opt.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {canManageParticipants && remoteCount > 0 && (
        <div className="px-3 py-2.5 border-b border-slate-800 bg-slate-950/70 space-y-2">
          <div className="flex items-center gap-2">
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
          {raisedHandsCount > 0 && onLowerAllHands && (
            <button
              type="button"
              onClick={onLowerAllHands}
              className="w-full px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
              title="Lower all raised hands"
            >
              <Hand className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span>Lower All Hands ({raisedHandsCount})</span>
            </button>
          )}
          {canAssignModerators && (
            <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
              <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                <ShieldCheck className="w-3 h-3" />
                <span>Moderators: {moderators.length}/{maxModerators}</span>
              </span>
              <span>Tap shield on a participant</span>
            </div>
          )}
        </div>
      )}

      {!canManageParticipants && raisedHandsCount > 0 && (
        <div className="px-3 py-2 border-b border-slate-800 bg-amber-950/20 flex items-center justify-between text-[11px] text-amber-200 font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <Hand className="w-3.5 h-3.5 text-amber-400" />
            <span>Raised Hands ({raisedHandsCount})</span>
          </span>
          <span className="text-[10px] text-amber-300/80">Pinned to top</span>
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
          const isParticipantMod =
            !isLead &&
            (p.isLocal ? isLocalModerator : matchesModeratorEntry(moderators, p.identity, p.name));
          const canMuteThisParticipant =
            canManageParticipants && !p.isLocal && (canAssignModerators || !isLead);
          const moderatorLimitReached = !isParticipantMod && moderators.length >= maxModerators;
          const isHandRaised = p.isLocal ? localHandRaised : Boolean(handRaisedMap[p.identity]);
          const isSpeakingNow = Boolean(p.isSpeaking);

          return (
            <div
              key={p.sid || p.identity}
              className={`relative overflow-hidden p-2.5 rounded-xl border flex items-center justify-between transition ${
                isSpeakingNow
                  ? 'bg-slate-950/80 border-[#04a4ec] ring-1 ring-[#04a4ec]/60 shadow-[0_0_14px_rgba(4,164,236,0.28)]'
                  : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
              }`}
            >
              {isSpeakingNow && (
                <div className="bp-speaking-right-bar absolute right-1 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] pointer-events-none" />
              )}
              <div className="flex items-center space-x-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 relative ${
                    isSpeaker
                      ? 'bg-purple-600 text-white shadow-xs'
                      : isLead
                      ? 'bg-blue-600 text-white shadow-xs'
                      : isParticipantMod
                      ? 'bg-sky-600 text-white shadow-xs'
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

                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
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
                    {isParticipantMod && (
                      <span className="px-1.5 py-0.2 bg-sky-500/20 text-sky-300 border border-sky-500/40 rounded text-[9px] font-bold inline-flex items-center gap-0.5">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        <span>Moderator</span>
                      </span>
                    )}
                    {!participantHasDefaultShare && isAuthorizedSharer && (
                      <span className="px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded text-[9px] font-bold">
                        Presenter
                      </span>
                    )}
                    {isHandRaised && (
                      <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded text-[9px] font-extrabold inline-flex items-center gap-0.5">
                        <Hand className="w-2.5 h-2.5" />
                        <span>Hand</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-1 shrink-0">
                {isHandRaised && (p.isLocal ? Boolean(onLowerLocalHand) : canManageParticipants && Boolean(onLowerParticipantHand)) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (p.isLocal) {
                        onLowerLocalHand?.();
                      } else {
                        onLowerParticipantHand?.(p.identity);
                      }
                    }}
                    title={p.isLocal ? 'Lower your hand' : `Lower ${nameToDisplay}'s hand`}
                    className="px-1.5 py-1 rounded-lg border bg-amber-500/20 hover:bg-rose-500/20 border-amber-400/50 hover:border-rose-500/50 text-amber-300 hover:text-rose-300 text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Hand className="w-3 h-3 shrink-0" />
                    <span>Lower</span>
                  </button>
                )}
                {canMuteThisParticipant ? (
                  <>
                    {canAssignModerators && !isLead && onToggleModerator && (
                      <button
                        type="button"
                        onClick={() => onToggleModerator(p.identity, nameToDisplay, !isParticipantMod)}
                        disabled={moderatorLimitReached}
                        title={
                          isParticipantMod
                            ? `Remove Moderator access from ${nameToDisplay}`
                            : moderatorLimitReached
                            ? `Maximum ${maxModerators} moderators reached`
                            : `Make ${nameToDisplay} a Moderator (waiting room + mute/video controls)`
                        }
                        className={`p-1.5 rounded-lg border transition ${
                          isParticipantMod
                            ? 'bg-sky-500/25 hover:bg-red-500/20 border-sky-400/60 hover:border-red-500/40 text-sky-300 hover:text-red-300 cursor-pointer'
                            : moderatorLimitReached
                            ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                            : 'bg-slate-900 hover:bg-sky-500/20 border-slate-800 hover:border-sky-500/40 text-slate-400 hover:text-sky-300 cursor-pointer'
                        }`}
                      >
                        {isParticipantMod ? <ShieldCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    {canManageScreenShare && !participantHasDefaultShare && onToggleScreenShareAuth && (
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
 * Floating Raised Hands indicator inside LiveKit Cloud so all users see raised hands immediately.
 */
const LiveKitRaisedHandsOverlay: React.FC<{
  localHandRaised: boolean;
  localDisplayName: string;
  handRaisedMap: Record<string, boolean>;
  syncedProfiles: Record<string, LiveKitSyncedProfile>;
}> = ({ localHandRaised, localDisplayName, handRaisedMap, syncedProfiles }) => {
  const room = useRoomContext();
  const names: string[] = [];

  if (localHandRaised) {
    names.push(`${localDisplayName} (You)`);
  }

  for (const [identity, raised] of Object.entries(handRaisedMap)) {
    if (!raised) continue;
    const remote = room?.remoteParticipants.get(identity);
    let metadata: LiveKitSyncedProfile = {};
    if (remote?.metadata) {
      try {
        metadata = JSON.parse(remote.metadata);
      } catch {
        /* ignore */
      }
    }
    const synced = syncedProfiles[identity];
    names.push(
      synced?.displayName ||
        metadata.displayName ||
        stripParticipantIdentitySuffix(remote?.name || remote?.identity || identity || 'Participant') ||
        'Participant'
    );
  }

  if (names.length === 0) return null;

  return (
    <div className="absolute top-3 left-3 z-30 pointer-events-none max-w-[75vw] sm:max-w-sm">
      <div className="bg-amber-500 text-slate-950 font-extrabold text-xs px-3 py-1.5 rounded-xl flex items-center space-x-1.5 shadow-lg border border-amber-300">
        <Hand className="w-4 h-4 shrink-0" />
        <span className="truncate">
          {names.length === 1
            ? `${names[0]} raised hand`
            : `${names.length} Hands Raised: ${names.join(', ')}`}
        </span>
      </div>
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

  const inviteModalContent = (
    <div className="fixed inset-0 z-[10000] bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl sm:rounded-3xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 animate-in zoom-in-95 duration-200 text-left">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-start space-x-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-white text-sm sm:text-base break-words">
                Invite to &ldquo;{sessionTitle}&rdquo;
              </h3>
              <p className="text-xs text-slate-400 leading-snug mt-0.5">
                {canInviteSpeakers
                  ? 'Share an attendee or guest speaker invite link for this session.'
                  : 'Share the attendee invite link so others can sign up or sign in to join.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 1. Host-Only Guest Teacher / Guest Speaker Short Link */}
        {canInviteSpeakers && (
          <div className="space-y-2.5 p-3.5 bg-purple-950/30 rounded-2xl border border-purple-900/60 overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-purple-200">
                {isEventCall ? 'Guest Speaker Invite Link' : 'Guest Teacher / Speaker Link'}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={speakerJoinUrl}
                className="min-w-0 w-full sm:flex-1 bg-slate-900 border border-purple-800 rounded-xl px-3 py-2 text-xs font-mono font-bold text-purple-200 outline-none"
              />
              <button
                type="button"
                onClick={onCopySpeaker}
                className="w-full sm:w-auto px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 shrink-0 cursor-pointer"
              >
                {copiedSpeakerUrl ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSpeakerUrl ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Attendee Invite Short Link */}
        <div className="space-y-2.5 p-3.5 bg-slate-950/80 rounded-2xl border border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center">
              <Users className="w-3.5 h-3.5 mr-1.5 text-blue-400 shrink-0" />
              Attendee Invite Link
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            Invited attendees sign up or sign in as a Student or Instructor on the event link to join.
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              type="text"
              readOnly
              value={attendeeJoinUrl}
              className="min-w-0 w-full sm:flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-300 outline-none"
            />
            <button
              type="button"
              onClick={onCopyAttendee}
              className="w-full sm:w-auto px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 shrink-0 cursor-pointer"
            >
              {copiedAttendeeUrl ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAttendeeUrl ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>

        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(inviteModalContent, document.body)
    : inviteModalContent;
};

/**
 * Unlocks remote WebRTC audio playback inside mobile & strict-autoplay browsers.
 * Automatically calls `room.startAudio()` on any touch/pointer/key gesture and shows
 * a prominent tap-to-enable audio banner whenever `canPlaybackAudio` is blocked.
 */
const isHostModeratorMediaOffNotice = (msg: string | null): boolean => {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return (
    (lower.startsWith('the host ') || lower.startsWith('a moderator ')) &&
    (lower.includes('muted your microphone') || lower.includes('turned off your camera'))
  );
};

const MobileAudioPlaybackGuard: React.FC<{
  mediaWarning: string | null;
  onDismissMediaWarning: () => void;
  isEventCall?: boolean;
  callAudioMuted?: boolean;
  callAudioVolume?: number;
}> = ({
  mediaWarning,
  onDismissMediaWarning,
  isEventCall = false,
  callAudioMuted = false,
  callAudioVolume = 1,
}) => {
  const room = useRoomContext();
  const { canPlayAudio, startAudio } = useAudioPlayback(room);
  const [unlocking, setUnlocking] = useState(false);
  const callAudioMutedRef = useRef(callAudioMuted);
  const callAudioVolumeRef = useRef(callAudioVolume);
  useEffect(() => {
    callAudioMutedRef.current = callAudioMuted;
    callAudioVolumeRef.current = callAudioVolume;
  }, [callAudioMuted, callAudioVolume]);

  const handleUnlockAudio = useCallback(async () => {
    setUnlocking(true);
    try {
      await startAudio();
      // Also resume any unmuted <audio> elements created by LiveKit in this room
      if (typeof document !== 'undefined') {
        const isMuted = callAudioMutedRef.current;
        const vol = isMuted ? 0 : callAudioVolumeRef.current;
        document.querySelectorAll('audio').forEach((el) => {
          try {
            el.muted = isMuted;
            el.volume = vol;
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
        const isMuted = callAudioMutedRef.current;
        const vol = isMuted ? 0 : callAudioVolumeRef.current;
        document.querySelectorAll('audio').forEach((el) => {
          el.muted = isMuted;
          el.volume = vol;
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
      if (res.ok && res.stream) {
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
  const isHostModNotice = isHostModeratorMediaOffNotice(mediaWarning);
  const isPermissionOrDeviceIssue =
    lowerWarning.includes('permission') ||
    lowerWarning.includes('blocked') ||
    lowerWarning.includes('allow mic') ||
    lowerWarning.includes('allow camera') ||
    lowerWarning.includes('listen-only') ||
    lowerWarning.includes('not detected') ||
    lowerWarning.includes('denied');
  const showMicAllowBtn =
    !isHostModNotice &&
    isPermissionOrDeviceIssue &&
    (lowerWarning.includes('microphone') || lowerWarning.includes('mic'));
  const showCamAllowBtn =
    !isHostModNotice && isPermissionOrDeviceIssue && lowerWarning.includes('camera');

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
const LARGE_CALL_RESERVE_THRESHOLD = 30;

const LiveKitRoomController: React.FC<{
  initialAudioEnabled: boolean;
  initialVideoEnabled: boolean;
  serverParticipantHintCount?: number;
  isMutedRef: React.MutableRefObject<boolean>;
  speakerOutputModeRef: React.MutableRefObject<SpeakerOutputMode>;
  preCapturedAudioTrackRef: React.MutableRefObject<LocalAudioTrack | null>;
  preCapturedVideoTrackRef: React.MutableRefObject<LocalVideoTrack | null>;
  preCaptureAudioPromiseRef: React.MutableRefObject<Promise<LocalAudioTrack | null> | null>;
  preCaptureVideoPromiseRef: React.MutableRefObject<Promise<LocalVideoTrack | null> | null>;
  disconnectRef: React.MutableRefObject<(() => void) | null>;
  localProfile: LiveKitSyncedProfile;
  localHandRaised: boolean;
  canManageParticipants: boolean;
  canAssignModerators: boolean;
  isOriginalHost?: boolean;
  roomModerators: RoomModeratorEntry[];
  isSpeakerRole: boolean;
  canShareScreen: boolean;
  authorizedScreenSharers: string[];
  recordingPermissionMode: 'none' | 'moderators' | 'all';
  onProfileReceived: (identity: string, profile: LiveKitSyncedProfile) => void;
  onProfilesBatchReceived?: (profiles: Record<string, LiveKitSyncedProfile>) => void;
  onHostPresenceChange?: (present: boolean) => void;
  onBreakoutStateReceived?: (state: unknown) => void;
  onBreakoutBroadcastReceived?: (broadcast: unknown) => void;
  onBreakoutRoomsDeletedReceived?: () => void;
  onHandStateReceived?: (identity: string, raised: boolean) => void;
  onLowerHandCommandReceived?: (payload: {
    targetIdentity: string | null;
    applyToAll: boolean;
    actorLabel: string;
    isTargetMe: boolean;
  }) => void;
  onParticipantLeft?: (identity: string) => void;
  onScreenShareAuthReceived?: (payload: {
    authorizedIds?: string[];
    targetIdentity?: string | null;
    allowed?: boolean;
  }) => void;
  onRecordingAuthReceived?: (payload: {
    mode?: 'none' | 'moderators' | 'all';
    declinedIdentity?: string | null;
  }) => void;
  onRecordingRequestReceived?: (req: {
    identity: string;
    userId?: string;
    displayName: string;
    role?: string;
    isModerator?: boolean;
    requestedAt: number;
  }) => void;
  onModeratorsReceived?: (moderators: RoomModeratorEntry[]) => void;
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
  onReactionReceived?: (reaction: { id: string; emoji: string; senderName: string }) => void;
  onConnectionQualityChanged?: (quality: ConnectionQuality) => void;
  onReconnectingStateChange?: (isReconnecting: boolean) => void;
  audioOnlyMode?: boolean;
  videoQualityPreference?: VideoQualityPreference;
  onRoomEndedSignal: () => void;
  onMediaWarning: (warning: string) => void;
  onLocalMediaStateChange?: (state: { isMuted: boolean; isVideoOff: boolean; isScreenSharing?: boolean }) => void;
}> = ({
  initialAudioEnabled,
  initialVideoEnabled,
  serverParticipantHintCount = 1,
  isMutedRef,
  speakerOutputModeRef,
  preCapturedAudioTrackRef,
  preCapturedVideoTrackRef,
  preCaptureAudioPromiseRef,
  preCaptureVideoPromiseRef,
  disconnectRef,
  localProfile,
  localHandRaised,
  canManageParticipants,
  canAssignModerators,
  isOriginalHost = canAssignModerators,
  roomModerators,
  isSpeakerRole,
  canShareScreen,
  authorizedScreenSharers,
  recordingPermissionMode,
  onProfileReceived,
  onProfilesBatchReceived,
  onHostPresenceChange,
  onBreakoutStateReceived,
  onBreakoutBroadcastReceived,
  onBreakoutRoomsDeletedReceived,
  onHandStateReceived,
  onLowerHandCommandReceived,
  onParticipantLeft,
  onScreenShareAuthReceived,
  onRecordingAuthReceived,
  onRecordingRequestReceived,
  onModeratorsReceived,
  onCaptionReceived,
  onChatReceived,
  onReactionReceived,
  onConnectionQualityChanged,
  onReconnectingStateChange,
  audioOnlyMode = false,
  videoQualityPreference = 'auto',
  onRoomEndedSignal,
  onMediaWarning,
  onLocalMediaStateChange,
}) => {
  const room = useRoomContext();
  const hasPublishedAudioRef = useRef(false);
  const hasPublishedVideoRef = useRef(false);
  const isPublishingInitialRef = useRef(false);
  const hasAppliedLargeCallReserveRef = useRef(false);
  const lastSyncedMetaPayloadRef = useRef<string>('');
  const onProfileReceivedRef = useRef(onProfileReceived);
  const onProfilesBatchReceivedRef = useRef(onProfilesBatchReceived);
  const onHostPresenceChangeRef = useRef(onHostPresenceChange);
  const onBreakoutStateReceivedRef = useRef(onBreakoutStateReceived);
  const onBreakoutBroadcastReceivedRef = useRef(onBreakoutBroadcastReceived);
  const onBreakoutRoomsDeletedReceivedRef = useRef(onBreakoutRoomsDeletedReceived);
  const onHandStateReceivedRef = useRef(onHandStateReceived);
  const onLowerHandCommandReceivedRef = useRef(onLowerHandCommandReceived);
  const onParticipantLeftRef = useRef(onParticipantLeft);
  const onScreenShareAuthReceivedRef = useRef(onScreenShareAuthReceived);
  const onRecordingAuthReceivedRef = useRef(onRecordingAuthReceived);
  const onRecordingRequestReceivedRef = useRef(onRecordingRequestReceived);
  const onModeratorsReceivedRef = useRef(onModeratorsReceived);
  const onCaptionReceivedRef = useRef(onCaptionReceived);
  const onChatReceivedRef = useRef(onChatReceived);
  const onReactionReceivedRef = useRef(onReactionReceived);
  const onConnectionQualityChangedRef = useRef(onConnectionQualityChanged);
  const onReconnectingStateChangeRef = useRef(onReconnectingStateChange);
  const audioOnlyModeRef = useRef(audioOnlyMode);
  const videoQualityPreferenceRef = useRef<VideoQualityPreference>(videoQualityPreference);
  const onRoomEndedSignalRef = useRef(onRoomEndedSignal);
  const onMediaWarningRef = useRef(onMediaWarning);
  const onLocalMediaStateChangeRef = useRef(onLocalMediaStateChange);
  const localProfileRef = useRef(localProfile);
  const localHandRaisedRef = useRef(localHandRaised);
  const canManageParticipantsRef = useRef(canManageParticipants);
  const canAssignModeratorsRef = useRef(canAssignModerators);
  const isOriginalHostRef = useRef(isOriginalHost);
  const roomModeratorsRef = useRef(roomModerators);
  const isSpeakerRoleRef = useRef(isSpeakerRole);
  const canShareScreenRef = useRef(canShareScreen);
  const authorizedScreenSharersRef = useRef(authorizedScreenSharers);
  const recordingPermissionModeRef = useRef(recordingPermissionMode);
  const serverParticipantHintCountRef = useRef(serverParticipantHintCount);

  useEffect(() => {
    onProfileReceivedRef.current = onProfileReceived;
    onProfilesBatchReceivedRef.current = onProfilesBatchReceived;
    onHostPresenceChangeRef.current = onHostPresenceChange;
    onBreakoutStateReceivedRef.current = onBreakoutStateReceived;
    onBreakoutBroadcastReceivedRef.current = onBreakoutBroadcastReceived;
    onBreakoutRoomsDeletedReceivedRef.current = onBreakoutRoomsDeletedReceived;
    onHandStateReceivedRef.current = onHandStateReceived;
    onLowerHandCommandReceivedRef.current = onLowerHandCommandReceived;
    onParticipantLeftRef.current = onParticipantLeft;
    onScreenShareAuthReceivedRef.current = onScreenShareAuthReceived;
    onRecordingAuthReceivedRef.current = onRecordingAuthReceived;
    onRecordingRequestReceivedRef.current = onRecordingRequestReceived;
    onModeratorsReceivedRef.current = onModeratorsReceived;
    onCaptionReceivedRef.current = onCaptionReceived;
    onChatReceivedRef.current = onChatReceived;
    onReactionReceivedRef.current = onReactionReceived;
    onConnectionQualityChangedRef.current = onConnectionQualityChanged;
    onReconnectingStateChangeRef.current = onReconnectingStateChange;
    audioOnlyModeRef.current = audioOnlyMode;
    videoQualityPreferenceRef.current = videoQualityPreference;
    onRoomEndedSignalRef.current = onRoomEndedSignal;
    onMediaWarningRef.current = onMediaWarning;
    onLocalMediaStateChangeRef.current = onLocalMediaStateChange;
    localProfileRef.current = localProfile;
    localHandRaisedRef.current = localHandRaised;
    canManageParticipantsRef.current = canManageParticipants;
    canAssignModeratorsRef.current = canAssignModerators;
    isOriginalHostRef.current = isOriginalHost;
    roomModeratorsRef.current = roomModerators;
    isSpeakerRoleRef.current = isSpeakerRole;
    canShareScreenRef.current = canShareScreen;
    authorizedScreenSharersRef.current = authorizedScreenSharers;
    recordingPermissionModeRef.current = recordingPermissionMode;
    serverParticipantHintCountRef.current = serverParticipantHintCount;
  }, [
    onProfileReceived,
    onProfilesBatchReceived,
    onHostPresenceChange,
    onBreakoutStateReceived,
    onBreakoutBroadcastReceived,
    onBreakoutRoomsDeletedReceived,
    onHandStateReceived,
    onLowerHandCommandReceived,
    onParticipantLeft,
    onScreenShareAuthReceived,
    onRecordingAuthReceived,
    onRecordingRequestReceived,
    onModeratorsReceived,
    onCaptionReceived,
    onChatReceived,
    onReactionReceived,
    onConnectionQualityChanged,
    onReconnectingStateChange,
    audioOnlyMode,
    videoQualityPreference,
    onRoomEndedSignal,
    onMediaWarning,
    onLocalMediaStateChange,
    localProfile,
    localHandRaised,
    canManageParticipants,
    canAssignModerators,
    isOriginalHost,
    roomModerators,
    isSpeakerRole,
    canShareScreen,
    authorizedScreenSharers,
    recordingPermissionMode,
    serverParticipantHintCount,
  ]);

  // O(1) native LiveKit SFU Participant Attributes sync:
  // Avoids N×N join storms by skipping redundant updates when token-embedded attributes already match,
  // and only transmitting changed attributes (never firing duplicate setAttributes + setMetadata together).
  const pushLocalMetadataToLiveKit = useCallback(
    (force = false) => {
      if (!room || room.state !== ConnectionState.Connected) return;
      const profile = localProfileRef.current;
      const raised = localHandRaisedRef.current;
      const desiredAttributes: Record<string, string> = {
        bp_name: String(profile.displayName || '').slice(0, 80),
        bp_role: String(profile.role || 'student').slice(0, 40),
        bp_speaker: profile.isGuestSpeaker ? '1' : '0',
        bp_guest: profile.isGuest ? '1' : '0',
        bp_orient: profile.cameraOrientation === 'portrait' ? 'portrait' : 'landscape',
        bp_hand: raised ? '1' : '0',
      };
      const existingAttrs = room.localParticipant.attributes || {};
      const changedAttributes: Record<string, string> = {};
      let hasAttrDiff = false;
      for (const [k, v] of Object.entries(desiredAttributes)) {
        // Default hand-raised '0' when token omitted bp_hand does not need an initial broadcast
        if (k === 'bp_hand' && v === '0' && existingAttrs[k] === undefined) continue;
        if (existingAttrs[k] !== v) {
          changedAttributes[k] = v;
          hasAttrDiff = true;
        }
      }
      const metaJson = JSON.stringify({
        displayName: desiredAttributes.bp_name,
        role: desiredAttributes.bp_role,
        isGuestSpeaker: Boolean(profile.isGuestSpeaker),
        isGuest: Boolean(profile.isGuest),
        cameraOrientation: desiredAttributes.bp_orient,
        handRaised: raised,
      });
      if (!force && !hasAttrDiff && lastSyncedMetaPayloadRef.current === metaJson) return;
      if (!hasAttrDiff && room.localParticipant.metadata) {
        lastSyncedMetaPayloadRef.current = metaJson;
        return;
      }
      lastSyncedMetaPayloadRef.current = metaJson;
      try {
        if (typeof room.localParticipant.setAttributes === 'function') {
          if (hasAttrDiff) {
            void room.localParticipant.setAttributes(changedAttributes).catch(() => {});
          }
        } else if (typeof room.localParticipant.setMetadata === 'function') {
          if (room.localParticipant.metadata !== metaJson) {
            void room.localParticipant.setMetadata(metaJson).catch(() => {});
          }
        }
      } catch {
        /* ignore if token lacks canUpdateOwnMetadata */
      }
    },
    [room]
  );

  useEffect(() => {
    if (!room || room.state !== ConnectionState.Connected) return;
    pushLocalMetadataToLiveKit(false);
  }, [room, localProfile, localHandRaised, pushLocalMetadataToLiveKit]);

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
      const speakerMode = speakerOutputModeRef.current;
      const speakerMuted = speakerMode === 'muted';
      const speakerVol = speakerMuted ? 0 : speakerMode === 'earpiece' ? 0.45 : 1;
      room.startAudio().catch(() => {});
      if (typeof document !== 'undefined') {
        document.querySelectorAll('audio').forEach((el) => {
          try {
            el.muted = speakerMuted;
            el.volume = speakerVol;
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

    const scheduledTimers = new Set<number>();
    let pendingProfileUpdates: Record<string, LiveKitSyncedProfile> = {};
    let profileFlushTimer: number | null = null;
    let hostPresenceTimer: number | null = null;
    let lastReportedHostPresence: boolean | null = null;

    const flushPendingProfiles = () => {
      if (profileFlushTimer !== null) {
        scheduledTimers.delete(profileFlushTimer);
        window.clearTimeout(profileFlushTimer);
        profileFlushTimer = null;
      }
      if (disposed) {
        pendingProfileUpdates = {};
        return;
      }
      const batch = pendingProfileUpdates;
      pendingProfileUpdates = {};
      if (Object.keys(batch).length === 0) return;
      if (onProfilesBatchReceivedRef.current) {
        onProfilesBatchReceivedRef.current(batch);
      } else {
        for (const [id, prof] of Object.entries(batch)) {
          onProfileReceivedRef.current(id, prof);
        }
      }
    };

    const hydrateParticipantFromLiveKit = (participant: Participant) => {
      if (!participant || participant.isLocal || !participant.identity) return;
      const profile = extractLiveKitParticipantProfile(participant);
      pendingProfileUpdates[participant.identity] = profile;
      if (profileFlushTimer === null) {
        const tid = window.setTimeout(() => {
          flushPendingProfiles();
        }, 350);
        profileFlushTimer = tid;
        scheduledTimers.add(tid);
      }
      const handAttr = participant.attributes?.bp_hand;
      if (handAttr === '1' || handAttr === '0') {
        onHandStateReceivedRef.current?.(participant.identity, handAttr === '1');
      } else if (participant.metadata) {
        try {
          const parsed = JSON.parse(participant.metadata) as { handRaised?: boolean };
          if (typeof parsed.handRaised === 'boolean') {
            onHandStateReceivedRef.current?.(participant.identity, parsed.handRaised);
          }
        } catch {
          /* ignore */
        }
      }
    };

    const emitHostPresence = (present: boolean) => {
      if (lastReportedHostPresence === present) return;
      lastReportedHostPresence = present;
      onHostPresenceChangeRef.current?.(present);
    };

    const runHostPresenceScan = () => {
      if (hostPresenceTimer !== null) {
        scheduledTimers.delete(hostPresenceTimer);
        window.clearTimeout(hostPresenceTimer);
        hostPresenceTimer = null;
      }
      if (disposed || room.state !== ConnectionState.Connected) return;
      if (isOriginalHostRef.current) {
        emitHostPresence(true);
        return;
      }
      let hostFound = false;
      for (const remote of room.remoteParticipants.values()) {
        const profile = extractLiveKitParticipantProfile(remote);
        const roleLower = String(profile.role || '').toLowerCase();
        if (HOST_PRIVILEGED_ROLES.has(roleLower)) {
          hostFound = true;
          break;
        }
      }
      emitHostPresence(hostFound);
    };

    const recomputeHostPresenceFromLiveKit = (hintParticipant?: Participant, isDisconnect = false) => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      if (isOriginalHostRef.current) {
        emitHostPresence(true);
        return;
      }
      if (hintParticipant && !hintParticipant.isLocal && !isDisconnect) {
        const roleLower = String(extractLiveKitParticipantProfile(hintParticipant).role || '').toLowerCase();
        if (HOST_PRIVILEGED_ROLES.has(roleLower)) {
          emitHostPresence(true);
          return;
        }
        // If we already know a host is present and a non-host joined/updated, skip O(N) scan
        if (lastReportedHostPresence === true) return;
      }
      if (hostPresenceTimer === null) {
        const tid = window.setTimeout(() => {
          runHostPresenceScan();
        }, 350);
        hostPresenceTimer = tid;
        scheduledTimers.add(tid);
      }
    };

    const hydrateAllRemoteParticipantsBatch = () => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      const batch: Record<string, LiveKitSyncedProfile> = {};
      for (const remote of room.remoteParticipants.values()) {
        if (!remote.identity) continue;
        batch[remote.identity] = extractLiveKitParticipantProfile(remote);
        const handAttr = remote.attributes?.bp_hand;
        if (handAttr === '1') {
          onHandStateReceivedRef.current?.(remote.identity, true);
        }
      }
      if (Object.keys(batch).length > 0) {
        if (onProfilesBatchReceivedRef.current) {
          onProfilesBatchReceivedRef.current(batch);
        } else {
          for (const [id, prof] of Object.entries(batch)) {
            onProfileReceivedRef.current(id, prof);
          }
        }
      }
      runHostPresenceScan();
    };

    const handleRoomMetadataString = (rawMetadata?: string) => {
      if (!rawMetadata) return;
      try {
        const parsed = JSON.parse(rawMetadata) as {
          status?: string;
          ended?: boolean;
          moderators?: RoomModeratorEntry[];
          authorizedScreenSharers?: string[];
          recordingPermissionMode?: 'none' | 'moderators' | 'all';
          breakoutState?: unknown;
        };
        if (parsed.status === 'ended' || parsed.ended === true) {
          onRoomEndedSignalRef.current();
          return;
        }
        if (Array.isArray(parsed.moderators)) {
          onModeratorsReceivedRef.current?.(parsed.moderators);
        }
        if (Array.isArray(parsed.authorizedScreenSharers)) {
          onScreenShareAuthReceivedRef.current?.({ authorizedIds: parsed.authorizedScreenSharers });
        }
        if (
          parsed.recordingPermissionMode === 'none' ||
          parsed.recordingPermissionMode === 'moderators' ||
          parsed.recordingPermissionMode === 'all'
        ) {
          onRecordingAuthReceivedRef.current?.({
            mode: parsed.recordingPermissionMode,
          });
        }
        if (parsed.breakoutState) {
          onBreakoutStateReceivedRef.current?.(parsed.breakoutState);
        }
      } catch {
        /* ignore non-JSON room metadata */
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
        isMutedRef.current ||
        hasPublishedAudioRef.current
      ) {
        if (isMutedRef.current) {
          if (preCapturedAudioTrackRef.current) {
            preCapturedAudioTrackRef.current.stop();
            preCapturedAudioTrackRef.current = null;
          }
          preCaptureAudioPromiseRef.current?.then((t) => t?.stop()).catch(() => {});
          preCaptureAudioPromiseRef.current = null;
        }
        return;
      }
      const existingMic = room.localParticipant.getTrackPublication(Track.Source.Microphone);
      if (room.localParticipant.isMicrophoneEnabled || existingMic) {
        hasPublishedAudioRef.current = true;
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
      if (disposed || room.state !== ConnectionState.Connected || isMutedRef.current) {
        track.stop();
        return;
      }
      track.source = Track.Source.Microphone;
      try {
        await room.localParticipant.publishTrack(track, {
          source: Track.Source.Microphone,
        });
        hasPublishedAudioRef.current = true;
        if (isMutedRef.current) {
          await enforceLiveKitLocalMicMuted(room);
        }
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
      const existingCam = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (room.localParticipant.isCameraEnabled || existingCam) {
        hasPublishedVideoRef.current = true;
        return;
      }

      let track: LocalVideoTrack | null;
      try {
        track = await acquireInitialVideoTrack();
      } catch {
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
        hasPublishedVideoRef.current = true;
      } catch {
        track.stop();
      }
    };

    const applyLargeCallReserveIfNeeded = () => {
      if (disposed || room.state !== ConnectionState.Connected) return;
      const totalParticipants = Math.max(
        room.remoteParticipants.size + 1,
        serverParticipantHintCountRef.current || 1
      );
      if (
        totalParticipants >= LARGE_CALL_RESERVE_THRESHOLD &&
        !canManageParticipantsRef.current &&
        !isSpeakerRoleRef.current &&
        !hasAppliedLargeCallReserveRef.current
      ) {
        hasAppliedLargeCallReserveRef.current = true;
        isMutedRef.current = true;
        // Stagger unpublish across clients by 150-1800ms to avoid simultaneous SDP renegotiation bursts
        const jitterMs = 150 + Math.floor(Math.random() * 1650);
        const tid = window.setTimeout(() => {
          scheduledTimers.delete(tid);
          if (disposed || room.state !== ConnectionState.Connected) return;
          void enforceLiveKitLocalMicMuted(room);
          room.localParticipant.setCameraEnabled(false).catch(() => {});
          onMediaWarningRef.current(
            'Large call mode active: your microphone and camera are turned off by default. You can turn them back on anytime.'
          );
        }, jitterMs);
        scheduledTimers.add(tid);
      }
    };

    const publishInitialTracks = async () => {
      if (disposed || room.state !== ConnectionState.Connected || isPublishingInitialRef.current) {
        return;
      }
      isPublishingInitialRef.current = true;
      try {
        const totalParticipants = Math.max(
          room.remoteParticipants.size + 1,
          serverParticipantHintCountRef.current || 1
        );
        if (
          totalParticipants >= LARGE_CALL_RESERVE_THRESHOLD &&
          !canManageParticipantsRef.current &&
          !isSpeakerRoleRef.current
        ) {
          hasAppliedLargeCallReserveRef.current = true;
          hasPublishedAudioRef.current = true;
          hasPublishedVideoRef.current = true;
          isMutedRef.current = true;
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
      pushLocalMetadataToLiveKit(false);
      hydrateAllRemoteParticipantsBatch();
      handleRoomMetadataString(room.metadata);
    };

    // O(1) participant join handler: zero room-wide profile/hand broadcasts.
    // Reads the new participant's LiveKit metadata/attributes natively and unicasts
    // host-only permissions strictly to the single newly joined participant.
    const handleParticipantConnected = (newParticipant: RemoteParticipant) => {
      if (newParticipant) {
        hydrateParticipantFromLiveKit(newParticipant);
      }
      recomputeHostPresenceFromLiveKit(newParticipant, false);

      if (
        newParticipant?.identity &&
        canAssignModeratorsRef.current &&
        room.state === ConnectionState.Connected
      ) {
        if (authorizedScreenSharersRef.current.length > 0) {
          try {
            const authPacket = JSON.stringify({
              kind: 'bp-screenshare-auth',
              authorizedIds: authorizedScreenSharersRef.current,
            });
            room.localParticipant
              .publishData(new TextEncoder().encode(authPacket), {
                reliable: true,
                destinationIdentities: [newParticipant.identity],
              })
              .catch(() => {});
          } catch {
            /* ignore */
          }
        }
        if (recordingPermissionModeRef.current !== 'none') {
          try {
            const recPacket = JSON.stringify({
              kind: 'bp-recording-auth',
              mode: recordingPermissionModeRef.current,
            });
            room.localParticipant
              .publishData(new TextEncoder().encode(recPacket), {
                reliable: true,
                destinationIdentities: [newParticipant.identity],
              })
              .catch(() => {});
          } catch {
            /* ignore */
          }
        }
        if (roomModeratorsRef.current.length > 0) {
          try {
            const modPacket = JSON.stringify({
              kind: 'bp-moderators-sync',
              moderators: roomModeratorsRef.current,
            });
            room.localParticipant
              .publishData(new TextEncoder().encode(modPacket), {
                reliable: true,
                destinationIdentities: [newParticipant.identity],
              })
              .catch(() => {});
          } catch {
            /* ignore */
          }
        }
      }
      applyLargeCallReserveIfNeeded();
    };

    const handleParticipantDisconnected = (participant: RemoteParticipant) => {
      if (participant?.identity) {
        onParticipantLeftRef.current?.(participant.identity);
      }
      recomputeHostPresenceFromLiveKit(participant, true);
    };

    const handleParticipantMetadataChanged = (_metadata: string | undefined, participant: Participant) => {
      hydrateParticipantFromLiveKit(participant);
      recomputeHostPresenceFromLiveKit(participant, false);
    };

    const handleParticipantAttributesChanged = (
      _changedAttributes: Record<string, string>,
      participant: Participant
    ) => {
      hydrateParticipantFromLiveKit(participant);
      recomputeHostPresenceFromLiveKit(participant, false);
    };

    const handleRoomMetadataChanged = (metadata: string) => {
      handleRoomMetadataString(metadata);
    };

    const handleTrackSubscribed = () => {
      unlockAudioElements();
    };

    // Track subscriptions are managed strictly by ResponsiveVideoConference's selective
    // subscription engine (autoSubscribe: false). Ensure screen shares always subscribe immediately.
    const handleTrackPublished = (pub: RemoteTrackPublication) => {
      if (pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio) {
        try {
          pub.setSubscribed(true);
        } catch {
          /* ignore */
        }
      }
    };

    const handleConnectionQualityChanged = (quality: ConnectionQuality, participant: Participant) => {
      if (disposed) return;
      if (participant === room.localParticipant || participant?.isLocal) {
        onConnectionQualityChangedRef.current?.(quality);
      }
    };

    const handleReconnecting = () => {
      if (disposed) return;
      onReconnectingStateChangeRef.current?.(true);
    };

    const handleReconnected = () => {
      if (disposed) return;
      onReconnectingStateChangeRef.current?.(false);
      onConnectionQualityChangedRef.current?.(room.localParticipant.connectionQuality);
    };

    const handleLocalMediaEvent = (_pub?: unknown, participant?: unknown) => {
      if (participant && participant !== room.localParticipant) {
        return;
      }
      if (!canShareScreenRef.current && room.localParticipant.isScreenShareEnabled) {
        room.localParticipant.setScreenShareEnabled(false).then(syncLocalMediaState).catch(() => {});
      }
      // Whenever the local mic is reported muted/disabled, hard-disable & stop any lingering mic MediaStreamTrack
      if (!room.localParticipant.isMicrophoneEnabled) {
        for (const pub of room.localParticipant.audioTrackPublications.values()) {
          if (pub.source === Track.Source.ScreenShareAudio) continue;
          if (pub.track?.mediaStreamTrack && pub.track.mediaStreamTrack.readyState === 'live') {
            pub.track.mediaStreamTrack.enabled = false;
            try {
              pub.track.mediaStreamTrack.stop();
            } catch {
              /* ignore */
            }
          }
        }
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
          mode?: 'none' | 'moderators' | 'all';
          declinedIdentity?: string | null;
          authorizedIds?: string[];
          userId?: string;
          isModerator?: boolean;
          requestedAt?: number;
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
          cameraOrientation?: CameraOrientation;
          moderators?: RoomModeratorEntry[];
          senderIsHost?: boolean;
          senderRole?: string;
          emoji?: string;
          senderName?: string;
          senderIdentity?: string;
        };
        if (parsed.kind === 'bp-room-ended') {
          if (parsed.senderIdentity && parsed.senderIdentity === room.localParticipant.identity) {
            return;
          }
          onRoomEndedSignalRef.current();
          return;
        }
        if (parsed.kind === 'bp-reaction' && parsed.emoji) {
          onReactionReceivedRef.current?.({
            id: parsed.id || `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            emoji: String(parsed.emoji).slice(0, 8),
            senderName:
              parsed.senderName ||
              stripParticipantIdentitySuffix(participant?.name || participant?.identity || 'Participant') ||
              'Participant',
          });
          return;
        }
        if (parsed.kind === 'bp-moderators-sync' && Array.isArray(parsed.moderators)) {
          onModeratorsReceivedRef.current?.(parsed.moderators);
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
        if (parsed.kind === 'bp-recording-auth') {
          const validMode =
            parsed.mode === 'none' || parsed.mode === 'moderators' || parsed.mode === 'all'
              ? parsed.mode
              : undefined;
          onRecordingAuthReceivedRef.current?.({
            mode: validMode,
            declinedIdentity: typeof parsed.declinedIdentity === 'string' ? parsed.declinedIdentity : null,
          });
          return;
        }
        if (parsed.kind === 'bp-recording-request') {
          const reqIdentity = String(parsed.identity || participant?.identity || '').trim();
          if (reqIdentity) {
            onRecordingRequestReceivedRef.current?.({
              identity: reqIdentity,
              userId: typeof parsed.userId === 'string' ? parsed.userId : undefined,
              displayName:
                String(
                  parsed.displayName ||
                    stripParticipantIdentitySuffix(participant?.name || participant?.identity || 'Participant') ||
                    'Participant'
                ).slice(0, 80),
              role: typeof parsed.role === 'string' ? parsed.role : undefined,
              isModerator: Boolean(parsed.isModerator),
              requestedAt: Number(parsed.requestedAt || Date.now()),
            });
          }
          return;
        }
        if (parsed.kind === 'bp-host-media-control') {
          const isTargetMe = parsed.applyToAll || parsed.targetIdentity === room.localParticipant.identity;
          const isExemptFromSender =
            canAssignModeratorsRef.current ||
            (!parsed.senderIsHost && canManageParticipantsRef.current && parsed.applyToAll);
          if (!isExemptFromSender && isTargetMe) {
            const actorLabel = parsed.senderRole === 'Moderator' ? 'A moderator' : 'The host';
            if (parsed.muteAudio) {
              isMutedRef.current = true;
              if (preCapturedAudioTrackRef.current) {
                preCapturedAudioTrackRef.current.stop();
                preCapturedAudioTrackRef.current = null;
              }
              preCaptureAudioPromiseRef.current?.then((t) => t?.stop()).catch(() => {});
              preCaptureAudioPromiseRef.current = null;
              enforceLiveKitLocalMicMuted(room).then(syncLocalMediaState).catch(() => {});
            }
            if (parsed.turnOffVideo) {
              room.localParticipant.setCameraEnabled(false).then(syncLocalMediaState).catch(() => {});
            }
            if (parsed.muteAudio && parsed.turnOffVideo) {
              onMediaWarningRef.current(
                `${actorLabel} muted your microphone and turned off your camera. You can turn them back on anytime.`
              );
            } else if (parsed.muteAudio) {
              onMediaWarningRef.current(
                `${actorLabel} muted your microphone. You can turn it back on anytime.`
              );
            } else if (parsed.turnOffVideo) {
              onMediaWarningRef.current(
                `${actorLabel} turned off your camera. You can turn it back on anytime.`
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
        if (parsed.kind === 'bp-hand-state') {
          const id = parsed.identity || participant?.identity;
          if (id) {
            onHandStateReceivedRef.current?.(id, Boolean((parsed as { handRaised?: boolean }).handRaised));
          }
          return;
        }
        if (parsed.kind === 'bp-lower-hand') {
          const lowerPayload = parsed as {
            targetIdentity?: string | null;
            applyToAll?: boolean;
            senderRole?: string;
            senderIdentity?: string;
          };
          const applyToAll = Boolean(lowerPayload.applyToAll);
          const targetIdentity = lowerPayload.targetIdentity || null;
          const myId = room.localParticipant.identity;
          const isFromSelf = Boolean(
            (lowerPayload.senderIdentity && lowerPayload.senderIdentity === myId) ||
            (participant?.identity && participant.identity === myId)
          );
          const isTargetMe =
            !isFromSelf &&
            (applyToAll || (Boolean(targetIdentity) && targetIdentity === myId));
          const actorLabel = lowerPayload.senderRole === 'Moderator' ? 'A moderator' : 'The host';
          onLowerHandCommandReceivedRef.current?.({
            targetIdentity,
            applyToAll,
            actorLabel,
            isTargetMe,
          });
          return;
        }
        if (parsed.kind === 'bp-breakout-state' && (parsed as { breakout?: unknown }).breakout) {
          onBreakoutStateReceivedRef.current?.((parsed as { breakout?: unknown }).breakout);
          return;
        }
        if (parsed.kind === 'bp-breakout-broadcast' && (parsed as { broadcast?: unknown }).broadcast) {
          onBreakoutBroadcastReceivedRef.current?.((parsed as { broadcast?: unknown }).broadcast);
          return;
        }
        if (parsed.kind === 'bp-breakout-deleted') {
          onBreakoutRoomsDeletedReceivedRef.current?.();
          return;
        }
      } catch {
        /* ignore non-JSON data packets */
      }
    };

    room.on(RoomEvent.Connected, handleConnected);
    room.on(RoomEvent.ParticipantConnected, handleParticipantConnected);
    room.on(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);
    room.on(RoomEvent.ParticipantMetadataChanged, handleParticipantMetadataChanged);
    room.on(RoomEvent.ParticipantAttributesChanged, handleParticipantAttributesChanged);
    room.on(RoomEvent.RoomMetadataChanged, handleRoomMetadataChanged);
    room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);
    room.on(RoomEvent.TrackPublished, handleTrackPublished);
    room.on(RoomEvent.ConnectionQualityChanged, handleConnectionQualityChanged);
    room.on(RoomEvent.Reconnecting, handleReconnecting);
    room.on(RoomEvent.Reconnected, handleReconnected);
    room.on(RoomEvent.DataReceived, handleDataReceived);
    room.on(RoomEvent.TranscriptionReceived, handleTranscriptionReceived);
    room.on(RoomEvent.TrackMuted, handleLocalMediaEvent);
    room.on(RoomEvent.TrackUnmuted, handleLocalMediaEvent);
    room.on(RoomEvent.LocalTrackPublished, handleLocalMediaEvent);
    room.on(RoomEvent.LocalTrackUnpublished, handleLocalMediaEvent);

    if (room.state === ConnectionState.Connected) {
      handleConnected();
      onConnectionQualityChangedRef.current?.(room.localParticipant.connectionQuality);
    }

    return () => {
      disposed = true;
      scheduledTimers.forEach((id) => window.clearTimeout(id));
      scheduledTimers.clear();
      room.off(RoomEvent.Connected, handleConnected);
      room.off(RoomEvent.ParticipantConnected, handleParticipantConnected);
      room.off(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);
      room.off(RoomEvent.ParticipantMetadataChanged, handleParticipantMetadataChanged);
      room.off(RoomEvent.ParticipantAttributesChanged, handleParticipantAttributesChanged);
      room.off(RoomEvent.RoomMetadataChanged, handleRoomMetadataChanged);
      room.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
      room.off(RoomEvent.TrackPublished, handleTrackPublished);
      room.off(RoomEvent.ConnectionQualityChanged, handleConnectionQualityChanged);
      room.off(RoomEvent.Reconnecting, handleReconnecting);
      room.off(RoomEvent.Reconnected, handleReconnected);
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
    isMutedRef,
    speakerOutputModeRef,
    preCapturedAudioTrackRef,
    preCapturedVideoTrackRef,
    preCaptureAudioPromiseRef,
    preCaptureVideoPromiseRef,
    pushLocalMetadataToLiveKit,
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
  callAudioMuted?: boolean;
  callAudioVolume?: number;
  audioSinkId?: string | null;
  onAudioBlocked?: () => void;
  onAudioUnlocked?: () => void;
}> = ({
  stream,
  trackVersion = 0,
  callAudioMuted = false,
  callAudioVolume = 1,
  audioSinkId = null,
  onAudioBlocked,
  onAudioUnlocked,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioOnlyStreamRef = useRef<MediaStream | null>(null);
  const syncAudioTracksRef = useRef<(() => void) | null>(null);
  const onBlockedRef = useRef(onAudioBlocked);
  const onUnlockedRef = useRef(onAudioUnlocked);
  const callAudioMutedRef = useRef(callAudioMuted);
  const callAudioVolumeRef = useRef(callAudioVolume);
  const audioSinkIdRef = useRef(audioSinkId);

  useEffect(() => {
    onBlockedRef.current = onAudioBlocked;
    onUnlockedRef.current = onAudioUnlocked;
  }, [onAudioBlocked, onAudioUnlocked]);

  useEffect(() => {
    callAudioMutedRef.current = callAudioMuted;
    callAudioVolumeRef.current = callAudioVolume;
    audioSinkIdRef.current = audioSinkId;
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.muted = callAudioMuted;
    audioEl.volume = callAudioMuted ? 0 : Math.max(0, Math.min(1, callAudioVolume));
    if (audioSinkId) {
      const sinkEl = audioEl as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
      if (typeof sinkEl.setSinkId === 'function') {
        void sinkEl.setSinkId(audioSinkId).catch(() => {});
      }
    }
  }, [callAudioMuted, callAudioVolume, audioSinkId]);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !stream) return;

    if (!audioOnlyStreamRef.current) {
      audioOnlyStreamRef.current = new MediaStream();
    }
    const audioOnlyStream = audioOnlyStreamRef.current;

    const applyOutputSettings = () => {
      audioEl.muted = callAudioMutedRef.current;
      audioEl.volume = callAudioMutedRef.current
        ? 0
        : Math.max(0, Math.min(1, callAudioVolumeRef.current));
      if (audioSinkIdRef.current) {
        const sinkEl = audioEl as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
        if (typeof sinkEl.setSinkId === 'function') {
          void sinkEl.setSinkId(audioSinkIdRef.current).catch(() => {});
        }
      }
    };

    const tryPlay = () => {
      applyOutputSettings();
      if (audioOnlyStream.getAudioTracks().length === 0) return;
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            onUnlockedRef.current?.();
          })
          .catch((err) => {
            if (err?.name === 'NotAllowedError') {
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
        applyOutputSettings();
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
    audioEl.addEventListener('loadedmetadata', tryPlay);

    return () => {
      syncAudioTracksRef.current = null;
      stream.removeEventListener('addtrack', handleStreamTrackChange);
      stream.removeEventListener('removetrack', handleStreamTrackChange);
      audioEl.removeEventListener('canplay', tryPlay);
      audioEl.removeEventListener('loadedmetadata', tryPlay);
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
  callAudioMuted?: boolean;
  callAudioVolume?: number;
  audioSinkId?: string | null;
  onAudioBlocked?: () => void;
  onAudioUnlocked?: () => void;
}> = ({
  participants,
  callAudioMuted = false,
  callAudioVolume = 1,
  audioSinkId = null,
  onAudioBlocked,
  onAudioUnlocked,
}) => {
  if (participants.length === 0) return null;
  return (
    <div className="sr-only" aria-hidden="true">
      {participants.map((p) => (
        <RemoteAudioItem
          key={`audio_${p.id}`}
          stream={p.stream}
          trackVersion={p.trackVersion}
          callAudioMuted={callAudioMuted}
          callAudioVolume={callAudioVolume}
          audioSinkId={audioSinkId}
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
    handRaised?: boolean;
    isScreenSharing?: boolean;
    cameraOrientation?: CameraOrientation;
  };
  isSpotlight?: boolean;
  compact?: boolean;
}> = ({ participant, isSpotlight = false, compact = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [trackTick, setTrackTick] = useState(0);
  const [isNaturalPortrait, setIsNaturalPortrait] = useState(false);

  useEffect(() => {
    const stream = participant.stream;
    if (!stream) return;
    const bump = () => setTrackTick((n) => n + 1);
    const bindTracks = () => {
      stream.getTracks().forEach((t) => {
        t.removeEventListener('mute', bump);
        t.removeEventListener('unmute', bump);
        t.removeEventListener('ended', bump);
        t.addEventListener('mute', bump);
        t.addEventListener('unmute', bump);
        t.addEventListener('ended', bump);
      });
    };
    const onStreamChanged = () => {
      bindTracks();
      bump();
    };
    bindTracks();
    stream.addEventListener('addtrack', onStreamChanged);
    stream.addEventListener('removetrack', onStreamChanged);
    return () => {
      stream.removeEventListener('addtrack', onStreamChanged);
      stream.removeEventListener('removetrack', onStreamChanged);
      stream.getTracks().forEach((t) => {
        t.removeEventListener('mute', bump);
        t.removeEventListener('unmute', bump);
        t.removeEventListener('ended', bump);
      });
    };
  }, [participant.stream, participant.trackVersion]);

  const liveVideoTracks = participant.stream
    ? participant.stream.getVideoTracks().filter((t) => t.enabled !== false && t.readyState !== 'ended')
    : [];

  const activeVideoTrack = liveVideoTracks[liveVideoTracks.length - 1] || null;
  const hasVideoTrack =
    (participant.isScreenSharing || !participant.isVideoOff) &&
    Boolean(activeVideoTrack);

  useEffect(() => {
    const stream = participant.stream;
    const videoEl = videoRef.current;
    if (!stream || !videoEl || !hasVideoTrack || !activeVideoTrack) return;

    const syncVideo = () => {
      videoEl.muted = true;
      const currentAssigned = videoEl.srcObject as MediaStream | null;
      const currentTracks = currentAssigned?.getVideoTracks() || [];
      if (
        !currentAssigned ||
        currentTracks.length !== 1 ||
        currentTracks[0]?.id !== activeVideoTrack.id
      ) {
        videoEl.srcObject = new MediaStream([activeVideoTrack]);
      }
      videoEl.play().catch(() => {});
    };

    syncVideo();
    stream.addEventListener('addtrack', syncVideo);
    activeVideoTrack.addEventListener('unmute', syncVideo);
    return () => {
      stream.removeEventListener('addtrack', syncVideo);
      activeVideoTrack.removeEventListener('unmute', syncVideo);
    };
  }, [participant.stream, participant.isVideoOff, participant.isScreenSharing, participant.trackVersion, trackTick, hasVideoTrack, activeVideoTrack]);

  const isSpeakingActive = Boolean(participant.isSpeaking && !participant.isMuted);
  const showScreenPresentation = Boolean(participant.isScreenSharing || isSpotlight);
  const isPortraitCamera =
    !showScreenPresentation &&
    (participant.cameraOrientation ? participant.cameraOrientation === 'portrait' : isNaturalPortrait);

  return (
    <div
      data-bp-tile={participant.displayName}
      data-bp-speaking={isSpeakingActive ? 'true' : undefined}
      data-bp-screen-share={participant.isScreenSharing ? 'true' : undefined}
      className={`relative isolate w-full h-full min-h-0 min-w-0 rounded-md overflow-hidden ${
        showScreenPresentation ? 'bg-black' : isPortraitCamera ? 'bg-[#1e1e1e]' : 'bg-black'
      } flex items-center justify-center transition-all duration-150`}
    >
      {hasVideoTrack ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setIsNaturalPortrait(v.videoWidth > 0 && v.videoHeight > v.videoWidth);
          }}
          onResize={(e) => {
            const v = e.currentTarget;
            setIsNaturalPortrait(v.videoWidth > 0 && v.videoHeight > v.videoWidth);
          }}
          className={
            showScreenPresentation
              ? 'absolute inset-0 z-0 w-full h-full object-contain bg-black'
              : isPortraitCamera
              ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-0 h-full w-auto max-w-full max-h-full aspect-[9/16] object-cover'
              : 'absolute inset-0 z-0 w-full h-full object-cover'
          }
        />
      ) : (
        <div className={`flex flex-col items-center justify-center text-center ${compact ? 'p-2' : 'p-4'}`}>
          <div
            className={`${
              compact ? 'w-9 h-9 text-sm mb-1' : 'w-14 h-14 sm:w-16 sm:h-16 text-lg sm:text-xl mb-2'
            } rounded-full bg-purple-600 flex items-center justify-center font-bold text-white shadow-lg`}
          >
            {(participant.displayName || 'G').charAt(0).toUpperCase()}
          </div>
          {!compact && <span className="text-sm font-bold text-white">{participant.displayName}</span>}
          {!compact && <span className="text-xs text-purple-400 mt-0.5">{participant.role || 'Connected'}</span>}
        </div>
      )}

      {/* Hand Raised Pill */}
      {participant.handRaised && (
        <div className="absolute top-2 left-2 bg-amber-500 text-slate-950 font-black text-[10px] px-2 py-0.5 rounded-lg flex items-center space-x-1 shadow-lg pointer-events-none z-20">
          <Hand className="w-3 h-3" />
          {!compact && <span>Hand</span>}
        </div>
      )}

      {/* Presenting Screen Badge */}
      {participant.isScreenSharing && (
        <div className="absolute top-2 right-2 bg-emerald-600/95 text-white font-bold text-[10px] px-2.5 py-0.5 rounded-lg flex items-center space-x-1 shadow-lg pointer-events-none z-20 border border-emerald-400/50">
          <Monitor className="w-3 h-3" />
          <span>Presenting Screen</span>
        </div>
      )}

      {/* Name and Mic Status Overlay */}
      <div
        className={`absolute ${
          compact ? 'bottom-1.5 left-1.5 px-2 py-0.5 text-[10px]' : 'bottom-2.5 left-2.5 px-2.5 py-1 text-xs'
        } backdrop-blur-md rounded-xl flex items-center space-x-1.5 text-white shadow-lg z-20 bg-slate-950/80 border border-slate-700/60`}
      >
        <span className="font-bold truncate max-w-[110px] sm:max-w-[160px]">{participant.displayName}</span>
        {participant.isMuted ? (
          <MicOff className="w-3 h-3 text-red-400 shrink-0" />
        ) : (
          <Mic className="w-3 h-3 shrink-0 text-emerald-400" />
        )}
      </div>

      {/* Blue Speaking Frame & Small Moving Right-Side Speaking Bar */}
      {isSpeakingActive && !participant.isScreenSharing && (
        <>
          <div className="absolute inset-0 rounded-md border-[1.5px] border-[#04a4ec] pointer-events-none z-25" />
          <div
            className={`bp-speaking-right-bar absolute right-1.5 top-1/2 -translate-y-1/2 w-1 ${
              compact ? 'h-5' : 'h-7'
            } rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] shadow-[0_0_10px_rgba(4,164,236,0.75)] z-30 pointer-events-none`}
          />
        </>
      )}
    </div>
  );
};

export const LiveKitCall: React.FC<LiveKitCallProps> = ({
  roomName,
  participantName = 'Guest Learner',
  participantEmail,
  participantUserId,
  userRole = 'student',
  isHost = false,
  courseId,
  courseTitle,
  eventId,
  eventTitle,
  onClose,
  onLeaveOnly,
  initialVideoEnabled = false,
  initialAudioEnabled = false,
  isGuestSpeaker = false,
  waitingParticipants = [],
  onAcceptWaitingUser,
  onRejectWaitingUser,
  onAcceptAllWaiting,
  externalHostEndedCall = false,
  onHostEndedCall,
  scheduledEndAtMs,
  isInAppPiP = false,
  onMinimizeToPiP,
  onExpandFromPiP: _onExpandFromPiP,
  pipControlsRef,
  onPiPMediaStateChange,
}) => {
  const [token, setToken] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState<boolean>(true);
  const [resolvedWsUrl, setResolvedWsUrl] = useState<string | null>(null);
  const [useLiveKitRoom, setUseLiveKitRoom] = useState<boolean>(true);
  const [sessionAccessError, setSessionAccessError] = useState<string | null>(null);
  const [isDuplicateJoinBlocked, setIsDuplicateJoinBlocked] = useState<boolean>(false);
  const [callIssue, setCallIssue] = useState<{
    title: string;
    message: string;
    fixHint: string;
  } | null>(null);
  const [callEndedByHostNotice, setCallEndedByHostNotice] = useState<boolean>(false);
  const [scheduleWarningSecondsLeft, setScheduleWarningSecondsLeft] = useState<number | null>(null);
  const hasPlayedScheduleWarningBeepRef = useRef<boolean>(false);
  const hasTriggeredScheduleEndRef = useRef<boolean>(false);
  const onCloseRef = useRef(onClose);
  const onLeaveOnlyRef = useRef(onLeaveOnly);
  const onHostEndedCallRef = useRef(onHostEndedCall);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    onLeaveOnlyRef.current = onLeaveOnly;
  }, [onLeaveOnly]);
  useEffect(() => {
    onHostEndedCallRef.current = onHostEndedCall;
  }, [onHostEndedCall]);
  const [mediaDeviceWarning, setMediaDeviceWarning] = useState<string | null>(null);
  const [mediaWarningNonce, setMediaWarningNonce] = useState<number>(0);
  useEffect(() => {
    if (!isHostModeratorMediaOffNotice(mediaDeviceWarning)) return;
    const timer = window.setTimeout(() => {
      setMediaDeviceWarning(null);
    }, 15_000);
    return () => window.clearTimeout(timer);
  }, [mediaDeviceWarning, mediaWarningNonce]);
  const [selectedAudioProfile, setSelectedAudioProfile] = useState<UnifiedAudioProfile>('default');
  const [selectedCameraPreset, setSelectedCameraPreset] = useState<CameraPreset>('front');
  const [cameraOrientation, setCameraOrientation] = useState<CameraOrientation>(() =>
    typeof window !== 'undefined' && window.innerHeight > window.innerWidth && window.innerWidth <= 900
      ? 'portrait'
      : 'landscape'
  );
  const cameraOrientationRef = useRef<CameraOrientation>(cameraOrientation);
  const hasManualCameraOrientationRef = useRef<boolean>(false);
  const [openDeviceMenu, setOpenDeviceMenu] = useState<'mic' | 'camera' | 'reactions' | null>(null);
  const [speakerOutputMode, setSpeakerOutputMode] = useState<SpeakerOutputMode>('loudspeaker');
  const speakerOutputModeRef = useRef<SpeakerOutputMode>('loudspeaker');
  const lastUnmutedSpeakerModeRef = useRef<Exclude<SpeakerOutputMode, 'muted'>>('loudspeaker');
  const [selectedAudioSinkId, setSelectedAudioSinkId] = useState<string | null>(null);
  const selectedAudioSinkIdRef = useRef<string | null>(null);
  const isRemoteAudioDuckedRef = useRef<boolean>(false);
  const [isNativeAudioBlocked, setIsNativeAudioBlocked] = useState<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState<boolean>(false);
  const [hostTemporarilyAway, setHostTemporarilyAway] = useState<boolean>(false);
  const [lkConnectionQuality, setLkConnectionQuality] = useState<ConnectionQuality>(ConnectionQuality.Unknown);
  const [isLkReconnecting, setIsLkReconnecting] = useState<boolean>(false);
  const [isBrowserOffline, setIsBrowserOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [networkRttMs, setNetworkRttMs] = useState<number | null>(null);
  const [networkDownlinkMbps, setNetworkDownlinkMbps] = useState<number | null>(null);
  const [networkEffectiveType, setNetworkEffectiveType] = useState<string | null>(null);
  const [consecutiveSlowPings, setConsecutiveSlowPings] = useState<number>(0);
  const [dismissedLowInternetLevel, setDismissedLowInternetLevel] = useState<'none' | 'weak' | 'critical'>('none');
  const [audioOnlyMode, setAudioOnlyMode] = useState<boolean>(false);
  const [videoQualityPreference, setVideoQualityPreference] = useState<VideoQualityPreference>('auto');
  const [noiseSuppressionEnabled, setNoiseSuppressionEnabled] = useState<boolean>(true);
  const [stageLayoutMode, setStageLayoutMode] = useState<'auto' | 'grid' | 'spotlight'>('auto');
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; senderName: string; leftPct: number }>
  >([]);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState<boolean>(false);
  const [isPushToTalkActive, setIsPushToTalkActive] = useState<boolean>(false);
  const pttUnmutedBySpaceRef = useRef<boolean>(false);
  const reactionTimersRef = useRef<Set<number>>(new Set());
  const [sessionInstanceId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const storageKey = 'bp_live_tab_session_id';
        const existing = window.sessionStorage.getItem(storageKey);
        if (existing && /^[a-z0-9]{6,16}$/i.test(existing)) {
          return existing;
        }
        const created = Math.random().toString(36).substring(2, 10);
        window.sessionStorage.setItem(storageKey, created);
        return created;
      } catch {
        /* ignore sessionStorage access errors */
      }
    }
    return Math.random().toString(36).substring(2, 10);
  });
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [liveKitProfiles, setLiveKitProfiles] = useState<Record<string, LiveKitSyncedProfile>>({});
  const [lkParticipantCount, setLkParticipantCount] = useState<number>(1);
  const [serverParticipantHintCount, setServerParticipantHintCount] = useState<number>(1);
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
      if (e.key === 'Escape') {
        setIsMoreMenuOpen(false);
        setIsShortcutsModalOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isMoreMenuOpen]);

  // Cleanup any pending floating reaction timers on unmount
  useEffect(() => {
    const timers = reactionTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  // Proactive multi-signal network health monitor (warns users BEFORE their connection dies)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsBrowserOffline(false);
    const handleOffline = () => setIsBrowserOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    type BrowserNetworkConnection = EventTarget & {
      effectiveType?: string;
      downlink?: number;
      rtt?: number;
      saveData?: boolean;
    };
    const navConn = (navigator as Navigator & { connection?: BrowserNetworkConnection }).connection;
    const syncNavConnection = () => {
      if (!navConn) return;
      setNetworkEffectiveType(typeof navConn.effectiveType === 'string' ? navConn.effectiveType : null);
      setNetworkDownlinkMbps(typeof navConn.downlink === 'number' ? navConn.downlink : null);
      if (typeof navConn.rtt === 'number' && navConn.rtt > 0) {
        setNetworkRttMs((prev) => (prev === null ? navConn.rtt! : prev));
      }
    };
    syncNavConnection();
    navConn?.addEventListener?.('change', syncNavConnection);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      navConn?.removeEventListener?.('change', syncNavConnection);
    };
  }, []);

  const networkHealthLevel: 'offline' | 'critical' | 'weak' | 'good' | 'excellent' = useMemo(() => {
    if (isBrowserOffline) return 'offline';
    if (
      isLkReconnecting ||
      lkConnectionQuality === ConnectionQuality.Lost ||
      (networkRttMs !== null && networkRttMs >= 1100) ||
      consecutiveSlowPings >= 3
    ) {
      return 'critical';
    }
    if (
      lkConnectionQuality === ConnectionQuality.Poor ||
      (networkRttMs !== null && networkRttMs >= 450) ||
      consecutiveSlowPings >= 2 ||
      networkEffectiveType === 'slow-2g' ||
      networkEffectiveType === '2g' ||
      (networkDownlinkMbps !== null && networkDownlinkMbps > 0 && networkDownlinkMbps < 0.8)
    ) {
      return 'weak';
    }
    if (
      lkConnectionQuality === ConnectionQuality.Excellent ||
      (networkRttMs !== null && networkRttMs < 150)
    ) {
      return 'excellent';
    }
    return 'good';
  }, [
    isBrowserOffline,
    isLkReconnecting,
    lkConnectionQuality,
    networkRttMs,
    consecutiveSlowPings,
    networkEffectiveType,
    networkDownlinkMbps,
  ]);

  // Reset warning dismissal once connection stabilizes back to good/excellent so future drops warn again
  useEffect(() => {
    if (networkHealthLevel === 'good' || networkHealthLevel === 'excellent') {
      const timer = window.setTimeout(() => {
        setDismissedLowInternetLevel('none');
      }, 5000);
      return () => window.clearTimeout(timer);
    }
  }, [networkHealthLevel]);

  const showProactiveLowInternetBanner =
    (networkHealthLevel === 'offline' ||
      networkHealthLevel === 'critical' ||
      networkHealthLevel === 'weak') &&
    !(
      (networkHealthLevel === 'weak' &&
        (dismissedLowInternetLevel === 'weak' || dismissedLowInternetLevel === 'critical')) ||
      ((networkHealthLevel === 'critical' || networkHealthLevel === 'offline') &&
        dismissedLowInternetLevel === 'critical')
    );

  const pushFloatingReaction = useCallback((reaction: { id: string; emoji: string; senderName: string }) => {
    const leftPct = 10 + Math.floor(Math.random() * 72);
    setFloatingReactions((prev) => [...prev.slice(-17), { ...reaction, leftPct }]);
    const timerId = window.setTimeout(() => {
      reactionTimersRef.current.delete(timerId);
      setFloatingReactions((prev) => prev.filter((item) => item.id !== reaction.id));
    }, 3200);
    reactionTimersRef.current.add(timerId);
  }, []);
  const preCapturedAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const preCapturedVideoTrackRef = useRef<LocalVideoTrack | null>(null);
  const preCaptureAudioPromiseRef = useRef<Promise<LocalAudioTrack | null> | null>(null);
  const preCaptureVideoPromiseRef = useRef<Promise<LocalVideoTrack | null> | null>(null);

  // Online class attendance & engagement duration tracking
  const { recordLiveOnlineEngagement, endLiveClassSession, scheduleEvents, setScheduleEvents, updateScheduleEvent } = useAppContext();
  const { endEventLiveSession, acceptWaitingRoomUser, acceptAllWaitingRoom, rejectWaitingRoomUser } = useEventContext();
  const { currentUser } = useAuth();
  const sessionStartTimeRef = useRef<number>(0);

  // Participants drawer, Chat drawer, Polls drawer, Transcript drawer and Invite modal states
  const [isParticipantsDrawerOpen, setIsParticipantsDrawerOpen] = useState<boolean>(false);
  const [isTranscriptDrawerOpen, setIsTranscriptDrawerOpen] = useState<boolean>(false);
  const [isLiveKitChatOpen, setIsLiveKitChatOpen] = useState<boolean>(false);
  const [isLiveKitPollsOpen, setIsLiveKitPollsOpen] = useState<boolean>(false);
  const { polls: platformPolls } = usePollContext();
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState<boolean>(false);
  const [isCallInModalOpen, setIsCallInModalOpen] = useState<boolean>(false);
  const [copiedAttendeeUrl, setCopiedAttendeeUrl] = useState<boolean>(false);
  const [copiedSpeakerUrl, setCopiedSpeakerUrl] = useState<boolean>(false);

  useEffect(() => {
    sessionStartTimeRef.current = Date.now();
  }, []);

  const getFullscreenElement = (): Element | null => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      mozFullScreenElement?: Element | null;
      msFullscreenElement?: Element | null;
    };
    return (
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement ||
      null
    );
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    const el = containerRef.current as HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      mozRequestFullScreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      mozCancelFullScreen?: () => Promise<void> | void;
      msExitFullscreen?: () => Promise<void> | void;
    };
    const currentFs = getFullscreenElement();

    if (!currentFs && !isFullscreen) {
      const req =
        el.requestFullscreen ||
        el.webkitRequestFullscreen ||
        el.mozRequestFullScreen ||
        el.msRequestFullscreen;
      if (typeof req === 'function') {
        try {
          const result = req.call(el);
          if (result && typeof (result as Promise<void>).then === 'function') {
            (result as Promise<void>)
              .then(() => setIsFullscreen(true))
              .catch(() => setIsFullscreen(true));
          } else {
            setIsFullscreen(true);
          }
        } catch {
          setIsFullscreen(true);
        }
      } else {
        // iOS Safari & browsers without Element Fullscreen API: use viewport fullscreen CSS mode cleanly
        setIsFullscreen(true);
      }
    } else if (currentFs) {
      const exit =
        doc.exitFullscreen ||
        doc.webkitExitFullscreen ||
        doc.mozCancelFullScreen ||
        doc.msExitFullscreen;
      if (typeof exit === 'function') {
        try {
          const result = exit.call(doc);
          if (result && typeof (result as Promise<void>).then === 'function') {
            (result as Promise<void>)
              .then(() => setIsFullscreen(false))
              .catch(() => setIsFullscreen(false));
          } else {
            setIsFullscreen(false);
          }
        } catch {
          setIsFullscreen(false);
        }
      } else {
        setIsFullscreen(false);
      }
    } else {
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('mozfullscreenchange', handleFsChange);
    document.addEventListener('MSFullscreenChange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('mozfullscreenchange', handleFsChange);
      document.removeEventListener('MSFullscreenChange', handleFsChange);
    };
  }, []);

  // In-Call Controls State
  const [isMuted, setIsMuted] = useState<boolean>(!initialAudioEnabled);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(!initialVideoEnabled);
  const isMutedRef = useRef<boolean>(!initialAudioEnabled);
  const isVideoOffRef = useRef<boolean>(!initialVideoEnabled);
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const isScreenSharingRef = useRef<boolean>(false);
  useEffect(() => {
    isScreenSharingRef.current = isScreenSharing;
  }, [isScreenSharing]);
  const [authorizedScreenSharers, setAuthorizedScreenSharers] = useState<string[]>([]);
  const authorizedScreenSharersRef = useRef<string[]>([]);
  useEffect(() => {
    authorizedScreenSharersRef.current = authorizedScreenSharers;
  }, [authorizedScreenSharers]);
  const [recordingPermissionMode, setRecordingPermissionMode] = useState<'none' | 'moderators' | 'all'>('none');
  const recordingPermissionModeRef = useRef<'none' | 'moderators' | 'all'>('none');
  useEffect(() => {
    recordingPermissionModeRef.current = recordingPermissionMode;
  }, [recordingPermissionMode]);
  const [pendingRecordingRequests, setPendingRecordingRequests] = useState<
    Array<{
      identity: string;
      userId?: string;
      displayName: string;
      role?: string;
      isModerator?: boolean;
      requestedAt: number;
    }>
  >([]);
  const [localRecordingRequestStatus, setLocalRecordingRequestStatus] = useState<'idle' | 'pending' | 'declined'>('idle');
  const [handRaised, setHandRaised] = useState<boolean>(false);
  const [localHandRaisedAt, setLocalHandRaisedAt] = useState<number | null>(null);
  const [lkHandRaisedMap, setLkHandRaisedMap] = useState<Record<string, boolean>>({});
  const [lkHandRaisedOrderMap, setLkHandRaisedOrderMap] = useState<Record<string, number>>({});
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
  const [captionsLanguage, setCaptionsLanguage] = useState<string>('auto');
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
    const applyEntries = (incoming: Array<{ id: string; speaker: string; role: string; text: string; timestamp: string; isFinal?: boolean }>) => {
      if (!active || incoming.length === 0) return;
      const mapped: TranscriptEntry[] = incoming.map((item) => ({
        id: item.id,
        speaker: item.speaker,
        role: item.role,
        text: item.text,
        timestamp: item.timestamp,
        isFinal: item.isFinal !== false,
      }));
      setTranscriptEntries((prev) => mergeDeduplicatedTranscript(mapped, prev));
    };

    void fetchPersistentRoomTranscript(effectiveRoomName, { courseId, eventId }).then(applyEntries);
    const unsubscribeCloudTranscript = subscribePersistentRoomTranscript(effectiveRoomName, applyEntries);

    return () => {
      active = false;
      unsubscribeCloudTranscript();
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
  const [showLeaveOrEndModal, setShowLeaveOrEndModal] = useState<boolean>(false);
  const [showEndCallForAllConfirm, setShowEndCallForAllConfirm] = useState<boolean>(false);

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
  const mobileScreenFileInputRef = useRef<HTMLInputElement | null>(null);
  const fileScreenShareControllerRef = useRef<FileScreenShareController | null>(null);
  const [sharedFilePageState, setSharedFilePageState] = useState<{
    label: string;
    currentPage: number;
    totalPages: number;
  } | null>(null);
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
      clearSpeakerVoiceProfilers();
      fileScreenShareControllerRef.current?.cleanup();
      fileScreenShareControllerRef.current = null;
    };
  }, []);

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const isEventCall = Boolean(
    eventId || eventTitle || cleanRoomName.startsWith('evt-')
  );
  const sessionDisplayTitle =
    eventTitle || courseTitle || (isEventCall ? 'Live Event' : 'Live Class');

  const isSpeaker = Boolean(
    !isSuperAdmin &&
    !isHost &&
    (isGuestSpeaker || userRole === 'guest_speaker' || userRole === 'speaker')
  );

  const resolvedAccountUserId = currentUser?.id || participantUserId || undefined;
  const effectiveEmail = useMemo(() => {
    const raw =
      currentUser?.email ||
      participantEmail ||
      (!currentUser ? getStoredGuestIdentity()?.email : undefined) ||
      '';
    const cleaned = raw.trim().toLowerCase();
    return cleaned || undefined;
  }, [currentUser, participantEmail]);

  const lowerRole = (userRole || '').toLowerCase();
  const isOriginalHost = Boolean(isHost || isSuperAdmin) && !isSpeaker;
  const [actingHostModerator, setActingHostModerator] = useState<ActingHostCandidate | null>(null);
  const [isActingHostModerator, setIsActingHostModerator] = useState<boolean>(false);
  const canEndCallForEveryone = isOriginalHost || isActingHostModerator;
  const canInvite = true;
  const effectiveRole = isSpeaker
    ? 'guest_speaker'
    : isOriginalHost
    ? 'instructor'
    : lowerRole === 'guest'
    ? 'guest'
    : 'student';

  const roleLabel = isSpeaker
    ? 'Guest Speaker 🎙️'
    : isOriginalHost
    ? 'Host / Admin'
    : isActingHostModerator
    ? 'Acting Host'
    : effectiveRole === 'guest'
    ? 'Guest'
    : isEventCall
    ? 'Attendee'
    : 'Learner';
  const roleLabelRef = useRef<string>(roleLabel);
  useEffect(() => {
    roleLabelRef.current = roleLabel;
  }, [roleLabel]);

  // Register short links locally/in-memory on mount so `/g/<code>` and `/j/<code>` resolve without touching Firestore
  useEffect(() => {
    registerShortLiveLink(cleanRoomName, courseId, eventId).catch(() => {});
  }, [cleanRoomName, courseId, eventId]);

  // Built-in host/moderator waiting-room sync + moderation fallback so Waiting (N) works even when LiveKitCall is embedded inside modals
  const [internalWaitingList, setInternalWaitingList] = useState<EventWaitingParticipant[]>([]);
  const [internalResolvedWaitingMap, setInternalResolvedWaitingMap] = useState<
    Record<string, { status: 'admitted' | 'rejected'; at: number }>
  >({});
  const [roomModerators, setRoomModerators] = useState<RoomModeratorEntry[]>([]);

  const mergedWaitingParticipants = useMemo(() => {
    const map = new Map<string, EventWaitingParticipant>();
    for (const wp of waitingParticipants) {
      const resolved = internalResolvedWaitingMap[wp.userId];
      const reqMs = new Date(wp.requestedAt || 0).getTime();
      if (!resolved || reqMs > resolved.at) {
        map.set(wp.userId, wp);
      }
    }
    for (const sw of internalWaitingList) {
      const resolved = internalResolvedWaitingMap[sw.userId];
      const reqMs = new Date(sw.requestedAt || 0).getTime();
      if (!resolved || reqMs > resolved.at) {
        const existing = map.get(sw.userId);
        map.set(sw.userId, existing ? { ...existing, ...sw, name: sw.name || existing.name } : sw);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.requestedAt || 0).getTime() - new Date(b.requestedAt || 0).getTime()
    );
  }, [waitingParticipants, internalWaitingList, internalResolvedWaitingMap]);

  const effectiveAcceptWaitingUser = useCallback(
    async (userId: string) => {
      setInternalResolvedWaitingMap((prev) => ({
        ...prev,
        [userId]: { status: 'admitted', at: Date.now() + 1500 },
      }));
      setInternalWaitingList((prev) => prev.filter((p) => p.userId !== userId));
      if (onAcceptWaitingUser) {
        await onAcceptWaitingUser(userId);
        return;
      }
      await admitServerWaitingRoom(cleanRoomName, userId, false, { eventId, courseId });
      if (eventId) {
        await acceptWaitingRoomUser(eventId, userId);
      }
    },
    [onAcceptWaitingUser, cleanRoomName, eventId, courseId, acceptWaitingRoomUser]
  );

  const effectiveRejectWaitingUser = useCallback(
    async (userId: string) => {
      setInternalResolvedWaitingMap((prev) => ({
        ...prev,
        [userId]: { status: 'rejected', at: Date.now() + 1500 },
      }));
      setInternalWaitingList((prev) => prev.filter((p) => p.userId !== userId));
      if (onRejectWaitingUser) {
        await onRejectWaitingUser(userId);
        return;
      }
      await rejectServerWaitingRoom(cleanRoomName, userId, { eventId, courseId });
      if (eventId) {
        await rejectWaitingRoomUser(eventId, userId);
      }
    },
    [onRejectWaitingUser, cleanRoomName, eventId, courseId, rejectWaitingRoomUser]
  );

  const effectiveAcceptAllWaiting = useCallback(async () => {
    const nowPlus = Date.now() + 1500;
    setInternalResolvedWaitingMap((prev) => {
      const next = { ...prev };
      mergedWaitingParticipants.forEach((wp) => {
        next[wp.userId] = { status: 'admitted', at: nowPlus };
      });
      return next;
    });
    setInternalWaitingList([]);
    if (onAcceptAllWaiting) {
      await onAcceptAllWaiting();
      return;
    }
    await admitServerWaitingRoom(cleanRoomName, undefined, true, { eventId, courseId });
    if (eventId) {
      await acceptAllWaitingRoom(eventId);
    }
  }, [mergedWaitingParticipants, onAcceptAllWaiting, cleanRoomName, eventId, courseId, acceptAllWaitingRoom]);

  const attendeeJoinUrl = useMemo(
    () => getShortAttendeeJoinUrl(cleanRoomName, courseId, eventId),
    [cleanRoomName, courseId, eventId]
  );

  const speakerJoinUrl = useMemo(
    () => getShortSpeakerJoinUrl(cleanRoomName, courseId, eventId),
    [cleanRoomName, courseId, eventId]
  );

  const copyTextCrossBrowser = async (text: string): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fallback below */
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyAttendeeLink = async () => {
    const ok = await copyTextCrossBrowser(attendeeJoinUrl);
    if (ok) {
      setCopiedAttendeeUrl(true);
      setTimeout(() => setCopiedAttendeeUrl(false), 2500);
    }
  };

  const handleCopySpeakerLink = async () => {
    const ok = await copyTextCrossBrowser(speakerJoinUrl);
    if (ok) {
      setCopiedSpeakerUrl(true);
      setTimeout(() => setCopiedSpeakerUrl(false), 2500);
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
    const applyMessages = (incoming: PersistedRoomChatMessage[]) => {
      if (!active || incoming.length === 0) return;
      const mapped: ChatMessage[] = incoming.map((m) => ({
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
    };

    void fetchPersistentRoomChat(effectiveRoomName, { courseId, eventId }).then(applyMessages);
    const unsubscribeCloudChat = subscribePersistentRoomChat(effectiveRoomName, applyMessages);

    return () => {
      active = false;
      unsubscribeCloudChat();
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
  const handleRecordingAuthReceivedRef = useRef<
    (payload: {
      mode?: 'none' | 'moderators' | 'all';
      declinedIdentity?: string | null;
    }) => void
  >(() => {});
  const handleRecordingRequestReceivedRef = useRef<
    (req: {
      identity: string;
      userId?: string;
      displayName: string;
      role?: string;
      isModerator?: boolean;
      requestedAt: number;
    }) => void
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
      handRaised?: boolean;
      handRaisedAt?: number;
      isScreenSharing?: boolean;
      cameraOrientation?: CameraOrientation;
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
      if (Boolean(a.isScreenSharing) !== Boolean(b.isScreenSharing)) return a.isScreenSharing ? -1 : 1;
      if (Boolean(a.handRaised) !== Boolean(b.handRaised)) return a.handRaised ? -1 : 1;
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
  const remoteScreenSharer = useMemo(
    () => prioritizedRemoteParticipants.find((p) => p.isScreenSharing) || null,
    [prioritizedRemoteParticipants]
  );

  const nativeParticipantsModel = useMemo(() => {
    const nQuery = nativeParticipantSearch.trim().toLowerCase();
    const filteredNative = nQuery
      ? prioritizedRemoteParticipants.filter((p) =>
          `${p.displayName} ${p.role || ''}`.toLowerCase().includes(nQuery)
        )
      : prioritizedRemoteParticipants;
    const displayedNative = filteredNative.slice(0, nativeParticipantLimit);
    const nativeRaisedTotal =
      (handRaised ? 1 : 0) +
      remoteParticipants.reduce((acc, p) => acc + (p.handRaised ? 1 : 0), 0);

    const raisedNativeRemote = displayedNative
      .filter((p) => Boolean(p.handRaised))
      .sort(
        (a, b) =>
          (a.handRaisedAt ?? Number.MAX_SAFE_INTEGER) -
          (b.handRaisedAt ?? Number.MAX_SAFE_INTEGER)
      );
    const regularNativeRemote = displayedNative.filter((p) => !p.handRaised);

    const orderedEntries: Array<
      { type: 'local' } | { type: 'remote'; peer: (typeof displayedNative)[number] }
    > = [];
    const raisedEntries: Array<{
      at: number;
      item: { type: 'local' } | { type: 'remote'; peer: (typeof displayedNative)[number] };
    }> = [];
    if (handRaised) {
      raisedEntries.push({
        at: localHandRaisedAt ?? Number.MAX_SAFE_INTEGER,
        item: { type: 'local' },
      });
    }
    raisedNativeRemote.forEach((peer) => {
      raisedEntries.push({
        at: peer.handRaisedAt ?? Number.MAX_SAFE_INTEGER,
        item: { type: 'remote', peer },
      });
    });
    raisedEntries.sort((a, b) => a.at - b.at);
    raisedEntries.forEach((entry) => orderedEntries.push(entry.item));
    if (!handRaised) {
      orderedEntries.push({ type: 'local' });
    }
    regularNativeRemote.forEach((peer) => orderedEntries.push({ type: 'remote', peer }));

    return {
      filteredNative,
      displayedNative,
      nativeRaisedTotal,
      orderedEntries,
    };
  }, [
    nativeParticipantSearch,
    prioritizedRemoteParticipants,
    nativeParticipantLimit,
    handRaised,
    localHandRaisedAt,
    remoteParticipants,
  ]);

  const myUserId = useMemo(() => {
    return `${(resolvedAccountUserId || displayName || 'guest')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 24)}_${sessionInstanceId}`;
  }, [resolvedAccountUserId, displayName, sessionInstanceId]);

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

  // Deterministic per-account LiveKit identity stabilized at mount so:
  // 1) Auth refreshes never trigger mid-call reconnects, and
  // 2) LiveKit Cloud natively enforces single-session per user across all nodes via DUPLICATE_IDENTITY
  //    without relying on single-instance Node RAM locks.
  const [uniqueParticipantIdentity] = useState<string>(() => {
    const cleanBase =
      (participantName || currentUser?.name || currentUser?.email || 'Participant')
        .replace(/[^\w\s.-]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 26) || 'Participant';
    const speakerPrefix = isGuestSpeaker || userRole === 'guest_speaker' || userRole === 'speaker' ? '[Speaker] ' : '';
    const deterministicSeed = (
      resolvedAccountUserId ||
      (effectiveEmail ? effectiveEmail.trim().toLowerCase() : '')
    ).trim();
    let suffix = sessionInstanceId;
    if (deterministicSeed) {
      let hash = 2166136261;
      for (let i = 0; i < deterministicSeed.length; i++) {
        hash ^= deterministicSeed.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      suffix = (hash >>> 0).toString(36).padStart(6, '0').slice(0, 7);
    }
    return `${speakerPrefix}${cleanBase} - ${suffix}`;
  });
  const callSessionStartedAtRef = useRef<number>(Date.now());

  const canShareScreen = useMemo(() => {
    if (canEndCallForEveryone || isSpeaker) return true;
    return authorizedScreenSharers.some(
      (id) =>
        id === myUserId ||
        id === uniqueParticipantIdentity ||
        (Boolean(currentUser?.id) && id === currentUser?.id)
    );
  }, [canEndCallForEveryone, isSpeaker, authorizedScreenSharers, myUserId, uniqueParticipantIdentity, currentUser?.id]);

  const isLocalModerator = useMemo(() => {
    if (canEndCallForEveryone) return false;
    return matchesModeratorEntry(
      roomModerators,
      uniqueParticipantIdentity,
      myUserId,
      currentUser?.id,
      displayName
    );
  }, [canEndCallForEveryone, roomModerators, uniqueParticipantIdentity, myUserId, currentUser?.id, displayName]);

  const canRecordSession = useMemo(() => {
    if (canEndCallForEveryone) return true;
    if (recordingPermissionMode === 'all') return true;
    if (recordingPermissionMode === 'moderators') return isLocalModerator;
    return false;
  }, [canEndCallForEveryone, recordingPermissionMode, isLocalModerator]);

  const canModerateCall = canEndCallForEveryone || isLocalModerator;
  const isLocalModeratorRef = useRef<boolean>(isLocalModerator);
  useEffect(() => {
    isLocalModeratorRef.current = isLocalModerator;
  }, [isLocalModerator]);

  const handleModeratorsUpdated = useCallback(
    (incoming: RoomModeratorEntry[]) => {
      const normalized = Array.isArray(incoming) ? incoming.slice(0, MAX_LIVE_MODERATORS) : [];
      const wasLocalMod = isLocalModeratorRef.current;
      const isNowLocalMod =
        !canEndCallForEveryone &&
        matchesModeratorEntry(
          normalized,
          uniqueParticipantIdentity,
          myUserId,
          currentUser?.id,
          displayName
        );
      setRoomModerators(normalized);
      if (!canEndCallForEveryone) {
        if (!wasLocalMod && isNowLocalMod) {
          setMediaDeviceWarning(
            'The host granted you Moderator access. You can now admit waiting room participants and turn off participants’ microphones or cameras.'
          );
        } else if (wasLocalMod && !isNowLocalMod) {
          setMediaDeviceWarning('Your Moderator access was removed by the host.');
        }
      }
    },
    [canEndCallForEveryone, uniqueParticipantIdentity, myUserId, currentUser?.id, displayName]
  );

  const handleModeratorsUpdatedRef = useRef(handleModeratorsUpdated);
  useEffect(() => {
    handleModeratorsUpdatedRef.current = handleModeratorsUpdated;
  }, [handleModeratorsUpdated]);

  // Fetch initial moderator roster on join/room resolution
  useEffect(() => {
    if (!effectiveRoomName) return;
    let active = true;
    fetchRoomModerators(effectiveRoomName, { courseId, eventId })
      .then((mods) => {
        if (active && Array.isArray(mods)) {
          setRoomModerators(mods.slice(0, MAX_LIVE_MODERATORS));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [effectiveRoomName, courseId, eventId]);

  // Pull server waiting list for Hosts AND assigned Live Moderators
  useEffect(() => {
    if (!canModerateCall || !cleanRoomName) return;
    let active = true;

    const pullWaiting = () => {
      fetchServerWaitingRoom(cleanRoomName, { courseId, eventId })
        .then((res) => {
          if (!active || !Array.isArray(res?.waiting)) return;
          setInternalWaitingList(
            res.waiting.map((w) => ({
              userId: w.userId,
              name: w.name,
              email: w.email,
              role: (w.isGuestSpeaker ? 'guest_speaker' : w.role || 'guest') as EventWaitingParticipant['role'],
              isGuestSpeaker: Boolean(w.isGuestSpeaker),
              requestedAt: w.requestedAt ? new Date(w.requestedAt).toISOString() : new Date().toISOString(),
              status: 'waiting',
            }))
          );
        })
        .catch(() => {});
    };

    pullWaiting();
    const timer = window.setInterval(pullWaiting, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [canModerateCall, cleanRoomName, courseId, eventId]);

  // Hard-silence helper for Native WebRTC: disables, stops, removes local mic tracks AND nulls every peer audio sender
  const silenceNativeMicTracks = useCallback(async () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      audioTracks.forEach((track) => {
        track.enabled = false;
        try {
          track.stop();
        } catch {
          /* ignore */
        }
        try {
          localStreamRef.current?.removeTrack(track);
        } catch {
          /* ignore */
        }
      });
    }
    const senderPromises: Array<Promise<void>> = [];
    for (const pc of peerConnectionsRef.current.values()) {
      for (const sender of pc.getSenders()) {
        if (sender.track && sender.track.kind === 'audio') {
          sender.track.enabled = false;
          try {
            sender.track.stop();
          } catch {
            /* ignore */
          }
          senderPromises.push(sender.replaceTrack(null).catch(() => {}));
        }
      }
      for (const transceiver of pc.getTransceivers()) {
        const isAudioTransceiver =
          transceiver.sender?.track?.kind === 'audio' ||
          transceiver.receiver?.track?.kind === 'audio';
        if (isAudioTransceiver && transceiver.sender?.track) {
          transceiver.sender.track.enabled = false;
          senderPromises.push(transceiver.sender.replaceTrack(null).catch(() => {}));
        }
      }
    }
    if (senderPromises.length > 0) {
      await Promise.allSettled(senderPromises);
    }
  }, []);

  // Dedicated LiveKit Room instance pre-configured for Google-Meet-surpassing resilience,
  // 16-step seamless ICE/signal recovery, 3-tier simulcast, backup codec fallback, and RED/DTX voice protection.
  const lkRoom = useMemo(() => {
    const retryDelaysMs = [
      250, 500, 900, 1400, 2000, 2500, 3000, 3500,
      4000, 4500, 5000, 5000, 5000, 5000, 5000, 5000,
    ];
    return new Room({
      // Disable adaptiveStream auto-pause so remote video keeps streaming smoothly in floating PiP, OS PiP, and background transitions
      adaptiveStream: false,
      dynacast: true,
      singlePeerConnection: false,
      stopLocalTrackOnUnpublish: true,
      disconnectOnPageLeave: false,
      reconnectPolicy: {
        nextRetryDelayInMs: (context) => {
          // Keep retrying smoothly up to 60 attempts (~5 minutes) so screen-off or cellular switches never permanently drop the user
          if (context.retryCount >= 60) return null;
          return retryDelaysMs[Math.min(context.retryCount, retryDelaysMs.length - 1)];
        },
      },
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
        videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        backupCodec: true,
        audioPreset: AudioPresets.speech,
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

  const connectedCallInIdentifiers = useMemo(() => {
    const ids = new Set<string>();
    const addId = (val?: string | null) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      ids.add(clean);
      const stripped = stripParticipantIdentitySuffix(clean);
      if (stripped) ids.add(stripped);
    };
    addId(currentUser?.id);
    addId(currentUser?.email);
    addId(displayName);
    addId(myUserId);
    for (const [identity, profile] of Object.entries(liveKitProfiles)) {
      addId(identity);
      addId(profile?.displayName);
      addId((profile as { userId?: string })?.userId);
      addId((profile as { email?: string })?.email);
    }
    if (lkRoom?.remoteParticipants) {
      for (const remote of lkRoom.remoteParticipants.values()) {
        addId(remote.identity);
        addId(remote.name);
        if (remote.metadata) {
          try {
            const meta = JSON.parse(remote.metadata) as { userId?: string; email?: string; displayName?: string };
            addId(meta.userId);
            addId(meta.email);
            addId(meta.displayName);
          } catch {
            /* ignore non-JSON metadata */
          }
        }
      }
    }
    for (const p of remoteParticipants) {
      addId(p.id);
      addId(p.displayName);
    }
    return Array.from(ids);
  }, [currentUser?.id, currentUser?.email, displayName, myUserId, liveKitProfiles, lkRoom, remoteParticipants, isCallInModalOpen]);

  useEffect(() => {
    if (isConnecting || Boolean(sessionAccessError)) return;
    if (useLiveKitRoom && !token) return;
    let disposed = false;

    let probeCycle = 0;

    const runHealthProbe = async () => {
      if (disposed || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsBrowserOffline(true);
        return;
      }
      probeCycle += 1;

      // Refresh browser navigator.connection metrics if available
      type BrowserNetworkConnection = { effectiveType?: string; downlink?: number };
      const navConn = (navigator as Navigator & { connection?: BrowserNetworkConnection }).connection;
      if (navConn) {
        if (typeof navConn.effectiveType === 'string') setNetworkEffectiveType(navConn.effectiveType);
        if (typeof navConn.downlink === 'number') setNetworkDownlinkMbps(navConn.downlink);
      }

      let rtcRttMs: number | null = null;
      let hasWebRtcPacketLoss = false;
      const activeRoom = lkRoomRef.current;
      if (useLiveKitRoom && activeRoom && activeRoom.state === ConnectionState.Connected) {
        try {
          const candidateTracks: Array<{ getRTCStatsReport?: () => Promise<RTCStatsReport | undefined> }> = [];
          for (const pub of activeRoom.localParticipant.trackPublications.values()) {
            if (pub.track) candidateTracks.push(pub.track);
          }
          if (candidateTracks.length === 0) {
            for (const remote of activeRoom.remoteParticipants.values()) {
              for (const pub of remote.trackPublications.values()) {
                if (pub.track) {
                  candidateTracks.push(pub.track);
                  break;
                }
              }
              if (candidateTracks.length > 0) break;
            }
          }
          for (const track of candidateTracks.slice(0, 2)) {
            const report = await track.getRTCStatsReport?.();
            if (!report) continue;
            report.forEach((stat: Record<string, unknown>) => {
              if (stat.type === 'remote-inbound-rtp' || stat.type === 'candidate-pair') {
                const rttSec =
                  typeof stat.roundTripTime === 'number'
                    ? stat.roundTripTime
                    : typeof stat.currentRoundTripTime === 'number'
                    ? stat.currentRoundTripTime
                    : null;
                if (rttSec !== null && rttSec > 0) {
                  const measured = Math.round(rttSec * 1000);
                  if (rtcRttMs === null || measured > rtcRttMs) rtcRttMs = measured;
                }
                if (typeof stat.fractionLost === 'number' && stat.fractionLost >= 0.06) {
                  hasWebRtcPacketLoss = true;
                }
              }
            });
          }
        } catch {
          /* ignore optional WebRTC stats errors */
        }
      }

      if (disposed) return;

      // When LiveKit WebRTC stats already provide live RTT, skip hitting /api/health except every 3rd cycle
      if (rtcRttMs !== null && probeCycle % 3 !== 1) {
        setIsBrowserOffline(false);
        setNetworkRttMs(rtcRttMs);
        setConsecutiveSlowPings((prev) =>
          rtcRttMs! >= 450 || hasWebRtcPacketLoss ? Math.min(prev + 1, 6) : 0
        );
        return;
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3200);
      const started = performance.now();
      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(timeoutId);
        if (disposed) return;
        const httpRtt = Math.max(1, Math.round(performance.now() - started));
        const effectiveRtt = rtcRttMs !== null ? Math.max(httpRtt, rtcRttMs) : httpRtt;

        if (res.ok) {
          setIsBrowserOffline(false);
          setNetworkRttMs(effectiveRtt);
          setConsecutiveSlowPings((prev) =>
            effectiveRtt >= 450 || hasWebRtcPacketLoss ? Math.min(prev + 1, 6) : 0
          );
        } else {
          setConsecutiveSlowPings((prev) => Math.min(prev + 1, 6));
        }
      } catch {
        window.clearTimeout(timeoutId);
        if (disposed) return;
        setNetworkRttMs(3200);
        setConsecutiveSlowPings((prev) => Math.min(prev + 1, 6));
      }
    };

    const initialJitterMs = 3000 + Math.floor(Math.random() * 10000);
    const initialTimer = window.setTimeout(() => {
      void runHealthProbe();
    }, initialJitterMs);
    const intervalId = window.setInterval(() => {
      void runHealthProbe();
    }, 25000);

    return () => {
      disposed = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [useLiveKitRoom, token, isConnecting, sessionAccessError]);

  useEffect(() => {
    let countTimer: number | null = null;
    const flushCount = () => {
      countTimer = null;
      const nextCount = lkRoom.remoteParticipants.size + 1;
      setLkParticipantCount((prev) => (prev === nextCount ? prev : nextCount));
    };
    const scheduleCount = () => {
      if (countTimer !== null) return;
      countTimer = window.setTimeout(flushCount, 350);
    };
    flushCount();
    lkRoom.on(RoomEvent.Connected, flushCount);
    lkRoom.on(RoomEvent.ParticipantConnected, scheduleCount);
    lkRoom.on(RoomEvent.ParticipantDisconnected, scheduleCount);
    lkRoom.on(RoomEvent.Disconnected, flushCount);
    return () => {
      if (countTimer !== null) {
        window.clearTimeout(countTimer);
      }
      lkRoom.off(RoomEvent.Connected, flushCount);
      lkRoom.off(RoomEvent.ParticipantConnected, scheduleCount);
      lkRoom.off(RoomEvent.ParticipantDisconnected, scheduleCount);
      lkRoom.off(RoomEvent.Disconnected, flushCount);
    };
  }, [lkRoom]);

  const toggleScreenShareRef = useRef<(() => Promise<void>) | null>(null);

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

  const loadedTokenKeyRef = useRef<string | null>(null);

  // Mark active live call globally so background release-check never reloads the page mid-call,
  // and enable smooth background Picture-in-Picture (PiP) when leaving the call interface or sharing another screen.
  const tokenRef = useRef<string | null>(null);
  const lkReconnectAttemptsRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const lkReconnectTimerRef = useRef<number | null>(null);
  const isManualRefreshDisconnectRef = useRef<boolean>(false);
  const silentReconnectLiveKitRef = useRef<() => Promise<void>>(async () => {});
  const isInBreakoutRegularModeRef = useRef(false);

  const clearScheduledLiveKitReconnect = useCallback(() => {
    if (lkReconnectTimerRef.current !== null) {
      window.clearTimeout(lkReconnectTimerRef.current);
      lkReconnectTimerRef.current = null;
    }
  }, []);

  const scheduleSilentReconnectLiveKit = useCallback((delayMs: number) => {
    clearScheduledLiveKitReconnect();
    const baseDelay = Math.max(0, delayMs);
    const jitteredDelay = Math.round(baseDelay * (0.75 + Math.random() * 0.6) + Math.random() * 600);
    lkReconnectTimerRef.current = window.setTimeout(() => {
      lkReconnectTimerRef.current = null;
      if (
        !isEndingSessionRef.current &&
        !isManualRefreshDisconnectRef.current &&
        !isInBreakoutRegularModeRef.current &&
        isMountedActiveRef.current
      ) {
        void silentReconnectLiveKitRef.current();
      }
    }, jitteredDelay);
  }, [clearScheduledLiveKitReconnect]);

  // Dedicated canvas-backed PiP bridge video & screen-off media resilience refs
  const pipBridgeVideoRef = useRef<HTMLVideoElement | null>(null);
  const desiredLkMicEnabledRef = useRef<boolean>(initialAudioEnabled);
  const desiredLkCamEnabledRef = useRef<boolean>(initialVideoEnabled);
  const enterSystemPiPRef = useRef<() => Promise<boolean>>(async () => false);
  const callEndedByHostNoticeRef = useRef<boolean>(callEndedByHostNotice);
  const sessionDisplayTitleRef = useRef<string>(sessionDisplayTitle);
  const isEventCallRef = useRef<boolean>(isEventCall);
  const cleanRoomNameRef = useRef<string>(cleanRoomName);
  const onPiPMediaStateChangeRef = useRef(onPiPMediaStateChange);

  useEffect(() => {
    callEndedByHostNoticeRef.current = callEndedByHostNotice;
    sessionDisplayTitleRef.current = sessionDisplayTitle;
    isEventCallRef.current = isEventCall;
    cleanRoomNameRef.current = cleanRoomName;
    onPiPMediaStateChangeRef.current = onPiPMediaStateChange;
  }, [callEndedByHostNotice, sessionDisplayTitle, isEventCall, cleanRoomName, onPiPMediaStateChange]);

  // Sync live mic/camera state to PersistentLiveCallHost PiP buttons & OS MediaSession indicators
  useEffect(() => {
    const micEnabled = !isMuted;
    const camEnabled = !isVideoOff;
    onPiPMediaStateChangeRef.current?.({ micEnabled, camEnabled });
    try {
      const navMs = (navigator as Navigator & {
        mediaSession?: {
          setMicrophoneActive?: (active: boolean) => void;
          setCameraActive?: (active: boolean) => void;
        };
      }).mediaSession;
      navMs?.setMicrophoneActive?.(micEnabled);
      navMs?.setCameraActive?.(camEnabled);
    } catch {
      /* ignore unsupported MediaSession indicators */
    }
  }, [isMuted, isVideoOff]);

  // Expose PiP mic/camera/system-PiP triggers to PersistentLiveCallHost
  const togglePiPMicRef = useRef<() => void>(() => {});
  const togglePiPCamRef = useRef<() => void>(() => {});
  const handleLeaveRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!pipControlsRef) return;
    pipControlsRef.current = {
      toggleMic: () => togglePiPMicRef.current(),
      toggleCam: () => togglePiPCamRef.current(),
      enterSystemPiP: () => enterSystemPiPRef.current(),
    };
    return () => {
      pipControlsRef.current = null;
    };
  }, [pipControlsRef]);

  // Track user's intended mic & camera state ONLY while page is visible so OS screen-lock
  // or background hardware track terminations never erase the user's intent to keep mic/camera active.
  useEffect(() => {
    const syncDesiredFromLocal = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const lp = lkRoom.localParticipant;
      if (!lp) return;
      desiredLkMicEnabledRef.current = lp.isMicrophoneEnabled;
      desiredLkCamEnabledRef.current = lp.isCameraEnabled;
      onPiPMediaStateChangeRef.current?.({
        micEnabled: lp.isMicrophoneEnabled,
        camEnabled: lp.isCameraEnabled,
      });
    };
    lkRoom.on(RoomEvent.LocalTrackPublished, syncDesiredFromLocal);
    lkRoom.on(RoomEvent.LocalTrackUnpublished, syncDesiredFromLocal);
    lkRoom.on(RoomEvent.TrackMuted, syncDesiredFromLocal);
    lkRoom.on(RoomEvent.TrackUnmuted, syncDesiredFromLocal);
    return () => {
      lkRoom.off(RoomEvent.LocalTrackPublished, syncDesiredFromLocal);
      lkRoom.off(RoomEvent.LocalTrackUnpublished, syncDesiredFromLocal);
      lkRoom.off(RoomEvent.TrackMuted, syncDesiredFromLocal);
      lkRoom.off(RoomEvent.TrackUnmuted, syncDesiredFromLocal);
    };
  }, [lkRoom]);

  // Single-mount call-lifetime engine for:
  // 1) Screen-off & background audio keepalive + Wake Lock
  // 2) Synchronous MediaSession & visibilitychange auto-PiP (without tearing down on mic/cam toggles!)
  // 3) Native Android/Capacitor/WebView foreground-service & PiP hooks
  // 4) Automatic microphone & camera track recovery if OS suspends hardware while screen is off
  useEffect(() => {
    if (typeof window === 'undefined') return;
    type NativeBridgeWindow = Window & {
      __BP_ACTIVE_LIVE_CALL__?: boolean;
      Android?: {
        setLiveCallActive?: (active: boolean, title?: string) => void;
        enterPictureInPicture?: () => void;
      };
      ReactNativeWebView?: {
        postMessage?: (msg: string) => void;
      };
      webkit?: {
        messageHandlers?: {
          backpackCall?: { postMessage?: (payload: Record<string, unknown>) => void };
        };
      };
    };
    const win = window as unknown as NativeBridgeWindow;
    win.__BP_ACTIVE_LIVE_CALL__ = true;

    const notifyNativeBridge = (active: boolean, requestPiP = false) => {
      const title = sessionDisplayTitleRef.current || 'Backpack Live Call';
      const room = cleanRoomNameRef.current || '';
      try {
        window.dispatchEvent(
          new CustomEvent('bp:live-call-state', {
            detail: { active, roomName: room, title, requestPiP },
          }),
        );
      } catch {
        /* ignore */
      }
      try {
        win.Android?.setLiveCallActive?.(active, title);
        if (active && requestPiP) {
          win.Android?.enterPictureInPicture?.();
        }
      } catch {
        /* ignore */
      }
      try {
        win.ReactNativeWebView?.postMessage?.(
          JSON.stringify({ type: 'bp-live-call-state', active, roomName: room, title, requestPiP }),
        );
      } catch {
        /* ignore */
      }
      try {
        win.webkit?.messageHandlers?.backpackCall?.postMessage?.({
          type: 'bp-live-call-state',
          active,
          roomName: room,
          title,
          requestPiP,
        });
      } catch {
        /* ignore */
      }
    };
    notifyNativeBridge(true, false);

    // 1. Silent Background Audio Keepalive (prevents Android/iOS OS from suspending WebRTC audio/mic when screen turns off)
    let keepaliveAudioCtx: AudioContext | null = null;
    let keepaliveAudioEl: HTMLAudioElement | null = null;
    const startSilentBackgroundKeepalive = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!keepaliveAudioCtx || keepaliveAudioCtx.state === 'closed') {
          keepaliveAudioCtx = new AudioCtx();
          const osc = keepaliveAudioCtx.createOscillator();
          const gain = keepaliveAudioCtx.createGain();
          osc.frequency.value = 180;
          gain.gain.value = 0.00001; // Inaudible keepalive pulse for mobile OS audio session
          osc.connect(gain);
          if (typeof keepaliveAudioCtx.createMediaStreamDestination === 'function') {
            const dest = keepaliveAudioCtx.createMediaStreamDestination();
            gain.connect(dest);
            keepaliveAudioEl = document.createElement('audio');
            keepaliveAudioEl.setAttribute('playsinline', 'true');
            keepaliveAudioEl.autoplay = true;
            keepaliveAudioEl.muted = false;
            keepaliveAudioEl.volume = 0.01;
            keepaliveAudioEl.srcObject = dest.stream;
            void keepaliveAudioEl.play().catch(() => {});
          } else {
            gain.connect(keepaliveAudioCtx.destination);
          }
          osc.start();
        }
        if (keepaliveAudioCtx.state === 'suspended') {
          void keepaliveAudioCtx.resume().catch(() => {});
        }
        if (keepaliveAudioEl && keepaliveAudioEl.paused) {
          void keepaliveAudioEl.play().catch(() => {});
        }
      } catch {
        /* ignore browser autoplay policies until gesture */
      }
    };

    // 2. Screen Wake Lock (prevents accidental screen sleep while actively watching; gracefully re-acquired on wake)
    let wakeLockSentinel: { release: () => Promise<void>; addEventListener?: (t: string, cb: () => void) => void } | null = null;
    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: {
            request: (type: 'screen') => Promise<{
              release: () => Promise<void>;
              addEventListener?: (t: string, cb: () => void) => void;
            }>;
          };
        };
        if (nav.wakeLock && document.visibilityState === 'visible' && !wakeLockSentinel) {
          const sentinel = await nav.wakeLock.request('screen');
          wakeLockSentinel = sentinel;
          sentinel.addEventListener?.('release', () => {
            if (wakeLockSentinel === sentinel) {
              wakeLockSentinel = null;
            }
          });
        }
      } catch {
        /* ignore unsupported or permission-denied wake lock */
      }
    };
    void requestWakeLock();

    // 3. Direct-Stream + Canvas Fallback PiP Bridge (guarantees 30fps live video PiP AND audio-only PiP)
    let pipCanvas: HTMLCanvasElement | null = null;
    let pipDrawTimer: number | null = null;
    let pipCanvasStream: MediaStream | null = null;
    let bridgeUsingDirectStream = false;

    const findBestCallVideoForPiP = (): HTMLVideoElement | null => {
      const root = containerRef.current;
      if (!root) return null;
      const videos = Array.from(root.querySelectorAll<HTMLVideoElement>('video')).filter(
        (v) => v !== pipBridgeVideoRef.current,
      );
      const activeVideos = videos.filter(
        (v) =>
          v.readyState >= 2 &&
          v.videoWidth > 0 &&
          v.videoHeight > 0 &&
          !v.disablePictureInPicture &&
          v.srcObject instanceof MediaStream &&
          (v.srcObject as MediaStream).getVideoTracks().some((t) => t.readyState === 'live'),
      );
      if (activeVideos.length === 0) return null;
      // Prefer a remote or screen-share video over muted self-view if available
      const nonLocal = activeVideos.find((v) => !v.muted) || activeVideos[0];
      return nonLocal || activeVideos[0];
    };

    const ensurePiPBridgeVideoReady = () => {
      const bridgeEl = pipBridgeVideoRef.current;
      if (!bridgeEl) return;
      try {
        const liveVideo = findBestCallVideoForPiP();
        // If a real live video MediaStream is active, mirror it directly so C++ compositor streams 30fps even in background!
        if (liveVideo && liveVideo.srcObject instanceof MediaStream) {
          const liveTracks = liveVideo.srcObject.getVideoTracks().filter((t) => t.readyState === 'live');
          if (liveTracks.length > 0) {
            if (bridgeEl.srcObject !== liveVideo.srcObject) {
              bridgeEl.srcObject = liveVideo.srcObject;
              bridgeUsingDirectStream = true;
            }
            bridgeEl.disablePictureInPicture = false;
            (bridgeEl as HTMLVideoElement & { autoPictureInPicture?: boolean }).autoPictureInPicture = true;
            if (bridgeEl.paused) {
              void bridgeEl.play().catch(() => {});
            }
            return;
          }
        }

        // Audio-only fallback: render clean live call status card on canvas stream
        if (!pipCanvas) {
          pipCanvas = document.createElement('canvas');
          pipCanvas.width = 320;
          pipCanvas.height = 180;
        }
        const ctx = pipCanvas.getContext('2d');
        const renderBridgeFrame = () => {
          if (!ctx || !pipCanvas || bridgeUsingDirectStream) return;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, pipCanvas.width, pipCanvas.height);
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(24, 28, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#94a3b8';
          ctx.font = 'bold 12px sans-serif';
          ctx.fillText('BACKPACK LIVE CALL', 38, 32);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 16px sans-serif';
          const titleText = (sessionDisplayTitleRef.current || 'Live Call').slice(0, 26);
          ctx.fillText(titleText, 24, 96);
          ctx.fillStyle = '#cbd5e1';
          ctx.font = '12px sans-serif';
          ctx.fillText(
            isMutedRef.current ? 'Mic muted · Call active' : 'Mic live · Call active',
            24,
            124,
          );
        };

        bridgeUsingDirectStream = false;
        renderBridgeFrame();
        if (!pipCanvasStream && typeof pipCanvas.captureStream === 'function') {
          pipCanvasStream = pipCanvas.captureStream(10);
        }
        if (pipCanvasStream && bridgeEl.srcObject !== pipCanvasStream) {
          bridgeEl.srcObject = pipCanvasStream;
        }
        bridgeEl.disablePictureInPicture = false;
        (bridgeEl as HTMLVideoElement & { autoPictureInPicture?: boolean }).autoPictureInPicture = true;
        if (bridgeEl.paused) {
          void bridgeEl.play().catch(() => {});
        }
        if (pipDrawTimer === null) {
          pipDrawTimer = window.setInterval(renderBridgeFrame, 1000);
        }
      } catch {
        /* ignore canvas capture errors on unsupported engines */
      }
    };

    const markVideosAutoPiP = () => {
      const root = containerRef.current;
      if (!root) return;
      root.querySelectorAll<HTMLVideoElement>('video').forEach((v) => {
        try {
          v.disablePictureInPicture = false;
          (v as HTMLVideoElement & { autoPictureInPicture?: boolean }).autoPictureInPicture = true;
        } catch {
          /* ignore unsupported browser properties */
        }
      });
      ensurePiPBridgeVideoReady();
    };

    // IMPORTANT: Call requestPictureInPicture() SYNCHRONOUSLY (zero awaits before it!) so
    // Chrome's MediaSession enterpictureinpicture auto-PiP and tap gestures succeed reliably.
    const enterSystemPiP = (): Promise<boolean> => {
      notifyNativeBridge(true, true);
      if (document.pictureInPictureElement) {
        return Promise.resolve(true);
      }
      if (!document.pictureInPictureEnabled) {
        return Promise.resolve(false);
      }
      const candidate = findBestCallVideoForPiP() || pipBridgeVideoRef.current;
      if (!candidate || typeof candidate.requestPictureInPicture !== 'function') {
        return Promise.resolve(false);
      }
      try {
        candidate.disablePictureInPicture = false;
        const pipPromise = candidate.requestPictureInPicture();
        return pipPromise
          .then(() => true)
          .catch(() => {
            const fallback = pipBridgeVideoRef.current;
            if (
              fallback &&
              fallback !== candidate &&
              typeof fallback.requestPictureInPicture === 'function'
            ) {
              return fallback
                .requestPictureInPicture()
                .then(() => true)
                .catch(() => false);
            }
            return false;
          });
      } catch {
        return Promise.resolve(false);
      }
    };
    enterSystemPiPRef.current = enterSystemPiP;

    let recoveringTracks = false;
    const recoverLocalMediaTracksOnWake = async () => {
      if (isEndingSessionRef.current || recoveringTracks) return;
      recoveringTracks = true;
      try {
        // Resume audio playback immediately so remote voices are heard right away after screen unlock
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          void audioCtxRef.current.resume().catch(() => {});
        }
        if (keepaliveAudioCtx && keepaliveAudioCtx.state === 'suspended') {
          void keepaliveAudioCtx.resume().catch(() => {});
        }
        if (useLiveKitRoomRef.current && lkRoomRef.current) {
          const room = lkRoomRef.current;
          void room.startAudio().catch(() => {});
          if (
            !callEndedByHostNoticeRef.current &&
            room.state === ConnectionState.Disconnected &&
            tokenRef.current
          ) {
            void silentReconnectLiveKitRef.current();
            return;
          }
          if (room.state === ConnectionState.Connected) {
            const lp = room.localParticipant;
            // If OS hardware killed or muted mic track while screen was off, re-publish cleanly
            const micPub = lp.getTrackPublication(Track.Source.Microphone);
            const micTrack = micPub?.track?.mediaStreamTrack;
            const micDead = !micTrack || micTrack.readyState === 'ended';
            if (desiredLkMicEnabledRef.current && (!lp.isMicrophoneEnabled || micDead)) {
              try {
                if (micDead && micPub?.track) {
                  await lp.setMicrophoneEnabled(false).catch(() => {});
                }
                await lp.setMicrophoneEnabled(true);
              } catch {
                /* ignore transient hardware busy */
              }
            }
            // If OS hardware killed camera track while screen was off, re-publish cleanly
            const camPub = lp.getTrackPublication(Track.Source.Camera);
            const camTrack = camPub?.track?.mediaStreamTrack;
            const camDead = !camTrack || camTrack.readyState === 'ended';
            if (desiredLkCamEnabledRef.current && (!lp.isCameraEnabled || camDead)) {
              try {
                if (camDead && camPub?.track) {
                  await lp.setCameraEnabled(false).catch(() => {});
                }
                await lp.setCameraEnabled(true);
              } catch {
                /* ignore transient hardware busy */
              }
            }
          }
        } else if (localStreamRef.current) {
          // WebRTC fallback mode: recover any OS-ended audio/video tracks after screen wake
          const stream = localStreamRef.current;
          const audioTrack = stream.getAudioTracks()[0];
          const videoTrack = stream.getVideoTracks()[0];
          const needAudio = !isMutedRef.current && (!audioTrack || audioTrack.readyState === 'ended');
          const needVideo = !isVideoOffRef.current && (!videoTrack || videoTrack.readyState === 'ended');
          if ((needAudio || needVideo) && navigator.mediaDevices?.getUserMedia) {
            try {
              const fresh = await navigator.mediaDevices.getUserMedia({
                audio: needAudio,
                video: needVideo,
              });
              for (const track of fresh.getTracks()) {
                stream.getTracks().forEach((old) => {
                  if (old.kind === track.kind && old.readyState === 'ended') {
                    stream.removeTrack(old);
                  }
                });
                stream.addTrack(track);
                for (const pc of peerConnectionsRef.current.values()) {
                  const sender = pc.getSenders().find((s) => s.track?.kind === track.kind);
                  if (sender) {
                    void sender.replaceTrack(track).catch(() => {});
                  }
                }
              }
            } catch {
              /* ignore hardware busy error */
            }
          }
        }

        // Ensure all live media elements resume playing after screen unlock or returning from PiP
        containerRef.current?.querySelectorAll<HTMLMediaElement>('audio, video').forEach((el) => {
          if (el.paused && el.srcObject) {
            void el.play().catch(() => {});
          }
        });
        markVideosAutoPiP();
      } finally {
        recoveringTracks = false;
      }
    };

    // Listen for unexpected OS hardware track termination (screen lock / Android camera pause)
    const watchedTracks = new Set<MediaStreamTrack>();
    const onUnexpectedTrackEnded = () => {
      if (isEndingSessionRef.current) return;
      if (document.visibilityState === 'visible') {
        void recoverLocalMediaTracksOnWake();
      }
    };
    const attachTrackRecoveryWatchers = () => {
      const lp = lkRoomRef.current?.localParticipant;
      if (lp) {
        const micTrack = lp.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
        const camTrack = lp.getTrackPublication(Track.Source.Camera)?.track?.mediaStreamTrack;
        for (const t of [micTrack, camTrack]) {
          if (t && !watchedTracks.has(t)) {
            watchedTracks.add(t);
            t.addEventListener('ended', onUnexpectedTrackEnded, { once: true });
          }
        }
      }
    };
    lkRoom.on(RoomEvent.LocalTrackPublished, attachTrackRecoveryWatchers);
    attachTrackRecoveryWatchers();

    markVideosAutoPiP();
    startSilentBackgroundKeepalive();
    const pipSyncTimer = window.setInterval(() => {
      markVideosAutoPiP();
      attachTrackRecoveryWatchers();
    }, 2500);

    // Unlock keepalive audio & PiP bridge on first pointer/key gesture inside call
    const unlockMediaOnGesture = () => {
      startSilentBackgroundKeepalive();
      ensurePiPBridgeVideoReady();
      void requestWakeLock();
    };
    window.addEventListener('pointerdown', unlockMediaOnGesture, { passive: true });
    window.addEventListener('keydown', unlockMediaOnGesture, { passive: true });

    // 4. Register MediaSession metadata & native OS action handlers (Android/iOS background audio + auto-PiP)
    try {
      const navMediaSession = (navigator as Navigator & {
        mediaSession?: {
          metadata?: unknown;
          playbackState?: 'none' | 'paused' | 'playing';
          setActionHandler?: (action: string, handler: (() => void) | null) => void;
        };
      }).mediaSession;
      if (navMediaSession) {
        try {
          if (typeof MediaMetadata !== 'undefined') {
            navMediaSession.metadata = new MediaMetadata({
              title: sessionDisplayTitleRef.current || 'Backpack Live Call',
              artist: 'Backpack Live Session',
              album: isEventCallRef.current ? 'Live Event' : 'Live Class',
            });
          }
          navMediaSession.playbackState = 'playing';
        } catch {
          /* ignore metadata error */
        }
        if (navMediaSession.setActionHandler) {
          try {
            navMediaSession.setActionHandler('enterpictureinpicture', () => {
              void enterSystemPiP();
            });
          } catch {
            /* browser may not support enterpictureinpicture action */
          }
          try {
            navMediaSession.setActionHandler('togglemicrophone', () => {
              togglePiPMicRef.current();
            });
          } catch {
            /* ignore unsupported action */
          }
          try {
            navMediaSession.setActionHandler('togglecamera', () => {
              togglePiPCamRef.current();
            });
          } catch {
            /* ignore unsupported action */
          }
          try {
            navMediaSession.setActionHandler('hangup', () => {
              void handleLeaveRef.current();
            });
          } catch {
            /* ignore unsupported action */
          }
        }
      }
    } catch {
      /* ignore */
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Screen turned off OR user switched to another app on phone:
        // NEVER disconnect; keep audio session alive & synchronously trigger system PiP
        startSilentBackgroundKeepalive();
        void enterSystemPiP();
      } else if (document.visibilityState === 'visible') {
        void requestWakeLock();
        void recoverLocalMediaTracksOnWake();
      }
    };

    const handleWindowBlur = () => {
      // On mobile browsers switching outside the app triggers blur before/alongside hidden
      startSilentBackgroundKeepalive();
      if (document.visibilityState === 'hidden') {
        void enterSystemPiP();
      }
    };

    const handleResumeOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock();
        void recoverLocalMediaTracksOnWake();
      }
    };

    const handleLeavePiP = () => {
      void recoverLocalMediaTracksOnWake();
    };

    const handleOffline = () => {
      setCallIssue({
        title: 'You Are Offline',
        message: 'Your device lost its internet connection.',
        fixHint: 'Reconnect to Wi-Fi or mobile data. We will reconnect automatically, or tap Rejoin Call once back online.',
      });
    };

    const handleOnline = () => {
      if (!useLiveKitRoomRef.current || isEndingSessionRef.current) return;
      // Only trigger reconnect & show banner if LiveKit actually dropped; never disrupt an already-connected/reconnecting room.
      if (lkRoomRef.current.state === ConnectionState.Disconnected) {
        setCallIssue({
          title: 'Back Online',
          message: 'Internet connection restored. Reconnecting you to the live call...',
          fixHint: 'If the stream does not resume in a few seconds, tap Rejoin Call.',
        });
        void silentReconnectLiveKitRef.current();
      } else {
        setCallIssue((prev) => (prev?.title === 'You Are Offline' ? null : prev));
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('resume', handleResumeOrFocus);
    document.addEventListener('leavepictureinpicture', handleLeavePiP);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleResumeOrFocus);
    window.addEventListener('pageshow', handleResumeOrFocus);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      win.__BP_ACTIVE_LIVE_CALL__ = false;
      notifyNativeBridge(false, false);
      lkRoom.off(RoomEvent.LocalTrackPublished, attachTrackRecoveryWatchers);
      watchedTracks.forEach((t) => {
        t.removeEventListener('ended', onUnexpectedTrackEnded);
      });
      watchedTracks.clear();
      window.clearInterval(pipSyncTimer);
      if (pipDrawTimer !== null) window.clearInterval(pipDrawTimer);
      if (pipCanvasStream) {
        pipCanvasStream.getTracks().forEach((t) => t.stop());
      }
      if (wakeLockSentinel) {
        void wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }
      if (keepaliveAudioEl) {
        keepaliveAudioEl.pause();
        keepaliveAudioEl.srcObject = null;
      }
      if (keepaliveAudioCtx && keepaliveAudioCtx.state !== 'closed') {
        void keepaliveAudioCtx.close().catch(() => {});
      }
      try {
        if (document.pictureInPictureElement) {
          void document.exitPictureInPicture().catch(() => {});
        }
      } catch {
        /* ignore */
      }
      window.removeEventListener('pointerdown', unlockMediaOnGesture);
      window.removeEventListener('keydown', unlockMediaOnGesture);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('resume', handleResumeOrFocus);
      document.removeEventListener('leavepictureinpicture', handleLeavePiP);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleResumeOrFocus);
      window.removeEventListener('pageshow', handleResumeOrFocus);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [lkRoom]);

  // Resilient connection watchdog: never kick users out while backgrounded or actively reconnecting;
  // clear in-call issues automatically as soon as LiveKit connects or reconnects.
  useEffect(() => {
    if (!useLiveKitRoom || !token || !resolvedWsUrl || !canConnectLiveKit) return;
    let settled = lkRoom.state === ConnectionState.Connected;
    const onConnected = () => {
      settled = true;
      isEndingSessionRef.current = false;
      isManualRefreshDisconnectRef.current = false;
      clearScheduledLiveKitReconnect();
      lkReconnectAttemptsRef.current = { count: 0, lastAt: 0 };
      setCallIssue(null);
      setSessionAccessError(null);
      setCallEndedByHostNotice(false);
      setIsDuplicateJoinBlocked(false);
      setMediaDeviceWarning((prev) =>
        prev && prev.toLowerCase().includes('reconnect') ? null : prev
      );
    };
    lkRoom.on(RoomEvent.Connected, onConnected);
    lkRoom.on(RoomEvent.Reconnected, onConnected);
    const watchdog = window.setTimeout(() => {
      if (
        !settled &&
        document.visibilityState === 'visible' &&
        lkRoomRef.current.state === ConnectionState.Disconnected &&
        !isEndingSessionRef.current
      ) {
        setCallIssue({
          title: 'Taking Longer Than Expected to Connect',
          message: 'Your browser has not completed the connection to the live media server yet.',
          fixHint: 'Check your internet stability or VPN/firewall settings, then tap Rejoin Call to connect immediately.',
        });
        void silentReconnectLiveKitRef.current();
      }
    }, 20000);
    return () => {
      lkRoom.off(RoomEvent.Connected, onConnected);
      lkRoom.off(RoomEvent.Reconnected, onConnected);
      window.clearTimeout(watchdog);
      clearScheduledLiveKitReconnect();
    };
  }, [useLiveKitRoom, token, resolvedWsUrl, canConnectLiveKit, lkRoom, clearScheduledLiveKitReconnect]);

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
  }, [useLiveKitRoom, lkRoom, initialAudioEnabled, initialVideoEnabled]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  useEffect(() => {
    const tokenKey = `${cleanRoomName}::${uniqueParticipantIdentity}`;
    if (tokenRef.current && loadedTokenKeyRef.current === tokenKey) {
      return;
    }
    let isMounted = true;

    async function loadToken() {
      setSessionAccessError(null);
      setCallIssue(null);
      setIsDuplicateJoinBlocked(false);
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
            rawUserId: resolvedAccountUserId,
            email: effectiveEmail,
            sessionId: sessionInstanceId,
            roomName: cleanRoomName,
            participantName: currentName,
            role: effectiveRole,
            isHost: isOriginalHost,
            isGuestSpeaker: isSpeaker,
            isGuest: effectiveRole === 'guest',
            cameraOrientation: cameraOrientationRef.current,
            courseId,
            eventId,
          }),
        });

        const data = await res.json();
        if (!isMounted) return;
        if (data?.roomName) {
          setServerCanonicalRoomName(String(data.roomName));
        }
        if (typeof data?.participantHintCount === 'number' && Number.isFinite(data.participantHintCount)) {
          setServerParticipantHintCount(Math.max(1, Math.round(data.participantHintCount)));
        }

        if (!res.ok || !data.token) {
          if (data.status === 'DUPLICATE_EMAIL_IN_CALL' || res.status === 409) {
            setIsDuplicateJoinBlocked(true);
            setCallIssue({
              title: 'Already Active in Another Tab or Device',
              message:
                data.error ||
                'This email address is already connected to this live call in another browser tab or device.',
              fixHint: 'Close the other tab or device in this call, then tap Rejoin Call to connect here instantly.',
            });
          } else if (data.status === 'INACTIVE_STUDENT_REJECTED' || data.error?.includes('Students cannot start')) {
            setCallIssue({
              title: isEventCall ? 'Waiting for Host to Start Event' : 'Waiting for Instructor to Start Class',
              message: isEventCall
                ? 'This live event has not been started or restarted by the host yet.'
                : 'Your instructor has not started or restarted this live class yet.',
              fixHint: 'Stay on this call screen and tap Rejoin Call as soon as the host starts the session.',
            });
          } else if (data.status === 'ENDED' || data.error?.includes('ended')) {
            setCallIssue({
              title: isEventCall ? 'Live Event Session Ended' : 'Live Class Session Ended',
              message: isEventCall
                ? 'This live event session is currently marked as ended by the host.'
                : 'This live class session is currently marked as ended by the instructor.',
              fixHint: 'If the host restarts the session, tap Rejoin Call to jump back in immediately.',
            });
          } else {
            setCallIssue({
              title: 'Could Not Connect to Call Room',
              message:
                data?.error ||
                'The server could not issue a live call connection token right now.',
              fixHint: 'Check your internet connection and tap Rejoin Call to reconnect instantly.',
            });
          }
          return;
        }

        const targetWs = data.livekitUrl || data.wsUrl || null;
        if (targetWs) {
          loadedTokenKeyRef.current = tokenKey;
          lkRoomRef.current.prepareConnection(targetWs, data.token).catch(() => {});
          setToken(data.token);
          setResolvedWsUrl(targetWs);
          setUseLiveKitRoom(true);
          setCallIssue(null);
        } else {
          setCallIssue({
            title: 'Media Server Temporarily Unavailable',
            message: 'The live video server address was not returned by the server.',
            fixHint: 'Check your connection and tap Rejoin Call in a moment.',
          });
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        const message = err instanceof Error ? err.message : 'Failed to fetch token';
        console.warn('LiveKit token request failed:', message);
        setCallIssue({
          title: 'Network Connection Error',
          message:
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'Your device appears to be offline.'
              : `Could not reach the live call server (${message}).`,
          fixHint: 'Verify your Wi-Fi or mobile data connection, then tap Rejoin Call to reconnect instantly.',
        });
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
  }, [cleanRoomName, uniqueParticipantIdentity, myUserId, resolvedAccountUserId, effectiveEmail, sessionInstanceId, effectiveRole, isOriginalHost, courseId, eventId, isSpeaker, isEventCall]);

  useEffect(() => {
    if (!canEndCallForEveryone || !cleanRoomName || callEndedByHostNotice || sessionAccessError) return;
    const ping = () => {
      sendHostHeartbeat(cleanRoomName, {
        courseId,
        eventId,
        isHost: isOriginalHost,
        actingHost: !isOriginalHost && isActingHostModerator,
        senderId: myUserId,
        identity: uniqueParticipantIdentity,
        role: isOriginalHost ? effectiveRole || 'host' : effectiveRole || 'student',
      }).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, 15000);
    return () => window.clearInterval(timer);
  }, [canEndCallForEveryone, isOriginalHost, isActingHostModerator, cleanRoomName, callEndedByHostNotice, sessionAccessError, courseId, eventId, effectiveRole, myUserId, uniqueParticipantIdentity]);

  const handleRegenerateToken = async () => {
    isEndingSessionRef.current = false;
    clearScheduledLiveKitReconnect();
    lkReconnectAttemptsRef.current = { count: 0, lastAt: 0 };
    loadedTokenKeyRef.current = null;
    setIsConnecting(true);
    setSessionAccessError(null);
    setCallEndedByHostNotice(false);
    setIsDuplicateJoinBlocked(false);
    setCallIssue(null);
    try {
      const res = await centralApiClient('/api/livekit/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: cleanRoomName,
          identity: uniqueParticipantIdentity,
          userId: myUserId,
          rawUserId: resolvedAccountUserId,
          email: effectiveEmail,
          sessionId: sessionInstanceId,
          roomName: cleanRoomName,
          participantName: displayNameRef.current,
          role: effectiveRole,
          isHost: isOriginalHost,
          isGuestSpeaker: isSpeaker,
          isGuest: effectiveRole === 'guest',
          cameraOrientation: cameraOrientationRef.current,
          courseId,
          eventId,
        }),
      });
      const data = await res.json();
      if (data?.roomName) {
        setServerCanonicalRoomName(String(data.roomName));
      }
      if (typeof data?.participantHintCount === 'number' && Number.isFinite(data.participantHintCount)) {
        setServerParticipantHintCount(Math.max(1, Math.round(data.participantHintCount)));
      }
      if (!res.ok || !data.token) {
        if (data.status === 'DUPLICATE_EMAIL_IN_CALL' || res.status === 409) {
          setIsDuplicateJoinBlocked(true);
          setCallIssue({
            title: 'Already Active in Another Tab or Device',
            message:
              data.error ||
              'This email address is already active in this live call in another tab or device.',
            fixHint: 'Close the other tab or device using this email in this call, then tap Rejoin Call.',
          });
        } else if (data.status === 'INACTIVE_STUDENT_REJECTED' || data.error?.includes('Students cannot start')) {
          setCallIssue({
            title: isEventCall ? 'Waiting for Host to Start Event' : 'Waiting for Instructor to Start Class',
            message: isEventCall
              ? 'This live event has not been started or restarted by the host yet.'
              : 'Your instructor has not started or restarted this live class yet.',
            fixHint: 'Stay on this call screen and tap Rejoin Call as soon as the host activates the session.',
          });
        } else if (data.status === 'ENDED' || data.error?.includes('ended')) {
          setCallIssue({
            title: isEventCall ? 'Live Event Session Ended' : 'Live Class Session Ended',
            message: isEventCall
              ? 'This live event session is currently marked as ended by the host.'
              : 'This live class session is currently marked as ended by the instructor.',
            fixHint: 'If the host restarts the session, tap Rejoin Call to reconnect immediately.',
          });
        } else {
          setCallIssue({
            title: 'Unable to Reconnect Right Now',
            message:
              data?.error ||
              'The server could not reconnect your call session on this attempt.',
            fixHint: 'Check your internet connection and tap Rejoin Call again.',
          });
        }
        return;
      }
      const targetWs = data.livekitUrl || data.wsUrl || resolvedWsUrl || null;
      if (!targetWs) {
        setCallIssue({
          title: 'Media Server Temporarily Unavailable',
          message: 'The live call server address is unavailable right now.',
          fixHint: 'Wait a moment and tap Rejoin Call to retry.',
        });
        return;
      }
      const previousToken = tokenRef.current;
      const previousWs = resolvedWsUrl;
      loadedTokenKeyRef.current = `${cleanRoomName}::${uniqueParticipantIdentity}`;

      // Cleanly disconnect any stale/reconnecting signal socket BEFORE switching tokens so
      // LiveKit Cloud never receives overlapping connections for the same identity (STATE_MISMATCH / LeaveRequest).
      if (lkRoomRef.current.state !== ConnectionState.Disconnected) {
        isManualRefreshDisconnectRef.current = true;
        try {
          await lkRoomRef.current.disconnect(true);
        } catch {
          /* ignore stale socket close */
        } finally {
          isManualRefreshDisconnectRef.current = false;
        }
      }

      lkRoomRef.current.prepareConnection(targetWs, data.token).catch(() => {});
      setToken(data.token);
      setResolvedWsUrl(targetWs);
      setUseLiveKitRoom(true);
      setCanConnectLiveKit(true);
      // Let <LiveKitRoom> perform a single authoritative connect when token or serverUrl changes
      // so two connect() calls never race and disconnect the active session.
      if (
        data.token === previousToken &&
        targetWs === previousWs &&
        lkRoomRef.current.state === ConnectionState.Disconnected
      ) {
        try {
          await lkRoomRef.current.connect(targetWs, data.token, {
            autoSubscribe: false,
            maxRetries: 8,
            websocketTimeout: 30000,
            peerConnectionTimeout: 30000,
          });
        } catch (connectErr) {
          const reasonMsg = connectErr instanceof Error ? connectErr.message : 'Unable to reach media server';
          setCallIssue({
            title: 'Media Connection Failed',
            message: `Could not complete the live stream handshake (${reasonMsg}).`,
            fixHint: 'Check your internet connection, VPN, or browser network settings, then tap Rejoin Call.',
          });
          return;
        }
      }
      setCallIssue(null);
      setMediaDeviceWarning(null);
    } catch (err) {
      const reasonMsg = err instanceof Error ? err.message : 'Network error';
      setCallIssue({
        title: 'Network Error While Reconnecting',
        message:
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'Your device is currently offline.'
            : `Could not reach the live call server (${reasonMsg}).`,
        fixHint: 'Check your Wi-Fi or mobile data connection, then tap Rejoin Call to reconnect instantly.',
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleRegenerateTokenRef = useRef<() => void>(() => {});
  useEffect(() => {
    handleRegenerateTokenRef.current = () => {
      void handleRegenerateToken();
    };
  });

  // Seamless in-place LiveKit reconnect without unmounting the call or kicking the user out
  const silentReconnectInFlightRef = useRef(false);
  const silentReconnectLiveKit = useCallback(async () => {
    if (
      silentReconnectInFlightRef.current ||
      isEndingSessionRef.current ||
      !isMountedActiveRef.current ||
      isInBreakoutRegularModeRef.current
    ) {
      return;
    }
    if (
      lkRoomRef.current.state === ConnectionState.Connected ||
      lkRoomRef.current.state === ConnectionState.Reconnecting ||
      lkRoomRef.current.state === ConnectionState.Connecting
    ) {
      return;
    }
    silentReconnectInFlightRef.current = true;
    try {
      const res = await centralApiClient('/api/livekit/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room: cleanRoomName,
          identity: uniqueParticipantIdentity,
          userId: myUserId,
          rawUserId: resolvedAccountUserId,
          email: effectiveEmail,
          sessionId: sessionInstanceId,
          roomName: cleanRoomName,
          participantName: displayNameRef.current,
          role: effectiveRole,
          isHost: isOriginalHost,
          isGuestSpeaker: isSpeaker,
          isGuest: effectiveRole === 'guest',
          cameraOrientation: cameraOrientationRef.current,
          courseId,
          eventId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!isMountedActiveRef.current || isEndingSessionRef.current) return;
      if (data?.status === 'ENDED') {
        handleRemoteHostEndedCallRef.current();
        return;
      }
      if (data?.status === 'DUPLICATE_EMAIL_IN_CALL' || res.status === 409) {
        setIsDuplicateJoinBlocked(true);
        setCallIssue({
          title: 'Already Active in Another Tab or Device',
          message:
            data?.error ||
            'This email is currently connected to this call from another tab or device.',
          fixHint: 'Close the other tab or device, then tap Rejoin Call to reconnect here.',
        });
        return;
      }
      if (data?.status === 'INACTIVE_STUDENT_REJECTED' || res.status === 403) {
        setCallIssue({
          title: isEventCall ? 'Waiting for Host Connection' : 'Waiting for Instructor Connection',
          message:
            data?.error ||
            (isEventCall
              ? 'The host session is currently paused or restarting.'
              : 'The instructor session is currently paused or restarting.'),
          fixHint: 'Stay on this call screen and tap Rejoin Call once the host is active.',
        });
        return;
      }
      const targetWs = data?.livekitUrl || data?.wsUrl || resolvedWsUrl;
      if (typeof data?.participantHintCount === 'number' && Number.isFinite(data.participantHintCount)) {
        setServerParticipantHintCount(Math.max(1, Math.round(data.participantHintCount)));
      }
      if (res.ok && data?.token && targetWs) {
        const previousToken = tokenRef.current;
        const previousWs = resolvedWsUrl;
        loadedTokenKeyRef.current = `${cleanRoomName}::${uniqueParticipantIdentity}`;
        lkRoomRef.current.prepareConnection(targetWs, data.token).catch(() => {});
        setToken(data.token);
        setResolvedWsUrl(targetWs);
        setCanConnectLiveKit(true);
        try {
          if (
            data.token === previousToken &&
            targetWs === previousWs &&
            lkRoomRef.current.state === ConnectionState.Disconnected
          ) {
            await lkRoomRef.current.connect(targetWs, data.token, {
              autoSubscribe: false,
              maxRetries: 8,
              websocketTimeout: 30000,
              peerConnectionTimeout: 30000,
            });
          }
          setCallIssue(null);
          setMediaDeviceWarning(null);
        } catch (connectErr) {
          const reasonMsg = connectErr instanceof Error ? connectErr.message : 'Connection failed';
          setCallIssue({
            title: 'Connection Interrupted',
            message: `Reconnection paused (${reasonMsg}).`,
            fixHint: 'Check your internet connection and tap Rejoin Call to reconnect immediately.',
          });
        }
      }
    } catch {
      setCallIssue({
        title: 'Connection Interrupted',
        message:
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'Your device is offline.'
            : 'Unable to reach the live call server right now.',
        fixHint: 'Check your Wi-Fi or mobile data and tap Rejoin Call to reconnect instantly.',
      });
    } finally {
      silentReconnectInFlightRef.current = false;
    }
  }, [
    cleanRoomName,
    uniqueParticipantIdentity,
    myUserId,
    resolvedAccountUserId,
    effectiveEmail,
    sessionInstanceId,
    effectiveRole,
    canEndCallForEveryone,
    isSpeaker,
    courseId,
    eventId,
    resolvedWsUrl,
    isEventCall,
  ]);

  useEffect(() => {
    silentReconnectLiveKitRef.current = silentReconnectLiveKit;
  }, [silentReconnectLiveKit]);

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

  const lastSentSpeakingRef = useRef<boolean>(false);
  const prevAudioEnergyRef = useRef<Map<string, { energy: number; duration: number }>>(new Map());
  const remoteSpeakingSignalAtRef = useRef<Map<string, { speaking: boolean; at: number }>>(new Map());

  // Lightweight voice-activity feedback & speaking-state sync for Native WebRTC
  useEffect(() => {
    if (useLiveKitRoom || !isLocalMediaReady) return;
    let disposed = false;
    let analyser: AnalyserNode | null = null;
    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let attachedTrackId: string | null = null;
    let timeData: Uint8Array<ArrayBuffer> | null = null;
    const prevEnergyMap = prevAudioEnergyRef.current;

    const pushLocalSpeakingState = (speakingNow: boolean) => {
      if (lastSentSpeakingRef.current === speakingNow) return;
      lastSentSpeakingRef.current = speakingNow;
      void sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayNameRef.current,
          senderRole: roleLabelRef.current,
          targetId: null,
          type: 'speaking-state',
          data: { isSpeaking: speakingNow },
        },
        { courseId, eventId }
      ).catch(() => {});
    };

    const ensureLocalAnalyser = () => {
      if (isMutedRef.current || !localStreamRef.current) return null;
      const track = localStreamRef.current.getAudioTracks().find((t) => t.readyState === 'live');
      if (!track) return null;
      if (analyser && attachedTrackId === track.id) {
        if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
        return analyser;
      }

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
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

      // 1. Local mic RMS check + speaking-state broadcast
      if (isMutedRef.current) {
        setLocalIsSpeaking((prev) => (prev ? false : prev));
        pushLocalSpeakingState(false);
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
          const speakingNow = rms > 0.018;
          setLocalIsSpeaking((prev) => (prev !== speakingNow ? speakingNow : prev));
          pushLocalSpeakingState(speakingNow);
        }
      }

      // 2. Remote peer audioLevel + totalAudioEnergy check via getStats + recent speaking-state signals
      const updates = new Map<string, boolean>();
      const now = Date.now();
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
                const audioRep = report as {
                  audioLevel?: number;
                  totalAudioEnergy?: number;
                  totalSamplesDuration?: number;
                };
                const level = Number(audioRep.audioLevel || 0);
                if (level > 0.012) {
                  speaking = true;
                }
                const totalEnergy = Number(audioRep.totalAudioEnergy || 0);
                const totalDuration = Number(audioRep.totalSamplesDuration || 0);
                if (totalDuration > 0) {
                  const prevE = prevEnergyMap.get(peerId);
                  if (prevE && totalDuration > prevE.duration) {
                    const deltaE = totalEnergy - prevE.energy;
                    const deltaD = totalDuration - prevE.duration;
                    if (deltaD > 0 && deltaE / deltaD > 0.0002) {
                      speaking = true;
                    }
                  }
                  prevEnergyMap.set(peerId, { energy: totalEnergy, duration: totalDuration });
                }
              }
            });
            const signaled = remoteSpeakingSignalAtRef.current.get(peerId);
            if (!speaking && signaled && signaled.speaking && now - signaled.at < 1800) {
              speaking = true;
            }
            updates.set(peerId, speaking);
          } catch {
            /* ignore */
          }
        })
      );

      for (const [peerId, sig] of remoteSpeakingSignalAtRef.current.entries()) {
        if (!updates.has(peerId) && sig.speaking && now - sig.at < 1800) {
          updates.set(peerId, true);
        }
      }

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
      prevEnergyMap.clear();
    };
  }, [useLiveKitRoom, isLocalMediaReady, effectiveRoomName, myUserId, courseId, eventId]);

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
      const wantInitialAudio = !isMutedRef.current;
      const wantInitialVideo = !isVideoOffRef.current;
      const audioPromise = wantInitialAudio
        ? requestWithRetry({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          })
        : Promise.resolve<MediaStream | null>(null);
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
        if (audioStream) {
          if (!isSubscribed || isMutedRef.current) {
            audioStream.getTracks().forEach((t) => {
              t.enabled = false;
              t.stop();
            });
            audioStream = null;
            if (!isSubscribed) {
              finishWarmup();
              return;
            }
          } else {
            audioStream.getAudioTracks().forEach((track) => {
              track.enabled = !isMutedRef.current;
            });
            if (!localStreamRef.current) {
              localStreamRef.current = audioStream;
            } else {
              audioStream.getAudioTracks().forEach((t) => localStreamRef.current?.addTrack(t));
            }
          }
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
            if (!audioStream && wantInitialAudio) {
              setMediaDeviceWarning(
                'Joined in listen-only mode (tap the mic button to grant microphone access).'
              );
            }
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

      if (!audioStream && !wantInitialVideo && wantInitialAudio) {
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
  }, [isLocalMediaReady, isVideoOff, isScreenSharing, remoteScreenSharer?.id, remoteParticipants.length]);

  // Bind screen stream to screen video element when sharing
  useEffect(() => {
    if (screenVideoRef.current && screenStreamRef.current) {
      screenVideoRef.current.srcObject = screenStreamRef.current;
      screenVideoRef.current.play().catch(() => {});
    }
  }, [isScreenSharing]);

  // --- LiveKit Breakout Rooms State, Dual-Connection Standby & Auto-Return Engine ---
  const [breakoutState, setBreakoutState] = useState<BreakoutSessionState>(() =>
    createEmptyBreakoutState(effectiveRoomName || cleanRoomName || 'live-room'),
  );
  const [isBreakoutPanelOpen, setIsBreakoutPanelOpen] = useState(false);
  const [activeBreakoutSession, setActiveBreakoutSession] = useState<ActiveBreakoutSession | null>(null);
  const [mainCallPausedForBreakout, setMainCallPausedForBreakout] = useState(false);
  const [isReturningFromBreakout, setIsReturningFromBreakout] = useState(false);
  const [breakoutBusyRoomId, setBreakoutBusyRoomId] = useState<string | null>(null);
  const [breakoutError, setBreakoutError] = useState<string | null>(null);
  const [dismissedBroadcastId, setDismissedBroadcastId] = useState<string | null>(null);
  const [dismissedPromptRound, setDismissedPromptRound] = useState<number>(0);
  const [lkRosterTick, setLkRosterTick] = useState<number>(0);

  const activeBreakoutSessionRef = useRef<ActiveBreakoutSession | null>(null);
  const autoMovedRoundRef = useRef<number>(0);
  const lateJoinCheckedRoundRef = useRef<number>(0);
  const breakoutReturnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mainTrackSuppressorRef = useRef<((pub: { setSubscribed: (s: boolean) => void }) => void) | null>(null);
  const savedMainTokenRef = useRef<{ token: string | null; wsUrl: string | null }>({
    token: null,
    wsUrl: null,
  });

  useEffect(() => {
    activeBreakoutSessionRef.current = activeBreakoutSession;
  }, [activeBreakoutSession]);

  useEffect(() => {
    if (token && resolvedWsUrl) {
      savedMainTokenRef.current = { token, wsUrl: resolvedWsUrl };
    }
  }, [token, resolvedWsUrl]);

  // Keep Main Call remote participant list synced for Breakout assignment, manager selection, and Acting Host election
  useEffect(() => {
    const bump = () => setLkRosterTick((v) => v + 1);
    lkRoom.on(RoomEvent.Connected, bump);
    lkRoom.on(RoomEvent.ParticipantConnected, bump);
    lkRoom.on(RoomEvent.ParticipantDisconnected, bump);
    lkRoom.on(RoomEvent.ParticipantMetadataChanged, bump);
    return () => {
      lkRoom.off(RoomEvent.Connected, bump);
      lkRoom.off(RoomEvent.ParticipantConnected, bump);
      lkRoom.off(RoomEvent.ParticipantDisconnected, bump);
      lkRoom.off(RoomEvent.ParticipantMetadataChanged, bump);
    };
  }, [lkRoom]);

  // Deterministically promote an active moderator to Acting Host whenever the original host leaves or disconnects
  const prevIsActingHostRef = useRef<boolean>(false);
  useEffect(() => {
    void lkRosterTick;
    if (isOriginalHost || !hostTemporarilyAway || roomModerators.length === 0 || callEndedByHostNotice) {
      const wasActing = prevIsActingHostRef.current;
      prevIsActingHostRef.current = false;
      setActingHostModerator((prev) => (prev === null ? prev : null));
      setIsActingHostModerator((prev) => (prev === false ? prev : false));
      if (wasActing && !isOriginalHost && !hostTemporarilyAway && !callEndedByHostNotice) {
        setMediaDeviceWarning('The original host rejoined the call — you are back to Moderator access.');
      }
      return;
    }

    const presentParticipants: PresentParticipantRef[] = [
      {
        identity: uniqueParticipantIdentity,
        userId: currentUser?.id || myUserId,
        displayName,
      },
    ];

    if (useLiveKitRoom && lkRoom.state === ConnectionState.Connected) {
      lkRoom.remoteParticipants.forEach((rp) => {
        const prof = liveKitProfiles[rp.identity];
        let parsedUserId: string | undefined;
        try {
          if (rp.metadata) {
            const meta = JSON.parse(rp.metadata) as { userId?: string; rawUserId?: string };
            parsedUserId = meta.rawUserId || meta.userId;
          }
        } catch {
          /* ignore */
        }
        presentParticipants.push({
          identity: rp.identity,
          userId: parsedUserId,
          displayName: prof?.displayName || rp.name || stripParticipantIdentitySuffix(rp.identity),
        });
      });
    } else {
      remoteParticipants.forEach((rp) => {
        presentParticipants.push({
          identity: rp.id,
          userId: rp.id,
          displayName: rp.displayName,
        });
      });
    }

    const elected = selectActingHostModerator({
      hostPresent: false,
      moderators: roomModerators,
      presentParticipants,
    });

    const localIsElected = isLocalUserActingHost(elected, {
      identity: uniqueParticipantIdentity,
      userId: currentUser?.id || myUserId,
      displayName,
    });

    const wasActing = prevIsActingHostRef.current;
    prevIsActingHostRef.current = localIsElected;

    setActingHostModerator((prev) =>
      prev?.id === elected?.id && prev?.displayName === elected?.displayName ? prev : elected,
    );
    setIsActingHostModerator((prev) => (prev === localIsElected ? prev : localIsElected));

    if (!wasActing && localIsElected) {
      setMediaDeviceWarning(
        'The host left or disconnected — you now have full Host rights as Acting Host until the host returns.',
      );
    }
  }, [
    isOriginalHost,
    hostTemporarilyAway,
    roomModerators,
    callEndedByHostNotice,
    lkRosterTick,
    useLiveKitRoom,
    lkRoom,
    liveKitProfiles,
    remoteParticipants,
    uniqueParticipantIdentity,
    currentUser?.id,
    myUserId,
    displayName,
  ]);

  const localBreakoutCandidateKeys = useMemo(
    () =>
      getBreakoutCandidateKeys({
        email: effectiveEmail,
        rawUserId: currentUser?.id,
        userId: myUserId,
        identity: uniqueParticipantIdentity,
      }),
    [effectiveEmail, currentUser?.id, myUserId, uniqueParticipantIdentity],
  );

  const localBreakoutParticipantKey = localBreakoutCandidateKeys[0] || '';

  const localBreakoutManager = useMemo(
    () =>
      isEventCall
        ? findMatchingBreakoutManager(breakoutState.managers, {
            participantKey: localBreakoutParticipantKey,
            email: effectiveEmail,
            rawUserId: currentUser?.id,
            identity: uniqueParticipantIdentity,
          })
        : null,
    [
      isEventCall,
      breakoutState.managers,
      localBreakoutParticipantKey,
      effectiveEmail,
      currentUser?.id,
      uniqueParticipantIdentity,
    ],
  );

  const isPrivilegedForBreakout =
    isEventCall && (canModerateCall || Boolean(localBreakoutManager));

  const breakoutCallerCtx = useMemo<BreakoutCallerContext>(
    () => ({
      room: effectiveRoomName || cleanRoomName,
      courseId,
      eventId,
      role: effectiveRole,
      isHost: canEndCallForEveryone,
      isGuestSpeaker: isSpeaker,
      identity: uniqueParticipantIdentity,
      userId: myUserId,
      rawUserId: currentUser?.id,
      email: effectiveEmail,
      displayName,
      participantKey: localBreakoutParticipantKey,
      cameraOrientation,
    }),
    [
      effectiveRoomName,
      cleanRoomName,
      courseId,
      eventId,
      effectiveRole,
      canEndCallForEveryone,
      isSpeaker,
      uniqueParticipantIdentity,
      myUserId,
      currentUser?.id,
      effectiveEmail,
      displayName,
      localBreakoutParticipantKey,
      cameraOrientation,
    ],
  );

  const mainCallBreakoutParticipants = useMemo<BreakoutParticipantMeta[]>(() => {
    void lkRosterTick;
    const list: BreakoutParticipantMeta[] = [];
    const seen = new Set<string>();

    lkRoom.remoteParticipants.forEach((rp) => {
      const profile = liveKitProfiles[rp.identity];
      let metaObj: Record<string, unknown> = {};
      if (rp.metadata) {
        try {
          metaObj = JSON.parse(rp.metadata) as Record<string, unknown>;
        } catch {
          metaObj = {};
        }
      }
      const pEmail = typeof metaObj.email === 'string' ? metaObj.email : undefined;
      const pUserId = typeof metaObj.userId === 'string' ? metaObj.userId : undefined;
      const pName =
        profile?.displayName ||
        rp.name ||
        rp.identity.replace(/^\[Speaker\]\s*/i, '').replace(/\s+-\s+[a-z0-9]{4,12}$/i, '') ||
        'Participant';
      const pKey = computeBreakoutParticipantKey({
        email: pEmail,
        rawUserId: pUserId,
        identity: rp.identity,
      });
      if (!pKey || seen.has(pKey)) return;
      seen.add(pKey);

      const pRole = String(profile?.role || metaObj.role || 'student').toLowerCase();
      const pIsHost =
        Boolean(metaObj.isHost) ||
        (!isEventCall && (pRole === 'instructor' || pRole === 'host' || pRole === 'admin'));
      const pIsMod = matchesModeratorEntry(roomModerators, rp.identity, pUserId, pName);

      list.push({
        participantKey: pKey,
        identity: rp.identity,
        userId: pUserId,
        email: pEmail,
        displayName: pName,
        isHost: pIsHost,
        isModerator: pIsMod,
      });
    });

    return list;
  }, [lkRoom, lkRosterTick, liveKitProfiles, roomModerators, isEventCall]);

  // Dual-connection helper: mute mic/cam & unsubscribe ALL Main Call remote tracks so Main Call uses ~0 bandwidth while in Breakout
  const suspendMainCallForPrivilegedBreakout = useCallback(() => {
    const mainLk = lkRoomRef.current;
    if (!mainLk || mainLk.state !== ConnectionState.Connected) return;

    void mainLk.localParticipant.setMicrophoneEnabled(false).catch(() => {});
    void mainLk.localParticipant.setCameraEnabled(false).catch(() => {});

    mainLk.remoteParticipants.forEach((rp) => {
      rp.trackPublications.forEach((pub) => {
        try {
          pub.setSubscribed(false);
        } catch {
          /* ignore */
        }
      });
    });

    if (mainTrackSuppressorRef.current) {
      mainLk.off(RoomEvent.TrackPublished, mainTrackSuppressorRef.current as never);
    }
    const suppressor = (pub: { setSubscribed: (s: boolean) => void }) => {
      try {
        pub.setSubscribed(false);
      } catch {
        /* ignore */
      }
    };
    mainTrackSuppressorRef.current = suppressor;
    mainLk.on(RoomEvent.TrackPublished, suppressor as never);
  }, []);

  // Dual-connection helper: release Main Call standby lock; ResponsiveVideoConference's
  // selective subscription engine automatically re-subscribes ONLY visible tiles + active speakers.
  const resumeMainCallAfterPrivilegedBreakout = useCallback(() => {
    const mainLk = lkRoomRef.current;
    if (!mainLk) return;
    if (mainTrackSuppressorRef.current) {
      mainLk.off(RoomEvent.TrackPublished, mainTrackSuppressorRef.current as never);
      mainTrackSuppressorRef.current = null;
    }
  }, []);

  // Clean up any timers / track suppressor on unmount
  useEffect(() => {
    return () => {
      if (breakoutReturnTimerRef.current) {
        clearTimeout(breakoutReturnTimerRef.current);
      }
      if (mainTrackSuppressorRef.current) {
        lkRoomRef.current.off(RoomEvent.TrackPublished, mainTrackSuppressorRef.current as never);
        mainTrackSuppressorRef.current = null;
      }
    };
  }, []);

  // Fetch initial Breakout state once connected to Main Call (Live Events only)
  useEffect(() => {
    if (!isEventCall || !useLiveKitRoom || !effectiveRoomName || Boolean(sessionAccessError)) return;
    let active = true;
    fetchBreakoutState({ room: effectiveRoomName, courseId, eventId })
      .then((st) => {
        if (active && st) setBreakoutState(st);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isEventCall, useLiveKitRoom, effectiveRoomName, courseId, eventId, sessionAccessError]);

  const handleJoinBreakoutRoom = useCallback(
    async (targetRoomId: string) => {
      if (!isEventCall) return;
      setBreakoutError(null);
      setBreakoutBusyRoomId(targetRoomId);
      try {
        const res = await requestBreakoutRoomToken(breakoutCallerCtx, targetRoomId);
        if (!res.success || !res.token || !(res.wsUrl || res.livekitUrl) || !res.breakoutRoom) {
          setBreakoutError(res.error || 'Unable to join the selected breakout room.');
          return;
        }

        const useDual = Boolean(res.isPrivileged || isPrivilegedForBreakout);

        if (useDual) {
          // Host / Moderator / Active Breakout Manager: keep Main Call alive in zero-bandwidth standby
          suspendMainCallForPrivilegedBreakout();
        } else {
          // Regular Participant: MUST disconnect from Main Call before connecting to Breakout Room (1 room max)
          isInBreakoutRegularModeRef.current = true;
          setMainCallPausedForBreakout(true);
          try {
            if (lkRoomRef.current.state !== ConnectionState.Disconnected) {
              await lkRoomRef.current.disconnect(true);
            }
          } catch {
            /* ignore disconnect cleanup */
          }
        }

        setIsBreakoutPanelOpen(false);
        setActiveBreakoutSession({
          roomId: res.breakoutRoom.id,
          roomName: res.breakoutRoom.name,
          livekitRoomName: res.breakoutRoom.livekitRoomName,
          token: res.token,
          wsUrl: res.wsUrl || res.livekitUrl || resolvedWsUrl || '',
          roundNumber: res.roundNumber || breakoutState.roundNumber || 1,
          usedDualConnection: useDual,
        });
      } catch {
        setBreakoutError('Network error while connecting to the breakout room.');
      } finally {
        setBreakoutBusyRoomId(null);
      }
    },
    [
      isEventCall,
      breakoutCallerCtx,
      isPrivilegedForBreakout,
      suspendMainCallForPrivilegedBreakout,
      resolvedWsUrl,
      breakoutState.roundNumber,
    ],
  );

  // Safe return handler (used for BOTH manual leave and synchronized ROOM_DELETED return)
  const returnFromBreakoutToMain = useCallback(
    (withReconnectJitter: boolean) => {
      const currentSession = activeBreakoutSessionRef.current;
      if (!currentSession && !isInBreakoutRegularModeRef.current) return;

      const usedDual = currentSession
        ? currentSession.usedDualConnection
        : !isInBreakoutRegularModeRef.current;

      activeBreakoutSessionRef.current = null;
      setActiveBreakoutSession(null);

      if (usedDual) {
        // Hosts / Moderators / Managers: NEVER reconnect Main Call — simply close breakout view & restore subscriptions
        resumeMainCallAfterPrivilegedBreakout();
        return;
      }

      // Regular Participants: wait random 0.1–1.5s on synchronized room deletion to avoid reconnect spike, then reconnect Main Call using saved token
      const delayMs = withReconnectJitter ? 100 + Math.floor(Math.random() * 1400) : 120;
      setIsReturningFromBreakout(true);
      if (breakoutReturnTimerRef.current) {
        clearTimeout(breakoutReturnTimerRef.current);
      }
      breakoutReturnTimerRef.current = setTimeout(() => {
        isInBreakoutRegularModeRef.current = false;
        setMainCallPausedForBreakout(false);
        setIsReturningFromBreakout(false);
        // Always refresh the main-room token when returning from a regular breakout room
        // so an expired pre-breakout token never blocks rejoining the main call.
        void handleRegenerateTokenRef.current();
      }, delayMs);
    },
    [resumeMainCallAfterPrivilegedBreakout],
  );

  const handleLeaveBreakoutManually = useCallback(() => {
    void leaveBreakoutRoomServer(breakoutCallerCtx);
    returnFromBreakoutToMain(false);
  }, [breakoutCallerCtx, returnFromBreakoutToMain]);

  const handleBreakoutRoomsDeletedSignal = useCallback(() => {
    returnFromBreakoutToMain(true);
  }, [returnFromBreakoutToMain]);

  const handleBreakoutRoomsDeletedRef = useRef(handleBreakoutRoomsDeletedSignal);
  useEffect(() => {
    handleBreakoutRoomsDeletedRef.current = handleBreakoutRoomsDeletedSignal;
  }, [handleBreakoutRoomsDeletedSignal]);

  const handleBreakoutStateIncomingRef = useRef<(raw: unknown) => void>(() => {});
  useEffect(() => {
    handleBreakoutStateIncomingRef.current = (raw: unknown) => {
      if (!isEventCall || !raw || typeof raw !== 'object') return;
      const incoming = raw as BreakoutSessionState;
      setBreakoutState(incoming);
      if (incoming.status === 'idle' && activeBreakoutSessionRef.current) {
        handleBreakoutRoomsDeletedRef.current();
      }
    };
  });

  const handleBreakoutBroadcastIncomingRef = useRef<(raw: unknown) => void>(() => {});
  useEffect(() => {
    handleBreakoutBroadcastIncomingRef.current = (raw: unknown) => {
      if (!isEventCall || !raw || typeof raw !== 'object') return;
      const bc = raw as BreakoutBroadcastBanner;
      setDismissedBroadcastId((prev) => (prev === bc.id ? null : prev));
    };
  });

  // Auto-Move regular participants into their assigned/shuffled room when Host enables Auto-Move (Live Events only)
  useEffect(() => {
    if (!isEventCall || !useLiveKitRoom || isConnecting || !token || Boolean(sessionAccessError)) return;
    if (isPrivilegedForBreakout) return;
    if (breakoutState.status !== 'active' || !breakoutState.autoMove) return;
    if (activeBreakoutSession || isReturningFromBreakout || breakoutBusyRoomId) return;
    if (autoMovedRoundRef.current === breakoutState.roundNumber) return;

    const myRoomId =
      findBreakoutRoomForKeys(breakoutState.lockedAssignments, localBreakoutCandidateKeys) ||
      findBreakoutRoomForKeys(breakoutState.assignments, localBreakoutCandidateKeys);
    if (!myRoomId) return;

    autoMovedRoundRef.current = breakoutState.roundNumber;
    const moveTimer = window.setTimeout(() => {
      void handleJoinBreakoutRoom(myRoomId);
    }, 0);
    return () => window.clearTimeout(moveTimer);
  }, [
    isEventCall,
    useLiveKitRoom,
    isConnecting,
    token,
    sessionAccessError,
    isPrivilegedForBreakout,
    breakoutState.status,
    breakoutState.autoMove,
    breakoutState.roundNumber,
    breakoutState.lockedAssignments,
    breakoutState.assignments,
    localBreakoutCandidateKeys,
    activeBreakoutSession,
    isReturningFromBreakout,
    breakoutBusyRoomId,
    handleJoinBreakoutRoom,
  ]);

  // Late Joiner Routing: immediately route mid-breakout joiners to the least-loaded unvisited room (Live Events only)
  useEffect(() => {
    if (!isEventCall || !useLiveKitRoom || isConnecting || !token || Boolean(sessionAccessError)) return;
    if (isPrivilegedForBreakout) return;
    if (breakoutState.status !== 'active') return;
    if (activeBreakoutSession || isReturningFromBreakout || breakoutBusyRoomId) return;
    if (lateJoinCheckedRoundRef.current === breakoutState.roundNumber) return;

    const existingAssigned =
      findBreakoutRoomForKeys(breakoutState.lockedAssignments, localBreakoutCandidateKeys) ||
      findBreakoutRoomForKeys(breakoutState.assignments, localBreakoutCandidateKeys);
    if (existingAssigned) {
      lateJoinCheckedRoundRef.current = breakoutState.roundNumber;
      return;
    }

    // In self_select mode, only late-route if user arrived well after round start (>5s)
    const isLateArrival =
      breakoutState.mode !== 'self_select' ||
      (Boolean(breakoutState.roundStartedAt) && Date.now() - Number(breakoutState.roundStartedAt) > 5000);
    if (!isLateArrival) return;

    lateJoinCheckedRoundRef.current = breakoutState.roundNumber;
    let cancelled = false;
    checkBreakoutLateJoin(breakoutCallerCtx)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.action === 'route' && res.roomId) {
          autoMovedRoundRef.current = breakoutState.roundNumber;
          void handleJoinBreakoutRoom(res.roomId);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    isEventCall,
    useLiveKitRoom,
    isConnecting,
    token,
    sessionAccessError,
    isPrivilegedForBreakout,
    breakoutState.status,
    breakoutState.roundNumber,
    breakoutState.mode,
    breakoutState.roundStartedAt,
    breakoutState.lockedAssignments,
    breakoutState.assignments,
    localBreakoutCandidateKeys,
    activeBreakoutSession,
    isReturningFromBreakout,
    breakoutBusyRoomId,
    breakoutCallerCtx,
    handleJoinBreakoutRoom,
  ]);

  const handleSaveBreakoutPreAssign = useCallback(
    async (payload: {
      roomCount: number;
      roomNames: Record<string, string>;
      preAssignments: Record<string, string>;
    }) => {
      if (!isEventCall) return false;
      setBreakoutError(null);
      const res = await saveBreakoutPreAssignments(breakoutCallerCtx, payload);
      if (!res.success) {
        setBreakoutError(res.error || 'Could not save pre-assignments.');
        return false;
      }
      if (res.breakout) setBreakoutState(res.breakout);
      return true;
    },
    [isEventCall, breakoutCallerCtx],
  );

  const publishLiveKitBreakoutSignal = useCallback(
    (payload: Record<string, unknown>, cloudPatch?: CloudLiveRoomState) => {
      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        try {
          void lkRoomRef.current.localParticipant
            .publishData(new TextEncoder().encode(JSON.stringify(payload)), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      }
      if (cloudPatch && effectiveRoomName) {
        void publishCloudRoomState(effectiveRoomName, cloudPatch, { courseId, eventId });
      }
    },
    [effectiveRoomName, courseId, eventId]
  );

  const handleStartBreakoutRound = useCallback(
    async (payload: {
      roomCount: number;
      mode: BreakoutAssignmentMode;
      autoMove: boolean;
      durationMinutes: number | null;
      durationSeconds?: number | null;
      roomNames: Record<string, string>;
      manualAssignments: Record<string, string>;
      participants: BreakoutParticipantMeta[];
    }) => {
      if (!isEventCall) return false;
      setBreakoutError(null);
      const res = await startBreakoutRound(breakoutCallerCtx, payload);
      if (!res.success) {
        setBreakoutError(res.error || 'Could not start breakout rooms.');
        return false;
      }
      if (res.breakout) {
        setBreakoutState(res.breakout);
        publishLiveKitBreakoutSignal(
          { kind: 'bp-breakout-state', breakout: res.breakout },
          { breakoutState: res.breakout }
        );
      }
      return true;
    },
    [isEventCall, breakoutCallerCtx, publishLiveKitBreakoutSignal],
  );

  const handleAssignBreakoutParticipant = useCallback(
    async (target: {
      targetParticipantKey: string;
      targetIdentity?: string;
      targetUserId?: string;
      targetEmail?: string;
      targetDisplayName?: string;
      targetRoomId: string;
    }) => {
      if (!isEventCall) return;
      setBreakoutError(null);
      const res = await assignBreakoutParticipant(breakoutCallerCtx, target);
      if (!res.success) {
        setBreakoutError(res.error || 'Could not assign participant.');
        return;
      }
      if (res.breakout) {
        setBreakoutState(res.breakout);
        publishLiveKitBreakoutSignal(
          { kind: 'bp-breakout-state', breakout: res.breakout },
          { breakoutState: res.breakout }
        );
      }
    },
    [isEventCall, breakoutCallerCtx, publishLiveKitBreakoutSignal],
  );

  const handleUpdateBreakoutManager = useCallback(
    async (payload: {
      action: 'grant' | 'revoke';
      persistence?: BreakoutManagerPersistence;
      targetParticipantKey: string;
      targetIdentity?: string;
      targetUserId?: string;
      targetEmail?: string;
      targetDisplayName?: string;
    }) => {
      if (!isEventCall) return;
      setBreakoutError(null);
      const res = await updateBreakoutManager(breakoutCallerCtx, payload);
      if (!res.success) {
        setBreakoutError(res.error || 'Could not update breakout manager.');
        return;
      }
      if (res.breakout) {
        setBreakoutState(res.breakout);
        publishLiveKitBreakoutSignal(
          { kind: 'bp-breakout-state', breakout: res.breakout },
          { breakoutState: res.breakout }
        );
      }
    },
    [isEventCall, breakoutCallerCtx, publishLiveKitBreakoutSignal],
  );

  const handleSendBreakoutBroadcast = useCallback(
    async (message: string) => {
      if (!isEventCall) return;
      setBreakoutError(null);
      const res = await sendBreakoutBroadcast(breakoutCallerCtx, message);
      if (!res.success) {
        setBreakoutError(res.error || 'Could not send broadcast.');
        return;
      }
      if (res.breakout) {
        setBreakoutState(res.breakout);
        publishLiveKitBreakoutSignal(
          {
            kind: 'bp-breakout-broadcast',
            broadcast: res.breakout.activeBroadcast || { id: `bc_${Date.now()}`, message },
          },
          {
            breakoutState: res.breakout,
            breakoutBroadcast: res.breakout.activeBroadcast || null,
          }
        );
      }
    },
    [isEventCall, breakoutCallerCtx, publishLiveKitBreakoutSignal],
  );

  const handleCloseAllBreakoutRooms = useCallback(async () => {
    if (!isEventCall) return;
    setBreakoutError(null);
    const res = await closeBreakoutRooms(breakoutCallerCtx);
    if (!res.success) {
      setBreakoutError(res.error || 'Could not close breakout rooms.');
      return;
    }
    if (res.breakout) {
      setBreakoutState(res.breakout);
      publishLiveKitBreakoutSignal(
        { kind: 'bp-breakout-state', breakout: res.breakout },
        { breakoutState: res.breakout }
      );
    }
  }, [isEventCall, breakoutCallerCtx, publishLiveKitBreakoutSignal]);

  const activeBreakoutBroadcast =
    isEventCall &&
    breakoutState.activeBroadcast &&
    breakoutState.activeBroadcast.id !== dismissedBroadcastId
      ? breakoutState.activeBroadcast
      : null;

  const showParticipantBreakoutPrompt =
    isEventCall &&
    !isPrivilegedForBreakout &&
    !activeBreakoutSession &&
    !isReturningFromBreakout &&
    breakoutState.status !== 'idle' &&
    dismissedPromptRound !== breakoutState.roundNumber &&
    (breakoutState.status === 'closing' ||
      breakoutState.mode === 'self_select' ||
      !breakoutState.autoMove ||
      Boolean(breakoutError));

  // Durable Firestore room-status subscription for LiveKit Cloud rooms (replaces the parallel
  // /api/webrtc/events Express SSE socket completely so 10,000+ participants open ZERO Node SSE streams).
  // Host-ended signals, moderators, screen-share permissions, and event breakout state sync cleanly
  // via Firestore single-document fan-out + LiveKit native RoomMetadata / DataChannel.
  const lastHandledBreakoutDeletedAtRef = useRef<number>(0);
  useEffect(() => {
    if (!useLiveKitRoom || isConnecting || !effectiveRoomName || Boolean(sessionAccessError) || !token) return;
    if (isOriginalHost) {
      void publishCloudRoomState(
        effectiveRoomName,
        {
          status: 'active',
          endedAt: null,
          hostIdentity: uniqueParticipantIdentity,
        },
        { courseId, eventId }
      );
    }
    return subscribeCloudRoomStatus(effectiveRoomName, (cloudState) => {
      const endedTs = cloudState.endedAt || cloudState.updatedAt || 0;
      const shouldEndForThisClient =
        cloudState.status === 'ended' &&
        !isEndingSessionRef.current &&
        (isOriginalHost
          ? (cloudState.endedAt || 0) > callSessionStartedAtRef.current + 1_000
          : endedTs >= callSessionStartedAtRef.current - 5_000);
      if (shouldEndForThisClient) {
        handleRemoteHostEndedCallRef.current();
        return;
      }
      if (Array.isArray(cloudState.moderators)) {
        handleModeratorsUpdatedRef.current(cloudState.moderators);
      }
      if (Array.isArray(cloudState.authorizedScreenSharers)) {
        handleScreenShareAuthReceivedRef.current({
          authorizedIds: cloudState.authorizedScreenSharers,
        });
      }
      if (
        cloudState.recordingPermissionMode === 'none' ||
        cloudState.recordingPermissionMode === 'moderators' ||
        cloudState.recordingPermissionMode === 'all'
      ) {
        handleRecordingAuthReceivedRef.current({
          mode: cloudState.recordingPermissionMode,
        });
      }
      if (isEventCall) {
        if (cloudState.breakoutState) {
          handleBreakoutStateIncomingRef.current(cloudState.breakoutState);
        }
        if (cloudState.breakoutBroadcast) {
          handleBreakoutBroadcastIncomingRef.current(cloudState.breakoutBroadcast);
        }
        if (
          typeof cloudState.breakoutDeletedAt === 'number' &&
          cloudState.breakoutDeletedAt > lastHandledBreakoutDeletedAtRef.current &&
          cloudState.breakoutDeletedAt >= callSessionStartedAtRef.current - 5_000
        ) {
          lastHandledBreakoutDeletedAtRef.current = cloudState.breakoutDeletedAt;
          handleBreakoutRoomsDeletedRef.current();
        }
      }
    });
  }, [
    useLiveKitRoom,
    isConnecting,
    effectiveRoomName,
    sessionAccessError,
    token,
    courseId,
    eventId,
    isOriginalHost,
    isEventCall,
    uniqueParticipantIdentity,
  ]);

  // Serializes per-peer SDP/track operations so offers/answers/track replacements never collide or drop audio m-lines
  const peerTaskQueueRef = useRef<Map<string, Promise<unknown>>>(new Map());
  const runPeerTask = useCallback(<T,>(peerId: string, fn: () => Promise<T>): Promise<T> => {
    const prev = peerTaskQueueRef.current.get(peerId) || Promise.resolve();
    const next = prev.then(fn, fn);
    peerTaskQueueRef.current.set(peerId, next);
    next.finally(() => {
      if (peerTaskQueueRef.current.get(peerId) === next) {
        peerTaskQueueRef.current.delete(peerId);
      }
    });
    return next;
  }, []);

  // Native WebRTC peer-to-peer signaling over SSE + STUN/TURN relays (works in production & localhost)
  useEffect(() => {
    if (useLiveKitRoom || !effectiveRoomName || isConnecting || Boolean(sessionAccessError)) return;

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
      type:
        | 'offer'
        | 'answer'
        | 'candidate'
        | 'candidates'
        | 'mute-state'
        | 'video-state'
        | 'hand-state'
        | 'screen-state'
        | 'speaking-state'
        | 'chat'
        | 'screenshare-auth'
        | 'recording-auth'
        | 'recording-request'
        | 'room-ended',
      data?: unknown
    ) => {
      await sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayName,
          senderRole: roleLabel,
          targetId,
          type,
          data,
        },
        { courseId, eventId }
      );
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
        void sendSignal(targetUserId, 'candidates', batch);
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

      // 1. Attach microphone audio only when unmuted (zero mic audio leaves device while muted)
      const micAudioTrack = !isMutedRef.current
        ? micStream?.getAudioTracks().find((t) => t.readyState !== 'ended') || null
        : null;
      if (micAudioTrack) {
        micAudioTrack.enabled = !isMutedRef.current;
      }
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
      const activeVideoStream = screenStream?.getVideoTracks().some((t) => t.readyState !== 'ended')
        ? screenStream
        : micStream;
      const activeVideoTrack = activeVideoStream?.getVideoTracks().find((t) => t.readyState !== 'ended') || null;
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

    const negotiateOfferWithPeer = (targetUserId: string, pc: RTCPeerConnection) =>
      runPeerTask(targetUserId, async () => {
        try {
          if (!isSubscribed) return;
          if (mediaWarmupPromiseRef.current) {
            await Promise.race([
              mediaWarmupPromiseRef.current,
              new Promise<void>((resolve) => setTimeout(resolve, 450)),
            ]);
          }
          if (!isSubscribed || peerConnectionsRef.current.get(targetUserId) !== pc) return;
          if (pc.signalingState !== 'stable') {
            pendingRenegotiatePeersRef.current.add(targetUserId);
            return;
          }
          await attachLocalTracksToPc(pc, true);
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          if (!isSubscribed || pc.signalingState !== 'stable') {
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
      });

    const createPeerConnection = (
      targetUserId: string,
      targetUserName: string,
      targetRole: string
    ) => {
      if (peerConnectionsRef.current.has(targetUserId)) {
        return peerConnectionsRef.current.get(targetUserId)!;
      }

      const pc = new RTCPeerConnection({
        iceServers: WEBRTC_ICE_SERVERS,
        iceCandidatePoolSize: 2,
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require',
      });

      peerConnectionsRef.current.set(targetUserId, pc);

      pc.onsignalingstatechange = () => {
        if (
          isSubscribed &&
          pc.signalingState === 'stable' &&
          pendingRenegotiatePeersRef.current.has(targetUserId)
        ) {
          pendingRenegotiatePeersRef.current.delete(targetUserId);
          void negotiateOfferWithPeer(targetUserId, pc);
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
          peerStream
            .getTracks()
            .filter(
              (t) =>
                t.kind === incomingTrack.kind &&
                t.id !== incomingTrack.id &&
                t.readyState === 'ended'
            )
            .forEach((t) => peerStream.removeTrack(t));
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
              handRaised: existing?.handRaised || false,
              isScreenSharing: existing?.isScreenSharing || false,
            });
            return next;
          });
          if (incomingTrack.kind === 'audio') {
            unlockNativeAudio().catch(() => {});
          }
        };

        updatePeerStream();
        incomingTrack.addEventListener('unmute', updatePeerStream);
        incomingTrack.addEventListener('ended', updatePeerStream);
      };

      const triggerIceRestart = () =>
        runPeerTask(targetUserId, async () => {
          if (!isSubscribed || peerConnectionsRef.current.get(targetUserId) !== pc) return;
          try {
            if (pc.signalingState === 'stable') {
              const restartOffer = await pc.createOffer({
                iceRestart: true,
                offerToReceiveAudio: true,
                offerToReceiveVideo: true,
              });
              await pc.setLocalDescription(restartOffer);
              await sendSignal(targetUserId, 'offer', {
                type: restartOffer.type,
                sdp: restartOffer.sdp,
              });
            }
          } catch {
            /* ignore */
          }
        });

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
          void triggerIceRestart();
        } else if (pc.iceConnectionState === 'disconnected' && !existingTimer) {
          const timer = setTimeout(() => {
            disconnectTimersMap.delete(targetUserId);
            if (
              isSubscribed &&
              peerConnectionsRef.current.get(targetUserId) === pc &&
              (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed')
            ) {
              void triggerIceRestart();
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
      remoteSpeakingSignalAtRef.current.delete(targetUserId);
      setRemotePeers((prev) => {
        if (!prev.has(targetUserId)) return prev;
        const next = new Map(prev);
        next.delete(targetUserId);
        return next;
      });
    };

    const leaveFirestoreRoom = joinWebRtcRoom(
      effectiveRoomName,
      {
        id: myUserId,
        displayName,
        role: isSpeaker ? 'guest_speaker' : canEndCallForEveryone ? 'host' : effectiveRole,
        isMuted: isMutedRef.current,
        isVideoOff: isVideoOffRef.current,
        handRaised: handRaisedRef.current,
        isScreenSharing: isScreenSharingRef.current,
        cameraOrientation: cameraOrientationRef.current,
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
            void silenceNativeMicTracks();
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
            updateParticipantMediaState(
              effectiveRoomName,
              myUserId,
              {
                isMuted: true,
                isVideoOff: true,
              },
              { courseId, eventId }
            );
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
          const aActive = (!a.isMuted ? 2 : 0) + (!a.isVideoOff ? 1 : 0) + (a.isScreenSharing ? 2 : 0);
          const bActive = (!b.isMuted ? 2 : 0) + (!b.isVideoOff ? 1 : 0) + (b.isScreenSharing ? 2 : 0);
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
              isSpeaking: p.isMuted ? false : existing?.isSpeaking || false,
              isMuted: p.isMuted ?? existing?.isMuted ?? false,
              isVideoOff: p.isVideoOff ?? existing?.isVideoOff ?? false,
              handRaised: p.handRaised ?? existing?.handRaised ?? false,
              isScreenSharing: p.isScreenSharing ?? existing?.isScreenSharing ?? false,
              cameraOrientation: p.cameraOrientation ?? existing?.cameraOrientation,
            });
          }
          return next;
        });

        // 3. Establish RTCPeerConnection only for prioritized mesh peers
        await Promise.all(
          meshPeers.map(async (p) => {
            const isNewPeer = !peerConnectionsRef.current.has(p.id);
            const isOfferer = myUserId > p.id;
            const pc = createPeerConnection(p.id, p.displayName, p.role);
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
                    void negotiateOfferWithPeer(p.id, pc);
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
            handRaised?: boolean;
            isScreenSharing?: boolean;
            cameraOrientation?: CameraOrientation;
            isSpeaking?: boolean;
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
            await runPeerTask(msg.senderId, async () => {
              if (!isSubscribed) return;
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
                  handRaised: false,
                  isScreenSharing: false,
                });
                return next;
              });

              const pc = createPeerConnection(
                msg.senderId,
                msg.senderName || 'Participant',
                msg.senderRole || 'Learner'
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

              // If we have live audio/video tracks not yet sent on any negotiated transceiver, follow up cleanly
              const hasLiveAudio = Boolean(localStreamRef.current?.getAudioTracks().some((t) => t.readyState === 'live'));
              const activeVid = screenStreamRef.current?.getVideoTracks().some((t) => t.readyState === 'live')
                ? screenStreamRef.current
                : localStreamRef.current;
              const hasLiveVideo = Boolean(activeVid?.getVideoTracks().some((t) => t.readyState === 'live'));
              const audioTr = findBestTransceiver(pc, 'audio');
              const videoTr = findBestTransceiver(pc, 'video');
              const needsAudioReneg =
                hasLiveAudio &&
                (!audioTr || !audioTr.sender.track || (audioTr.direction !== 'sendrecv' && audioTr.direction !== 'sendonly'));
              const needsVideoReneg =
                hasLiveVideo &&
                (!videoTr || !videoTr.sender.track || (videoTr.direction !== 'sendrecv' && videoTr.direction !== 'sendonly'));
              if (needsAudioReneg || needsVideoReneg) {
                setTimeout(() => {
                  if (isSubscribed && peerConnectionsRef.current.get(msg.senderId) === pc) {
                    void negotiateOfferWithPeer(msg.senderId, pc);
                  }
                }, 80);
              }
            });
          } else if (msg.type === 'answer' && payload.sdp) {
            await runPeerTask(msg.senderId, async () => {
              if (!isSubscribed) return;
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
            });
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
            const mediaPayload = payload as typeof payload & {
              senderIsHost?: boolean;
              senderRole?: string;
            };
            const senderIsHost = Boolean(mediaPayload.senderIsHost ?? (msg.senderRole !== 'Moderator'));
            const isExemptFromSender =
              canEndCallForEveryone ||
              (!senderIsHost && isLocalModeratorRef.current && Boolean(payload.applyToAll));
            if (!isExemptFromSender && (payload.applyToAll || msg.targetId === myUserId)) {
              const actorLabel = mediaPayload.senderRole === 'Moderator' || msg.senderRole === 'Moderator'
                ? 'A moderator'
                : 'The host';
              const stateUpdate: { isMuted?: boolean; isVideoOff?: boolean } = {};
              if (payload.muteAudio) {
                isMutedRef.current = true;
                setIsMuted(true);
                setLocalIsSpeaking(false);
                void silenceNativeMicTracks();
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
                updateParticipantMediaState(effectiveRoomName, myUserId, stateUpdate, { courseId, eventId });
              }
              if (payload.muteAudio && payload.turnOffVideo) {
                setMediaDeviceWarning(
                  `${actorLabel} muted your microphone and turned off your camera. You can turn them back on anytime.`
                );
                setMediaWarningNonce((n) => n + 1);
              } else if (payload.muteAudio) {
                setMediaDeviceWarning(
                  `${actorLabel} muted your microphone. You can turn it back on anytime.`
                );
                setMediaWarningNonce((n) => n + 1);
              } else if (payload.turnOffVideo) {
                setMediaDeviceWarning(
                  `${actorLabel} turned off your camera. You can turn it back on anytime.`
                );
                setMediaWarningNonce((n) => n + 1);
              }
            }
          } else if (msg.type === 'mute-state') {
            const mutedNow = Boolean(payload.isMuted);
            if (mutedNow) {
              remoteSpeakingSignalAtRef.current.set(msg.senderId, { speaking: false, at: Date.now() });
            }
            setRemotePeers((prev) => {
              const existing = prev.get(msg.senderId);
              if (!existing) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, {
                ...existing,
                isMuted: mutedNow,
                isSpeaking: mutedNow ? false : existing.isSpeaking,
              });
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
          } else if (msg.type === 'hand-state') {
            const raisedNow = Boolean(payload.handRaised);
            setRemotePeers((prev) => {
              const existing = prev.get(msg.senderId);
              if (!existing) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, {
                ...existing,
                handRaised: raisedNow,
                handRaisedAt: raisedNow ? existing.handRaisedAt || Date.now() : undefined,
              });
              return next;
            });
          } else if (msg.type === 'lower-hand') {
            const lowerData = payload as typeof payload & {
              applyToAll?: boolean;
              senderRole?: string;
            };
            const applyToAll = Boolean(lowerData.applyToAll);
            const targetId = msg.targetId;
            const actorLabel =
              lowerData.senderRole === 'Moderator' || msg.senderRole === 'Moderator'
                ? 'A moderator'
                : 'The host';
            if ((applyToAll || targetId === myUserId) && msg.senderId !== myUserId) {
              if (handRaisedRef.current) {
                handRaisedRef.current = false;
                setHandRaised(false);
                setLocalHandRaisedAt(null);
                updateParticipantMediaState(effectiveRoomName, myUserId, { handRaised: false }, { courseId, eventId });
                setMediaDeviceWarning(`${actorLabel} lowered your hand.`);
                setMediaWarningNonce((n) => n + 1);
              }
            }
            setRemotePeers((prev) => {
              let changed = false;
              const next = new Map(prev);
              next.forEach((peer, id) => {
                if ((applyToAll || id === targetId) && peer.handRaised) {
                  changed = true;
                  next.set(id, { ...peer, handRaised: false, handRaisedAt: undefined });
                }
              });
              return changed ? next : prev;
            });
          } else if (msg.type === 'reaction') {
            const rxData = payload as typeof payload & { id?: string; emoji?: string; senderName?: string };
            if (rxData.emoji && msg.senderId !== myUserId) {
              pushFloatingReaction({
                id: rxData.id || `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                emoji: rxData.emoji,
                senderName: rxData.senderName || msg.senderName || 'Participant',
              });
            }
          } else if (msg.type === 'camera-orientation') {
            const incomingOrientation =
              payload.cameraOrientation === 'portrait' || payload.cameraOrientation === 'landscape'
                ? payload.cameraOrientation
                : undefined;
            if (incomingOrientation) {
              setRemotePeers((prev) => {
                const existing = prev.get(msg.senderId);
                if (!existing) return prev;
                if (existing.cameraOrientation === incomingOrientation) return prev;
                const next = new Map(prev);
                next.set(msg.senderId, { ...existing, cameraOrientation: incomingOrientation });
                return next;
              });
            }
          } else if (msg.type === 'screen-state') {
            const sharing = Boolean(payload.isScreenSharing);
            setRemotePeers((prev) => {
              const existing = prev.get(msg.senderId);
              if (!existing) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, { ...existing, isScreenSharing: sharing });
              return next;
            });
          } else if (msg.type === 'speaking-state') {
            const speaking = Boolean(payload.isSpeaking);
            remoteSpeakingSignalAtRef.current.set(msg.senderId, { speaking, at: Date.now() });
            setRemotePeers((prev) => {
              const existing = prev.get(msg.senderId);
              if (!existing) return prev;
              const effectiveSpeaking = existing.isMuted ? false : speaking;
              if (Boolean(existing.isSpeaking) === effectiveSpeaking) return prev;
              const next = new Map(prev);
              next.set(msg.senderId, { ...existing, isSpeaking: effectiveSpeaking });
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
          } else if (msg.type === 'recording-auth' && msg.data) {
            const authData = msg.data as {
              mode?: 'none' | 'moderators' | 'all';
              declinedIdentity?: string | null;
            };
            handleRecordingAuthReceivedRef.current({
              mode:
                authData.mode === 'none' ||
                authData.mode === 'moderators' ||
                authData.mode === 'all'
                  ? authData.mode
                  : undefined,
              declinedIdentity: authData.declinedIdentity ?? null,
            });
          } else if (msg.type === 'recording-request' && msg.data) {
            const reqData = msg.data as {
              identity?: string;
              userId?: string;
              displayName?: string;
              role?: string;
              isModerator?: boolean;
              requestedAt?: number;
            };
            const reqIdentity = String(reqData.identity || msg.senderId || '').trim();
            if (reqIdentity) {
              handleRecordingRequestReceivedRef.current({
                identity: reqIdentity,
                userId: reqData.userId || msg.senderId,
                displayName: String(reqData.displayName || msg.senderName || 'Participant').slice(0, 80),
                role: reqData.role || msg.senderRole,
                isModerator: Boolean(reqData.isModerator),
                requestedAt: Number(reqData.requestedAt || Date.now()),
              });
            }
          }
        } catch (err) {
          console.warn('[WebRTC Signaling] Notice:', err);
        }
      },
      () => {
        handleRemoteHostEndedCallRef.current();
      },
      {
        isHost: isOriginalHost,
        notifyOnEmpty: false,
        email: effectiveEmail,
        sessionId: sessionInstanceId,
        courseId,
        eventId,
        onHostPresenceChange: (present) => {
          if (!isOriginalHost) {
            setHostTemporarilyAway(!present);
          }
        },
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
  }, [useLiveKitRoom, isConnecting, sessionAccessError, effectiveRoomName, courseId, eventId, isEventCall, myUserId, effectiveEmail, sessionInstanceId, displayName, effectiveRole, isOriginalHost, isSpeaker, unlockNativeAudio, runPeerTask, silenceNativeMicTracks, pushFloatingReaction]);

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

    peerConnectionsRef.current.forEach((pc, targetUserId) => {
      void runPeerTask(targetUserId, async () => {
        if (peerConnectionsRef.current.get(targetUserId) !== pc) return;
        // Do not prematurely create uncommitted mid:null transceivers on an answerer still awaiting the remote offer
        if (!pc.remoteDescription && myUserId < targetUserId) {
          return;
        }

        let modified = false;

        const micAudioTrack = !isMutedRef.current
          ? micStream.getAudioTracks().find((t) => t.readyState !== 'ended') || null
          : null;
        if (micAudioTrack) {
          micAudioTrack.enabled = true;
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

        const activeVideoStream = screenStreamRef.current?.getVideoTracks().some((t) => t.readyState !== 'ended')
          ? screenStreamRef.current
          : micStream;
        const activeVideoTrack = activeVideoStream.getVideoTracks().find((t) => t.readyState !== 'ended') || null;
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
              await sendWebRtcSignal(
                effectiveRoomName,
                {
                  senderId: myUserId,
                  senderName: displayName,
                  senderRole: roleLabel,
                  targetId: targetUserId,
                  type: 'offer',
                  data: { type: offer.type, sdp: offer.sdp },
                },
                { courseId, eventId }
              );
            } catch {
              /* ignore */
            }
          } else {
            pendingRenegotiatePeersRef.current.add(targetUserId);
          }
        }
      });
    });
  }, [useLiveKitRoom, isLocalMediaReady, localMediaRevision, effectiveRoomName, courseId, eventId, myUserId, displayName, roleLabel, runPeerTask]);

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
            await runPeerTask(targetUserId, async () => {
              if (peerConnectionsRef.current.get(targetUserId) !== pc) return;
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
                pc.addTrack(newAudioTrack, localStreamRef.current!);
                needsOffer = true;
              }
              if (needsOffer) {
                if (pc.signalingState === 'stable') {
                  try {
                    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
                    await pc.setLocalDescription(offer);
                    await sendWebRtcSignal(
                      effectiveRoomName,
                      {
                        senderId: myUserId,
                        senderName: displayName,
                        senderRole: roleLabel,
                        targetId: targetUserId,
                        type: 'offer',
                        data: { type: offer.type, sdp: offer.sdp },
                      },
                      { courseId, eventId }
                    );
                  } catch {
                    /* ignore */
                  }
                } else {
                  pendingRenegotiatePeersRef.current.add(targetUserId);
                }
              }
            });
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
      lastSentSpeakingRef.current = false;
      await silenceNativeMicTracks();
    } else if (localStreamRef.current) {
      const liveAudioTrack = localStreamRef.current.getAudioTracks().find((t) => t.readyState === 'live') || null;
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
      if (liveAudioTrack) {
        for (const pc of peerConnectionsRef.current.values()) {
          const audioTr = pc.getTransceivers().find(
            (t) =>
              t.currentDirection !== 'stopped' &&
              t.direction !== 'stopped' &&
              (t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio')
          );
          if (audioTr && audioTr.sender.track?.id !== liveAudioTrack.id) {
            await audioTr.sender.replaceTrack(liveAudioTrack).catch(() => {});
          }
        }
      }
    }
    updateParticipantMediaState(effectiveRoomName, myUserId, { isMuted: nextMuted }, { courseId, eventId });
    if (nextMuted) {
      void sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayName,
          senderRole: roleLabel,
          targetId: null,
          type: 'speaking-state',
          data: { isSpeaking: false },
        },
        { courseId, eventId }
      );
    }
  };

  // Helper to push any video track (camera or screen share) onto every peer's video transceiver with renegotiation when needed
  const pushVideoTrackToAllPeers = useCallback(
    async (newTrack: MediaStreamTrack | null, ownerStream?: MediaStream | null) => {
      await Promise.all(
        Array.from(peerConnectionsRef.current.entries()).map(([targetUserId, pc]) =>
          runPeerTask(targetUserId, async () => {
            if (peerConnectionsRef.current.get(targetUserId) !== pc) return;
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
                  await sendWebRtcSignal(
                    effectiveRoomName,
                    {
                      senderId: myUserId,
                      senderName: displayName,
                      senderRole: roleLabel,
                      targetId: targetUserId,
                      type: 'offer',
                      data: { type: offer.type, sdp: offer.sdp },
                    },
                    { courseId, eventId }
                  );
                } catch {
                  /* ignore */
                }
              } else {
                pendingRenegotiatePeersRef.current.add(targetUserId);
              }
            }
          })
        )
      );
    },
    [effectiveRoomName, courseId, eventId, myUserId, displayName, roleLabel, runPeerTask]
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
      updateParticipantMediaState(effectiveRoomName, myUserId, { isVideoOff: next }, { courseId, eventId });
    }
  };

  // Standardized Microphone Option switcher (Default / Speaker / Headset) — filters out virtual OS drivers like Microsoft Teams Audio
  const handleSelectMicPreset = useCallback(async (preset: MicAudioPreset) => {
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
          if (isMutedRef.current) {
            // Save preferred input device without restarting or unmuting the microphone
            await room.switchActiveDevice('audioinput', targetInput.deviceId).catch(() => {});
            await enforceLiveKitLocalMicMuted(room);
          } else {
            await room.switchActiveDevice('audioinput', targetInput.deviceId).catch(async () => {
              const micPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
              const micTrack = micPub?.track as LocalAudioTrack | undefined;
              if (micTrack && !isMutedRef.current) {
                await micTrack.restartTrack({
                  deviceId: { ideal: targetInput!.deviceId },
                  echoCancellation: true,
                  noiseSuppression: true,
                  autoGainControl: true,
                });
              }
            });
          }
        }
        if (targetOutput?.deviceId && 'setSinkId' in HTMLMediaElement.prototype) {
          await room.switchActiveDevice('audiooutput', targetOutput.deviceId).catch(() => {});
        }
      } else {
        if (!isMutedRef.current) {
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
              if (isMutedRef.current) {
                newAudioTrack.enabled = false;
                newAudioTrack.stop();
              } else {
                newAudioTrack.enabled = true;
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
            ? { deviceId: { exact: targetCam.deviceId } }
            : targetCam?.deviceId
              ? {
                  deviceId: { ideal: targetCam.deviceId },
                  ...(facingMode ? { facingMode: { ideal: facingMode } } : {}),
                }
              : {
                  facingMode: { ideal: facingMode || 'user' },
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

  const broadcastNativeCameraOrientation = useCallback(
    (orientation: CameraOrientation) => {
      if (useLiveKitRoomRef.current) return;
      updateParticipantMediaState(
        effectiveRoomName,
        myUserId,
        { cameraOrientation: orientation },
        { courseId, eventId }
      );
      void sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayNameRef.current,
          senderRole: roleLabelRef.current,
          targetId: null,
          type: 'camera-orientation',
          data: { cameraOrientation: orientation },
        },
        { courseId, eventId }
      );
    },
    [effectiveRoomName, myUserId, courseId, eventId]
  );

  // Align default camera orientation with the camera's real natural stream orientation until the user toggles manually
  const handleNaturalLocalOrientationDetected = useCallback(
    (naturalOrientation: CameraOrientation) => {
      if (hasManualCameraOrientationRef.current) return;
      if (cameraOrientationRef.current === naturalOrientation) return;
      cameraOrientationRef.current = naturalOrientation;
      setCameraOrientation(naturalOrientation);
      broadcastNativeCameraOrientation(naturalOrientation);
    },
    [broadcastNativeCameraOrientation]
  );

  // Switch between Landscape (16:9) and Portrait (9:16) camera view and sync identically across local & remote tiles
  const handleSelectCameraOrientation = useCallback(
    async (orientation: CameraOrientation) => {
      hasManualCameraOrientationRef.current = true;
      cameraOrientationRef.current = orientation;
      setCameraOrientation(orientation);
      broadcastNativeCameraOrientation(orientation);
    },
    [broadcastNativeCameraOrientation]
  );

  const handleToggleCameraOrientation = useCallback(() => {
    const next: CameraOrientation = cameraOrientationRef.current === 'portrait' ? 'landscape' : 'portrait';
    void handleSelectCameraOrientation(next);
  }, [handleSelectCameraOrientation]);

  const hasNativeDisplayMedia = useCallback((): boolean => {
    if (typeof navigator === 'undefined') return false;
    const mediaDevices = navigator.mediaDevices;
    const legacyNav = navigator as Navigator & {
      getDisplayMedia?: (constraints?: DisplayMediaStreamOptions) => Promise<MediaStream>;
    };
    const isFirefox = /firefox|fxios/i.test(navigator.userAgent || '');
    return Boolean(
      (mediaDevices && typeof mediaDevices.getDisplayMedia === 'function') ||
        typeof legacyNav.getDisplayMedia === 'function' ||
        (isFirefox && mediaDevices && typeof mediaDevices.getUserMedia === 'function')
    );
  }, []);

  // Native browser OS screen-capture helper (must be invoked synchronously on user gesture for Android/iOS/desktop)
  const acquireDisplayCaptureStream = useCallback((): Promise<MediaStream> => {
    if (typeof navigator === 'undefined') {
      const err = new Error('DISPLAY_MEDIA_UNAVAILABLE');
      err.name = 'DisplayMediaUnavailableError';
      return Promise.reject(err);
    }

    const mediaDevices = navigator.mediaDevices;
    const legacyNav = navigator as Navigator & {
      getDisplayMedia?: (constraints?: DisplayMediaStreamOptions) => Promise<MediaStream>;
    };
    const ua = navigator.userAgent || '';
    const isFirefox = /firefox|fxios/i.test(ua);
    const isSafari = /safari/i.test(ua) && !/chrome|chromium|crios|edg|opr/i.test(ua);
    const isMobileOrTablet =
      /android|iphone|ipad|ipod|mobile|tablet/i.test(ua) ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);

    const callDisplayCapture = (
      constraints: DisplayMediaStreamOptions
    ): Promise<MediaStream> => {
      if (mediaDevices && typeof mediaDevices.getDisplayMedia === 'function') {
        return mediaDevices.getDisplayMedia(constraints);
      }
      if (typeof legacyNav.getDisplayMedia === 'function') {
        return legacyNav.getDisplayMedia(constraints);
      }
      if (isFirefox && mediaDevices && typeof mediaDevices.getUserMedia === 'function') {
        return mediaDevices.getUserMedia({
          video: { mediaSource: 'screen' } as MediaTrackConstraints,
        });
      }
      const err = new Error('DISPLAY_MEDIA_UNAVAILABLE');
      err.name = 'DisplayMediaUnavailableError';
      return Promise.reject(err);
    };

    // Call getDisplayMedia({ video: true }) synchronously inside the tap gesture on mobile/tablet/Safari/Firefox
    if (isFirefox || isSafari || isMobileOrTablet) {
      return callDisplayCapture({ video: true });
    }

    return callDisplayCapture({ video: true, audio: true }).catch((firstErr) => {
      const errName = firstErr instanceof Error ? firstErr.name : '';
      if (
        errName === 'DisplayMediaUnavailableError' ||
        errName === 'NotAllowedError' ||
        errName === 'SecurityError' ||
        errName === 'AbortError'
      ) {
        throw firstErr;
      }
      return callDisplayCapture({ video: true });
    });
  }, []);

  const triggerFileScreenShareFallback = useCallback(() => {
    const input = mobileScreenFileInputRef.current;
    if (input) {
      input.value = '';
      input.click();
    }
  }, []);

  // Native browser screen share control (with seamless multi-format file picker fallback on mobile/Android)
  const toggleScreenShare = async () => {
    const stopSharingCleanup = async () => {
      if (fileScreenShareControllerRef.current) {
        fileScreenShareControllerRef.current.cleanup();
        fileScreenShareControllerRef.current = null;
      }
      setSharedFilePageState(null);
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      isScreenSharingRef.current = false;
      setIsScreenSharing(false);
      const camTrack = localStreamRef.current?.getVideoTracks().find((t) => t.readyState !== 'ended') || null;
      await pushVideoTrackToAllPeers(camTrack, localStreamRef.current);
      const restoreVideoOff = isVideoOffRef.current;
      wasVideoOffBeforeShareRef.current = false;
      updateParticipantMediaState(
        effectiveRoomName,
        myUserId,
        { isVideoOff: restoreVideoOff, isScreenSharing: false },
        { courseId, eventId }
      );
      void sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayName,
          senderRole: roleLabel,
          targetId: null,
          type: 'screen-state',
          data: { isScreenSharing: false },
        },
        { courseId, eventId }
      );
    };

    if (isScreenSharing) {
      await stopSharingCleanup();
    } else {
      if (!canShareScreen) {
        setMediaDeviceWarning('Screen sharing is restricted to hosts, guest speakers, and host-authorized participants.');
        return;
      }
      // If browser does not expose getDisplayMedia (e.g. Android Chrome), open the file picker synchronously inside the user tap gesture
      if (!hasNativeDisplayMedia()) {
        triggerFileScreenShareFallback();
        return;
      }
      try {
        const screenStream = await acquireDisplayCaptureStream();
        const screenTrack = screenStream.getVideoTracks()[0];
        if (!screenTrack || screenTrack.readyState !== 'live') {
          screenStream.getTracks().forEach((t) => t.stop());
          triggerFileScreenShareFallback();
          return;
        }
        try {
          screenTrack.contentHint = 'detail';
        } catch {
          /* ignore */
        }

        screenStreamRef.current = screenStream;
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = screenStream;
          screenVideoRef.current.play().catch(() => {});
        }
        wasVideoOffBeforeShareRef.current = isVideoOffRef.current;
        isScreenSharingRef.current = true;
        setIsScreenSharing(true);
        setMediaDeviceWarning(null);
        // Ensure remote tiles show the shared screen even if sender's camera was off
        updateParticipantMediaState(
          effectiveRoomName,
          myUserId,
          { isVideoOff: false, isScreenSharing: true },
          { courseId, eventId }
        );
        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayName,
            senderRole: roleLabel,
            targetId: null,
            type: 'screen-state',
            data: { isScreenSharing: true },
          },
          { courseId, eventId }
        );

        screenTrack.onended = () => {
          stopSharingCleanup().catch(() => {});
        };
        await pushVideoTrackToAllPeers(screenTrack, screenStream);
      } catch (err) {
        console.warn('Screen share cancelled or restricted:', err);
        const name = err instanceof Error ? err.name : '';
        const lowerMsg = err instanceof Error ? err.message.toLowerCase() : '';
        const isExplicitCancel =
          (name === 'NotAllowedError' || name === 'AbortError') &&
          (lowerMsg.includes('cancel') || lowerMsg.includes('dismiss') || lowerMsg.includes('denied by user'));
        if (!isExplicitCancel) {
          // Seamless fallback: open file picker (images, videos, PDFs, slides, docs) and stream directly to screen-share
          triggerFileScreenShareFallback();
        }
      }
    }
  };
  useEffect(() => {
    toggleScreenShareRef.current = toggleScreenShare;
  });

  // Speaker / Call Audio output mode switcher (Loudspeaker / Phone Speaker / Headphones / Mute Call Audio)
  const applyCallAudioOutputToElements = useCallback(
    (mode: SpeakerOutputMode, sinkId: string | null) => {
      if (typeof document === 'undefined') return;
      const muted = mode === 'muted';
      const baseVol = mode === 'earpiece' ? 0.45 : 1;
      const finalVol = muted ? 0 : isRemoteAudioDuckedRef.current ? Math.min(0.25, baseVol * 0.45) : baseVol;

      const applyEl = (el: HTMLAudioElement) => {
        el.muted = muted;
        el.volume = finalVol;
        if (sinkId) {
          const sinkEl = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
          if (typeof sinkEl.setSinkId === 'function') {
            void sinkEl.setSinkId(sinkId).catch(() => {});
          }
        }
      };

      const rootEl = containerRef.current;
      if (rootEl) {
        rootEl.querySelectorAll<HTMLAudioElement>('audio').forEach(applyEl);
      }
      document.querySelectorAll<HTMLAudioElement>('audio[data-bp-remote-audio="true"]').forEach(applyEl);
    },
    []
  );

  const handleSelectSpeakerOutputMode = useCallback(
    async (mode: SpeakerOutputMode, opts?: { silent?: boolean }) => {
      speakerOutputModeRef.current = mode;
      setSpeakerOutputMode(mode);

      if (mode === 'muted') {
        applyCallAudioOutputToElements('muted', selectedAudioSinkIdRef.current);
        if (!opts?.silent) {
          setMediaDeviceWarning('Call audio muted. Your microphone is not affected.');
        }
        return;
      }

      let resolvedSinkId: string | null = null;
      let notice: string | null = null;

      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
          const realOutputs = devices.filter(
            (d) => d.kind === 'audiooutput' && d.deviceId && !VIRTUAL_DEVICE_REGEX.test(d.label || '')
          );

          let targetOutput: MediaDeviceInfo | undefined;
          if (mode === 'headphones') {
            targetOutput = realOutputs.find((d) => HEADSET_DEVICE_REGEX.test(d.label || ''));
            if (!targetOutput) {
              targetOutput = realOutputs.find((d) => d.deviceId === 'default') || realOutputs[0];
              notice = 'Headphones mode selected — audio will route automatically once wired or Bluetooth headphones are connected.';
            }
          } else if (mode === 'earpiece') {
            targetOutput =
              realOutputs.find((d) => EARPIECE_DEVICE_REGEX.test(d.label || '')) ||
              realOutputs.find((d) => d.deviceId === 'communications') ||
              realOutputs.find((d) => d.deviceId === 'default') ||
              realOutputs[0];
            if (!realOutputs.some((d) => EARPIECE_DEVICE_REGEX.test(d.label || '') || d.deviceId === 'communications')) {
              notice = 'Device speaker profile active (balanced volume for close listening).';
            }
          } else {
            // Loudspeaker
            targetOutput =
              realOutputs.find(
                (d) =>
                  SPEAKER_DEVICE_REGEX.test(d.label || '') &&
                  !HEADSET_DEVICE_REGEX.test(d.label || '') &&
                  !EARPIECE_DEVICE_REGEX.test(d.label || '')
              ) ||
              realOutputs.find((d) => d.deviceId === 'default') ||
              realOutputs[0];
          }

          if (targetOutput?.deviceId) {
            resolvedSinkId = targetOutput.deviceId;
            if (
              useLiveKitRoomRef.current &&
              lkRoomRef.current &&
              lkRoomRef.current.state === ConnectionState.Connected &&
              'setSinkId' in HTMLMediaElement.prototype
            ) {
              await lkRoomRef.current.switchActiveDevice('audiooutput', targetOutput.deviceId).catch(() => {});
            }
          }
        }
      } catch {
        /* fallback gracefully to default sink with mode volume */
      }

      selectedAudioSinkIdRef.current = resolvedSinkId;
      setSelectedAudioSinkId(resolvedSinkId);
      applyCallAudioOutputToElements(mode, resolvedSinkId);
      if (useLiveKitRoomRef.current && lkRoomRef.current) {
        lkRoomRef.current.startAudio().catch(() => {});
      }

      if (!opts?.silent) {
        if (notice) {
          setMediaDeviceWarning(notice);
        } else {
          setMediaDeviceWarning(null);
        }
      }
    },
    [applyCallAudioOutputToElements]
  );

  const handleSelectAudioProfile = useCallback(
    async (profile: UnifiedAudioProfile) => {
      setSelectedAudioProfile(profile);
      if (profile === 'headset') {
        lastUnmutedSpeakerModeRef.current = 'headphones';
        await handleSelectMicPreset('headset');
        await handleSelectSpeakerOutputMode('headphones');
      } else if (profile === 'device') {
        lastUnmutedSpeakerModeRef.current = 'earpiece';
        await handleSelectMicPreset('speaker');
        await handleSelectSpeakerOutputMode('earpiece');
      } else if (profile === 'loudspeaker') {
        lastUnmutedSpeakerModeRef.current = 'loudspeaker';
        await handleSelectMicPreset('speaker');
        await handleSelectSpeakerOutputMode('loudspeaker');
      } else {
        lastUnmutedSpeakerModeRef.current = 'loudspeaker';
        await handleSelectMicPreset('default');
        await handleSelectSpeakerOutputMode('loudspeaker', { silent: true });
      }
    },
    [handleSelectMicPreset, handleSelectSpeakerOutputMode]
  );

  const handleToggleSpeakerMute = useCallback(() => {
    if (speakerOutputModeRef.current === 'muted') {
      const restoreMode = lastUnmutedSpeakerModeRef.current || 'loudspeaker';
      void handleSelectSpeakerOutputMode(restoreMode);
      if (useLiveKitRoomRef.current && lkRoomRef.current) {
        lkRoomRef.current.startAudio().catch(() => {});
      }
    } else {
      lastUnmutedSpeakerModeRef.current = speakerOutputModeRef.current;
      void handleSelectSpeakerOutputMode('muted');
    }
  }, [handleSelectSpeakerOutputMode]);

  // Always start with active speaker output when entering a live call room
  useEffect(() => {
    speakerOutputModeRef.current = 'loudspeaker';
    lastUnmutedSpeakerModeRef.current = 'loudspeaker';
    applyCallAudioOutputToElements('loudspeaker', selectedAudioSinkIdRef.current);
    const timer = window.setTimeout(() => {
      void handleSelectSpeakerOutputMode('loudspeaker', { silent: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [effectiveRoomName, applyCallAudioOutputToElements, handleSelectSpeakerOutputMode]);

  // Re-apply call audio output settings whenever mode changes or audio devices are plugged/unplugged
  useEffect(() => {
    applyCallAudioOutputToElements(speakerOutputMode, selectedAudioSinkId);
  }, [speakerOutputMode, selectedAudioSinkId, applyCallAudioOutputToElements]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;
    const onDeviceChange = () => {
      if (speakerOutputModeRef.current !== 'muted') {
        void handleSelectSpeakerOutputMode(speakerOutputModeRef.current, { silent: true });
      }
    };
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
    };
  }, [handleSelectSpeakerOutputMode]);

  // Hand raise control: sets or toggles state and notifies everyone in LiveKit Cloud & Native WebRTC
  const setLocalHandRaisedState = useCallback(
    (next: boolean) => {
      handRaisedRef.current = next;
      setHandRaised(next);
      setLocalHandRaisedAt(next ? Date.now() : null);

      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-hand-state',
            identity: lkRoomRef.current.localParticipant.identity,
            displayName: displayNameRef.current,
            role: roleLabelRef.current,
            handRaised: next,
          });
          lkRoomRef.current.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      } else {
        updateParticipantMediaState(effectiveRoomName, myUserId, { handRaised: next }, { courseId, eventId });
        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayNameRef.current,
            senderRole: roleLabelRef.current,
            targetId: null,
            type: 'hand-state',
            data: { handRaised: next },
          },
          { courseId, eventId }
        );
      }
    },
    [effectiveRoomName, myUserId, courseId, eventId]
  );

  const toggleRaiseHand = () => {
    setLocalHandRaisedState(!handRaisedRef.current);
  };

  // Host & Moderator control: lower a specific participant's hand or lower all raised hands
  const handleModerateLowerHand = useCallback(
    (targetId: string | null, applyToAll = false) => {
      if (!canModerateCall) return;
      const senderRoleLabel = canEndCallForEveryone ? 'Host' : 'Moderator';
      const senderIdentity =
        useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected
          ? lkRoomRef.current.localParticipant.identity
          : myUserId;

      if (applyToAll && handRaisedRef.current) {
        setLocalHandRaisedState(false);
      }

      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        if (applyToAll) {
          setLkHandRaisedMap({});
          setLkHandRaisedOrderMap({});
        } else if (targetId) {
          setLkHandRaisedMap((prev) => {
            if (!prev[targetId]) return prev;
            const next = { ...prev };
            delete next[targetId];
            return next;
          });
          setLkHandRaisedOrderMap((prev) => {
            if (!(targetId in prev)) return prev;
            const next = { ...prev };
            delete next[targetId];
            return next;
          });
        }

        try {
          const packet = JSON.stringify({
            kind: 'bp-lower-hand',
            targetIdentity: applyToAll ? null : targetId,
            applyToAll,
            senderIdentity,
            senderName: displayNameRef.current,
            senderRole: senderRoleLabel,
          });
          lkRoomRef.current.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      } else {
        setRemotePeers((prev) => {
          let changed = false;
          const next = new Map(prev);
          next.forEach((peer, id) => {
            if ((applyToAll || id === targetId) && peer.handRaised) {
              changed = true;
              next.set(id, { ...peer, handRaised: false, handRaisedAt: undefined });
            }
          });
          return changed ? next : prev;
        });

        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayNameRef.current,
            senderRole: senderRoleLabel,
            targetId: applyToAll ? null : targetId,
            type: 'lower-hand',
            data: {
              applyToAll,
              senderRole: senderRoleLabel,
            },
          },
          { courseId, eventId }
        );
      }
    },
    [canModerateCall, canEndCallForEveryone, myUserId, effectiveRoomName, courseId, eventId, setLocalHandRaisedState]
  );

  const handleLowerHandCommandReceived = useCallback(
    (payload: {
      targetIdentity: string | null;
      applyToAll: boolean;
      actorLabel: string;
      isTargetMe: boolean;
    }) => {
      if (payload.applyToAll) {
        setLkHandRaisedMap({});
        setLkHandRaisedOrderMap({});
      } else if (payload.targetIdentity) {
        const tid = payload.targetIdentity;
        setLkHandRaisedMap((prev) => {
          if (!prev[tid]) return prev;
          const next = { ...prev };
          delete next[tid];
          return next;
        });
        setLkHandRaisedOrderMap((prev) => {
          if (!(tid in prev)) return prev;
          const next = { ...prev };
          delete next[tid];
          return next;
        });
      }

      if (payload.isTargetMe && handRaisedRef.current) {
        setLocalHandRaisedState(false);
        setMediaDeviceWarning(`${payload.actorLabel} lowered your hand.`);
        setMediaWarningNonce((n) => n + 1);
      }
    },
    [setLocalHandRaisedState]
  );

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
      void sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayName,
          senderRole: roleLabel,
          targetId: null,
          type: 'chat',
          data: { id: msgId, text: cleanedText, time: timeStr, createdAt: now },
        },
        { courseId, eventId }
      );
    }
  };

  const syncAttendanceEngagement = useCallback(
    (opts?: { isLeaving?: boolean; endClass?: boolean }) => {
      const elapsedMs = Date.now() - sessionStartTimeRef.current;
      const durationMins = Math.max(1, Math.round(elapsedMs / 60000));
      const targetCourseId = courseId || eventId || cleanRoomName;
      const guestIdentity = !currentUser ? getStoredGuestIdentity() : null;
      const targetUserId =
        resolvedAccountUserId ||
        guestIdentity?.id ||
        `guest_${(displayName || 'Guest').replace(/\s+/g, '_')}`;
      const targetUserName = currentUser?.name || displayName || 'Learner';
      const targetUserEmail = effectiveEmail || guestIdentity?.email || undefined;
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
    [courseId, courseTitle, eventId, eventTitle, isEventCall, sessionDisplayTitle, cleanRoomName, currentUser, resolvedAccountUserId, effectiveEmail, displayName, effectiveRole, isHost, isSpeaker, recordLiveOnlineEngagement],
  );

  // Record check-in ONCE when entering and check-out ONCE when leaving/ending (never loops on context re-renders)
  const syncAttendanceEngagementRef = useRef(syncAttendanceEngagement);
  useEffect(() => {
    syncAttendanceEngagementRef.current = syncAttendanceEngagement;
  }, [syncAttendanceEngagement]);
  const hasCheckedInRef = useRef(false);
  const hasCheckedOutRef = useRef(false);
  const hasEndedClassAttendanceRef = useRef(false);

  const recordCheckOutOnce = useCallback((opts?: { endClass?: boolean }) => {
    const wantsEnd = Boolean(opts?.endClass);
    if (wantsEnd) {
      if (hasEndedClassAttendanceRef.current) return Promise.resolve();
      hasEndedClassAttendanceRef.current = true;
      hasCheckedOutRef.current = true;
      return syncAttendanceEngagementRef.current({ isLeaving: true, endClass: true });
    }
    if (hasCheckedOutRef.current) return Promise.resolve();
    hasCheckedOutRef.current = true;
    return syncAttendanceEngagementRef.current({ isLeaving: true, endClass: false });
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
    await endLiveClassSessionApi(
      effectiveRoomName,
      eventId ? undefined : courseId,
      eventId,
      myUserId,
    ).catch(console.error);
    if (eventId) {
      await endEventLiveSession(eventId).catch(console.error);
      dispatchFeedbackPrompt({
        kind: 'platform_testimonial',
        context: 'event_ended',
        sessionTitle: eventTitle,
      });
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
      dispatchFeedbackPrompt({
        kind: 'platform_testimonial',
        context: 'class_ended',
        sessionTitle: courseTitle,
      });
    }
  };

  // Handles host ending the call for everyone: immediately disconnects media, LiveKit, WebRTC, and PiP,
  // and exits the call cleanly without showing any rejoin prompt or warning banner.
  const handleRemoteHostEndedCall = useCallback(() => {
    if (isEndingSessionRef.current) return;
    isEndingSessionRef.current = true;
    clearScheduledLiveKitReconnect();

    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
    }

    liveKitDisconnectRef.current?.();
    cleanupLocalMediaAndConnections();
    const checkoutPromise = recordCheckOutOnce({ endClass: false });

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

    setCallIssue(null);
    setSessionAccessError(null);
    setCallEndedByHostNotice(true);
    onHostEndedCallRef.current?.();

    if (isSpeaker && typeof window !== 'undefined' && window.location.pathname.startsWith('/live')) {
      void Promise.race([checkoutPromise, new Promise((resolve) => setTimeout(resolve, 600))]).then(() => {
        window.location.href = '/';
      });
      return;
    }

    if (onLeaveOnlyRef.current) {
      onLeaveOnlyRef.current();
    } else if (onCloseRef.current) {
      onCloseRef.current();
    }
  }, [
    courseId,
    eventId,
    isSpeaker,
    setScheduleEvents,
    recordCheckOutOnce,
    clearScheduledLiveKitReconnect,
    cleanupLocalMediaAndConnections,
  ]);

  useEffect(() => {
    handleRemoteHostEndedCallRef.current = handleRemoteHostEndedCall;
  }, [handleRemoteHostEndedCall]);

  useEffect(() => {
    if (!externalHostEndedCall || callEndedByHostNotice || typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      handleRemoteHostEndedCall();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [externalHostEndedCall, callEndedByHostNotice, handleRemoteHostEndedCall]);

  // Leave Only (Disconnects ONLY the local user — even if the host leaves or disconnects,
  // the room remains live for all other participants. Only explicit "End Call for All" closes the room.)
  const handleLeave = async () => {
    if (isEndingSessionRef.current) return;
    isEndingSessionRef.current = true;
    clearScheduledLiveKitReconnect();

    liveKitDisconnectRef.current?.();
    cleanupLocalMediaAndConnections();
    const checkoutPromise = recordCheckOutOnce({ endClass: false });

    leaveWebRtcRoomAndCheckEmpty(effectiveRoomName, myUserId, {
      isHost: isOriginalHost,
      courseId,
      eventId,
      email: effectiveEmail,
      sessionId: sessionInstanceId,
    }).catch(() => {});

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

  // Wire PiP & MediaSession mic/camera toggle refs cleanly across LiveKit Cloud and native WebRTC modes
  useEffect(() => {
    togglePiPMicRef.current = () => {
      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        const next = !lkRoomRef.current.localParticipant.isMicrophoneEnabled;
        desiredLkMicEnabledRef.current = next;
        void lkRoomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => {});
      } else {
        void toggleMute();
      }
    };
    togglePiPCamRef.current = () => {
      if (useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
        const next = !lkRoomRef.current.localParticipant.isCameraEnabled;
        desiredLkCamEnabledRef.current = next;
        void lkRoomRef.current.localParticipant.setCameraEnabled(next).catch(() => {});
      } else {
        void toggleVideo();
      }
    };
  });

  // End Call for Everyone (Strictly restricted to the event/classroom admin):
  // Broadcasts room-ended immediately over LiveKit DataChannel + SSE and persists room/session closure
  const handleEndClassForEveryone = async () => {
    if (!canEndCallForEveryone) {
      void handleLeave();
      return;
    }
    if (isEndingSessionRef.current) return;
    isEndingSessionRef.current = true;
    clearScheduledLiveKitReconnect();

    // Instant DataChannel broadcast to all LiveKit participants before disconnecting
    try {
      if (lkRoomRef.current && lkRoomRef.current.state === 'connected') {
        const endSignal = JSON.stringify({
          kind: 'bp-room-ended',
          senderIdentity: lkRoomRef.current.localParticipant.identity,
          endedAt: Date.now(),
        });
        await lkRoomRef.current.localParticipant.publishData(
          new TextEncoder().encode(endSignal),
          { reliable: true }
        );
        // Brief flush window so LiveKit SFU delivers the reliable end signal to all peers before host socket closes
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
    } catch {
      /* ignore */
    }

    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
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
        publishCloudRoomState(
          effectiveRoomName,
          {
            status: 'ended',
            endedAt: Date.now(),
            recordingPermissionMode: 'none',
          },
          { courseId, eventId }
        ),
        endWebRtcClassroom(effectiveRoomName, myUserId, { courseId, eventId }),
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

  // Enforce scheduled live call duration: show a 1-minute earlier warning without force-disconnecting anyone
  useEffect(() => {
    if (
      !scheduledEndAtMs ||
      !Number.isFinite(scheduledEndAtMs) ||
      callEndedByHostNotice ||
      sessionAccessError ||
      typeof window === 'undefined'
    ) {
      return;
    }

    hasTriggeredScheduleEndRef.current = false;
    hasPlayedScheduleWarningBeepRef.current = false;

    const playSubtleWarningChime = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const playTone = (freq: number, startOffset: number, dur: number) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + startOffset);
          gain.gain.setValueAtTime(0.001, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(0.08, now + startOffset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + dur + 0.02);
        };
        playTone(660, 0, 0.18);
        playTone(880, 0.22, 0.22);
        window.setTimeout(() => {
          void ctx.close().catch(() => {});
        }, 700);
      } catch {
        /* ignore audio chime errors */
      }
    };

    let intervalId: number | null = null;
    const evaluateRemaining = () => {
      const remainingMs = scheduledEndAtMs - Date.now();
      if (remainingMs <= 0) {
        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }
        setScheduleWarningSecondsLeft(null);
        if (hasTriggeredScheduleEndRef.current) return;
        hasTriggeredScheduleEndRef.current = true;
        setCallIssue({
          title: isEventCall ? 'Scheduled Event Time Reached' : 'Scheduled Class Time Reached',
          message: 'This session has passed its scheduled end time, but you have not been disconnected.',
          fixHint: 'Continue wrapping up, tap Rejoin Call if your stream pauses, or click Leave Room when ready.',
        });
        return;
      }

      if (remainingMs <= 60_000) {
        setScheduleWarningSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
        if (!hasPlayedScheduleWarningBeepRef.current) {
          hasPlayedScheduleWarningBeepRef.current = true;
          playSubtleWarningChime();
        }
      } else {
        setScheduleWarningSecondsLeft(null);
      }
    };

    const initialTimer = window.setTimeout(evaluateRemaining, 0);
    intervalId = window.setInterval(evaluateRemaining, 1000);
    return () => {
      window.clearTimeout(initialTimer);
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [scheduledEndAtMs, callEndedByHostNotice, sessionAccessError, canEndCallForEveryone, isEventCall]);

  const activeScheduleWarningSeconds =
    scheduledEndAtMs &&
    Number.isFinite(scheduledEndAtMs) &&
    !callEndedByHostNotice &&
    !sessionAccessError
      ? scheduleWarningSecondsLeft
      : null;

  const handleProfileReceived = useCallback((identity: string, profile: LiveKitSyncedProfile) => {
    setLiveKitProfiles((prev) => {
      const cur = prev[identity];
      if (
        cur &&
        cur.displayName === profile.displayName &&
        cur.role === profile.role &&
        cur.isGuestSpeaker === profile.isGuestSpeaker &&
        cur.isGuest === profile.isGuest &&
        cur.cameraOrientation === profile.cameraOrientation
      ) {
        return prev;
      }
      return {
        ...prev,
        [identity]: profile,
      };
    });
  }, []);

  const handleProfilesBatchReceived = useCallback((batch: Record<string, LiveKitSyncedProfile>) => {
    setLiveKitProfiles((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [identity, profile] of Object.entries(batch)) {
        const cur = prev[identity];
        if (
          !cur ||
          cur.displayName !== profile.displayName ||
          cur.role !== profile.role ||
          cur.isGuestSpeaker !== profile.isGuestSpeaker ||
          cur.isGuest !== profile.isGuest ||
          cur.cameraOrientation !== profile.cameraOrientation
        ) {
          next[identity] = profile;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const handleLiveKitHostPresenceChange = useCallback(
    (present: boolean) => {
      if (!isOriginalHost) {
        setHostTemporarilyAway(!present);
      }
    },
    [isOriginalHost]
  );

  const localProfilePayload = useMemo<LiveKitSyncedProfile>(
    () => ({
      displayName,
      role: effectiveRole,
      isGuestSpeaker: isSpeaker,
      isGuest: effectiveRole === 'guest',
      cameraOrientation,
    }),
    [displayName, effectiveRole, isSpeaker, cameraOrientation]
  );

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
    if (!canEndCallForEveryone) return;
    setShowLeaveOrEndModal(true);
  }, [canEndCallForEveryone]);

  const handleToggleParticipantModerator = useCallback(
    async (targetIdentity: string, targetDisplayName: string, grant: boolean, targetUserId?: string) => {
      if (!canEndCallForEveryone || !targetIdentity) return;
      if (grant && roomModerators.length >= MAX_LIVE_MODERATORS) {
        setMediaDeviceWarning(
          `You can assign up to ${MAX_LIVE_MODERATORS} moderators in a live call. Remove one before adding another.`
        );
        return;
      }

      const senderIdentity =
        useLiveKitRoom && lkRoom.state === ConnectionState.Connected
          ? lkRoom.localParticipant.identity
          : myUserId;

      const res = await updateRoomModerator(
        effectiveRoomName,
        {
          targetId: targetIdentity,
          targetUserId,
          displayName: targetDisplayName || 'Participant',
          action: grant ? 'grant' : 'revoke',
          role: effectiveRole,
          isHost: isOriginalHost,
          senderId: senderIdentity,
          senderUserId: currentUser?.id || myUserId,
          senderIdentity: uniqueParticipantIdentity,
        },
        { courseId, eventId }
      );

      if (!res.success) {
        if (res.error) setMediaDeviceWarning(res.error);
        if (res.moderators) setRoomModerators(res.moderators);
        return;
      }

      const nextModerators = res.moderators || [];
      setRoomModerators(nextModerators);
      void publishCloudRoomState(
        effectiveRoomName,
        { moderators: nextModerators },
        { courseId, eventId }
      );

      if (useLiveKitRoom && lkRoom.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-moderators-sync',
            moderators: nextModerators,
          });
          await lkRoom.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      }
    },
    [canEndCallForEveryone, isOriginalHost, effectiveRoomName, effectiveRole, myUserId, currentUser?.id, uniqueParticipantIdentity, courseId, eventId, roomModerators.length, useLiveKitRoom, lkRoom]
  );

  const handleHostControlParticipantMedia = useCallback(
    async (
      targetId: string | null,
      options: { muteAudio?: boolean; turnOffVideo?: boolean; applyToAll?: boolean },
    ) => {
      if (!canModerateCall) return;
      const applyToAll = Boolean(options.applyToAll);
      const muteAudio = Boolean(options.muteAudio);
      const turnOffVideo = Boolean(options.turnOffVideo);
      if (!muteAudio && !turnOffVideo) return;

      const senderIdentity =
        useLiveKitRoomRef.current && lkRoomRef.current.state === ConnectionState.Connected
          ? lkRoomRef.current.localParticipant.identity
          : myUserId;
      const senderRoleLabel = canEndCallForEveryone ? 'Host' : 'Moderator';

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
            senderIsHost: canEndCallForEveryone,
            senderRole: senderRoleLabel,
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
            const peerIsHost =
              peer.role === 'host' ||
              peer.role === 'instructor' ||
              peer.role === 'teacher' ||
              peer.role === 'super_admin';
            if (!canEndCallForEveryone && peerIsHost) return;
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

        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayNameRef.current,
            senderRole: senderRoleLabel,
            targetId: applyToAll ? null : targetId,
            type: 'host-media-control',
            data: {
              applyToAll,
              muteAudio,
              turnOffVideo,
              senderIsHost: canEndCallForEveryone,
              senderRole: senderRoleLabel,
            },
          },
          { courseId, eventId }
        );
      }

      void centralApiClient('/api/livekit/mute-participant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomName: effectiveRoomName,
          room: effectiveRoomName,
          courseId,
          eventId,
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
          senderUserId: currentUser?.id || myUserId,
          senderName: displayNameRef.current,
        }),
      }).catch(() => {});
    },
    [canModerateCall, canEndCallForEveryone, effectiveRoomName, courseId, eventId, effectiveRole, isSpeaker, myUserId, currentUser?.id],
  );

  const liveKitConnectOptions = useMemo(
    () => ({
      autoSubscribe: false,
      maxRetries: 8,
      websocketTimeout: 30000,
      peerConnectionTimeout: 30000,
    }),
    []
  );

  const handleLiveKitDisconnected = useCallback((reason?: DisconnectReason) => {
    if (
      isEndingSessionRef.current ||
      isManualRefreshDisconnectRef.current ||
      isInBreakoutRegularModeRef.current
    ) {
      return;
    }
    if (reason === DisconnectReason.CLIENT_INITIATED) {
      return;
    }
    if (reason === DisconnectReason.ROOM_DELETED) {
      handleRemoteHostEndedCallRef.current();
      return;
    }
    if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
      setCallIssue({
        title: 'Disconnected by Host',
        message: 'Your connection was removed from the live room by a host or moderator.',
        fixHint: 'If this was a mistake, let the host know and tap Rejoin Call to reconnect instantly.',
      });
      return;
    }
    if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
      setIsDuplicateJoinBlocked(true);
      setCallIssue({
        title: 'Connected From Another Tab or Device',
        message: 'Your account joined this same live call from another browser tab or device, which paused this tab.',
        fixHint: 'Close the other tab or device, then tap Rejoin Call here to resume instantly.',
      });
      return;
    }

    // Never kick active participants out on network/background/state-mismatch disconnects —
    // keep them on the call interface and auto-reconnect cleanly with instant manual Rejoin.
    const now = Date.now();
    const prev = lkReconnectAttemptsRef.current;
    const withinWindow = now - prev.lastAt < 60_000;
    const nextCount = withinWindow ? prev.count + 1 : 1;
    lkReconnectAttemptsRef.current = { count: nextCount, lastAt: now };

    const isTransientServerReset =
      reason === DisconnectReason.STATE_MISMATCH ||
      reason === DisconnectReason.SIGNAL_CLOSE ||
      reason === DisconnectReason.MIGRATION ||
      reason === DisconnectReason.SERVER_SHUTDOWN;

    // On first transient STATE_MISMATCH / SIGNAL_CLOSE / MIGRATION, silently rejoin immediately
    // with a fresh session before showing an interruption banner.
    if (isTransientServerReset && nextCount <= 2) {
      scheduleSilentReconnectLiveKit(nextCount === 1 ? 300 : 1200);
      return;
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setCallIssue({
      title: isOffline ? 'You Are Offline' : 'Connection Interrupted',
      message: isOffline
        ? 'Your device lost its internet connection and the live call paused.'
        : 'Your connection to the live call dropped due to a network change or signal interruption.',
      fixHint: isOffline
        ? 'Reconnect to Wi-Fi or mobile data, then tap Rejoin Call (or wait a moment for automatic reconnect).'
        : 'We are reconnecting you automatically. Check your internet stability or tap Rejoin Call to reconnect right now.',
    });

    const delayMs = Math.min(8000, 900 * Math.pow(1.6, Math.min(nextCount - 1, 5)));
    scheduleSilentReconnectLiveKit(delayMs);
  }, [scheduleSilentReconnectLiveKit]);

  const handleLiveKitMediaDeviceFailure = useCallback((failure?: unknown, kind?: unknown) => {
    console.warn('LiveKit media device issue:', failure, kind);
    if (isScreenShareActionRef.current || Date.now() < screenShareErrorSuppressUntilRef.current) {
      return;
    }
    // LiveKit components sometimes emit MediaDevicesError with kind === undefined or videoinput during screen share or background device enumeration
    if (kind !== 'audioinput') {
      return;
    }
    setMediaDeviceWarning(
      'Microphone was not detected or was blocked. Tap Allow Mic to grant permission.'
    );
  }, []);

  const handleLiveKitError = useCallback((err: Error) => {
    if (
      isEndingSessionRef.current ||
      isManualRefreshDisconnectRef.current ||
      isInBreakoutRegularModeRef.current
    ) {
      return;
    }
    if (isScreenShareActionRef.current || Date.now() < screenShareErrorSuppressUntilRef.current) {
      return;
    }
    const msg = err?.message?.toLowerCase() || '';
    if (msg.includes('screen') || msg.includes('display')) {
      return;
    }

    const isRecoverableSignalError =
      (err instanceof ConnectionError &&
        (err.reason === ConnectionErrorReason.WebSocket ||
          err.reason === ConnectionErrorReason.LeaveRequest ||
          err.reason === ConnectionErrorReason.Cancelled)) ||
      msg.includes('error reading from signal stream') ||
      msg.includes('received leave request while trying to');

    if (isRecoverableSignalError) {
      // LiveKit automatically escalates STATE_MISMATCH / WebSocket interruptions to a full reconnect
      // while Connecting/Reconnecting; only schedule a fresh token reconnect if it settled Disconnected.
      if (lkRoomRef.current.state === ConnectionState.Disconnected) {
        scheduleSilentReconnectLiveKit(500);
      }
      return;
    }

    console.warn('LiveKit connection warning:', err);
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
        `Device access issue: ${err?.message || 'Camera or microphone could not start.'} Check browser permissions and try again.`
      );
      return;
    }

    // Never kick participants out on LiveKit signal/websocket errors — explain what went wrong and offer instant Rejoin
    if (!isEndingSessionRef.current && lkRoomRef.current.state === ConnectionState.Disconnected) {
      setCallIssue({
        title: 'Live Connection Interrupted',
        message: 'Your live audio/video connection was interrupted and is reconnecting.',
        fixHint: 'Check your internet connection or VPN/firewall, then tap Rejoin Call to reconnect instantly.',
      });
      scheduleSilentReconnectLiveKit(1000);
    }
  }, [scheduleSilentReconnectLiveKit]);

  const handleToggleLiveKitMic = useCallback(async () => {
    const room = lkRoomRef.current;
    if (!room || room.state === ConnectionState.Disconnected) {
      setMediaDeviceWarning('Reconnecting to live call — tap Microphone again in a moment.');
      void silentReconnectLiveKitRef.current();
      return;
    }
    if (room.state !== ConnectionState.Connected) {
      setMediaDeviceWarning('Connecting to live call — tap Microphone again in a moment.');
      return;
    }
    const nextEnabled = !room.localParticipant.isMicrophoneEnabled;
    if (!nextEnabled) {
      // Immediately mark muted & stop any pending pre-captured audio tracks so zero audio can transmit
      isMutedRef.current = true;
      setIsMuted(true);
      if (preCapturedAudioTrackRef.current) {
        preCapturedAudioTrackRef.current.stop();
        preCapturedAudioTrackRef.current = null;
      }
      preCaptureAudioPromiseRef.current?.then((t) => t?.stop()).catch(() => {});
      preCaptureAudioPromiseRef.current = null;
      await enforceLiveKitLocalMicMuted(room);
      return;
    }

    const perm = await requestUserMediaPermission({ audio: true });
    if (!perm.ok) {
      setMediaDeviceWarning(
        perm.message || 'Microphone permission is required to speak. Tap Allow Mic to grant access.'
      );
      return;
    }
    perm.stream.getTracks().forEach((t) => t.stop());
    try {
      isMutedRef.current = false;
      await room.localParticipant.setMicrophoneEnabled(true);
      setIsMuted(false);
      setMediaDeviceWarning(null);
    } catch {
      isMutedRef.current = true;
      setIsMuted(true);
      setMediaDeviceWarning('Microphone could not be toggled. Please check browser mic permission.');
    }
  }, []);

  const handleToggleLiveKitCamera = useCallback(async () => {
    const room = lkRoomRef.current;
    if (!room || room.state === ConnectionState.Disconnected) {
      setMediaDeviceWarning('Reconnecting to live call — tap Camera again in a moment.');
      void silentReconnectLiveKitRef.current();
      return;
    }
    if (room.state !== ConnectionState.Connected) {
      setMediaDeviceWarning('Connecting to live call — tap Camera again in a moment.');
      return;
    }
    const nextEnabled = !room.localParticipant.isCameraEnabled;
    if (nextEnabled) {
      const perm = await requestUserMediaPermission({ video: true });
      if (!perm.ok) {
        setMediaDeviceWarning(
          perm.message || 'Camera permission is required to share video. Tap Allow Camera to grant access.'
        );
        return;
      }
      perm.stream.getTracks().forEach((t) => t.stop());
    }
    try {
      await room.localParticipant.setCameraEnabled(nextEnabled);
      isVideoOffRef.current = !nextEnabled;
      setIsVideoOff(!nextEnabled);
      if (nextEnabled) setMediaDeviceWarning(null);
    } catch {
      setMediaDeviceWarning('Camera could not be toggled. Please check browser camera permission.');
    }
  }, []);

  const handleLiveKitRoomEndedSignal = useCallback(() => {
    handleRemoteHostEndedCallRef.current();
  }, []);

  const handleToggleAudioOnlyMode = useCallback(async (forceNext?: boolean) => {
    const next = typeof forceNext === 'boolean' ? forceNext : !audioOnlyMode;
    setAudioOnlyMode(next);
    const room = lkRoomRef.current;
    if (room && room.state === ConnectionState.Connected) {
      if (next && room.localParticipant.isCameraEnabled) {
        try {
          await room.localParticipant.setCameraEnabled(false);
          isVideoOffRef.current = true;
          setIsVideoOff(true);
        } catch {
          /* ignore */
        }
      }
      for (const remote of room.remoteParticipants.values()) {
        for (const pub of remote.videoTrackPublications.values()) {
          if (pub.source === Track.Source.Camera) {
            try {
              pub.setSubscribed(!next);
            } catch {
              /* ignore */
            }
          }
        }
      }
    } else if (next && !isVideoOffRef.current) {
      isVideoOffRef.current = true;
      setIsVideoOff(true);
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = false;
        });
      }
      if (!screenStreamRef.current) {
        updateParticipantMediaState(effectiveRoomName, myUserId, { isVideoOff: true }, { courseId, eventId });
      }
    }
  }, [audioOnlyMode, courseId, effectiveRoomName, eventId, myUserId]);

  const handleToggleNoiseSuppression = useCallback(async () => {
    const next = !noiseSuppressionEnabled;
    setNoiseSuppressionEnabled(next);
    const room = lkRoomRef.current;
    if (room && room.state === ConnectionState.Connected) {
      for (const pub of room.localParticipant.audioTrackPublications.values()) {
        if (pub.source === Track.Source.ScreenShareAudio) continue;
        const mst = pub.track?.mediaStreamTrack;
        if (mst && mst.readyState === 'live' && typeof mst.applyConstraints === 'function') {
          await mst
            .applyConstraints({
              noiseSuppression: next,
              echoCancellation: true,
              autoGainControl: true,
            })
            .catch(() => {});
        }
      }
    } else if (localStreamRef.current) {
      for (const mst of localStreamRef.current.getAudioTracks()) {
        if (mst.readyState === 'live' && typeof mst.applyConstraints === 'function') {
          await mst
            .applyConstraints({
              noiseSuppression: next,
              echoCancellation: true,
              autoGainControl: true,
            })
            .catch(() => {});
        }
      }
    }
  }, [noiseSuppressionEnabled]);

  const handleSendReaction = useCallback(
    (emoji: string) => {
      const id = `rx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const senderName = displayNameRef.current || 'You';
      pushFloatingReaction({ id, emoji, senderName });
      setOpenDeviceMenu((prev) => (prev === 'reactions' ? null : prev));
      const room = lkRoomRef.current;
      if (useLiveKitRoomRef.current && room && room.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-reaction',
            id,
            emoji,
            senderName,
          });
          room.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: false })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      } else {
        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName,
            senderRole: roleLabelRef.current,
            targetId: null,
            type: 'reaction',
            data: { id, emoji, senderName },
          },
          { courseId, eventId }
        );
      }
    },
    [pushFloatingReaction, effectiveRoomName, myUserId, courseId, eventId]
  );

  const toggleRaiseHandShortcutRef = useRef(toggleRaiseHand);
  const toggleFullscreenShortcutRef = useRef(toggleFullscreen);
  useEffect(() => {
    toggleRaiseHandShortcutRef.current = toggleRaiseHand;
    toggleFullscreenShortcutRef.current = toggleFullscreen;
  });

  // Pro keyboard shortcuts + Spacebar Push-to-Talk (disabled while typing in inputs/textareas)
  useEffect(() => {
    if (!useLiveKitRoom || !token || isConnecting || Boolean(sessionAccessError)) return;
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      const key = e.key.toLowerCase();
      if (e.code === 'Space' && !e.repeat) {
        if (isMutedRef.current && lkRoomRef.current.state === ConnectionState.Connected) {
          e.preventDefault();
          pttUnmutedBySpaceRef.current = true;
          setIsPushToTalkActive(true);
          void handleToggleLiveKitMic();
        }
        return;
      }
      if (e.repeat) return;
      if (key === 'm') {
        e.preventDefault();
        void handleToggleLiveKitMic();
      } else if (key === 'v') {
        e.preventDefault();
        void handleToggleLiveKitCamera();
      } else if (key === 'h') {
        e.preventDefault();
        toggleRaiseHandShortcutRef.current();
      } else if (key === 'c') {
        e.preventDefault();
        setShowSubtitles((prev) => !prev);
      } else if (key === 'f') {
        e.preventDefault();
        toggleFullscreenShortcutRef.current();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && pttUnmutedBySpaceRef.current) {
        pttUnmutedBySpaceRef.current = false;
        setIsPushToTalkActive(false);
        if (!isMutedRef.current) {
          void handleToggleLiveKitMic();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [useLiveKitRoom, token, isConnecting, sessionAccessError, handleToggleLiveKitMic, handleToggleLiveKitCamera]);

  const handleLiveKitMediaWarning = useCallback((msg: string) => {
    setMediaDeviceWarning(msg);
    setMediaWarningNonce((n) => n + 1);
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
    if (fileScreenShareControllerRef.current) {
      fileScreenShareControllerRef.current.cleanup();
      fileScreenShareControllerRef.current = null;
    }
    setSharedFilePageState(null);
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
          isScreenSharingRef.current = false;
          setIsScreenSharing(false);
          const camTrack = localStreamRef.current?.getVideoTracks().find((t) => t.readyState !== 'ended') || null;
          void pushVideoTrackToAllPeers(camTrack, localStreamRef.current);
          updateParticipantMediaState(
            effectiveRoomName,
            myUserId,
            { isVideoOff: isVideoOffRef.current, isScreenSharing: false },
            { courseId, eventId }
          );
          void sendWebRtcSignal(
            effectiveRoomName,
            {
              senderId: myUserId,
              senderName: displayNameRef.current,
              senderRole: roleLabelRef.current,
              targetId: null,
              type: 'screen-state',
              data: { isScreenSharing: false },
            },
            { courseId, eventId }
          );
          setMediaDeviceWarning('The host revoked your screen sharing permission.');
        }
      }
    },
    [canEndCallForEveryone, isSpeaker, myUserId, uniqueParticipantIdentity, currentUser?.id, effectiveRoomName, courseId, eventId, pushVideoTrackToAllPeers, cleanupLiveKitScreenShare]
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
      void publishCloudRoomState(
        effectiveRoomName,
        { authorizedScreenSharers: nextList },
        { courseId, eventId }
      );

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
      } else {
        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayName,
            senderRole: roleLabel,
            targetId: null,
            type: 'screenshare-auth',
            data: { authorizedIds: nextList, targetIdentity, allowed: allow },
          },
          { courseId, eventId }
        );
      }
    },
    [canEndCallForEveryone, authorizedScreenSharers, useLiveKitRoom, lkRoom, effectiveRoomName, courseId, eventId, myUserId, displayName, roleLabel]
  );

  const handleRecordingAuthReceived = useCallback(
    (payload: {
      mode?: 'none' | 'moderators' | 'all';
      declinedIdentity?: string | null;
    }) => {
      const prevMode = recordingPermissionModeRef.current;
      const wasSelfAllowed =
        canEndCallForEveryone ||
        prevMode === 'all' ||
        (prevMode === 'moderators' && isLocalModeratorRef.current);

      const matchesSelf = (id?: string | null) =>
        Boolean(id) &&
        (id === myUserId ||
          id === uniqueParticipantIdentity ||
          (Boolean(currentUser?.id) && id === currentUser?.id));

      if (!canEndCallForEveryone && matchesSelf(payload.declinedIdentity)) {
        setLocalRecordingRequestStatus('declined');
        setMediaDeviceWarning('The host declined your request to record this session.');
        return;
      }

      if (
        payload.mode !== 'none' &&
        payload.mode !== 'moderators' &&
        payload.mode !== 'all'
      ) {
        return;
      }

      const nextMode = payload.mode;
      recordingPermissionModeRef.current = nextMode;
      setRecordingPermissionMode(nextMode);

      if (nextMode === 'all') {
        setPendingRecordingRequests([]);
      } else if (nextMode === 'moderators') {
        setPendingRecordingRequests((prev) =>
          prev.filter(
            (req) =>
              !req.isModerator &&
              !matchesModeratorEntry(roomModerators, req.identity, req.userId, req.displayName)
          )
        );
      }

      const isSelfNowAllowed =
        canEndCallForEveryone ||
        nextMode === 'all' ||
        (nextMode === 'moderators' && isLocalModeratorRef.current);

      if (!canEndCallForEveryone) {
        if (isSelfNowAllowed) {
          setLocalRecordingRequestStatus('idle');
          if (!wasSelfAllowed) {
            setMediaDeviceWarning(
              nextMode === 'moderators'
                ? 'The host enabled recording for moderators.'
                : 'The host enabled recording for all participants.'
            );
          }
        } else if (wasSelfAllowed && !isSelfNowAllowed) {
          const activeRec =
            recorderUiState.recordingState === 'recording' ||
            recorderUiState.recordingState === 'paused';
          if (activeRec) {
            recorderRef.current?.stopRecording();
            setMediaDeviceWarning(
              nextMode === 'moderators'
                ? 'The host restricted recording to moderators only. Your recording has been stopped.'
                : 'The host disabled recording for participants. Your recording has been stopped.'
            );
          } else {
            setMediaDeviceWarning(
              nextMode === 'moderators'
                ? 'The host restricted recording to moderators only.'
                : 'The host disabled recording for participants.'
            );
          }
        }
      }
    },
    [
      canEndCallForEveryone,
      myUserId,
      uniqueParticipantIdentity,
      currentUser?.id,
      roomModerators,
      recorderUiState.recordingState,
    ]
  );

  useEffect(() => {
    handleRecordingAuthReceivedRef.current = handleRecordingAuthReceived;
  }, [handleRecordingAuthReceived]);

  const handleRecordingRequestReceived = useCallback(
    (req: {
      identity: string;
      userId?: string;
      displayName: string;
      role?: string;
      isModerator?: boolean;
      requestedAt: number;
    }) => {
      if (!canEndCallForEveryone || !req.identity) return;
      const reqIsMod =
        Boolean(req.isModerator) ||
        matchesModeratorEntry(roomModerators, req.identity, req.userId, req.displayName);
      if (
        recordingPermissionModeRef.current === 'all' ||
        (recordingPermissionModeRef.current === 'moderators' && reqIsMod)
      ) {
        return;
      }
      setPendingRecordingRequests((prev) => {
        const filtered = prev.filter((item) => item.identity !== req.identity);
        return [...filtered, { ...req, isModerator: reqIsMod }];
      });
    },
    [canEndCallForEveryone, roomModerators]
  );

  useEffect(() => {
    handleRecordingRequestReceivedRef.current = handleRecordingRequestReceived;
  }, [handleRecordingRequestReceived]);

  const handleHostChangeRecordingPermissionMode = useCallback(
    async (mode: 'none' | 'moderators' | 'all') => {
      if (!canEndCallForEveryone) return;
      recordingPermissionModeRef.current = mode;
      setRecordingPermissionMode(mode);
      if (mode === 'all') {
        setPendingRecordingRequests([]);
      } else if (mode === 'moderators') {
        setPendingRecordingRequests((prev) =>
          prev.filter(
            (req) =>
              !req.isModerator &&
              !matchesModeratorEntry(roomModerators, req.identity, req.userId, req.displayName)
          )
        );
      }
      void publishCloudRoomState(
        effectiveRoomName,
        { recordingPermissionMode: mode },
        { courseId, eventId }
      );

      if (useLiveKitRoom && lkRoom.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-recording-auth',
            mode,
          });
          await lkRoom.localParticipant
            .publishData(new TextEncoder().encode(packet), { reliable: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      } else {
        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayName,
            senderRole: roleLabel,
            targetId: null,
            type: 'recording-auth',
            data: { mode },
          },
          { courseId, eventId }
        );
      }
    },
    [
      canEndCallForEveryone,
      roomModerators,
      effectiveRoomName,
      courseId,
      eventId,
      useLiveKitRoom,
      lkRoom,
      myUserId,
      displayName,
      roleLabel,
    ]
  );

  const handleHostDeclineRecordingRequest = useCallback(
    async (targetIdentity: string) => {
      if (!canEndCallForEveryone || !targetIdentity) return;
      setPendingRecordingRequests((prev) =>
        prev.filter((r) => r.identity !== targetIdentity && r.userId !== targetIdentity)
      );
      if (useLiveKitRoom && lkRoom.state === ConnectionState.Connected) {
        try {
          const packet = JSON.stringify({
            kind: 'bp-recording-auth',
            declinedIdentity: targetIdentity,
          });
          await lkRoom.localParticipant
            .publishData(new TextEncoder().encode(packet), {
              reliable: true,
              destinationIdentities: [targetIdentity],
            })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      } else {
        void sendWebRtcSignal(
          effectiveRoomName,
          {
            senderId: myUserId,
            senderName: displayName,
            senderRole: roleLabel,
            targetId: targetIdentity,
            type: 'recording-auth',
            data: { declinedIdentity: targetIdentity },
          },
          { courseId, eventId }
        );
      }
    },
    [canEndCallForEveryone, useLiveKitRoom, lkRoom, effectiveRoomName, myUserId, displayName, roleLabel, courseId, eventId]
  );

  const handleParticipantRequestRecordingPermission = useCallback(async () => {
    if (canRecordSession) return;
    setLocalRecordingRequestStatus('pending');
    const reqPayload = {
      identity: useLiveKitRoom ? uniqueParticipantIdentity : myUserId,
      userId: myUserId,
      displayName,
      role: roleLabel,
      isModerator: isLocalModeratorRef.current,
      requestedAt: Date.now(),
    };
    if (useLiveKitRoom && lkRoom.state === ConnectionState.Connected) {
      try {
        const packet = JSON.stringify({
          kind: 'bp-recording-request',
          ...reqPayload,
        });
        await lkRoom.localParticipant
          .publishData(new TextEncoder().encode(packet), { reliable: true })
          .catch(() => {});
      } catch {
        /* ignore */
      }
    } else {
      void sendWebRtcSignal(
        effectiveRoomName,
        {
          senderId: myUserId,
          senderName: displayName,
          senderRole: roleLabel,
          targetId: null,
          type: 'recording-request',
          data: reqPayload,
        },
        { courseId, eventId }
      );
    }
    setMediaDeviceWarning('Recording request sent to the host. You will be notified once approved.');
  }, [
    canRecordSession,
    useLiveKitRoom,
    uniqueParticipantIdentity,
    myUserId,
    displayName,
    roleLabel,
    lkRoom,
    effectiveRoomName,
    courseId,
    eventId,
  ]);

  const publishLiveKitScreenStream = useCallback(
    async (room: Room, screenStream: MediaStream) => {
      const videoTrack = screenStream.getVideoTracks()[0];
      if (!videoTrack || videoTrack.readyState !== 'live') {
        screenStream.getTracks().forEach((t) => t.stop());
        setMediaDeviceWarning('No active screen video stream was returned by your browser.');
        return;
      }

      try {
        videoTrack.contentHint = 'detail';
      } catch {
        /* ignore */
      }

      // Unpublish any stale screen share tracks before publishing fresh capture
      const existingScreenPub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      if (existingScreenPub?.track) {
        await room.localParticipant.unpublishTrack(existingScreenPub.track, true).catch(() => {});
      }
      const existingAudioPub = room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio);
      if (existingAudioPub?.track) {
        await room.localParticipant.unpublishTrack(existingAudioPub.track, true).catch(() => {});
      }

      // userProvidedTrack = true ensures LiveKit treats this as an explicit shared-screen track and NEVER falls back to camera getUserMedia
      const localVideoTrack = new LocalVideoTrack(videoTrack, undefined, true);
      localVideoTrack.source = Track.Source.ScreenShare;
      await room.localParticipant.publishTrack(localVideoTrack, {
        source: Track.Source.ScreenShare,
        simulcast: false,
      });

      const audioTrack = screenStream.getAudioTracks()[0];
      if (audioTrack && audioTrack.readyState === 'live') {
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
    },
    [cleanupLiveKitScreenShare]
  );

  const handleMobileScreenFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      try {
        if (fileScreenShareControllerRef.current) {
          fileScreenShareControllerRef.current.cleanup();
          fileScreenShareControllerRef.current = null;
        }
        const controller = await createFileScreenShareController(file);
        fileScreenShareControllerRef.current = controller;
        setSharedFilePageState({
          label: controller.label,
          currentPage: controller.getCurrentPage(),
          totalPages: controller.totalPages,
        });

        if (useLiveKitRoomRef.current) {
          const room = lkRoomRef.current;
          if (!room || room.state !== ConnectionState.Connected) {
            controller.cleanup();
            fileScreenShareControllerRef.current = null;
            setSharedFilePageState(null);
            setMediaDeviceWarning('Connecting to live room — select your file again in a moment.');
            return;
          }
          await publishLiveKitScreenStream(room, controller.stream);
        } else {
          const screenTrack = controller.stream.getVideoTracks()[0];
          if (!screenTrack || screenTrack.readyState !== 'live') {
            controller.cleanup();
            fileScreenShareControllerRef.current = null;
            setSharedFilePageState(null);
            return;
          }
          screenStreamRef.current = controller.stream;
          if (screenVideoRef.current) {
            screenVideoRef.current.srcObject = controller.stream;
            screenVideoRef.current.play().catch(() => {});
          }
          wasVideoOffBeforeShareRef.current = isVideoOffRef.current;
          isScreenSharingRef.current = true;
          setIsScreenSharing(true);
          setMediaDeviceWarning(null);
          updateParticipantMediaState(
            effectiveRoomName,
            myUserId,
            { isVideoOff: false, isScreenSharing: true },
            { courseId, eventId }
          );
          void sendWebRtcSignal(
            effectiveRoomName,
            {
              senderId: myUserId,
              senderName: displayName,
              senderRole: roleLabel,
              targetId: null,
              type: 'screen-state',
              data: { isScreenSharing: true },
            },
            { courseId, eventId }
          );
          screenTrack.onended = () => {
            controller.cleanup();
            fileScreenShareControllerRef.current = null;
            setSharedFilePageState(null);
          };
          await pushVideoTrackToAllPeers(screenTrack, controller.stream);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to share the selected file.';
        setMediaDeviceWarning(msg);
      }
    },
    [
      publishLiveKitScreenStream,
      effectiveRoomName,
      myUserId,
      courseId,
      eventId,
      displayName,
      roleLabel,
      pushVideoTrackToAllPeers,
    ]
  );

  const handleStepSharedFilePage = useCallback(async (delta: number) => {
    const controller = fileScreenShareControllerRef.current;
    if (!controller || controller.totalPages <= 1) return;
    const nextIdx = Math.max(0, Math.min(controller.totalPages - 1, controller.getCurrentPage() + delta));
    await controller.goToPage(nextIdx);
    setSharedFilePageState({
      label: controller.label,
      currentPage: controller.getCurrentPage(),
      totalPages: controller.totalPages,
    });
  }, []);

  const handleToggleLiveKitScreenShare = useCallback(async () => {
    if (!useLiveKitRoomRef.current) {
      await toggleScreenShareRef.current?.();
      return;
    }
    const room = lkRoomRef.current;
    if (!room || room.state !== ConnectionState.Connected) {
      setMediaDeviceWarning('Connecting to live room — tap Share Screen again in a moment.');
      return;
    }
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

    // If native OS display capture is unavailable (e.g. Android Chrome), immediately trigger multi-format file picker inside the tap gesture
    if (!hasNativeDisplayMedia()) {
      triggerFileScreenShareFallback();
      return;
    }

    isScreenShareActionRef.current = true;
    screenShareErrorSuppressUntilRef.current = Date.now() + 4000;
    let screenStream: MediaStream | null = null;
    try {
      screenStream = await acquireDisplayCaptureStream();
      await publishLiveKitScreenStream(room, screenStream);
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
      const name = err instanceof Error ? err.name : '';
      const lowerMsg = err instanceof Error ? err.message.toLowerCase() : '';
      const isExplicitCancel =
        (name === 'NotAllowedError' || name === 'AbortError') &&
        (lowerMsg.includes('cancel') || lowerMsg.includes('dismiss') || lowerMsg.includes('denied by user'));
      if (!isExplicitCancel) {
        // Seamlessly fall back to opening file picker (images, videos, PDFs, slides, documents) and streaming directly onto LiveKit ScreenShare
        triggerFileScreenShareFallback();
      }
    } finally {
      screenShareErrorSuppressUntilRef.current = Date.now() + 2000;
      isScreenShareActionRef.current = false;
    }
  }, [
    canShareScreen,
    cleanupLiveKitScreenShare,
    hasNativeDisplayMedia,
    triggerFileScreenShareFallback,
    acquireDisplayCaptureStream,
    publishLiveKitScreenStream,
  ]);

  const handleDismissMediaWarning = useCallback(() => {
    setMediaDeviceWarning(null);
  }, []);

  const applyRemoteAudioDucking = useCallback(
    (duck: boolean) => {
      isRemoteAudioDuckedRef.current = duck;
      applyCallAudioOutputToElements(speakerOutputModeRef.current, selectedAudioSinkIdRef.current);
    },
    [applyCallAudioOutputToElements]
  );

  useEffect(() => {
    if (!audioTranslationEnabled || translateToLang === 'off') {
      applyRemoteAudioDucking(false);
    }
  }, [audioTranslationEnabled, translateToLang, applyRemoteAudioDucking]);

  // Attach local zero-shot speaker voice profilers to active audio tracks while Live Speech Translator is enabled
  useEffect(() => {
    if (callEndedByHostNotice || !audioTranslationEnabled || translateToLang === 'off' || typeof window === 'undefined') {
      return;
    }

    const syncVoiceProfilers = () => {
      if (useLiveKitRoomRef.current) {
        lkRoomRef.current.remoteParticipants.forEach((p) => {
          p.audioTrackPublications.forEach((pub) => {
            const track = pub.track?.mediaStreamTrack;
            if (pub.isSubscribed && !pub.isMuted && track && track.readyState === 'live') {
              attachSpeakerVoiceProfiler(p.identity || p.name || 'remote', track);
            }
          });
        });
        const localMic = lkRoomRef.current.localParticipant.getTrackPublication(Track.Source.Microphone)?.track
          ?.mediaStreamTrack;
        if (localMic && localMic.readyState === 'live' && localMic.enabled) {
          attachSpeakerVoiceProfiler(myUserId, localMic);
        }
      } else {
        remoteStreamsRef.current.forEach((stream, peerId) => {
          stream.getAudioTracks().forEach((t) => {
            if (t.readyState === 'live' && t.enabled) {
              attachSpeakerVoiceProfiler(peerId, t);
            }
          });
        });
        const localMic = localStreamRef.current?.getAudioTracks().find((t) => t.readyState === 'live' && t.enabled);
        if (localMic) {
          attachSpeakerVoiceProfiler(myUserId, localMic);
        }
      }
    };

    syncVoiceProfilers();
    const syncInterval = window.setInterval(syncVoiceProfilers, 1500);

    return () => {
      window.clearInterval(syncInterval);
    };
  }, [audioTranslationEnabled, translateToLang, callEndedByHostNotice, myUserId]);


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
      } else {
        sendWebRtcSignal(
          effectiveRoomName,
          {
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
          },
          { courseId, eventId }
        ).catch(() => {});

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
    [effectiveRoomName, courseId, eventId, myUserId]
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
    async (text: string, dedupeKey: string, speakerKey?: string) => {
      const target = translateToLangRef.current;
      if (!audioTranslationEnabledRef.current || !target || target === 'off') return;
      const translated =
        (await translateLiveText(text, target, 'auto', recentTranscriptTextsRef.current)) || text;
      if (!audioTranslationEnabledRef.current || translateToLangRef.current !== target) return;
      speakTranslatedText(translated, target, {
        key: dedupeKey,
        speakerKey,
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
        void speakRemoteTranslationIfEnabled(cleaned, entryId, caption.identity || caption.speaker);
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
          void speakRemoteTranslationIfEnabled(cleaned, entryId, caption.identity || caption.speaker);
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
      void speakRemoteTranslationIfEnabled(cleaned, entry.id, senderId || entry.speaker);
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
    const isFinal = Boolean(liveCaptionBanner.isFinal);

    const timer = window.setTimeout(
      () => {
        const sourceHint =
          liveCaptionBanner.speaker === displayName ? captionsLanguage || 'auto' : 'auto';
        translateLiveText(
          sourceText,
          targetLang,
          sourceHint,
          recentTranscriptTextsRef.current,
          { isFinal }
        ).then((translated) => {
          if (cancelled || !translated) return;
          setTranslatedBannerState({
            sourceText,
            targetLang,
            translatedText: translated,
          });
        });
      },
      isFinal ? 0 : 450
    );

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [liveCaptionBanner, translateToLang, displayName, captionsLanguage]);

  // Translate persisted/incoming Transcript Entries in single batched requests to stay well within API rate limits
  useEffect(() => {
    if (translateToLang === 'off' || transcriptEntries.length === 0) return;
    let cancelled = false;
    const targetLang = translateToLang;
    const recentSlice = transcriptEntries.slice(-160);
    const pendingEntries = recentSlice.filter((entry) => {
      const key = `${targetLang}::${entry.id}`;
      return !requestedTranslationKeysRef.current.has(key) && !inFlightTranslationKeysRef.current.has(key);
    });

    if (pendingEntries.length === 0) return;

    void (async () => {
      // Process newest entries first so visible bottom items translate right away, then backfill older ones
      const ordered = [...pendingEntries].reverse();
      for (let i = 0; i < ordered.length; i += 12) {
        if (cancelled) return;
        const chunk = ordered.slice(i, i + 12);
        for (const entry of chunk) {
          inFlightTranslationKeysRef.current.add(`${targetLang}::${entry.id}`);
        }
        try {
          // Translate in chronological order within the batch so the model sees natural conversation flow
          const chronologicalChunk = [...chunk].reverse();
          const translations = await translateLiveTextBatch(
            chronologicalChunk.map((e) => e.text),
            targetLang,
            'auto'
          );
          if (cancelled) return;
          const updates: Record<string, string> = {};
          chronologicalChunk.forEach((entry, idx) => {
            const translated = translations[idx];
            if (translated) {
              requestedTranslationKeysRef.current.add(`${targetLang}::${entry.id}`);
              updates[entry.id] = translated;
            }
          });
          if (Object.keys(updates).length > 0) {
            setTranslatedEntriesMap((prev) => ({ ...prev, ...updates }));
          }
        } finally {
          for (const entry of chunk) {
            inFlightTranslationKeysRef.current.delete(`${targetLang}::${entry.id}`);
          }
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
        void speakRemoteTranslationIfEnabled(finalTrimmed, entry.id, myUserId);
      }
      return entry.id;
    },
    [myUserId, speakRemoteTranslationIfEnabled]
  );

  // 1) Dedicated browser SpeechRecognition for instant desktop captions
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
      // Dedicated server-side acoustic STT (Silero VAD + Parakeet TDT v3 / SenseVoice / Omnilingual CTC) handles mobile/Firefox/Safari without mic conflicts
      speechRecFatalRef.current = true;
      return;
    }

    let active = true;
    let initialStartTimer: number | null = null;
    let restartTimer: number | null = null;
    let pendingInterimText = '';
    let lastCommittedNormalized = '';
    let lastCommittedAt = 0;
    let consecutiveErrorCount = 0;
    let lastErrorDelayMs = 350;
    let fatalErrorStopped = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let recognition: any = null;

    const commitSrPhrase = (rawText: string) => {
      const finalTrimmed = rawText.trim();
      if (!finalTrimmed) return null;
      const normalized = finalTrimmed.toLowerCase();
      const now = Date.now();
      if (normalized === lastCommittedNormalized && now - lastCommittedAt < 3000) {
        return null;
      }
      lastCommittedNormalized = normalized;
      lastCommittedAt = now;
      return commitLocalFinalCaptionPhrase(finalTrimmed, null);
    };

    const flushPendingInterimOnEnd = () => {
      const leftover = pendingInterimText.trim();
      pendingInterimText = '';
      if (leftover) {
        setLocalInterimCaption('');
        commitSrPhrase(leftover);
      }
    };

    const startRecognizer = () => {
      if (!active || fatalErrorStopped) return;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition = new (SpeechRecognition as any)();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.lang =
          captionsLanguage === 'auto'
            ? (typeof navigator !== 'undefined' && navigator.language) || 'en-US'
            : captionsLanguage;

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
            const alt = event.results[i]?.[0];
            const piece = String(alt?.transcript || '');
            const confidence = typeof alt?.confidence === 'number' ? alt.confidence : 1;
            if (!piece.trim()) continue;
            if (event.results[i].isFinal) {
              // Ignore ultra-low-confidence single-word noise artifacts
              const wordCount = piece.trim().split(/\s+/).length;
              if (confidence > 0 && confidence < 0.35 && wordCount <= 1) {
                continue;
              }
              pendingInterimText = '';
              setLocalInterimCaption('');
              commitSrPhrase(piece);
            } else {
              interim += `${piece} `;
            }
          }

          const interimTrimmed = interim.trim();
          pendingInterimText = interimTrimmed;
          setLocalInterimCaption(interimTrimmed);

          if (interimTrimmed) {
            setLiveCaptionBanner({
              speaker: displayNameRef.current || 'Participant',
              role: roleLabelRef.current,
              text: interimTrimmed,
              isFinal: false,
              updatedAt: Date.now(),
              identity: myUserId,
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
            // Let server-side multilingual acoustic STT handle languages unsupported by browser Web Speech API
            fatalErrorStopped = true;
            speechRecFatalRef.current = true;
          } else if (errCode === 'audio-capture') {
            // Common on Android/iframes where WebRTC holds OS mic exclusively; server acoustic STT handles mic track instead
            speechRecFatalRef.current = true;
            lastErrorDelayMs = Math.min(8000, 1500 * consecutiveErrorCount);
          } else if (errCode === 'network') {
            lastErrorDelayMs = Math.min(10000, 1500 * Math.pow(2, Math.min(3, consecutiveErrorCount - 1)));
          } else if (errCode === 'aborted') {
            lastErrorDelayMs = 550;
          }
        };

        recognition.onend = () => {
          flushPendingInterimOnEnd();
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
      flushPendingInterimOnEnd();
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

  // 2) Dedicated Non-Hallucinating Acoustic STT (Silero VAD + Parakeet TDT v3 / SenseVoice / Omnilingual CTC) on the live microphone track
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
    let noiseFloorRms = 0.004;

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
          // Skip chunked backend STT if browser SpeechRecognition actively produced captions during this segment
          if (
            srWasHealthyDuringSegment ||
            Date.now() - lastSrResultAtRef.current < 2200
          ) {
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

      // Fallback when AudioContext is suspended (e.g., mobile/strict autoplay): capture rolling 4.5s segments directly (server Silero VAD trims silence cleanly)
      if (!analyserReady) {
        if (activeRecorder) {
          if (srHealthy && now - lastSrResultAtRef.current < 1500) {
            srWasHealthyDuringSegment = true;
          }
          if (now - recorderStartedAt >= 4500) {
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
      // Track ambient room noise floor gently when idle so fans/AC hum never trigger false segments
      if (!activeRecorder && rms < 0.03) {
        noiseFloorRms = noiseFloorRms * 0.92 + rms * 0.08;
      }
      const speechThreshold = Math.max(0.011, Math.min(0.035, noiseFloorRms * 2.4));
      const isSpeakingNow = rms > speechThreshold;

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
        // Cut cleanly on natural speech pauses (650ms) or micro-pause (220ms) after 5.5s so words are never sliced mid-syllable
        if (
          (elapsed >= 850 && silenceMs >= 650) ||
          (elapsed >= 5500 && silenceMs >= 220) ||
          elapsed >= 8000
        ) {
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
    }, 150);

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
              attachSpeakerVoiceProfiler(p.identity || p.name || 'remote', mediaTrack);
            }
          });
        });
      } else {
        remoteStreamsRef.current.forEach((stream, peerId) => {
          stream.getAudioTracks().forEach((t) => {
            if (t.readyState === 'live' && t.enabled) {
              desiredTracks.set(t.id, t);
              attachSpeakerVoiceProfiler(peerId, t);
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
            void speakRemoteTranslationIfEnabled(
              res.text,
              entryId,
              chosenMeta.identity || chosenMeta.speaker
            );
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
          if (now - remoteRecStartedAt >= 4500 || hasRemoteCaptionsAlready) {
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
        if (rms > 0.01) {
          remoteLastSpeechAt = now;
        }
        const elapsed = now - remoteRecStartedAt;
        const silenceMs = now - remoteLastSpeechAt;
        if (
          (elapsed >= 850 && silenceMs >= 650) ||
          (elapsed >= 5500 && silenceMs >= 220) ||
          elapsed >= 8000 ||
          hasRemoteCaptionsAlready
        ) {
          stopRemoteSegment();
        }
      } else if (rms > 0.01 && !hasRemoteCaptionsAlready) {
        startRemoteSegment();
      }
    }, 160);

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
    setIsLiveKitPollsOpen(false);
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
    setIsLiveKitPollsOpen(false);
    setIsLiveKitChatOpen((prev) => {
      const next = !prev;
      if (next) setUnreadChatCount(0);
      return next;
    });
  }, []);

  const handleToggleLiveKitPolls = useCallback(() => {
    setIsParticipantsDrawerOpen(false);
    setIsTranscriptDrawerOpen(false);
    setIsLiveKitChatOpen(false);
    setIsLiveKitPollsOpen((prev) => !prev);
  }, []);

  const activeLiveRoomPollsCount = useMemo(
    () =>
      platformPolls.filter(
        (p) =>
          !isPollClosed(p) &&
          (p.liveRoomName === cleanRoomName ||
            (eventId && p.eventId === eventId) ||
            (courseId && p.courseId === courseId && p.visibility === 'course')),
      ).length,
    [platformPolls, cleanRoomName, eventId, courseId],
  );

  const handleHandStateReceived = useCallback((identity: string, raised: boolean) => {
    setLkHandRaisedMap((prev) => {
      if (Boolean(prev[identity]) === raised) return prev;
      return { ...prev, [identity]: raised };
    });
    setLkHandRaisedOrderMap((prev) => {
      if (raised) {
        if (prev[identity]) return prev;
        return { ...prev, [identity]: Date.now() };
      }
      if (!(identity in prev)) return prev;
      const next = { ...prev };
      delete next[identity];
      return next;
    });
  }, []);

  const handleLiveKitParticipantLeft = useCallback((identity: string) => {
    setLkHandRaisedMap((prev) => {
      if (!(identity in prev)) return prev;
      const next = { ...prev };
      delete next[identity];
      return next;
    });
    setLkHandRaisedOrderMap((prev) => {
      if (!(identity in prev)) return prev;
      const next = { ...prev };
      delete next[identity];
      return next;
    });
    setPendingRecordingRequests((prev) =>
      prev.some((r) => r.identity === identity)
        ? prev.filter((r) => r.identity !== identity)
        : prev
    );
  }, []);

  const activeCallIssue =
    callIssue ||
    (sessionAccessError
      ? {
          title: isDuplicateJoinBlocked
            ? 'Already Active in Another Tab or Device'
            : 'Call Connection Issue',
          message: sessionAccessError,
          fixHint: isDuplicateJoinBlocked
            ? 'Close the other tab or device in this call, then tap Rejoin Call.'
            : 'Check your connection and tap Rejoin Call to reconnect instantly.',
        }
      : null);

  // Keep users inside the call interface shell while connecting or if an initial token/connection issue occurs
  if (useLiveKitRoom && (!token || !resolvedWsUrl || !canConnectLiveKit)) {
    return (
      <div
        ref={containerRef}
        className={`bg-slate-950 overflow-hidden shadow-2xl border border-slate-800 relative w-full flex flex-col ${
          isInAppPiP
            ? 'rounded-none border-none shadow-none min-h-0'
            : isFullscreen
              ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-none'
              : 'rounded-2xl min-h-[460px]'
        }`}
        style={{ height: isInAppPiP ? '190px' : isFullscreen ? '100dvh' : '78dvh' }}
      >
        {/* Top Bar kept intact so user stays on the call interface */}
        {!isInAppPiP && (
        <div className="bg-slate-900/95 border-b border-slate-800 px-3 h-11 flex items-center justify-between shrink-0 gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                activeCallIssue ? 'bg-amber-400 animate-pulse' : 'bg-indigo-400 animate-pulse'
              }`}
            />
            <h3 className="font-bold text-white text-xs sm:text-sm truncate" title={sessionDisplayTitle}>
              {sessionDisplayTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void handleRegenerateToken()}
            disabled={isConnecting}
            className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${isConnecting ? 'animate-spin' : ''}`} />
            <span>{isConnecting ? 'Connecting...' : 'Rejoin Call'}</span>
          </button>
        </div>
        )}

        {/* Center Call Stage */}
        <div className={`flex-1 min-h-0 flex flex-col items-center justify-center text-center ${isInAppPiP ? 'p-3' : 'p-6'}`}>
          {activeCallIssue && !isConnecting ? (
            <div className="max-w-md w-full bg-slate-900/95 border border-amber-500/40 rounded-2xl p-6 shadow-2xl space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">{activeCallIssue.title}</h3>
                <p className="text-xs text-slate-200 leading-relaxed">{activeCallIssue.message}</p>
                <p className="text-[11px] text-amber-300/90 leading-relaxed pt-1">
                  How to fix: {activeCallIssue.fixHint}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleRegenerateToken()}
                  disabled={isConnecting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                  <span>Rejoin Call</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className={`${isInAppPiP ? 'w-8 h-8 border-2 mb-2' : 'w-12 h-12 border-4 mb-4'} rounded-full border-indigo-500/20 border-t-indigo-500 animate-spin`} />
              <h3 className="text-white font-bold text-xs sm:text-sm truncate max-w-full">
                Connecting to {sessionDisplayTitle}...
              </h3>
              {!isInAppPiP && (
                <p className="text-slate-400 text-xs mt-1">
                  Preparing instant audio &amp; video stream
                </p>
              )}
            </>
          )}
        </div>

        {/* Bottom Call Control Bar with Amber Leave Room Button & Red Icon */}
        {!isInAppPiP && (
        <div className="bg-slate-900/95 border-t border-slate-800 px-3 h-14 flex items-center justify-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleRegenerateToken()}
            disabled={isConnecting}
            className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
            <span>{isConnecting ? 'Rejoining...' : 'Rejoin Call'}</span>
          </button>
          {(onLeaveOnly || onClose) && (
            <button
              type="button"
              onClick={handleLeave}
              className="h-8 px-3 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-bold rounded-lg border border-amber-400/50 transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
              data-bp-tip="Leave Room"
              aria-label="Leave room"
            >
              <LogOut className="w-3.5 h-3.5 text-red-500 shrink-0" />
              <span>Leave Room</span>
            </button>
          )}
        </div>
        )}
      </div>
    );
  }

  // 1. Official LiveKit Cloud Room View
  if (useLiveKitRoom && resolvedWsUrl && token && canConnectLiveKit) {
    return (
      <div
        ref={containerRef}
        data-bp-camera-view={cameraOrientation}
        className={`bg-slate-950 overflow-hidden shadow-2xl border border-slate-800 relative w-full flex flex-col transition-all duration-300 ${
          isInAppPiP
            ? 'rounded-none border-none shadow-none min-h-0'
            : isFullscreen
              ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-none'
              : 'rounded-2xl min-h-[380px] sm:min-h-[460px]'
        }`}
        style={{ height: isInAppPiP ? '210px' : isFullscreen ? '100dvh' : '78dvh' }}
      >
        {/* Offscreen PiP bridge video (2x2 non-zero opacity so mobile compositors keep decoding frames) */}
        <video
          ref={pipBridgeVideoRef}
          autoPlay
          playsInline
          muted
          aria-hidden="true"
          className="fixed bottom-0 right-0 w-[2px] h-[2px] opacity-[0.01] pointer-events-none"
        />

        {/* Clean Responsive Top Bar (hidden when minimized into floating in-app PiP) */}
        {!isInAppPiP && (
        <div className="bg-slate-900/95 border-b border-slate-800 px-2 sm:px-3.5 min-h-[42px] sm:min-h-[44px] py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between relative z-50 shrink-0 gap-1.5 sm:gap-2">
          <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-1 text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
              data-bp-tip={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              data-bp-tip-pos="bottom"
              data-bp-tip-align="left"
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen View'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (onMinimizeToPiP) {
                  onMinimizeToPiP();
                } else {
                  void enterSystemPiPRef.current();
                }
              }}
              className="p-1 text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
              data-bp-tip="Picture-in-Picture"
              data-bp-tip-pos="bottom"
              data-bp-tip-align="left"
              aria-label="Minimize call to Picture-in-Picture"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <h3 className="font-bold text-white text-xs sm:text-sm truncate min-w-0" title={sessionDisplayTitle}>
              {sessionDisplayTitle}
            </h3>
            <LiveElapsedTimer />
            {isSpeaker && (
              <span className="hidden xs:inline-block px-1.5 sm:px-2 py-0.5 rounded-md bg-purple-600/90 border border-purple-400/50 text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                Speaker
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">

            {canModerateCall && mergedWaitingParticipants.length > 0 && (
              <button
                type="button"
                onClick={() => setIsParticipantsDrawerOpen(true)}
                className="h-[28px] px-1.5 sm:h-[30px] sm:px-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-md text-[10px] sm:text-[11px] font-extrabold flex items-center gap-1 transition shrink-0 cursor-pointer shadow-sm"
                data-bp-tip="Waiting List"
                data-bp-tip-pos="bottom"
                aria-label={`Waiting list (${mergedWaitingParticipants.length})`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-slate-950 animate-pulse shrink-0" />
                <span className="tabular-nums">{mergedWaitingParticipants.length}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleLiveKitChat}
              className={`relative h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] rounded-md border transition flex items-center justify-center shrink-0 cursor-pointer ${
                isLiveKitChatOpen
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              data-bp-tip="Chat"
              data-bp-tip-pos="bottom"
              aria-label="Toggle call chat"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              {unreadChatCount > 0 && !isLiveKitChatOpen && (
                <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full bg-indigo-500 text-white text-[9px] font-extrabold leading-tight">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleLiveKitPolls}
              className={`relative h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] rounded-md border transition flex items-center justify-center shrink-0 cursor-pointer ${
                isLiveKitPollsOpen
                  ? 'bg-[#0078d4] text-white border-[#04a4ec]'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              data-bp-tip="Polls"
              data-bp-tip-pos="bottom"
              aria-label="Toggle live polls"
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              {activeLiveRoomPollsCount > 0 && !isLiveKitPollsOpen && (
                <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full bg-[#0078d4] text-white text-[9px] font-extrabold leading-tight tabular-nums">
                  {activeLiveRoomPollsCount}
                </span>
              )}
            </button>
            {canInvite && (
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(true)}
                className="h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] bg-indigo-600 hover:bg-indigo-500 text-white rounded-md flex items-center justify-center transition shrink-0 cursor-pointer"
                data-bp-tip="Invite"
                data-bp-tip-pos="bottom"
                aria-label={canEndCallForEveryone ? 'Invite People / Guest Speaker' : 'Invite Attendees'}
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleParticipantsDrawer}
              className={`h-[28px] px-1.5 sm:h-[30px] sm:px-2 rounded-md text-xs font-semibold border transition flex items-center gap-1 shrink-0 cursor-pointer ${
                isParticipantsDrawerOpen
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              data-bp-tip="Participants"
              data-bp-tip-pos="bottom"
              aria-label={`Participants (${lkParticipantCount})`}
            >
              <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="text-[10px] sm:text-[11px] font-bold tabular-nums">{lkParticipantCount.toLocaleString()}</span>
            </button>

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
              canRecord={canRecordSession}
              onPermissionDenied={() =>
                setMediaDeviceWarning('Host permission is required to record this session.')
              }
              recorderRef={recorderRef}
              onStateChange={setRecorderUiState}
            />

            {/* Kebab Overflow Menu */}
            <div ref={liveKitMoreMenuRef} className="sm:relative">
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                className={`relative h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] rounded-md flex items-center justify-center transition shrink-0 cursor-pointer ${
                  isMoreMenuOpen ||
                  showSubtitles ||
                  isTranscriptDrawerOpen ||
                  isBreakoutPanelOpen ||
                  breakoutState.status !== 'idle'
                    ? 'text-indigo-400'
                    : 'text-slate-300 hover:text-white'
                }`}
                data-bp-tip="More Options"
                data-bp-tip-pos="bottom"
                data-bp-tip-align="right"
                aria-label="More call options"
                aria-expanded={isMoreMenuOpen}
              >
                <MoreVertical className="w-4 h-4" />
                {(networkHealthLevel === 'weak' ||
                  networkHealthLevel === 'critical' ||
                  networkHealthLevel === 'offline') && (
                  <span
                    className={`absolute top-1 right-0.5 w-1.5 h-1.5 rounded-full ${
                      networkHealthLevel === 'weak' ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'
                    }`}
                  />
                )}
              </button>

              {isMoreMenuOpen && (
                <LiveCallMoreMenu
                  isEventCall={isEventCall}
                  networkHealthLevel={networkHealthLevel}
                  networkRttMs={networkRttMs}
                  networkDownlinkMbps={networkDownlinkMbps}
                  networkEffectiveType={networkEffectiveType}
                  isReconnecting={isLkReconnecting || isConnecting}
                  videoQualityPreference={videoQualityPreference}
                  onChangeVideoQualityPreference={setVideoQualityPreference}
                  showBreakoutRooms={isEventCall && (isPrivilegedForBreakout || breakoutState.status !== 'idle')}
                  breakoutRoomsOpenCount={breakoutState.rooms.length}
                  isBreakoutActive={breakoutState.status !== 'idle'}
                  onOpenBreakoutRooms={() => {
                    setIsMoreMenuOpen(false);
                    setDismissedPromptRound(0);
                    setIsBreakoutPanelOpen(true);
                  }}
                  showSubtitles={showSubtitles}
                  onToggleSubtitles={() => {
                    setShowSubtitles((prev) => {
                      const next = !prev;
                      if (next && !isMutedRef.current) {
                        setSpeechRetryNonce((n) => n + 1);
                      }
                      return next;
                    });
                  }}
                  isTranscriptOpen={isTranscriptDrawerOpen}
                  onToggleTranscript={handleToggleTranscriptDrawer}
                  recordingState={recorderUiState.recordingState}
                  hasRecording={recorderUiState.hasRecording}
                  canRecordSession={canRecordSession}
                  canManageRecordingPermission={canEndCallForEveryone}
                  recordingPermissionMode={recordingPermissionMode}
                  recordingRequestStatus={localRecordingRequestStatus}
                  onStartRecording={() => {
                    setIsMoreMenuOpen(false);
                    if (!canRecordSession) {
                      setMediaDeviceWarning('Host permission is required to record this session.');
                      return;
                    }
                    void recorderRef.current?.startRecording();
                  }}
                  onStopRecording={() => {
                    setIsMoreMenuOpen(false);
                    recorderRef.current?.stopRecording();
                  }}
                  onViewRecording={() => {
                    setIsMoreMenuOpen(false);
                    recorderRef.current?.openPreview();
                  }}
                  onRequestRecordingPermission={() => {
                    setIsMoreMenuOpen(false);
                    void handleParticipantRequestRecordingPermission();
                  }}
                  onChangeRecordingPermissionMode={(mode) => {
                    void handleHostChangeRecordingPermissionMode(mode);
                  }}
                  stageLayoutMode={stageLayoutMode}
                  onChangeStageLayoutMode={setStageLayoutMode}
                  audioOnlyMode={audioOnlyMode}
                  onToggleAudioOnlyMode={() => void handleToggleAudioOnlyMode()}
                  noiseSuppressionEnabled={noiseSuppressionEnabled}
                  onToggleNoiseSuppression={() => void handleToggleNoiseSuppression()}
                  onOpenKeyboardShortcuts={() => {
                    setIsMoreMenuOpen(false);
                    setIsShortcutsModalOpen(true);
                  }}
                  captionsLanguage={captionsLanguage}
                  onChangeCaptionsLanguage={setCaptionsLanguage}
                  translateToLang={translateToLang}
                  onChangeTranslateToLang={(nextLang) => {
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
                  audioTranslationEnabled={audioTranslationEnabled}
                  onToggleAudioTranslation={() => {
                    const currentlyOn = translateToLang !== 'off' && audioTranslationEnabled;
                    if (currentlyOn) {
                      setAudioTranslationEnabled(false);
                      return;
                    }
                    if (translateToLang === 'off') {
                      const browserLang = (
                        typeof navigator !== 'undefined' && navigator.language ? navigator.language : ''
                      ).toLowerCase();
                      setTranslateToLang(browserLang.startsWith('es') ? 'en' : 'es');
                    }
                    setShowSubtitles(true);
                    setIsTranscriptionEnabled(true);
                    setAudioTranslationEnabled(true);
                    warmUpTranslatedSpeech();
                  }}
                />
              )}
            </div>
          </div>
        </div>
        )}

        {/* LiveKit Official Room and Video Conference */}
        <div className="flex-1 min-h-0 relative overflow-hidden bg-slate-950">
          <LiveKitRoom
            room={lkRoom}
            connect={canConnectLiveKit && (!isEventCall || !mainCallPausedForBreakout)}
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
            <LiveKitRoomController
              initialAudioEnabled={initialAudioEnabled !== false}
              initialVideoEnabled={initialVideoEnabled !== false}
              serverParticipantHintCount={serverParticipantHintCount}
              isMutedRef={isMutedRef}
              speakerOutputModeRef={speakerOutputModeRef}
              preCapturedAudioTrackRef={preCapturedAudioTrackRef}
              preCapturedVideoTrackRef={preCapturedVideoTrackRef}
              preCaptureAudioPromiseRef={preCaptureAudioPromiseRef}
              preCaptureVideoPromiseRef={preCaptureVideoPromiseRef}
              disconnectRef={liveKitDisconnectRef}
              localProfile={localProfilePayload}
              localHandRaised={handRaised}
              canManageParticipants={canModerateCall}
              canAssignModerators={canEndCallForEveryone}
              isOriginalHost={isOriginalHost}
              roomModerators={roomModerators}
              isSpeakerRole={isSpeaker}
              canShareScreen={canShareScreen}
              authorizedScreenSharers={authorizedScreenSharers}
              recordingPermissionMode={recordingPermissionMode}
              onProfileReceived={handleProfileReceived}
              onProfilesBatchReceived={handleProfilesBatchReceived}
              onHostPresenceChange={handleLiveKitHostPresenceChange}
              onBreakoutStateReceived={(st) => handleBreakoutStateIncomingRef.current(st)}
              onBreakoutBroadcastReceived={(bc) => handleBreakoutBroadcastIncomingRef.current(bc)}
              onBreakoutRoomsDeletedReceived={() => handleBreakoutRoomsDeletedRef.current()}
              onHandStateReceived={handleHandStateReceived}
              onLowerHandCommandReceived={handleLowerHandCommandReceived}
              onParticipantLeft={handleLiveKitParticipantLeft}
              onScreenShareAuthReceived={handleScreenShareAuthReceived}
              onRecordingAuthReceived={handleRecordingAuthReceived}
              onRecordingRequestReceived={handleRecordingRequestReceived}
              onModeratorsReceived={handleModeratorsUpdated}
              onCaptionReceived={handleRemoteCaptionReceived}
              onChatReceived={appendRemoteChatMessage}
              onReactionReceived={pushFloatingReaction}
              onConnectionQualityChanged={setLkConnectionQuality}
              onReconnectingStateChange={setIsLkReconnecting}
              audioOnlyMode={audioOnlyMode}
              videoQualityPreference={videoQualityPreference}
              onRoomEndedSignal={handleLiveKitRoomEndedSignal}
              onMediaWarning={handleLiveKitMediaWarning}
              onLocalMediaStateChange={handleLiveKitLocalMediaStateChange}
            />
            {activeCallIssue && (
              <div className="absolute top-3 inset-x-3 z-[45] flex justify-center pointer-events-none">
                <div className="pointer-events-auto max-w-xl w-full bg-slate-900/95 backdrop-blur-md border border-amber-500/50 text-white px-4 py-3 rounded-xl shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-amber-300">{activeCallIssue.title}</p>
                      <p className="text-[11px] text-slate-200 leading-snug">{activeCallIssue.message}</p>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        <span className="text-amber-200 font-semibold">Fix:</span> {activeCallIssue.fixHint}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => void handleRegenerateToken()}
                      disabled={isConnecting}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3 h-3 ${isConnecting ? 'animate-spin' : ''}`} />
                      <span>{isConnecting ? 'Rejoining...' : 'Rejoin Call'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCallIssue(null);
                        setSessionAccessError(null);
                      }}
                      className="p-1 text-slate-400 hover:text-white text-sm font-bold cursor-pointer"
                      aria-label="Dismiss notice"
                    >
                      &times;
                    </button>
                  </div>
                </div>
              </div>
            )}
            {activeScheduleWarningSeconds !== null && !activeCallIssue && (
              <div className="absolute top-3 inset-x-3 z-40 flex justify-center pointer-events-none">
                <div className="pointer-events-auto max-w-lg bg-amber-500/95 text-slate-950 border border-amber-300 px-4 py-2 rounded-xl text-xs font-bold shadow-2xl flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    1-Minute Notice: Scheduled time for this {isEventCall ? 'live event' : 'live class'} ends in{' '}
                    {activeScheduleWarningSeconds}s.
                  </span>
                </div>
              </div>
            )}
            {canEndCallForEveryone && pendingRecordingRequests.length > 0 && !activeCallIssue && (
              <div className="absolute top-3 inset-x-3 z-[46] flex justify-center pointer-events-none">
                <div className="pointer-events-auto max-w-lg w-full bg-slate-900/96 backdrop-blur-md border border-rose-500/50 text-white px-3.5 py-2.5 rounded-xl shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Circle className="w-3.5 h-3.5 fill-rose-500 text-rose-500 shrink-0 animate-pulse" />
                    <p className="text-xs font-semibold text-slate-100 truncate">
                      <span className="font-bold text-white">{pendingRecordingRequests[0].displayName}</span>
                      {pendingRecordingRequests.length > 1
                        ? ` +${pendingRecordingRequests.length - 1} more requested to record`
                        : ` requested permission to record this ${isEventCall ? 'event' : 'class'}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {(Boolean(pendingRecordingRequests[0].isModerator) ||
                      matchesModeratorEntry(
                        roomModerators,
                        pendingRecordingRequests[0].identity,
                        pendingRecordingRequests[0].userId,
                        pendingRecordingRequests[0].displayName
                      )) && (
                      <button
                        type="button"
                        onClick={() => void handleHostChangeRecordingPermissionMode('moderators')}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        Allow Moderators
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleHostChangeRecordingPermissionMode('all')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition cursor-pointer"
                    >
                      Allow All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleHostDeclineRecordingRequest(pendingRecordingRequests[0].identity)
                      }
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/25 text-slate-300 hover:text-rose-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            )}
            {/* Proactive Early Low Internet Connection Warning (Before Disconnect) */}
            {showProactiveLowInternetBanner && !activeCallIssue && (
              <div className="absolute top-3 inset-x-3 z-[44] flex justify-center pointer-events-none">
                <div
                  className={`pointer-events-auto max-w-xl w-full backdrop-blur-md border px-3.5 py-2.5 rounded-xl shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    networkHealthLevel === 'offline' || networkHealthLevel === 'critical'
                      ? 'bg-rose-950/92 border-rose-500/60 text-rose-50'
                      : 'bg-amber-950/92 border-amber-500/60 text-amber-50'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {networkHealthLevel === 'offline' ? (
                      <WifiOff className="w-4 h-4 text-rose-400 shrink-0 mt-0.5 animate-pulse" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          networkHealthLevel === 'critical' ? 'text-rose-400 animate-pulse' : 'text-amber-400'
                        }`}
                      />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <p
                        className={`text-xs font-extrabold ${
                          networkHealthLevel === 'offline' || networkHealthLevel === 'critical'
                            ? 'text-rose-200'
                            : 'text-amber-200'
                        }`}
                      >
                        {networkHealthLevel === 'offline'
                          ? 'Internet Connection Lost — Pausing Before Disconnect'
                          : networkHealthLevel === 'critical'
                          ? 'Very Weak Internet — Call May Disconnect Soon'
                          : 'Low Internet Connection Detected'}
                      </p>
                      <p className="text-[11px] text-slate-200 leading-snug">
                        {networkHealthLevel === 'offline'
                          ? 'Your network appears offline. Reconnect to Wi-Fi or mobile data to stay in the live call.'
                          : `${
                              networkRttMs !== null ? `High latency (${networkRttMs}ms)` : 'Unstable signal'
                            }${
                              networkDownlinkMbps !== null && networkDownlinkMbps > 0 && networkDownlinkMbps < 1.2
                                ? ` · ${networkDownlinkMbps.toFixed(1)} Mbps`
                                : ''
                            }. ${
                              audioOnlyMode
                                ? 'Audio-Only Data Saver is active to keep your voice connected.'
                                : 'Switch to Audio-Only Mode now to save bandwidth and prevent disconnecting.'
                            }`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {!audioOnlyMode && (
                      <button
                        type="button"
                        onClick={() => void handleToggleAudioOnlyMode(true)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        <span>Audio-Only</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedLowInternetLevel(
                          networkHealthLevel === 'weak' ? 'weak' : 'critical'
                        )
                      }
                      className="p-1 text-slate-300 hover:text-white text-sm font-bold cursor-pointer"
                      aria-label="Dismiss low internet warning"
                    >
                      &times;
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Non-blocking status pills (Host away / Acting Host / Audio-Only Data Saver / Push-to-Talk) */}
            {((!isOriginalHost && hostTemporarilyAway && !callEndedByHostNotice) || audioOnlyMode) &&
              !activeCallIssue &&
              !showProactiveLowInternetBanner && (
                <div className="absolute top-3 inset-x-3 z-30 flex flex-wrap justify-center gap-2 pointer-events-none">
                  {!isOriginalHost && hostTemporarilyAway && !callEndedByHostNotice && (
                    <div className="pointer-events-auto bg-slate-900/90 backdrop-blur-md border border-emerald-500/40 text-emerald-200 px-3 py-1.5 rounded-full text-[11px] font-semibold shadow-lg flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>
                        {isActingHostModerator
                          ? 'Host left — you are now Acting Host with full host rights'
                          : actingHostModerator
                          ? `Host temporarily away — ${actingHostModerator.displayName} is Acting Host`
                          : 'Host temporarily disconnected — call remains live'}
                      </span>
                    </div>
                  )}
                  {audioOnlyMode && (
                    <div className="pointer-events-auto bg-slate-900/92 backdrop-blur-md border border-sky-500/50 text-sky-200 px-3 py-1.5 rounded-full text-[11px] font-semibold shadow-lg flex items-center gap-2">
                      <Headphones className="w-3.5 h-3.5 text-sky-400" />
                      <span>Audio-Only Data Saver Active</span>
                      <button
                        type="button"
                        onClick={() => void handleToggleAudioOnlyMode(false)}
                        className="ml-1 px-2 py-0.5 rounded-full bg-sky-500/25 hover:bg-sky-500/40 text-sky-100 text-[10px] font-bold transition cursor-pointer"
                      >
                        Restore Video
                      </button>
                    </div>
                  )}
                </div>
              )}

            {isPushToTalkActive && (
              <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                <div className="bg-emerald-600/95 text-white px-3.5 py-1.5 rounded-full text-xs font-extrabold shadow-xl flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 animate-pulse" />
                  <span>Push-to-Talk Active (Release Space to Mute)</span>
                </div>
              </div>
            )}

            {/* Floating Live Emoji Reactions Overlay */}
            {floatingReactions.length > 0 && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-30">
                {floatingReactions.map((rx) => (
                  <div
                    key={rx.id}
                    className="absolute bottom-20 flex flex-col items-center animate-bp-reaction-float"
                    style={{ left: `${rx.leftPct}%` }}
                  >
                    <span className="text-3xl sm:text-4xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.65)]">
                      {rx.emoji}
                    </span>
                    <span className="mt-0.5 px-2 py-0.5 rounded-full bg-slate-950/80 border border-slate-700/70 text-[10px] font-bold text-slate-100 whitespace-nowrap shadow">
                      {rx.senderName}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Keyboard Shortcuts Quick Reference Modal */}
            {isShortcutsModalOpen && (
              <div className="absolute inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-sm w-full p-4 shadow-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Keyboard className="w-4 h-4 text-indigo-400" />
                      <h4 className="text-sm font-bold text-white">Live Call Shortcuts</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsShortcutsModalOpen(false)}
                      className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      aria-label="Close shortcuts"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {[
                      { key: 'M', action: 'Mute / Unmute Microphone' },
                      { key: 'V', action: 'Turn Camera On / Off' },
                      { key: 'Hold Space', action: 'Push-to-Talk (while muted)' },
                      { key: 'H', action: 'Raise / Lower Hand' },
                      { key: 'C', action: 'Toggle Live Captions' },
                      { key: 'F', action: 'Toggle Fullscreen' },
                    ].map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-slate-950/70 border border-slate-800"
                      >
                        <span className="text-slate-200">{row.action}</span>
                        <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-600 text-[11px] font-bold text-indigo-300">
                          {row.key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <MobileAudioPlaybackGuard
              mediaWarning={mediaDeviceWarning}
              onDismissMediaWarning={handleDismissMediaWarning}
              isEventCall={isEventCall}
              callAudioMuted={speakerOutputMode === 'muted'}
              callAudioVolume={speakerOutputMode === 'earpiece' ? 0.45 : 1}
            />
            <LiveKitRaisedHandsOverlay
              localHandRaised={handRaised}
              localDisplayName={displayName}
              handRaisedMap={lkHandRaisedMap}
              syncedProfiles={liveKitProfiles}
            />
            <ResponsiveVideoConference
              cameraOrientation={cameraOrientation}
              syncedProfiles={liveKitProfiles}
              layoutMode={stageLayoutMode}
              callAudioMuted={speakerOutputMode === 'muted' || Boolean(activeBreakoutSession?.usedDualConnection)}
              callAudioVolume={speakerOutputMode === 'earpiece' ? 0.45 : 1}
              audioOnlyMode={audioOnlyMode}
              videoQualityPreference={videoQualityPreference}
              suspended={Boolean(activeBreakoutSession?.usedDualConnection)}
            />

            {/* Floating Live Captions Overlay */}
            {(showSubtitles || (translateToLang !== 'off' && Boolean(liveCaptionBanner))) && (
              <div className="absolute bottom-24 sm:bottom-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none max-w-xl w-[92%] flex justify-center">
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
              onOpenExitMenu={stableHandleEndForAll}
              canEndCallForEveryone={canEndCallForEveryone}
              canShareScreen={canShareScreen}
              isScreenSharing={isScreenSharing}
              onToggleScreenShare={handleToggleLiveKitScreenShare}
              isMuted={isMuted}
              isVideoOff={isVideoOff}
              onToggleMic={() => void handleToggleLiveKitMic()}
              onToggleCamera={() => void handleToggleLiveKitCamera()}
              selectedAudioProfile={selectedAudioProfile}
              speakerOutputMode={speakerOutputMode}
              onToggleSpeakerMute={handleToggleSpeakerMute}
              selectedCameraPreset={selectedCameraPreset}
              openDeviceMenu={openDeviceMenu}
              onToggleDeviceMenu={(menu) => {
                setIsMoreMenuOpen(false);
                setOpenDeviceMenu((prev) => (prev === menu ? null : menu));
              }}
              onCloseDeviceMenu={() => setOpenDeviceMenu(null)}
              onSelectAudioProfile={(profile) => void handleSelectAudioProfile(profile)}
              onSelectCameraPreset={(preset) => void handleSelectCameraPreset(preset)}
              cameraOrientation={cameraOrientation}
              onSelectCameraOrientation={(orientation) => void handleSelectCameraOrientation(orientation)}
              onToggleCameraOrientation={handleToggleCameraOrientation}
              onNaturalLocalOrientationDetected={handleNaturalLocalOrientationDetected}
              syncedProfiles={liveKitProfiles}
              handRaised={handRaised}
              onToggleRaiseHand={toggleRaiseHand}
              onSendReaction={handleSendReaction}
            />
            {isParticipantsDrawerOpen && (
              <LiveKitParticipantsPanel
                isOpen={isParticipantsDrawerOpen}
                onClose={handleCloseParticipantsDrawer}
                effectiveRole={effectiveRole}
                syncedProfiles={liveKitProfiles}
                localDisplayName={displayName}
                localHandRaised={handRaised}
                localHandRaisedAt={localHandRaisedAt}
                handRaisedMap={lkHandRaisedMap}
                handRaisedOrderMap={lkHandRaisedOrderMap}
                isEventCall={isEventCall}
                canManageParticipants={canModerateCall}
                canAssignModerators={canEndCallForEveryone}
                canManageScreenShare={canEndCallForEveryone}
                canManageRecording={canEndCallForEveryone}
                recordingPermissionMode={recordingPermissionMode}
                pendingRecordingRequests={pendingRecordingRequests}
                isLocalModerator={isLocalModerator}
                moderators={roomModerators}
                maxModerators={MAX_LIVE_MODERATORS}
                authorizedScreenSharers={authorizedScreenSharers}
                waitingParticipants={mergedWaitingParticipants}
                onAcceptWaitingUser={effectiveAcceptWaitingUser}
                onRejectWaitingUser={effectiveRejectWaitingUser}
                onAcceptAllWaiting={effectiveAcceptAllWaiting}
                onToggleScreenShareAuth={(identity, allow) =>
                  void handleHostToggleScreenShareAuth(identity, allow)
                }
                onChangeRecordingPermissionMode={(mode) =>
                  void handleHostChangeRecordingPermissionMode(mode)
                }
                onDeclineRecordingRequest={(identity) =>
                  void handleHostDeclineRecordingRequest(identity)
                }
                onToggleModerator={(identity, pName, grant) =>
                  void handleToggleParticipantModerator(identity, pName, grant)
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
                onLowerParticipantHand={(identity) => handleModerateLowerHand(identity, false)}
                onLowerAllHands={() => handleModerateLowerHand(null, true)}
                onLowerLocalHand={() => setLocalHandRaisedState(false)}
                onOpenCallIn={canModerateCall ? () => setIsCallInModalOpen(true) : undefined}
              />
            )}

            {/* Slide-Over Live Polls Drawer */}
            {isLiveKitPollsOpen && (
              <LiveCallPollsDrawer
                roomName={cleanRoomName}
                courseId={courseId}
                eventId={eventId}
                sessionTitle={sessionDisplayTitle}
                canManagePolls={canEndCallForEveryone || effectiveRole === 'instructor'}
                onClose={() => setIsLiveKitPollsOpen(false)}
              />
            )}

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
                          : captionsLanguage === 'auto'
                            ? 'en'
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
                      if (isHost) {
                        void clearPersistentRoomTranscript(effectiveRoomName);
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

        {/* Leave or End Live Session Choice Modal (Host Only — LiveKit) */}
        {canEndCallForEveryone && showLeaveOrEndModal && (
          <div
            className="absolute inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
            onClick={() => setShowLeaveOrEndModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="bp-lk-leave-end-title"
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full p-6 sm:p-7 text-left shadow-2xl animate-in fade-in zoom-in-95 duration-200"
            >
              <h3
                id="bp-lk-leave-end-title"
                className="text-lg sm:text-xl font-bold text-white leading-tight"
              >
                Leave or End Live Session?
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
                You can leave the call while keeping it open, or end the live session for all participants.
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2.5 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowLeaveOrEndModal(false);
                    handleLeaveRef.current();
                  }}
                  className="px-4 py-2 rounded-xl border border-indigo-500/50 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs sm:text-sm font-semibold transition cursor-pointer"
                >
                  Just Leave
                </button>
                <button
                  type="button"
                  onClick={() => setShowLeaveOrEndModal(false)}
                  className="px-3.5 py-2 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLeaveOrEndModal(false);
                    setShowEndCallForAllConfirm(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold shadow-lg transition cursor-pointer"
                >
                  End for All
                </button>
              </div>
            </div>
          </div>
        )}

        {/* End Call for All Confirmation Modal (Host Only — LiveKit) */}
        {canEndCallForEveryone && showEndCallForAllConfirm && (
          <div className="absolute inset-0 z-[105] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6">
            <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-md w-full p-6 text-center shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="w-14 h-14 rounded-full bg-rose-600/20 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
                <PhoneOff className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">End Call for All?</h3>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Are you sure you want to end this live session for all participants? Everyone in the call will be disconnected immediately.
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowEndCallForAllConfirm(false);
                    handleEndClassForEveryoneRef.current();
                  }}
                  className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>Yes, End Call for All</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEndCallForAllConfirm(false)}
                  className="w-full py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Cancel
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

        {/* Host & Moderator Call-In Users Modal */}
        {canModerateCall && (
          <LiveCallInModal
            isOpen={isCallInModalOpen}
            onClose={() => setIsCallInModalOpen(false)}
            roomName={effectiveRoomName}
            sessionTitle={sessionDisplayTitle}
            courseId={courseId}
            eventId={eventId}
            isEventCall={isEventCall}
            callerName={displayName}
            callerRole={effectiveRole}
            isHost={canEndCallForEveryone}
            isModerator={isLocalModerator}
            senderId={myUserId}
            connectedIdentifiers={connectedCallInIdentifiers}
            onPreAdmitUser={effectiveAcceptWaitingUser}
          />
        )}

        {/* Hidden multi-format file picker for mobile/Android screen-share fallback */}
        <input
          ref={mobileScreenFileInputRef}
          type="file"
          accept="image/*,video/*,application/pdf,.pdf,.ppt,.pptx,.doc,.docx,.txt,.md,.csv"
          onChange={handleMobileScreenFileSelected}
          className="hidden"
        />

        {/* Floating slide/page navigation when presenting a multi-page PDF or slide deck */}
        {isScreenSharing && sharedFilePageState && sharedFilePageState.totalPages > 1 && (
          <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-slate-900/95 border border-slate-700 px-3 py-1.5 rounded-xl shadow-xl text-xs text-white">
            <button
              type="button"
              onClick={() => void handleStepSharedFilePage(-1)}
              disabled={sharedFilePageState.currentPage <= 0}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="font-mono text-[11px] text-slate-300">
              {sharedFilePageState.currentPage + 1} / {sharedFilePageState.totalPages}
            </span>
            <button
              type="button"
              onClick={() => void handleStepSharedFilePage(1)}
              disabled={sharedFilePageState.currentPage >= sharedFilePageState.totalPages - 1}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        )}

        {/* Returning from Breakout Room to Main Call transition overlay (Live Events only) */}
        {isEventCall && isReturningFromBreakout && typeof document !== 'undefined' && createPortal(
          <div className="fixed inset-0 z-[10000] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl px-6 py-5 shadow-2xl flex items-center gap-3 text-white">
              <div className="w-5 h-5 rounded-full border-2 border-[#04a4ec] border-t-transparent animate-spin shrink-0" />
              <div>
                <div className="text-sm font-bold">Returning to Main Call...</div>
                <div className="text-xs text-slate-400">Reconnecting you safely with the group</div>
              </div>
            </div>
          </div>,
          document.body,
        )}

        {/* Breakout Rooms Setup / Active Dashboard / Manager Hopper Panel (Live Events only) */}
        {isEventCall && (
          <BreakoutRoomsPanel
            isOpen={isBreakoutPanelOpen}
            onClose={() => setIsBreakoutPanelOpen(false)}
            mainRoom={effectiveRoomName || cleanRoomName}
            breakoutState={breakoutState}
            isHost={canEndCallForEveryone}
            isModerator={isLocalModerator}
            localManager={localBreakoutManager}
            localCandidateKeys={localBreakoutCandidateKeys}
            mainCallParticipants={mainCallBreakoutParticipants}
            activeBreakoutRoomId={activeBreakoutSession?.roomId || null}
            busyRoomId={breakoutBusyRoomId}
            errorMessage={breakoutError}
            onClearError={() => setBreakoutError(null)}
            onSavePreAssign={handleSaveBreakoutPreAssign}
            onStartRound={handleStartBreakoutRound}
            onAssignParticipant={handleAssignBreakoutParticipant}
            onUpdateManager={handleUpdateBreakoutManager}
            onJoinBreakoutRoom={handleJoinBreakoutRoom}
            onSendBroadcast={handleSendBreakoutBroadcast}
            onCloseAllRooms={handleCloseAllBreakoutRooms}
          />
        )}

        {/* Regular Participant Breakout Join Popup / Self-Select List in Main Call (Live Events only) */}
        {isEventCall && showParticipantBreakoutPrompt && (
          <BreakoutParticipantPrompt
            breakoutState={breakoutState}
            localCandidateKeys={localBreakoutCandidateKeys}
            busyRoomId={breakoutBusyRoomId}
            errorMessage={breakoutError}
            onJoinBreakoutRoom={handleJoinBreakoutRoom}
            onDismiss={() => setDismissedPromptRound(breakoutState.roundNumber)}
          />
        )}

        {/* Active Separate LiveKit Breakout Room Viewport (Live Events only) */}
        {isEventCall && activeBreakoutSession && (
          <BreakoutRoomView
            key={activeBreakoutSession.livekitRoomName}
            session={activeBreakoutSession}
            breakoutState={breakoutState}
            isHostOrMod={canModerateCall}
            isManager={Boolean(localBreakoutManager)}
            managerPersistence={localBreakoutManager?.persistence || null}
            displayName={displayName}
            effectiveRole={effectiveRole}
            cameraOrientation={cameraOrientation}
            onSelectCameraOrientation={(orientation) => void handleSelectCameraOrientation(orientation)}
            stageLayoutMode={stageLayoutMode}
            onChangeStageLayoutMode={setStageLayoutMode}
            audioOnlyMode={audioOnlyMode}
            onToggleAudioOnlyMode={() => void handleToggleAudioOnlyMode()}
            videoQualityPreference={videoQualityPreference}
            onChangeVideoQualityPreference={setVideoQualityPreference}
            noiseSuppressionEnabled={noiseSuppressionEnabled}
            onToggleNoiseSuppression={() => void handleToggleNoiseSuppression()}
            selectedAudioProfile={selectedAudioProfile}
            onSelectAudioProfile={(profile) => void handleSelectAudioProfile(profile)}
            selectedCameraPreset={selectedCameraPreset}
            onSelectCameraPreset={(preset) => void handleSelectCameraPreset(preset)}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            activeBroadcast={activeBreakoutBroadcast}
            onDismissBroadcast={() => {
              if (activeBreakoutBroadcast) {
                setDismissedBroadcastId(activeBreakoutBroadcast.id);
              }
            }}
            onSwitchRoom={handleJoinBreakoutRoom}
            onLeaveToMain={handleLeaveBreakoutManually}
            onBreakoutRoomDeleted={handleBreakoutRoomsDeletedSignal}
            onSendBroadcast={canModerateCall ? handleSendBreakoutBroadcast : undefined}
            onCloseAllRooms={canModerateCall ? handleCloseAllBreakoutRooms : undefined}
            switchingRoomId={breakoutBusyRoomId}
          />
        )}
      </div>
    );
  }

  // 2. Native Embedded Conference Stage
  return (
    <div
      ref={containerRef}
      data-bp-camera-view={cameraOrientation}
      className={`bg-slate-950 overflow-hidden shadow-2xl border border-slate-800 relative w-full flex flex-col transition-all duration-300 ${
        isInAppPiP
          ? 'rounded-none border-none shadow-none min-h-0'
          : isFullscreen
            ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-none'
            : 'rounded-2xl min-h-[380px] sm:min-h-[460px]'
      }`}
      style={{ height: isInAppPiP ? '210px' : isFullscreen ? '100dvh' : '74dvh' }}
    >
      {/* Offscreen PiP bridge video (2x2 non-zero opacity so mobile compositors keep decoding frames) */}
      <video
        ref={pipBridgeVideoRef}
        autoPlay
        playsInline
        muted
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-[2px] h-[2px] opacity-[0.01] pointer-events-none"
      />

      {/* Streamlined Responsive Top Bar (hidden when minimized into floating in-app PiP) */}
      {!isInAppPiP && (
      <div className="bg-slate-900/95 border-b border-slate-800 px-2 sm:px-3.5 min-h-[42px] sm:min-h-[44px] py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between z-50 shrink-0 gap-1.5 sm:gap-2 relative">
        {/* Left: Fullscreen toggle + PiP toggle + Live indicator + truncated title + tabular timer */}
        <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1 text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
            data-bp-tip={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            data-bp-tip-pos="bottom"
            data-bp-tip-align="left"
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (onMinimizeToPiP) {
                onMinimizeToPiP();
              } else {
                void enterSystemPiPRef.current();
              }
            }}
            className="p-1 text-slate-400 hover:text-white transition shrink-0 cursor-pointer"
            data-bp-tip="Picture-in-Picture"
            data-bp-tip-pos="bottom"
            data-bp-tip-align="left"
            aria-label="Minimize call to Picture-in-Picture"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <h3 className="font-bold text-white text-xs sm:text-sm truncate min-w-0" title={sessionDisplayTitle}>
            {sessionDisplayTitle}
          </h3>
          <LiveElapsedTimer />
          {isSpeaker && (
            <span className="hidden xs:inline-block px-1.5 sm:px-2 py-0.5 rounded-md bg-purple-600/90 border border-purple-400/50 text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0">
              Speaker
            </span>
          )}
        </div>

        {/* Right: Primary utility buttons + Kebab More menu */}
        <div className="flex items-center gap-[3px] sm:gap-1 shrink-0">
          {canModerateCall && mergedWaitingParticipants.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setIsMoreMenuOpen(false);
                setActiveSidebarTab('participants');
              }}
              className="h-[28px] px-1.5 sm:h-[30px] sm:px-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] sm:text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer shadow-sm"
              data-bp-tip="Waiting List"
              data-bp-tip-pos="bottom"
              aria-label={`Waiting list (${mergedWaitingParticipants.length})`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-slate-950 animate-pulse shrink-0" />
              <span className="tabular-nums">{mergedWaitingParticipants.length}</span>
            </button>
          )}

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
            className={`h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] rounded-md text-xs font-semibold border transition flex items-center justify-center relative cursor-pointer ${
              activeSidebarTab === 'chat' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            data-bp-tip="Chat"
            data-bp-tip-pos="bottom"
            aria-label="Toggle call chat"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {unreadChatCount > 0 && activeSidebarTab !== 'chat' && (
              <span className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full bg-indigo-500 text-white text-[9px] font-extrabold leading-tight">
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </button>

          {/* Invite Button (Host sees Speaker + Attendee links; Participants see Attendee link only) */}
          {canInvite && (
            <button
              type="button"
              onClick={() => setIsInviteModalOpen(true)}
              className="h-[28px] w-[28px] sm:h-[30px] sm:w-[30px] bg-indigo-600 hover:bg-indigo-500 text-white rounded-md flex items-center justify-center transition cursor-pointer shrink-0"
              data-bp-tip="Invite"
              data-bp-tip-pos="bottom"
              aria-label={canEndCallForEveryone ? 'Invite People / External Guest Speaker' : 'Invite Attendees'}
            >
              <UserPlus className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Participants Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsMoreMenuOpen(false);
              setActiveSidebarTab(activeSidebarTab === 'participants' ? null : 'participants');
            }}
            className={`h-[28px] px-1.5 sm:h-[30px] sm:px-2 rounded-md text-xs font-semibold border transition flex items-center justify-center gap-1 cursor-pointer ${
              activeSidebarTab === 'participants' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
            }`}
            data-bp-tip="Participants"
            data-bp-tip-pos="bottom"
            aria-label={`Participants (${totalNativeParticipants})`}
          >
            <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span className="text-[10px] sm:text-[11px] font-bold tabular-nums">{totalNativeParticipants.toLocaleString()}</span>
          </button>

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
            canRecord={canRecordSession}
            onPermissionDenied={() =>
              setMediaDeviceWarning('Host permission is required to record this session.')
            }
            recorderRef={recorderRef}
            onStateChange={setRecorderUiState}
          />

          {/* Kebab Overflow Menu */}
          <div ref={nativeMoreMenuRef} className="sm:relative -ml-[2px]">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              className={`relative h-[28px] w-[20px] sm:h-[30px] sm:w-[22px] rounded-md flex items-center justify-center transition cursor-pointer ${
                isMoreMenuOpen || showSubtitles || activeSidebarTab === 'transcript' || activeSidebarTab === 'settings'
                  ? 'text-indigo-400'
                  : 'text-slate-300 hover:text-white'
              }`}
              data-bp-tip="More Options"
              data-bp-tip-pos="bottom"
              data-bp-tip-align="right"
              aria-label="More call options"
              aria-expanded={isMoreMenuOpen}
            >
              <MoreVertical className="w-4 h-4" />
              {(networkHealthLevel === 'weak' ||
                networkHealthLevel === 'critical' ||
                networkHealthLevel === 'offline') && (
                <span
                  className={`absolute top-1 right-0.5 w-1.5 h-1.5 rounded-full ${
                    networkHealthLevel === 'weak' ? 'bg-amber-400' : 'bg-rose-500 animate-pulse'
                  }`}
                />
              )}
            </button>

            {isMoreMenuOpen && (
              <LiveCallMoreMenu
                isEventCall={isEventCall}
                networkHealthLevel={networkHealthLevel}
                networkRttMs={networkRttMs}
                networkDownlinkMbps={networkDownlinkMbps}
                networkEffectiveType={networkEffectiveType}
                isReconnecting={isConnecting}
                audioOnlyMode={audioOnlyMode}
                onToggleAudioOnlyMode={() => void handleToggleAudioOnlyMode()}
                noiseSuppressionEnabled={noiseSuppressionEnabled}
                onToggleNoiseSuppression={() => void handleToggleNoiseSuppression()}
                showSubtitles={showSubtitles}
                onToggleSubtitles={() => {
                  setShowSubtitles((prev) => {
                    const next = !prev;
                    if (next && !isMutedRef.current) {
                      setSpeechRetryNonce((n) => n + 1);
                    }
                    return next;
                  });
                }}
                isTranscriptOpen={activeSidebarTab === 'transcript'}
                onToggleTranscript={() => {
                  setIsMoreMenuOpen(false);
                  const nextOpen = activeSidebarTab !== 'transcript';
                  if (nextOpen) {
                    setIsTranscriptionEnabled(true);
                  }
                  setActiveSidebarTab(nextOpen ? 'transcript' : null);
                }}
                recordingState={recorderUiState.recordingState}
                hasRecording={recorderUiState.hasRecording}
                canRecordSession={canRecordSession}
                canManageRecordingPermission={canEndCallForEveryone}
                recordingPermissionMode={recordingPermissionMode}
                recordingRequestStatus={localRecordingRequestStatus}
                onStartRecording={() => {
                  setIsMoreMenuOpen(false);
                  if (!canRecordSession) {
                    setMediaDeviceWarning('Host permission is required to record this session.');
                    return;
                  }
                  void recorderRef.current?.startRecording();
                }}
                onStopRecording={() => {
                  setIsMoreMenuOpen(false);
                  recorderRef.current?.stopRecording();
                }}
                onViewRecording={() => {
                  setIsMoreMenuOpen(false);
                  recorderRef.current?.openPreview();
                }}
                onRequestRecordingPermission={() => {
                  setIsMoreMenuOpen(false);
                  void handleParticipantRequestRecordingPermission();
                }}
                onChangeRecordingPermissionMode={(mode) => {
                  void handleHostChangeRecordingPermissionMode(mode);
                }}
                onOpenNativeAudioSettings={() => {
                  setIsMoreMenuOpen(false);
                  setActiveSidebarTab(activeSidebarTab === 'settings' ? null : 'settings');
                }}
                captionsLanguage={captionsLanguage}
                onChangeCaptionsLanguage={setCaptionsLanguage}
                translateToLang={translateToLang}
                onChangeTranslateToLang={(nextLang) => {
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
                audioTranslationEnabled={audioTranslationEnabled}
                onToggleAudioTranslation={() => {
                  const currentlyOn = translateToLang !== 'off' && audioTranslationEnabled;
                  if (currentlyOn) {
                    setAudioTranslationEnabled(false);
                    return;
                  }
                  if (translateToLang === 'off') {
                    const browserLang = (
                      typeof navigator !== 'undefined' && navigator.language ? navigator.language : ''
                    ).toLowerCase();
                    setTranslateToLang(browserLang.startsWith('es') ? 'en' : 'es');
                  }
                  setShowSubtitles(true);
                  setIsTranscriptionEnabled(true);
                  setAudioTranslationEnabled(true);
                  warmUpTranslatedSpeech();
                }}
              />
            )}
          </div>
        </div>
      </div>
      )}

      {/* Center Stage & Sidebar Layout */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <RemoteAudioRack
          participants={audioPlaybackParticipants}
          callAudioMuted={speakerOutputMode === 'muted'}
          callAudioVolume={speakerOutputMode === 'earpiece' ? 0.45 : 1}
          audioSinkId={selectedAudioSinkId}
          onAudioBlocked={() => setIsNativeAudioBlocked(true)}
          onAudioUnlocked={() => setIsNativeAudioBlocked(false)}
        />
        {/* Video Canvas Stage */}
        <div className="flex-1 bg-slate-950 flex flex-col items-center justify-center p-0 relative overflow-hidden">
          {/* Floating Live Emoji Reactions Overlay (Native WebRTC) */}
          {floatingReactions.length > 0 && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden z-30">
              {floatingReactions.map((rx) => (
                <div
                  key={rx.id}
                  className="absolute bottom-20 flex flex-col items-center animate-bp-reaction-float"
                  style={{ left: `${rx.leftPct}%` }}
                >
                  <span className="text-3xl drop-shadow-lg">{rx.emoji}</span>
                  <span className="mt-0.5 px-2 py-0.5 rounded-full bg-slate-950/85 border border-slate-700/80 text-[10px] font-bold text-white whitespace-nowrap shadow">
                    {rx.senderName}
                  </span>
                </div>
              ))}
            </div>
          )}
          {/* Native Audio Autoplay Unlock, In-Call Issue Banner, 1-Minute Notice & Device Banners */}
          {(isNativeAudioBlocked ||
            mediaDeviceWarning ||
            activeCallIssue ||
            activeScheduleWarningSeconds !== null ||
            (canEndCallForEveryone && pendingRecordingRequests.length > 0)) && (
            <div className="absolute top-3 inset-x-3 z-30 flex flex-col items-center gap-2 pointer-events-none">
              {canEndCallForEveryone && pendingRecordingRequests.length > 0 && !activeCallIssue && (
                <div className="pointer-events-auto max-w-lg w-full bg-slate-900/96 backdrop-blur-md border border-rose-500/50 text-white px-3.5 py-2.5 rounded-xl shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Circle className="w-3.5 h-3.5 fill-rose-500 text-rose-500 shrink-0 animate-pulse" />
                    <p className="text-xs font-semibold text-slate-100 truncate">
                      <span className="font-bold text-white">{pendingRecordingRequests[0].displayName}</span>
                      {pendingRecordingRequests.length > 1
                        ? ` +${pendingRecordingRequests.length - 1} more requested to record`
                        : ` requested permission to record this ${isEventCall ? 'event' : 'class'}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {(Boolean(pendingRecordingRequests[0].isModerator) ||
                      matchesModeratorEntry(
                        roomModerators,
                        pendingRecordingRequests[0].identity,
                        pendingRecordingRequests[0].userId,
                        pendingRecordingRequests[0].displayName
                      )) && (
                      <button
                        type="button"
                        onClick={() => void handleHostChangeRecordingPermissionMode('moderators')}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        Allow Moderators
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleHostChangeRecordingPermissionMode('all')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition cursor-pointer"
                    >
                      Allow All
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleHostDeclineRecordingRequest(pendingRecordingRequests[0].identity)
                      }
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/25 text-slate-300 hover:text-rose-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}
              {activeCallIssue && (
                <div className="pointer-events-auto max-w-xl w-full bg-slate-900/95 backdrop-blur-md border border-amber-500/50 text-white px-4 py-3 rounded-xl shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-amber-300">{activeCallIssue.title}</p>
                      <p className="text-[11px] text-slate-200 leading-snug">{activeCallIssue.message}</p>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        <span className="text-amber-200 font-semibold">Fix:</span> {activeCallIssue.fixHint}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => void handleRegenerateToken()}
                      disabled={isConnecting}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3 h-3 ${isConnecting ? 'animate-spin' : ''}`} />
                      <span>{isConnecting ? 'Rejoining...' : 'Rejoin Call'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCallIssue(null);
                        setSessionAccessError(null);
                      }}
                      className="p-1 text-slate-400 hover:text-white text-sm font-bold cursor-pointer"
                      aria-label="Dismiss notice"
                    >
                      &times;
                    </button>
                  </div>
                </div>
              )}
              {activeScheduleWarningSeconds !== null && !activeCallIssue && (
                <div className="pointer-events-auto max-w-lg bg-amber-500/95 text-slate-950 border border-amber-300 px-4 py-2 rounded-xl text-xs font-bold shadow-2xl flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    1-Minute Notice: Scheduled time for this {isEventCall ? 'live event' : 'live class'} ends in{' '}
                    {activeScheduleWarningSeconds}s.
                  </span>
                </div>
              )}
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
          <div className="w-full h-full max-w-6xl overflow-hidden bg-slate-950 relative flex items-center justify-center p-0">
            {/* Local or Remote Screen Share Spotlight */}
            {isScreenSharing ? (
              <div className="w-full h-full flex flex-col gap-1">
                <div data-bp-screen-share="true" data-bp-tile={`${displayName} (Screen)`} className="relative flex-1 min-h-0 flex items-center justify-center bg-black rounded-md overflow-hidden">
                  <video
                    ref={screenVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-contain"
                  />
                  <div className="absolute top-2.5 right-2.5 bg-emerald-600/95 text-white font-bold text-[10px] px-2.5 py-1 rounded-lg flex items-center space-x-1.5 shadow-lg pointer-events-none z-20 border border-emerald-400/50">
                    <Monitor className="w-3.5 h-3.5" />
                    <span>You are presenting your screen</span>
                  </div>
                  {/* Floating Self Camera PiP in Corner when no compact strip below */}
                  {remoteParticipants.length === 0 && (
                    <div
                      data-bp-tile={`${displayName} (You)`}
                      data-bp-speaking={localIsSpeaking && !isMuted ? 'true' : undefined}
                      className={`absolute bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 ${
                        cameraOrientation === 'portrait' ? 'w-20 sm:w-28 aspect-[9/16]' : 'w-28 sm:w-48 aspect-video'
                      } bg-slate-900 rounded-md overflow-hidden shadow-xl z-20 transition-all duration-150 ${
                        localIsSpeaking && !isMuted
                          ? 'outline outline-[1.5px] -outline-offset-[1.5px] outline-[#04a4ec]'
                          : ''
                      }`}
                    >
                      {!isVideoOff ? (
                        <video
                          ref={localVideoRef}
                          autoPlay
                          playsInline
                          muted
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                            }
                          }}
                          onResize={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                            }
                          }}
                          className={`w-full h-full object-cover ${selectedCameraPreset === 'front' ? '-scale-x-100' : ''}`}
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800 text-slate-300">
                          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-xs sm:text-sm">
                            {displayName.charAt(0).toUpperCase()}
                          </div>
                        </div>
                      )}
                      {localIsSpeaking && !isMuted && (
                        <div className="bp-speaking-right-bar absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] shadow-[0_0_10px_rgba(4,164,236,0.8)] z-20 pointer-events-none" />
                      )}
                    </div>
                  )}
                </div>

                {remoteParticipants.length > 0 && (
                  <div className="h-24 sm:h-28 shrink-0 flex items-stretch gap-2 overflow-x-auto pb-0.5">
                    <div
                      data-bp-tile={`${displayName} (You)`}
                      data-bp-speaking={localIsSpeaking && !isMuted ? 'true' : undefined}
                      className={`relative isolate w-36 sm:w-44 h-full shrink-0 rounded-md overflow-hidden ${
                        cameraOrientation === 'portrait' ? 'bg-[#1e1e1e]' : 'bg-black'
                      } flex items-center justify-center transition-all duration-150`}
                    >
                      {!isVideoOff ? (
                        <video
                          ref={localVideoRef}
                          autoPlay
                          playsInline
                          muted
                          onLoadedMetadata={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                            }
                          }}
                          onResize={(e) => {
                            const v = e.currentTarget;
                            if (v.videoWidth > 0 && v.videoHeight > 0) {
                              handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                            }
                          }}
                          className={`${
                            cameraOrientation === 'portrait'
                              ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-0 h-full w-auto max-w-full max-h-full aspect-[9/16]'
                              : 'absolute inset-0 z-0 w-full h-full'
                          } object-cover ${selectedCameraPreset === 'front' ? '-scale-x-100' : ''}`}
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-xs">
                          {displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="absolute bottom-1.5 left-1.5 z-20 px-2 py-0.5 rounded-lg flex items-center space-x-1 text-white text-[10px] bg-slate-950/80 border border-slate-700/60">
                        <span className="font-bold truncate max-w-[90px]">{displayName} (You)</span>
                        {isMuted ? <MicOff className="w-3 h-3 text-red-400" /> : <Mic className="w-3 h-3 text-emerald-400" />}
                      </div>
                      {localIsSpeaking && !isMuted && (
                        <>
                          <div className="absolute inset-0 rounded-md border-[1.5px] border-[#04a4ec] pointer-events-none z-25" />
                          <div className="bp-speaking-right-bar absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] shadow-[0_0_10px_rgba(4,164,236,0.8)] pointer-events-none z-30" />
                        </>
                      )}
                    </div>
                    {prioritizedRemoteParticipants.slice(0, 12).map((p) => (
                      <div key={p.id} className="w-36 sm:w-44 h-full shrink-0">
                        <RemoteVideoTile participant={p} compact={true} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : remoteScreenSharer ? (
              <div className="w-full h-full flex flex-col gap-2">
                <div className="flex-1 min-h-0">
                  <RemoteVideoTile participant={remoteScreenSharer} isSpotlight={true} />
                </div>
                <div className="h-24 sm:h-28 shrink-0 flex items-stretch gap-2 overflow-x-auto pb-0.5">
                  <div
                    data-bp-tile={`${displayName} (You)`}
                    data-bp-speaking={localIsSpeaking && !isMuted ? 'true' : undefined}
                    className={`relative isolate w-36 sm:w-44 h-full shrink-0 rounded-md overflow-hidden ${
                      cameraOrientation === 'portrait' ? 'bg-[#1e1e1e]' : 'bg-black'
                    } flex items-center justify-center transition-all duration-150`}
                  >
                    {!isVideoOff ? (
                      <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        onLoadedMetadata={(e) => {
                          const v = e.currentTarget;
                          if (v.videoWidth > 0 && v.videoHeight > 0) {
                            handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                          }
                        }}
                        onResize={(e) => {
                          const v = e.currentTarget;
                          if (v.videoWidth > 0 && v.videoHeight > 0) {
                            handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                          }
                        }}
                        className={`${
                          cameraOrientation === 'portrait'
                            ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-0 h-full w-auto max-w-full max-h-full aspect-[9/16]'
                            : 'absolute inset-0 z-0 w-full h-full'
                        } object-cover ${selectedCameraPreset === 'front' ? '-scale-x-100' : ''}`}
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-xs">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="absolute bottom-1.5 left-1.5 z-20 px-2 py-0.5 rounded-lg flex items-center space-x-1 text-white text-[10px] bg-slate-950/80 border border-slate-700/60">
                      <span className="font-bold truncate max-w-[90px]">{displayName} (You)</span>
                      {isMuted ? <MicOff className="w-3 h-3 text-red-400" /> : <Mic className="w-3 h-3 text-emerald-400" />}
                    </div>
                    {localIsSpeaking && !isMuted && (
                      <>
                        <div className="absolute inset-0 rounded-md border-[1.5px] border-[#04a4ec] pointer-events-none z-25" />
                        <div className="bp-speaking-right-bar absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] shadow-[0_0_10px_rgba(4,164,236,0.8)] pointer-events-none z-30" />
                      </>
                    )}
                  </div>
                  {prioritizedRemoteParticipants
                    .filter((p) => p.id !== remoteScreenSharer.id)
                    .slice(0, 12)
                    .map((p) => (
                      <div key={p.id} className="w-36 sm:w-44 h-full shrink-0">
                        <RemoteVideoTile participant={p} compact={true} />
                      </div>
                    ))}
                </div>
              </div>
            ) : remoteParticipants.length === 0 ? (
              /* Solo view (Local user is alone in the room) */
              <div
                data-bp-tile={`${displayName} (You)`}
                data-bp-speaking={localIsSpeaking && !isMuted ? 'true' : undefined}
                className={`group relative isolate w-full h-full rounded-md overflow-hidden ${
                  cameraOrientation === 'portrait' ? 'bg-[#1e1e1e]' : 'bg-black'
                } flex items-center justify-center transition-all duration-150`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleCameraOrientation();
                  }}
                  className="absolute top-1 left-1 p-1 rounded bg-black/50 hover:bg-black/75 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 active:opacity-100 transition-opacity duration-200 delay-150 group-hover:delay-0 z-40 cursor-pointer flex items-center justify-center"
                  data-bp-tip={cameraOrientation === 'portrait' ? 'Switch to Landscape' : 'Switch to Portrait'}
                  data-bp-tip-pos="bottom"
                  data-bp-tip-align="left"
                  aria-label={cameraOrientation === 'portrait' ? 'Switch to Landscape camera view' : 'Switch to Portrait camera view'}
                >
                  {cameraOrientation === 'portrait' ? (
                    <RectangleVertical className="w-3.5 h-3.5" />
                  ) : (
                    <RectangleHorizontal className="w-3.5 h-3.5" />
                  )}
                </button>
                {!isVideoOff ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.videoWidth > 0 && v.videoHeight > 0) {
                        handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                      }
                    }}
                    onResize={(e) => {
                      const v = e.currentTarget;
                      if (v.videoWidth > 0 && v.videoHeight > 0) {
                        handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                      }
                    }}
                    className={`${
                      cameraOrientation === 'portrait'
                        ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-0 h-full w-auto max-w-full max-h-full aspect-[9/16]'
                        : 'absolute inset-0 z-0 w-full h-full'
                    } object-cover ${selectedCameraPreset === 'front' ? '-scale-x-100' : ''}`}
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
                <div className="absolute bottom-3 left-3 z-20 backdrop-blur-md px-3 py-1.5 rounded-xl flex items-center space-x-2 text-white text-xs shadow-lg bg-slate-950/80 border border-slate-700/60">
                  <span className="font-bold truncate max-w-[160px]">{displayName} (You)</span>
                  {isMuted ? (
                    <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                  )}
                </div>
                {localIsSpeaking && !isMuted && (
                  <>
                    <div className="absolute inset-0 rounded-md border-[1.5px] border-[#04a4ec] pointer-events-none z-25" />
                    <div className="bp-speaking-right-bar absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-7 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] shadow-[0_0_10px_rgba(4,164,236,0.8)] pointer-events-none z-30" />
                  </>
                )}
              </div>
            ) : (
              /* Multi-user Grid Stage (Local user + remote participants; up to 6 tiles per mobile screen) */
              <div
                className={`w-full h-full grid gap-1.5 ${
                  remoteParticipants.length === 1
                    ? 'grid-cols-1 grid-rows-2 sm:grid-cols-2 sm:grid-rows-1'
                    : remoteParticipants.length <= 3
                    ? 'grid-cols-2 grid-rows-2'
                    : remoteParticipants.length <= 5
                    ? 'grid-cols-2 grid-rows-3 sm:grid-cols-3 sm:grid-rows-2'
                    : 'grid-cols-2 auto-rows-[minmax(32%,1fr)] sm:grid-cols-3 xl:grid-cols-4 overflow-y-auto'
                }`}
              >
                {/* Local User Tile */}
                <div
                  data-bp-tile={`${displayName} (You)`}
                  data-bp-speaking={localIsSpeaking && !isMuted ? 'true' : undefined}
                  className={`group relative isolate w-full h-full min-h-0 min-w-0 rounded-md overflow-hidden ${
                    cameraOrientation === 'portrait' ? 'bg-[#1e1e1e]' : 'bg-black'
                  } flex items-center justify-center transition-all duration-150`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleCameraOrientation();
                    }}
                    className="absolute top-1 left-1 p-1 rounded bg-black/50 hover:bg-black/75 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 active:opacity-100 transition-opacity duration-200 delay-150 group-hover:delay-0 z-40 cursor-pointer flex items-center justify-center"
                    data-bp-tip={cameraOrientation === 'portrait' ? 'Switch to Landscape' : 'Switch to Portrait'}
                    data-bp-tip-pos="bottom"
                    data-bp-tip-align="left"
                    aria-label={cameraOrientation === 'portrait' ? 'Switch to Landscape camera view' : 'Switch to Portrait camera view'}
                  >
                    {cameraOrientation === 'portrait' ? (
                      <RectangleVertical className="w-3.5 h-3.5" />
                    ) : (
                      <RectangleHorizontal className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {!isVideoOff ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        if (v.videoWidth > 0 && v.videoHeight > 0) {
                          handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                        }
                      }}
                      onResize={(e) => {
                        const v = e.currentTarget;
                        if (v.videoWidth > 0 && v.videoHeight > 0) {
                          handleNaturalLocalOrientationDetected(v.videoHeight > v.videoWidth ? 'portrait' : 'landscape');
                        }
                      }}
                      className={`${
                        cameraOrientation === 'portrait'
                          ? 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-0 h-full w-auto max-w-full max-h-full aspect-[9/16]'
                          : 'absolute inset-0 z-0 w-full h-full'
                      } object-cover ${selectedCameraPreset === 'front' ? '-scale-x-100' : ''}`}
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
                  <div className="absolute bottom-2.5 left-2.5 z-20 backdrop-blur-md px-2.5 py-1 rounded-xl flex items-center space-x-1.5 text-white text-xs shadow-lg bg-slate-950/80 border border-slate-700/60">
                    <span className="font-bold truncate max-w-[120px] sm:max-w-[160px]">{displayName} (You)</span>
                    {isMuted ? (
                      <MicOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                    )}
                  </div>
                  {localIsSpeaking && !isMuted && (
                    <>
                      <div className="absolute inset-0 rounded-md border-[1.5px] border-[#04a4ec] pointer-events-none z-25" />
                      <div className="bp-speaking-right-bar absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-7 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] shadow-[0_0_10px_rgba(4,164,236,0.8)] pointer-events-none z-30" />
                    </>
                  )}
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

            {/* Raised Hands Indicator (Local & All Remote Participants) */}
            {(() => {
              const raisedNames: string[] = [];
              if (handRaised) raisedNames.push(`${displayName} (You)`);
              remoteParticipants.forEach((p) => {
                if (p.handRaised) raisedNames.push(p.displayName);
              });
              if (raisedNames.length === 0) return null;
              return (
                <div className="absolute top-3 left-3 bg-amber-500 text-slate-950 font-extrabold text-xs px-3 py-1.5 rounded-xl flex items-center space-x-1.5 shadow-lg border border-amber-300 pointer-events-none z-30 max-w-[75vw] sm:max-w-sm">
                  <Hand className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {raisedNames.length === 1
                      ? `${raisedNames[0]} raised hand`
                      : `${raisedNames.length} Hands Raised: ${raisedNames.join(', ')}`}
                  </span>
                </div>
              );
            })()}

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
                      className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-xs outline-none focus:border-indigo-500"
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
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <span>
                      {isEventCall
                        ? `In Event (${totalNativeParticipants.toLocaleString()})`
                        : `In Classroom (${totalNativeParticipants.toLocaleString()})`}
                    </span>
                    {canModerateCall && (
                      <button
                        type="button"
                        onClick={() => setIsCallInModalOpen(true)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold normal-case tracking-normal flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                      >
                        <PhoneOutgoing className="w-3 h-3" />
                        <span>Call In</span>
                      </button>
                    )}
                  </div>

                  {canModerateCall && mergedWaitingParticipants.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                          Waiting List ({mergedWaitingParticipants.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => void effectiveAcceptAllWaiting()}
                          className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Accept All ({mergedWaitingParticipants.length})
                        </button>
                      </div>
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                        {mergedWaitingParticipants.map((wp) => (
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
                              <button
                                type="button"
                                onClick={() => void effectiveAcceptWaitingUser(wp.userId)}
                                className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => void effectiveRejectWaitingUser(wp.userId)}
                                className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-bold cursor-pointer"
                                title="Decline"
                              >
                                &times;
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {canEndCallForEveryone && pendingRecordingRequests.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5">
                          <Circle className="w-2.5 h-2.5 fill-rose-500 text-rose-500 animate-pulse" />
                          Recording Requests ({pendingRecordingRequests.length})
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                        {pendingRecordingRequests.map((req) => {
                          const reqIsMod =
                            Boolean(req.isModerator) ||
                            matchesModeratorEntry(roomModerators, req.identity, req.userId, req.displayName);
                          return (
                            <div
                              key={req.identity}
                              className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-white truncate text-[11px]">{req.displayName}</p>
                                <p className="text-[9px] text-rose-300/90 truncate">
                                  {reqIsMod ? 'Moderator · wants to record' : 'Wants to record'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {reqIsMod && (
                                  <button
                                    type="button"
                                    onClick={() => void handleHostChangeRecordingPermissionMode('moderators')}
                                    className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    Moderators
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleHostChangeRecordingPermissionMode('all')}
                                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Allow All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleHostDeclineRecordingRequest(req.identity)}
                                  className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 text-[10px] font-bold cursor-pointer"
                                  title="Decline"
                                >
                                  &times;
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {canEndCallForEveryone && (
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                        <Lock
                          className={`w-3.5 h-3.5 shrink-0 ${
                            recordingPermissionMode === 'all'
                              ? 'text-emerald-400'
                              : recordingPermissionMode === 'moderators'
                              ? 'text-sky-400'
                              : 'text-amber-400'
                          }`}
                        />
                        <span>Recording Permission</span>
                      </span>
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                        {(
                          [
                            { id: 'none', label: 'None' },
                            { id: 'moderators', label: 'Moderators' },
                            { id: 'all', label: 'All' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void handleHostChangeRecordingPermissionMode(opt.id)}
                            className={`py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                              recordingPermissionMode === opt.id
                                ? 'bg-indigo-600 text-white shadow-sm'
                                : 'text-slate-400 hover:text-white hover:bg-slate-800'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {canModerateCall && remoteParticipants.length > 0 && (
                    <div className="space-y-2">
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
                      {nativeParticipantsModel.nativeRaisedTotal > 0 && (
                        <button
                          type="button"
                          onClick={() => handleModerateLowerHand(null, true)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                          title="Lower all raised hands"
                        >
                          <Hand className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                          <span>Lower All Hands ({nativeParticipantsModel.nativeRaisedTotal})</span>
                        </button>
                      )}
                      {canEndCallForEveryone && (
                        <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
                          <span className="inline-flex items-center gap-1 text-sky-300 font-semibold">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Moderators: {roomModerators.length}/{MAX_LIVE_MODERATORS}</span>
                          </span>
                          <span>Tap shield on a participant</span>
                        </div>
                      )}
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

                  {nativeParticipantsModel.orderedEntries.map((entry) => {
                    if (entry.type === 'local') {
                      return (
                        <div
                          key="__local_self__"
                          className={`relative overflow-hidden p-3 pr-4 rounded-xl border flex items-center justify-between transition bg-slate-950 ${
                            localIsSpeaking && !isMuted
                              ? 'border-[#04a4ec] ring-1 ring-[#04a4ec]/60 shadow-[0_0_14px_rgba(4,164,236,0.28)]'
                              : 'border-slate-800'
                          }`}
                        >
                          {localIsSpeaking && !isMuted && (
                            <div className="bp-speaking-right-bar absolute right-1 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] pointer-events-none" />
                          )}
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center font-bold text-white text-xs shrink-0">
                              {displayName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <span className="font-bold text-white block text-xs truncate">{displayName} (You)</span>
                              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                <span className="text-[10px] text-slate-400">{roleLabel}</span>
                                {isLocalModerator && (
                                  <span className="px-1.5 py-0.2 bg-sky-500/20 text-sky-300 border border-sky-500/40 rounded text-[9px] font-bold inline-flex items-center gap-0.5">
                                    <ShieldCheck className="w-2.5 h-2.5" />
                                    <span>Moderator</span>
                                  </span>
                                )}
                                {handRaised && (
                                  <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded text-[9px] font-extrabold inline-flex items-center gap-0.5">
                                    <Hand className="w-2.5 h-2.5" />
                                    <span>Hand</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center space-x-1.5 text-slate-400 shrink-0">
                            {handRaised && (
                              <button
                                type="button"
                                onClick={() => setLocalHandRaisedState(false)}
                                title="Lower your hand"
                                className="px-1.5 py-1 rounded-lg border bg-amber-500/20 hover:bg-rose-500/20 border-amber-400/50 hover:border-rose-500/50 text-amber-300 hover:text-rose-300 text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                              >
                                <Hand className="w-3 h-3 shrink-0" />
                                <span>Lower</span>
                              </button>
                            )}
                            {isMuted ? <MicOff className="w-3.5 h-3.5 text-red-400" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                            {isVideoOff ? <VideoOff className="w-3.5 h-3.5 text-red-400" /> : <Video className="w-3.5 h-3.5 text-emerald-400" />}
                          </div>
                        </div>
                      );
                    }
                    const p = entry.peer;
                    const isParticipantSpeaker =
                      p.role === 'speaker' ||
                      p.role === 'guest_speaker' ||
                      p.displayName.toLowerCase().includes('speaker');
                    const isParticipantHost =
                      p.role === 'host' ||
                      p.role === 'instructor' ||
                      p.role === 'teacher' ||
                      p.role === 'super_admin';
                    const isNativeParticipantAuthSharer = authorizedScreenSharers.includes(p.id);
                    const nativeAlreadyHasShare = isParticipantSpeaker || isParticipantHost;
                    const isNativeParticipantMod =
                      !isParticipantHost && matchesModeratorEntry(roomModerators, p.id, p.displayName);
                    const canMuteNativePeer =
                      canModerateCall && (canEndCallForEveryone || !isParticipantHost);
                    const nativeModLimitReached =
                      !isNativeParticipantMod && roomModerators.length >= MAX_LIVE_MODERATORS;
                    const isPeerSpeakingNow = Boolean(p.isSpeaking && !p.isMuted);
                    return (
                      <div
                        key={p.id}
                        className={`relative overflow-hidden p-3 pr-4 rounded-xl border flex items-center justify-between animate-in fade-in transition bg-slate-950/80 ${
                          isPeerSpeakingNow
                            ? 'border-[#04a4ec] ring-1 ring-[#04a4ec]/60 shadow-[0_0_14px_rgba(4,164,236,0.28)]'
                            : 'border-slate-800/80'
                        }`}
                      >
                        {isPeerSpeakingNow && (
                          <div className="bp-speaking-right-bar absolute right-1 top-1/2 -translate-y-1/2 w-1 h-5 rounded-full bg-gradient-to-b from-sky-300 via-[#04a4ec] to-[#0078d4] pointer-events-none" />
                        )}
                        <div className="flex items-center space-x-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-white text-xs shrink-0 ${
                              isParticipantSpeaker
                                ? 'bg-purple-600'
                                : isNativeParticipantMod
                                ? 'bg-sky-600'
                                : 'bg-indigo-600'
                            }`}
                          >
                            {(p.displayName || 'G').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-white block text-xs truncate">{p.displayName}</span>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              <span className="text-[10px] text-purple-400">
                                {isParticipantSpeaker ? 'Guest Speaker 🎙️' : p.role || 'Connected'}
                              </span>
                              {isNativeParticipantMod && (
                                <span className="px-1.5 py-0.2 bg-sky-500/20 text-sky-300 border border-sky-500/40 rounded text-[9px] font-bold inline-flex items-center gap-0.5">
                                  <ShieldCheck className="w-2.5 h-2.5" />
                                  <span>Moderator</span>
                                </span>
                              )}
                              {!nativeAlreadyHasShare && isNativeParticipantAuthSharer && (
                                <span className="px-1.5 py-0.2 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded text-[9px] font-bold">
                                  Presenter
                                </span>
                              )}
                              {p.handRaised && (
                                <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded text-[9px] font-extrabold inline-flex items-center gap-0.5">
                                  <Hand className="w-2.5 h-2.5" />
                                  <span>Hand</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center space-x-1 text-slate-400 shrink-0">
                          {p.handRaised && canModerateCall && (
                            <button
                              type="button"
                              onClick={() => handleModerateLowerHand(p.id, false)}
                              title={`Lower ${p.displayName}'s hand`}
                              className="px-1.5 py-1 rounded-lg border bg-amber-500/20 hover:bg-rose-500/20 border-amber-400/50 hover:border-rose-500/50 text-amber-300 hover:text-rose-300 text-[10px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <Hand className="w-3 h-3 shrink-0" />
                              <span>Lower</span>
                            </button>
                          )}
                          {canMuteNativePeer ? (
                            <>
                              {canEndCallForEveryone && !isParticipantHost && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleParticipantModerator(
                                      p.id,
                                      p.displayName,
                                      !isNativeParticipantMod
                                    )
                                  }
                                  disabled={nativeModLimitReached}
                                  title={
                                    isNativeParticipantMod
                                      ? `Remove Moderator access from ${p.displayName}`
                                      : nativeModLimitReached
                                      ? `Maximum ${MAX_LIVE_MODERATORS} moderators reached`
                                      : `Make ${p.displayName} a Moderator (waiting room + mute/video controls)`
                                  }
                                  className={`p-1.5 rounded-lg border transition ${
                                    isNativeParticipantMod
                                      ? 'bg-sky-500/25 hover:bg-red-500/20 border-sky-400/60 hover:border-red-500/40 text-sky-300 hover:text-red-300 cursor-pointer'
                                      : nativeModLimitReached
                                      ? 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed'
                                      : 'bg-slate-900 hover:bg-sky-500/20 border-slate-800 hover:border-sky-500/40 text-slate-400 hover:text-sky-300 cursor-pointer'
                                  }`}
                                >
                                  {isNativeParticipantMod ? (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  ) : (
                                    <Shield className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              {canEndCallForEveryone && !nativeAlreadyHasShare && (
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

                  {nativeParticipantsModel.filteredNative.length > nativeParticipantLimit && (
                    <button
                      type="button"
                      onClick={() => setNativeParticipantLimit((n) => n + 80)}
                      className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 text-xs font-bold border border-slate-700 transition cursor-pointer"
                    >
                      Show 80 more ({(nativeParticipantsModel.filteredNative.length - nativeParticipantsModel.displayedNative.length).toLocaleString()} remaining)
                    </button>
                  )}

                  {remoteTotalPeerCount > remoteParticipants.length && (
                    <p className="text-[11px] text-center text-slate-400 pt-1">
                      Showing top {remoteParticipants.length} active of {totalNativeParticipants.toLocaleString()} total participants
                    </p>
                  )}
                </div>
              )}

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
                          : captionsLanguage === 'auto'
                            ? 'en'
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
                      if (isHost) {
                        void clearPersistentRoomTranscript(effectiveRoomName);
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
                      <option value="auto">Auto-Detect (All Languages)</option>
                      <option value="en-US">English (United States)</option>
                      <option value="en-GB">English (United Kingdom)</option>
                      <option value="en-NG">English (Nigeria)</option>
                      <option value="es-ES">Spanish (Español)</option>
                      <option value="fr-FR">French (Français)</option>
                      <option value="de-DE">German (Deutsch)</option>
                      <option value="pt-BR">Portuguese (Português)</option>
                      <option value="it-IT">Italian (Italiano)</option>
                      <option value="ru-RU">Russian (Русский)</option>
                      <option value="zh-CN">Chinese (中文)</option>
                      <option value="ja-JP">Japanese (日本語)</option>
                      <option value="ko-KR">Korean (한국어)</option>
                      <option value="hi-IN">Hindi (हिन्दी)</option>
                      <option value="ar-SA">Arabic (العربية)</option>
                      <option value="ig-NG">Igbo</option>
                      <option value="yo-NG">Yoruba</option>
                      <option value="ha-NG">Hausa</option>
                      <option value="sw-KE">Swahili</option>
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
      <div className="bg-slate-900 border-t border-slate-800 px-2 sm:px-4 py-1.5 sm:py-2 flex items-center justify-center sm:justify-between gap-1.5 sm:gap-2 z-20 shrink-0 overflow-visible">
        <div className="flex flex-nowrap sm:flex-wrap items-center justify-center gap-1 sm:gap-1.5 max-w-full overflow-visible">
          <div className="inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              className={`h-[28px] sm:h-[32px] ${isMuted ? 'w-[28px] sm:w-[32px]' : 'px-1.5 sm:px-2'} flex items-center justify-center gap-1 rounded-l-lg border transition-all cursor-pointer shrink-0 ${isMuted ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
              data-bp-tip={isMuted ? 'Unmute Mic' : 'Mute Mic'}
              aria-label={isMuted ? 'Unmute Mic' : 'Mute Mic'}
            >
              {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {!isMuted && (
                <span className="flex items-end space-x-0.5 h-2.5 sm:h-3" aria-hidden="true">
                  <span className={`w-0.5 rounded-full transition-all duration-150 ${localIsSpeaking ? 'h-2 sm:h-2.5 bg-emerald-400' : 'h-1 bg-slate-500'}`} />
                  <span className={`w-0.5 rounded-full transition-all duration-150 ${localIsSpeaking ? 'h-2.5 sm:h-3 bg-emerald-400' : 'h-1.5 bg-slate-500'}`} />
                  <span className={`w-0.5 rounded-full transition-all duration-150 ${localIsSpeaking ? 'h-1.5 sm:h-2 bg-emerald-400' : 'h-1 bg-slate-500'}`} />
                </span>
              )}
            </button>
            <StandardizedPresetDropdown
              kind="mic"
              compact={true}
              middleSegment={true}
              selectedId={selectedAudioProfile}
              isOpen={openDeviceMenu === 'mic'}
              onToggle={() => setOpenDeviceMenu((prev) => (prev === 'mic' ? null : 'mic'))}
              onSelect={(id) => void handleSelectAudioProfile(id as UnifiedAudioProfile)}
              onClose={() => setOpenDeviceMenu(null)}
            />
            <button
              type="button"
              aria-pressed={speakerOutputMode !== 'muted'}
              data-lk-enabled={speakerOutputMode !== 'muted' ? 'true' : 'false'}
              onClick={handleToggleSpeakerMute}
              className={`h-[28px] w-[28px] sm:h-[32px] sm:w-[32px] flex items-center justify-center rounded-r-lg border border-l-0 transition-all cursor-pointer shrink-0 ${
                speakerOutputMode === 'muted'
                  ? 'bg-red-500/20 border-red-500 text-red-400'
                  : 'bg-slate-700 border-slate-500 text-white hover:bg-slate-600'
              }`}
              data-bp-tip={
                speakerOutputMode === 'muted'
                  ? 'Unmute Speaker'
                  : speakerOutputMode === 'headphones'
                  ? 'Mute Speaker (Headphones)'
                  : speakerOutputMode === 'earpiece'
                  ? 'Mute Speaker (Device)'
                  : 'Mute Speaker'
              }
              aria-label={speakerOutputMode === 'muted' ? 'Unmute call speaker' : 'Mute call speaker'}
            >
              {renderSpeakerModeIcon(speakerOutputMode, 'w-3.5 h-3.5 shrink-0')}
            </button>
          </div>

          <div className="inline-flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleVideo}
              className={`h-[28px] w-[28px] sm:h-[32px] sm:w-[32px] flex items-center justify-center rounded-l-lg border transition-all cursor-pointer shrink-0 ${isVideoOff ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
              data-bp-tip={isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
              aria-label={isVideoOff ? 'Turn Video On' : 'Turn Video Off'}
            >
              {isVideoOff ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
            </button>
            <StandardizedPresetDropdown
              kind="camera"
              compact={true}
              selectedId={selectedCameraPreset}
              isOpen={openDeviceMenu === 'camera'}
              onToggle={() => setOpenDeviceMenu((prev) => (prev === 'camera' ? null : 'camera'))}
              onSelect={(id) => void handleSelectCameraPreset(id as CameraPreset)}
              onClose={() => setOpenDeviceMenu(null)}
              cameraOrientation={cameraOrientation}
              onSelectCameraOrientation={(orientation) => void handleSelectCameraOrientation(orientation)}
            />
          </div>

          {(canShareScreen || isScreenSharing) && (
            <button
              type="button"
              onClick={toggleScreenShare}
              className={`h-[28px] w-[28px] sm:h-[32px] sm:w-[32px] flex items-center justify-center rounded-lg border transition-all cursor-pointer shrink-0 ${isScreenSharing ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'}`}
              data-bp-tip={isScreenSharing ? 'Stop Share' : 'Share Screen'}
              aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share Screen'}
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Merged Reactions & Raise Hand Control */}
          <ReactionAndHandControl
            variant="native-bottom"
            handRaised={handRaised}
            isOpen={openDeviceMenu === 'reactions'}
            onToggleOpen={() => {
              setIsMoreMenuOpen(false);
              setOpenDeviceMenu((prev) => (prev === 'reactions' ? null : 'reactions'));
            }}
            onClose={() => setOpenDeviceMenu((prev) => (prev === 'reactions' ? null : prev))}
            onToggleRaiseHand={toggleRaiseHand}
            onSendReaction={handleSendReaction}
          />

          {/* Merged Leave / End Call Button */}
          <button
            type="button"
            onClick={canEndCallForEveryone ? () => setShowLeaveOrEndModal(true) : handleLeave}
            className="h-[28px] w-[28px] sm:h-[32px] sm:w-[32px] bg-red-600 hover:bg-red-500 text-white rounded-lg transition shadow-md border border-red-500 flex items-center justify-center cursor-pointer shrink-0"
            data-bp-tip={canEndCallForEveryone ? 'Leave or End Call' : 'Leave Call'}
            aria-label={canEndCallForEveryone ? 'Leave or end call' : 'Leave call'}
          >
            <PhoneOff className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        <div className="hidden md:flex items-center space-x-2">
          <button
            type="button"
            onClick={handleRegenerateToken}
            disabled={isConnecting}
            className="h-7 w-7 text-slate-400 hover:text-white flex items-center justify-center rounded-md hover:bg-slate-800 transition cursor-pointer"
            data-bp-tip="Refresh Connection"
            data-bp-tip-align="right"
            aria-label="Refresh connection"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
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

      {/* Leave or End Live Session Choice Modal (Host Only) */}
      {canEndCallForEveryone && showLeaveOrEndModal && (
        <div
          className="absolute inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={() => setShowLeaveOrEndModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bp-native-leave-end-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full p-6 sm:p-7 text-left shadow-2xl animate-in fade-in zoom-in-95 duration-200"
          >
            <h3
              id="bp-native-leave-end-title"
              className="text-lg sm:text-xl font-bold text-white leading-tight"
            >
              Leave or End Live Session?
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
              You can leave the call while keeping it open, or end the live session for all participants.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 mt-6">
              <button
                type="button"
                onClick={() => {
                  setShowLeaveOrEndModal(false);
                  void handleLeave();
                }}
                className="px-4 py-2 rounded-xl border border-indigo-500/50 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                Just Leave
              </button>
              <button
                type="button"
                onClick={() => setShowLeaveOrEndModal(false)}
                className="px-3.5 py-2 rounded-xl text-slate-300 hover:bg-slate-800 hover:text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLeaveOrEndModal(false);
                  setShowEndCallForAllConfirm(true);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold shadow-lg transition cursor-pointer"
              >
                End for All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End Call for All Confirmation Modal (Host Only) */}
      {canEndCallForEveryone && showEndCallForAllConfirm && (
        <div className="absolute inset-0 z-[105] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-md w-full p-6 text-center shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-full bg-rose-600/20 text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
              <PhoneOff className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">End Call for All?</h3>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                Are you sure you want to end this live session for all participants? Everyone in the call will be disconnected immediately.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowEndCallForAllConfirm(false);
                  void handleEndClassForEveryone();
                }}
                className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Yes, End Call for All</span>
              </button>
              <button
                type="button"
                onClick={() => setShowEndCallForAllConfirm(false)}
                className="w-full py-2 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                Cancel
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

      {/* Host & Moderator Call-In Users Modal (WebRTC fallback) */}
      {canModerateCall && (
        <LiveCallInModal
          isOpen={isCallInModalOpen}
          onClose={() => setIsCallInModalOpen(false)}
          roomName={effectiveRoomName}
          sessionTitle={sessionDisplayTitle}
          courseId={courseId}
          eventId={eventId}
          isEventCall={isEventCall}
          callerName={displayName}
          callerRole={effectiveRole}
          isHost={canEndCallForEveryone}
          isModerator={isLocalModerator}
          senderId={myUserId}
          connectedIdentifiers={connectedCallInIdentifiers}
          onPreAdmitUser={effectiveAcceptWaitingUser}
        />
      )}

      {/* Hidden multi-format file picker for mobile/Android screen-share fallback */}
      <input
        ref={mobileScreenFileInputRef}
        type="file"
        accept="image/*,video/*,application/pdf,.pdf,.ppt,.pptx,.doc,.docx,.txt,.md,.csv"
        onChange={handleMobileScreenFileSelected}
        className="hidden"
      />

      {/* Floating slide/page navigation when presenting a multi-page PDF or slide deck */}
      {isScreenSharing && sharedFilePageState && sharedFilePageState.totalPages > 1 && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-slate-900/95 border border-slate-700 px-3 py-1.5 rounded-xl shadow-xl text-xs text-white">
          <button
            type="button"
            onClick={() => void handleStepSharedFilePage(-1)}
            disabled={sharedFilePageState.currentPage <= 0}
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            Prev
          </button>
          <span className="font-mono text-[11px] text-slate-300">
            {sharedFilePageState.currentPage + 1} / {sharedFilePageState.totalPages}
          </span>
          <button
            type="button"
            onClick={() => void handleStepSharedFilePage(1)}
            disabled={sharedFilePageState.currentPage >= sharedFilePageState.totalPages - 1}
            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
};
