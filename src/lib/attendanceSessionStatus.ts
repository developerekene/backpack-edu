import type { AttendanceRecord } from "../types";

export interface ResolvedAttendanceSessionState {
  isLive: boolean;
  effectiveStatus: "live" | "ended";
  resolvedEndTime?: string;
  resolvedEndMs?: number;
}

const formatTimeMs = (ms: number): string =>
  new Date(ms).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

const getLocalTodayYmd = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/**
 * Resolves whether an attendance session is genuinely still live or has ended,
 * and computes a reliable end time for ended sessions even when legacy records
 * were not explicitly finalized with `endTime` / `sessionStatus: "ended"`.
 */
export function resolveAttendanceSessionState(
  rec: AttendanceRecord,
  opts?: {
    /** Pass false when the parent event/course live room is known to have ended. */
    isRoomCurrentlyLive?: boolean;
    /** True if a newer attendance session exists after this one for the same room/course/event. */
    hasNewerSession?: boolean;
    /** Optional parent event/session ended ISO timestamp fallback. */
    fallbackEndIso?: string;
  },
): ResolvedAttendanceSessionState {
  const entries = rec.entries || [];

  // Derive the latest recorded check-out timestamp across entries & instructor engagement
  let latestCheckOutMs: number | undefined = rec.endMs;
  let latestCheckOutTime: string | undefined = rec.endTime;

  for (const entry of entries) {
    if (entry.checkOutMs && (!latestCheckOutMs || entry.checkOutMs > latestCheckOutMs)) {
      latestCheckOutMs = entry.checkOutMs;
      latestCheckOutTime = entry.checkOutTime || formatTimeMs(entry.checkOutMs);
    } else if (!latestCheckOutTime && entry.checkOutTime) {
      latestCheckOutTime = entry.checkOutTime;
    }
    for (const mv of entry.movements || []) {
      if (mv.action === "out" && mv.timestampMs) {
        if (!latestCheckOutMs || mv.timestampMs > latestCheckOutMs) {
          latestCheckOutMs = mv.timestampMs;
          latestCheckOutTime = mv.time || formatTimeMs(mv.timestampMs);
        }
      }
    }
  }

  if (rec.instructorEngagement?.checkOutMs) {
    if (!latestCheckOutMs || rec.instructorEngagement.checkOutMs > latestCheckOutMs) {
      latestCheckOutMs = rec.instructorEngagement.checkOutMs;
      latestCheckOutTime =
        rec.instructorEngagement.checkOutTime ||
        formatTimeMs(rec.instructorEngagement.checkOutMs);
    }
  } else if (!latestCheckOutTime && rec.instructorEngagement?.checkOutTime) {
    latestCheckOutTime = rec.instructorEngagement.checkOutTime;
  }

  const anyEntryActive = entries.some(
    (e) => e.activeInClass === true && !e.checkOutTime,
  );
  const instructorActive = Boolean(
    rec.instructorEngagement?.activeInClass === true &&
      !rec.instructorEngagement?.checkOutTime,
  );

  const todayYmd = getLocalTodayYmd();
  const isPastDate = Boolean(rec.date && rec.date < todayYmd);

  const nowMs = Date.now();
  const updatedMs = rec.updatedAt ? Date.parse(rec.updatedAt) : NaN;
  const startMs = rec.startMs || (Number.isFinite(updatedMs) ? updatedMs : undefined);
  // A live call record untouched for > 6 hours (or started > 12h ago) is stale/ended
  const isStaleOnlineSession =
    rec.mode === "online" &&
    ((Number.isFinite(updatedMs) && nowMs - updatedMs > 6 * 60 * 60 * 1000) ||
      (Boolean(startMs) && nowMs - (startMs as number) > 12 * 60 * 60 * 1000));

  const explicitlyEnded =
    rec.sessionStatus === "ended" ||
    Boolean(rec.endTime) ||
    Boolean(rec.endMs);

  const allParticipantsCheckedOut =
    entries.length > 0 && !anyEntryActive && !instructorActive;

  const isLive =
    rec.sessionStatus === "live" &&
    !explicitlyEnded &&
    !isPastDate &&
    !opts?.hasNewerSession &&
    !(rec.mode === "online" && opts?.isRoomCurrentlyLive === false) &&
    !allParticipantsCheckedOut &&
    !isStaleOnlineSession;

  if (isLive) {
    return {
      isLive: true,
      effectiveStatus: "live",
      resolvedEndTime: undefined,
      resolvedEndMs: undefined,
    };
  }

  // Compute reliable end time for ended sessions
  let resolvedEndMs = latestCheckOutMs;
  let resolvedEndTime = latestCheckOutTime;

  if (!resolvedEndTime && resolvedEndMs) {
    resolvedEndTime = formatTimeMs(resolvedEndMs);
  }
  if (!resolvedEndTime && opts?.fallbackEndIso) {
    const fbMs = Date.parse(opts.fallbackEndIso);
    if (Number.isFinite(fbMs)) {
      resolvedEndMs = fbMs;
      resolvedEndTime = formatTimeMs(fbMs);
    }
  }
  if (!resolvedEndTime && Number.isFinite(updatedMs)) {
    resolvedEndMs = updatedMs;
    resolvedEndTime = formatTimeMs(updatedMs);
  }
  if (!resolvedEndTime && rec.startMs && rec.avgEngagementMinutes) {
    const estimatedEnd = rec.startMs + Math.max(1, rec.avgEngagementMinutes) * 60000;
    resolvedEndMs = estimatedEnd;
    resolvedEndTime = formatTimeMs(estimatedEnd);
  }

  return {
    isLive: false,
    effectiveStatus: "ended",
    resolvedEndTime,
    resolvedEndMs,
  };
}
