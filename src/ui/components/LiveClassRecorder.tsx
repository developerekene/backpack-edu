/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Circle,
  Square,
  Pause,
  Play,
  Download,
  Check,
  AlertCircle,
  Save,
  X,
  Eye,
  FileVideo,
} from 'lucide-react';
import type { Room } from 'livekit-client';
import { useAppContext } from '../../store/AppContext';

export interface LiveClassRecorderHandle {
  startRecording: () => Promise<void>;
  pauseRecording: () => void;
  resumeRecording: () => void;
  stopRecording: () => void;
  openPreview: () => void;
}

interface LiveClassRecorderProps {
  roomName: string;
  courseId?: string;
  isInstructor?: boolean;
  isEvent?: boolean;
  sessionTitle?: string;
  stageContainerRef?: React.RefObject<HTMLElement | null>;
  lkRoom?: Room | null;
  getLocalMediaStream?: () => MediaStream | null;
  getScreenMediaStream?: () => MediaStream | null;
  hideIdleTrigger?: boolean;
  canRecord?: boolean;
  onPermissionDenied?: () => void;
  recorderRef?: React.MutableRefObject<LiveClassRecorderHandle | null>;
  onStateChange?: (state: {
    recordingState: 'idle' | 'recording' | 'paused' | 'stopped';
    hasRecording: boolean;
    recordingTimeSec: number;
  }) => void;
}

interface VisualTileSource {
  label: string;
  video?: HTMLVideoElement;
  isScreenShare?: boolean;
}

const MAX_FALLBACK_TILES = 16;

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const cleanDisplayLabel = (raw: string): string =>
  raw
    .replace(/^\[Speaker\]\s*/i, '')
    .replace(/\s+-\s+[a-z0-9]{4,9}$/i, '')
    .trim() || 'Participant';

export const LiveClassRecorder: React.FC<LiveClassRecorderProps> = ({
  courseId,
  isEvent = false,
  sessionTitle,
  stageContainerRef,
  lkRoom,
  getLocalMediaStream,
  getScreenMediaStream,
  hideIdleTrigger = false,
  canRecord = true,
  onPermissionDenied,
  recorderRef,
  onStateChange,
}) => {
  const { addMaterial } = useAppContext();

  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'paused' | 'stopped'>('idle');
  const [recordingTimeSec, setRecordingTimeSec] = useState<number>(0);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const drawIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioSyncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const displayCaptureStreamRef = useRef<MediaStream | null>(null);
  const hiddenCaptureVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const connectedAudioTrackIdsRef = useRef<Set<string>>(new Set());
  const audioSourceNodesRef = useRef<AudioNode[]>([]);
  const oscillatorRef = useRef<OscillatorNode | null>(null);
  const recordedBlobUrlRef = useRef<string | null>(null);

  const lkRoomRef = useRef<Room | null | undefined>(lkRoom);
  useEffect(() => {
    lkRoomRef.current = lkRoom;
  }, [lkRoom]);

  useEffect(() => {
    recordedBlobUrlRef.current = recordedBlobUrl;
  }, [recordedBlobUrl]);

  // Manage timer interval
  useEffect(() => {
    if (recordingState === 'recording') {
      timerIntervalRef.current = setInterval(() => {
        setRecordingTimeSec((prev) => prev + 1);
      }, 1000);
    } else if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    };
  }, [recordingState]);

  const cleanupRecordingResources = useCallback(() => {
    if (drawIntervalRef.current) {
      clearInterval(drawIntervalRef.current);
      drawIntervalRef.current = null;
    }
    if (audioSyncIntervalRef.current) {
      clearInterval(audioSyncIntervalRef.current);
      audioSyncIntervalRef.current = null;
    }
    if (hiddenCaptureVideoRef.current) {
      try {
        hiddenCaptureVideoRef.current.pause();
        hiddenCaptureVideoRef.current.srcObject = null;
      } catch {
        /* ignore */
      }
      hiddenCaptureVideoRef.current = null;
    }
    if (oscillatorRef.current) {
      try {
        oscillatorRef.current.stop();
        oscillatorRef.current.disconnect();
      } catch {
        /* ignore */
      }
      oscillatorRef.current = null;
    }
    audioSourceNodesRef.current.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        /* ignore */
      }
    });
    audioSourceNodesRef.current = [];
    connectedAudioTrackIdsRef.current.clear();

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    audioDestinationRef.current = null;

    if (displayCaptureStreamRef.current) {
      displayCaptureStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      });
      displayCaptureStreamRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          /* ignore */
        }
      });
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          /* ignore */
        }
      }
      cleanupRecordingResources();
      if (recordedBlobUrlRef.current) {
        URL.revokeObjectURL(recordedBlobUrlRef.current);
      }
    };
  }, [cleanupRecordingResources]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    const hrs = Math.floor(mins / 60);
    const displayMins = mins % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${displayMins.toString().padStart(2, '0')}:${secs
        .toString()
        .padStart(2, '0')}`;
    }
    return `${displayMins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  /**
   * Mixes call audio into the WebAudio destination.
   * When browser tab audio is already captured by getDisplayMedia, we only mix in the
   * local microphone track (`localMicOnly: true`) to prevent echo from remote speakers.
   * Otherwise we mix local mic + all active remote speaker tracks & call media elements.
   */
  const syncCallAudioTracks = useCallback(
    (localMicOnly = false) => {
      const ctx = audioContextRef.current;
      const dest = audioDestinationRef.current;
      if (!ctx || !dest) return;

      const candidateTracks: MediaStreamTrack[] = [];
      const pushTracks = (tracks?: MediaStreamTrack[] | null) => {
        if (!tracks) return;
        tracks.forEach((track) => {
          if (track && track.kind === 'audio' && track.readyState === 'live') {
            candidateTracks.push(track);
          }
        });
      };

      const activeRoom = lkRoomRef.current;
      if (activeRoom) {
        activeRoom.localParticipant?.audioTrackPublications?.forEach((pub) => {
          if (pub.track?.mediaStreamTrack) {
            pushTracks([pub.track.mediaStreamTrack]);
          }
        });
        if (!localMicOnly) {
          activeRoom.remoteParticipants?.forEach((rp) => {
            rp.audioTrackPublications?.forEach((pub) => {
              if (pub.track?.mediaStreamTrack) {
                pushTracks([pub.track.mediaStreamTrack]);
              }
            });
          });
        }
      }

      pushTracks(getLocalMediaStream?.()?.getAudioTracks());
      if (!localMicOnly) {
        pushTracks(getScreenMediaStream?.()?.getAudioTracks());
        const rootEl = stageContainerRef?.current;
        if (rootEl) {
          rootEl.querySelectorAll('audio, video').forEach((mediaEl) => {
            if (mediaEl.closest('[data-bp-recorder-modal]')) return;
            const src = (mediaEl as HTMLMediaElement).srcObject;
            if (src instanceof MediaStream) {
              pushTracks(src.getAudioTracks());
            }
          });
        }
      }

      candidateTracks.forEach((track) => {
        if (connectedAudioTrackIdsRef.current.has(track.id)) return;
        try {
          const singleTrackStream = new MediaStream([track]);
          const srcNode = ctx.createMediaStreamSource(singleTrackStream);
          srcNode.connect(dest);
          connectedAudioTrackIdsRef.current.add(track.id);
          audioSourceNodesRef.current.push(srcNode);
        } catch {
          /* ignore track connection notice */
        }
      });
    },
    [getLocalMediaStream, getScreenMediaStream, stageContainerRef]
  );

  /**
   * Collects visual participant tiles (live <video> streams + camera-off participant avatar tiles)
   * directly from the active conference stage as a seamless fallback when display capture is restricted.
   */
  const collectStageTiles = useCallback((): VisualTileSource[] => {
    const rootEl = stageContainerRef?.current;
    if (!rootEl) return [];

    const tiles: VisualTileSource[] = [];
    const seenVideos = new Set<HTMLVideoElement>();

    const allVideos = Array.from(rootEl.querySelectorAll('video')).filter((video) => {
      if (video.closest('[data-bp-recorder-modal]')) return false;
      if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return false;
      const rect = video.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });

    allVideos.forEach((video) => {
      if (tiles.length >= MAX_FALLBACK_TILES) return;
      seenVideos.add(video);
      const lkTile = video.closest('.lk-participant-tile');
      const bpTile = video.closest('[data-bp-tile]');
      const isScreen =
        Boolean(video.closest('[data-bp-screen-share="true"]')) ||
        lkTile?.getAttribute('data-lk-source') === 'screen_share';

      let label = '';
      if (lkTile) {
        const nameEl = lkTile.querySelector('.lk-participant-name');
        label = cleanDisplayLabel(nameEl?.textContent || '');
        if (isScreen && label && !label.toLowerCase().includes('screen')) {
          label = `${label} (Screen)`;
        }
      } else if (bpTile) {
        label = cleanDisplayLabel(bpTile.getAttribute('data-bp-tile') || '');
      }

      tiles.push({
        label: label || (isScreen ? 'Shared Screen' : `Participant ${tiles.length + 1}`),
        video,
        isScreenShare: isScreen,
      });
    });

    const tileContainers = Array.from(
      rootEl.querySelectorAll('.lk-participant-tile, [data-bp-tile]')
    );
    for (const tileEl of tileContainers) {
      if (tiles.length >= MAX_FALLBACK_TILES) break;
      if (tileEl.closest('[data-bp-recorder-modal]')) continue;
      const nestedVideo = tileEl.querySelector('video');
      if (nestedVideo && seenVideos.has(nestedVideo)) continue;

      const nameEl = tileEl.querySelector('.lk-participant-name');
      const rawName =
        nameEl?.textContent ||
        tileEl.getAttribute('data-bp-tile') ||
        '';
      const cleaned = cleanDisplayLabel(rawName);
      if (cleaned) {
        tiles.push({ label: cleaned });
      }
    }

    if (tiles.length === 0 && lkRoomRef.current) {
      const lp = lkRoomRef.current.localParticipant;
      if (lp) {
        tiles.push({ label: cleanDisplayLabel(lp.name || lp.identity || 'You') });
      }
      lkRoomRef.current.remoteParticipants.forEach((rp) => {
        if (tiles.length < MAX_FALLBACK_TILES) {
          tiles.push({ label: cleanDisplayLabel(rp.name || rp.identity || 'Participant') });
        }
      });
    }

    return tiles;
  }, [stageContainerRef]);

  const drawCallFrame = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number) => {
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, width, height);

      const tiles = collectStageTiles();

      if (tiles.length === 0) {
        ctx.fillStyle = '#111827';
        drawRoundedRect(ctx, 48, 48, width - 96, height - 96, 24);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          sessionTitle || (isEvent ? 'Live Event Session' : 'Live Class Session'),
          width / 2,
          height / 2 - 8
        );

        ctx.fillStyle = '#94a3b8';
        ctx.font = '18px system-ui, -apple-system, sans-serif';
        ctx.fillText('Live call audio & stage recording in progress', width / 2, height / 2 + 30);
      } else {
        const sortedTiles = [...tiles].sort((a, b) =>
          a.isScreenShare === b.isScreenShare ? 0 : a.isScreenShare ? -1 : 1
        );

        const pad = 20;
        const headerOffset = 52;
        const availW = width - pad * 2;
        const availH = height - headerOffset - pad;
        const count = sortedTiles.length;

        const cols = count === 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : 4;
        const rows = Math.ceil(count / cols);
        const gap = 14;
        const tileW = (availW - gap * (cols - 1)) / cols;
        const tileH = (availH - gap * (rows - 1)) / rows;

        sortedTiles.forEach((tile, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = pad + col * (tileW + gap);
          const y = headerOffset + row * (tileH + gap);

          ctx.save();
          drawRoundedRect(ctx, x, y, tileW, tileH, 16);
          ctx.clip();

          ctx.fillStyle = '#111827';
          ctx.fillRect(x, y, tileW, tileH);

          if (tile.video && tile.video.videoWidth > 0 && tile.video.videoHeight > 0) {
            const vw = tile.video.videoWidth;
            const vh = tile.video.videoHeight;
            const scale = tile.isScreenShare
              ? Math.min(tileW / vw, tileH / vh)
              : Math.max(tileW / vw, tileH / vh);
            const dw = vw * scale;
            const dh = vh * scale;
            const dx = x + (tileW - dw) / 2;
            const dy = y + (tileH - dh) / 2;

            try {
              ctx.drawImage(tile.video, dx, dy, dw, dh);
            } catch {
              /* skip transient frame */
            }
          } else {
            const radius = Math.min(tileW, tileH) * 0.16;
            const cx = x + tileW / 2;
            const cy = y + tileH / 2 - 10;

            ctx.fillStyle = '#4f46e5';
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${Math.max(20, Math.round(radius * 0.85))}px system-ui, -apple-system, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tile.label.charAt(0).toUpperCase(), cx, cy + 1);
          }

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = 2;
          drawRoundedRect(ctx, x + 1, y + 1, tileW - 2, tileH - 2, 16);
          ctx.stroke();

          ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
          const textWidth = Math.min(tileW - 36, ctx.measureText(tile.label).width);
          const pillW = textWidth + 24;
          const pillH = 26;
          const pillX = x + 12;
          const pillY = y + tileH - pillH - 12;

          ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
          drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 8);
          ctx.fill();

          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(tile.label, pillX + 12, pillY + pillH / 2, tileW - 36);

          ctx.restore();
        });
      }

      // Render active live caption text at bottom of canvas when CC is showing
      const activeCaptionText = stageContainerRef?.current
        ?.querySelector('[data-bp-live-caption="true"]')
        ?.textContent?.trim();
      if (activeCaptionText) {
        ctx.save();
        ctx.font = '600 15px system-ui, -apple-system, sans-serif';
        const capW = Math.min(width - 120, Math.max(280, ctx.measureText(activeCaptionText).width + 40));
        const capX = (width - capW) / 2;
        const capY = height - 56;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        drawRoundedRect(ctx, capX, capY, capW, 34, 10);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(activeCaptionText, width / 2, capY + 17, capW - 24);
        ctx.restore();
      }

      // Top overlay badge
      ctx.save();
      const badgeTitle = `REC  ·  ${sessionTitle || (isEvent ? 'Live Event' : 'Live Class')}`;
      ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
      const titleW = Math.min(width - 80, ctx.measureText(badgeTitle).width + 44);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      drawRoundedRect(ctx, 20, 12, titleW, 30, 10);
      ctx.fill();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(36, 27, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeTitle, 50, 27, titleW - 38);
      ctx.restore();
    },
    [collectStageTiles, isEvent, sessionTitle, stageContainerRef]
  );

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  /**
   * Attempts browser-native screen recording scoped strictly to the live call stage container
   * (`RestrictionTarget` -> `CropTarget` -> bounding-box crop) with tab audio turned on.
   * Returns `{ displayStream, videoTrack, hasTabAudio }` if browser tab capture succeeded,
   * or `null` if unavailable/unsupported so fallback stage capture activates transparently.
   */
  const tryCaptureLiveCallInterface = async (): Promise<{
    displayStream: MediaStream;
    croppedVideoTrack: MediaStreamTrack;
    hasTabAudio: boolean;
  } | null> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      return null;
    }

    const stageEl = stageContainerRef?.current;
    if (!stageEl) return null;

    let displayStream: MediaStream;
    try {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const isChromium = /chrome|chromium|edg|opr/i.test(ua) && !/firefox|fxios/i.test(ua);
      const displayConstraints: any = isChromium
        ? {
            video: {
              displaySurface: 'browser',
              frameRate: { ideal: 30, max: 30 },
            },
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
              suppressLocalAudioPlayback: false,
            },
            preferCurrentTab: true,
            selfBrowserSurface: 'include',
            surfaceSwitching: 'exclude',
            monitorTypeSurfaces: 'exclude',
            systemAudio: 'include',
          }
        : {
            video: { frameRate: { ideal: 30, max: 30 } },
            audio: false,
          };
      displayStream = await navigator.mediaDevices.getDisplayMedia(displayConstraints);
    } catch (err: any) {
      const name = err?.name || '';
      const msg = String(err?.message || '').toLowerCase();
      const isPolicyOrUnsupported =
        name === 'NotSupportedError' ||
        name === 'SecurityError' ||
        name === 'TypeError' ||
        name === 'OverconstrainedError' ||
        msg.includes('permissions policy') ||
        msg.includes('disallowed');
      const isInsideIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (isPolicyOrUnsupported || (isInsideIframe && name === 'NotAllowedError')) {
        return null;
      }
      if (name === 'AbortError' || name === 'NotAllowedError') {
        throw new Error('Screen recording permission was cancelled.', { cause: err });
      }
      return null;
    }

    const rawVideoTrack = displayStream.getVideoTracks()[0];
    if (!rawVideoTrack) {
      displayStream.getTracks().forEach((t) => t.stop());
      return null;
    }

    // Strictly ensure only a browser tab (the call interface) is recorded—never an external monitor/window
    const surfaceSetting = (rawVideoTrack.getSettings?.() as { displaySurface?: string } | undefined)
      ?.displaySurface;
    if (surfaceSetting && surfaceSetting !== 'browser') {
      displayStream.getTracks().forEach((t) => t.stop());
      setErrorMessage(
        'Recording switched to Call Stage mode so nothing outside your live call interface is recorded.'
      );
      return null;
    }

    // Apply Element Capture (RestrictionTarget) or Region Capture (CropTarget) to isolate ONLY stageContainerRef
    let isolatedDirectly = false;
    try {
      const RestrictionTargetApi = (window as unknown as {
        RestrictionTarget?: { fromElement?: (el: Element) => Promise<unknown> };
      }).RestrictionTarget;
      if (
        RestrictionTargetApi?.fromElement &&
        typeof (rawVideoTrack as any).restrictTo === 'function'
      ) {
        const target = await RestrictionTargetApi.fromElement(stageEl);
        await (rawVideoTrack as any).restrictTo(target);
        isolatedDirectly = true;
      }
    } catch {
      /* try CropTarget below */
    }

    if (!isolatedDirectly) {
      try {
        const CropTargetApi = (window as unknown as {
          CropTarget?: { fromElement?: (el: Element) => Promise<unknown> };
        }).CropTarget;
        if (CropTargetApi?.fromElement && typeof (rawVideoTrack as any).cropTo === 'function') {
          const cropTarget = await CropTargetApi.fromElement(stageEl);
          await (rawVideoTrack as any).cropTo(cropTarget);
          isolatedDirectly = true;
        }
      } catch {
        /* use real-time stage bounding-rect crop below */
      }
    }

    const hasTabAudio = displayStream.getAudioTracks().some((t) => t.readyState === 'live');
    displayCaptureStreamRef.current = displayStream;

    if (isolatedDirectly) {
      return {
        displayStream,
        croppedVideoTrack: rawVideoTrack,
        hasTabAudio,
      };
    }

    // Fallback crop onto an offscreen canvas mapped strictly to stageEl.getBoundingClientRect()
    const hiddenVideo = document.createElement('video');
    hiddenVideo.muted = true;
    hiddenVideo.playsInline = true;
    hiddenVideo.srcObject = new MediaStream([rawVideoTrack]);
    await hiddenVideo.play().catch(() => {});
    hiddenCaptureVideoRef.current = hiddenVideo;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = 1280;
    cropCanvas.height = 720;
    const cropCtx = cropCanvas.getContext('2d');
    if (!cropCtx) {
      return {
        displayStream,
        croppedVideoTrack: rawVideoTrack,
        hasTabAudio,
      };
    }

    const drawCroppedStage = () => {
      if (!cropCtx || hiddenVideo.readyState < 2 || hiddenVideo.videoWidth <= 0) return;
      const vw = hiddenVideo.videoWidth;
      const vh = hiddenVideo.videoHeight;
      const rect = stageEl.getBoundingClientRect();
      const winW = Math.max(1, window.innerWidth);
      const winH = Math.max(1, window.innerHeight);

      const scaleX = vw / winW;
      const scaleY = vh / winH;
      const sx = Math.max(0, Math.min(vw - 2, rect.left * scaleX));
      const sy = Math.max(0, Math.min(vh - 2, rect.top * scaleY));
      const sw = Math.max(2, Math.min(vw - sx, rect.width * scaleX));
      const sh = Math.max(2, Math.min(vh - sy, rect.height * scaleY));

      cropCtx.fillStyle = '#090d16';
      cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);

      const fitScale = Math.min(cropCanvas.width / sw, cropCanvas.height / sh);
      const dw = sw * fitScale;
      const dh = sh * fitScale;
      const dx = (cropCanvas.width - dw) / 2;
      const dy = (cropCanvas.height - dh) / 2;

      cropCtx.drawImage(hiddenVideo, sx, sy, sw, sh, dx, dy, dw, dh);
    };

    drawCroppedStage();
    drawIntervalRef.current = setInterval(drawCroppedStage, 33);
    const croppedCanvasStream = cropCanvas.captureStream(30);
    const croppedTrack = croppedCanvasStream.getVideoTracks()[0] || rawVideoTrack;

    // Ensure if raw display track ends (Stop Sharing), recording stops too
    rawVideoTrack.addEventListener('ended', () => {
      stopRecording();
    });

    return {
      displayStream,
      croppedVideoTrack: croppedTrack,
      hasTabAudio,
    };
  };

  const startRecording = async () => {
    if (!canRecord) {
      setErrorMessage('Host permission is required to record this session.');
      onPermissionDenied?.();
      return;
    }
    setErrorMessage(null);
    recordedChunksRef.current = [];
    setRecordingTimeSec(0);
    cleanupRecordingResources();

    if (recordedBlobUrlRef.current) {
      URL.revokeObjectURL(recordedBlobUrlRef.current);
      setRecordedBlobUrl(null);
    }

    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      const audioDest = audioCtx.createMediaStreamDestination();

      const silentOsc = audioCtx.createOscillator();
      const zeroGain = audioCtx.createGain();
      zeroGain.gain.value = 0;
      silentOsc.connect(zeroGain);
      zeroGain.connect(audioDest);
      silentOsc.start();

      audioContextRef.current = audioCtx;
      audioDestinationRef.current = audioDest;
      oscillatorRef.current = silentOsc;
      audioSourceNodesRef.current.push(zeroGain);

      let recordedVideoTrack: MediaStreamTrack;
      let usingTabAudio = false;

      const interfaceCapture = await tryCaptureLiveCallInterface();
      if (interfaceCapture) {
        recordedVideoTrack = interfaceCapture.croppedVideoTrack;
        usingTabAudio = interfaceCapture.hasTabAudio;

        if (usingTabAudio) {
          interfaceCapture.displayStream.getAudioTracks().forEach((tabAudioTrack) => {
            if (!connectedAudioTrackIdsRef.current.has(tabAudioTrack.id)) {
              try {
                const src = audioCtx.createMediaStreamSource(new MediaStream([tabAudioTrack]));
                src.connect(audioDest);
                connectedAudioTrackIdsRef.current.add(tabAudioTrack.id);
                audioSourceNodesRef.current.push(src);
              } catch {
                /* ignore */
              }
            }
          });
        }

        // Attach end listener so browser's "Stop sharing" finishes the recording cleanly
        interfaceCapture.displayStream.getVideoTracks().forEach((vt) => {
          vt.onended = () => {
            stopRecording();
          };
        });

        // Mix local microphone too so the recorder hears both remote tab audio and local speaker voice
        syncCallAudioTracks(usingTabAudio);
      } else {
        // Fallback stage compositor when display capture is unsupported (e.g., mobile/restricted iframe)
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not initialize video canvas compositor for call recording.');
        }

        drawCallFrame(ctx, canvas.width, canvas.height);
        const canvasStream = canvas.captureStream(25);
        const canvasTrack = canvasStream.getVideoTracks()[0];
        if (!canvasTrack) {
          throw new Error('Could not obtain video track for call recording.');
        }
        recordedVideoTrack = canvasTrack;

        syncCallAudioTracks(false);

        drawIntervalRef.current = setInterval(() => {
          drawCallFrame(ctx, canvas.width, canvas.height);
        }, 40);
      }

      audioSyncIntervalRef.current = setInterval(() => {
        syncCallAudioTracks(usingTabAudio);
      }, 1000);

      const combinedStream = new MediaStream([
        recordedVideoTrack,
        ...audioDest.stream.getAudioTracks(),
      ]);
      streamRef.current = combinedStream;

      if (typeof MediaRecorder === 'undefined') {
        throw new Error('Recording is not supported in this browser version.');
      }

      const mimeTypes = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=h264,opus',
        'video/webm',
        'video/mp4;codecs=h264,aac',
        'video/mp4',
      ];
      const selectedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? mimeTypes.find((type) => {
              try {
                return MediaRecorder.isTypeSupported(type);
              } catch {
                return false;
              }
            }) || ''
          : '';
      const options: MediaRecorderOptions = selectedMime
        ? { mimeType: selectedMime, videoBitsPerSecond: 2500000 }
        : {};
      const recorder = new MediaRecorder(combinedStream, options);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const fullBlob = new Blob(recordedChunksRef.current, {
          type: selectedMime || recorder.mimeType || 'video/webm',
        });
        const url = URL.createObjectURL(fullBlob);
        setRecordedBlobUrl(url);
        setIsPreviewModalOpen(true);
        setRecordingState('stopped');
        cleanupRecordingResources();
      };

      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      setRecordingState('recording');
    } catch (err: any) {
      console.warn('Live call recording error:', err);
      cleanupRecordingResources();
      setErrorMessage(err?.message || 'Could not start live call recording.');
      setRecordingState('idle');
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      setRecordingState('paused');
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      setRecordingState('recording');
    }
  };

  useEffect(() => {
    if (recorderRef) {
      recorderRef.current = {
        startRecording,
        pauseRecording,
        resumeRecording,
        stopRecording,
        openPreview: () => setIsPreviewModalOpen(true),
      };
    }
    return () => {
      if (recorderRef) {
        recorderRef.current = null;
      }
    };
  });

  useEffect(() => {
    if (!canRecord && (recordingState === 'recording' || recordingState === 'paused')) {
      stopRecording();
    }
  }, [canRecord, recordingState, stopRecording]);

  useEffect(() => {
    onStateChange?.({
      recordingState,
      hasRecording: Boolean(recordedBlobUrl),
      recordingTimeSec,
    });
  }, [recordingState, recordedBlobUrl, recordingTimeSec, onStateChange]);

  const handleDownloadVideo = () => {
    if (!recordedBlobUrl) return;
    const baseLabel =
      (sessionTitle || (isEvent ? 'live-event' : 'live-class'))
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || (isEvent ? 'live-event' : 'live-class');
    const a = document.createElement('a');
    a.href = recordedBlobUrl;
    a.download = `${baseLabel}-${new Date().toISOString().split('T')[0]}.webm`;
    a.click();
  };

  const handleSaveToMaterials = async () => {
    if (!courseId) return;
    const kindLabel = isEvent ? 'Live Event Recording' : 'Live Class Recording';
    try {
      await addMaterial({
        id: `mat_rec_${Date.now()}`,
        courseId,
        title: `${kindLabel}${sessionTitle ? ` (${sessionTitle})` : ''} - ${new Date().toLocaleDateString()}`,
        type: 'video',
        url: recordedBlobUrl || '',
        createdAt: new Date().toISOString(),
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (e) {
      console.warn('Could not save recording material:', e);
    }
  };

  const hasInlineControls =
    (!hideIdleTrigger && canRecord && recordingState === 'idle') ||
    recordingState === 'recording' ||
    recordingState === 'paused' ||
    (!hideIdleTrigger && Boolean(recordedBlobUrl) && recordingState === 'stopped');

  return (
    <>
      {hasInlineControls && (
        <div className="flex items-center space-x-2">
          {!hideIdleTrigger && canRecord && recordingState === 'idle' && (
            <button
              type="button"
              onClick={startRecording}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 cursor-pointer"
              title={
                isEvent
                  ? 'Screen-record your live event call interface with audio'
                  : 'Screen-record your live class interface with audio'
              }
            >
              <Circle className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
              <span className="hidden sm:inline">{isEvent ? 'Record Event' : 'Record Class'}</span>
            </button>
          )}

          {(recordingState === 'recording' || recordingState === 'paused') && (
            <div className="flex items-center space-x-1.5 bg-slate-900/95 border border-red-500/50 rounded-xl px-2.5 py-1 shadow-lg animate-in fade-in duration-200">
              <span className="flex items-center space-x-1 text-red-400 text-xs font-mono font-bold">
                <span
                  className={`w-2.5 h-2.5 rounded-full bg-red-500 ${
                    recordingState === 'recording' ? 'animate-ping' : 'opacity-50'
                  }`}
                />
                <span>{formatTimer(recordingTimeSec)}</span>
              </span>

              {recordingState === 'recording' ? (
                <button
                  type="button"
                  onClick={pauseRecording}
                  className="p-1 rounded-md hover:bg-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
                  title="Pause recording"
                >
                  <Pause className="w-3 h-3" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resumeRecording}
                  className="p-1 rounded-md hover:bg-slate-800 text-emerald-400 hover:text-emerald-300 transition cursor-pointer"
                  title="Resume recording"
                >
                  <Play className="w-3 h-3 fill-current" />
                </button>
              )}

              <button
                type="button"
                onClick={stopRecording}
                className="p-1 rounded-md bg-red-600/80 hover:bg-red-600 text-white transition cursor-pointer"
                title="Stop & Save recording"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            </div>
          )}

          {!hideIdleTrigger && recordedBlobUrl && recordingState === 'stopped' && (
            <button
              type="button"
              onClick={() => setIsPreviewModalOpen(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">View Recording</span>
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div className="absolute top-14 right-4 z-50 bg-red-950/90 border border-red-500/50 p-3 rounded-xl text-red-200 text-xs shadow-xl flex items-center space-x-2 max-w-sm">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="text-slate-400 hover:text-white ml-2">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Recorded Video Playback & Download Modal */}
      {isPreviewModalOpen && recordedBlobUrl && typeof document !== 'undefined' && createPortal(
        <div
          data-bp-recorder-modal="true"
          className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200 flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-indigo-600/20 text-indigo-400 rounded-xl">
                  <FileVideo className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {isEvent ? 'Live Event Recording Preview' : 'Live Class Recording Preview'}
                  </h3>
                  <p className="text-xs text-slate-400">Duration: {formatTimer(recordingTimeSec)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-slate-800">
              <video src={recordedBlobUrl} controls className="w-full h-full object-contain" autoPlay />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-2">
              <button
                type="button"
                onClick={handleDownloadVideo}
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition flex items-center space-x-2 shadow-md cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Video (.webm)</span>
              </button>

              {courseId && (
                <button
                  type="button"
                  onClick={handleSaveToMaterials}
                  disabled={savedSuccess}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl transition flex items-center space-x-2 border border-slate-700 cursor-pointer"
                >
                  {savedSuccess ? <Check className="w-4 h-4 text-emerald-400" /> : <Save className="w-4 h-4" />}
                  <span>{savedSuccess ? 'Saved to Materials' : 'Save to Course Study Materials'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsPreviewModalOpen(false);
                  setRecordingState('idle');
                }}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
};
