import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import {
  getShortLiveCode,
  normalizeLiveRoomName,
  resolveShortLiveCode,
} from "../../lib/liveClass";
import { Loader2, Sparkles, AlertTriangle, RefreshCw } from "lucide-react";

interface ShortLiveRedirectPageProps {
  mode: "speaker" | "attendee";
}

/**
 * Expands a shortened guest speaker link (`/g/:shortCode`) or short join link (`/j/:shortCode`)
 * into the full-length classroom or event URL.
 * Waits for Firestore hydration so invite links resolve to the exact live session
 * and NEVER sends participants into a fabricated fallback room.
 */
export const ShortLiveRedirectPage: React.FC<ShortLiveRedirectPageProps> = ({
  mode,
}) => {
  const { shortCode } = useParams<{ shortCode: string }>();
  const navigate = useNavigate();
  const { courses, scheduleEvents, isLoadingApp, refreshData } = useAppContext();
  const { events: appEvents } = useEventContext();

  const [retryNonce, setRetryNonce] = useState(0);
  const currentAttemptKey = `${shortCode || ""}:${retryNonce}`;
  const [timedOutKey, setTimedOutKey] = useState<string | null>(null);
  const [notFoundKey, setNotFoundKey] = useState<string | null>(null);
  const hydrationTimedOut = timedOutKey === currentAttemptKey;
  const notFoundError = notFoundKey === currentAttemptKey;
  const refreshedOnceRef = useRef(false);

  useEffect(() => {
    if (!refreshedOnceRef.current || retryNonce > 0) {
      refreshedOnceRef.current = true;
      refreshData().catch(() => {});
    }
    const timer = setTimeout(() => setTimedOutKey(currentAttemptKey), 6000);
    return () => clearTimeout(timer);
  }, [currentAttemptKey, retryNonce, refreshData]);

  useEffect(() => {
    let isSubscribed = true;

    async function expandShortUrl() {
      const cleanCode = (shortCode || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

      if (!cleanCode) {
        setNotFoundKey(currentAttemptKey);
        return;
      }

      // 1. Check loaded EventContext events (Public & Private events, Webinars, Summits, Go Live)
      const matchedAppEvent = appEvents.find(
        (evt) =>
          getShortLiveCode(evt.roomName || `evt-${evt.id}`, evt.courseId) === cleanCode ||
          getShortLiveCode(evt.roomName || `evt-${evt.id}`) === cleanCode ||
          getShortLiveCode(`evt-${evt.id}`, evt.courseId) === cleanCode ||
          getShortLiveCode(`evt-${evt.id}`) === cleanCode ||
          getShortLiveCode(evt.id) === cleanCode,
      );
      if (matchedAppEvent) {
        const cleanRoom = normalizeLiveRoomName(
          matchedAppEvent.roomName || `evt-${matchedAppEvent.id}`,
        );
        const params = new URLSearchParams();
        if (mode === "speaker") params.set("role", "speaker");
        params.set("eventId", matchedAppEvent.id);
        if (matchedAppEvent.courseId) params.set("courseId", matchedAppEvent.courseId);
        navigate(`/live/${cleanRoom}?${params.toString()}`, { replace: true });
        return;
      }

      // 2. Check loaded scheduleEvents for course sessions
      const matchedScheduleEvent = scheduleEvents.find(
        (e) =>
          getShortLiveCode(e.meetingUrl, e.courseId) === cleanCode ||
          (e.meetingUrl && getShortLiveCode(e.meetingUrl) === cleanCode) ||
          (e.courseId && getShortLiveCode(undefined, e.courseId) === cleanCode),
      );
      if (matchedScheduleEvent) {
        const cleanRoom = normalizeLiveRoomName(
          matchedScheduleEvent.meetingUrl,
          matchedScheduleEvent.courseId,
        );
        const params = new URLSearchParams();
        if (mode === "speaker") params.set("role", "speaker");
        if (matchedScheduleEvent.courseId) {
          params.set("courseId", matchedScheduleEvent.courseId);
        }
        const q = params.toString();
        navigate(`/live/${cleanRoom}${q ? `?${q}` : ""}`, { replace: true });
        return;
      }

      // 3. Try resolving via cache, server registry (JSON only), loaded courses, or loaded events
      const resolvedPath = await resolveShortLiveCode(cleanCode, mode, courses, appEvents);
      if (!isSubscribed) return;

      if (resolvedPath) {
        navigate(resolvedPath, { replace: true });
        return;
      }

      // 4. Wait until Firestore hydration completes before declaring the link unresolved
      const stillHydrating =
        !hydrationTimedOut &&
        (isLoadingApp || (appEvents.length === 0 && courses.length === 0));
      if (stillHydrating) {
        return;
      }

      // Never fabricate a fallback room URL; prompt user to retry or return to events
      setNotFoundKey(currentAttemptKey);
    }

    void expandShortUrl();

    return () => {
      isSubscribed = false;
    };
  }, [
    shortCode,
    currentAttemptKey,
    mode,
    courses,
    scheduleEvents,
    appEvents,
    isLoadingApp,
    hydrationTimedOut,
    navigate,
  ]);

  const prefix = mode === "speaker" ? "/g/" : "/j/";

  if (notFoundError) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-white">
            Unable to Open Invite Link
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            We could not resolve invite link{" "}
            <span className="font-mono text-amber-300 font-bold">
              {prefix}
              {shortCode}
            </span>
            . Check your connection and retry, or ask the organizer for a fresh link.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            <Link
              to="/"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/30 text-purple-400 flex items-center justify-center mx-auto">
          <Sparkles className="w-7 h-7 animate-pulse" />
        </div>
        <h2 className="text-lg font-bold text-white">
          Opening Invite Link...
        </h2>
        <p className="text-xs text-slate-400 leading-relaxed">
          Resolving invite link{" "}
          <span className="font-mono text-purple-300 font-bold">
            {prefix}
            {shortCode}
          </span>
          ...
        </p>
        <div className="flex justify-center pt-2">
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
        </div>
      </div>
    </div>
  );
};

