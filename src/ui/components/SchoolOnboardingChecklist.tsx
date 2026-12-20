import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  Flag,
  GraduationCap,
  Layers,
  Lock,
  Settings,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import type {
  Course,
  EnrollmentRequest,
  Organization,
  OrgMember,
  User,
} from "../../types";
import {
  buildAcademicSetupSettingsUrl,
  buildRecommendedQuickUnlockPayload,
  hasHigherEdCatalogCourse,
  isAcademicSetupComplete,
} from "../../lib/academicSetup";
import { doesOrgMatchId, isOrgMemberAdmin } from "../../lib/orgPermissions";

interface SchoolOnboardingChecklistProps {
  organization: Organization;
  currentUser: User;
  courses: Course[];
  orgMembers: OrgMember[];
  enrollmentRequests: EnrollmentRequest[];
  onQuickApplyAcademicPreset?: (
    orgId: string,
    payload: ReturnType<typeof buildRecommendedQuickUnlockPayload>,
  ) => Promise<void>;
}

interface ChecklistStep {
  id: string;
  order: number;
  title: string;
  shortTitle: string;
  description: string;
  statusDetail: string;
  completed: boolean;
  prerequisiteLabel?: string;
  blockedByPrerequisite?: boolean;
  actionLabel: string;
  to?: string;
  scrollTargetId?: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const SchoolOnboardingChecklist: React.FC<
  SchoolOnboardingChecklistProps
> = ({
  organization,
  currentUser,
  courses,
  orgMembers,
  enrollmentRequests,
  onQuickApplyAcademicPreset,
}) => {
  const isHigher = organization.orgType === "higher";
  const storageKey = `bp_school_checklist_collapsed_${organization.id}`;

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  const [quickApplying, setQuickApplying] = useState(false);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const steps: ChecklistStep[] = useMemo(() => {
    const basicCfg = organization.basicEducationConfig;
    const higherCfg = organization.higherEducationConfig;
    const orgIdParam = encodeURIComponent(organization.id);
    const academicSettingsUrl = buildAcademicSetupSettingsUrl(organization.id);
    const paystackSettingsUrl = `/settings?tab=institution&section=paystack&orgId=${orgIdParam}`;
    const resultsHubUrl = isHigher
      ? `/higher-ed?orgId=${orgIdParam}`
      : `/report-cards?orgId=${orgIdParam}`;

    // 1. Academic Setup (preset, active session/term or semester, grading scale)
    const hasAcademicBase = isHigher
      ? Boolean(
          organization.academicSetupCompleted &&
            higherCfg &&
            (higherCfg.sessions || []).length > 0 &&
            higherCfg.activeSessionId,
        )
      : Boolean(
          organization.academicSetupCompleted &&
            basicCfg &&
            (basicCfg.sessions || []).length > 0 &&
            basicCfg.activeSessionId,
        );
    const fullAcademicSetupReady = isAcademicSetupComplete(
      organization,
      currentUser,
    );

    // 2. Classes / Programs
    const basicClassCount = basicCfg?.classes?.length || 0;
    const higherProgramCount = (higherCfg?.faculties || []).reduce(
      (sum, f) =>
        sum +
        (f.departments || []).reduce(
          (dSum, d) => dSum + (d.programs || []).length,
          0,
        ),
      0,
    );
    const hasClassesOrPrograms = isHigher
      ? higherProgramCount > 0
      : basicClassCount > 0;

    // 3. Milestones
    const basicMilestoneCount = (basicCfg?.classes || []).filter((c) =>
      Boolean(c.isMilestoneClass),
    ).length;
    const higherMilestoneCount = (higherCfg?.faculties || []).reduce(
      (sum, f) =>
        sum +
        (f.departments || []).reduce(
          (dSum, d) =>
            dSum +
            (d.programs || []).reduce(
              (pSum, p) => pSum + (p.levelMilestones?.length || 0),
              0,
            ),
          0,
        ),
      0,
    );
    const hasMilestoneCertificate = isHigher
      ? Boolean(higherCfg?.milestoneCertificateConfig?.enabled)
      : Boolean(basicCfg?.milestoneCertificateConfig?.enabled);
    const hasMilestones = isHigher
      ? higherMilestoneCount > 0 || hasMilestoneCertificate
      : basicMilestoneCount > 0 || hasMilestoneCertificate;

    // 4. Staff / Instructors
    const staffCount =
      orgMembers.filter(
        (m) =>
          doesOrgMatchId(organization, m.orgId) &&
          (m.role === "instructor" || isOrgMemberAdmin(m)) &&
          m.status !== "removed" &&
          m.status !== "ended",
      ).length + (organization.admins?.length || 0);
    const hasStaff = staffCount > 0;

    // 5. Catalog / Courses
    const orgCourses = courses.filter((c) =>
      doesOrgMatchId(organization, c.orgId),
    );
    const hasHigherCatalog = isHigher ? hasHigherEdCatalogCourse(higherCfg) : true;
    const hasCatalogAndCourses = isHigher
      ? hasHigherCatalog && orgCourses.length > 0
      : orgCourses.length > 0;

    // 6. Admissions
    const orgCourseIds = new Set(orgCourses.map((c) => c.id));
    const orgRequestsCount = enrollmentRequests.filter((r) =>
      orgCourseIds.has(r.courseId),
    ).length;
    const orgStudentsCount = orgMembers.filter(
      (m) =>
        doesOrgMatchId(organization, m.orgId) &&
        m.role === "student" &&
        m.status !== "removed" &&
        m.status !== "ended",
    ).length;
    const rosterStudentsCount = isHigher
      ? higherCfg?.students?.length || 0
      : (basicCfg?.classes || []).reduce(
          (sum, cls) =>
            sum +
            (cls.arms || []).reduce(
              (aSum, arm) => aSum + (arm.students?.length || 0),
              0,
            ),
          0,
        );
    const hasOpenAdmissionSession = orgCourses.some((c) =>
      (c.admissionSessions || []).some((s) => s.status === "open"),
    );
    const hasAdmissions =
      orgRequestsCount > 0 ||
      orgStudentsCount > 0 ||
      rosterStudentsCount > 0 ||
      hasOpenAdmissionSession;

    // 7. Paystack Subaccount
    const subaccountCode =
      organization.paystackSubaccount?.subaccount_code ||
      (currentUser.role === "organization"
        ? currentUser.paystackSubaccount?.subaccount_code
        : undefined);
    const hasPaystack = Boolean(subaccountCode);

    // 8. Report Cards / Certificates
    const hasResultsOrCerts = isHigher
      ? Boolean(
          higherCfg?.branding?.registrarName ||
            higherCfg?.branding?.motto ||
            higherCfg?.milestoneCertificateConfig?.enabled ||
            (higherCfg?.students?.length || 0) > 0,
        )
      : Boolean(
          (basicCfg?.termRecords?.length || 0) > 0 ||
            basicCfg?.reportCardConfig?.principalName ||
            basicCfg?.reportCardConfig?.schoolMotto ||
            basicCfg?.milestoneCertificateConfig?.enabled,
        );

    return [
      {
        id: "academic-setup",
        order: 1,
        title: "Academic Setup",
        shortTitle: "Academic Setup",
        description: isHigher
          ? "Select your country academic preset, active session/semester, and GPA grading scale."
          : "Select your country curriculum preset, active session/term, and grading weights.",
        statusDetail: hasAcademicBase
          ? isHigher
            ? `${higherCfg?.systemName || "Preset"} active`
            : `${basicCfg?.systemName || "Preset"} active`
          : "Required first to unlock courses and grading",
        completed: hasAcademicBase,
        actionLabel: hasAcademicBase ? "Review Setup" : "Configure Academic Setup",
        to: academicSettingsUrl,
        icon: Settings,
      },
      {
        id: "classes-programs",
        order: 2,
        title: isHigher ? "Faculties & Programmes" : "Classes & Arms",
        shortTitle: isHigher ? "Programmes" : "Classes",
        description: isHigher
          ? "Structure Faculties, Departments, Degree Programmes, and level progression."
          : "Configure grade levels, class arms (e.g. A/B/Science), and subject tracks.",
        statusDetail: hasClassesOrPrograms
          ? isHigher
            ? `${higherProgramCount} programme${higherProgramCount === 1 ? "" : "s"} configured`
            : `${basicClassCount} class level${basicClassCount === 1 ? "" : "s"} configured`
          : isHigher
            ? "Add at least one Faculty, Department & Programme"
            : "Add your school's grade levels and arms",
        completed: hasClassesOrPrograms,
        prerequisiteLabel: "Complete Academic Setup first",
        blockedByPrerequisite: !hasAcademicBase,
        actionLabel: hasClassesOrPrograms
          ? isHigher
            ? "Manage Programmes"
            : "Manage Classes"
          : isHigher
            ? "Set Up Programmes"
            : "Set Up Classes",
        to: academicSettingsUrl,
        icon: Layers,
      },
      {
        id: "milestones",
        order: 3,
        title: "Academic Milestones",
        shortTitle: "Milestones",
        description: isHigher
          ? "Mark level progression milestones and graduation certificate rules per programme."
          : "Tag exit/graduation milestone classes (e.g. Primary 6, JSS 3, SS 3) and certificates.",
        statusDetail: hasMilestones
          ? isHigher
            ? higherMilestoneCount > 0
              ? `${higherMilestoneCount} level milestone${higherMilestoneCount === 1 ? "" : "s"} active`
              : "Milestone certificates enabled"
            : basicMilestoneCount > 0
              ? `${basicMilestoneCount} milestone class${basicMilestoneCount === 1 ? "" : "es"} tagged`
              : "Milestone certificates enabled"
          : "Define milestone classes/levels for automatic certificates",
        completed: hasMilestones,
        prerequisiteLabel: isHigher
          ? "Set up Programmes first"
          : "Set up Classes first",
        blockedByPrerequisite: !hasClassesOrPrograms,
        actionLabel: hasMilestones ? "Edit Milestones" : "Configure Milestones",
        to: academicSettingsUrl,
        icon: Flag,
      },
      {
        id: "staff-instructors",
        order: 4,
        title: "Staff & Instructors",
        shortTitle: "Staff",
        description:
          "Invite teachers, lecturers, HODs, or administrators so they can teach and grade.",
        statusDetail: hasStaff
          ? `${staffCount} staff / admin member${staffCount === 1 ? "" : "s"} added`
          : "Invite your first teacher, lecturer, or school admin",
        completed: hasStaff,
        actionLabel: hasStaff ? "Manage Staff" : "Invite Staff / Instructors",
        scrollTargetId: "dashboard-staff-section",
        icon: Users,
      },
      {
        id: "catalog-courses",
        order: 5,
        title: isHigher ? "Course Catalogue & Classrooms" : "Subjects & Courses",
        shortTitle: "Catalog / Courses",
        description: isHigher
          ? "Add credit-unit courses to your programme catalogue, then publish live course classrooms."
          : "Create your first subject/course so students can view content, live classes, and quizzes.",
        statusDetail: hasCatalogAndCourses
          ? `${orgCourses.length} active course${orgCourses.length === 1 ? "" : "s"} published`
          : isHigher && !hasHigherCatalog
            ? "Add at least 1 catalogue course in Academic Setup first"
            : "Publish your first course in the Course Creator",
        completed: hasCatalogAndCourses,
        prerequisiteLabel: !fullAcademicSetupReady
          ? isHigher
            ? "Finish Academic Setup & add a catalogue course first"
            : "Complete Academic Setup & Classes first"
          : undefined,
        blockedByPrerequisite: !fullAcademicSetupReady,
        actionLabel: !fullAcademicSetupReady
          ? "Finish Setup First"
          : hasCatalogAndCourses
            ? "Add Another Course"
            : "Create First Course",
        to: !fullAcademicSetupReady ? academicSettingsUrl : "/upload-course",
        icon: BookOpen,
      },
      {
        id: "admissions",
        order: 6,
        title: "Student Admissions",
        shortTitle: "Admissions",
        description:
          "Open an intake session, enrol or invite students, and review admission documents.",
        statusDetail: hasAdmissions
          ? `${orgStudentsCount + rosterStudentsCount} student${orgStudentsCount + rosterStudentsCount === 1 ? "" : "s"} · ${orgRequestsCount} application${orgRequestsCount === 1 ? "" : "s"}`
          : "Open admissions or review incoming student applications",
        completed: hasAdmissions,
        prerequisiteLabel: "Publish at least one course first",
        blockedByPrerequisite: !hasCatalogAndCourses,
        actionLabel: hasAdmissions ? "View Admissions" : "Open Admissions Board",
        scrollTargetId: "dashboard-admissions-section",
        icon: UserCheck,
      },
      {
        id: "paystack-subaccount",
        order: 7,
        title: "Payout Bank Account",
        shortTitle: "Payout Account",
        description:
          "Connect your institution's payout bank account to receive tuition and course fees directly.",
        statusDetail: hasPaystack
          ? "Direct payout bank account connected"
          : "Required before collecting paid tuition (optional for free courses)",
        completed: hasPaystack,
        actionLabel: hasPaystack ? "View Payout Account" : "Connect Bank Account",
        to: paystackSettingsUrl,
        icon: CreditCard,
      },
      {
        id: "report-cards-certificates",
        order: 8,
        title: isHigher
          ? "Broadsheets, Transcripts & Certificates"
          : "Report Cards & Certificates",
        shortTitle: isHigher ? "Transcripts & Certs" : "Report Cards",
        description: isHigher
          ? "Configure Registrar branding, Senate broadsheets, GPA transcripts, and QR certificates."
          : "Customise Principal sign-off, school motto, master broadsheets, and QR report cards.",
        statusDetail: hasResultsOrCerts
          ? isHigher
            ? "Academic Registry & transcript branding ready"
            : "School Results Hub & report card branding ready"
          : isHigher
            ? "Open Academic Registry to finish branding & transcripts"
            : "Open School Results Hub to configure report cards",
        completed: hasResultsOrCerts,
        prerequisiteLabel: "Complete Academic Setup first",
        blockedByPrerequisite: !hasAcademicBase,
        actionLabel: isHigher ? "Open Academic Registry" : "Open School Results Hub",
        to: resultsHubUrl,
        icon: isHigher ? Award : FileSpreadsheet,
      },
    ];
  }, [organization, currentUser, courses, orgMembers, enrollmentRequests, isHigher]);

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);
  const allComplete = completedCount === totalCount;
  const nextStep = steps.find((s) => !s.completed) || null;

  const handleScrollTo = (targetId: string) => {
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleQuickPreset = async () => {
    if (!onQuickApplyAcademicPreset) return;
    setQuickApplying(true);
    try {
      const payload = buildRecommendedQuickUnlockPayload(
        organization,
        isHigher ? "higher" : "basic",
        currentUser?.name,
        currentUser?.location,
        currentUser?.baseCurrency,
      );
      await onQuickApplyAcademicPreset(organization.id, payload);
    } catch (err) {
      console.error("Failed to quick-apply academic preset:", err);
    } finally {
      setQuickApplying(false);
    }
  };

  return (
    <section
      aria-label="School Setup Checklist"
      className="bg-white dark:bg-slate-800 rounded-3xl border border-[#b8daf4] dark:border-[#1e3a52] shadow-sm overflow-hidden"
    >
      {/* Header bar */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-[#f0f7fd] via-white to-[#f0f7fd]/60 dark:from-[#0f2231] dark:via-slate-800 dark:to-[#132838]/70 border-b border-[#d6e9f8] dark:border-[#1e3a52]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0078d4]/10 dark:bg-[#04a4ec]/15 border border-[#0078d4]/20 dark:border-[#04a4ec]/30 text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
              {isHigher ? (
                <GraduationCap className="w-5 h-5" />
              ) : (
                <ClipboardCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                  {allComplete
                    ? "School Setup Complete"
                    : "School Launch Checklist — Guided Next Steps"}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0078d4]/10 dark:bg-[#04a4ec]/15 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20">
                  {isHigher ? "Higher Education" : "Basic Education"}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {allComplete
                  ? `All ${totalCount} institutional milestones are configured for ${organization.name}. You can revisit any stage anytime.`
                  : "Follow this exact order from day one so every prerequisite is ready before opening classes, admissions, and results."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-center shrink-0">
            <div className="text-right">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                {completedCount} of {totalCount} done
              </div>
              <div className="w-28 h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden mt-1">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    allComplete ? "bg-emerald-500" : "bg-[#0078d4] dark:bg-[#04a4ec]"
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={toggleCollapsed}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
              aria-expanded={!collapsed}
            >
              <span>{collapsed ? "Show Steps" : "Hide"}</span>
              {collapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Highlighted Recommended Next Step Banner (visible even when collapsed if incomplete!) */}
        {nextStep && (
          <div className="mt-4 p-4 rounded-2xl bg-white dark:bg-slate-900/70 border border-[#0078d4]/30 dark:border-[#04a4ec]/30 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-[#0078d4] text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                {nextStep.order}
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
                  Recommended Next Step · Step {nextStep.order} of {totalCount}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  {nextStep.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {nextStep.description}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {nextStep.id === "academic-setup" && onQuickApplyAcademicPreset && (
                <button
                  type="button"
                  disabled={quickApplying}
                  onClick={handleQuickPreset}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {quickApplying ? "Applying Preset..." : "1-Click Recommended Preset"}
                  </span>
                </button>
              )}

              {nextStep.to ? (
                <Link
                  to={nextStep.to}
                  className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow-xs"
                >
                  <span>{nextStep.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              ) : nextStep.scrollTargetId ? (
                <button
                  type="button"
                  onClick={() => handleScrollTo(nextStep.scrollTargetId!)}
                  className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>{nextStep.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Full 8-step interactive grid */}
      {!collapsed && (
        <div className="p-5 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {steps.map((step) => {
              const Icon = step.icon;
              const isCurrentNext = nextStep?.id === step.id;
              return (
                <div
                  key={step.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                    step.completed
                      ? "bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50"
                      : isCurrentNext
                        ? "bg-[#f0f7fd] dark:bg-[#0f2231] border-[#0078d4] dark:border-[#04a4ec] ring-1 ring-[#0078d4]/20"
                        : step.blockedByPrerequisite
                          ? "bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-700/60 opacity-85"
                          : "bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                            step.completed
                              ? "bg-emerald-600 text-white"
                              : isCurrentNext
                                ? "bg-[#0078d4] text-white"
                                : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {step.completed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            step.order
                          )}
                        </span>
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            step.completed
                              ? "text-emerald-600 dark:text-emerald-400"
                              : isCurrentNext
                                ? "text-[#0078d4] dark:text-[#04a4ec]"
                                : "text-slate-400 dark:text-slate-500"
                          }`}
                        />
                      </div>

                      {step.completed ? (
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                          Done
                        </span>
                      ) : isCurrentNext ? (
                        <span className="text-[10px] font-bold text-[#0078d4] dark:text-[#04a4ec] uppercase tracking-wide">
                          Next
                        </span>
                      ) : step.blockedByPrerequisite ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          <Lock className="w-3 h-3" />
                          <span>Prereq</span>
                        </span>
                      ) : null}
                    </div>

                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {step.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {step.statusDetail}
                      </p>
                      {step.blockedByPrerequisite && step.prerequisiteLabel && !step.completed && (
                        <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 mt-1">
                          {step.prerequisiteLabel}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-1">
                    {step.to ? (
                      <Link
                        to={step.to}
                        className={`inline-flex items-center gap-1 text-xs font-bold transition ${
                          step.completed
                            ? "text-emerald-700 dark:text-emerald-400 hover:underline"
                            : isCurrentNext
                              ? "text-[#0078d4] dark:text-[#04a4ec] hover:underline"
                              : "text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec]"
                        }`}
                      >
                        <span>{step.actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    ) : step.scrollTargetId ? (
                      <button
                        type="button"
                        onClick={() => handleScrollTo(step.scrollTargetId!)}
                        className={`inline-flex items-center gap-1 text-xs font-bold transition cursor-pointer ${
                          step.completed
                            ? "text-emerald-700 dark:text-emerald-400 hover:underline"
                            : isCurrentNext
                              ? "text-[#0078d4] dark:text-[#04a4ec] hover:underline"
                              : "text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec]"
                        }`}
                      >
                        <span>{step.actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
