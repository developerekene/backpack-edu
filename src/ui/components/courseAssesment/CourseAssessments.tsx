import React from "react";
import { useAppContext } from "../../../store/AppContext";
import { useAuth } from "../../../store/AuthContext";
import { isHigherEducationOrg } from "../../../lib/academicSetup";
import { doesOrgMatchId } from "../../../lib/orgPermissions";
import { CreateAssessmentForm } from "./Createassessmentform";
import { StudentTranscriptView } from "./Studenttranscriptview";
import { ManageAssessmentsList } from "./ManageAssessmentList";

export const CourseAssessments = ({
  courseId,
  isStudent,
}: {
  courseId: string;
  isStudent: boolean;
}) => {
  const {
    assessments,
    submissions,
    addAssessment,
    addSubmission,
    updateSubmissionScore,
    updateCourse,
    orgMembers,
    courses,
    organizations,
    attendanceRecords,
  } = useAppContext();
  const { currentUser } = useAuth();
  const [savingGate, setSavingGate] = React.useState(false);

  const courseAssessments = assessments.filter((a) => a.courseId === courseId);
  const courseSubmissions = submissions.filter((s) => s.courseId === courseId);

  // orgMembers from context is a platform-wide list (every organization's
  // members, loaded across all backpack docs). Never hand that raw list to
  // the assessment form/list -- scope it down to students belonging to the
  // organization that owns this course.
  const normalizeOrgId = (id?: string) =>
    id?.startsWith("org_") ? id.slice(4) : id;
  const course = courses.find((c) => c.id === courseId);
  const courseOrgId = normalizeOrgId(course?.orgId);
  const courseOrg = course?.orgId
    ? organizations.find((o) => doesOrgMatchId(o, course.orgId))
    : undefined;
  const isHigherEdCourse = isHigherEducationOrg(courseOrg);
  const matchedCatalogCourse = (() => {
    if (!isHigherEdCourse || !courseOrg?.higherEducationConfig || !course) {
      return undefined;
    }
    for (const fac of courseOrg.higherEducationConfig.faculties || []) {
      for (const dept of fac.departments || []) {
        for (const prog of dept.programs || []) {
          const found = (prog.courses || []).find(
            (cc) =>
              (course.higherCatalogCourseId &&
                cc.id === course.higherCatalogCourseId) ||
              (course.higherCourseCode &&
                cc.code.trim().toUpperCase() ===
                  course.higherCourseCode.trim().toUpperCase()),
          );
          if (found) return found;
        }
      }
    }
    return undefined;
  })();

  const perCourseGateEnabled =
    course?.examAttendanceGateEnabled !== undefined
      ? Boolean(course.examAttendanceGateEnabled)
      : Boolean(matchedCatalogCourse?.examAttendanceGateEnabled);
  const perCourseRequiredPercent =
    course?.minAttendanceForExamPercent ??
    matchedCatalogCourse?.minAttendanceForExamPercent ??
    75;

  const orgStudentsRaw = orgMembers.filter(
    (m) =>
      m.role === "student" &&
      courseOrgId !== undefined &&
      normalizeOrgId(m.orgId) === courseOrgId,
  );
  // Multiple invite/membership records can exist for the same person (e.g.
  // separate invites per course). Collapse to one row per person so they
  // don't show up twice in the assigned-students list.
  const seenIdentities = new Set<string>();
  const orgStudents = orgStudentsRaw.filter((m) => {
    const identity = (m.email || m.name || m.id || "").toLowerCase();
    if (seenIdentities.has(identity)) return false;
    seenIdentities.add(identity);
    return true;
  });

  // Higher Education Per-Course Exam Attendance Gate calculation
  const examAttendanceGate = (() => {
    if (
      !isStudent ||
      !currentUser ||
      !isHigherEdCourse ||
      !perCourseGateEnabled
    ) {
      return null;
    }
    const requiredPercent = perCourseRequiredPercent;
    const courseSessions = attendanceRecords.filter(
      (r) => r.courseId === courseId,
    );
    const totalSessions = courseSessions.length;
    const userId = currentUser.id;
    const userEmailLower = (currentUser.email || "").trim().toLowerCase();
    const attendedSessions = courseSessions.filter((rec) =>
      (rec.entries || []).some((entry) => {
        const matchesUser =
          (userId && entry.userId === userId) ||
          (userEmailLower &&
            (entry.userEmail || "").trim().toLowerCase() === userEmailLower);
        if (!matchesUser) return false;
        return (
          entry.status === "present" ||
          entry.status === "late" ||
          entry.status === "excused"
        );
      }),
    ).length;
    const attendancePercent =
      totalSessions > 0
        ? Math.round((attendedSessions / totalSessions) * 100)
        : 100;
    return {
      enabled: true,
      blocked: totalSessions > 0 && attendancePercent < requiredPercent,
      attendancePercent,
      requiredPercent,
      attendedSessions,
      totalSessions,
    };
  })();

  const handleUpdateCourseAttendanceGate = async (
    nextEnabled: boolean,
    nextPercent: number,
  ) => {
    if (!course) return;
    setSavingGate(true);
    try {
      await updateCourse(course.id, {
        examAttendanceGateEnabled: nextEnabled,
        minAttendanceForExamPercent: Math.max(1, Math.min(100, nextPercent)),
      });
    } finally {
      setSavingGate(false);
    }
  };

  if (isStudent) {
    return (
      <StudentTranscriptView
        courseId={courseId}
        courseAssessments={courseAssessments}
        courseSubmissions={courseSubmissions}
        currentUserId={currentUser?.id}
        currentUserName={currentUser?.name}
        addSubmission={addSubmission}
        examAttendanceGate={examAttendanceGate}
      />
    );
  }

  return (
    <div className="space-y-8">
      {isHigherEdCourse && course && (
        <div className="rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={perCourseGateEnabled}
              disabled={savingGate}
              onClick={() =>
                void handleUpdateCourseAttendanceGate(
                  !perCourseGateEnabled,
                  perCourseRequiredPercent,
                )
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer mt-0.5 disabled:opacity-60 ${
                perCourseGateEnabled
                  ? "bg-[#0078d4]"
                  : "bg-slate-300 dark:bg-slate-600"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  perCourseGateEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
            <div>
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                Gate Exams by Attendance (This Course)
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Require students in this course to reach a minimum attendance
                percentage before unlocking exam assessments.
              </p>
            </div>
          </div>

          {perCourseGateEnabled && (
            <div className="flex items-center gap-2 shrink-0">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                Min Attendance (%)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                disabled={savingGate}
                value={perCourseRequiredPercent}
                onChange={(e) =>
                  void handleUpdateCourseAttendanceGate(
                    true,
                    Math.max(1, Math.min(100, Number(e.target.value) || 75)),
                  )
                }
                className="w-20 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums text-center"
              />
            </div>
          )}
        </div>
      )}
      <CreateAssessmentForm
        courseId={courseId}
        orgMembers={orgStudents}
        instructorDefaultName={currentUser?.name}
        addAssessment={addAssessment}
      />
      <ManageAssessmentsList
        courseAssessments={courseAssessments}
        courseSubmissions={courseSubmissions}
        orgMembers={orgMembers}
        updateSubmissionScore={updateSubmissionScore}
        addSubmission={addSubmission}
        addAssessment={addAssessment}
        instructorDefaultName={currentUser?.name}
      />
    </div>
  );
};
