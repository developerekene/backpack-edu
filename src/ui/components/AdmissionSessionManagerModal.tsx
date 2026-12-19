import React, { useState } from "react";
import { Course, AdmissionSession, EnrollmentRequest } from "../../types";
import { useAppContext } from "../../store/AppContext";
import { doesOrgMatchId } from "../../lib/orgPermissions";
import {
  formatShortYmd,
  getEffectiveCourseAdmissionState,
  getLocalTodayYmd,
  getNextDayYmd,
  isCourseBasicEducation,
  isSessionDeadlinePassed,
} from "../../lib/admissionPolicy";
import {
  X,
  Plus,
  Calendar,
  CheckCircle2,
  ToggleLeft,
  ToggleRight,
  Sparkles,
  Users,
  ShieldCheck,
  AlertCircle,
  PlayCircle,
} from "lucide-react";

interface AdmissionSessionManagerModalProps {
  course: Course;
  enrollmentRequests?: EnrollmentRequest[];
  onClose: () => void;
}

export const AdmissionSessionManagerModal: React.FC<
  AdmissionSessionManagerModalProps
> = ({ course, enrollmentRequests = [], onClose }) => {
  const {
    organizations,
    openCourseAdmission,
    closeCourseAdmission,
    createCourseAdmissionSession,
    updateCourseAdmissionSession,
  } = useAppContext();

  const courseOrg = organizations.find((o) => doesOrgMatchId(o, course.orgId));
  const isBasicEduCourse = isCourseBasicEducation(course, courseOrg);
  const schoolBasicSessions = courseOrg?.basicEducationConfig?.sessions || [];
  const effectiveState = getEffectiveCourseAdmissionState(course, courseOrg);

  const [isCreating, setIsCreating] = useState(false);
  const [sessionName, setSessionName] = useState("");
  const [academicYear, setAcademicYear] = useState(() => {
    const year = new Date().getFullYear();
    return `${year}/${year + 1}`;
  });
  const [admissionOpenDate, setAdmissionOpenDate] = useState("");
  const [startDate, setStartDate] = useState(() =>
    isBasicEduCourse ? "" : getLocalTodayYmd(),
  );
  const [applicationDeadline, setApplicationDeadline] = useState("");
  const [sessionNotes, setSessionNotes] = useState("");
  const [autoOpen, setAutoOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState("");
  const [formError, setFormError] = useState("");

  // Inline reopen deadline picker when reopening a Basic Education session with missing/past deadline
  const [reopenTargetSessionId, setReopenTargetSessionId] = useState<
    string | null
  >(null);
  const [reopenDeadline, setReopenDeadline] = useState("");

  const sessions = course.admissionSessions || [];
  const isOpen = effectiveState.isOpen;
  const activeSessionId = course.activeSessionId || sessions[0]?.id;
  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0];

  const todayYmd = getLocalTodayYmd();

  const handleToggleCurrentAdmission = async () => {
    setFormError("");
    if (isOpen) {
      setLoading(true);
      try {
        await closeCourseAdmission(course.id);
        setActionSuccessMsg(
          isBasicEduCourse
            ? "Admissions closed — this academic session has now started."
            : "Course admission has been closed.",
        );
        setTimeout(() => setActionSuccessMsg(""), 4000);
      } finally {
        setLoading(false);
      }
      return;
    }

    // For Basic Education, enforce a valid non-past close/deadline date before opening
    if (
      isBasicEduCourse &&
      (!activeSession?.applicationDeadline ||
        isSessionDeadlinePassed(activeSession.applicationDeadline))
    ) {
      if (activeSession) {
        setReopenTargetSessionId(activeSession.id);
        setReopenDeadline("");
      } else {
        setIsCreating(true);
      }
      setFormError(
        "Basic Education requires a valid admission close/deadline date (no rolling admission). Set a close date to open admissions.",
      );
      return;
    }

    setLoading(true);
    try {
      await openCourseAdmission(course.id, activeSession?.id);
      setActionSuccessMsg("Course admission has been opened for the session.");
      setTimeout(() => setActionSuccessMsg(""), 3500);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReopenWithDeadline = async (session: AdmissionSession) => {
    setFormError("");
    if (!reopenDeadline.trim()) {
      setFormError("Please choose an admission close/deadline date.");
      return;
    }
    if (reopenDeadline < todayYmd) {
      setFormError("Admission close/deadline date cannot be in the past.");
      return;
    }
    setLoading(true);
    try {
      await openCourseAdmission(course.id, session.id, {
        applicationDeadline: reopenDeadline,
        startDate: getNextDayYmd(reopenDeadline),
        admissionPolicy: "fixed_session",
      });
      setReopenTargetSessionId(null);
      setReopenDeadline("");
      setActionSuccessMsg(
        `Opened admission for "${session.name}" (closes ${formatShortYmd(reopenDeadline)}; session starts once admission closes).`,
      );
      setTimeout(() => setActionSuccessMsg(""), 4000);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!sessionName.trim()) {
      setFormError("Please enter a session name.");
      return;
    }

    if (isBasicEduCourse) {
      if (!applicationDeadline.trim()) {
        setFormError(
          "Basic Education sessions require an Admission Close / Deadline date (no rolling admissions). The session starts once admission closes.",
        );
        return;
      }
      if (autoOpen && applicationDeadline < todayYmd) {
        setFormError(
          "To open admissions immediately, the Admission Close / Deadline date must be today or in the future.",
        );
        return;
      }
      if (admissionOpenDate && admissionOpenDate > applicationDeadline) {
        setFormError(
          "Admission open date cannot be after the admission close/deadline date.",
        );
        return;
      }
    }

    const computedStartDate = isBasicEduCourse
      ? startDate && startDate >= getNextDayYmd(applicationDeadline)
        ? startDate
        : getNextDayYmd(applicationDeadline)
      : startDate || undefined;

    setLoading(true);
    try {
      await createCourseAdmissionSession(course.id, {
        name: sessionName.trim(),
        academicYear: academicYear.trim(),
        admissionOpenDate: admissionOpenDate || undefined,
        startDate: computedStartDate,
        applicationDeadline: applicationDeadline || undefined,
        admissionPolicy: isBasicEduCourse ? "fixed_session" : "rolling",
        notes: sessionNotes.trim() || undefined,
        autoOpen,
      });

      setIsCreating(false);
      setSessionName("");
      setAdmissionOpenDate("");
      setApplicationDeadline("");
      setStartDate(isBasicEduCourse ? "" : getLocalTodayYmd());
      setSessionNotes("");
      setActionSuccessMsg(
        autoOpen
          ? isBasicEduCourse
            ? `Opened fixed session "${sessionName.trim()}" — closes ${formatShortYmd(applicationDeadline)}, then session starts.`
            : `Created & opened admission for "${sessionName.trim()}"!`
          : `Created session "${sessionName.trim()}".`,
      );
      setTimeout(() => setActionSuccessMsg(""), 4000);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSessionStatus = async (session: AdmissionSession) => {
    setFormError("");
    const sessionExpired = isSessionDeadlinePassed(session.applicationDeadline);
    const isEffectivelyOpen = session.status === "open" && !sessionExpired;

    if (isEffectivelyOpen) {
      setLoading(true);
      try {
        const nowIso = new Date().toISOString();
        await updateCourseAdmissionSession(course.id, session.id, {
          status: "closed",
          closedAt: nowIso,
          sessionStartedAt: session.sessionStartedAt || nowIso,
          startDate: session.startDate || todayYmd,
        });
        if (course.activeSessionId === session.id) {
          await closeCourseAdmission(course.id);
        }
        setActionSuccessMsg(
          isBasicEduCourse
            ? `Closed admission for "${session.name}" — session has now started.`
            : `Closed admission for "${session.name}".`,
        );
        setTimeout(() => setActionSuccessMsg(""), 4000);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (
      isBasicEduCourse &&
      (!session.applicationDeadline || sessionExpired)
    ) {
      setReopenTargetSessionId(session.id);
      setReopenDeadline("");
      setFormError(
        `Set a new Admission Close / Deadline date to re-open "${session.name}" (rolling admission is disabled for Basic Education).`,
      );
      return;
    }

    setLoading(true);
    try {
      await openCourseAdmission(course.id, session.id);
      setActionSuccessMsg(
        `Opened and activated admission for "${session.name}".`,
      );
      setTimeout(() => setActionSuccessMsg(""), 3500);
    } finally {
      setLoading(false);
    }
  };

  const getSessionApplicantCount = (
    sessionId?: string,
    sessionNameVal?: string,
  ) => {
    return enrollmentRequests.filter(
      (r) =>
        r.courseId === course.id &&
        ((sessionId && r.sessionId === sessionId) ||
          (sessionNameVal && r.sessionName === sessionNameVal) ||
          (!r.sessionId && sessionId === activeSessionId)),
    ).length;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] shadow-2xl animate-in zoom-in-95 duration-200 my-6">
        {/* Header */}
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center space-x-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center border border-[#0078d4]/20">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                Admission Sessions &amp; Intakes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Manage enrolment periods, open or close intake sessions for{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {course.title}
                </span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {isBasicEduCourse && (
            <div className="p-4 rounded-2xl bg-[#0078d4]/8 dark:bg-[#0078d4]/15 border border-[#0078d4]/25 flex items-start gap-3">
              <Calendar className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <p className="font-bold text-slate-900 dark:text-white">
                  Basic Education Fixed-Session Policy (No Rolling Admission)
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Admissions open strictly per fixed school session (
                  {courseOrg?.basicEducationConfig?.sessionsPerYear || 1}{" "}
                  {(courseOrg?.basicEducationConfig?.sessionsPerYear || 1) === 1
                    ? "session"
                    : "sessions"}
                  /year configured). Every session requires an{" "}
                  <strong>Admission Close / Deadline</strong> date — once
                  admission closes, the academic session starts automatically.
                </p>
              </div>
            </div>
          )}

          {actionSuccessMsg && (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl text-xs font-semibold flex items-center animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 mr-2 text-emerald-500 shrink-0" />
              <span>{actionSuccessMsg}</span>
            </div>
          )}

          {formError && (
            <div className="p-3.5 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60 rounded-2xl text-xs font-semibold flex items-start gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Quick Admission State Master Card */}
          <div
            className={`p-5 rounded-2xl border transition-all ${
              isOpen
                ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60"
                : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                  <span
                    className={`w-3 h-3 rounded-full ${
                      isOpen ? "bg-emerald-500 animate-pulse" : "bg-red-500"
                    }`}
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Admission Status
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      isOpen
                        ? "bg-emerald-500 text-white shadow-sm"
                        : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                    }`}
                  >
                    {isOpen
                      ? "ADMISSIONS OPEN"
                      : effectiveState.isDeadlinePassed
                        ? "DEADLINE PASSED · CLOSED"
                        : effectiveState.isBeforeOpenDate
                          ? "SCHEDULED"
                          : "ADMISSIONS CLOSED"}
                  </span>
                  {isBasicEduCourse && effectiveState.hasSessionStarted && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20 inline-flex items-center gap-1">
                      <PlayCircle className="w-3 h-3" /> Session Started
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {isOpen
                    ? `Accepting Applications for ${
                        activeSession?.name ||
                        course.activeSessionName ||
                        "Current Session"
                      }`
                    : effectiveState.isBeforeOpenDate
                      ? `Admissions Open on ${formatShortYmd(effectiveState.openDate)}`
                      : isBasicEduCourse && effectiveState.hasSessionStarted
                        ? `${activeSession?.name || course.activeSessionName || "Session"} In Progress (Admissions Closed)`
                        : "Course Enrolments are Currently Closed"}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isOpen
                    ? effectiveState.deadline
                      ? isBasicEduCourse
                        ? `Closes strictly on ${formatShortYmd(effectiveState.deadline)}. Academic session starts ${formatShortYmd(effectiveState.plannedSessionStartDate)} once admission closes.`
                        : `Applications accepted until ${formatShortYmd(effectiveState.deadline)}.`
                      : "Students can browse, submit documents, and apply for this session."
                    : isBasicEduCourse
                      ? effectiveState.isDeadlinePassed && effectiveState.deadline
                        ? `Admission closed on ${formatShortYmd(effectiveState.deadline)} and the session has started. Launch a new session to open the next intake.`
                        : "Admissions are closed and the session has started. Launch a new fixed session with a close deadline for the next intake."
                      : "Students cannot submit new applications until you open or launch a new session."}
                </p>
              </div>

              <button
                onClick={handleToggleCurrentAdmission}
                disabled={loading}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center shrink-0 shadow-sm cursor-pointer ${
                  isOpen
                    ? "bg-red-600 hover:bg-red-500 text-white shadow-red-600/20"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20"
                }`}
              >
                {isOpen ? (
                  <>
                    <ToggleRight className="w-4 h-4 mr-1.5" />
                    {isBasicEduCourse
                      ? "Close & Start Session"
                      : "Close Admission Now"}
                  </>
                ) : (
                  <>
                    <ToggleLeft className="w-4 h-4 mr-1.5" /> Open Admission
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Create New Session Form or Button */}
          {!isCreating ? (
            <div className="flex items-center justify-between pt-2 gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Admission Sessions &amp; Intake Batches
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBasicEduCourse
                    ? "Launch each fixed academic session with its required admission close date."
                    : "Create distinct intake sessions so rejected applicants can reapply in subsequent batches."}
                </p>
              </div>
              <button
                onClick={() => {
                  setFormError("");
                  setIsCreating(true);
                }}
                className="px-3.5 py-2 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition flex items-center shadow-sm shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> New Session
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleCreateSession}
              className="p-5 bg-[#0078d4]/5 dark:bg-[#0078d4]/10 border border-[#0078d4]/25 rounded-2xl space-y-4 animate-in fade-in"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#0078d4]/20">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center">
                  <Sparkles className="w-4 h-4 mr-1.5 text-[#0078d4] dark:text-[#04a4ec]" />
                  Launch Next Admission Session
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setFormError("");
                  }}
                  className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              {/* Quick-fill from school Basic Education configured sessions */}
              {isBasicEduCourse && schoolBasicSessions.length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Load from School Session Schedule
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {schoolBasicSessions.map((bs) => (
                      <button
                        key={bs.id}
                        type="button"
                        onClick={() => {
                          setSessionName(bs.name);
                          if (bs.admissionOpenDate) {
                            setAdmissionOpenDate(bs.admissionOpenDate);
                          }
                          if (bs.admissionDeadline) {
                            setApplicationDeadline(bs.admissionDeadline);
                            setStartDate(
                              bs.sessionStartDate ||
                                getNextDayYmd(bs.admissionDeadline),
                            );
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-[11px] font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                      >
                        {bs.name}
                        {bs.admissionDeadline
                          ? ` (Closes ${bs.admissionDeadline})`
                          : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Session / Intake Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={sessionName}
                    onChange={(e) => setSessionName(e.target.value)}
                    placeholder="e.g. 2026/2027 Session, Sept 2026 Intake"
                    className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Academic Year / Period
                  </label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    placeholder="e.g. 2026/2027"
                    className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBasicEduCourse ? (
                      <>
                        Admission Close / Deadline{" "}
                        <span className="text-red-500">*</span>
                      </>
                    ) : (
                      "Application Deadline (Optional)"
                    )}
                  </label>
                  <input
                    type="date"
                    required={isBasicEduCourse}
                    min={isBasicEduCourse && autoOpen ? todayYmd : undefined}
                    value={applicationDeadline}
                    onChange={(e) => {
                      const val = e.target.value;
                      setApplicationDeadline(val);
                      if (isBasicEduCourse && val) {
                        setStartDate(getNextDayYmd(val));
                      }
                    }}
                    className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                  />
                  {isBasicEduCourse && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Required — admissions close on this date (no rolling admission).
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBasicEduCourse
                      ? "Session Starts (After Admission Closes)"
                      : "Start Date"}
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    min={
                      isBasicEduCourse && applicationDeadline
                        ? getNextDayYmd(applicationDeadline)
                        : undefined
                    }
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                  />
                  {isBasicEduCourse && (
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      Starts automatically once admission closes.
                    </p>
                  )}
                </div>

                {isBasicEduCourse && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Admission Open Date (Optional — leave blank to open immediately)
                    </label>
                    <input
                      type="date"
                      max={applicationDeadline || undefined}
                      value={admissionOpenDate}
                      onChange={(e) => setAdmissionOpenDate(e.target.value)}
                      className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Session Notes / Special Instructions (Optional)
                </label>
                <input
                  type="text"
                  value={sessionNotes}
                  onChange={(e) => setSessionNotes(e.target.value)}
                  placeholder="e.g. Priority review for early applicants; all documents required"
                  className="w-full px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="autoOpenSession"
                  checked={autoOpen}
                  onChange={(e) => setAutoOpen(e.target.checked)}
                  className="rounded border-slate-300 text-[#0078d4] focus:ring-[#0078d4] h-4 w-4"
                />
                <label
                  htmlFor="autoOpenSession"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300 select-none cursor-pointer"
                >
                  Immediately open admissions for this new session (closes any previous active intake)
                </label>
              </div>

              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setFormError("");
                  }}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    loading ||
                    !sessionName.trim() ||
                    (isBasicEduCourse && !applicationDeadline.trim())
                  }
                  className="px-5 py-2 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                >
                  {loading ? "Creating..." : "Create & Save Session"}
                </button>
              </div>
            </form>
          )}

          {/* Session List */}
          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="p-6 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No individual admission sessions logged yet. Launch a session
                  to schedule admissions and intake deadlines.
                </p>
                <button
                  onClick={() => setIsCreating(true)}
                  className="px-4 py-1.5 bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] rounded-xl text-xs font-bold border border-[#0078d4]/25 cursor-pointer"
                >
                  + Add First Session
                </button>
              </div>
            ) : (
              sessions.map((session) => {
                const expired = isSessionDeadlinePassed(
                  session.applicationDeadline,
                );
                const isSessionOpen = session.status === "open" && !expired;
                const isActive = course.activeSessionId === session.id;
                const count = getSessionApplicantCount(
                  session.id,
                  session.name,
                );
                const isReopeningThis = reopenTargetSessionId === session.id;
                const sessionStarted =
                  isBasicEduCourse && (!isSessionOpen || expired);

                return (
                  <div
                    key={session.id}
                    className={`p-4 rounded-2xl border transition space-y-3 ${
                      isActive && isSessionOpen
                        ? "bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60"
                        : isSessionOpen
                          ? "bg-slate-50 dark:bg-slate-800/80 border-[#0078d4]/30"
                          : "bg-slate-50/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 opacity-95"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                          <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                            {session.name}
                          </h4>
                          {isActive && (
                            <span className="px-2 py-0.5 bg-[#0078d4] text-white rounded-md text-[10px] font-bold">
                              Current Active Intake
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isSessionOpen
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {isSessionOpen
                              ? "OPEN"
                              : expired
                                ? "DEADLINE PASSED"
                                : "CLOSED"}
                          </span>
                          {sessionStarted && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]">
                              Session Started
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center space-x-3 flex-wrap gap-y-1">
                          {session.applicationDeadline ? (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              Admission Closes:{" "}
                              {formatShortYmd(session.applicationDeadline)}
                            </span>
                          ) : isBasicEduCourse ? (
                            <span className="text-red-500 font-semibold">
                              Close deadline not set
                            </span>
                          ) : null}
                          {(session.startDate ||
                            (isBasicEduCourse &&
                              session.applicationDeadline)) && (
                            <span>
                              {sessionStarted ? "Session Started:" : "Session Starts:"}{" "}
                              {formatShortYmd(
                                session.startDate ||
                                  getNextDayYmd(session.applicationDeadline),
                              )}
                            </span>
                          )}
                          {session.closedAt && (
                            <span>
                              Closed on: {formatShortYmd(session.closedAt)}
                            </span>
                          )}
                          <span className="font-semibold text-[#0078d4] dark:text-[#04a4ec] flex items-center">
                            <Users className="w-3 h-3 mr-1" /> {count} Applicants
                          </span>
                        </div>

                        {session.notes && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 italic">
                            &ldquo;{session.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        <button
                          onClick={() => handleToggleSessionStatus(session)}
                          disabled={loading}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center cursor-pointer ${
                            isSessionOpen
                              ? "bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 border border-red-200 dark:border-red-800"
                              : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800"
                          }`}
                        >
                          {isSessionOpen
                            ? isBasicEduCourse
                              ? "Close & Start Session"
                              : "Close Session"
                            : "Re-open & Activate"}
                        </button>
                      </div>
                    </div>

                    {/* Inline deadline setter when re-opening a Basic Education session */}
                    {isReopeningThis && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-end gap-2.5">
                        <div className="flex-1">
                          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                            New Admission Close / Deadline Date *
                          </label>
                          <input
                            type="date"
                            min={todayYmd}
                            value={reopenDeadline}
                            onChange={(e) => setReopenDeadline(e.target.value)}
                            className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setReopenTargetSessionId(null);
                              setFormError("");
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={loading || !reopenDeadline}
                            onClick={() =>
                              handleConfirmReopenWithDeadline(session)
                            }
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            Set Deadline &amp; Open
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Information box on Reapplication Policy */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 rounded-2xl space-y-1.5">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center">
              <ShieldCheck className="w-4 h-4 mr-1.5 text-[#0078d4] dark:text-[#04a4ec]" />
              {isBasicEduCourse
                ? "Fixed-Session & Reapplication Policy"
                : "Student Reapplication Rules"}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isBasicEduCourse
                ? "Basic Education classes do not accept rolling admissions. Applications close strictly on the session deadline so all admitted students start the session together. Declined applicants can reapply when the next fixed session opens."
                : "When students are declined in one admission session, Backpack allows them to reapply in the next open session. Closing an old session and launching a new one gives past applicants a fresh opportunity to submit updated qualifications and statements."}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-white rounded-xl text-xs font-bold transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
