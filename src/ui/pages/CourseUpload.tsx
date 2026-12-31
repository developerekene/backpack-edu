/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, useMemo } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { useAppContext } from "../../store/AppContext";
import { useAuth, getRoleSwitchCooldown, getRoleSwitchEligibility } from "../../store/AuthContext";
import {
  CourseModule,
  CourseModuleItem,
  CourseSection,
  CourseFAQ,
  BasicTermSyllabus,
} from "../../types";
import { PaystackSubaccountOnboarding } from "../components/PaystackSubaccountOnboarding";
import { SpeechToTextButton } from "../components/SpeechToTextButton";
import { FileUpload } from "../components/FileUpload";
import { CustomAlert } from "../components/CustomAlert";
import { RoleSwitchModal } from "../components/RoleSwitchModal";
import {
  AcademicContextSelectorBar,
  AcademicSetupRequiredPrompt,
} from "../components/AcademicSetupGateAndBar";
import { generateId } from "../../lib/id";
import { isSuperAdminUser } from "../../lib/approval";
import { dispatchFeedbackPrompt } from "../../lib/testimonials";
import { doesOrgMatchId, getUserAdminOrgs } from "../../lib/orgPermissions";
import {
  isAcademicSetupComplete,
  requiresAcademicSetup,
} from "../../lib/academicSetup";
import {
  createBasicEducationConfigFromPreset,
  inferCountryCodeFromLocation,
} from "../../data/basicEducationPresets";
import { buildBasicCourseTitle } from "../../lib/basicEnrollment";
import {
  formatShortYmd,
  getLocalTodayYmd,
  getNextDayYmd,
} from "../../lib/admissionPolicy";
import {
  deriveCertificateHeaderText,
  deriveCertificateQualificationTitle,
  encodeCustomQualificationType,
  getCustomQualificationTypeText,
  getQualificationSelectValue,
  getQualificationTypeMeta,
  getQualificationTypeOptions,
  isCustomQualificationType,
  isQualificationAllowedForOrg,
} from "../../lib/qualifications";
import {
  Plus,
  X,
  CheckCircle2,
  Building2,
  ShieldAlert,
  ArrowLeft,
  ArrowLeftRight,
  RotateCcw,
  Check,
  HeartHandshake,
  ArrowRight,
  BookOpen,
  Layers,
  FileText,
  Video,
  Link as LinkIcon,
  Trash2,
  ChevronDown,
  ChevronUp,
  Menu,
  Loader2,
  Search,
  Award,
  FolderOpen,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  createFreshTabDraftId,
  deleteScopedCourseDraft,
  getScopedCourseDraft,
  listScopedCourseDrafts,
  migrateLegacyCourseDraft,
  releaseDraftLock,
  resolveInitialTabDraftId,
  saveScopedCourseDraft,
  setTabActiveDraftId,
  touchDraftLock,
} from "../../lib/courseDrafts";

const CourseUpload = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { addCourse, orgMembers, organizations, courses, enrollmentRequests, updateOrgMember, notifySuperAdmins } = useAppContext();
  const { currentUser } = useAuth();
  const [showRoleSwitchModal, setShowRoleSwitchModal] = useState(false);

  const paramOrgId = searchParams.get("orgId") || "";
  const draftUserId = currentUser?.id || "anon";
  const initialOrgScope =
    currentUser?.role === "organization"
      ? currentUser.id
      : paramOrgId || "default";

  const [initialBootstrap] = useState(() => {
    migrateLegacyCourseDraft(draftUserId, initialOrgScope);
    const draftId = resolveInitialTabDraftId(draftUserId, initialOrgScope);
    const record = getScopedCourseDraft<any>(draftUserId, initialOrgScope, draftId);
    return {
      draftId,
      draft: record?.data || null,
    };
  });
  const initialDraft = initialBootstrap.draft;
  const [activeDraftId, setActiveDraftId] = useState<string>(initialBootstrap.draftId);
  const [draftListVersion, setDraftListVersion] = useState<number>(0);
  const [showDraftsMenu, setShowDraftsMenu] = useState<boolean>(false);
  const [showOptionalSettings, setShowOptionalSettings] = useState<boolean>(false);
  const paramSessionId = searchParams.get("sessionId") || "";
  const paramClassId = searchParams.get("classId") || "";
  const paramArmId = searchParams.get("armId") || "";
  const paramTermId = searchParams.get("termId") || "";
  const paramSubject = searchParams.get("subject") || "";
  const paramFacultyId = searchParams.get("facultyId") || "";
  const paramDeptId = searchParams.get("deptId") || "";
  const paramProgramId = searchParams.get("programId") || "";
  const paramLevel = searchParams.get("level") || "";
  const paramPeriodId = searchParams.get("periodId") || "";
  const paramCatalogCourseId = searchParams.get("catalogCourseId") || "";

  const [title, setTitle] = useState(() => initialDraft?.title || "");
  const [description, setDescription] = useState(() => initialDraft?.description || "");
  const [price, setPrice] = useState(() => initialDraft?.price || "");
  const [currency, setCurrency] = useState(() => initialDraft?.currency || "NGN");

  // Payment terms tick box state (select one or both)
  const [allowPayInFull, setAllowPayInFull] = useState(() => initialDraft?.allowPayInFull ?? true);
  const [allowInstallments, setAllowInstallments] = useState(() => initialDraft?.allowInstallments ?? true);
  const [installmentInterval, setInstallmentInterval] = useState<
    "weekly" | "monthly" | "custom"
  >(() => initialDraft?.installmentInterval || "monthly");
  const [customMilestonesText, setCustomMilestonesText] = useState(() => initialDraft?.customMilestonesText || "");

  // Vocational Education Funding & Admission Model
  const [fundingModel, setFundingModel] = useState<
    "direct_tuition" | "donations_sponsorships"
  >(() => initialDraft?.fundingModel || "direct_tuition");
  const [tuitionCostPerStudent, setTuitionCostPerStudent] = useState(() => initialDraft?.tuitionCostPerStudent || "");

  // Basic Education Academic Placement & Billing Cycle (Basic schools only)
  const [basicTuitionBilling, setBasicTuitionBilling] = useState<"" | "per_term" | "per_session">(
    () => initialDraft?.basicTuitionBilling || ""
  );
  const [basicSessionId, setBasicSessionId] = useState<string>(() => paramSessionId || initialDraft?.basicSessionId || "");
  const [basicClassId, setBasicClassId] = useState<string>(() => paramClassId || initialDraft?.basicClassId || "");
  const [basicArmId, setBasicArmId] = useState<string>(() => paramArmId || initialDraft?.basicArmId || "");
  const [basicTermId, setBasicTermId] = useState<string>(() => paramTermId || initialDraft?.basicTermId || "");
  const [basicSubjectName, setBasicSubjectName] = useState<string>(() => paramSubject || initialDraft?.basicSubjectName || "");
  const [basicTermOverviews, setBasicTermOverviews] = useState<Record<string, string>>(
    () => initialDraft?.basicTermOverviews || {}
  );
  const [activeSyllabusTermId, setActiveSyllabusTermId] = useState<string>(() => paramTermId || "all");
  const [useCustomBasicPlacement, setUseCustomBasicPlacement] = useState<boolean>(false);
  const [customBasicClass, setCustomBasicClass] = useState<string>("");
  const [customBasicArm, setCustomBasicArm] = useState<string>("");
  const [customBasicTerm, setCustomBasicTerm] = useState<string>("");
  const [customBasicSubject, setCustomBasicSubject] = useState<string>("");

  // Higher Education Academic Placement (Higher Ed Institutions only)
  const [higherSessionId, setHigherSessionId] = useState<string>(() => paramSessionId || initialDraft?.higherSessionId || "");
  const [higherFacultyId, setHigherFacultyId] = useState<string>(() => paramFacultyId || initialDraft?.higherFacultyId || "");
  const [higherDepartmentId, setHigherDepartmentId] = useState<string>(() => paramDeptId || initialDraft?.higherDepartmentId || "");
  const [higherProgramId, setHigherProgramId] = useState<string>(() => paramProgramId || initialDraft?.higherProgramId || "");
  const [higherLevel, setHigherLevel] = useState<string>(() => paramLevel || initialDraft?.higherLevel || "");
  const [higherPeriodId, setHigherPeriodId] = useState<string>(() => paramPeriodId || initialDraft?.higherPeriodId || "");
  const [higherCatalogCourseId, setHigherCatalogCourseId] = useState<string>(() => paramCatalogCourseId || initialDraft?.higherCatalogCourseId || "");
  const [examAttendanceGateEnabled, setExamAttendanceGateEnabled] = useState<boolean>(() => Boolean(initialDraft?.examAttendanceGateEnabled));
  const [minAttendanceForExamPercent, setMinAttendanceForExamPercent] = useState<number>(() => Number(initialDraft?.minAttendanceForExamPercent ?? 75));

  // Itemized Requirements State
  const [studentReqList, setStudentReqList] = useState<string[]>(() => initialDraft?.studentReqList || []);
  const [newStudentReq, setNewStudentReq] = useState("");

  const [requiredDocList, setRequiredDocList] = useState<string[]>(() => initialDraft?.requiredDocList || []);
  const [newDocName, setNewDocName] = useState("");

  const [qualificationTitle, setQualificationTitle] = useState(() => initialDraft?.qualificationTitle || "");
  const [qualificationType, setQualificationType] = useState<string>(
    () => initialDraft?.qualificationType || "certificate",
  );

  const [selectedOrgId, setSelectedOrgId] = useState(() => paramOrgId || initialDraft?.selectedOrgId || "");
  const [loading, setLoading] = useState(false);

  // Admission Session & Intake Controls
  const [initialAdmissionStatus, setInitialAdmissionStatus] = useState<
    "open" | "closed"
  >(() => initialDraft?.initialAdmissionStatus || "open");
  const [sessionName, setSessionName] = useState(() => {
    if (initialDraft?.sessionName) return initialDraft.sessionName;
    const year = new Date().getFullYear();
    return `${year}/${year + 1} Academic Session`;
  });
  const [applicationDeadline, setApplicationDeadline] = useState(() => initialDraft?.applicationDeadline || "");

  // Detailed Course Information & Public Showcase
  const [subtitle, setSubtitle] = useState(() => initialDraft?.subtitle || "");
  const [whyItMatters, setWhyItMatters] = useState(() => initialDraft?.whyItMatters || "");
  const [pacing, setPacing] = useState<
    "self-paced" | "live-online" | "blended"
  >(() => initialDraft?.pacing || "blended");
  const [durationWeeks, setDurationWeeks] = useState(() => initialDraft?.durationWeeks || "8 Weeks");
  const [timeCommitment, setTimeCommitment] = useState(() => initialDraft?.timeCommitment || "6–8 hours / week");
  const [totalHours] = useState(() => initialDraft?.totalHours || "48 Total Hours");
  const [language, setLanguage] = useState(() => initialDraft?.language || "English");
  const [subtitlesInput, setSubtitlesInput] = useState(() => initialDraft?.subtitlesInput || "English [CC]");
  const [accessDuration, setAccessDuration] = useState(
    () => initialDraft?.accessDuration || "Allows student removal once they graduate",
  );
  const [studentRemovalOnGraduation, setStudentRemovalOnGraduation] = useState(
    () => initialDraft?.studentRemovalOnGraduation ?? true
  );

  // Learning Objectives
  const [learningObjectives, setLearningObjectives] = useState<string[]>(
    () => initialDraft?.learningObjectives || []
  );
  const [newObjective, setNewObjective] = useState("");

  // Instructor Information
  const [instructorName, setInstructorName] = useState(
    () => initialDraft?.instructorName || (currentUser?.role === "instructor" ? currentUser.name : "")
  );
  const [selectedInstructorMemberId, setSelectedInstructorMemberId] = useState(
    () => initialDraft?.selectedInstructorMemberId || ""
  );
  const [instructorTitle, setInstructorTitle] = useState(() => initialDraft?.instructorTitle || "");
  const [instructorBio, setInstructorBio] = useState(() => initialDraft?.instructorBio || "");

  // Certification & Policy
  const [certificationDetails, setCertificationDetails] = useState(() => initialDraft?.certificationDetails || "");
  const [refundPolicy, setRefundPolicy] = useState(() => initialDraft?.refundPolicy || "");

  // FAQs
  const [faqs, setFaqs] = useState<CourseFAQ[]>(() => initialDraft?.faqs || []);

  // Curriculum Structure (Modules, Sections, Lectures)
  const [modules, setModules] = useState<CourseModule[]>(() => {
    if (Array.isArray(initialDraft?.modules) && initialDraft.modules.length > 0) {
      return initialDraft.modules;
    }
    return [];
  });

  const [showSubaccountModal, setShowSubaccountModal] = useState(false);
  const [bypassSubaccount, setBypassSubaccount] = useState(false);
  const [instructorEmailSearch, setInstructorEmailSearch] = useState("");
  const [isDraftRestored, setIsDraftRestored] = useState(() => Boolean(initialDraft));
  const [submitError, setSubmitError] = useState("");
  const [collapsedModuleIds, setCollapsedModuleIds] = useState<Record<string, boolean>>({});
  const [alertConfig, setAlertConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    type?: "info" | "warning" | "error" | "success" | "danger";
    onConfirm?: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    type: "warning",
  });

  // Step state for creation flow
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [showStepMenu, setShowStepMenu] = useState<boolean>(false);

  // Scoped draft key for the currently selected organisation & signed-in user
  const draftOrgScope =
    currentUser?.role === "organization"
      ? currentUser.id
      : selectedOrgId || paramOrgId || "default";

  // Keep a lightweight tab lock heartbeat so multiple open tabs on the same org get isolated drafts
  useEffect(() => {
    if (!activeDraftId) return;
    touchDraftLock(draftUserId, draftOrgScope, activeDraftId);
    const interval = window.setInterval(() => {
      touchDraftLock(draftUserId, draftOrgScope, activeDraftId);
    }, 10_000);
    const handleBeforeUnload = () => {
      releaseDraftLock(draftUserId, draftOrgScope, activeDraftId);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      releaseDraftLock(draftUserId, draftOrgScope, activeDraftId);
    };
  }, [draftUserId, draftOrgScope, activeDraftId]);

  const scopedDrafts = useMemo(() => {
    // draftListVersion & showDraftsMenu intentionally refresh the draft list snapshot
    void draftListVersion;
    void showDraftsMenu;
    return listScopedCourseDrafts<any>(draftUserId, draftOrgScope);
  }, [draftUserId, draftOrgScope, draftListVersion, showDraftsMenu]);

  // Auto-save form draft into this user + org + tab's isolated draft slot
  useEffect(() => {
    if (!activeDraftId) return;
    const draftData = {
      title,
      description,
      price,
      currency,
      allowPayInFull,
      allowInstallments,
      installmentInterval,
      customMilestonesText,
      fundingModel,
      tuitionCostPerStudent,
      basicTuitionBilling,
      basicSessionId,
      basicClassId,
      basicArmId,
      basicTermId,
      basicSubjectName,
      basicTermOverviews,
      useCustomBasicPlacement,
      customBasicClass,
      customBasicArm,
      customBasicTerm,
      customBasicSubject,
      higherSessionId,
      higherFacultyId,
      higherDepartmentId,
      higherProgramId,
      higherLevel,
      higherPeriodId,
      higherCatalogCourseId,
      examAttendanceGateEnabled,
      minAttendanceForExamPercent,
      studentReqList,
      requiredDocList,
      qualificationTitle,
      qualificationType,
      selectedOrgId,
      initialAdmissionStatus,
      sessionName,
      applicationDeadline,
      subtitle,
      whyItMatters,
      pacing,
      durationWeeks,
      timeCommitment,
      totalHours,
      language,
      subtitlesInput,
      accessDuration,
      studentRemovalOnGraduation,
      learningObjectives,
      instructorName,
      selectedInstructorMemberId,
      instructorTitle,
      instructorBio,
      certificationDetails,
      refundPolicy,
      faqs,
      modules,
      updatedAt: new Date().toISOString(),
    };

    const isAnyFieldFilled =
      Boolean(title.trim()) ||
      Boolean(description.trim()) ||
      Boolean(price) ||
      Boolean(subtitle.trim()) ||
      learningObjectives.length > 0 ||
      studentReqList.length > 0 ||
      requiredDocList.length > 0 ||
      modules.length > 0;

    if (isAnyFieldFilled) {
      saveScopedCourseDraft(draftUserId, draftOrgScope, activeDraftId, draftData);
    }
  }, [
    draftUserId,
    draftOrgScope,
    activeDraftId,
    title,
    description,
    price,
    currency,
    allowPayInFull,
    allowInstallments,
    installmentInterval,
    customMilestonesText,
    fundingModel,
    tuitionCostPerStudent,
    basicTuitionBilling,
    basicSessionId,
    basicClassId,
    basicArmId,
    basicTermId,
    basicSubjectName,
    basicTermOverviews,
    useCustomBasicPlacement,
    customBasicClass,
    customBasicArm,
    customBasicTerm,
    customBasicSubject,
    higherSessionId,
    higherFacultyId,
    higherDepartmentId,
    higherProgramId,
    higherLevel,
    higherPeriodId,
    higherCatalogCourseId,
    examAttendanceGateEnabled,
    minAttendanceForExamPercent,
    studentReqList,
    requiredDocList,
    qualificationTitle,
    qualificationType,
    selectedOrgId,
    initialAdmissionStatus,
    sessionName,
    applicationDeadline,
    subtitle,
    whyItMatters,
    pacing,
    durationWeeks,
    timeCommitment,
    totalHours,
    language,
    subtitlesInput,
    accessDuration,
    studentRemovalOnGraduation,
    learningObjectives,
    instructorName,
    selectedInstructorMemberId,
    instructorTitle,
    instructorBio,
    certificationDetails,
    refundPolicy,
    faqs,
    modules,
  ]);

  const applyDraftToForm = (draft: any | null, targetOrgId?: string) => {
    const year = new Date().getFullYear();
    setTitle(draft?.title || "");
    setDescription(draft?.description || "");
    setPrice(draft?.price || "");
    setCurrency(draft?.currency || "NGN");
    setAllowPayInFull(draft?.allowPayInFull ?? true);
    setAllowInstallments(draft?.allowInstallments ?? true);
    setInstallmentInterval(draft?.installmentInterval || "monthly");
    setCustomMilestonesText(draft?.customMilestonesText || "");
    setFundingModel(draft?.fundingModel || "direct_tuition");
    setTuitionCostPerStudent(draft?.tuitionCostPerStudent || "");
    setBasicTuitionBilling(draft?.basicTuitionBilling || "");
    setBasicSessionId(draft?.basicSessionId || "");
    setBasicClassId(draft?.basicClassId || "");
    setBasicArmId(draft?.basicArmId || "");
    setBasicTermId(draft?.basicTermId || "");
    setBasicSubjectName(draft?.basicSubjectName || "");
    setBasicTermOverviews(draft?.basicTermOverviews || {});
    setUseCustomBasicPlacement(Boolean(draft?.useCustomBasicPlacement));
    setCustomBasicClass(draft?.customBasicClass || "");
    setCustomBasicArm(draft?.customBasicArm || "");
    setCustomBasicTerm(draft?.customBasicTerm || "");
    setCustomBasicSubject(draft?.customBasicSubject || "");
    setHigherSessionId(draft?.higherSessionId || "");
    setHigherFacultyId(draft?.higherFacultyId || "");
    setHigherDepartmentId(draft?.higherDepartmentId || "");
    setHigherProgramId(draft?.higherProgramId || "");
    setHigherLevel(draft?.higherLevel || "");
    setHigherPeriodId(draft?.higherPeriodId || "");
    setHigherCatalogCourseId(draft?.higherCatalogCourseId || "");
    setExamAttendanceGateEnabled(Boolean(draft?.examAttendanceGateEnabled));
    setMinAttendanceForExamPercent(Number(draft?.minAttendanceForExamPercent ?? 75));
    setStudentReqList(Array.isArray(draft?.studentReqList) ? draft.studentReqList : []);
    setRequiredDocList(Array.isArray(draft?.requiredDocList) ? draft.requiredDocList : []);
    setQualificationTitle(draft?.qualificationTitle || "");
    setQualificationType(draft?.qualificationType || "certificate");
    if (typeof targetOrgId === "string") {
      setSelectedOrgId(targetOrgId);
    }
    setInitialAdmissionStatus(draft?.initialAdmissionStatus || "open");
    setSessionName(draft?.sessionName || `${year}/${year + 1} Academic Session`);
    setApplicationDeadline(draft?.applicationDeadline || "");
    setSubtitle(draft?.subtitle || "");
    setWhyItMatters(draft?.whyItMatters || "");
    setPacing(draft?.pacing || "blended");
    setDurationWeeks(draft?.durationWeeks || "8 Weeks");
    setTimeCommitment(draft?.timeCommitment || "6–8 hours / week");
    setLanguage(draft?.language || "English");
    setSubtitlesInput(draft?.subtitlesInput || "English [CC]");
    setAccessDuration(draft?.accessDuration || "Allows student removal once they graduate");
    setStudentRemovalOnGraduation(draft?.studentRemovalOnGraduation ?? true);
    setLearningObjectives(Array.isArray(draft?.learningObjectives) ? draft.learningObjectives : []);
    setInstructorName(
      draft?.instructorName || (currentUser?.role === "instructor" ? currentUser.name : ""),
    );
    setSelectedInstructorMemberId(draft?.selectedInstructorMemberId || "");
    setInstructorTitle(draft?.instructorTitle || "");
    setInstructorBio(draft?.instructorBio || "");
    setCertificationDetails(draft?.certificationDetails || "");
    setRefundPolicy(draft?.refundPolicy || "");
    setFaqs(Array.isArray(draft?.faqs) ? draft.faqs : []);
    setModules(Array.isArray(draft?.modules) ? draft.modules : []);
    setSubmitError("");
    setIsDraftRestored(Boolean(draft));
  };

  const handleSelectOrgScope = (nextOrgId: string) => {
    const nextScope =
      currentUser?.role === "organization"
        ? currentUser.id
        : nextOrgId || paramOrgId || "default";
    releaseDraftLock(draftUserId, draftOrgScope, activeDraftId);
    const nextDraftId = resolveInitialTabDraftId(draftUserId, nextScope);
    const record = getScopedCourseDraft<any>(draftUserId, nextScope, nextDraftId);
    setActiveDraftId(nextDraftId);
    applyDraftToForm(record?.data || null, nextOrgId);
    setCurrentStep(1);
    setDraftListVersion((v) => v + 1);
  };

  const handleStartNewDraft = () => {
    releaseDraftLock(draftUserId, draftOrgScope, activeDraftId);
    const freshId = createFreshTabDraftId(draftUserId, draftOrgScope);
    setActiveDraftId(freshId);
    applyDraftToForm(null, selectedOrgId);
    setCurrentStep(1);
    setShowDraftsMenu(false);
    setDraftListVersion((v) => v + 1);
  };

  const handleSwitchDraft = (targetDraftId: string) => {
    const record = getScopedCourseDraft<any>(draftUserId, draftOrgScope, targetDraftId);
    if (!record) return;
    releaseDraftLock(draftUserId, draftOrgScope, activeDraftId);
    setTabActiveDraftId(draftUserId, draftOrgScope, targetDraftId);
    touchDraftLock(draftUserId, draftOrgScope, targetDraftId);
    setActiveDraftId(targetDraftId);
    applyDraftToForm(record.data, selectedOrgId);
    setCurrentStep(1);
    setShowDraftsMenu(false);
    setDraftListVersion((v) => v + 1);
  };

  const handleDeleteDraft = (targetDraftId: string) => {
    deleteScopedCourseDraft(draftUserId, draftOrgScope, targetDraftId);
    if (targetDraftId === activeDraftId) {
      const freshId = createFreshTabDraftId(draftUserId, draftOrgScope);
      setActiveDraftId(freshId);
      applyDraftToForm(null, selectedOrgId);
      setCurrentStep(1);
    }
    setDraftListVersion((v) => v + 1);
  };

  const clearDraft = () => {
    deleteScopedCourseDraft(draftUserId, draftOrgScope, activeDraftId);
    const freshId = createFreshTabDraftId(draftUserId, draftOrgScope);
    setActiveDraftId(freshId);
    applyDraftToForm(null, selectedOrgId);
    setDraftListVersion((v) => v + 1);
  };

  const isSuperAdmin = isSuperAdminUser(currentUser);

  if (
    !currentUser ||
    (currentUser.role !== "organization" &&
      currentUser.role !== "instructor" &&
      !isSuperAdmin)
  ) {
    const switchCooldown = getRoleSwitchCooldown(currentUser?.lastRoleSwitchAt);
    const switchEligibility = getRoleSwitchEligibility(
      currentUser,
      courses,
      orgMembers,
      enrollmentRequests,
    );
    const isStudentAccount = currentUser?.role === "student";
    const canSwitchToInstructor =
      isStudentAccount && switchCooldown.canSwitch && switchEligibility.eligible;

    return (
      <div className="w-full min-h-[70vh] flex items-center justify-center p-4 font-body">
        <div className="max-w-lg w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 rounded-2xl flex items-center justify-center mx-auto border border-amber-200 dark:border-amber-800/60">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
              {isStudentAccount ? "Instructor Account Required" : "Course Creation Restricted"}
            </h2>
            <p className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
              {isStudentAccount
                ? "Student accounts cannot create, teach, or manage courses. Switch to an Instructor account to create and teach courses."
                : "Sign in with an organisation or instructor account to create courses."}
            </p>
          </div>

          {isStudentAccount && !canSwitchToInstructor && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 text-left">
              {!switchEligibility.eligible
                ? switchEligibility.reason
                : switchCooldown.message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {isStudentAccount && (
              <button
                type="button"
                onClick={() => setShowRoleSwitchModal(true)}
                className="px-5 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-2 cursor-pointer font-heading"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>
                  {canSwitchToInstructor ? "Switch to Instructor" : "View Switch Status"}
                </span>
              </button>
            )}
            <Link
              to="/explore"
              className="px-5 py-2.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 rounded-xl text-xs font-bold transition font-heading"
            >
              Browse Courses
            </Link>
          </div>
        </div>

        <RoleSwitchModal
          isOpen={showRoleSwitchModal}
          onClose={() => setShowRoleSwitchModal(false)}
          mode="restriction"
          targetRole="instructor"
          restrictionTitle="Instructor Account Required"
          restrictionMessage="Student accounts cannot teach or create courses."
        />
      </div>
    );
  }

  // Check organization permissions and orgType
  const adminOrgs = getUserAdminOrgs(currentUser, organizations, orgMembers);
  const myOrgMemberships = orgMembers.filter(
    (m) =>
      (m.email?.toLowerCase() === currentUser.email?.toLowerCase() ||
        m.userId === currentUser.id) &&
      (m.status === "active" || !m.status),
  );
  const approvedOrgs =
    currentUser.role === "instructor"
      ? organizations.filter(
          (org) =>
            adminOrgs.some((a) => a.id === org.id) ||
            myOrgMemberships.some((m) => doesOrgMatchId(org, m.orgId)),
        )
      : organizations;

  const currentOrgIdToUse =
    currentUser.role === "organization"
      ? currentUser.id
      : selectedOrgId ||
        adminOrgs[0]?.id ||
        (isSuperAdmin ? "org_backpack_global" : "");
  const activeOrg = organizations.find(
    (o) =>
      o.id === currentOrgIdToUse ||
      o.id === `org_${currentOrgIdToUse}` ||
      o.ownerId === currentOrgIdToUse,
  );
  const isHigherEduInstitution =
    activeOrg?.orgType === "higher" ||
    (!activeOrg &&
      currentUser.role === "organization" &&
      currentUser.orgType === "higher");
  const isVocationalOrg = activeOrg?.orgType === "vocational";
  const isBasicEduOrg =
    activeOrg?.orgType === "basic" ||
    (!activeOrg &&
      currentUser.role === "organization" &&
      currentUser.orgType === "basic");

  const isFormalAcademicOrg = isBasicEduOrg || isHigherEduInstitution;
  const effectiveQualificationOrgType = activeOrg
    ? activeOrg.orgType || "vocational"
    : currentUser.role === "organization"
      ? currentUser.orgType || "vocational"
      : "vocational";
  const effectiveQualificationPhase = activeOrg
    ? activeOrg.institutionPhase
    : currentUser.role === "organization"
      ? currentUser.institutionPhase
      : undefined;
  const qualificationTypeOptions = getQualificationTypeOptions({
    orgType: effectiveQualificationOrgType,
    institutionPhase: effectiveQualificationPhase,
  });
  const safeQualificationType = isQualificationAllowedForOrg(qualificationType, {
    orgType: effectiveQualificationOrgType,
    institutionPhase: effectiveQualificationPhase,
  })
    ? qualificationType
    : qualificationTypeOptions[0]?.value || "certificate";
  const visibleSteps = isFormalAcademicOrg
    ? [
        { id: 1, title: "Course Details & Instructor" },
        { id: 6, title: "Curriculum & Publish" },
      ]
    : [
        { id: 1, title: "Essentials & Pricing" },
        { id: 2, title: "Instructor, Credentials & Options" },
        { id: 6, title: "Curriculum & Publish" },
      ];
  const matchedVisibleIndex = visibleSteps.findIndex((s) => s.id === currentStep);
  const currentVisibleStepIndex = matchedVisibleIndex >= 0 ? matchedVisibleIndex : 0;
  const effectiveStepId = visibleSteps[currentVisibleStepIndex]?.id ?? 1;
  const goToPreviousStep = () => {
    const prevStep = visibleSteps[currentVisibleStepIndex - 1];
    if (prevStep) setCurrentStep(prevStep.id);
  };
  const goToNextStep = () => {
    const nextStep = visibleSteps[currentVisibleStepIndex + 1];
    if (nextStep) setCurrentStep(nextStep.id);
  };

  const activeHigherConfig = isHigherEduInstitution
    ? activeOrg?.higherEducationConfig ||
      (currentUser.role === "organization"
        ? currentUser.higherEducationConfig
        : undefined)
    : undefined;

  const isAcademicSetupBlocked =
    Boolean(
      activeOrg
        ? requiresAcademicSetup(activeOrg.orgType) &&
            !isAcademicSetupComplete(activeOrg, currentUser)
        : currentUser.role === "organization" &&
            requiresAcademicSetup(currentUser.orgType) &&
            !isAcademicSetupComplete(null, currentUser),
    );

  const activeBasicConfig = isBasicEduOrg
    ? activeOrg?.basicEducationConfig ||
      (currentUser.role === "organization"
        ? currentUser.basicEducationConfig
        : undefined) ||
      createBasicEducationConfigFromPreset(
        activeOrg?.country ||
          currentUser.country ||
          inferCountryCodeFromLocation(activeOrg?.location || currentUser.location),
        {
          institutionPhase: activeOrg?.institutionPhase || currentUser.institutionPhase,
          schoolName: activeOrg?.name || currentUser.name,
          currency: activeOrg?.baseCurrency || currency,
        },
      )
    : undefined;

  const resolvedBasicBilling: "per_term" | "per_session" =
    basicTuitionBilling ||
    activeBasicConfig?.tuitionConfig?.billingCadence ||
    "per_term";

  const basicSessionsList = activeBasicConfig?.sessions || [];
  const basicClassesList = activeBasicConfig?.classes || [];

  const selectedBasicSessionObj =
    basicSessionsList.find(
      (s) => s.id === (basicSessionId || activeBasicConfig?.activeSessionId),
    ) || basicSessionsList[0];

  const activeBasicSessionTerms = selectedBasicSessionObj?.terms || [];

  const selectedBasicClassObj = basicClassesList.find(
    (c) => c.id === basicClassId,
  );

  const selectedBasicArmObj = selectedBasicClassObj?.arms?.find(
    (a) => a.id === basicArmId,
  );

  const selectedBasicTermObj =
    basicTermId && basicTermId !== "all_terms"
      ? activeBasicSessionTerms.find((t) => t.id === basicTermId)
      : undefined;

  const resolvedBasicClassLabel =
    (useCustomBasicPlacement
      ? customBasicClass.trim()
      : selectedBasicClassObj?.name || customBasicClass.trim()) || "";
  const resolvedBasicSubjectLabel =
    (useCustomBasicPlacement
      ? customBasicSubject.trim()
      : basicSubjectName.trim() || customBasicSubject.trim()) || "";
  const resolvedBasicArmLabel =
    (useCustomBasicPlacement
      ? customBasicArm.trim()
      : selectedBasicArmObj?.name || customBasicArm.trim()) || "";
  const autoBasicCourseTitle = isBasicEduOrg
    ? buildBasicCourseTitle(
        resolvedBasicClassLabel,
        resolvedBasicSubjectLabel,
        resolvedBasicArmLabel,
      )
    : "";
  const basicAllArmsPreviewList =
    isBasicEduOrg &&
    !useCustomBasicPlacement &&
    selectedBasicClassObj &&
    !basicArmId &&
    (selectedBasicClassObj.arms || []).length > 1
      ? selectedBasicClassObj.arms.map((arm) =>
          buildBasicCourseTitle(
            resolvedBasicClassLabel,
            resolvedBasicSubjectLabel,
            arm.name,
          ),
        )
      : [];

  // Higher Education derived selection objects
  const higherSessionsList = activeHigherConfig?.sessions || [];
  const selectedHigherSessionObj =
    higherSessionsList.find(
      (s) => s.id === (higherSessionId || activeHigherConfig?.activeSessionId),
    ) || higherSessionsList[0];
  const activeHigherPeriods = selectedHigherSessionObj?.periods || [];
  const selectedHigherFacultyObj = (activeHigherConfig?.faculties || []).find(
    (f) => f.id === higherFacultyId,
  );
  const selectedHigherDeptObj = (selectedHigherFacultyObj?.departments || []).find(
    (d) => d.id === higherDepartmentId,
  );
  const selectedHigherProgramObj = (selectedHigherDeptObj?.programs || []).find(
    (p) => p.id === higherProgramId,
  );
  const selectedHigherPeriodObj = activeHigherPeriods.find(
    (p) => p.id === higherPeriodId,
  );
  const selectedHigherCatalogCourseObj = (
    selectedHigherProgramObj?.courses || []
  ).find((c) => c.id === higherCatalogCourseId);

  const activeSubaccount =
    activeOrg?.paystackSubaccount || currentUser?.paystackSubaccount;
  const hasSubaccount =
    isSuperAdmin ||
    Boolean(
      activeSubaccount?.subaccount_code &&
        activeSubaccount.subaccount_code.startsWith("ACCT_") &&
        activeSubaccount.is_active !== false,
    );

  const availableOrgInstructors = orgMembers.filter((m) => {
    const matchesOrg = activeOrg
      ? doesOrgMatchId(activeOrg, m.orgId)
      : m.orgId === currentOrgIdToUse || m.orgId === `org_${currentOrgIdToUse}`;
    return matchesOrg && m.role === "instructor" && m.status !== "removed" && m.status !== "ended";
  });

  const matchingPlatformInstructors = availableOrgInstructors.filter((inst) => {
    const q = instructorEmailSearch.trim().toLowerCase();
    if (q.length < 2) return false;
    return (
      inst.email?.toLowerCase().includes(q) ||
      inst.name?.toLowerCase().includes(q)
    );
  });

  const matchedStudentInSearch = orgMembers.find((m) => {
    const q = instructorEmailSearch.trim().toLowerCase();
    if (q.length < 2) return false;
    return (
      m.role === "student" &&
      (m.email?.toLowerCase().includes(q) || m.name?.toLowerCase().includes(q))
    );
  });

  // If an instructor is logged in but has NO affiliated organization with permission, block individual upload
  if (currentUser.role === "instructor" && approvedOrgs.length === 0) {
    return (
      <div className="w-full min-h-[70vh] flex flex-col items-center justify-center p-4 font-body space-y-8">
        <div className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-slate-200 dark:border-slate-700 text-center space-y-5 shadow-sm max-w-2xl">
          <div className="w-16 h-16 bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] rounded-2xl flex items-center justify-center mx-auto border border-[#0078d4]/20">
            <Building2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white font-heading">
              Organisational Permission Required
            </h2>
            <p className="text-slate-600 dark:text-slate-300 text-sm max-w-lg mx-auto leading-relaxed">
              On Backpack, instructors{" "}
              <strong>cannot upload courses as individuals</strong>. All courses
              must be published under an authorised partner organisation where
              you have active instructor membership and permission.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <Link
              to="/explore"
              className="w-full sm:w-auto px-6 py-3 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-sm font-bold transition flex items-center justify-center font-heading"
            >
              <span>Explore & Join Organisations</span>
            </Link>
            <Link
              to="/onboard"
              className="w-full sm:w-auto px-6 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 rounded-xl text-sm font-bold transition font-heading"
            >
              <span>Register Your Organisation</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentUser) {
      setSubmitError("You must be signed in to publish a course.");
      setAlertConfig({
        isOpen: true,
        title: "Authentication Required",
        message: "You must be signed in to publish an institutional course.",
        confirmText: "Understood",
        type: "warning",
      });
      return;
    }
    setSubmitError("");

    const orgIdToUse =
      currentUser.role === "organization"
        ? currentUser.id
        : selectedOrgId || approvedOrgs[0]?.id || (isSuperAdmin ? "org_backpack_global" : "");
    if (!orgIdToUse) {
      const msg = "Please select the authorised partner organisation sponsoring this course.";
      setSubmitError(msg);
      setCurrentStep(1);
      setAlertConfig({
        isOpen: true,
        title: "Sponsoring Organisation Required",
        message: msg,
        confirmText: "Select Organisation",
        type: "warning",
        onConfirm: () => setCurrentStep(1),
      });
      return;
    }

    const targetOrg = organizations.find(
      (o) =>
        o.id === orgIdToUse ||
        o.id === `org_${orgIdToUse}` ||
        o.ownerId === orgIdToUse,
    );
    const targetIsHigherInstitution =
      targetOrg?.orgType === "higher" ||
      (!targetOrg &&
        currentUser.role === "organization" &&
        currentUser.orgType === "higher");
    const targetIsHigherEduOrg = targetIsHigherInstitution || isSuperAdmin;
    const targetIsVocationalOrg = targetOrg?.orgType === "vocational";
    const targetIsBasicEduOrg =
      targetOrg?.orgType === "basic" ||
      (!targetOrg &&
        currentUser.role === "organization" &&
        currentUser.orgType === "basic");

    if (
      (targetOrg &&
        requiresAcademicSetup(targetOrg.orgType) &&
        !isAcademicSetupComplete(targetOrg, currentUser)) ||
      (!targetOrg &&
        currentUser.role === "organization" &&
        requiresAcademicSetup(currentUser.orgType) &&
        !isAcademicSetupComplete(null, currentUser))
    ) {
      const msg =
        "Academic Setup must be completed before courses can be added for this institution.";
      setSubmitError(msg);
      return;
    }

    if (targetIsBasicEduOrg) {
      if (!useCustomBasicPlacement && !selectedBasicClassObj) {
        const msg =
          "Please select a Level / Class from the top Academic Placement bar before publishing.";
        setSubmitError(msg);
        setCurrentStep(1);
        setAlertConfig({
          isOpen: true,
          title: "Class / Level Required",
          message: msg,
          confirmText: "Select From Top Bar",
          type: "warning",
          onConfirm: () => setCurrentStep(1),
        });
        return;
      }
      if (!resolvedBasicClassLabel || !resolvedBasicSubjectLabel) {
        const msg =
          "Please select both a Class and a Subject from the top Academic Placement bar before publishing. Basic Education course titles are automatically generated from Class and Subject.";
        setSubmitError(msg);
        setCurrentStep(1);
        setAlertConfig({
          isOpen: true,
          title: "Class & Subject Required",
          message: msg,
          confirmText: "Select From Top Bar",
          type: "warning",
          onConfirm: () => setCurrentStep(1),
        });
        return;
      }
    } else if (!title.trim()) {
      const msg = "Please enter a course title before publishing.";
      setSubmitError(msg);
      setCurrentStep(1);
      setAlertConfig({
        isOpen: true,
        title: "Course Title Required",
        message: msg,
        confirmText: "Go to Step 1",
        type: "warning",
        onConfirm: () => setCurrentStep(1),
      });
      return;
    }

    if (!description.trim()) {
      const msg = "Please enter a course description before publishing.";
      setSubmitError(msg);
      setCurrentStep(1);
      setAlertConfig({
        isOpen: true,
        title: "Course Description Required",
        message: msg,
        confirmText: "Go to Step 1",
        type: "warning",
        onConfirm: () => setCurrentStep(1),
      });
      return;
    }

    if (targetIsHigherInstitution) {
      if (
        !selectedHigherFacultyObj ||
        !selectedHigherDeptObj ||
        !selectedHigherProgramObj
      ) {
        const msg =
          "Please select Faculty, Department, and Programme from the top Academic Placement bar before publishing.";
        setSubmitError(msg);
        setCurrentStep(1);
        setAlertConfig({
          isOpen: true,
          title: "Higher Education Programme Required",
          message: msg,
          confirmText: "Select From Top Bar",
          type: "warning",
          onConfirm: () => setCurrentStep(1),
        });
        return;
      }
      if (!selectedHigherCatalogCourseObj) {
        const msg =
          "Please select a preset course from 7. Catalogue in the top Academic Placement bar before publishing. Add courses to this programme in Settings → Academic Setup if none are available.";
        setSubmitError(msg);
        setCurrentStep(1);
        setAlertConfig({
          isOpen: true,
          title: "Preset Catalogue Course Required",
          message: msg,
          confirmText: "Select Catalogue Course",
          type: "warning",
          onConfirm: () => setCurrentStep(1),
        });
        return;
      }
    }

    const targetIsFormalAcademicOrg = targetIsBasicEduOrg || targetIsHigherInstitution;

    const isHigherDegree = ["bachelors", "masters", "doctorate"].includes(
      qualificationType,
    );

    if (!targetIsFormalAcademicOrg && isHigherDegree && !targetIsHigherEduOrg) {
      const msg = "Higher education degrees (Bachelors, Masters, Doctorate) can only be offered by Higher Education Institutions.";
      setSubmitError(msg);
      setCurrentStep(1);
      setAlertConfig({
        isOpen: true,
        title: "Higher Education Credential Restricted",
        message: msg,
        confirmText: "Adjust Qualification",
        type: "warning",
        onConfirm: () => setCurrentStep(1),
      });
      return;
    }

    if (
      !targetIsFormalAcademicOrg &&
      targetIsVocationalOrg &&
      fundingModel === "donations_sponsorships" &&
      !(Number(tuitionCostPerStudent || price) > 0)
    ) {
      const msg = "Please enter a valid tuition cost per student greater than 0.";
      setSubmitError(msg);
      setCurrentStep(1);
      setAlertConfig({
        isOpen: true,
        title: "Tuition Cost Required",
        message: msg,
        confirmText: "Go to Step 1",
        type: "warning",
        onConfirm: () => setCurrentStep(1),
      });
      return;
    }

    if (!targetIsFormalAcademicOrg && price !== "" && Number(price) < 0) {
      const msg = "Tuition fee cannot be negative.";
      setSubmitError(msg);
      setCurrentStep(1);
      setAlertConfig({
        isOpen: true,
        title: "Invalid Tuition Fee",
        message: msg,
        confirmText: "Go to Step 1",
        type: "warning",
        onConfirm: () => setCurrentStep(1),
      });
      return;
    }

    if (
      !targetIsFormalAcademicOrg &&
      isCustomQualificationType(safeQualificationType) &&
      !getCustomQualificationTypeText(safeQualificationType).trim()
    ) {
      const msg =
        "You selected 'Other Qualification / Credential'. Please explicitly type the custom qualification or credential type in Credentials & Policies.";
      setSubmitError(msg);
      setCurrentStep(2);
      setAlertConfig({
        isOpen: true,
        title: "Custom Qualification Type Required",
        message: msg,
        confirmText: "Go to Step 2",
        type: "warning",
        onConfirm: () => setCurrentStep(2),
      });
      return;
    }

    const effectiveTuitionCost = targetIsFormalAcademicOrg
      ? 0
      : targetIsVocationalOrg && fundingModel === "donations_sponsorships"
      ? Number(tuitionCostPerStudent) || Number(price) || 0
      : Number(price) || 0;

    // Subaccount check: ONLY relevant for paid courses with tuition > 0, and non-blocking if bypassed
    const isPaidCourse = effectiveTuitionCost > 0;
    if (isPaidCourse && !hasSubaccount && !bypassSubaccount) {
      setShowSubaccountModal(true);
      return;
    }

    let paymentTermsAllowed: "one-time" | "installment" | "both" = "both";
    if (allowPayInFull && allowInstallments) {
      paymentTermsAllowed = "both";
    } else if (allowPayInFull) {
      paymentTermsAllowed = "one-time";
    } else if (allowInstallments) {
      paymentTermsAllowed = "installment";
    }

    const effectiveDeadline =
      !targetIsFormalAcademicOrg
        ? applicationDeadline.trim()
        : targetIsBasicEduOrg
        ? selectedBasicSessionObj?.admissionDeadline || ""
        : "";

    setLoading(true);

    // Resolve Higher Ed Level, Period & Preset Catalog Course
    const resolvedHigherLevel =
      higherLevel ||
      selectedHigherCatalogCourseObj?.level ||
      selectedHigherProgramObj?.levels?.[0] ||
      "100L";
    const resolvedHigherPeriodObj =
      selectedHigherPeriodObj || activeHigherPeriods[0];
    const resolvedHigherCatalogCourse = selectedHigherCatalogCourseObj;

    const effectiveRequirementsList = targetIsBasicEduOrg
      ? selectedBasicClassObj?.requirements || []
      : targetIsHigherInstitution
      ? selectedHigherProgramObj?.requirements || []
      : studentReqList.filter(Boolean);

    const effectiveRequiredDocsList = targetIsBasicEduOrg
      ? selectedBasicClassObj?.requiredDocuments || []
      : targetIsHigherInstitution
      ? selectedHigherProgramObj?.requiredDocuments || []
      : requiredDocList;

    const initialSessionId = generateId("ses");
    const effectiveSessionName =
      sessionName.trim() ||
      (targetIsBasicEduOrg && selectedBasicSessionObj?.name) ||
      `${new Date().getFullYear()}/${new Date().getFullYear() + 1} Academic Session`;
    const createdNowIso = new Date().toISOString();
    const initialSession = {
      id: initialSessionId,
      name: effectiveSessionName,
      status: initialAdmissionStatus,
      admissionPolicy: (
        targetIsBasicEduOrg && effectiveDeadline ? "fixed_session" : "rolling"
      ) as "fixed_session" | "rolling",
      admissionOpenDate: targetIsBasicEduOrg
        ? selectedBasicSessionObj?.admissionOpenDate
        : undefined,
      startDate: targetIsBasicEduOrg
        ? selectedBasicSessionObj?.sessionStartDate ||
          (effectiveDeadline
            ? getNextDayYmd(effectiveDeadline)
            : new Date().toISOString().split("T")[0])
        : new Date().toISOString().split("T")[0],
      applicationDeadline: effectiveDeadline || undefined,
      createdAt: createdNowIso,
      ...(initialAdmissionStatus === "closed"
        ? {
            closedAt: createdNowIso,
            sessionStartedAt: createdNowIso,
          }
        : {}),
    };

    const selectedInstructor = availableOrgInstructors.find(
      (m) => m.id === selectedInstructorMemberId,
    );
    const resolvedInstructorId =
      selectedInstructor?.userId ||
      selectedInstructor?.id ||
      (currentUser.role === "instructor" ? currentUser.id : undefined);

    const nowIso = new Date().toISOString();
    const initialApprovalStatus = isSuperAdmin ? "approved" : "pending";

    const preparedModules = modules
      .map((mod) => {
        const sections = mod.sections || [];
        const allLectures = sections
          .flatMap((sec) => sec.items || [])
          .filter(
            (item) =>
              Boolean(item.title?.trim()) ||
              Boolean(item.content?.trim()) ||
              Boolean(item.url?.trim()) ||
              Boolean(item.videoUrl?.trim()) ||
              Boolean(item.documentUrl?.trim()) ||
              Boolean(item.embedUrl?.trim()),
          );
        const items = allLectures.length > 0 ? allLectures : (mod.items || []);
        return {
          ...mod,
          sections,
          items,
        };
      })
      .filter(
        (mod) =>
          Boolean(mod.title?.trim()) ||
          Boolean(mod.description?.trim()) ||
          Boolean(mod.content?.trim()) ||
          (mod.items && mod.items.length > 0),
      );

    // For Basic Education, choosing "All Arms" on a class with arms creates a separate course per arm
    const basicTargetArms: Array<{ id?: string; name?: string }> =
      targetIsBasicEduOrg &&
      !useCustomBasicPlacement &&
      selectedBasicClassObj &&
      !basicArmId &&
      (selectedBasicClassObj.arms || []).length > 0
        ? selectedBasicClassObj.arms.map((arm) => ({
            id: arm.id,
            name: arm.name,
          }))
        : [
            {
              id: useCustomBasicPlacement
                ? undefined
                : selectedBasicArmObj?.id || undefined,
              name: resolvedBasicArmLabel || undefined,
            },
          ];

    try {
      const createdCourseIds: string[] = [];
      const createdCourseTitles: string[] = [];

      for (const targetArm of basicTargetArms) {
        const newCourseId = generateId("c");
        const resolvedCourseTitle = targetIsBasicEduOrg
          ? buildBasicCourseTitle(
              resolvedBasicClassLabel,
              resolvedBasicSubjectLabel,
              targetArm.name,
            ) || title.trim()
          : title;

        await addCourse({
          id: newCourseId,
          orgId: orgIdToUse,
          createdBy: currentUser.id,
          approvalStatus: initialApprovalStatus,
          submittedAt: nowIso,
          approvedAt: isSuperAdmin ? nowIso : undefined,
          approvedBy: isSuperAdmin ? currentUser.id : undefined,
          title: resolvedCourseTitle,
          description,
          price: effectiveTuitionCost,
          currency,
          paymentTermsAllowed:
            targetIsVocationalOrg && fundingModel === "donations_sponsorships"
              ? "one-time"
              : paymentTermsAllowed,
          fundingModel: targetIsVocationalOrg ? fundingModel : "direct_tuition",
          tuitionCostPerStudent: effectiveTuitionCost,
          totalDonationsReceived: 0,
          installmentInterval: allowInstallments
            ? installmentInterval
            : undefined,
          customMilestonesText:
            allowInstallments && installmentInterval === "custom"
              ? customMilestonesText.trim()
              : undefined,
          ...(targetIsBasicEduOrg
            ? {
                basicTuitionBilling: resolvedBasicBilling,
                basicSessionId: selectedBasicSessionObj?.id || undefined,
                basicSessionName:
                  (useCustomBasicPlacement
                    ? sessionName.trim()
                    : selectedBasicSessionObj?.name || sessionName.trim()) ||
                  undefined,
                basicClassId: useCustomBasicPlacement
                  ? undefined
                  : selectedBasicClassObj?.id || undefined,
                basicClassName: resolvedBasicClassLabel || undefined,
                basicArmId: targetArm.id,
                basicArmName: targetArm.name,
                basicTermId: useCustomBasicPlacement
                  ? undefined
                  : selectedBasicTermObj?.id || undefined,
                basicTermName:
                  (useCustomBasicPlacement
                    ? customBasicTerm.trim()
                    : selectedBasicTermObj?.name || customBasicTerm.trim()) ||
                  (activeBasicSessionTerms.length > 0
                    ? "All Terms (Per-Term Syllabus)"
                    : undefined),
                basicSubjectName:
                  resolvedBasicSubjectLabel || title.trim() || undefined,
                basicTermSyllabi:
                  activeBasicSessionTerms.length > 0
                    ? activeBasicSessionTerms.map((term): BasicTermSyllabus => ({
                        termId: term.id,
                        termName: term.name,
                        overview:
                          (basicTermOverviews[term.id] || "").trim() || undefined,
                      }))
                    : undefined,
              }
            : {}),
          ...(targetIsHigherInstitution && selectedHigherProgramObj
            ? {
                higherSessionId: selectedHigherSessionObj?.id,
                higherSessionName: selectedHigherSessionObj?.name,
                higherFacultyId: selectedHigherFacultyObj?.id,
                higherFacultyName: selectedHigherFacultyObj?.name,
                higherDepartmentId: selectedHigherDeptObj?.id,
                higherDepartmentName: selectedHigherDeptObj?.name,
                higherProgramId: selectedHigherProgramObj?.id,
                higherProgramName: `${selectedHigherProgramObj.degreeAward} ${selectedHigherProgramObj.name}`,
                higherLevel: resolvedHigherLevel,
                higherPeriodId: resolvedHigherPeriodObj?.id,
                higherPeriodName: resolvedHigherPeriodObj?.name,
                higherCatalogCourseId: resolvedHigherCatalogCourse?.id,
                higherCourseCode: resolvedHigherCatalogCourse?.code,
                higherCreditUnits: resolvedHigherCatalogCourse?.creditUnits ?? 3,
                higherCourseCategory:
                  resolvedHigherCatalogCourse?.category ?? "core",
                examAttendanceGateEnabled,
                minAttendanceForExamPercent: Math.max(
                  1,
                  Math.min(100, Number(minAttendanceForExamPercent) || 75),
                ),
              }
            : {}),
          qualificationTitle: targetIsFormalAcademicOrg
            ? undefined
            : qualificationTitle.trim() || undefined,
          qualificationType: targetIsFormalAcademicOrg
            ? undefined
            : isCustomQualificationType(safeQualificationType)
              ? encodeCustomQualificationType(
                  getCustomQualificationTypeText(safeQualificationType).trim(),
                )
              : safeQualificationType,
          subtitle: subtitle.trim() || undefined,
          whyItMatters: whyItMatters.trim() || undefined,
          pacing,
          durationWeeks: durationWeeks.trim() || undefined,
          timeCommitment: timeCommitment.trim() || undefined,
          totalHours: totalHours.trim() || undefined,
          language: language.trim() || undefined,
          subtitles: subtitlesInput
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean),
          accessDuration: accessDuration.trim() || undefined,
          accessType:
            accessDuration.toLowerCase().includes("removal") ||
            accessDuration.toLowerCase().includes("graduate")
              ? "graduation_removal"
              : accessDuration.toLowerCase().includes("lifetime")
              ? "lifetime"
              : accessDuration.toLowerCase().includes("session")
              ? "session_bound"
              : "fixed_term",
          studentRemovalOnGraduation,
          learningObjectives: learningObjectives.filter(Boolean),
          prerequisites: effectiveRequirementsList,
          instructorName:
            instructorName.trim() ||
            selectedInstructor?.name ||
            (currentUser.role === "instructor" ? currentUser.name : "") ||
            undefined,
          instructorId: resolvedInstructorId,
          instructorTitle: instructorTitle.trim() || undefined,
          instructorBio: instructorBio.trim() || undefined,
          certificationDetails: targetIsFormalAcademicOrg
            ? (targetIsHigherInstitution
                ? selectedHigherProgramObj?.certificationDetails?.trim()
                : selectedBasicClassObj?.certificationDetails?.trim()) || undefined
            : certificationDetails.trim() || undefined,
          refundPolicy: targetIsFormalAcademicOrg
            ? (targetIsHigherInstitution
                ? selectedHigherProgramObj?.refundPolicy?.trim()
                : selectedBasicClassObj?.refundPolicy?.trim()) || undefined
            : refundPolicy.trim() || undefined,
          faqs: faqs.length > 0 ? faqs : undefined,
          admissionStatus: initialAdmissionStatus,
          activeSessionId: initialSessionId,
          activeSessionName: effectiveSessionName,
          admissionSessions: [initialSession],
          requirements: effectiveRequirementsList.join("\n"),
          requiredDocuments: effectiveRequiredDocsList,
          modules: preparedModules,
        });

        createdCourseIds.push(newCourseId);
        createdCourseTitles.push(resolvedCourseTitle);
      }

      if (!isSuperAdmin && createdCourseTitles.length > 0) {
        const titleSummary =
          createdCourseTitles.length === 1
            ? `"${createdCourseTitles[0]}"`
            : `${createdCourseTitles.length} arm courses (${createdCourseTitles.join(", ")})`;
        notifySuperAdmins({
          title: "Course Awaiting Super Admin Approval",
          message: `${titleSummary} submitted by ${currentUser.name} requires Super Admin approval before appearing on the platform.`,
          type: "info",
          notificationCategory: "approval_request",
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderEmail: currentUser.email,
          linkUrl: "/admin?tab=courses",
        }).catch(console.error);
      }

      if (selectedInstructor && updateOrgMember && createdCourseIds.length > 0) {
        const prevCourseIds = selectedInstructor.courseIds || [];
        const mergedCourseIds = Array.from(
          new Set([...prevCourseIds, ...createdCourseIds]),
        );
        if (mergedCourseIds.length !== prevCourseIds.length) {
          await updateOrgMember(selectedInstructor.id, {
            courseIds: mergedCourseIds,
          });
        }
      }

      deleteScopedCourseDraft(draftUserId, draftOrgScope, activeDraftId);
      navigate("/dashboard");
      dispatchFeedbackPrompt({
        kind: "platform_testimonial",
        context: "course_setup",
        sessionTitle: createdCourseTitles[0] || title.trim() || undefined,
      });
    } catch (err) {
      console.error("Failed to upload course", err);
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to publish course. Please try again.";
      setSubmitError(msg);
      setAlertConfig({
        isOpen: true,
        title: "Course Publishing Notice",
        message: msg,
        confirmText: "Dismiss",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  function handleAddStudentReq(): void {
    if (!newStudentReq.trim()) return;
    setStudentReqList([...studentReqList, newStudentReq.trim()]);
    setNewStudentReq("");
  }

  function handleRemoveStudentReq(idx: number): void {
    setStudentReqList(studentReqList.filter((_, i) => i !== idx));
  }

  function handleAddRequiredDoc(): void {
    if (!newDocName.trim()) return;
    if (!requiredDocList.includes(newDocName.trim())) {
      setRequiredDocList([...requiredDocList, newDocName.trim()]);
    }
    setNewDocName("");
  }

  function handleRemoveRequiredDoc(doc: string): void {
    setRequiredDocList(requiredDocList.filter((d) => d !== doc));
  }

  function handleAddObjective(): void {
    if (!newObjective.trim()) return;
    setLearningObjectives([...learningObjectives, newObjective.trim()]);
    setNewObjective("");
  }

  function handleRemoveObjective(idx: number): void {
    setLearningObjectives((objectives) =>
      idx >= 0 && idx < objectives.length
        ? objectives.filter((_, objectiveIdx) => objectiveIdx !== idx)
        : objectives,
    );
  }

  // Curriculum Builder Handlers (Module -> Section -> Lecture)
  const createDefaultLecture = (
    type: CourseModuleItem["type"] = "text",
  ): CourseModuleItem => ({
    id: generateId("lec"),
    title: "",
    description: "",
    learningOutcome: "",
    duration: "",
    type,
    formats: [type],
    content: "",
  });

  const createDefaultSection = (): CourseSection => ({
    id: generateId("sec"),
    title: "",
    description: "",
    learningObjectives: "",
    items: [createDefaultLecture()],
  });

  const handleAddModule = (explicitTerm?: { id: string; name: string }) => {
    const resolvedTerm =
      explicitTerm ||
      (isBasicEduOrg && activeSyllabusTermId !== "all"
        ? activeBasicSessionTerms.find((t) => t.id === activeSyllabusTermId)
        : isBasicEduOrg && selectedBasicTermObj
        ? selectedBasicTermObj
        : undefined);
    setModules((prev) => [
      ...prev,
      {
        id: generateId("mod"),
        title: "",
        description: "",
        learningGoals: "",
        termId: resolvedTerm?.id,
        termName: resolvedTerm?.name,
        sections: [createDefaultSection()],
        items: [],
      },
    ]);
  };

  const handleScaffoldAllTermModules = () => {
    if (!isBasicEduOrg || activeBasicSessionTerms.length === 0) return;
    setModules((prev) => {
      const next = [...prev];
      activeBasicSessionTerms.forEach((term) => {
        const hasForTerm = next.some((m) => m.termId === term.id);
        if (!hasForTerm) {
          next.push({
            id: generateId("mod"),
            title: `${term.name} — Unit 1`,
            description: "",
            learningGoals: "",
            termId: term.id,
            termName: term.name,
            sections: [createDefaultSection()],
            items: [],
          });
        }
      });
      return next;
    });
  };

  const handleUpdateModule = (mIdx: number, patch: Partial<CourseModule>) => {
    setModules((prev) =>
      prev.map((m, idx) => (idx === mIdx ? { ...m, ...patch } : m)),
    );
  };

  const handleRemoveModule = (mIdx: number) => {
    setModules((prev) => prev.filter((_, idx) => idx !== mIdx));
  };

  const handleAddSection = (mIdx: number) => {
    setModules((prev) =>
      prev.map((m, idx) =>
        idx === mIdx
          ? { ...m, sections: [...(m.sections || []), createDefaultSection()] }
          : m,
      ),
    );
  };

  const handleUpdateSection = (
    mIdx: number,
    sIdx: number,
    patch: Partial<CourseSection>,
  ) => {
    setModules((prev) =>
      prev.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) =>
          si === sIdx ? { ...s, ...patch } : s,
        );
        return { ...m, sections: nextSections };
      }),
    );
  };

  const handleRemoveSection = (mIdx: number, sIdx: number) => {
    setModules((prev) =>
      prev.map((m, idx) => {
        if (idx !== mIdx) return m;
        return {
          ...m,
          sections: (m.sections || []).filter((_, si) => si !== sIdx),
        };
      }),
    );
  };

  const handleAddLecture = (
    mIdx: number,
    sIdx: number,
    type: CourseModuleItem["type"] = "text",
  ) => {
    setModules((prev) =>
      prev.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          return {
            ...s,
            items: [...(s.items || []), createDefaultLecture(type)],
          };
        });
        return { ...m, sections: nextSections };
      }),
    );
  };

  const handleUpdateLecture = (
    mIdx: number,
    sIdx: number,
    lIdx: number,
    patch: Partial<CourseModuleItem>,
  ) => {
    setModules((prev) =>
      prev.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          const nextItems = (s.items || []).map((l, li) =>
            li === lIdx ? { ...l, ...patch } : l,
          );
          return { ...s, items: nextItems };
        });
        return { ...m, sections: nextSections };
      }),
    );
  };

  const handleToggleLectureFormat = (
    mIdx: number,
    sIdx: number,
    lIdx: number,
    fmt: NonNullable<CourseModuleItem["formats"]>[number],
  ) => {
    setModules((prev) =>
      prev.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          const nextItems = (s.items || []).map((l, li) => {
            if (li !== lIdx) return l;
            const currentFormats = l.formats?.length ? l.formats : [l.type];
            const exists = currentFormats.includes(fmt);
            const updatedFormats = exists
              ? currentFormats.length > 1
                ? currentFormats.filter((f) => f !== fmt)
                : currentFormats
              : [...currentFormats, fmt];
            return {
              ...l,
              formats: updatedFormats,
              type: updatedFormats[0] || l.type,
            };
          });
          return { ...s, items: nextItems };
        });
        return { ...m, sections: nextSections };
      }),
    );
  };

  const handleRemoveLecture = (mIdx: number, sIdx: number, lIdx: number) => {
    setModules((prev) =>
      prev.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          return {
            ...s,
            items: (s.items || []).filter((_, li) => li !== lIdx),
          };
        });
        return { ...m, sections: nextSections };
      }),
    );
  };

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 pb-12 font-body">
      {/* Course Creator Header & Step Navigation Bar */}
      <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setShowStepMenu((prev) => !prev)}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
              aria-label="Toggle Course Sections Menu"
              title="Jump between Add Course sections"
            >
              {showStepMenu ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center space-x-1.5 text-sm font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition cursor-pointer font-heading"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Cancel</span>
            </button>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700"></div>
            <h1 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading tracking-tight flex items-center">
              Course Creator
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {isDraftRestored && (
              <span className="hidden md:inline-flex text-[10px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-800/60 uppercase tracking-wider font-heading">
                Auto-Saved
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setDraftListVersion((v) => v + 1);
                setShowDraftsMenu((prev) => !prev);
              }}
              className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/40 text-slate-700 dark:text-slate-200 text-[11px] font-bold rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer font-heading"
              title="Manage drafts for this organisation (isolated per tab and school)"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
              <span>Drafts</span>
              {scopedDrafts.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]">
                  {scopedDrafts.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleStartNewDraft}
              className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] hover:text-[#0078d4] text-slate-600 dark:text-slate-300 text-[11px] font-bold rounded-lg transition inline-flex items-center gap-1 cursor-pointer font-heading"
              title="Start a blank course draft without overwriting existing drafts"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Draft</span>
            </button>
            {(isDraftRestored || Boolean(title.trim()) || Boolean(description.trim())) && (
              <button
                type="button"
                onClick={clearDraft}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 hover:text-red-600 text-slate-500 text-[11px] font-bold rounded-lg transition inline-flex items-center gap-1 cursor-pointer font-heading"
                title="Discard this draft"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Discard</span>
              </button>
            )}
          </div>
        </div>

        {/* Scoped Drafts Manager Panel (Per Organisation & Tab-Isolated) */}
        {showDraftsMenu && (
          <div className="px-4 sm:px-6 py-3.5 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-100 dark:border-slate-700/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 font-heading">
                  Saved Drafts — {activeOrg?.name || "Current Workspace"}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Drafts are isolated per organisation and per browser tab so switching schools or opening multiple tabs never overwrites your work.
                </p>
              </div>
              <button
                type="button"
                onClick={handleStartNewDraft}
                className="px-3 py-1.5 bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer font-heading"
              >
                <Plus className="w-3.5 h-3.5" />
                Start Fresh Draft
              </button>
            </div>
            {scopedDrafts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 italic py-1">
                No saved drafts for this organisation yet. Start typing below and your draft will auto-save automatically.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {scopedDrafts.map((d) => {
                  const isCurrent = d.draftId === activeDraftId;
                  return (
                    <div
                      key={d.draftId}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                        isCurrent
                          ? "bg-[#0078d4]/10 border-[#0078d4]/40 text-slate-900 dark:text-white"
                          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSwitchDraft(d.draftId)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="font-bold truncate">
                          {d.title || "Untitled Draft"}
                          {isCurrent && (
                            <span className="ml-1.5 text-[10px] font-bold text-[#0078d4] dark:text-[#04a4ec]">
                              (Active)
                            </span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Updated {new Date(d.updatedAt).toLocaleString()}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(d.draftId)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition cursor-pointer shrink-0"
                        title="Delete draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Hamburger Section Jump Menu */}
        {showStepMenu && (
          <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-100 dark:border-slate-700/70 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {visibleSteps.map((stepObj, idx) => {
              const displayNum = idx + 1;
              const isActive = effectiveStepId === stepObj.id;
              return (
                <button
                  key={stepObj.id}
                  type="button"
                  onClick={() => {
                    setCurrentStep(stepObj.id);
                    setShowStepMenu(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-left text-xs font-bold transition flex items-center space-x-2 cursor-pointer border ${
                    isActive
                      ? "bg-[#0078d4] text-white border-[#0078d4]"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/40"
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-80">
                    {displayNum}.
                  </span>
                  <span className="truncate">{stepObj.title}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Streamlined Stepper Bar in Header */}
        <div className="bg-slate-50 dark:bg-slate-900/50 px-4 sm:px-6 py-3 border-t border-slate-100 dark:border-slate-700/70">
          <div
            className={`grid grid-cols-1 gap-2 ${
              visibleSteps.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"
            }`}
          >
            {visibleSteps.map((stepObj, i) => {
              const isActive = effectiveStepId === stepObj.id;
              const isPassed = currentVisibleStepIndex > i;
              return (
                <button
                  key={stepObj.id}
                  type="button"
                  onClick={() => setCurrentStep(stepObj.id)}
                  className={`px-3 py-2 rounded-xl border text-left transition flex items-center gap-2.5 cursor-pointer ${
                    isActive
                      ? "bg-[#0078d4] text-white border-[#0078d4] shadow-2xs"
                      : isPassed
                        ? "bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300"
                        : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0078d4]/40"
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                      isActive
                        ? "bg-white/20 text-white"
                        : isPassed
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {isPassed ? <Check className="w-3 h-3" /> : i + 1}
                  </span>
                  <span className="text-xs font-bold font-heading truncate">
                    {stepObj.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Persistent Top Pre-Configured Academic Setup Selector Bar (Basic & Higher Ed) */}
      {!isAcademicSetupBlocked &&
        activeOrg &&
        ((isBasicEduOrg && activeBasicConfig) ||
          (isHigherEduInstitution && activeHigherConfig)) && (
          <AcademicContextSelectorBar
            mode="create"
            sticky
            organization={activeOrg}
            basicConfig={activeBasicConfig}
            higherConfig={activeHigherConfig}
            basicSelection={{
              sessionId: basicSessionId || selectedBasicSessionObj?.id || "",
              classId: basicClassId,
              armId: basicArmId,
              termId: basicTermId,
              subjectName: basicSubjectName,
            }}
            onBasicChange={(next) => {
              setBasicSessionId(next.sessionId);
              setBasicClassId(next.classId);
              setBasicArmId(next.armId);
              setBasicTermId(next.termId);
              setBasicSubjectName(next.subjectName);
              setActiveSyllabusTermId(next.termId || "all");
              const ses = basicSessionsList.find((s) => s.id === next.sessionId);
              if (ses) setSessionName(ses.name);
              const cls = basicClassesList.find((c) => c.id === next.classId);
              if (cls && !price) {
                const suggested =
                  resolvedBasicBilling === "per_session"
                    ? cls.tuitionPerSession
                    : cls.tuitionPerTerm;
                if (suggested && suggested > 0) setPrice(String(suggested));
              }
              if (cls) {
                const arm = (cls.arms || []).find((a) => a.id === next.armId);
                setTitle(
                  buildBasicCourseTitle(cls.name, next.subjectName, arm?.name),
                );
              }
            }}
            higherSelection={{
              sessionId: higherSessionId || selectedHigherSessionObj?.id || "",
              facultyId: higherFacultyId,
              departmentId: higherDepartmentId,
              programId: higherProgramId,
              level: higherLevel,
              periodId: higherPeriodId,
              catalogCourseId: higherCatalogCourseId,
            }}
            onHigherChange={(next) => {
              setHigherSessionId(next.sessionId);
              setHigherFacultyId(next.facultyId);
              setHigherDepartmentId(next.departmentId);
              setHigherProgramId(next.programId);
              setHigherLevel(next.level);
              setHigherPeriodId(next.periodId);
              setHigherCatalogCourseId(next.catalogCourseId);
              const ses = higherSessionsList.find((s) => s.id === next.sessionId);
              if (ses) setSessionName(ses.name);
              const fac = (activeHigherConfig?.faculties || []).find(
                (f) => f.id === next.facultyId,
              );
              const dept = (fac?.departments || []).find(
                (d) => d.id === next.departmentId,
              );
              const prog = (dept?.programs || []).find(
                (p) => p.id === next.programId,
              );
              const catCourse = (prog?.courses || []).find(
                (c) => c.id === next.catalogCourseId,
              );
              if (prog && !qualificationTitle.trim()) {
                setQualificationTitle(`${prog.degreeAward} ${prog.name}`);
                const awardLower = (prog.degreeAward || "").toLowerCase();
                if (awardLower.includes("phd") || awardLower.includes("doc")) {
                  setQualificationType("doctorate");
                } else if (awardLower.includes("m.") || awardLower.includes("mba") || awardLower.includes("master")) {
                  setQualificationType("masters");
                } else if (awardLower.includes("b.") || awardLower.includes("mbbs") || awardLower.includes("ll.b")) {
                  setQualificationType("bachelors");
                } else if (awardLower.includes("nd") || awardLower.includes("nce") || awardLower.includes("dip")) {
                  setQualificationType("diploma");
                }
              }
              if (catCourse) {
                setTitle(`${catCourse.code} — ${catCourse.title}`);
                setExamAttendanceGateEnabled(Boolean(catCourse.examAttendanceGateEnabled));
                setMinAttendanceForExamPercent(
                  Number(catCourse.minAttendanceForExamPercent ?? 75),
                );
              }
            }}
            onApplyToTitle={(suggested) => setTitle(suggested)}
          />
        )}

      {/* Academic Setup Required Gate */}
      {isAcademicSetupBlocked ? (
        <div className="space-y-4">
          {(currentUser.role === "instructor" || isSuperAdmin) &&
            approvedOrgs.length > 1 && (
              <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 max-w-2xl mx-auto">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                  Switch Sponsoring Organisation
                </label>
                <select
                  value={selectedOrgId || activeOrg?.id || ""}
                  onChange={(e) => handleSelectOrgScope(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm"
                >
                  {approvedOrgs.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.orgType || "Organisation"})
                    </option>
                  ))}
                </select>
              </div>
            )}
          <AcademicSetupRequiredPrompt
            organization={activeOrg}
            orgTypeFallback={isHigherEduInstitution ? "higher" : "basic"}
            variant="inline"
          />
        </div>
      ) : (
      /* Main Form Container */
      <div className="w-full bg-white dark:bg-slate-800 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-700 shadow-md overflow-hidden">
          
          <div className="p-4 sm:p-8">
            <form onSubmit={handleSubmit} noValidate className="flex flex-col">
              {submitError && (
                <div className="order-0 mb-6 p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-sm font-semibold flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-red-500" />
                    <span>{submitError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubmitError("")}
                    className="text-red-400 hover:text-red-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              
              {/* STEP 1: Basic Information */}
              <div className={effectiveStepId === 1 ? 'order-1 block animate-in fade-in slide-in-from-right-4 space-y-6' : 'hidden'}>
                
                {(currentUser.role === "instructor" || isSuperAdmin) && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                      Sponsoring Organisation {isSuperAdmin ? "(Override)" : ""} <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={selectedOrgId || (isSuperAdmin ? "org_backpack_global" : "")}
                      onChange={(e) => handleSelectOrgScope(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition shadow-2xs appearance-none cursor-pointer"
                    >
                      {isSuperAdmin && (
                        <option value="org_backpack_global">
                          Backpack Central Academy (Platform Default)
                        </option>
                      )}
                      {!isSuperAdmin && (
                        <option value="" disabled>
                          Select an approved organisation with instructor permission
                        </option>
                      )}
                      {organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          🏛️ {org.name} ({org.orgType || "Organisation"})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                    {isBasicEduOrg
                      ? "Course Title (Auto-generated from Class & Subject)"
                      : "Course Title"}{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  {isBasicEduOrg ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={autoBasicCourseTitle}
                        readOnly
                        placeholder="Select Class and Subject from the top Academic Placement bar"
                        className="w-full bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-not-allowed"
                      />
                      {basicAllArmsPreviewList.length > 1 && (
                        <div className="rounded-xl bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] p-3 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                          <p className="font-bold text-[#0078d4] dark:text-[#04a4ec]">
                            Separate arm courses that will be created ({basicAllArmsPreviewList.length}):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {basicAllArmsPreviewList.map((armTitle) => (
                              <span
                                key={armTitle}
                                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-[#b8daf4] dark:border-[#254b68] font-semibold text-[11px]"
                              >
                                {armTitle}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="relative group">
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Master of Software Architecture"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setTitle((prev: string) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                    Course Description <span className="text-red-500">*</span>
                  </label>
                  <div className="relative group">
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Detailed overview of the curriculum and learning outcomes..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 pt-3 pb-12 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] h-36 leading-relaxed transition shadow-2xs resize-none"
                    />
                    <div className="absolute right-3 bottom-3 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                      <SpeechToTextButton
                        onTranscript={(text) =>
                          setDescription((prev: string) => (prev ? `${prev} ${text}` : text))
                        }
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                    Subtitle or Hook (Optional)
                  </label>
                  <div className="relative group">
                    <input
                      type="text"
                      value={subtitle}
                      onChange={(e) => setSubtitle(e.target.value)}
                      placeholder="A short summary explaining the unique value proposition..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                      <SpeechToTextButton
                        onTranscript={(text) =>
                          setSubtitle((prev: any) => (prev ? `${prev} ${text}` : text))
                        }
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                    Why This Course Matters & Philosophy (Optional)
                  </label>
                  <div className="relative group">
                    <textarea
                      value={whyItMatters}
                      onChange={(e) => setWhyItMatters(e.target.value)}
                      placeholder="Explain why this course is essential, its educational philosophy..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 pt-3 pb-12 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] h-28 leading-relaxed transition shadow-2xs resize-none"
                    />
                    <div className="absolute right-3 bottom-3 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                      <SpeechToTextButton
                        onTranscript={(text) =>
                          setWhyItMatters((prev: any) => (prev ? `${prev} ${text}` : text))
                        }
                      />
                    </div>
                  </div>
                </div>

                {isHigherEduInstitution && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100 font-heading">
                          Exam Attendance Gate (This Course)
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Require students enrolled in this specific course to meet a minimum attendance threshold before taking Exams.
                        </p>
                      </div>
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={examAttendanceGateEnabled}
                          onChange={(e) =>
                            setExamAttendanceGateEnabled(e.target.checked)
                          }
                          className="w-4 h-4 rounded accent-[#0078d4]"
                        />
                        <span>Gate Exam by Attendance</span>
                      </label>
                    </div>
                    {examAttendanceGateEnabled && (
                      <div className="flex items-center gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
                        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                          Minimum Attendance Required (%)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={minAttendanceForExamPercent}
                          onChange={(e) =>
                            setMinAttendanceForExamPercent(
                              Math.max(1, Math.min(100, Number(e.target.value) || 75)),
                            )
                          }
                          className="w-24 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* STEP 1 (Part 2): Pricing & Admissions (Vocational / Non-Formal Only) */}
              {!isFormalAcademicOrg && (
              <div className={effectiveStepId === 1 ? 'order-2 block animate-in fade-in slide-in-from-right-4 space-y-6 mt-8 pt-6 border-t border-slate-200/80 dark:border-slate-700/80' : 'hidden'}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                      Pricing, Funding &amp; Admissions
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Set tuition or leave blank for a free course. Admissions default to Open.
                    </p>
                  </div>
                </div>
                
                {isVocationalOrg && (
                  <div className="p-6 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading flex items-center">
                      <HeartHandshake className="w-4 h-4 mr-2 text-[#0078d4] dark:text-[#04a4ec]" />
                      Vocational Funding Model
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => setFundingModel("direct_tuition")}
                        className={`p-5 rounded-2xl border text-left transition-all cursor-pointer ${
                          fundingModel === "direct_tuition"
                            ? "bg-white dark:bg-slate-800 border-[#0078d4] ring-2 ring-[#0078d4]/20 shadow-sm"
                            : "bg-white/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-slate-900 dark:text-white text-sm font-heading">
                            Charge Tuition
                          </span>
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${fundingModel === "direct_tuition" ? "border-[#0078d4] bg-[#0078d4]" : "border-slate-300 dark:border-slate-600"}`}>
                            {fundingModel === "direct_tuition" && <span className="w-2 h-2 rounded-full bg-white" />}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Students pay tuition directly via one-time payment or instalments.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setFundingModel("donations_sponsorships");
                          if (!tuitionCostPerStudent && price) setTuitionCostPerStudent(price);
                        }}
                        className={`p-5 rounded-2xl border text-left transition-all cursor-pointer ${
                          fundingModel === "donations_sponsorships"
                            ? "bg-white dark:bg-slate-800 border-[#0078d4] ring-2 ring-[#0078d4]/20 shadow-sm"
                            : "bg-white/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-slate-900 dark:text-white text-sm font-heading">
                            Donations & Sponsorships
                          </span>
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${fundingModel === "donations_sponsorships" ? "border-[#0078d4] bg-[#0078d4]" : "border-slate-300 dark:border-slate-600"}`}>
                            {fundingModel === "donations_sponsorships" && <span className="w-2 h-2 rounded-full bg-white" />}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Accept donations. Only fully covered students are admitted (Tuition is 0).
                        </p>
                      </button>
                    </div>

                    {fundingModel === "donations_sponsorships" && (
                      <div className="p-5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2 font-heading">
                          Tuition Cost per Student <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="1"
                            value={tuitionCostPerStudent || price}
                            onChange={(e) => {
                              setTuitionCostPerStudent(e.target.value);
                              setPrice(e.target.value);
                            }}
                            placeholder="e.g. 75000"
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition pr-24"
                          />
                          <span className="absolute right-4 top-3.5 text-xs font-bold text-slate-400 font-heading">
                            {currency} / student
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isBasicEduOrg && (
                  <div className="p-6 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-4">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading">
                      Basic School Tuition Fee Cycle
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          setBasicTuitionBilling("per_term");
                          if (selectedBasicClassObj?.tuitionPerTerm) {
                            setPrice(String(selectedBasicClassObj.tuitionPerTerm));
                          }
                        }}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                          resolvedBasicBilling === "per_term"
                            ? "bg-white dark:bg-slate-800 border-[#0078d4] ring-2 ring-[#0078d4]/20 shadow-sm"
                            : "bg-white/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-slate-900 dark:text-white text-sm font-heading">
                            Per Term Tuition
                          </span>
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${resolvedBasicBilling === "per_term" ? "border-[#0078d4] bg-[#0078d4]" : "border-slate-300 dark:border-slate-600"}`}>
                            {resolvedBasicBilling === "per_term" && <span className="w-2 h-2 rounded-full bg-white" />}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Fee applies per academic term (supports pay-in-full and instalments below).
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setBasicTuitionBilling("per_session");
                          if (selectedBasicClassObj?.tuitionPerSession) {
                            setPrice(String(selectedBasicClassObj.tuitionPerSession));
                          }
                        }}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                          resolvedBasicBilling === "per_session"
                            ? "bg-white dark:bg-slate-800 border-[#0078d4] ring-2 ring-[#0078d4]/20 shadow-sm"
                            : "bg-white/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-bold text-slate-900 dark:text-white text-sm font-heading">
                            Per Session Tuition
                          </span>
                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${resolvedBasicBilling === "per_session" ? "border-[#0078d4] bg-[#0078d4]" : "border-slate-300 dark:border-slate-600"}`}>
                            {resolvedBasicBilling === "per_session" && <span className="w-2 h-2 rounded-full bg-white" />}
                          </div>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Fee covers the entire academic session (supports pay-in-full and instalments below).
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {(!isVocationalOrg || fundingModel === "direct_tuition") && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                        {isBasicEduOrg
                          ? `Tuition Fee (${resolvedBasicBilling === "per_session" ? "Per Session" : "Per Term"} • 0 for Free)`
                          : "Tuition Fee (0 for Free)"}{" "}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        placeholder="0"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                        Currency
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition shadow-2xs appearance-none cursor-pointer"
                      >
                        <option value="NGN">NGN (Nigerian Naira)</option>
                        <option value="GHS">GHS (Ghanaian Cedi)</option>
                        <option value="KES">KES (Kenyan Shilling)</option>
                        <option value="ZAR">ZAR (South African Rand)</option>
                        <option value="USD">USD (US Dollar)</option>
                        <option value="GBP">GBP (British Pound)</option>
                        <option value="EUR">EUR (Euro)</option>
                        <option value="CAD">CAD (Canadian Dollar)</option>
                        <option value="AUD">AUD (Australian Dollar)</option>
                        <option value="INR">INR (Indian Rupee)</option>
                      </select>
                    </div>
                  </div>
                )}

                {(!isVocationalOrg || fundingModel === "direct_tuition") && Number(price) > 0 && (
                  <div className="p-6 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading">
                      Payment Terms (Select one or both)
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !allowPayInFull;
                          if (!nextVal && !allowInstallments) return;
                          setAllowPayInFull(nextVal);
                        }}
                        className={`p-4 rounded-xl border text-left transition-all flex items-start space-x-3 cursor-pointer ${
                          allowPayInFull
                            ? "bg-white dark:bg-slate-800 border-[#0078d4] ring-2 ring-[#0078d4]/20 shadow-sm"
                            : "bg-white/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <div className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 border transition-all ${allowPayInFull ? "bg-[#0078d4] border-[#0078d4] text-white" : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600"}`}>
                          {allowPayInFull && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 dark:text-white text-sm block font-heading">Pay in Full</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 block">100% upfront payment.</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const nextVal = !allowInstallments;
                          if (!nextVal && !allowPayInFull) return;
                          setAllowInstallments(nextVal);
                        }}
                        className={`p-4 rounded-xl border text-left transition-all flex items-start space-x-3 cursor-pointer ${
                          allowInstallments
                            ? "bg-white dark:bg-slate-800 border-[#0078d4] ring-2 ring-[#0078d4]/20 shadow-sm"
                            : "bg-white/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <div className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 border transition-all ${allowInstallments ? "bg-[#0078d4] border-[#0078d4] text-white" : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600"}`}>
                          {allowInstallments && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 dark:text-white text-sm block font-heading">Instalments</span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 block">Pay in scheduled instalments over time.</span>
                        </div>
                      </button>
                    </div>

                    {allowInstallments && (
                      <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-4 animate-in fade-in">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading">
                          Instalment Schedule
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {['monthly', 'weekly', 'custom'].map(type => (
                            <button
                              key={type}
                              type="button"
                              onClick={() => setInstallmentInterval(type as any)}
                              className={`p-3 rounded-xl border text-xs font-bold text-center transition-all font-heading capitalize ${
                                installmentInterval === type
                                  ? "bg-[#0078d4] text-white border-[#0078d4] shadow-md"
                                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 cursor-pointer"
                              }`}
                            >
                              {type === 'custom' ? 'Custom Milestones' : type}
                            </button>
                          ))}
                        </div>

                        {installmentInterval === "custom" && (
                          <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                              Describe Custom Schedule
                            </label>
                            <div className="relative group">
                              <input
                                type="text"
                                value={customMilestonesText}
                                onChange={(e) => setCustomMilestonesText(e.target.value)}
                                placeholder="e.g. 40% upon admission, 30% mid-semester, 30% before finals"
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4] shadow-2xs"
                              />
                              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                                <SpeechToTextButton onTranscript={(text) => setCustomMilestonesText((prev: any) => prev ? `${prev} ${text}` : text)} />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-6 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading flex items-center">
                      <span className={`w-2.5 h-2.5 rounded-full mr-2.5 ${initialAdmissionStatus === "open" ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`} />
                      Admission Intake Controls
                    </label>
                    <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-1 font-heading">
                      <button
                        type="button"
                        onClick={() => setInitialAdmissionStatus("open")}
                        className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                          initialAdmissionStatus === "open" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-900"
                        }`}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => setInitialAdmissionStatus("closed")}
                        className={`px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                          initialAdmissionStatus === "closed" ? "bg-red-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-900"
                        }`}
                      >
                        Closed
                      </button>
                    </div>
                  </div>

                  {isBasicEduOrg && (
                    <div className="p-3.5 rounded-xl bg-[#0078d4]/8 dark:bg-[#0078d4]/15 border border-[#0078d4]/25 space-y-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        School Session &amp; Admission Window
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        Basic Education is organised by school session (
                        {activeBasicConfig?.sessionsPerYear || 1}{" "}
                        {(activeBasicConfig?.sessionsPerYear || 1) === 1
                          ? "session"
                          : "sessions"}
                        /year configured). Set an optional <strong>Admission Close / Deadline</strong> date below, or leave it blank to accept enrolments anytime.
                      </p>
                      {basicSessionsList.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                            School Sessions:
                          </span>
                          {basicSessionsList.map((bs) => (
                            <button
                              key={bs.id}
                              type="button"
                              onClick={() => {
                                setBasicSessionId(bs.id);
                                setSessionName(bs.name);
                                if (bs.admissionDeadline) {
                                  setApplicationDeadline(bs.admissionDeadline);
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                                (selectedBasicSessionObj?.id === bs.id &&
                                  sessionName === bs.name)
                                  ? "bg-[#0078d4] border-[#0078d4] text-white"
                                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#0078d4]"
                              }`}
                            >
                              {bs.name}
                              {bs.admissionDeadline
                                ? ` · Closes ${bs.admissionDeadline}`
                                : ""}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                        Initial Intake Name <span className="text-red-500">*</span>
                      </label>
                      <div className="relative group">
                        <input
                          type="text"
                          value={sessionName}
                          onChange={(e) => setSessionName(e.target.value)}
                          placeholder="e.g. 2026/2027 Session"
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] shadow-2xs"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                          <SpeechToTextButton onTranscript={(text) => setSessionName((prev: any) => prev ? `${prev} ${text}` : text)} />
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                        {isBasicEduOrg
                          ? "Admission Close / Deadline (Optional)"
                          : "Deadline (Optional)"}
                      </label>
                      <input
                        type="date"
                        min={
                          isBasicEduOrg && initialAdmissionStatus === "open"
                            ? getLocalTodayYmd()
                            : undefined
                        }
                        value={
                          applicationDeadline ||
                          (isBasicEduOrg
                            ? selectedBasicSessionObj?.admissionDeadline || ""
                            : "")
                        }
                        onChange={(e) => setApplicationDeadline(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] shadow-2xs cursor-pointer"
                      />
                      {isBasicEduOrg && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                          {(applicationDeadline ||
                            selectedBasicSessionObj?.admissionDeadline) ? (
                            <>
                              Session starts{" "}
                              <strong className="text-slate-700 dark:text-slate-200">
                                {formatShortYmd(
                                  selectedBasicSessionObj?.sessionStartDate ||
                                    getNextDayYmd(
                                      applicationDeadline ||
                                        selectedBasicSessionObj?.admissionDeadline,
                                    ),
                                )}
                              </strong>{" "}
                              once admission closes.
                            </>
                          ) : (
                            "Optional — leave blank to allow rolling or mid-term enrolments."
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              )}

              {/* Collapsible Optional Settings Toggle (Requirements, Docs, Pacing & Language) */}
              {((isFormalAcademicOrg && effectiveStepId === 1) ||
                (!isFormalAcademicOrg && effectiveStepId === 2)) && (
                <div className="order-4 mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-700/80">
                  <button
                    type="button"
                    onClick={() => setShowOptionalSettings((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/40 transition cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white font-heading">
                          {isFormalAcademicOrg
                            ? "Optional: Pacing, Duration & Language"
                            : "Optional: Admission Requirements, Documents & Pacing"}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          Smart defaults applied ({pacing} · {durationWeeks || "8 Weeks"} · {language || "English"}
                          {!isFormalAcademicOrg && (requiredDocList.length > 0 || studentReqList.length > 0)
                            ? ` · ${requiredDocList.length} doc(s), ${studentReqList.length} req(s)`
                            : ""}
                          )
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#0078d4] dark:text-[#04a4ec] inline-flex items-center gap-1 shrink-0 font-heading">
                      {showOptionalSettings ? (
                        <>
                          Hide <ChevronUp className="w-4 h-4" />
                        </>
                      ) : (
                        <>
                          Customise <ChevronDown className="w-4 h-4" />
                        </>
                      )}
                    </span>
                  </button>
                </div>
              )}

              {/* OPTIONAL: Requirements & Docs (Vocational / Non-Formal Only) */}
              {!isFormalAcademicOrg && (
              <div className={effectiveStepId === 2 && showOptionalSettings ? 'order-5 block animate-in fade-in slide-in-from-top-2 space-y-6 mt-4' : 'hidden'}>
                
                <div className="bg-slate-50 dark:bg-slate-900/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading">
                      Required Admission Documents
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Students must upload these documents during application.
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <div className="flex-1 relative group">
                      <input
                        type="text"
                        value={newDocName}
                        onChange={(e) => setNewDocName(e.target.value)}
                        placeholder="e.g. High School Transcript"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setNewDocName((prev) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddRequiredDoc}
                      className="px-5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] hover:text-[#0078d4] text-slate-700 dark:text-slate-300 rounded-xl text-sm font-bold transition flex items-center cursor-pointer shadow-2xs font-heading"
                    >
                      <Plus className="w-4 h-4 mr-1.5" /> Add
                    </button>
                  </div>

                  {requiredDocList.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {requiredDocList.map((doc) => (
                        <span key={doc} className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#d6e9f8]/60 dark:bg-[#0078d4]/15 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20 text-xs font-bold font-heading">
                          {doc}
                          <button type="button" onClick={() => handleRemoveRequiredDoc(doc)} className="ml-2 hover:text-red-500 transition cursor-pointer">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-slate-50 dark:bg-slate-900/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading">
                      Student Eligibility Criteria
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Skills or knowledge required prior to taking this course.
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <div className="flex-1 relative group">
                      <input
                        type="text"
                        value={newStudentReq}
                        onChange={(e) => setNewStudentReq(e.target.value)}
                        placeholder="e.g. Basic understanding of JavaScript"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setNewStudentReq((prev) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddStudentReq}
                      className="px-5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] hover:text-[#0078d4] text-slate-700 dark:text-slate-300 rounded-xl text-sm font-bold transition flex items-center cursor-pointer shadow-2xs font-heading"
                    >
                      <Plus className="w-4 h-4 mr-1.5" /> Add
                    </button>
                  </div>

                  {studentReqList.length > 0 && (
                    <ul className="space-y-2 pt-2">
                      {studentReqList.map((req, idx) => (
                        <li key={idx} className="flex items-center justify-between p-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 shadow-2xs">
                          <span>• {req}</span>
                          <button type="button" onClick={() => handleRemoveStudentReq(idx)} className="text-slate-400 hover:text-red-500 transition p-1 cursor-pointer">
                            <X className="w-4 h-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              )}

              {/* OPTIONAL: Pacing & Language */}
              <div className={((isFormalAcademicOrg && effectiveStepId === 1) || (!isFormalAcademicOrg && effectiveStepId === 2)) && showOptionalSettings ? 'order-6 block animate-in fade-in slide-in-from-top-2 space-y-6 mt-4' : 'hidden'}>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                      Course Pacing
                    </label>
                    <select
                      value={pacing}
                      onChange={(e) => setPacing(e.target.value as any)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition shadow-2xs appearance-none cursor-pointer"
                    >
                      <option value="blended">Blended Learning</option>
                      <option value="self-paced">Self-Paced</option>
                      <option value="live-online">Live Online (Cohort)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                      Duration
                    </label>
                    <div className="relative group">
                      <input
                        type="text"
                        value={durationWeeks}
                        onChange={(e) => setDurationWeeks(e.target.value)}
                        placeholder="e.g. 8 Weeks"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setDurationWeeks((prev: any) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                      Weekly Commitment
                    </label>
                    <div className="relative group">
                      <input
                        type="text"
                        value={timeCommitment}
                        onChange={(e) => setTimeCommitment(e.target.value)}
                        placeholder="e.g. 6–8 hours"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setTimeCommitment((prev: any) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                      Primary Language
                    </label>
                    <div className="relative group">
                      <input
                        type="text"
                        value={language}
                        onChange={(e) => setLanguage(e.target.value)}
                        placeholder="e.g. English"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setLanguage((prev: any) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                      Subtitles (comma-separated)
                    </label>
                    <div className="relative group">
                      <input
                        type="text"
                        value={subtitlesInput}
                        onChange={(e) => setSubtitlesInput(e.target.value)}
                        placeholder="e.g. English [CC], Spanish"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setSubtitlesInput((prev: any) => (prev ? `${prev}, ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                    Access Duration
                  </label>
                  <select
                    value={accessDuration}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAccessDuration(val);
                      setStudentRemovalOnGraduation(
                        val.toLowerCase().includes("removal") ||
                          val.toLowerCase().includes("graduate") ||
                          val.toLowerCase().includes("cohort") ||
                          val.toLowerCase().includes("enrolment") ||
                          val.toLowerCase().includes("continuous"),
                      );
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition shadow-2xs appearance-none cursor-pointer"
                  >
                    <option value="Continuous Study Access">Continuous Study Access (No predetermined time limit)</option>
                    <option value="Lifetime Access">Lifetime Access</option>
                    <option value="Academic Session Cohort">Academic Session Cohort (Revoked upon session close)</option>
                  </select>
                </div>
              </div>

              {/* Learning & Instructor (Step 1 for Formal Academic, Step 2 for Vocational) */}
              <div
                className={
                  (isFormalAcademicOrg && effectiveStepId === 1)
                    ? 'order-2 block animate-in fade-in slide-in-from-right-4 space-y-6 mt-8 pt-6 border-t border-slate-200/80 dark:border-slate-700/80'
                    : (!isFormalAcademicOrg && effectiveStepId === 2)
                      ? 'order-2 block animate-in fade-in slide-in-from-right-4 space-y-6'
                      : 'hidden'
                }
              >
                
                <div className="bg-slate-50 dark:bg-slate-900/50 p-6 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading">
                      Learning Objectives
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      What will students learn in this course?
                    </p>
                  </div>

                  <div className="flex gap-3">
                    <div className="flex-1 relative group">
                      <input
                        type="text"
                        value={newObjective}
                        onChange={(e) => setNewObjective(e.target.value)}
                        placeholder="e.g. Architect scalable enterprise backends"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] shadow-2xs"
                      />
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setNewObjective((prev) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddObjective}
                      className="px-5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] hover:text-[#0078d4] text-slate-700 dark:text-slate-300 rounded-xl text-sm font-bold transition flex items-center cursor-pointer shadow-2xs font-heading"
                    >
                      <Plus className="w-4 h-4 mr-1.5" /> Add
                    </button>
                  </div>

                  {learningObjectives.length > 0 && (
                    <ul className="space-y-2 pt-2">
                      {learningObjectives.map((obj, idx) => (
                        <li key={idx} className="flex items-center justify-between p-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 shadow-2xs">
                          <span className="flex items-center">
                            <CheckCircle2 className="w-4 h-4 text-[#0078d4] mr-2 shrink-0" /> {obj}
                          </span>
                          <button type="button" onClick={() => handleRemoveObjective(idx)} className="text-slate-400 hover:text-red-500 transition p-1 cursor-pointer">
                            <X className="w-4 h-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading mb-4">Instructor Profile</h3>
                  
                  {availableOrgInstructors.length > 0 && (
                    <div className="mb-5 p-4 bg-[#d6e9f8]/30 dark:bg-[#0078d4]/10 rounded-xl border border-[#0078d4]/20 space-y-2.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
                        Assign Existing Organisation Instructor (Optional)
                      </label>
                      <select
                        value={selectedInstructorMemberId}
                        onChange={(e) => {
                          const mId = e.target.value;
                          setSelectedInstructorMemberId(mId);
                          const matched = availableOrgInstructors.find((m) => m.id === mId);
                          if (matched) {
                            setInstructorName(matched.name);
                            if (matched.department) setInstructorTitle(matched.department);
                          }
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition shadow-2xs appearance-none cursor-pointer"
                      >
                        <option value="">-- Choose an Instructor or Enter Manually --</option>
                        {availableOrgInstructors.map((inst) => (
                          <option key={inst.id} value={inst.id}>{inst.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Email-Based Instructor Search (Privacy-Preserving) */}
                  <div className="mb-5 p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 font-heading flex items-center">
                        <Search className="w-3.5 h-3.5 mr-1 text-[#0078d4]" /> Search Instructor by Email
                      </label>
                      <span className="text-[10px] text-slate-400">Search instructor accounts by email</span>
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        value={instructorEmailSearch}
                        onChange={(e) => setInstructorEmailSearch(e.target.value)}
                        placeholder="Enter instructor email to search and auto-assign..."
                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-8 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                      />
                      <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                      {instructorEmailSearch && (
                        <button
                          type="button"
                          onClick={() => setInstructorEmailSearch("")}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {instructorEmailSearch.trim().length >= 2 && (
                      <div className="pt-2">
                        {matchingPlatformInstructors.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                            {matchedStudentInSearch
                              ? `"${matchedStudentInSearch.email || matchedStudentInSearch.name}" is registered as a Student account and cannot be assigned as a course instructor.`
                              : `No matching approved instructor found for "${instructorEmailSearch}". You can enter details manually below.`}
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-36 overflow-y-auto">
                            {matchingPlatformInstructors.map((inst) => (
                              <div
                                key={inst.id}
                                className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                              >
                                <div className="truncate min-w-0 pr-2">
                                  <p className="font-bold text-slate-900 dark:text-white truncate">{inst.name}</p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{inst.email}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedInstructorMemberId(inst.id);
                                    setInstructorName(inst.name);
                                    if (inst.department) setInstructorTitle(inst.department);
                                    setInstructorEmailSearch("");
                                  }}
                                  className="px-2.5 py-1 bg-[#0078d4] hover:bg-[#006cbd] text-white font-semibold rounded-md text-xs shrink-0 cursor-pointer"
                                >
                                  Assign
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                        Instructor Name
                      </label>
                      <div className="relative group">
                        <input
                          type="text"
                          value={instructorName}
                          onChange={(e) => setInstructorName(e.target.value)}
                          placeholder="e.g. Dr. Jane Smith"
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                          <SpeechToTextButton
                            onTranscript={(text) =>
                              setInstructorName((prev: any) => (prev ? `${prev} ${text}` : text))
                            }
                          />
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                        Title & Credentials
                      </label>
                      <div className="relative group">
                        <input
                          type="text"
                          value={instructorTitle}
                          onChange={(e) => setInstructorTitle(e.target.value)}
                          placeholder="e.g. Professor of Computer Science"
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                          <SpeechToTextButton
                            onTranscript={(text) =>
                              setInstructorTitle((prev: any) => (prev ? `${prev} ${text}` : text))
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 font-heading">
                      Instructor Biography
                    </label>
                    <div className="relative group">
                      <textarea
                        value={instructorBio}
                        onChange={(e) => setInstructorBio(e.target.value)}
                        placeholder="Detailed educator background, research focus..."
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 pt-3 pb-12 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs h-28 resize-none"
                      />
                      <div className="absolute right-3 bottom-3 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            setInstructorBio((prev: any) => (prev ? `${prev} ${text}` : text))
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Credentials & Policies (Step 2 for Vocational / Non-Formal Only) */}
              {!isFormalAcademicOrg && (
                <div className={effectiveStepId === 2 ? 'order-3 block animate-in fade-in slide-in-from-right-4 space-y-6 mt-6' : 'hidden'}>
                  <div className="p-6 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs space-y-5">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading flex items-center">
                        <Award className="w-4 h-4 mr-2 text-[#0078d4] dark:text-[#04a4ec]" />
                        Credentials &amp; Policies
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Configure the awarded qualification, certificate wording, and refund policy for learners completing this course.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                          Awarded Qualification Type
                        </label>
                        <select
                          value={getQualificationSelectValue(safeQualificationType)}
                          onChange={(e) =>
                            setQualificationType(
                              e.target.value === "other"
                                ? encodeCustomQualificationType(
                                    getCustomQualificationTypeText(safeQualificationType),
                                  )
                                : e.target.value,
                            )
                          }
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition shadow-2xs cursor-pointer"
                        >
                          {qualificationTypeOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {isCustomQualificationType(safeQualificationType) && (
                          <div className="mt-2.5 p-3 rounded-xl bg-[#f0f7fd] dark:bg-[#0d2233] border border-[#b7dcf7] dark:border-[#1e4666] space-y-1.5">
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec]">
                              Specify Custom Qualification / Credential Type *
                            </label>
                            <input
                              type="text"
                              value={getCustomQualificationTypeText(safeQualificationType)}
                              onChange={(e) =>
                                setQualificationType(
                                  encodeCustomQualificationType(e.target.value),
                                )
                              }
                              placeholder="Type the exact qualification type (e.g. Chartered Hospitality Award, Trade Mastery Credential)"
                              className="w-full bg-white dark:bg-slate-900 border border-[#0078d4]/40 dark:border-[#04a4ec]/40 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30"
                            />
                            {!getCustomQualificationTypeText(safeQualificationType).trim() && (
                              <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                Please explicitly type the custom qualification or credential type above.
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                          Qualification Title
                        </label>
                        <div className="relative group">
                          <input
                            type="text"
                            value={qualificationTitle}
                            onChange={(e) => setQualificationTitle(e.target.value)}
                            placeholder={
                              getQualificationTypeMeta(safeQualificationType)?.titlePlaceholder ||
                              "e.g. Certified Cloud Practitioner"
                            }
                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-12 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                          />
                          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#0078d4] transition-colors">
                            <SpeechToTextButton
                              onTranscript={(text) =>
                                setQualificationTitle((prev: any) =>
                                  prev ? `${prev} ${text}` : text,
                                )
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                          Auto Certificate Header Text
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {deriveCertificateHeaderText(safeQualificationType)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                          Auto Certificate Qualification Title
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {deriveCertificateQualificationTitle(
                            qualificationTitle,
                            safeQualificationType,
                            title || "Course Qualification",
                          )}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                        Certification &amp; Digital Credentials Description
                      </label>
                      <textarea
                        rows={3}
                        value={certificationDetails}
                        onChange={(e) => setCertificationDetails(e.target.value)}
                        placeholder="Describe the certificate issued upon completion, verification ID, or accreditation details..."
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs leading-relaxed"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                        Refund Policy &amp; Guarantee Window
                      </label>
                      <textarea
                        rows={3}
                        value={refundPolicy}
                        onChange={(e) => setRefundPolicy(e.target.value)}
                        placeholder="e.g. 14-day money-back guarantee if requested before the second module opens."
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs leading-relaxed"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 6: Curriculum Builder (Module -> Section -> Lectures) */}
              <div className={effectiveStepId === 6 ? 'order-7 block animate-in fade-in slide-in-from-right-4 space-y-6' : 'hidden'}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading flex items-center">
                      <BookOpen className="w-4 h-4 mr-2 text-[#0078d4] dark:text-[#04a4ec]" />
                      {isBasicEduOrg
                        ? `Per-Term Syllabus Architecture${
                            selectedBasicClassObj?.name || customBasicClass.trim()
                              ? ` — ${selectedBasicClassObj?.name || customBasicClass.trim()}`
                              : ""
                          }`
                        : "Institutional Curriculum Architecture"}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isBasicEduOrg
                        ? "Organise each academic term's scheme of work into Modules, Sections, and multi-format Lectures."
                        : "Organise your syllabus sequentially into Modules, Sections, and multi-format Lectures."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isBasicEduOrg && activeBasicSessionTerms.length > 0 && (
                      <button
                        type="button"
                        onClick={handleScaffoldAllTermModules}
                        className="px-3.5 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold transition shadow-2xs flex items-center justify-center cursor-pointer font-heading"
                      >
                        <Layers className="w-3.5 h-3.5 mr-1.5 text-[#0078d4] dark:text-[#04a4ec]" />
                        Scaffold All Terms
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAddModule()}
                      className="px-4 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition shadow-2xs flex items-center justify-center shrink-0 cursor-pointer font-heading"
                    >
                      <Plus className="w-4 h-4 mr-1.5" />
                      {isBasicEduOrg && activeSyllabusTermId !== "all"
                        ? `Add ${
                            activeBasicSessionTerms.find(
                              (t) => t.id === activeSyllabusTermId,
                            )?.name || "Term"
                          } Module`
                        : "Add Module"}
                    </button>
                  </div>
                </div>

                {/* Per-Term Syllabus Tabs & Scheme of Work Overview (Basic Education) */}
                {isBasicEduOrg && activeBasicSessionTerms.length > 0 && (
                  <div className="p-4 sm:p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveSyllabusTermId("all")}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                          activeSyllabusTermId === "all"
                            ? "bg-[#0078d4] text-white shadow-2xs"
                            : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                        }`}
                      >
                        All Terms ({modules.length})
                      </button>
                      {activeBasicSessionTerms.map((term) => {
                        const termModCount = modules.filter(
                          (m) => m.termId === term.id,
                        ).length;
                        const isSelected = activeSyllabusTermId === term.id;
                        return (
                          <button
                            key={term.id}
                            type="button"
                            onClick={() => setActiveSyllabusTermId(term.id)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                              isSelected
                                ? "bg-[#0078d4] text-white shadow-2xs"
                                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                            }`}
                          >
                            {term.name} ({termModCount})
                          </button>
                        );
                      })}
                    </div>

                    {activeSyllabusTermId !== "all" && (() => {
                      const activeTerm = activeBasicSessionTerms.find(
                        (t) => t.id === activeSyllabusTermId,
                      );
                      if (!activeTerm) return null;
                      return (
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                            {activeTerm.name} Syllabus Overview / Scheme of Work
                          </label>
                          <textarea
                            rows={2}
                            value={basicTermOverviews[activeTerm.id] || ""}
                            onChange={(e) =>
                              setBasicTermOverviews((prev) => ({
                                ...prev,
                                [activeTerm.id]: e.target.value,
                              }))
                            }
                            placeholder={`Summarise key topics, weekly focus, and objectives covered in ${activeTerm.name}...`}
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                          />
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div className="space-y-6">
                  {(() => {
                    const visibleModuleEntries = modules
                      .map((mod, mIdx) => ({ mod, mIdx }))
                      .filter(({ mod }) =>
                        !isBasicEduOrg ||
                        activeSyllabusTermId === "all" ||
                        mod.termId === activeSyllabusTermId,
                      );

                    if (visibleModuleEntries.length === 0) {
                      const activeTermObj = activeBasicSessionTerms.find(
                        (t) => t.id === activeSyllabusTermId,
                      );
                      return (
                        <div className="p-12 text-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl space-y-3 bg-white dark:bg-slate-800">
                          <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
                          <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
                            {isBasicEduOrg && activeTermObj
                              ? `No syllabus modules added for ${activeTermObj.name} yet.`
                              : 'No modules created yet. Click "Add Module" to start structuring your curriculum.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleAddModule()}
                            className="px-4 py-2 bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold rounded-xl shadow-2xs font-heading cursor-pointer inline-flex items-center"
                          >
                            <Plus className="w-4 h-4 mr-1.5" />
                            {isBasicEduOrg && activeTermObj
                              ? `Add First ${activeTermObj.name} Module`
                              : "Add First Module"}
                          </button>
                        </div>
                      );
                    }

                    return visibleModuleEntries.map(({ mod, mIdx }) => {
                    const sections = mod.sections || [];
                    const isCollapsed = Boolean(collapsedModuleIds[mod.id]);
                    const totalLecturesCount = sections.reduce(
                      (acc, sec) => acc + (sec.items?.length || 0),
                      0,
                    );

                    return (
                      <div
                        key={mod.id || mIdx}
                        className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs overflow-hidden"
                      >
                        {/* Module Header Bar */}
                        <div className="p-5 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                          <div className="flex items-center space-x-3 min-w-0">
                            <span className="px-3 py-1 rounded-lg bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20 text-[11px] font-extrabold uppercase tracking-wider font-heading shrink-0">
                              Module {mIdx + 1}
                            </span>
                            {isBasicEduOrg && mod.termName && (
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold shrink-0">
                                {mod.termName}
                              </span>
                            )}
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white font-heading truncate">
                                {mod.title.trim() || `Untitled Module ${mIdx + 1}`}
                              </h4>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {sections.length} {sections.length === 1 ? "Section" : "Sections"} · {totalLecturesCount} {totalLecturesCount === 1 ? "Lecture" : "Lectures"}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedModuleIds((prev) => ({
                                  ...prev,
                                  [mod.id]: !prev[mod.id],
                                }))
                              }
                              className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
                              title={isCollapsed ? "Expand Module" : "Collapse Module"}
                            >
                              {isCollapsed ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronUp className="w-4 h-4" />
                              )}
                            </button>
                            {modules.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveModule(mIdx)}
                                className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-500 hover:border-red-200 transition cursor-pointer"
                                title="Delete Module"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {!isCollapsed && (
                          <div className="p-5 sm:p-6 space-y-6">
                            {/* Module Metadata Fields */}
                            <div className={`grid grid-cols-1 ${isBasicEduOrg && activeBasicSessionTerms.length > 0 ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4`}>
                              {isBasicEduOrg && activeBasicSessionTerms.length > 0 && (
                                <div>
                                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                                    Syllabus Term
                                  </label>
                                  <select
                                    value={mod.termId || ""}
                                    onChange={(e) => {
                                      const picked = activeBasicSessionTerms.find(
                                        (t) => t.id === e.target.value,
                                      );
                                      handleUpdateModule(mIdx, {
                                        termId: picked?.id || undefined,
                                        termName: picked?.name || undefined,
                                      });
                                    }}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                                  >
                                    <option value="">General / All Terms</option>
                                    {activeBasicSessionTerms.map((term) => (
                                      <option key={term.id} value={term.id}>
                                        {term.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                                  Module Title <span className="text-red-500">*</span>
                                </label>
                                <div className="relative group">
                                  <input
                                    type="text"
                                    value={mod.title}
                                    onChange={(e) =>
                                      handleUpdateModule(mIdx, { title: e.target.value })
                                    }
                                    placeholder={`e.g. Module ${mIdx + 1}: Foundations & Architecture`}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-11 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                                  />
                                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                                    <SpeechToTextButton
                                      onTranscript={(text) =>
                                        handleUpdateModule(mIdx, {
                                          title: mod.title ? `${mod.title} ${text}` : text,
                                        })
                                      }
                                    />
                                  </div>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                                  Module Learning Goals
                                </label>
                                <div className="relative group">
                                  <input
                                    type="text"
                                    value={mod.learningGoals || ""}
                                    onChange={(e) =>
                                      handleUpdateModule(mIdx, { learningGoals: e.target.value })
                                    }
                                    placeholder="Key competencies achieved upon finishing this module..."
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-11 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs"
                                  />
                                  <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                                    <SpeechToTextButton
                                      onTranscript={(text) =>
                                        handleUpdateModule(mIdx, {
                                          learningGoals: mod.learningGoals
                                            ? `${mod.learningGoals} ${text}`
                                            : text,
                                        })
                                      }
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                                Module Overview
                              </label>
                              <div className="relative group">
                                <textarea
                                  value={mod.description || ""}
                                  onChange={(e) =>
                                    handleUpdateModule(mIdx, { description: e.target.value })
                                  }
                                  placeholder="Brief academic overview of this module..."
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 pt-2.5 pb-10 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs h-20 resize-none"
                                />
                                <div className="absolute right-3 bottom-2.5 text-slate-400">
                                  <SpeechToTextButton
                                    onTranscript={(text) =>
                                      handleUpdateModule(mIdx, {
                                        description: mod.description
                                          ? `${mod.description} ${text}`
                                          : text,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Sections inside Module */}
                            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 font-heading flex items-center">
                                  <Layers className="w-3.5 h-3.5 mr-1.5 text-[#0078d4] dark:text-[#04a4ec]" />
                                  Sections in Module {mIdx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAddSection(mIdx)}
                                  className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#0078d4] dark:text-[#04a4ec] rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer font-heading"
                                >
                                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Section
                                </button>
                              </div>

                              {sections.map((sec, sIdx) => {
                                const lectures = sec.items || [];
                                return (
                                  <div
                                    key={sec.id || sIdx}
                                    className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 space-y-4 shadow-2xs"
                                  >
                                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-700/70">
                                      <div className="flex items-center space-x-2.5">
                                        <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[10px] font-bold uppercase tracking-wider font-heading border border-slate-200 dark:border-slate-700">
                                          Section {mIdx + 1}.{sIdx + 1}
                                        </span>
                                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading">
                                          {sec.title.trim() || `Section ${mIdx + 1}.${sIdx + 1}`}
                                        </span>
                                      </div>

                                      {sections.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => handleRemoveSection(mIdx, sIdx)}
                                          className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg transition cursor-pointer"
                                          title="Remove Section"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                      <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
                                          Section Title
                                        </label>
                                        <input
                                          type="text"
                                          value={sec.title}
                                          onChange={(e) =>
                                            handleUpdateSection(mIdx, sIdx, {
                                              title: e.target.value,
                                            })
                                          }
                                          placeholder={`e.g. Section ${sIdx + 1}: Core Concepts`}
                                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                        />
                                      </div>

                                      <div>
                                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
                                          Section Learning Objectives
                                        </label>
                                        <input
                                          type="text"
                                          value={sec.learningObjectives || ""}
                                          onChange={(e) =>
                                            handleUpdateSection(mIdx, sIdx, {
                                              learningObjectives: e.target.value,
                                            })
                                          }
                                          placeholder="What students master in this section..."
                                          className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                        />
                                      </div>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
                                        Section Description (Optional)
                                      </label>
                                      <input
                                        type="text"
                                        value={sec.description || ""}
                                        onChange={(e) =>
                                          handleUpdateSection(mIdx, sIdx, {
                                            description: e.target.value,
                                          })
                                        }
                                        placeholder="Summary of topics covered in this section..."
                                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                      />
                                    </div>

                                    {/* Lectures inside Section */}
                                    <div className="space-y-3 pt-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
                                          Lectures ({lectures.length})
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => handleAddLecture(mIdx, sIdx, "text")}
                                            className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                          >
                                            <Plus className="w-3 h-3 mr-1" /> Text Lecture
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAddLecture(mIdx, sIdx, "video")}
                                            className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                          >
                                            <Video className="w-3 h-3 mr-1" /> Video Lecture
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAddLecture(mIdx, sIdx, "document")}
                                            className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                          >
                                            <FileText className="w-3 h-3 mr-1" /> Document
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAddLecture(mIdx, sIdx, "link")}
                                            className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                          >
                                            <LinkIcon className="w-3 h-3 mr-1" /> Link
                                          </button>
                                        </div>
                                      </div>

                                      {lectures.map((lec, lIdx) => {
                                        const activeFormats =
                                          lec.formats && lec.formats.length > 0
                                            ? lec.formats
                                            : [lec.type];
                                        return (
                                          <div
                                            key={lec.id || lIdx}
                                            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/80 space-y-3"
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] font-heading">
                                                Lecture {mIdx + 1}.{sIdx + 1}.{lIdx + 1}
                                              </span>
                                              {lectures.length > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleRemoveLecture(mIdx, sIdx, lIdx)}
                                                  className="p-1 text-slate-400 hover:text-red-500 rounded-md transition cursor-pointer"
                                                  title="Remove Lecture"
                                                >
                                                  <X className="w-3.5 h-3.5" />
                                                </button>
                                              )}
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                              <div className="sm:col-span-2">
                                                <input
                                                  type="text"
                                                  value={lec.title}
                                                  onChange={(e) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      title: e.target.value,
                                                    })
                                                  }
                                                  placeholder="Lecture Title (e.g. Introduction to System Modelling)"
                                                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                                />
                                              </div>
                                              <div>
                                                <input
                                                  type="text"
                                                  value={lec.duration || ""}
                                                  onChange={(e) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      duration: e.target.value,
                                                    })
                                                  }
                                                  placeholder="Duration (e.g. 20 mins)"
                                                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                                />
                                              </div>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                              <input
                                                type="text"
                                                value={lec.description || ""}
                                                onChange={(e) =>
                                                  handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                    description: e.target.value,
                                                  })
                                                }
                                                placeholder="Lecture Description (Optional)"
                                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                              />
                                              <input
                                                type="text"
                                                value={lec.learningOutcome || ""}
                                                onChange={(e) =>
                                                  handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                    learningOutcome: e.target.value,
                                                  })
                                                }
                                                placeholder="Lecture Learning Outcome (Optional)"
                                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition"
                                              />
                                            </div>

                                            {/* Lecture Format Selector */}
                                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 font-heading">
                                                Formats:
                                              </span>
                                              {(
                                                ["text", "video", "document", "link", "embed"] as const
                                              ).map((fmt) => {
                                                const isSelected = activeFormats.includes(fmt);
                                                return (
                                                  <button
                                                    key={fmt}
                                                    type="button"
                                                    onClick={() =>
                                                      handleToggleLectureFormat(mIdx, sIdx, lIdx, fmt)
                                                    }
                                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition cursor-pointer border ${
                                                      isSelected
                                                        ? "bg-[#0078d4] text-white border-[#0078d4]"
                                                        : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/50"
                                                    }`}
                                                  >
                                                    {fmt}
                                                  </button>
                                                );
                                              })}
                                            </div>

                                            {/* Active Format Editors */}
                                            {activeFormats.includes("text") && (
                                              <div className="relative group">
                                                <textarea
                                                  value={lec.content || ""}
                                                  onChange={(e) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      content: e.target.value,
                                                    })
                                                  }
                                                  placeholder="Write lecture notes, reading material, or assignment prompt..."
                                                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 pt-2.5 pb-9 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0078d4] h-24 resize-none"
                                                />
                                                <div className="absolute right-2.5 bottom-2 text-slate-400">
                                                  <SpeechToTextButton
                                                    onTranscript={(text) =>
                                                      handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                        content: lec.content
                                                          ? `${lec.content} ${text}`
                                                          : text,
                                                      })
                                                    }
                                                  />
                                                </div>
                                              </div>
                                            )}

                                            {activeFormats.includes("video") && (
                                              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                                <input
                                                  type="url"
                                                  value={lec.videoUrl || ""}
                                                  onChange={(e) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      videoUrl: e.target.value,
                                                    })
                                                  }
                                                  placeholder="Paste Video / YouTube URL or upload MP4..."
                                                  className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                                />
                                                <FileUpload
                                                  accept="video/*"
                                                  label={lec.videoUrl ? "Replace Video" : "Upload Video"}
                                                  onUpload={(url) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      videoUrl: url,
                                                    })
                                                  }
                                                />
                                              </div>
                                            )}

                                            {activeFormats.includes("document") && (
                                              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                                <input
                                                  type="url"
                                                  value={lec.documentUrl || ""}
                                                  onChange={(e) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      documentUrl: e.target.value,
                                                    })
                                                  }
                                                  placeholder="Document / PDF URL or upload handout..."
                                                  className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                                />
                                                <FileUpload
                                                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt"
                                                  label={lec.documentUrl ? "Replace PDF/Doc" : "Upload Document"}
                                                  onUpload={(url) =>
                                                    handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                      documentUrl: url,
                                                    })
                                                  }
                                                />
                                              </div>
                                            )}

                                            {activeFormats.includes("link") && (
                                              <input
                                                type="url"
                                                value={lec.url || ""}
                                                onChange={(e) =>
                                                  handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                    url: e.target.value,
                                                  })
                                                }
                                                placeholder="External resource URL (https://...)"
                                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                              />
                                            )}

                                            {activeFormats.includes("embed") && (
                                              <input
                                                type="url"
                                                value={lec.embedUrl || ""}
                                                onChange={(e) =>
                                                  handleUpdateLecture(mIdx, sIdx, lIdx, {
                                                    embedUrl: e.target.value,
                                                  })
                                                }
                                                placeholder="Interactive Embed / Slide Deck URL (https://...)"
                                                className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                              />
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  });
                  })()}
                </div>

                {/* Submit Error Display on Step 6 */}
                {submitError && (
                  <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-sm font-semibold flex items-start justify-between gap-3 animate-in fade-in">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-red-500" />
                      <span>{submitError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSubmitError("")}
                      className="text-red-400 hover:text-red-600 p-0.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {!isSuperAdminUser(currentUser) && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Note: Submitted courses require Super Admin approval before being published.
                  </p>
                )}

                <div className="flex gap-3 pt-6 mt-4 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError("");
                      goToPreviousStep();
                    }}
                    className="px-6 py-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-2xl text-sm font-bold transition shadow-2xs cursor-pointer font-heading flex items-center justify-center"
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" /> Back
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleSubmit(e);
                    }}
                    disabled={loading}
                    className="flex-1 px-5 sm:px-8 py-3.5 sm:py-4 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white rounded-2xl text-sm sm:text-base font-bold flex items-center justify-center transition shadow-md cursor-pointer font-heading"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-5 h-5 mr-2.5 animate-spin" />
                        Publishing Course...
                      </>
                    ) : (
                      <>
                        Publish Institutional Course
                        <CheckCircle2 className="w-5 h-5 ml-2.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
              
              {/* Common Action Buttons below forms (Not on Curriculum step because it has its own Publish button) */}
              {currentVisibleStepIndex < visibleSteps.length - 1 && (
                <div className="order-8 flex flex-col sm:flex-row gap-3 pt-8 mt-6 border-t border-slate-100 dark:border-slate-700">
                  {currentVisibleStepIndex > 0 && (
                    <button 
                      type="button" 
                      onClick={() => {
                        setSubmitError("");
                        goToPreviousStep();
                      }} 
                      className="px-5 py-3.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-bold transition shadow-2xs cursor-pointer font-heading flex items-center justify-center"
                    >
                      <ArrowLeft className="w-4 h-4 mr-1.5" /> Back
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      handleSubmit(e);
                    }}
                    disabled={
                      loading ||
                      !description.trim() ||
                      (isBasicEduOrg
                        ? !resolvedBasicClassLabel || !resolvedBasicSubjectLabel
                        : !title.trim()) ||
                      (isHigherEduInstitution && !selectedHigherCatalogCourseObj)
                    }
                    className="px-5 py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition shadow-2xs cursor-pointer font-heading"
                    title="Publish right away with smart defaults and add syllabus lessons later"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Publishing...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        Quick Publish Now
                      </>
                    )}
                  </button>
                  <button 
                    type="button" 
                    onClick={() => {
                      setSubmitError("");
                      goToNextStep();
                    }}
                    disabled={
                      effectiveStepId === 1 &&
                      (!description.trim() ||
                        (isBasicEduOrg
                          ? !resolvedBasicClassLabel || !resolvedBasicSubjectLabel
                          : !title.trim()) ||
                        (isHigherEduInstitution && !selectedHigherCatalogCourseObj))
                    }
                    className="flex-1 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white rounded-xl py-3.5 px-6 text-sm font-bold flex items-center justify-center transition shadow-sm cursor-pointer font-heading"
                  >
                    Next: {visibleSteps[currentVisibleStepIndex + 1]?.title || "Continue"}{" "}
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </button>
                </div>
              )}
            </form>
          </div>
      </div>
      )}

      {/* Settlement Subaccount Setup Modal */}
      {showSubaccountModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full p-6 sm:p-8 space-y-6 shadow-xl border border-slate-200 dark:border-slate-800 relative my-auto font-body">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <h3 className="font-bold text-xl text-slate-900 dark:text-white flex items-center font-heading">
                <Building2 className="w-5 h-5 mr-2 text-[#0078d4] dark:text-[#04a4ec]" />
                Payout Bank Account Setup
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowSubaccountModal(false);
                  setBypassSubaccount(true);
                }}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-slate-500 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <PaystackSubaccountOnboarding
              onClose={() => {
                setShowSubaccountModal(false);
                setBypassSubaccount(true);
              }}
            />
            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowSubaccountModal(false);
                  setBypassSubaccount(true);
                  setTimeout(() => {
                    handleSubmit();
                  }, 50);
                }}
                className="text-xs font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer flex items-center py-1"
              >
                Skip for now & Publish Course (Set up payout account later) <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomAlert
        isOpen={alertConfig.isOpen}
        onCancel={() => setAlertConfig((prev) => ({ ...prev, isOpen: false }))}
        title={alertConfig.title}
        message={alertConfig.message}
        confirmText={alertConfig.confirmText}
        type={alertConfig.type}
        onConfirm={alertConfig.onConfirm}
      />
    </div>
  );
};

export default CourseUpload;