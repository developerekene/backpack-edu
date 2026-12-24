import React, { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Maximize2, Move, PhoneOff } from "lucide-react";
import { useActiveLiveCall } from "../../store/ActiveLiveCallContext";
import { LiveKitCall } from "./LiveKitCall";

/**
 * Root-level persistent host for the active LiveKitCall instance.
 * Because this component lives OUTSIDE <Routes> in AppShell, navigating anywhere
 * within the app NEVER unmounts or disconnects the live call — instead, the call
 * automatically transitions into a draggable floating in-app PiP mini-window and
 * expands right back when the user returns or taps Expand.
 */
export const PersistentLiveCallHost: React.FC = () => {
  const {
    activeCall,
    manualPiP,
    callbacksRef,
    setManualPiP,
    endActiveCall,
  } = useActiveLiveCall();
  const location = useLocation();
  const navigate = useNavigate();

  // Draggable PiP offset (keyed by active room so offset resets cleanly on new calls)
  const [pipOffsetState, setPipOffsetState] = useState<{
    roomKey: string;
    x: number;
    y: number;
  }>({ roomKey: "", x: 0, y: 0 });
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ dragging: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  if (!activeCall) return null;

  const activeRoomKey = activeCall.canonicalRoomName;
  const pipOffset =
    pipOffsetState.roomKey === activeRoomKey
      ? { x: pipOffsetState.x, y: pipOffsetState.y }
      : { x: 0, y: 0 };

  const normalizedCurrentPath = decodeURIComponent(location.pathname).replace(/\/+$/, "") || "/";
  const normalizedOriginPath = decodeURIComponent(activeCall.originPath).replace(/\/+$/, "") || "/";
  const isOnOriginRoute = normalizedCurrentPath === normalizedOriginPath;
  const isInAppPiP = !isOnOriginRoute || manualPiP;

  const sessionTitle =
    activeCall.eventTitle || activeCall.courseTitle || "Backpack Live Call";

  const handleExpand = () => {
    setManualPiP(false);
    if (!isOnOriginRoute && activeCall.returnUrl) {
      navigate(activeCall.returnUrl);
    }
  };

  const handleLeaveCall = () => {
    const cb = callbacksRef.current.onLeaveOnly;
    endActiveCall();
    cb?.();
  };

  const handleCloseCall = () => {
    const cb = callbacksRef.current.onClose;
    endActiveCall();
    cb?.();
  };

  const handleDragPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement)?.closest("button")) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    dragStateRef.current = {
      dragging: true,
      startX: ev.clientX,
      startY: ev.clientY,
      originX: pipOffset.x,
      originY: pipOffset.y,
    };
  };

  const handleDragPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    const dx = ev.clientX - dragStateRef.current.startX;
    const dy = ev.clientY - dragStateRef.current.startY;
    const maxShiftX = Math.max(0, window.innerWidth - 320);
    const maxShiftY = Math.max(0, window.innerHeight - 280);
    const nextX = Math.min(12, Math.max(-maxShiftX, dragStateRef.current.originX + dx));
    const nextY = Math.min(12, Math.max(-maxShiftY, dragStateRef.current.originY + dy));
    setPipOffsetState({ roomKey: activeRoomKey, x: nextX, y: nextY });
  };

  const handleDragPointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    dragStateRef.current.dragging = false;
    try {
      ev.currentTarget.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      className={
        isInAppPiP
          ? "fixed bottom-4 right-4 z-[9990] w-[280px] sm:w-[330px] rounded-2xl overflow-hidden shadow-[0_20px_55px_rgba(0,0,0,0.65)] border border-slate-700/90 bg-slate-950 transition-shadow"
          : "fixed inset-x-0 top-[60px] sm:top-[64px] bottom-0 z-[40] bg-slate-950 overflow-y-auto px-2 sm:px-4 py-2 sm:py-3"
      }
      style={
        isInAppPiP && (pipOffset.x !== 0 || pipOffset.y !== 0)
          ? { transform: `translate3d(${pipOffset.x}px, ${pipOffset.y}px, 0)` }
          : undefined
      }
      aria-label={isInAppPiP ? `Picture-in-Picture live call: ${sessionTitle}` : sessionTitle}
    >
      {/* Compact Draggable PiP Header Bar (only visible when floating in PiP) */}
      {isInAppPiP && (
        <div
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={handleDragPointerUp}
          className="flex items-center justify-between gap-2 px-2.5 py-2 bg-slate-900 border-b border-slate-800 text-white select-none touch-none cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Move className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span className="text-xs font-bold text-white truncate">
              {sessionTitle}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleExpand}
              title="Return to full call"
              aria-label="Return to full call"
              className="min-w-[36px] min-h-[36px] rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLeaveCall}
              title="Leave live call"
              aria-label="Leave live call"
              className="min-w-[36px] min-h-[36px] rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Persistent LiveKitCall instance — NEVER unmounts between expanded and PiP */}
      <div className={isInAppPiP ? "w-full" : "max-w-7xl mx-auto w-full"}>
        <LiveKitCall
          key={activeCall.canonicalRoomName}
          roomName={activeCall.roomName}
          participantName={activeCall.participantName}
          participantEmail={activeCall.participantEmail}
          participantUserId={activeCall.participantUserId}
          userRole={activeCall.userRole}
          isHost={activeCall.isHost}
          courseId={activeCall.courseId}
          courseTitle={activeCall.courseTitle}
          eventId={activeCall.eventId}
          eventTitle={activeCall.eventTitle}
          initialVideoEnabled={activeCall.initialVideoEnabled}
          initialAudioEnabled={activeCall.initialAudioEnabled}
          isGuestSpeaker={activeCall.isGuestSpeaker}
          waitingParticipants={activeCall.waitingParticipants}
          onAcceptWaitingUser={(uid) => callbacksRef.current.onAcceptWaitingUser?.(uid)}
          onRejectWaitingUser={(uid) => callbacksRef.current.onRejectWaitingUser?.(uid)}
          onAcceptAllWaiting={() => callbacksRef.current.onAcceptAllWaiting?.()}
          externalHostEndedCall={activeCall.externalHostEndedCall}
          onHostEndedCall={() => callbacksRef.current.onHostEndedCall?.()}
          scheduledEndAtMs={activeCall.scheduledEndAtMs}
          isInAppPiP={isInAppPiP}
          onMinimizeToPiP={() => setManualPiP(true)}
          onExpandFromPiP={handleExpand}
          onLeaveOnly={handleLeaveCall}
          onClose={handleCloseCall}
        />
      </div>
    </div>
  );
};
