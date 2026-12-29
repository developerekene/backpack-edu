import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type { EventWaitingParticipant } from "../types";
import { normalizeLiveRoomName } from "../lib/liveClass";

export interface ActiveLiveCallCallbacks {
  onAcceptWaitingUser?: (userId: string) => Promise<void> | void;
  onRejectWaitingUser?: (userId: string) => Promise<void> | void;
  onAcceptAllWaiting?: () => Promise<void> | void;
  onHostEndedCall?: () => void;
  onLeaveOnly?: () => void;
  onClose?: () => void;
}

export interface ActiveLiveCallSession {
  roomName: string;
  canonicalRoomName: string;
  participantName?: string;
  participantEmail?: string;
  participantUserId?: string;
  userRole?: string;
  isHost?: boolean;
  courseId?: string;
  courseTitle?: string;
  eventId?: string;
  eventTitle?: string;
  initialVideoEnabled?: boolean;
  initialAudioEnabled?: boolean;
  isGuestSpeaker?: boolean;
  waitingParticipants?: EventWaitingParticipant[];
  externalHostEndedCall?: boolean;
  scheduledEndAtMs?: number;
  /** Base pathname where expanded full-screen call lives (e.g. /live/evt-123 or /course/c-123) */
  originPath: string;
  /** Full path + query to restore when expanding from another page */
  returnUrl: string;
}

interface ActiveLiveCallContextValue {
  activeCall: ActiveLiveCallSession | null;
  manualPiP: boolean;
  callbacksRef: React.MutableRefObject<ActiveLiveCallCallbacks>;
  startOrSyncCall: (
    session: ActiveLiveCallSession,
    callbacks?: ActiveLiveCallCallbacks,
  ) => void;
  updateCallCallbacks: (callbacks: ActiveLiveCallCallbacks) => void;
  setManualPiP: (pip: boolean) => void;
  endActiveCall: () => void;
  isRoomActive: (roomName: string) => boolean;
}

const ActiveLiveCallContext = createContext<ActiveLiveCallContextValue | null>(null);

export const ActiveLiveCallProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [activeCall, setActiveCall] = useState<ActiveLiveCallSession | null>(null);
  const [manualPiP, setManualPiPState] = useState<boolean>(false);
  const callbacksRef = useRef<ActiveLiveCallCallbacks>({});

  const updateCallCallbacks = useCallback((callbacks: ActiveLiveCallCallbacks) => {
    callbacksRef.current = { ...callbacksRef.current, ...callbacks };
  }, []);

  const startOrSyncCall = useCallback(
    (session: ActiveLiveCallSession, callbacks?: ActiveLiveCallCallbacks) => {
      if (callbacks) {
        callbacksRef.current = callbacks;
      }
      const normalized = normalizeLiveRoomName(
        session.canonicalRoomName || session.roomName,
        session.courseId || session.eventId,
      );
      setActiveCall((prev) => {
        const isSameRoom = prev?.canonicalRoomName === normalized;
        if (!isSameRoom) {
          setManualPiPState(false);
        }
        return {
          ...session,
          canonicalRoomName: normalized,
        };
      });
    },
    [],
  );

  const setManualPiP = useCallback((pip: boolean) => {
    setManualPiPState(pip);
  }, []);

  const endActiveCall = useCallback(() => {
    setActiveCall(null);
    setManualPiPState(false);
    callbacksRef.current = {};
  }, []);

  const isRoomActive = useCallback(
    (roomName: string) => {
      if (!activeCall || !roomName) return false;
      return (
        normalizeLiveRoomName(roomName) === activeCall.canonicalRoomName ||
        roomName === activeCall.roomName
      );
    },
    [activeCall],
  );

  const value = useMemo<ActiveLiveCallContextValue>(
    () => ({
      activeCall,
      manualPiP,
      callbacksRef,
      startOrSyncCall,
      updateCallCallbacks,
      setManualPiP,
      endActiveCall,
      isRoomActive,
    }),
    [
      activeCall,
      manualPiP,
      startOrSyncCall,
      updateCallCallbacks,
      setManualPiP,
      endActiveCall,
      isRoomActive,
    ],
  );

  return (
    <ActiveLiveCallContext.Provider value={value}>
      {children}
    </ActiveLiveCallContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useActiveLiveCall = (): ActiveLiveCallContextValue => {
  const ctx = useContext(ActiveLiveCallContext);
  if (!ctx) {
    throw new Error("useActiveLiveCall must be used inside ActiveLiveCallProvider");
  }
  return ctx;
};
