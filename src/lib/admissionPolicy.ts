import type { AdmissionSession, Course, Organization } from "../types";

export interface EffectiveAdmissionState {
  isBasicEdu: boolean;
  isOpen: boolean;
  isExplicitlyClosed: boolean;
  isDeadlinePassed: boolean;
  isBeforeOpenDate: boolean;
  openDate?: string;
  deadline?: string;
  hasSessionStarted: boolean;
  sessionStartDate?: string;
  plannedSessionStartDate?: string;
  activeSession?: AdmissionSession;
}

export function getLocalTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Given a YYYY-MM-DD date string, returns the following calendar day (YYYY-MM-DD).
 * Used as the automatic session start date once admission closes on the deadline.
 */
export function getNextDayYmd(ymd?: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return "";
  const [y, m, d] = ymd.trim().split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + 1);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, "0");
  const nd = String(dt.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export function formatShortYmd(ymd?: string): string {
  if (!ymd) return "";
  const clean = ymd.includes("T") ? ymd.split("T")[0] : ymd;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  const parsed = Date.parse(ymd);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }
  return ymd;
}

export function isCourseBasicEducation(
  course?: Partial<Course> | null,
  org?: Partial<Organization> | null,
): boolean {
  if (org) {
    if (org.isDeleted) return false;
    if (org.orgType) return org.orgType === "basic";
  }
  if (!course) return false;
  if (
    course.basicClassId ||
    course.basicClassName ||
    course.basicTuitionBilling ||
    course.basicSessionId ||
    course.basicTermName
  ) {
    return true;
  }
  const activeSession = course.admissionSessions?.find(
    (s) => s.id === course.activeSessionId,
  ) || course.admissionSessions?.[0];
  return activeSession?.admissionPolicy === "fixed_session";
}

export function isSessionDeadlinePassed(deadline?: string): boolean {
  if (!deadline) return false;
  const clean = deadline.includes("T") ? deadline.split("T")[0] : deadline.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return getLocalTodayYmd() > clean;
}

export function getEffectiveCourseAdmissionState(
  course?: Course | null,
  org?: Partial<Organization> | null,
): EffectiveAdmissionState {
  const isBasicEdu = isCourseBasicEducation(course, org);
  if (!course) {
    return {
      isBasicEdu,
      isOpen: false,
      isExplicitlyClosed: true,
      isDeadlinePassed: false,
      isBeforeOpenDate: false,
      hasSessionStarted: false,
    };
  }

  const sessions = course.admissionSessions || [];
  const activeSession =
    sessions.find((s) => s.id === course.activeSessionId) || sessions[0];

  const todayYmd = getLocalTodayYmd();
  const openDate = activeSession?.admissionOpenDate;
  const deadline = activeSession?.applicationDeadline;

  const isBeforeOpenDate = Boolean(
    openDate && /^\d{4}-\d{2}-\d{2}$/.test(openDate) && todayYmd < openDate,
  );
  const isDeadlinePassed = isSessionDeadlinePassed(deadline);
  const isExplicitlyClosed =
    course.admissionStatus === "closed" || activeSession?.status === "closed";

  // Once the deadline has passed, admissions automatically close (no rolling admission)
  const isOpen = !isExplicitlyClosed && !isDeadlinePassed && !isBeforeOpenDate;

  // For Basic Education, a session starts once admission closes (either manually or at deadline)
  const hasSessionStarted = isBasicEdu
    ? isExplicitlyClosed || isDeadlinePassed
    : Boolean(activeSession?.sessionStartedAt || (activeSession?.startDate && todayYmd >= activeSession.startDate));

  const plannedSessionStartDate =
    (isBasicEdu && deadline ? getNextDayYmd(deadline) : undefined) ||
    activeSession?.startDate ||
    (deadline ? getNextDayYmd(deadline) : undefined);

  const sessionStartDate = hasSessionStarted
    ? (activeSession?.sessionStartedAt
        ? activeSession.sessionStartedAt.split("T")[0]
        : undefined) ||
      (deadline && isDeadlinePassed ? getNextDayYmd(deadline) : undefined) ||
      (activeSession?.closedAt ? activeSession.closedAt.split("T")[0] : undefined) ||
      activeSession?.startDate ||
      plannedSessionStartDate
    : plannedSessionStartDate;

  return {
    isBasicEdu,
    isOpen,
    isExplicitlyClosed,
    isDeadlinePassed,
    isBeforeOpenDate,
    openDate,
    deadline,
    hasSessionStarted,
    sessionStartDate,
    plannedSessionStartDate,
    activeSession,
  };
}
