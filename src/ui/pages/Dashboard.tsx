import { useState } from "react";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import { getQualificationTypeLabel } from "../../lib/qualifications";
import { authFetch } from "../../lib/authFetch";
import {
  CheckCircle,
  XCircle,
  Clock,
  BookOpen,
  TrendingUp,
  Award,
  PlayCircle,
  Eye,
  CreditCard,
  Ban,
  AlertTriangle,
  RotateCcw,
  DoorOpen,
  DoorClosed,
  Settings2,
  Mail,
  UserCheck,
  Paperclip,
  Trash2,
  Building2,
  Accessibility,
  Timer,
  Video,
  Briefcase,
  ArrowRight,
  Banknote,
  Users,
  Send,
  Copy,
  Check,
  ShieldCheck,
  FileSpreadsheet,
  GraduationCap,
} from "lucide-react";
import { AnalyticsOverview } from "../components/AnalyticsOverview";
import {
  StudentReviewModal,
  type BasicApprovalPlacement,
  type AlternateProgramSuggestion,
} from "../components/StudentReviewModal";
import { CoursePaymentModal } from "../components/CoursePaymentModal";
import { CourseJoinModal } from "../components/CourseJoinModal";
import { AdmissionSessionManagerModal } from "../components/AdmissionSessionManagerModal";
import { TeacherDutyModal } from "../components/TeacherDutyModal";
import { EnrollmentModal } from "../components/EnrollmentModal";
import { KnowledgeCityBanner } from "../components/instructor/KnowledgeCityBanner";
import { SuperAdmin } from "./SuperAdmin";
import { EnrollmentRequest, Course, OrgMember } from "../../types";
import { Link } from "react-router-dom";
import { AssessmentsOverview } from "../components/courseAssesment/AssessmentOverview";
import { generateId } from "../../lib/id";
import { getCourseApprovalStatus, isCourseApproved } from "../../lib/approval";
import { DomainVerificationCard } from "../components/DomainVerificationCard";
import { StaffManagement } from "../components/StaffManagement";
import {
  doesOrgMatchId,
  getOrgIdVariants,
  getUserAdminOrgs,
  getUserAdminTitleForOrg,
  isOrgMemberAdmin,
} from "../../lib/orgPermissions";
import {
  isAcademicSetupComplete,
  requiresAcademicSetup,
} from "../../lib/academicSetup";
import { assignStudentToBasicClassArmInConfig } from "../../lib/basicEnrollment";
import {
  assignStudentToHigherProgramInConfig,
  evaluateStudentHigherProgramAccess,
  findHigherProgramContext,
} from "../../lib/higherEnrollment";
import {
  AcademicContextSelectorBar,
  AcademicSetupDashboardReminder,
  AcademicSetupRequiredPrompt,
  type BasicAcademicSelection,
  type HigherAcademicSelection,
} from "../components/AcademicSetupGateAndBar";
import { SchoolOnboardingChecklist } from "../components/SchoolOnboardingChecklist";
import { PerformanceTelemetryPanel } from "../components/PerformanceTelemetryPanel";
import {
  buildCourseClassTelemetry,
  buildCourseStudentTelemetry,
} from "../../lib/performanceTelemetry";

const Dashboard = () => {
  const {
    enrollmentRequests,
    updateEnrollmentRequest,
    cancelEnrollmentRequest,
    addEnrollmentRequest,
    openCourseAdmission,
    closeCourseAdmission,
    deleteCourse,
    courses,
    userProgress,
    orgMembers,
    organizations,
    updateOrganization,
    deleteOrgMember,
    assessments,
    submissions,
    attendanceRecords,
    teacherDutyRecords,
    allUsers,
    payrollSplitGroups,
    payrollDisbursements,
  } = useAppContext();

  const handleApproveEnrollmentRequest = async (
    req: EnrollmentRequest,
    basicPlacement?: BasicApprovalPlacement,
  ) => {
    const reqCourse = courses.find((c) => c.id === req.courseId);
    const reqOrg = organizations.find((o) =>
      doesOrgMatchId(o, req.orgId || reqCourse?.orgId || ""),
    );
    const isBasicReq = reqOrg?.orgType === "basic";
    const isHigherReq = reqOrg?.orgType === "higher";
    const resolvedClassId =
      basicPlacement?.basicClassId || req.basicClassId || reqCourse?.basicClassId;
    const resolvedClassName =
      basicPlacement?.basicClassName ||
      req.basicClassName ||
      reqCourse?.basicClassName;
    const resolvedArmId =
      basicPlacement?.basicArmId || req.basicArmId || reqCourse?.basicArmId;
    const resolvedArmName =
      basicPlacement?.basicArmName || req.basicArmName || reqCourse?.basicArmName;

    const resolvedHigherCtx = isHigherReq
      ? findHigherProgramContext(
          reqOrg?.higherEducationConfig,
          req.higherProgramId || reqCourse?.higherProgramId,
          req.higherProgramName || reqCourse?.higherProgramName,
        )
      : undefined;
    const resolvedHigherProgramId =
      resolvedHigherCtx?.program.id || req.higherProgramId || reqCourse?.higherProgramId;
    const resolvedHigherProgramName =
      resolvedHigherCtx?.displayTitle || req.higherProgramName || reqCourse?.higherProgramName;
    const resolvedHigherFacultyId =
      resolvedHigherCtx?.faculty.id || req.higherFacultyId || reqCourse?.higherFacultyId;
    const resolvedHigherFacultyName =
      resolvedHigherCtx?.faculty.name || req.higherFacultyName || reqCourse?.higherFacultyName;
    const resolvedHigherDeptId =
      resolvedHigherCtx?.department.id || req.higherDepartmentId || reqCourse?.higherDepartmentId;
    const resolvedHigherDeptName =
      resolvedHigherCtx?.department.name || req.higherDepartmentName || reqCourse?.higherDepartmentName;

    await updateEnrollmentRequest(
      req.id,
      "approved",
      undefined,
      undefined,
      isBasicReq
        ? {
            ...(resolvedClassId ? { basicClassId: resolvedClassId } : {}),
            ...(resolvedClassName ? { basicClassName: resolvedClassName } : {}),
            ...(resolvedArmId ? { basicArmId: resolvedArmId } : {}),
            ...(resolvedArmName ? { basicArmName: resolvedArmName } : {}),
          }
        : isHigherReq
          ? {
              ...(resolvedHigherFacultyId ? { higherFacultyId: resolvedHigherFacultyId } : {}),
              ...(resolvedHigherFacultyName ? { higherFacultyName: resolvedHigherFacultyName } : {}),
              ...(resolvedHigherDeptId ? { higherDepartmentId: resolvedHigherDeptId } : {}),
              ...(resolvedHigherDeptName ? { higherDepartmentName: resolvedHigherDeptName } : {}),
              ...(resolvedHigherProgramId ? { higherProgramId: resolvedHigherProgramId } : {}),
              ...(resolvedHigherProgramName ? { higherProgramName: resolvedHigherProgramName } : {}),
              ...(resolvedHigherCtx?.program.degreeAward
                ? { higherDegreeAward: resolvedHigherCtx.program.degreeAward }
                : {}),
            }
          : undefined,
    );

    if (
      isBasicReq &&
      reqOrg?.basicEducationConfig &&
      resolvedClassId &&
      resolvedArmId &&
      updateOrganization
    ) {
      const updatedCfg = assignStudentToBasicClassArmInConfig(
        reqOrg.basicEducationConfig,
        {
          classId: resolvedClassId,
          armId: resolvedArmId,
          student: {
            id: req.userId,
            name: req.userName || req.userEmail || "Student",
            email: req.userEmail,
            feeCleared:
              req.paymentStatus === "paid" ||
              Boolean(req.feeWaived) ||
              Boolean(req.isSponsored),
          },
        },
      );
      await updateOrganization(reqOrg.id, {
        basicEducationConfig: updatedCfg,
      });
    }

    if (
      isHigherReq &&
      reqOrg?.higherEducationConfig &&
      resolvedHigherProgramId &&
      updateOrganization
    ) {
      const updatedHigherCfg = assignStudentToHigherProgramInConfig(
        reqOrg.higherEducationConfig,
        {
          facultyId: resolvedHigherFacultyId || "",
          departmentId: resolvedHigherDeptId || "",
          programId: resolvedHigherProgramId,
          entryLevel: req.higherEntryLevel || reqCourse?.higherLevel,
          student: {
            id: req.userId,
            name: req.userName || req.userEmail || "Student",
            email: req.userEmail,
          },
        },
      );
      await updateOrganization(reqOrg.id, {
        higherEducationConfig: updatedHigherCfg,
      });
    }
  };

  const handleSuggestAlternateProgram = async (
    req: EnrollmentRequest,
    suggestion: AlternateProgramSuggestion,
  ) => {
    await updateEnrollmentRequest(
      req.id,
      "rejected",
      undefined,
      suggestion.suggestedProgramNote ||
        `Not admitted to ${req.higherProgramName || req.courseTitle || "the selected programme"}. Suggested alternate programme: ${suggestion.suggestedProgramName}.`,
      {
        suggestedFacultyId: suggestion.suggestedFacultyId,
        suggestedFacultyName: suggestion.suggestedFacultyName,
        suggestedDepartmentId: suggestion.suggestedDepartmentId,
        suggestedDepartmentName: suggestion.suggestedDepartmentName,
        suggestedProgramId: suggestion.suggestedProgramId,
        suggestedProgramName: suggestion.suggestedProgramName,
        suggestedProgramNote: suggestion.suggestedProgramNote,
        suggestedProgramStatus: "pending_student",
        suggestedAt: new Date().toISOString(),
      },
    );
  };

  const handleRespondToSuggestedProgram = async (
    req: EnrollmentRequest,
    decision: "accepted" | "declined",
  ) => {
    if (decision === "declined") {
      await updateEnrollmentRequest(req.id, undefined, undefined, undefined, {
        suggestedProgramStatus: "declined",
      });
      return;
    }

    const reqOrg = organizations.find((o) =>
      doesOrgMatchId(o, req.orgId || ""),
    );
    const matchedCourse = courses.find(
      (c) =>
        doesOrgMatchId(reqOrg, c.orgId) &&
        c.higherProgramId &&
        c.higherProgramId === req.suggestedProgramId,
    );

    await updateEnrollmentRequest(req.id, "approved", undefined, undefined, {
      higherFacultyId: req.suggestedFacultyId,
      higherFacultyName: req.suggestedFacultyName,
      higherDepartmentId: req.suggestedDepartmentId,
      higherDepartmentName: req.suggestedDepartmentName,
      higherProgramId: req.suggestedProgramId,
      higherProgramName: req.suggestedProgramName,
      courseId: matchedCourse?.id || req.courseId,
      courseTitle: req.suggestedProgramName || req.courseTitle,
      suggestedProgramStatus: "accepted",
    });

    if (
      reqOrg?.higherEducationConfig &&
      req.suggestedProgramId &&
      updateOrganization
    ) {
      const updatedHigherCfg = assignStudentToHigherProgramInConfig(
        reqOrg.higherEducationConfig,
        {
          facultyId: req.suggestedFacultyId || "",
          departmentId: req.suggestedDepartmentId || "",
          programId: req.suggestedProgramId,
          entryLevel: req.higherEntryLevel,
          student: {
            id: req.userId,
            name: req.userName || req.userEmail || "Student",
            email: req.userEmail,
          },
        },
      );
      await updateOrganization(reqOrg.id, {
        higherEducationConfig: updatedHigherCfg,
      });
    }
  };
  const { currentUser, updateCurrentUser } = useAuth();
  const [showDutyModal, setShowDutyModal] = useState(false);
  const [telemetryExpanded, setTelemetryExpanded] = useState<boolean | null>(null);
  const [guardianQuickName, setGuardianQuickName] = useState(
    () => currentUser?.parentGuardian?.name || "",
  );
  const [guardianQuickRel, setGuardianQuickRel] = useState(
    () => currentUser?.parentGuardian?.relationship || "Parent",
  );
  const [guardianQuickEmail, setGuardianQuickEmail] = useState(
    () => currentUser?.parentGuardian?.email || "",
  );
  const [guardianQuickPhone, setGuardianQuickPhone] = useState(
    () => currentUser?.parentGuardian?.phone || "",
  );
  const [editingGuardianOnDash, setEditingGuardianOnDash] = useState(false);
  const [savingGuardian, setSavingGuardian] = useState(false);
  const [sendingGuardianUpdate, setSendingGuardianUpdate] = useState(false);
  const [guardianNotice, setGuardianNotice] = useState<string | null>(null);
  const [guardianDispatchSummary, setGuardianDispatchSummary] = useState<string | null>(null);
  const [copiedGuardianSummary, setCopiedGuardianSummary] = useState(false);
  const [selectedReviewReq, setSelectedReviewReq] =
    useState<EnrollmentRequest | null>(null);
  const [paymentModalReq, setPaymentModalReq] =
    useState<EnrollmentRequest | null>(null);
  const [joiningInvite, setJoiningInvite] = useState<{
    course: Course;
    invite: OrgMember;
  } | null>(null);
  const [reapplyReq, setReapplyReq] = useState<EnrollmentRequest | null>(null);
  const [selectedCourseForSessions, setSelectedCourseForSessions] =
    useState<Course | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [selectedManagedOrgId, setSelectedManagedOrgId] = useState<string>("");
  const [showAcademicSetupGateModal, setShowAcademicSetupGateModal] =
    useState(false);
  const [dashBasicFilter, setDashBasicFilter] = useState<BasicAcademicSelection>({
    sessionId: "",
    classId: "",
    armId: "",
    termId: "",
    subjectName: "",
  });
  const [dashHigherFilter, setDashHigherFilter] =
    useState<HigherAcademicSelection>({
      sessionId: "",
      facultyId: "",
      departmentId: "",
      programId: "",
      level: "",
      periodId: "",
      catalogCourseId: "",
    });

  if (!currentUser)
    return <div className="p-8 text-center text-slate-500">Please login.</div>;

  if (
    currentUser.role === "super_admin" ||
    currentUser.email?.toLowerCase() === "ekenehq@gmail.com"
  ) {
    return <SuperAdmin />;
  }

  const handleConfirmCancel = async (id: string) => {
    setCancelling(true);
    try {
      await cancelEnrollmentRequest(id);
    } catch (err) {
      console.error("Failed to cancel application", err);
    } finally {
      setCancelling(false);
      setConfirmCancelId(null);
    }
  };

  // Student Dashboard Logic
  const studentRequests = enrollmentRequests.filter(
    (r) => r.userId === currentUser.id,
  );
  const studentInvites = orgMembers.filter(
    (m) =>
      m.email?.toLowerCase() === currentUser.email?.toLowerCase() &&
      m.status === "invited" &&
      m.role === "student",
  );
  const isStudentMemberWaived = (courseId: string) =>
    orgMembers.some(
      (m) =>
        m.role === "student" &&
        m.status === "active" &&
        m.requiresPayment === false &&
        m.courseIds?.includes(courseId) &&
        (m.userId === currentUser.id ||
          m.id === currentUser.id ||
          (currentUser.email &&
            m.email?.toLowerCase() === currentUser.email.toLowerCase())),
    );

  const approvedCoursesIds = studentRequests
    .filter(
      (r) =>
        r.status === "approved" &&
        (courses.find((c) => c.id === r.courseId)?.price === 0 ||
          r.paymentStatus === "paid" ||
          Boolean(r.feeWaived) ||
          Boolean(r.isSponsored) ||
          isStudentMemberWaived(r.courseId)),
    )
    .map((r) => r.courseId);

  const enrolledCourses = courses.filter((c) => {
    if (!isCourseApproved(c)) return false;
    if (approvedCoursesIds.includes(c.id)) return true;
    const cOrg = organizations.find((o) => doesOrgMatchId(o, c.orgId));
    if (cOrg?.orgType === "higher") {
      return evaluateStudentHigherProgramAccess(
        currentUser,
        c,
        cOrg,
        enrollmentRequests,
      ).allowed;
    }
    return false;
  });
  const studentProgressList = userProgress.filter(
    (p) => p.userId === currentUser.id,
  );
  const averageScore =
    studentProgressList.length > 0
      ? studentProgressList.reduce(
          (acc, curr) => acc + curr.performanceScore,
          0,
        ) / studentProgressList.length
      : 0;

  // Real student attendance, gradebook, and performance metrics for free parent/guardian updates
  const studentAttendanceSessions = attendanceRecords.filter(
    (rec) =>
      approvedCoursesIds.includes(rec.courseId) ||
      rec.entries?.some(
        (e) =>
          e.userId === currentUser.id ||
          (currentUser.email &&
            e.userEmail?.toLowerCase() === currentUser.email.toLowerCase()),
      ) ||
      Boolean(rec.records && currentUser.id in rec.records),
  );
  let studentAttendedCount = 0;
  let studentTrackedCount = 0;
  for (const rec of studentAttendanceSessions) {
    const entry = rec.entries?.find(
      (e) =>
        e.userId === currentUser.id ||
        (currentUser.email &&
          e.userEmail?.toLowerCase() === currentUser.email.toLowerCase()),
    );
    if (entry) {
      studentTrackedCount++;
      if (entry.status === "present" || entry.status === "late") {
        studentAttendedCount++;
      }
    } else if (rec.records && currentUser.id in rec.records) {
      studentTrackedCount++;
      if (rec.records[currentUser.id]) {
        studentAttendedCount++;
      }
    }
  }
  const studentAttendancePct =
    studentTrackedCount > 0
      ? Math.round((studentAttendedCount / studentTrackedCount) * 100)
      : null;

  const studentSubs = submissions.filter(
    (s) => s.userId === currentUser.id || s.studentId === currentUser.id,
  );
  const gradedSubs = studentSubs.filter(
    (s) => typeof s.score === "number",
  );
  const gradebookPct = (() => {
    if (gradedSubs.length === 0) return null;
    let earned = 0;
    let possible = 0;
    for (const sub of gradedSubs) {
      const assess = assessments.find((a) => a.id === sub.assessmentId);
      const max = assess?.maxScore || 100;
      earned += sub.score || 0;
      possible += max;
    }
    return possible > 0 ? Math.round((earned / possible) * 100) : null;
  })();

  const totalCompletedModulesCount = studentProgressList.reduce(
    (acc, curr) => acc + curr.completedModuleIds.length,
    0,
  );
  const attendanceSummaryLine =
    studentAttendancePct !== null
      ? `${studentAttendancePct}% (${studentAttendedCount}/${studentTrackedCount} sessions attended)`
      : "No attendance sessions logged yet";
  const gradebookSummaryLine =
    gradebookPct !== null
      ? `${gradebookPct}% overall across ${gradedSubs.length} graded assessment${gradedSubs.length === 1 ? "" : "s"}`
      : `${studentSubs.length} assessment${studentSubs.length === 1 ? "" : "s"} submitted (awaiting grades)`;
  const performanceSummaryLine = `${enrolledCourses.length} enrolled course${enrolledCourses.length === 1 ? "" : "s"}, ${totalCompletedModulesCount} completed modules, ${averageScore.toFixed(0)}% average progress score`;

  const activeGuardian = currentUser.parentGuardian;

  const handleSaveOrConfirmGuardian = async (confirmNow: boolean) => {
    const gName = (editingGuardianOnDash || !activeGuardian?.name
      ? guardianQuickName
      : activeGuardian.name
    ).trim();
    const gEmail = (editingGuardianOnDash || !activeGuardian?.email
      ? guardianQuickEmail
      : activeGuardian.email
    ).trim();
    const gRel = (editingGuardianOnDash || !activeGuardian?.relationship
      ? guardianQuickRel
      : activeGuardian.relationship
    ).trim() || "Parent";
    const gPhone = (editingGuardianOnDash || !activeGuardian?.phone
      ? guardianQuickPhone
      : activeGuardian.phone || ""
    ).trim();

    if (!gName || !gEmail) {
      setGuardianNotice("Please enter both guardian name and email address.");
      return;
    }

    setSavingGuardian(true);
    setGuardianNotice(null);
    const nowIso = new Date().toISOString();
    try {
      await updateCurrentUser({
        parentGuardian: {
          name: gName,
          relationship: gRel,
          email: gEmail,
          phone: gPhone || undefined,
          receiveAttendanceAlerts: activeGuardian?.receiveAttendanceAlerts ?? true,
          receiveGradebookAlerts: activeGuardian?.receiveGradebookAlerts ?? true,
          receivePerformanceSummaries: activeGuardian?.receivePerformanceSummaries ?? true,
          confirmedByStudent: confirmNow ? true : Boolean(activeGuardian?.confirmedByStudent),
          confirmedAt: confirmNow ? nowIso : activeGuardian?.confirmedAt,
          lastUpdateSentAt: activeGuardian?.lastUpdateSentAt,
          updatedAt: nowIso,
        },
      });
      setEditingGuardianOnDash(false);
      setGuardianNotice(
        confirmNow
          ? "Parent / guardian information saved and confirmed (100% free service)."
          : "Parent / guardian information updated.",
      );
    } catch {
      setGuardianNotice("Unable to save guardian details right now.");
    } finally {
      setSavingGuardian(false);
    }
  };

  const handleSendFreeGuardianUpdate = async () => {
    if (!activeGuardian?.name || !activeGuardian?.email) {
      setGuardianNotice("Please add your parent or guardian details first.");
      return;
    }
    setSendingGuardianUpdate(true);
    setGuardianNotice(null);
    try {
      const res = await authFetch("/api/guardian/send-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: currentUser.id,
          studentName: currentUser.name,
          guardianName: activeGuardian.name,
          guardianEmail: activeGuardian.email,
          attendanceSummary: attendanceSummaryLine,
          gradebookSummary: gradebookSummaryLine,
          performanceSummary: performanceSummaryLine,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setGuardianNotice(json.error || "Failed to prepare guardian update.");
        return;
      }
      await updateCurrentUser({
        parentGuardian: {
          ...activeGuardian,
          lastUpdateSentAt: json.dispatchedAt,
          updatedAt: json.dispatchedAt,
        },
      });
      setGuardianDispatchSummary(json.summaryText || null);
      setGuardianNotice(
        `Free progress update prepared for ${activeGuardian.name} (${activeGuardian.email}) at zero cost.`,
      );
    } catch {
      setGuardianNotice("Network error preparing guardian progress update.");
    } finally {
      setSendingGuardianUpdate(false);
    }
  };

  if (currentUser.role === "student") {
    return (
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight mb-1">
              Student Dashboard
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm">
              Welcome back, {currentUser.name}
            </p>
          </div>
        </div>

        {/* Dedicated Pending Course Invitations Card */}
        {studentInvites.length > 0 && (
          <div
            id="pending-course-invitations"
            className="bg-white dark:bg-slate-800 border-2 border-indigo-500/30 dark:border-indigo-500/40 rounded-3xl p-6 space-y-5 shadow-md"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-4">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-2xl">
                  <Mail className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
                    Pending Course Invitations
                    <span className="ml-2 px-2.5 py-0.5 text-xs font-bold bg-indigo-600 text-white rounded-full">
                      {studentInvites.length}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Direct course invitations issued by partner organisations
                    for your student enrolment
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {studentInvites.map((invite) => {
                const targetCourse =
                  courses.find((c) => invite.courseIds?.includes(c.id)) ||
                  courses.find((c) => c.orgId === invite.orgId);
                if (!targetCourse) return null;

                const sponsoringOrg = organizations.find(
                  (o) =>
                    o.id === invite.orgId ||
                    o.id === targetCourse.orgId ||
                    o.ownerId === invite.orgId,
                );
                const requiresFee =
                  invite.requiresPayment !== false && targetCourse.price > 0;
                const requiresDocs =
                  invite.requiresDocuments !== false &&
                  ((invite.requiredDocNames &&
                    invite.requiredDocNames.length > 0) ||
                    (targetCourse.requiredDocuments &&
                      targetCourse.requiredDocuments.length > 0));

                return (
                  <div
                    key={invite.id}
                    className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 shadow-sm flex flex-col justify-between space-y-4 hover:border-indigo-500/40 transition"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold uppercase tracking-wider flex items-center">
                          <Building2 className="w-3 h-3 mr-1" />
                          {sponsoringOrg?.name || "Sponsoring Organisation"}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {invite.joinedAt}
                        </span>
                      </div>

                      <h3 className="font-bold text-base text-slate-900 dark:text-white leading-snug">
                        {targetCourse.title}
                      </h3>

                      {targetCourse.qualificationType && (
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Qualification:{" "}
                          <span className="text-slate-700 dark:text-slate-200 font-semibold">
                            {getQualificationTypeLabel(targetCourse.qualificationType)}
                          </span>
                        </div>
                      )}

                      {invite.inviteNote && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 italic bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                          "{invite.inviteNote}"
                        </p>
                      )}

                      <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                        {requiresFee ? (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold flex items-center border border-amber-500/20">
                            <CreditCard className="w-3.5 h-3.5 mr-1" /> Fee:{" "}
                            {targetCourse.currency}{" "}
                            {targetCourse.price.toLocaleString()}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center border border-emerald-500/20">
                            <CheckCircle className="w-3.5 h-3.5 mr-1" /> Fee
                            Waived by Org
                          </span>
                        )}

                        {requiresDocs ? (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold flex items-center border border-amber-500/20">
                            <Paperclip className="w-3.5 h-3.5 mr-1" /> Docs
                            Required
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold flex items-center border border-emerald-500/20">
                            <CheckCircle className="w-3.5 h-3.5 mr-1" /> No Docs
                            Required
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <button
                        onClick={() =>
                          setJoiningInvite({ course: targetCourse, invite })
                        }
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl transition flex items-center justify-center space-x-1.5 shadow-md shadow-indigo-600/20"
                      >
                        <UserCheck className="w-4 h-4" />
                        <span>Accept & Join Course</span>
                      </button>

                      <button
                        onClick={async () => {
                          if (
                            confirm(
                              "Are you sure you want to decline this course invitation?",
                            )
                          ) {
                            await deleteOrgMember(invite.id);
                          }
                        }}
                        className="px-3 py-2.5 bg-slate-200 dark:bg-slate-700 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition flex items-center space-x-1"
                        title="Decline Invitation"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Decline</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Knowledge City banner for individual course purchases */}
        <KnowledgeCityBanner variant="student" />

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200 dark:border-slate-700 flex items-center space-x-4 shadow-sm">
            <div className="p-3 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-2xl">
              <BookOpen className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                Enrolled Courses
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">
                {enrolledCourses.length}
              </p>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200 dark:border-slate-700 flex items-center space-x-4 shadow-sm">
            <div className="p-3 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-2xl">
              <TrendingUp className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                Modules Completed
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">
                {studentProgressList.reduce(
                  (acc, curr) => acc + curr.completedModuleIds.length,
                  0,
                )}
              </p>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200 dark:border-slate-700 flex items-center space-x-4 shadow-sm">
            <div className="p-3 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-2xl">
              <Award className="w-8 h-8" />
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                Average Score
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white">
                {averageScore.toFixed(0)}%
              </p>
            </div>
          </div>
        </div>

        {/* Performance Telemetry & Growth Curves (Auto-computed across all enrolled subjects) */}
        {(() => {
          const enrolledIds = new Set(enrolledCourses.map((c) => c.id));
          const studentReport = buildCourseStudentTelemetry({
            studentId: currentUser.id,
            studentName: currentUser.name || currentUser.email || "Student",
            courses: enrolledCourses,
            assessments: assessments.filter((a) => enrolledIds.has(a.courseId)),
            submissions: submissions.filter((s) => enrolledIds.has(s.courseId)),
          });
          const primaryOrg = organizations.find((o) =>
            enrolledCourses.some((c) => c.orgId === o.id || c.orgId === o.ownerId),
          );
          const isOpen =
            telemetryExpanded !== null
              ? telemetryExpanded
              : studentReport.totalGradedCount > 0;
          const activeFlagCount = studentReport.earlyWarnings.filter(
            (w) => !w.recoveredLater,
          ).length;

          return (
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                      Performance Telemetry &amp; Growth Curves
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {studentReport.totalGradedCount > 0
                        ? `Overall ${studentReport.overallAverage?.toFixed(1)}% · ${studentReport.strongestSubject ? `Strongest in ${studentReport.strongestSubject}` : "Multi-subject tracking"} · ${activeFlagCount} ${activeFlagCount === 1 ? "topic" : "topics"} under 60%`
                        : "Automatically tracks growth by subject matters treated in your courses with verifiable digital transcripts"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTelemetryExpanded(!isOpen)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 self-start sm:self-auto cursor-pointer"
                >
                  {isOpen ? "Hide Growth Curves" : "Open Growth Curves"}
                </button>
              </div>

              {isOpen && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <PerformanceTelemetryPanel
                    mode="student"
                    studentReport={studentReport}
                    institutionName={primaryOrg?.name || "Backpack Academy"}
                    ownerId={primaryOrg?.ownerId || primaryOrg?.id || currentUser.id}
                    issuedBy={primaryOrg?.name || "Backpack Academic Registry"}
                    scopeLabel="All Enrolled Subjects & Courses"
                  />
                </div>
              )}
            </div>
          );
        })()}

        {/* Parent / Guardian Confirmation & Free Progress Updates */}
        <div
          id="guardian-confirmation"
          className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-7 space-y-5 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700 pb-4">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Parent / Guardian Progress Updates
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 uppercase tracking-wider">
                    100% Free
                  </span>
                  {activeGuardian?.confirmedByStudent && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20">
                      Confirmed
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Confirm your parent or guardian contact so they stay informed on attendance, gradebook, and general performance for free.
                </p>
              </div>
            </div>

            {activeGuardian?.email && !editingGuardianOnDash && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setGuardianQuickName(activeGuardian.name || "");
                    setGuardianQuickRel(activeGuardian.relationship || "Parent");
                    setGuardianQuickEmail(activeGuardian.email || "");
                    setGuardianQuickPhone(activeGuardian.phone || "");
                    setEditingGuardianOnDash(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                >
                  Edit Contact
                </button>
                <Link
                  to="/settings"
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition"
                >
                  Settings
                </Link>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Attendance Report
              </span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 block">
                {attendanceSummaryLine}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Gradebook Summary
              </span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 block">
                {gradebookSummaryLine}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/70">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                General Performance
              </span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-1 block">
                {performanceSummaryLine}
              </span>
            </div>
          </div>

          {!activeGuardian?.name || !activeGuardian?.email || editingGuardianOnDash ? (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={guardianQuickName}
                  onChange={(e) => setGuardianQuickName(e.target.value)}
                  placeholder="Parent / Guardian Full Name"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <select
                  value={guardianQuickRel}
                  onChange={(e) => setGuardianQuickRel(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="Parent">Parent</option>
                  <option value="Mother">Mother</option>
                  <option value="Father">Father</option>
                  <option value="Legal Guardian">Legal Guardian</option>
                  <option value="Sponsor / Relative">Sponsor / Relative</option>
                </select>
                <input
                  type="email"
                  value={guardianQuickEmail}
                  onChange={(e) => setGuardianQuickEmail(e.target.value)}
                  placeholder="Guardian Email"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <input
                  type="tel"
                  value={guardianQuickPhone}
                  onChange={(e) => setGuardianQuickPhone(e.target.value)}
                  placeholder="Phone (Optional)"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingGuardian}
                  onClick={() => handleSaveOrConfirmGuardian(true)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  {savingGuardian ? "Saving..." : "Save & Confirm Parent / Guardian (Free)"}
                </button>
                {editingGuardianOnDash && (
                  <button
                    type="button"
                    onClick={() => setEditingGuardianOnDash(false)}
                    className="px-3 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeGuardian.name}{" "}
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    ({activeGuardian.relationship || "Guardian"})
                  </span>
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {activeGuardian.email}
                  {activeGuardian.phone ? ` • ${activeGuardian.phone}` : ""}
                </p>
                {activeGuardian.lastUpdateSentAt && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    Last free update sent: {new Date(activeGuardian.lastUpdateSentAt).toLocaleString()}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!activeGuardian.confirmedByStudent && (
                  <button
                    type="button"
                    disabled={savingGuardian}
                    onClick={() => handleSaveOrConfirmGuardian(true)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>{savingGuardian ? "Confirming..." : "Confirm Guardian Details"}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={sendingGuardianUpdate}
                  onClick={handleSendFreeGuardianUpdate}
                  className="px-4 py-2 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingGuardianUpdate ? "Sending Free Update..." : "Send Free Progress Update"}</span>
                </button>
              </div>
            </div>
          )}

          {guardianNotice && (
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 rounded-xl px-3.5 py-2.5">
              {guardianNotice}
            </p>
          )}

          {guardianDispatchSummary && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Generated Guardian Update Summary
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(guardianDispatchSummary);
                      setCopiedGuardianSummary(true);
                      setTimeout(() => setCopiedGuardianSummary(false), 2000);
                    } catch {
                      /* ignore */
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {copiedGuardianSummary ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy Text
                    </>
                  )}
                </button>
              </div>
              <pre className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
                {guardianDispatchSummary}
              </pre>
            </div>
          )}
        </div>

        {/* Applications & Payment Status with Cancel Application capability */}
        {studentRequests.length > 0 && (
          <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
                  <span>Course Applications & Admissions</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Track application reviews, uploaded documents, tuition
                  requirements, and cancel if needed.
                </p>
              </div>
              <span className="text-xs bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-3 py-1 rounded-full border border-indigo-500/20 font-bold self-start">
                {studentRequests.length}{" "}
                {studentRequests.length === 1 ? "Application" : "Applications"}
              </span>
            </div>

            <div className="space-y-3.5">
              {studentRequests.map((req) => {
                const reqCourse = courses.find((c) => c.id === req.courseId);
                const isFree = !reqCourse || reqCourse.price === 0;
                const isWaived =
                  Boolean(req.feeWaived) ||
                  (isStudentMemberWaived(req.courseId) && req.paidViaBackpack !== true);
                const isPaid = req.paymentStatus === "paid" || isWaived;
                const canCancel =
                  req.status === "pending" ||
                  (req.status === "approved" && !isFree && !isPaid);

                return (
                  <div
                    key={req.id}
                    className="p-5 bg-slate-50 dark:bg-slate-900/70 rounded-2xl border border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition hover:border-slate-300 dark:hover:border-slate-600"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center space-x-2 flex-wrap">
                        <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                          {req.courseTitle ||
                            reqCourse?.title ||
                            "Course Application"}
                        </h3>
                        {req.sessionName && (
                          <span className="px-2 py-0.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-md text-[10px] font-bold">
                            Session: {req.sessionName}
                          </span>
                        )}
                        {req.documents &&
                          Object.keys(req.documents).length > 0 && (
                            <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-md text-[10px] font-bold border border-indigo-200 dark:border-indigo-800">
                              {Object.keys(req.documents).length} Documents
                              Uploaded
                            </span>
                          )}
                        {req.reapplicationHistory &&
                          req.reapplicationHistory.length > 0 && (
                            <span className="px-2 py-0.5 bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 rounded-md text-[10px] font-bold border border-purple-200 dark:border-purple-800">
                              Attempt #{req.reapplicationHistory.length + 1}
                            </span>
                          )}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center flex-wrap gap-x-3 gap-y-1">
                        {isWaived ? (
                          <span>
                            Tuition:{" "}
                            <strong className="text-sky-600 dark:text-sky-400">
                              Waiver
                            </strong>
                          </span>
                        ) : (
                          <>
                            <span>
                              Payment Plan:{" "}
                              <strong className="text-slate-700 dark:text-slate-300 capitalize">
                                {req.paymentMethod === "installment"
                                  ? "3-Part Instalments"
                                  : "Pay in Full"}
                              </strong>
                            </span>
                            {reqCourse && (
                              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                                ({reqCourse.currency}{" "}
                                {reqCourse.price.toLocaleString()})
                              </span>
                            )}
                          </>
                        )}
                        {req.appliedAt && (
                          <span className="text-slate-400">
                            Applied on{" "}
                            {new Date(req.appliedAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>

                      {req.higherProgramName && (
                        <div className="text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec]">
                          Programme: {req.higherProgramName}
                          {req.higherDepartmentName ? ` · ${req.higherDepartmentName}` : ""}
                          {req.higherEntryLevel ? ` (${req.higherEntryLevel})` : ""}
                        </div>
                      )}

                      {req.status === "rejected" && req.rejectionReason && (
                        <div className="mt-2 p-2.5 bg-red-50 dark:bg-red-950/30 rounded-xl border border-red-200 dark:border-red-900/40 text-xs text-red-700 dark:text-red-300">
                          <strong className="font-bold">
                            Reviewer Feedback:
                          </strong>{" "}
                          &ldquo;{req.rejectionReason}&rdquo;
                        </div>
                      )}

                      {req.suggestedProgramName && (
                        <div className="mt-2.5 p-3.5 bg-[#f0f7fd] dark:bg-[#0f2231] rounded-2xl border border-[#b8daf4] dark:border-[#254b68] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-[#0078d4] dark:text-[#04a4ec]">
                              Alternate Programme Suggested: {req.suggestedProgramName}
                            </span>
                            {req.suggestedProgramStatus === "accepted" && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                Offer Accepted
                              </span>
                            )}
                            {req.suggestedProgramStatus === "declined" && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                                Offer Declined
                              </span>
                            )}
                          </div>
                          {(req.suggestedDepartmentName || req.suggestedFacultyName) && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">
                              {req.suggestedDepartmentName}
                              {req.suggestedFacultyName ? ` (${req.suggestedFacultyName})` : ""}
                            </p>
                          )}
                          {req.suggestedProgramNote && (
                            <p className="text-xs text-slate-700 dark:text-slate-200 italic">
                              &ldquo;{req.suggestedProgramNote}&rdquo;
                            </p>
                          )}
                          {req.suggestedProgramStatus === "pending_student" && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRespondToSuggestedProgram(req, "accepted")
                                }
                                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
                              >
                                Accept Suggested Programme
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRespondToSuggestedProgram(req, "declined")
                                }
                                className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-red-300 text-slate-700 dark:text-slate-300 hover:text-red-600 rounded-xl text-xs font-bold transition cursor-pointer"
                              >
                                Decline Offer
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center space-x-2.5 flex-wrap">
                      {req.status === "pending" && (
                        <span className="px-3 py-1.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-xl text-xs font-bold flex items-center">
                          <Clock className="w-3.5 h-3.5 mr-1.5" /> Under Review
                        </span>
                      )}

                      {req.status === "rejected" && (
                        <div className="flex items-center space-x-2 flex-wrap">
                          <span className="px-3 py-1.5 bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 rounded-xl text-xs font-bold flex items-center">
                            <XCircle className="w-3.5 h-3.5 mr-1.5" /> Declined
                          </span>
                          {reqCourse &&
                          reqCourse.admissionStatus !== "closed" ? (
                            <button
                              onClick={() => setReapplyReq(req)}
                              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center shadow-sm"
                            >
                              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />{" "}
                              Reapply (Session:{" "}
                              {reqCourse.activeSessionName || "Next"})
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                              Admissions Closed (Awaiting Next Intake)
                            </span>
                          )}
                        </div>
                      )}

                      {req.status === "cancelled" && (
                        <span className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold flex items-center">
                          <Ban className="w-3.5 h-3.5 mr-1.5" /> Application
                          Cancelled
                        </span>
                      )}

                      {req.status === "approved" &&
                        (isFree || isPaid ? (
                          <div className="flex items-center space-x-2">
                            <span className="px-3 py-1.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 rounded-xl text-xs font-bold flex items-center">
                              <CheckCircle className="w-3.5 h-3.5 mr-1.5" />{" "}
                              Enrolled
                            </span>
                            <Link
                              to={`/course/${req.courseId}`}
                              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
                            >
                              Go to Classroom
                            </Link>
                          </div>
                        ) : (
                          <div className="flex items-center space-x-2">
                            <span className="px-3 py-1.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-xl text-xs font-bold flex items-center">
                              <CheckCircle className="w-3.5 h-3.5 mr-1.5" />{" "}
                              Accepted (Tuition Due)
                            </span>
                            <button
                              onClick={() => setPaymentModalReq(req)}
                              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center shadow-md shadow-emerald-600/20"
                            >
                              <CreditCard className="w-3.5 h-3.5 mr-1.5" /> Pay
                              Tuition
                            </button>
                          </div>
                        ))}

                      {/* Cancel Application Button */}
                      {canCancel && (
                        <button
                          onClick={() => setConfirmCancelId(req.id)}
                          className="px-3 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 rounded-xl text-xs font-bold transition border border-transparent hover:border-red-300 dark:hover:border-red-800 flex items-center"
                          title="Cancel this application"
                        >
                          <Ban className="w-3.5 h-3.5 mr-1" />
                          <span>Cancel Application</span>
                        </button>
                      )}

                      {req.status === "cancelled" && (
                        <Link
                          to={`/course/${req.courseId}`}
                          className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-xl text-xs font-bold transition"
                        >
                          Re-apply
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Enrolled Courses */}
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-4">
            My Enrolled Courses
          </h2>
          {enrolledCourses.length === 0 ? (
            <div className="bg-white dark:bg-slate-800/50 rounded-3xl p-8 text-center border border-slate-200 dark:border-slate-700 border-dashed space-y-4">
              <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto text-sm">
                {studentRequests.length > 0
                  ? "Your applications are currently undergoing review or waiting for tuition payment."
                  : "You have not enrolled in any organisation courses yet."}
              </p>
              <div className="flex items-center justify-center gap-3">
                <Link
                  to="/explore"
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition inline-flex items-center shadow-lg shadow-indigo-600/25"
                >
                  <span>Explore Organisations</span>
                  <BookOpen className="w-4 h-4 ml-2" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {enrolledCourses.map((course) => {
                const progress = userProgress.find(
                  (p) =>
                    p.courseId === course.id && p.userId === currentUser.id,
                );

                let totalTrackables = course.modules.length;
                let completedTrackables = (
                  progress?.completedModuleIds || []
                ).filter((id) =>
                  course.modules.some((m) => m.id === id),
                ).length;

                course.modules.forEach((mod) => {
                  const sectionItems = (mod.sections || []).flatMap(
                    (sec) => sec.items || sec.lectures || [],
                  );
                  const allItems = sectionItems.length > 0 ? sectionItems : mod.items || [];
                  if (allItems.length > 0) {
                    totalTrackables += allItems.length;
                    const completedItemsCount = (
                      progress?.completedItemIds || []
                    ).filter((id) =>
                      allItems.some((i) => i.id === id),
                    ).length;
                    completedTrackables += completedItemsCount;
                  }
                });

                const matchingReq = studentRequests.find((r) => r.courseId === course.id);
                const courseWaived =
                  Boolean(matchingReq?.feeWaived) ||
                  (isStudentMemberWaived(course.id) && matchingReq?.paidViaBackpack !== true);

                const percent =
                  totalTrackables > 0
                    ? (completedTrackables / totalTrackables) * 100
                    : 0;

                return (
                  <div
                    key={course.id}
                    className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 hover:border-indigo-400 transition group shadow-sm"
                  >
                    <div className="flex justify-between items-start mb-4 gap-2">
                      <div>
                        <h3 className="font-bold text-lg text-slate-900 dark:text-white group-hover:text-indigo-500 transition-colors">
                          <Link to={`/course/${course.id}`}>
                            {course.title}
                          </Link>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {course.modules.length} Modules
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {courseWaived && (
                          <span className="px-2.5 py-1 bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-bold rounded-full border border-sky-500/20">
                            Waiver
                          </span>
                        )}
                        {percent >= 100 && (
                          <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold rounded-full flex items-center border border-emerald-500/20">
                            <Award className="w-3.5 h-3.5 mr-1" /> Mastered
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-900 rounded-full h-2.5 mb-4 border border-slate-200 dark:border-slate-700/50 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2.5 rounded-full transition-all duration-1000"
                        style={{ width: `${Math.min(percent, 100)}%` }}
                      ></div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-600 dark:text-slate-300 font-bold">
                        {Math.min(percent, 100).toFixed(0)}% Complete
                      </span>
                      {percent < 100 ? (
                        <Link
                          to={`/course/${course.id}`}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center shadow-sm"
                        >
                          <PlayCircle className="w-4 h-4 mr-1.5" /> Resume
                          Course
                        </Link>
                      ) : (
                        <Link
                          to={`/course/${course.id}`}
                          className="text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center hover:underline"
                        >
                          Review Materials{" "}
                          <CheckCircle className="w-3.5 h-3.5 ml-1" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Confirmation modal for cancelling application */}
        {confirmCancelId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-4 text-center">
              <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-2xl flex items-center justify-center mx-auto border border-red-500/20">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Cancel Course Application?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Are you sure you want to cancel this application? The
                  reviewing organisation will be notified and your submission
                  will be withdrawn.
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setConfirmCancelId(null)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold transition"
                >
                  Keep Application
                </button>
                <button
                  onClick={() => handleConfirmCancel(confirmCancelId)}
                  disabled={cancelling}
                  className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-md shadow-red-600/20"
                >
                  {cancelling ? "Cancelling..." : "Yes, Cancel Application"}
                </button>
              </div>
            </div>
          </div>
        )}

        {paymentModalReq &&
          courses.find((c) => c.id === paymentModalReq.courseId) && (
            <CoursePaymentModal
              course={courses.find((c) => c.id === paymentModalReq.courseId)!}
              request={paymentModalReq}
              onClose={() => setPaymentModalReq(null)}
              onPaymentSuccess={async (paymentDetails) => {
                await updateEnrollmentRequest(
                  paymentModalReq.id,
                  undefined,
                  "paid",
                  undefined,
                  {
                    feeWaived: false,
                    paidViaBackpack: true,
                    paidAmount: paymentDetails?.paidAmount,
                    paymentMethod:
                      paymentDetails?.paymentMethod ||
                      paymentModalReq.paymentMethod,
                    paymentReference: paymentDetails?.paymentReference,
                    paidAt: new Date().toISOString(),
                  },
                );
                setPaymentModalReq(null);
              }}
            />
          )}

        {joiningInvite && (
          <CourseJoinModal
            course={joiningInvite.course}
            invite={joiningInvite.invite}
            onClose={() => setJoiningInvite(null)}
            onJoinSuccess={() => setJoiningInvite(null)}
          />
        )}
      </div>
    );
  }

  // Organization / Institution Admin / Instructor Dashboard Logic
  const adminOrgs = getUserAdminOrgs(currentUser, organizations, orgMembers);
  const isInstructorAdmin =
    currentUser.role === "instructor" && adminOrgs.length > 0;
  const isOrganizationOrAdmin =
    currentUser.role === "organization" ||
    currentUser.role === "org_admin" ||
    isInstructorAdmin;

  const myOrg =
    (selectedManagedOrgId &&
      adminOrgs.find((o) => o.id === selectedManagedOrgId)) ||
    adminOrgs[0] ||
    (currentUser.role === "organization" || currentUser.role === "org_admin"
      ? organizations.find(
          (o) =>
            o.id === currentUser.id ||
            o.ownerId === currentUser.id ||
            o.id === `org_${currentUser.id}` ||
            (currentUser.orgId &&
              (o.id === currentUser.orgId || o.ownerId === currentUser.orgId)),
        )
      : null) ||
    null;

  const myAdminTitle = myOrg
    ? getUserAdminTitleForOrg(currentUser, myOrg, orgMembers)
    : undefined;

  const managedOrgIdSet = new Set<string>([
    ...(myOrg ? getOrgIdVariants(myOrg) : []),
    ...(currentUser.role === "organization"
      ? [currentUser.id, `org_${currentUser.id}`]
      : []),
    ...(currentUser.orgId
      ? [
          currentUser.orgId,
          currentUser.orgId.replace(/^org_/, ""),
          `org_${currentUser.orgId.replace(/^org_/, "")}`,
        ]
      : []),
  ]);

  const myOrgMemberRecords = orgMembers.filter(
    (m) =>
      m.email?.toLowerCase().trim() === currentUser.email?.toLowerCase().trim() ||
      (currentUser.id && m.userId === currentUser.id) ||
      (currentUser.id && m.id === currentUser.id),
  );
  let assignedCourseIds: string[] = [];
  if (currentUser.role === "instructor") {
    myOrgMemberRecords.forEach((record) => {
      if (
        record.role === "instructor" &&
        record.status !== "graduated" &&
        record.status !== "completed" &&
        record.status !== "ended" &&
        record.status !== "removed" &&
        record.courseIds
      ) {
        assignedCourseIds = [...assignedCourseIds, ...record.courseIds];
      }
    });
  }

  const isCourseInManagedOrg = (c: Course) =>
    (myOrg ? doesOrgMatchId(myOrg, c.orgId) : false) ||
    managedOrgIdSet.has(c.orgId);

  const myCourses = isOrganizationOrAdmin
    ? courses.filter(
        (c) =>
          isCourseInManagedOrg(c) ||
          (currentUser.role === "instructor" &&
            (assignedCourseIds.includes(c.id) ||
              c.instructorId === currentUser.id ||
              c.instructors?.includes(currentUser.id) ||
              c.createdBy === currentUser.id)),
      )
    : currentUser.role === "instructor"
      ? courses.filter(
          (c) =>
            assignedCourseIds.includes(c.id) ||
            c.instructorId === currentUser.id ||
            c.instructors?.includes(currentUser.id) ||
            c.createdBy === currentUser.id ||
            (c.instructorName &&
              currentUser.name &&
              c.instructorName.toLowerCase().trim() ===
                currentUser.name.toLowerCase().trim()),
        )
      : [];

  const isCourseOwner = (c: Course) =>
    isOrganizationOrAdmin &&
    (isCourseInManagedOrg(c) ||
      (currentUser.role === "organization" &&
        (c.createdBy === currentUser.id ||
          Boolean(currentUser.id && c.orgId?.includes(currentUser.id)))));

  const myCourseIdSet = new Set(myCourses.map((c) => c.id));
  const orgRequests = isOrganizationOrAdmin
    ? enrollmentRequests.filter(
        (r) =>
          (myOrg ? doesOrgMatchId(myOrg, r.orgId) : false) ||
          managedOrgIdSet.has(r.orgId) ||
          myCourseIdSet.has(r.courseId),
      )
    : enrollmentRequests.filter((r) =>
        assignedCourseIds.includes(r.courseId),
      );

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {isInstructorAdmin && myOrg && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 text-xs font-bold mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {myAdminTitle || "Organisation Admin"} • {myOrg.name}
              </span>
            </div>
          )}
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight mb-1">
            {currentUser.role === "organization"
              ? "Organisation Management Dashboard"
              : isInstructorAdmin
                ? `${myOrg?.name || "Organisation"} Admin Dashboard`
                : currentUser.role === "org_admin"
                  ? "Organisation Staff Portal"
                  : "Instructor Teaching Dashboard"}
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm">
            {isOrganizationOrAdmin
              ? "Manage school profile, courses, student admissions, staff, attendance & check-ins, payroll, and analytics."
              : "Manage your assigned institutional courses, student applications, and grading."}
          </p>
        </div>

        {isInstructorAdmin && myOrg && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            {adminOrgs.length > 1 && (
              <select
                value={myOrg.id}
                onChange={(e) => setSelectedManagedOrgId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {adminOrgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            )}
            <Link
              to="/settings?tab=institution"
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow-sm"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Manage School Profile</span>
            </Link>
          </div>
        )}
      </div>

      {/* Guided 8-Step School Setup Checklist for Basic & Higher Education Admins */}
      {isOrganizationOrAdmin &&
        myOrg &&
        requiresAcademicSetup(myOrg.orgType) && (
          <SchoolOnboardingChecklist
            organization={myOrg}
            currentUser={currentUser}
            courses={courses}
            orgMembers={orgMembers}
            enrollmentRequests={enrollmentRequests}
            onQuickApplyAcademicPreset={async (orgId, payload) => {
              await updateOrganization(orgId, payload);
              if (
                currentUser.role === "organization" &&
                (myOrg.ownerId === currentUser.id || myOrg.id === currentUser.id)
              ) {
                await updateCurrentUser(payload);
              }
            }}
          />
        )}

      {/* Academic Setup Reminder Banner (for non-admin instructors affiliated with a Basic or Higher Ed org that has not completed setup) */}
      {(() => {
        if (isOrganizationOrAdmin && myOrg && requiresAcademicSetup(myOrg.orgType)) {
          return null;
        }
        const affiliatedAcademicOrg =
          myOrg ||
          organizations.find(
            (o) =>
              requiresAcademicSetup(o.orgType) &&
              myOrgMemberRecords.some(
                (m) =>
                  doesOrgMatchId(o, m.orgId) &&
                  m.role === "instructor" &&
                  m.status !== "removed" &&
                  m.status !== "ended",
              ),
          ) ||
          null;
        if (
          affiliatedAcademicOrg &&
          requiresAcademicSetup(affiliatedAcademicOrg.orgType) &&
          !isAcademicSetupComplete(affiliatedAcademicOrg, currentUser)
        ) {
          return (
            <AcademicSetupDashboardReminder
              organization={affiliatedAcademicOrg}
            />
          );
        }
        return null;
      })()}

      {/* Knowledge City banner for independent/freelance instructors only */}
      {currentUser.role === "instructor" && !isInstructorAdmin && (
        <KnowledgeCityBanner variant="instructor" />
      )}

      {isOrganizationOrAdmin && (
        <AnalyticsOverview
          courses={myCourses}
          progressData={userProgress}
          enrollmentRequests={enrollmentRequests}
          orgMembers={orgMembers}
        />
      )}

      {/* Academic Performance Telemetry (Auto-computed across all taught/managed courses) */}
      {(() => {
        const myAssessments = assessments.filter((a) =>
          myCourseIdSet.has(a.courseId),
        );
        const mySubmissions = submissions.filter((s) =>
          myCourseIdSet.has(s.courseId),
        );
        const rosterMap = new Map<string, string>();
        orgRequests
          .filter((r) => r.status === "approved")
          .forEach((r) => {
            const sid = r.userId || r.studentId;
            if (sid) {
              rosterMap.set(sid, r.userName || r.userEmail || "Student");
            }
          });
        orgMembers
          .filter(
            (m) =>
              m.role === "student" &&
              (m.courseIds?.some((cid) => myCourseIdSet.has(cid)) ||
                (myOrg && doesOrgMatchId(myOrg, m.orgId))),
          )
          .forEach((m) => {
            const sid = m.userId || m.id;
            if (sid && !rosterMap.has(sid)) {
              rosterMap.set(sid, m.name || m.email || "Student");
            }
          });
        allUsers.forEach((u) => {
          if (u.id && rosterMap.has(u.id) && rosterMap.get(u.id) === "Student") {
            rosterMap.set(u.id, u.name || u.email || "Student");
          }
        });

        const classSummary = buildCourseClassTelemetry({
          scopeTitle: myOrg?.name || "My Teaching Portfolio",
          courses: myCourses,
          assessments: myAssessments,
          submissions: mySubmissions,
          rosterStudents: Array.from(rosterMap.entries()).map(([id, name]) => ({
            id,
            name,
          })),
        });

        const isOpen =
          telemetryExpanded !== null
            ? telemetryExpanded
            : classSummary.activeStudentsWithScores > 0;

        return (
          <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                    Academic Performance Telemetry &amp; Early Intervention
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {classSummary.activeStudentsWithScores > 0
                      ? `Cohort avg ${classSummary.classAverage?.toFixed(1)}% · ${classSummary.studentsNeedingSupportCount} ${classSummary.studentsNeedingSupportCount === 1 ? "student" : "students"} needing support (< 60%) · ${classSummary.totalFlagsCount} concept flags`
                      : "Growth curves organized by subject matters treated, early alerts under 60%, and verifiable transcripts"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTelemetryExpanded(!isOpen)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 self-start sm:self-auto cursor-pointer"
              >
                {isOpen ? "Hide Telemetry" : "Open Telemetry"}
              </button>
            </div>

            {isOpen && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <PerformanceTelemetryPanel
                  mode="instructor"
                  classSummary={classSummary}
                  institutionName={myOrg?.name || currentUser.name || "Backpack Academy"}
                  ownerId={myOrg?.ownerId || myOrg?.id || currentUser.id}
                  issuedBy={currentUser.name || myOrg?.name || "Academic Registry"}
                  scopeLabel={myOrg?.name || "All Managed Courses"}
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* Institutional Attendance & Engagement Tracker (Physical Campus & Online) */}
      {(() => {
        const relevantAttendance = attendanceRecords.filter(
          (r) =>
            myCourses.some((c) => c.id === r.courseId) ||
            (isOrganizationOrAdmin &&
              ((myOrg ? doesOrgMatchId(myOrg, r.orgId) : false) ||
                managedOrgIdSet.has(r.orgId || ""))),
        );

        const physicalRecords = relevantAttendance.filter((r) => r.mode === "physical" || !r.mode);
        const onlineRecords = relevantAttendance.filter((r) => r.mode === "online");

        let totalPhysicalMins = 0;
        physicalRecords.forEach((r) => {
          r.entries?.forEach((e) => {
            totalPhysicalMins += e.durationMinutes || 0;
          });
          if (r.instructorEngagement?.durationMinutes) {
            totalPhysicalMins += r.instructorEngagement.durationMinutes;
          }
        });

        let totalOnlineMins = 0;
        onlineRecords.forEach((r) => {
          r.entries?.forEach((e) => {
            totalOnlineMins += e.durationMinutes || 0;
          });
          if (r.instructorEngagement?.durationMinutes) {
            totalOnlineMins += r.instructorEngagement.durationMinutes;
          }
        });

        const activeTeachersCount = teacherDutyRecords.filter((r) => r.status === "on_duty").length;

        return (
          <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 space-y-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700 pb-4">
              <div>
                <div className="flex items-center space-x-2">
                  <Timer className="w-5 h-5 text-[#0078d4] dark:text-[#04a4ec]" />
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                    School Attendance Command Centre
                  </h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Faculty duty shift timekeeping, classroom roll calls, student truancy tracking, and verified attendance terminals.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeTeachersCount > 0 && (
                  <span className="px-3 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold rounded-full border border-emerald-500/20 flex items-center">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 mr-1.5 animate-pulse" />
                    {activeTeachersCount} Faculty On Duty
                  </span>
                )}
                <button
                  onClick={() => setShowDutyModal(true)}
                  className="px-3.5 py-1.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition flex items-center shadow-xs cursor-pointer"
                >
                  <Briefcase className="w-3.5 h-3.5 mr-1.5" />
                  <span>Duty Timesheet</span>
                </button>
                <Link
                  to="/attendance"
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold transition flex items-center border border-slate-200 dark:border-slate-600"
                >
                  <span>Open School Attendance Hub</span>
                  <ArrowRight className="w-3.5 h-3.5 ml-1 text-[#0078d4]" />
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Physical Campus Operations */}
              <div className="p-5 bg-gradient-to-br from-amber-500/5 via-orange-500/5 to-amber-500/10 rounded-2xl border border-amber-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-amber-700 dark:text-amber-400 font-bold text-xs uppercase tracking-wider">
                    <Building2 className="w-4 h-4" />
                    <span>Physical Campus Attendance & Duty</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold">
                    {physicalRecords.length} Physical Records
                  </span>
                </div>

                <div className="flex items-baseline space-x-2">
                  <span className="text-3xl font-extrabold text-slate-900 dark:text-white font-mono">
                    {(totalPhysicalMins / 60).toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                    Hours of In-Person Lecture Engagement Logged
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Track student classroom roll calls, instructor teaching and office hours, physical room check-ins, and campus attendance terminals.
                </p>

                <div className="pt-1 flex items-center space-x-2">
                  <Link
                    to="/attendance"
                    className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold transition flex items-center shadow-xs"
                  >
                    <Timer className="w-3.5 h-3.5 mr-1" />
                    Manage Campus Attendance
                  </Link>
                </div>
              </div>

              {/* Online Course Engagement */}
              <div className="p-5 bg-gradient-to-br from-indigo-500/5 via-blue-500/5 to-indigo-500/10 rounded-2xl border border-indigo-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-indigo-700 dark:text-indigo-400 font-bold text-xs uppercase tracking-wider">
                    <Video className="w-4 h-4" />
                    <span>Online Virtual Class Attendance</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-800 dark:text-indigo-300 text-[10px] font-extrabold">
                    {onlineRecords.length} Online Records
                  </span>
                </div>

                <div className="flex items-baseline space-x-2">
                  <span className="text-3xl font-extrabold text-slate-900 dark:text-white font-mono">
                    {(totalOnlineMins / 60).toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                    Hours of Live Online Engagement Logged
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Automatic timekeeping for students and faculty in live video lectures with live engagement duration computation.
                </p>

                <div className="pt-1 flex items-center space-x-2">
                  <Link
                    to="/attendance"
                    className="px-3.5 py-1.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition flex items-center shadow-xs"
                  >
                    <Video className="w-3.5 h-3.5 mr-1" />
                    View Online Class Logs
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Instructor Payroll & Direct Bank Payouts Card */}
      {isOrganizationOrAdmin && (() => {
        const orgIds = new Set<string>([
          ...(myOrg ? getOrgIdVariants(myOrg) : []),
          ...Array.from(managedOrgIdSet),
        ]);
        const orgCourseInstructorIds = new Set<string>();
        courses
          .filter((c) => orgIds.has(c.orgId))
          .forEach((c) => {
            if (c.instructorId) orgCourseInstructorIds.add(c.instructorId);
            if (Array.isArray(c.instructors)) {
              c.instructors.forEach((id) => orgCourseInstructorIds.add(id));
            }
          });
        const orgMemberInstructorKeys = new Set([
          ...orgMembers
            .filter(
              (m) =>
                orgIds.has(m.orgId) &&
                (m.role === "instructor" || isOrgMemberAdmin(m)) &&
                m.status !== "removed" &&
                m.status !== "ended",
            )
            .flatMap((m) => [m.userId, m.id, m.email?.toLowerCase()].filter(Boolean) as string[]),
          ...(myOrg?.admins || []).flatMap((a) =>
            [a.userId, a.id, a.email?.toLowerCase()].filter(Boolean) as string[],
          ),
        ]);
        const orgLinkedRecipients = allUsers.filter(
          (u) =>
            u.role !== "super_admin" &&
            u.email?.toLowerCase() !== "ekenehq@gmail.com" &&
            Boolean(u.paystackSubaccount?.subaccount_code) &&
            (orgIds.has(u.orgId || "") ||
              orgCourseInstructorIds.has(u.id) ||
              orgMemberInstructorKeys.has(u.id) ||
              (u.email && orgMemberInstructorKeys.has(u.email.toLowerCase()))),
        ).length;
        const orgSplitGroupCount = payrollSplitGroups.filter(
          (g) => !g.orgId || orgIds.has(g.orgId),
        ).length;
        const orgPayoutCount = payrollDisbursements.filter(
          (d) => (!d.orgId || orgIds.has(d.orgId)) && d.status === "success",
        ).length;

        return (
          <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center space-x-2">
                <Banknote className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                  Instructor Payroll &amp; Batch Payouts
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Add instructors to a payroll cart, enter each salary amount, and pay everyone in a single checkout or corporate bank transfer—every instructor receives their exact share automatically in their own payout account, with digital payslips issued.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                <span>{orgLinkedRecipients} Instructors Ready for Payout</span>
                <span>•</span>
                <span>{orgSplitGroupCount} Payroll Groups</span>
                <span>•</span>
                <span>{orgPayoutCount} Completed Payouts</span>
              </div>
            </div>

            <Link
              to="/payroll"
              className="px-5 py-3 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition flex items-center space-x-2 shrink-0 self-start md:self-center shadow-xs"
            >
              <Banknote className="w-4 h-4" />
              <span>Manage Payroll &amp; Pay Salaries</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        );
      })()}

      {/* Basic Education School-Level Report Cards, Broadsheets & Class Promotion */}
      {isOrganizationOrAdmin && myOrg?.orgType === "basic" && (
          <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center space-x-2">
                <FileSpreadsheet className="w-5 h-5 text-[#0078d4] dark:text-[#04a4ec]" />
                <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                  Report Cards, Master Broadsheets &amp; Class Promotion
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Manage unified class-arm rosters &amp; electives, auto-sync
                Backpack assessments &amp; attendance, approve results through
                the Subject Teacher → Form Teacher → Principal workflow, enforce
                fee clearance, print A4/A3 broadsheets &amp; QR-verified report
                cards, and run End-of-Year Class Promotion.
              </p>
            </div>

            <Link
              to={`/report-cards${myOrg?.id ? `?orgId=${encodeURIComponent(myOrg.id)}` : ""}`}
              className="px-5 py-3 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition flex items-center space-x-2 shrink-0 self-start md:self-center shadow-xs"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Open School Results Hub</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

      {/* Higher Education Academic Registry, Course Registration, Senate Broadsheets & Official Transcripts */}
      {isOrganizationOrAdmin && myOrg?.orgType === "higher" && (
          <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center space-x-2">
                <GraduationCap className="w-5 h-5 text-[#0078d4] dark:text-[#04a4ec]" />
                <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
                  Higher Education Registry, Senate Broadsheets &amp; Transcripts
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Manage Faculty → Department → Degree Programmes, semester Course
                Registration with credit-load caps &amp; automatic carryover
                flagging, itemized departmental fees &amp; Exam Clearance
                Dockets, Lecturer → HOD → Senate grade approval, Senate
                Broadsheets, and QR-verifiable Transcripts &amp; Degree
                Certificates.
              </p>
            </div>

            <Link
              to={`/higher-ed${myOrg?.id ? `?orgId=${encodeURIComponent(myOrg.id)}` : ""}`}
              className="px-5 py-3 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition flex items-center space-x-2 shrink-0 self-start md:self-center shadow-xs"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Open Academic Registry</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}

      {/* Student Applications & Review Board */}
      <div
        id="dashboard-admissions-section"
        className="scroll-mt-24 bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm"
      >
        <div className="p-6 sm:p-8 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center">
              <Clock className="w-5 h-5 mr-2 text-indigo-500" />
              Admissions & Document Review Board
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Review submitted student requirement documents, verify
              qualifications, and approve admission.
            </p>
          </div>
          <span className="px-3.5 py-1.5 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-bold rounded-full shrink-0 self-start sm:self-auto border border-indigo-500/20">
            {orgRequests.filter((r) => r.status === "pending").length} Pending
            Review
          </span>
        </div>

        {orgRequests.length === 0 ? (
          <div className="p-12 text-center text-slate-500 dark:text-slate-400 text-sm">
            No student enrolment applications received yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {orgRequests.map((req) => {
              const hasDocs =
                req.documents && Object.keys(req.documents).length > 0;
              return (
                <div
                  key={req.id}
                  className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-700/20 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-3 flex-wrap">
                      <p className="font-bold text-slate-900 dark:text-white text-base">
                        {req.userName || "Applicant"}
                      </p>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          req.status === "pending"
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                            : req.status === "approved"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                              : req.status === "cancelled"
                                ? "bg-slate-200 dark:bg-slate-800 text-slate-500 border border-slate-300 dark:border-slate-700"
                                : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                        }`}
                      >
                        {req.status.toUpperCase()}
                      </span>
                      {hasDocs && (
                        <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-md text-[10px] font-bold border border-indigo-200 dark:border-indigo-800">
                          {Object.keys(req.documents!).length} Documents
                          Attached
                        </span>
                      )}
                      {req.accommodations?.enabled && (
                        <span className="px-2 py-0.5 bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-300 rounded-md text-[10px] font-bold border border-purple-200 dark:border-purple-800 flex items-center">
                          <Accessibility className="w-3 h-3 mr-1" />
                          Accommodation Plan (
                          {req.accommodations.examTimeMultiplier || 1.0}x Time)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Applied for{" "}
                      <span className="text-slate-800 dark:text-slate-200 font-semibold">
                        {req.courseTitle}
                      </span>
                      {req.sessionName && (
                        <span className="ml-2 px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded text-[10px] font-semibold">
                          Intake: {req.sessionName}
                        </span>
                      )}
                      {req.reapplicationHistory &&
                        req.reapplicationHistory.length > 0 && (
                          <span className="ml-2 px-2 py-0.5 bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 rounded text-[10px] font-bold border border-purple-200 dark:border-purple-800">
                            Reapplication #{req.reapplicationHistory.length + 1}
                          </span>
                        )}
                      {(() => {
                        const matchingMember = orgMembers.find(
                          (m) =>
                            m.role === "student" &&
                            m.courseIds?.includes(req.courseId) &&
                            (m.userId === req.userId ||
                              m.id === req.userId ||
                              (req.userEmail &&
                                m.email?.toLowerCase() ===
                                  req.userEmail.toLowerCase())),
                        );
                        const reqWaived =
                          Boolean(req.feeWaived) ||
                          (matchingMember?.requiresPayment === false &&
                            req.paidViaBackpack !== true);
                        if (reqWaived) {
                          return (
                            <span className="ml-2 text-sky-600 dark:text-sky-400 font-semibold">
                              (Waiver)
                            </span>
                          );
                        }
                        return (
                          req.paymentMethod && (
                            <span className="ml-2 text-indigo-500 dark:text-indigo-400 font-medium">
                              (
                              {req.paymentMethod === "installment"
                                ? "Instalments"
                                : "Full Payment"}
                              )
                            </span>
                          )
                        );
                      })()}
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setSelectedReviewReq(req)}
                      className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-300 rounded-xl text-xs font-bold transition flex items-center border border-indigo-200 dark:border-indigo-800"
                    >
                      <Eye className="w-4 h-4 mr-1.5" /> Review Application &
                      Docs
                    </button>

                    {req.status === "pending" && (
                      <>
                        <button
                          onClick={() => {
                            const reqCourse = courses.find(
                              (c) => c.id === req.courseId,
                            );
                            const reqOrg = organizations.find((o) =>
                              doesOrgMatchId(o, req.orgId || reqCourse?.orgId || ""),
                            );
                            const reqBasicClass =
                              reqOrg?.orgType === "basic"
                                ? reqOrg.basicEducationConfig?.classes.find(
                                    (cls) =>
                                      (req.basicClassId &&
                                        cls.id === req.basicClassId) ||
                                      (reqCourse?.basicClassId &&
                                        cls.id === reqCourse.basicClassId) ||
                                      (req.basicClassName &&
                                        cls.name.toLowerCase() ===
                                          req.basicClassName.toLowerCase()) ||
                                      (reqCourse?.basicClassName &&
                                        cls.name.toLowerCase() ===
                                          reqCourse.basicClassName.toLowerCase()),
                                  )
                                : undefined;
                            const hasPreselectedArm = Boolean(
                              req.basicArmId || reqCourse?.basicArmId,
                            );
                            if (
                              reqBasicClass &&
                              (reqBasicClass.arms || []).length > 1 &&
                              !hasPreselectedArm
                            ) {
                              setSelectedReviewReq(req);
                              return;
                            }
                            const autoArm =
                              reqBasicClass?.arms.length === 1
                                ? reqBasicClass.arms[0]
                                : undefined;
                            void handleApproveEnrollmentRequest(
                              req,
                              reqBasicClass
                                ? {
                                    basicClassId: reqBasicClass.id,
                                    basicClassName: reqBasicClass.name,
                                    basicArmId:
                                      req.basicArmId ||
                                      reqCourse?.basicArmId ||
                                      autoArm?.id,
                                    basicArmName:
                                      req.basicArmName ||
                                      reqCourse?.basicArmName ||
                                      autoArm?.name,
                                  }
                                : undefined,
                            );
                          }}
                          className="p-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl transition"
                          title="Quick Approve"
                        >
                          <CheckCircle className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => setSelectedReviewReq(req)}
                          className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-xl transition"
                          title="Review with Feedback to Decline"
                        >
                          <XCircle className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Assessments Overview */}
      <AssessmentsOverview
        myCourses={myCourses}
        assessments={assessments}
        submissions={submissions}
      />

      {/* Organization Administration: Staff & Domain */}
      {isOrganizationOrAdmin && myOrg && (
        <div
          id="dashboard-staff-section"
          className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-2 gap-8"
        >
          <StaffManagement organization={myOrg} />
          <DomainVerificationCard organization={myOrg} />
        </div>
      )}

      {/* Courses Overview & Admission Session Controls */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-6 sm:p-8 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2.5">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Active Courses & Admission Sessions
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Control intake sessions, open/close admissions, and configure
              deadlines.
            </p>
          </div>
          <div className="flex items-center space-x-2">
            {(() => {
              const targetAcademicOrg =
                myOrg ||
                organizations.find(
                  (o) =>
                    requiresAcademicSetup(o.orgType) &&
                    myOrgMemberRecords.some(
                      (m) =>
                        doesOrgMatchId(o, m.orgId) &&
                        m.role === "instructor" &&
                        m.status !== "removed" &&
                        m.status !== "ended",
                    ),
                ) ||
                null;
              const isSetupIncompleteForAdd = Boolean(
                targetAcademicOrg &&
                  requiresAcademicSetup(targetAcademicOrg.orgType) &&
                  !isAcademicSetupComplete(targetAcademicOrg, currentUser),
              );

              if (isSetupIncompleteForAdd) {
                return (
                  <button
                    type="button"
                    onClick={() => setShowAcademicSetupGateModal(true)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer"
                  >
                    + Add Course
                  </button>
                );
              }
              return (
                <Link
                  to="/upload-course"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
                >
                  + Add Course
                </Link>
              );
            })()}
          </div>
        </div>

        {/* Persistent Pre-Configured Academic Setup Filter Bar for Staff & Organization */}
        {(() => {
          const targetAcademicOrg =
            myOrg ||
            organizations.find(
              (o) =>
                requiresAcademicSetup(o.orgType) &&
                myOrgMemberRecords.some(
                  (m) =>
                    doesOrgMatchId(o, m.orgId) &&
                    m.role === "instructor" &&
                    m.status !== "removed" &&
                    m.status !== "ended",
                ),
            ) ||
            null;
          if (
            !targetAcademicOrg ||
            !requiresAcademicSetup(targetAcademicOrg.orgType) ||
            !isAcademicSetupComplete(targetAcademicOrg, currentUser)
          ) {
            return null;
          }
          return (
            <AcademicContextSelectorBar
              mode="filter"
              organization={targetAcademicOrg}
              basicConfig={
                targetAcademicOrg.orgType === "basic"
                  ? targetAcademicOrg.basicEducationConfig
                  : undefined
              }
              higherConfig={
                targetAcademicOrg.orgType === "higher"
                  ? targetAcademicOrg.higherEducationConfig
                  : undefined
              }
              basicSelection={dashBasicFilter}
              onBasicChange={setDashBasicFilter}
              higherSelection={dashHigherFilter}
              onHigherChange={setDashHigherFilter}
            />
          );
        })()}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {myCourses
            .filter((course) => {
              if (dashBasicFilter.sessionId && course.basicSessionId && course.basicSessionId !== dashBasicFilter.sessionId) return false;
              if (dashBasicFilter.classId && course.basicClassId !== dashBasicFilter.classId) return false;
              if (dashBasicFilter.armId && course.basicArmId !== dashBasicFilter.armId) return false;
              if (dashBasicFilter.termId && course.basicTermId && course.basicTermId !== dashBasicFilter.termId) return false;
              if (dashBasicFilter.subjectName && course.basicSubjectName !== dashBasicFilter.subjectName) return false;
              if (dashHigherFilter.sessionId && course.higherSessionId && course.higherSessionId !== dashHigherFilter.sessionId) return false;
              if (dashHigherFilter.facultyId && course.higherFacultyId !== dashHigherFilter.facultyId) return false;
              if (dashHigherFilter.departmentId && course.higherDepartmentId !== dashHigherFilter.departmentId) return false;
              if (dashHigherFilter.programId && course.higherProgramId !== dashHigherFilter.programId) return false;
              if (dashHigherFilter.level && course.higherLevel !== dashHigherFilter.level) return false;
              if (dashHigherFilter.periodId && course.higherPeriodId !== dashHigherFilter.periodId) return false;
              if (dashHigherFilter.catalogCourseId && course.higherCatalogCourseId !== dashHigherFilter.catalogCourseId) return false;
              return true;
            })
            .map((course) => {
            const isOpen = course.admissionStatus !== "closed";
            return (
              <div
                key={course.id}
                className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 rounded-2xl flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                      {course.title}
                    </h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isCourseApproved(course) && (
                        <span
                          className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                            getCourseApprovalStatus(course) === "rejected"
                              ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {getCourseApprovalStatus(course) === "rejected"
                            ? "Declined"
                            : "Pending Approval"}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                          isOpen
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                            : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                        }`}
                      >
                        {isOpen ? (
                          <>
                            <DoorOpen className="w-3 h-3 mr-1" /> Open
                          </>
                        ) : (
                          <>
                            <DoorClosed className="w-3 h-3 mr-1" /> Closed
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                    {course.modules.length} Modules • {course.currency}{" "}
                    {course.price.toLocaleString()}
                  </p>
                  <div className="text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/80 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60 flex items-center justify-between">
                    <span className="font-medium truncate">
                      Active Intake:{" "}
                      <strong className="text-indigo-600 dark:text-indigo-400">
                        {course.activeSessionName || "Current Session"}
                      </strong>
                    </span>
                    {isCourseOwner(course) && (
                      <button
                        onClick={() => setSelectedCourseForSessions(course)}
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center shrink-0 ml-2"
                      >
                        <Settings2 className="w-3.5 h-3.5 mr-1" /> Sessions
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                  {isCourseOwner(course) ? (
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={async () => {
                          if (isOpen) {
                            await closeCourseAdmission(course.id);
                          } else {
                            await openCourseAdmission(
                              course.id,
                              course.activeSessionId,
                            );
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition border ${
                          isOpen
                            ? "bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800 hover:bg-red-100"
                            : "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {isOpen ? "Close Admission" : "Open Admission"}
                      </button>
                      {isCourseOwner(course) && (
                        <button
                          type="button"
                          onClick={() => setCourseToDelete(course)}
                          className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-lg font-bold text-xs transition cursor-pointer"
                          title="Delete course permanently"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500 font-medium italic">
                      Managed by Organisation
                    </span>
                  )}
                  <Link
                    to={`/course/${course.id}`}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
                  >
                    View Classroom &rarr;
                  </Link>
                  {/* <div className="flex items-center space-x-3">
                    <Link
                      to={`/course/${course.id}`}
                      className="text-slate-500 dark:text-slate-400 hover:underline font-bold"
                    >
                      Assessments
                    </Link>
                    <Link
                      to={`/course/${course.id}`}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
                    >
                      View Classroom &rarr;
                    </Link>
                  </div> */}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {selectedReviewReq && (
        <StudentReviewModal
          request={selectedReviewReq}
          course={courses.find((c) => c.id === selectedReviewReq.courseId)}
          onClose={() => setSelectedReviewReq(null)}
          onApprove={(_id, basicPlacement) => {
            void handleApproveEnrollmentRequest(
              selectedReviewReq,
              basicPlacement,
            );
          }}
          onReject={(id, reason) =>
            updateEnrollmentRequest(id, "rejected", undefined, reason)
          }
          onSuggestAlternateProgram={(_id, suggestion) => {
            void handleSuggestAlternateProgram(selectedReviewReq, suggestion);
          }}
        />
      )}

      {selectedCourseForSessions && (
        <AdmissionSessionManagerModal
          course={selectedCourseForSessions}
          onClose={() => setSelectedCourseForSessions(null)}
        />
      )}

      {joiningInvite && (
        <CourseJoinModal
          course={joiningInvite.course}
          invite={joiningInvite.invite}
          onClose={() => setJoiningInvite(null)}
          onJoinSuccess={() => setJoiningInvite(null)}
        />
      )}

      {reapplyReq && courses.find((c) => c.id === reapplyReq.courseId) && (
        <EnrollmentModal
          course={courses.find((c) => c.id === reapplyReq.courseId)!}
          isReapplication={true}
          previousRequest={reapplyReq}
          onClose={() => setReapplyReq(null)}
          onEnroll={async (
            paymentMethod,
            documents,
            additionalDocs,
            studentNotes,
            sessionId,
            sessionName,
            accommodations,
            higherProgramMeta,
          ) => {
            if (!currentUser || currentUser.role !== "student") return;
            const course = courses.find((c) => c.id === reapplyReq.courseId)!;
            await addEnrollmentRequest({
              id: generateId("req"),
              userId: currentUser.id,
              userName: currentUser.name,
              userEmail: currentUser.email,
              orgId: course.orgId,
              courseId: course.id,
              courseTitle: higherProgramMeta?.higherProgramName || course.title,
              ...(course.basicClassId ? { basicClassId: course.basicClassId } : {}),
              ...(course.basicClassName
                ? { basicClassName: course.basicClassName }
                : {}),
              ...(course.basicArmId ? { basicArmId: course.basicArmId } : {}),
              ...(course.basicArmName ? { basicArmName: course.basicArmName } : {}),
              ...(higherProgramMeta || {}),
              status: "pending",
              paymentMethod,
              documents,
              additionalDocuments: additionalDocs,
              studentNotes,
              sessionId,
              sessionName,
              accommodations,
              appliedAt: new Date().toISOString(),
            });
            setReapplyReq(null);
          }}
        />
      )}

      {/* Academic Setup Required Modal when clicking + Add Course before setup is complete */}
      {showAcademicSetupGateModal && (
        <AcademicSetupRequiredPrompt
          organization={
            myOrg ||
            organizations.find(
              (o) =>
                requiresAcademicSetup(o.orgType) &&
                myOrgMemberRecords.some(
                  (m) => doesOrgMatchId(o, m.orgId) && m.role === "instructor",
                ),
            ) ||
            null
          }
          orgTypeFallback={
            currentUser.orgType === "higher" ? "higher" : "basic"
          }
          variant="modal"
          onClose={() => setShowAcademicSetupGateModal(false)}
        />
      )}

      {/* Faculty Duty Terminal Modal */}
      {showDutyModal && (
        <TeacherDutyModal
          isOpen={showDutyModal}
          onClose={() => setShowDutyModal(false)}
        />
      )}

      {/* Course Delete Confirmation Modal */}
      {courseToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-4 text-center">
            <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-2xl flex items-center justify-center mx-auto border border-red-500/20">
              <Trash2 className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Delete Course Permanently?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
                Are you sure you want to delete <strong className="text-slate-800 dark:text-slate-200">"{courseToDelete.title}"</strong>? This will permanently remove the course, its syllabus modules, admission sessions, and learning materials.
              </p>
              <div className="mt-3 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-600 dark:text-red-400 text-left font-semibold flex items-start space-x-2.5">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <span className="block font-bold">⚠️ Warning: Deletion is Permanent</span>
                  This action cannot be undone. All course content, modules, enrolments, and learning materials will be permanently erased.
                </div>
              </div>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={deletingCourse}
                onClick={() => setCourseToDelete(null)}
                className="flex-1 py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingCourse}
                onClick={async () => {
                  setDeletingCourse(true);
                  try {
                    await deleteCourse(courseToDelete.id);
                    setCourseToDelete(null);
                  } catch (err) {
                    console.error("Failed to delete course:", err);
                  } finally {
                    setDeletingCourse(false);
                  }
                }}
                className="flex-1 py-2.5 px-4 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-md shadow-red-600/20 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {deletingCourse ? "Deleting..." : "Yes, Delete Course"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
