import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  TrendingUp,
  Unlock,
  UserPlus,
  Users,
} from "lucide-react";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import type {
  HigherCatalogCourse,
  HigherCourseRegistrationDoc,
  HigherEducationConfig,
  HigherFeeItem,
  HigherRegisteredCourseItem,
  HigherSemesterResultDoc,
  HigherStudentFeeLedger,
  HigherStudentRecord,
} from "../../types";
import { createHigherEducationConfigFromPreset } from "../../data/higherEducationPresets";
import {
  analyzeStudentAcademicHistory,
  checkCoursePrerequisites,
  computeHigherCourseGrade,
  computeHigherStudentHistoryAndTranscript,
  computeSenateBroadsheet,
  evaluateStudentFeeClearance,
  formatHigherGpa,
  syncHigherCourseScoresFromBackpack,
} from "../../lib/higherGradingEngine";
import {
  buildHigherRegistrationDocId,
  getOrgOwnerStorageId,
  loadAllHigherCourseRegistrationDocs,
  loadAllHigherSemesterResultDocs,
  loadHigherSemesterResultDoc,
  saveHigherCourseRegistrationDoc,
  saveHigherSemesterResultDoc,
} from "../../lib/higherResultsStore";
import {
  exportHigherDomSheetToPdf,
  exportSenateBroadsheetToExcel,
  exportSenateBroadsheetToPdf,
} from "../../lib/higherPdfExport";
import {
  HigherCourseRegistrationSheet,
  HigherDegreeCertificateSheet,
  HigherExamDocketSheet,
  HigherOfficialTranscriptSheet,
} from "../components/HigherDocumentSheets";
import { HigherEducationPresetEditor } from "../components/HigherEducationPresetEditor";
import { MilestoneCertificateBuilder } from "../components/MilestoneCertificateBuilder";
import { isSuperAdminUser } from "../../lib/approval";
import { getUserAdminOrgs } from "../../lib/orgPermissions";
import {
  getUserHigherEducationOrgs,
  isHigherEducationOrg,
} from "../../lib/academicSetup";
import { PerformanceTelemetryPanel } from "../components/PerformanceTelemetryPanel";
import { buildHigherHubTelemetry } from "../../lib/performanceTelemetry";

type HubTab =
  | "registration"
  | "bursary"
  | "scores"
  | "broadsheet"
  | "transcripts"
  | "telemetry"
  | "registry";

const createFeePaymentReceipt = (
  feeItem: HigherFeeItem,
  amountPaid: number,
) => {
  const nowMs = Date.now();
  return {
    id: `pay_${nowMs}`,
    feeItemId: feeItem.id,
    feeItemName: feeItem.name,
    amount: amountPaid,
    subaccountCode: feeItem.paystackSubaccountCode || "MAIN_BURSARY",
    subaccountLabel: feeItem.paystackAccountLabel || "University Bursary",
    reference: `BP-HE-${nowMs.toString(36).toUpperCase()}`,
    paidAt: new Date(nowMs).toISOString(),
  };
};

export const HigherEducationHubPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { currentUser } = useAuth();
  const {
    organizations,
    updateOrganization,
    courses,
    assessments,
    submissions,
    orgMembers,
    enrollmentRequests,
    allUsers,
  } = useAppContext();

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const myUid = currentUser?.id || "";
  const myEmail = (currentUser?.email || "").toLowerCase();

  // Eligible Higher Education institutions belonging to this user (strictly orgType === "higher")
  const higherOrgs = useMemo(
    () =>
      getUserHigherEducationOrgs(
        currentUser,
        organizations,
        orgMembers,
        courses,
        enrollmentRequests,
      ),
    [currentUser, organizations, orgMembers, courses, enrollmentRequests],
  );

  const adminOrgs = useMemo(
    () =>
      getUserAdminOrgs(currentUser, organizations, orgMembers).filter((o) =>
        isHigherEducationOrg(o),
      ),
    [currentUser, organizations, orgMembers],
  );

  const initialOrgId =
    (searchParams.get("orgId") &&
    higherOrgs.some((o) => o.id === searchParams.get("orgId"))
      ? searchParams.get("orgId")
      : "") ||
    adminOrgs[0]?.id ||
    higherOrgs[0]?.id ||
    "";

  const [selectedOrgId, setSelectedOrgId] = useState<string>(initialOrgId);

  const activeOrg = useMemo(
    () =>
      higherOrgs.find((o) => o.id === selectedOrgId) ||
      higherOrgs[0] ||
      undefined,
    [higherOrgs, selectedOrgId],
  );

  const orgOwnerId = getOrgOwnerStorageId(activeOrg);

  const config: HigherEducationConfig | null = useMemo(() => {
    if (!activeOrg || !isHigherEducationOrg(activeOrg)) return null;
    if (activeOrg.higherEducationConfig) return activeOrg.higherEducationConfig;
    return createHigherEducationConfigFromPreset(activeOrg.country || "NG", {
      institutionPhase: activeOrg.institutionPhase || "university",
      institutionName: activeOrg.name,
      currency: activeOrg.baseCurrency || "NGN",
    });
  }, [activeOrg]);

  // Role resolution for this Higher Education institution
  const roleInfo = useMemo(() => {
    if (!activeOrg || !isHigherEducationOrg(activeOrg) || !currentUser) {
      return { isAdminOrSenate: false, isStaff: false, isStudent: true };
    }
    const orgIds = new Set(
      [activeOrg.id, activeOrg.ownerId, `org_${activeOrg.ownerId}`].filter(
        Boolean,
      ),
    );
    const isOwner =
      activeOrg.ownerId === myUid ||
      activeOrg.id === myUid ||
      activeOrg.id === `org_${myUid}` ||
      (currentUser.role === "organization" &&
        Boolean(currentUser.orgId) &&
        orgIds.has(currentUser.orgId!));
    const isAdminListed =
      (activeOrg.adminUserIds || []).includes(myUid) ||
      (activeOrg.admins || []).some(
        (a) =>
          a.userId === myUid ||
          (myEmail && (a.email || "").toLowerCase() === myEmail),
      );
    const isAdminMember = orgMembers.some(
      (m) =>
        orgIds.has(m.orgId) &&
        m.status !== "removed" &&
        m.status !== "ended" &&
        (m.userId === myUid ||
          (myEmail && (m.email || "").toLowerCase() === myEmail)) &&
        (m.isOrgAdmin === true || m.role === "org_admin" || m.role === "admin"),
    );
    const isAdminOrSenate =
      isOwner ||
      isAdminListed ||
      isAdminMember ||
      (isSuperAdmin && isHigherEducationOrg(activeOrg));

    const isLecturerMember = orgMembers.some(
      (m) =>
        orgIds.has(m.orgId) &&
        m.status !== "removed" &&
        m.status !== "ended" &&
        m.role !== "student" &&
        (m.userId === myUid ||
          (myEmail && (m.email || "").toLowerCase() === myEmail)),
    );
    const isStaff = isAdminOrSenate || isLecturerMember;

    return {
      isAdminOrSenate,
      isStaff,
      isStudent: !isStaff,
    };
  }, [activeOrg, currentUser, isSuperAdmin, myEmail, myUid, orgMembers]);

  // Academic Hierarchy Selections
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>("");
  const [selectedDeptId, setSelectedDeptId] = useState<string>("");
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");
  const [selectedLevel, setSelectedLevel] = useState<string>("");

  const activeSession = useMemo(
    () =>
      config?.sessions.find((s) => s.id === selectedSessionId) ||
      config?.sessions.find((s) => s.id === config?.activeSessionId) ||
      config?.sessions[0],
    [config, selectedSessionId],
  );
  const activePeriod = useMemo(
    () =>
      activeSession?.periods.find((p) => p.id === selectedPeriodId) ||
      activeSession?.periods.find((p) => p.id === config?.activePeriodId) ||
      activeSession?.periods[0],
    [activeSession, selectedPeriodId, config?.activePeriodId],
  );
  const activeFaculty = useMemo(
    () =>
      config?.faculties.find((f) => f.id === selectedFacultyId) ||
      config?.faculties[0],
    [config, selectedFacultyId],
  );
  const activeDept = useMemo(
    () =>
      activeFaculty?.departments.find((d) => d.id === selectedDeptId) ||
      activeFaculty?.departments[0],
    [activeFaculty, selectedDeptId],
  );
  const activeProgram = useMemo(
    () =>
      activeDept?.programs.find((p) => p.id === selectedProgramId) ||
      activeDept?.programs[0],
    [activeDept, selectedProgramId],
  );
  const activeLevel = useMemo(
    () =>
      activeProgram?.levels.includes(selectedLevel)
        ? selectedLevel
        : activeProgram?.levels[0] || "100L",
    [activeProgram, selectedLevel],
  );

  // Active Tab
  const initialTabParam = searchParams.get("tab") as HubTab | null;
  const [activeTab, setActiveTab] = useState<HubTab>(
    initialTabParam &&
      [
        "registration",
        "bursary",
        "scores",
        "broadsheet",
        "transcripts",
        "telemetry",
        "registry",
      ].includes(initialTabParam)
      ? initialTabParam
      : "registration",
  );

  // Loaded Subcollection Docs
  const [semesterDoc, setSemesterDoc] =
    useState<HigherSemesterResultDoc | null>(null);
  const [allSemesterDocs, setAllSemesterDocs] = useState<
    HigherSemesterResultDoc[]
  >([]);
  const [allRegistrations, setAllRegistrations] = useState<
    HigherCourseRegistrationDoc[]
  >([]);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const showToast = (
    text: string,
    type: "success" | "info" | "error" = "success",
  ) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  // Load subcollection docs whenever scope changes
  useEffect(() => {
    if (
      !activeOrg ||
      !orgOwnerId ||
      !activeSession ||
      !activePeriod ||
      !activeFaculty ||
      !activeDept ||
      !activeProgram
    ) {
      return;
    }
    let cancelled = false;
    const run = async () => {
      setLoadingData(true);
      try {
        const [curDoc, allDocs, regs] = await Promise.all([
          loadHigherSemesterResultDoc({
            orgId: activeOrg.id,
            orgOwnerId,
            sessionId: activeSession.id,
            sessionName: activeSession.name,
            periodId: activePeriod.id,
            periodName: activePeriod.name,
            facultyId: activeFaculty.id,
            facultyName: activeFaculty.name,
            departmentId: activeDept.id,
            departmentName: activeDept.name,
            programId: activeProgram.id,
            programName: activeProgram.name,
            degreeAward: activeProgram.degreeAward,
            level: activeLevel,
            institutionName:
              config?.branding?.institutionName || activeOrg.name,
          }),
          loadAllHigherSemesterResultDocs(orgOwnerId),
          loadAllHigherCourseRegistrationDocs(orgOwnerId),
        ]);
        if (!cancelled) {
          setSemesterDoc(curDoc);
          setAllSemesterDocs(allDocs);
          setAllRegistrations(regs);
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    activeOrg,
    orgOwnerId,
    activeSession,
    activePeriod,
    activeFaculty,
    activeDept,
    activeProgram,
    activeLevel,
    config?.branding?.institutionName,
  ]);

  // Students in active program & level
  const levelStudents = useMemo(() => {
    if (!config || !activeProgram) return [];
    const list = (config.students || []).filter(
      (s) => s.programId === activeProgram.id && s.currentLevel === activeLevel,
    );
    if (roleInfo.isStudent) {
      const own = list.filter(
        (s) =>
          s.userId === myUid ||
          (myEmail && (s.email || "").toLowerCase() === myEmail),
      );
      if (own.length > 0) return own;
    }
    return list;
  }, [config, activeProgram, activeLevel, roleInfo.isStudent, myUid, myEmail]);

  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const activeStudent = useMemo(
    () =>
      levelStudents.find((s) => s.id === selectedStudentId) ||
      levelStudents[0] ||
      undefined,
    [levelStudents, selectedStudentId],
  );

  // Course selected for Tab 3 (Lecturer Score Entry)
  const levelCourses = useMemo(() => {
    if (!activeProgram || !activePeriod) return [];
    const inLevel = activeProgram.courses.filter(
      (c) =>
        c.level === activeLevel &&
        (!c.periodIndex || c.periodIndex === activePeriod.index),
    );
    return inLevel.length > 0
      ? inLevel
      : activeProgram.courses.filter((c) => c.level === activeLevel);
  }, [activeProgram, activeLevel, activePeriod]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const activeCatalogCourse: HigherCatalogCourse | undefined = useMemo(
    () =>
      levelCourses.find((c) => c.id === selectedCourseId) || levelCourses[0],
    [levelCourses, selectedCourseId],
  );

  // Tab 1 Registration state
  const currentPeriodRegs = useMemo(() => {
    if (!activeSession || !activePeriod || !activeProgram) return [];
    return allRegistrations.filter(
      (r) =>
        r.sessionId === activeSession.id &&
        r.periodId === activePeriod.id &&
        r.programId === activeProgram.id &&
        r.level === activeLevel,
    );
  }, [
    allRegistrations,
    activeSession,
    activePeriod,
    activeProgram,
    activeLevel,
  ]);

  const activeStudentReg = useMemo(() => {
    if (!activeStudent) return undefined;
    return currentPeriodRegs.find((r) => r.studentId === activeStudent.id);
  }, [currentPeriodRegs, activeStudent]);

  const [draftSelectedByKey, setDraftSelectedByKey] = useState<
    Record<string, string[]>
  >({});
  const [adviserRemarkByKey, setAdviserRemarkByKey] = useState<
    Record<string, string>
  >({});
  const [previewCourseForm, setPreviewCourseForm] = useState(false);

  // Analyze student history for automatic Carryover flagging & Prerequisites
  const activeStudentHistory = useMemo(() => {
    if (!activeStudent || !config) {
      return { passedCodes: new Set<string>(), carryovers: [] };
    }
    return analyzeStudentAcademicHistory(
      activeStudent.id,
      allSemesterDocs,
      config.gradingScale,
      { excludeDocId: semesterDoc?.id, onlySenateApproved: false },
    );
  }, [activeStudent, config, allSemesterDocs, semesterDoc?.id]);

  const activeDraftKey = activeStudent
    ? `${activeStudent.id}::${activeSession?.id || ""}::${activePeriod?.id || ""}::${activeStudentReg?.updatedAt || "new"}`
    : "";

  const defaultSelectedCourseIds = useMemo(() => {
    if (!activeStudent) return [];
    if (activeStudentReg) {
      return activeStudentReg.courses.map((c) => c.courseId);
    }
    const defaults = levelCourses
      .filter((c) => c.category === "core" || c.category === "gst")
      .map((c) => c.id);
    const coIds = activeStudentHistory.carryovers.map((co) => co.courseId);
    return Array.from(new Set([...coIds, ...defaults]));
  }, [
    activeStudent,
    activeStudentReg,
    levelCourses,
    activeStudentHistory.carryovers,
  ]);

  const draftSelectedCourseIds =
    (activeDraftKey && draftSelectedByKey[activeDraftKey]) ||
    defaultSelectedCourseIds;

  const setDraftSelectedCourseIds = (
    updater: string[] | ((prev: string[]) => string[]),
  ) => {
    if (!activeDraftKey) return;
    setDraftSelectedByKey((prevMap) => {
      const current = prevMap[activeDraftKey] ?? defaultSelectedCourseIds;
      const next =
        typeof updater === "function" ? updater(current) : updater;
      return { ...prevMap, [activeDraftKey]: next };
    });
  };

  const adviserRemarkInput =
    activeDraftKey && activeDraftKey in adviserRemarkByKey
      ? adviserRemarkByKey[activeDraftKey]
      : activeStudentReg?.adviserRemark || "";

  const setAdviserRemarkInput = (val: string) => {
    if (!activeDraftKey) return;
    setAdviserRemarkByKey((prevMap) => ({ ...prevMap, [activeDraftKey]: val }));
  };

  // Tab 2 Bursary & Exam Docket state
  const [paymentInputs, setPaymentInputs] = useState<Record<string, string>>(
    {},
  );
  const [previewExamDocket, setPreviewExamDocket] = useState(false);

  // Tab 5 Transcript vs Degree Certificate toggle
  const [docViewMode, setDocViewMode] = useState<
    "result_slip" | "transcript" | "certificate"
  >("transcript");
  const [selectedCertMilestoneLevel, setSelectedCertMilestoneLevel] =
    useState<string>("");

  // Tab 6 Registry: Add student form
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentMatric, setNewStudentMatric] = useState("");
  const [newStudentEmail, setNewStudentEmail] = useState("");
  const [newStudentGender, setNewStudentGender] = useState("F");

  // Refs for PDF exports
  const courseFormRef = useRef<HTMLDivElement>(null);
  const examDocketRef = useRef<HTMLDivElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);

  // Persist config updates to Organization (strictly Higher Education org admins only)
  const saveHigherConfig = async (nextConfig: HigherEducationConfig) => {
    if (!activeOrg || !isHigherEducationOrg(activeOrg) || !roleInfo.isAdminOrSenate) {
      return;
    }
    await updateOrganization(activeOrg.id, {
      higherEducationConfig: {
        ...nextConfig,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  // Computed Senate Broadsheet
  const broadsheet = useMemo(() => {
    if (!semesterDoc || !activeProgram || !config) return null;
    return computeSenateBroadsheet({
      currentDoc: semesterDoc,
      allResultDocs: allSemesterDocs,
      registrations: currentPeriodRegs,
      program: activeProgram,
      students: levelStudents,
      config,
    });
  }, [
    semesterDoc,
    allSemesterDocs,
    currentPeriodRegs,
    activeProgram,
    levelStudents,
    config,
  ]);

  if (!activeOrg || !config) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-4 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center mx-auto">
          <GraduationCap className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white font-heading">
          Higher Education Institutions Only
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
          The Higher Education Academic Registry, Course Registration, Senate
          Broadsheets, and Transcripts portal is exclusively available to
          Higher Education institution accounts and their enrolled students or
          staff.
        </p>
        <div className="pt-2 flex items-center justify-center gap-3">
          <Link
            to="/dashboard"
            className="px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold font-heading transition"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const institutionName = config.branding?.institutionName || activeOrg.name;
  const scale = config.gradingScale;

  // Build available registration courses (Carryovers + Level Courses)
  const selectableCoursesForReg: Array<
    HigherRegisteredCourseItem & {
      prereqCheck: { met: boolean; missing: string[] };
      failedNote?: string;
    }
  > = (() => {
    const out: Array<
      HigherRegisteredCourseItem & {
        prereqCheck: { met: boolean; missing: string[] };
        failedNote?: string;
      }
    > = [];
    const seen = new Set<string>();

    // Carryovers first (pinned & clearly flagged)
    activeStudentHistory.carryovers.forEach((co) => {
      seen.add(co.courseId);
      out.push({
        courseId: co.courseId,
        code: co.code,
        title: co.title,
        creditUnits: co.creditUnits,
        category: co.category,
        isCarryover: true,
        originalFailedSession: `${co.failedSessionName} (${co.failedPeriodName})`,
        prereqCheck: { met: true, missing: [] },
        failedNote: `Failed ${co.lastScore}% (${co.lastGrade}) in ${co.failedSessionName}`,
      });
    });

    // Current level/semester courses
    levelCourses.forEach((c) => {
      if (seen.has(c.id)) return;
      seen.add(c.id);
      out.push({
        courseId: c.id,
        code: c.code,
        title: c.title,
        creditUnits: c.creditUnits,
        category: c.category,
        isCarryover: false,
        prereqCheck: checkCoursePrerequisites(
          c,
          activeStudentHistory.passedCodes,
        ),
      });
    });

    return out;
  })();

  const selectedRegItems = selectableCoursesForReg.filter((c) =>
    draftSelectedCourseIds.includes(c.courseId),
  );
  const selectedTotalUnits = selectedRegItems.reduce(
    (s, c) => s + c.creditUnits,
    0,
  );
  const minUnits = activeProgram?.minCreditsPerPeriod ?? 15;
  const maxUnits = activeProgram?.maxCreditsPerPeriod ?? 24;
  const unitsWithinCap =
    selectedTotalUnits >= minUnits && selectedTotalUnits <= maxUnits;

  // Handlers
  const handleSaveCourseRegistration = async (
    nextStatus: "draft" | "submitted" | "approved" | "rejected",
  ) => {
    if (
      !activeStudent ||
      !activeSession ||
      !activePeriod ||
      !activeFaculty ||
      !activeDept ||
      !activeProgram
    ) {
      return;
    }
    if (
      (nextStatus === "submitted" || nextStatus === "approved") &&
      selectedTotalUnits > maxUnits
    ) {
      showToast(
        `Credit load (${selectedTotalUnits}) exceeds the maximum cap of ${maxUnits} ${config.labels.creditUnitLabel}.`,
        "error",
      );
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const deadline = activePeriod.registrationDeadline;
      const isLate = Boolean(
        deadline && new Date().toISOString().slice(0, 10) > deadline,
      );
      const regDoc: HigherCourseRegistrationDoc = {
        id: buildHigherRegistrationDocId(
          activeSession.id,
          activePeriod.id,
          activeStudent.id,
        ),
        orgId: activeOrg.id,
        orgOwnerId,
        sessionId: activeSession.id,
        sessionName: activeSession.name,
        periodId: activePeriod.id,
        periodName: activePeriod.name,
        facultyId: activeFaculty.id,
        departmentId: activeDept.id,
        programId: activeProgram.id,
        level: activeLevel,
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        matricNo: activeStudent.matricNo,
        courses: selectedRegItems.map((c) => ({
          courseId: c.courseId,
          code: c.code,
          title: c.title,
          creditUnits: c.creditUnits,
          category: c.category,
          isCarryover: c.isCarryover,
          originalFailedSession: c.originalFailedSession,
        })),
        totalUnits: selectedTotalUnits,
        status: nextStatus,
        submittedAt:
          nextStatus === "submitted" || nextStatus === "approved"
            ? activeStudentReg?.submittedAt || nowIso
            : activeStudentReg?.submittedAt,
        reviewedBy:
          nextStatus === "approved" || nextStatus === "rejected"
            ? currentUser?.name || "Course Adviser / HOD"
            : activeStudentReg?.reviewedBy,
        reviewedAt:
          nextStatus === "approved" || nextStatus === "rejected"
            ? nowIso
            : activeStudentReg?.reviewedAt,
        adviserRemark: adviserRemarkInput.trim() || undefined,
        isLateRegistration: isLate,
        updatedAt: nowIso,
      };
      const saved = await saveHigherCourseRegistrationDoc(regDoc);
      setAllRegistrations((prev) => [
        ...prev.filter((r) => r.id !== saved.id),
        saved,
      ]);

      // Seed registered courses into semesterDoc scores map so Lecturer Score Sheet lists them immediately
      if (semesterDoc && (nextStatus === "submitted" || nextStatus === "approved")) {
        const stuScores = {
          ...(semesterDoc.scoresByStudent?.[activeStudent.id] || {}),
        };
        saved.courses.forEach((rc) => {
          if (!stuScores[rc.courseId]) {
            stuScores[rc.courseId] = {
              courseId: rc.courseId,
              code: rc.code,
              title: rc.title,
              creditUnits: rc.creditUnits,
              category: rc.category,
              isCarryover: rc.isCarryover,
            };
          }
        });
        const updatedSem = await saveHigherSemesterResultDoc({
          ...semesterDoc,
          scoresByStudent: {
            ...semesterDoc.scoresByStudent,
            [activeStudent.id]: stuScores,
          },
        });
        setSemesterDoc(updatedSem);
        setAllSemesterDocs((prev) => [
          ...prev.filter((d) => d.id !== updatedSem.id),
          updatedSem,
        ]);
      }

      showToast(
        nextStatus === "approved"
          ? `Course registration approved for ${activeStudent.name} (${selectedTotalUnits} units). Printable Course Form ready.`
          : nextStatus === "submitted"
            ? `Course registration submitted to Course Adviser / HOD (${selectedTotalUnits} units).`
            : nextStatus === "rejected"
              ? `Revision requested for ${activeStudent.name}'s course registration.`
              : `Saved draft registration (${selectedTotalUnits} units).`,
      );
    } catch {
      showToast("Could not save course registration right now.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Record Fee / Installment Payment with Paystack Subaccount Split Attribution
  const handleRecordFeePayment = async (
    student: HigherStudentRecord,
    feeItemId: string,
    amountPaid: number,
  ) => {
    if (!semesterDoc || amountPaid <= 0) return;
    const feeItem = config.tuitionConfig.feeItems.find(
      (f) => f.id === feeItemId,
    );
    if (!feeItem) return;

    const prevLedger: HigherStudentFeeLedger = semesterDoc.feeLedgersByStudent?.[
      student.id
    ] || {
      studentId: student.id,
      paidItemIds: [],
      paidAmountsByItemId: {},
      paymentHistory: [],
    };
    const nextItemPaid = Math.min(
      feeItem.amount,
      (prevLedger.paidAmountsByItemId[feeItemId] || 0) + amountPaid,
    );
    const nextPaidAmounts = {
      ...prevLedger.paidAmountsByItemId,
      [feeItemId]: nextItemPaid,
    };
    const nextPaidIds = new Set(prevLedger.paidItemIds || []);
    if (nextItemPaid >= feeItem.amount) nextPaidIds.add(feeItemId);

    const nextLedger: HigherStudentFeeLedger = {
      ...prevLedger,
      paidItemIds: Array.from(nextPaidIds),
      paidAmountsByItemId: nextPaidAmounts,
      paymentHistory: [
        ...(prevLedger.paymentHistory || []),
        createFeePaymentReceipt(feeItem, amountPaid),
      ],
    };

    setSaving(true);
    try {
      const saved = await saveHigherSemesterResultDoc({
        ...semesterDoc,
        feeLedgersByStudent: {
          ...semesterDoc.feeLedgersByStudent,
          [student.id]: nextLedger,
        },
      });
      setSemesterDoc(saved);
      setAllSemesterDocs((prev) => [
        ...prev.filter((d) => d.id !== saved.id),
        saved,
      ]);
      setPaymentInputs((prev) => ({ ...prev, [feeItemId]: "" }));
      showToast(
        `Recorded ${config.tuitionConfig.currency} ${amountPaid.toLocaleString()} for ${feeItem.name} → routed to ${feeItem.paystackAccountLabel || "Bursary"}.`,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleManualBursarClearance = async (
    student: HigherStudentRecord,
  ) => {
    if (!semesterDoc || !roleInfo.isAdminOrSenate) return;
    const prevLedger: HigherStudentFeeLedger = semesterDoc.feeLedgersByStudent?.[
      student.id
    ] || {
      studentId: student.id,
      paidItemIds: [],
      paidAmountsByItemId: {},
      paymentHistory: [],
    };
    const nextCleared = !prevLedger.manuallyClearedByBursar;
    const saved = await saveHigherSemesterResultDoc({
      ...semesterDoc,
      feeLedgersByStudent: {
        ...semesterDoc.feeLedgersByStudent,
        [student.id]: {
          ...prevLedger,
          manuallyClearedByBursar: nextCleared,
          clearedAt: nextCleared ? new Date().toISOString() : undefined,
        },
      },
    });
    setSemesterDoc(saved);
    showToast(
      nextCleared
        ? `${student.name} manually cleared by Bursary for Exam Docket & Results.`
        : `Manual Bursary override removed for ${student.name}.`,
    );
  };

  // Update CA / Exam score for a student in the selected course
  const handleUpdateScore = (
    studentId: string,
    course: HigherCatalogCourse,
    field: "caScore" | "examScore",
    rawValue: string,
  ) => {
    if (!semesterDoc || semesterDoc.workflowStatus === "senate_approved") return;
    const maxVal = field === "caScore" ? scale.caWeight : scale.examWeight;
    const parsed =
      rawValue === ""
        ? undefined
        : Math.max(0, Math.min(maxVal, Number(rawValue) || 0));

    setSemesterDoc((prev) => {
      if (!prev) return prev;
      const stuMap = { ...(prev.scoresByStudent?.[studentId] || {}) };
      const existing = stuMap[course.id] || {
        courseId: course.id,
        code: course.code,
        title: course.title,
        creditUnits: course.creditUnits,
        category: course.category,
      };
      const nextCa = field === "caScore" ? parsed : existing.caScore;
      const nextExam = field === "examScore" ? parsed : existing.examScore;
      const hasAny = typeof nextCa === "number" || typeof nextExam === "number";
      const total = hasAny
        ? Math.min(100, Math.round(((nextCa || 0) + (nextExam || 0)) * 10) / 10)
        : undefined;
      const band =
        typeof total === "number"
          ? computeHigherCourseGrade(total, scale)
          : undefined;

      stuMap[course.id] = {
        ...existing,
        caScore: nextCa,
        examScore: nextExam,
        totalScore: total,
        grade: band?.grade,
        gradePoint: band?.gradePoint,
        qualityPoints: band
          ? Math.round(band.gradePoint * course.creditUnits * 100) / 100
          : undefined,
        isPassed:
          band && typeof total === "number"
            ? band.isPassing && total >= scale.passMark
            : undefined,
      };

      return {
        ...prev,
        scoresByStudent: {
          ...prev.scoresByStudent,
          [studentId]: stuMap,
        },
      };
    });
  };

  const handleAutoSyncCourseFromBackpack = () => {
    if (!semesterDoc || !activeCatalogCourse) return;
    const res = syncHigherCourseScoresFromBackpack({
      catalogCourse: activeCatalogCourse,
      students: levelStudents,
      existingScoresByStudent: semesterDoc.scoresByStudent || {},
      courses,
      assessments,
      submissions,
      scale,
    });
    if (res.syncedCount === 0) {
      showToast(
        "No graded Backpack assessments matched this course code/title yet. Enter CA & Exam scores directly below.",
        "info",
      );
      return;
    }
    setSemesterDoc({
      ...semesterDoc,
      scoresByStudent: res.nextScoresByStudent,
    });
    showToast(
      `Auto-synced CA & Exam scores for ${res.syncedCount} student(s) in ${activeCatalogCourse.code}.`,
    );
  };

  const handleSaveScoresAndGovernance = async (
    action:
      | "save_draft"
      | "submit_course"
      | "hod_review"
      | "faculty_board"
      | "senate_approve"
      | "reopen_draft",
  ) => {
    if (!semesterDoc) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const actor = currentUser?.name || "Academic Officer";
      let nextDoc: HigherSemesterResultDoc = { ...semesterDoc };

      if (action === "submit_course" && activeCatalogCourse) {
        nextDoc = {
          ...nextDoc,
          courseStatuses: {
            ...nextDoc.courseStatuses,
            [activeCatalogCourse.id]: {
              status: "submitted",
              submittedBy: actor,
              submittedAt: nowIso,
            },
          },
          workflowStatus:
            nextDoc.workflowStatus === "draft"
              ? "submitted_by_lecturer"
              : nextDoc.workflowStatus,
        };
      } else if (action === "hod_review") {
        nextDoc = {
          ...nextDoc,
          workflowStatus: "hod_reviewed",
          hodReviewedBy: actor,
          hodReviewedAt: nowIso,
        };
      } else if (action === "faculty_board") {
        nextDoc = {
          ...nextDoc,
          workflowStatus: "faculty_board_reviewed",
          facultyBoardReviewedBy: actor,
          facultyBoardReviewedAt: nowIso,
        };
      } else if (action === "senate_approve") {
        nextDoc = {
          ...nextDoc,
          workflowStatus: "senate_approved",
          senateApprovedBy: actor,
          senateApprovedAt: nowIso,
        };
      } else if (action === "reopen_draft") {
        nextDoc = {
          ...nextDoc,
          workflowStatus: "draft",
        };
      }

      const saved = await saveHigherSemesterResultDoc(nextDoc);
      setSemesterDoc(saved);
      setAllSemesterDocs((prev) => [
        ...prev.filter((d) => d.id !== saved.id),
        saved,
      ]);

      const msgMap: Record<typeof action, string> = {
        save_draft: "Saved semester scores draft.",
        submit_course: `Submitted ${activeCatalogCourse?.code || "course"} scores to HOD for review.`,
        hod_review: "HOD departmental review recorded.",
        faculty_board: "Faculty Board endorsement recorded.",
        senate_approve:
          "Senate Approval locked! Semester Result Slips & live CGPA progression are now published to students.",
        reopen_draft: "Re-opened semester result sheet for corrections.",
      };
      showToast(msgMap[action]);
    } catch {
      showToast("Could not persist academic results right now.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Add Student to Higher Ed Registry
  const handleAddStudent = async () => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    const name = newStudentName.trim();
    if (!name) return;
    const deptCode = activeDept.code || activeDept.name.slice(0, 3).toUpperCase();
    const matricNo =
      newStudentMatric.trim().toUpperCase() ||
      `${(activeOrg.name || "UNI").slice(0, 3).toUpperCase()}/${new Date().getFullYear()}/${deptCode}/${String((config.students?.length || 0) + 1).padStart(3, "0")}`;

    const student: HigherStudentRecord = {
      id: `hstu_${Date.now()}`,
      name,
      email: newStudentEmail.trim() || undefined,
      matricNo,
      gender: newStudentGender,
      facultyId: activeFaculty.id,
      departmentId: activeDept.id,
      programId: activeProgram.id,
      currentLevel: activeLevel,
      admissionSession: activeSession?.name,
      entryMode: "UTME",
      status: "active",
    };

    const nextConfig: HigherEducationConfig = {
      ...config,
      students: [...(config.students || []), student],
    };
    await saveHigherConfig(nextConfig);
    setNewStudentName("");
    setNewStudentMatric("");
    setNewStudentEmail("");
    setSelectedStudentId(student.id);
    showToast(`Enrolled ${student.name} (${student.matricNo}) in ${activeProgram.degreeAward} ${activeProgram.name} ${activeLevel}.`);
  };

  // Import existing Backpack enrolled students into this program & level
  const handleImportEnrolledStudents = async () => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    const orgCourseIds = new Set(
      courses
        .filter(
          (c) => c.orgId === activeOrg.id || c.orgId === activeOrg.ownerId,
        )
        .map((c) => c.id),
    );
    const enrolledUserIds = new Set(
      (enrollmentRequests || [])
        .filter(
          (e) =>
            e.status === "approved" &&
            (orgCourseIds.has(e.courseId) ||
              e.orgId === activeOrg.id ||
              e.orgId === activeOrg.ownerId),
        )
        .map((e) => e.userId),
    );
    const existingEmails = new Set(
      (config.students || []).map((s) => (s.email || "").toLowerCase()),
    );
    const existingUids = new Set(
      (config.students || []).map((s) => s.userId || ""),
    );
    const deptCode = activeDept.code || "GEN";
    let seq = (config.students?.length || 0) + 1;

    const toAdd: HigherStudentRecord[] = [];
    allUsers.forEach((u) => {
      if (!enrolledUserIds.has(u.id)) return;
      if (existingUids.has(u.id)) return;
      if (u.email && existingEmails.has(u.email.toLowerCase())) return;
      toAdd.push({
        id: `hstu_${u.id}`,
        userId: u.id,
        name: u.name,
        email: u.email,
        matricNo: `${(activeOrg.name || "UNI").slice(0, 3).toUpperCase()}/${new Date().getFullYear()}/${deptCode}/${String(seq++).padStart(3, "0")}`,
        facultyId: activeFaculty.id,
        departmentId: activeDept.id,
        programId: activeProgram.id,
        currentLevel: activeLevel,
        admissionSession: activeSession?.name,
        status: "active",
      });
    });

    if (toAdd.length === 0) {
      showToast(
        "No new enrolled Backpack students found to import into this programme.",
        "info",
      );
      return;
    }
    await saveHigherConfig({
      ...config,
      students: [...(config.students || []), ...toAdd],
    });
    showToast(`Imported ${toAdd.length} enrolled student(s) into ${activeProgram.degreeAward} ${activeProgram.name}.`);
  };

  // Active Student Clearance & Transcript Computation
  const activeStudentClearance = activeStudent
    ? evaluateStudentFeeClearance(
        semesterDoc?.feeLedgersByStudent?.[activeStudent.id],
        config,
        { isLateRegistration: activeStudentReg?.isLateRegistration },
      )
    : null;

  const activeStudentTranscript = activeStudent
    ? computeHigherStudentHistoryAndTranscript({
        student: activeStudent,
        program: activeProgram,
        allResultDocs: semesterDoc
          ? [
              ...allSemesterDocs.filter((d) => d.id !== semesterDoc.id),
              semesterDoc,
            ]
          : allSemesterDocs,
        config,
        onlySenateApproved: roleInfo.isStudent,
      })
    : null;

  const isLockedBySenate = semesterDoc?.workflowStatus === "senate_approved";

  return (
    <div className="space-y-6 pb-16 font-body">
      {/* Header */}
      <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec]">
              <GraduationCap className="w-4 h-4" />
              <span>Higher Education Academic Registry &amp; Senate Portal</span>
              <span aria-hidden="true">·</span>
              <span>{config.systemName}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white font-heading tracking-tight">
              {institutionName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {config.gradingScale.name} · {config.labels.creditUnitLabel} ·{" "}
              {activeSession?.name} · {activePeriod?.name}
            </p>
          </div>

          {higherOrgs.length > 1 && (
            <select
              value={activeOrg.id}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white self-start"
            >
              {higherOrgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Hierarchy Scope Selectors */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Academic Session
            </label>
            <select
              value={activeSession?.id || ""}
              onChange={(e) => {
                setSelectedSessionId(e.target.value);
                setSelectedPeriodId("");
              }}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {config.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {config.labels.periodLabel}
            </label>
            <select
              value={activePeriod?.id || ""}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {(activeSession?.periods || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {config.labels.facultyLabel}
            </label>
            <select
              value={activeFaculty?.id || ""}
              onChange={(e) => {
                setSelectedFacultyId(e.target.value);
                setSelectedDeptId("");
                setSelectedProgramId("");
              }}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {config.faculties.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {config.labels.departmentLabel}
            </label>
            <select
              value={activeDept?.id || ""}
              onChange={(e) => {
                setSelectedDeptId(e.target.value);
                setSelectedProgramId("");
              }}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {(activeFaculty?.departments || []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {config.labels.programLabel}
            </label>
            <select
              value={activeProgram?.id || ""}
              onChange={(e) => setSelectedProgramId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {(activeDept?.programs || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.degreeAward} {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {config.labels.levelLabel}
            </label>
            <select
              value={activeLevel}
              onChange={(e) => setSelectedLevel(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
            >
              {(activeProgram?.levels || ["100L"]).map((lv) => (
                <option key={lv} value={lv}>
                  {lv}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2">
          {(
            [
              {
                id: "registration" as HubTab,
                label: "Course Registration",
                icon: BookOpen,
                show: true,
              },
              {
                id: "bursary" as HubTab,
                label: "Fees, Bursary & Exam Docket",
                icon: CreditCard,
                show: true,
              },
              {
                id: "scores" as HubTab,
                label: "Lecturer Scores & Approval",
                icon: FileText,
                show: roleInfo.isStaff,
              },
              {
                id: "broadsheet" as HubTab,
                label: "Senate Broadsheet",
                icon: FileSpreadsheet,
                show: roleInfo.isStaff,
              },
              {
                id: "transcripts" as HubTab,
                label: "Results, Transcripts & Degree",
                icon: Award,
                show: true,
              },
              {
                id: "telemetry" as HubTab,
                label: "Growth & Telemetry",
                icon: TrendingUp,
                show: true,
              },
              {
                id: "registry" as HubTab,
                label: "Students & Academic Setup",
                icon: Settings2,
                show: roleInfo.isAdminOrSenate,
              },
            ] as const
          )
            .filter((t) => t.show)
            .map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                    activeTab === tab.id
                      ? "bg-[#0078d4] text-white"
                      : "bg-slate-100 dark:bg-[#0a1824] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            toast.type === "error"
              ? "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
              : toast.type === "info"
                ? "bg-[#f0f7fd] dark:bg-[#132838] border-[#b8daf4] dark:border-[#254b68] text-slate-700 dark:text-slate-200"
                : "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {loadingData ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#0078d4]" />
          <span>Loading academic registry...</span>
        </div>
      ) : (
        <>
          {/* ===============================================================
              TAB 1: COURSE REGISTRATION & CREDIT-LOAD ENGINE
          =============================================================== */}
          {activeTab === "registration" && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    Course Registration &amp; Credit-Load Engine
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Allowed load: {minUnits}–{maxUnits}{" "}
                    {config.labels.creditUnitLabel} per{" "}
                    {config.labels.periodLabel} · Automatic Carryover flagging
                    &amp; Course Adviser / HOD Approval
                  </p>
                </div>

                {levelStudents.length > 0 && (
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-slate-500">
                      Student:
                    </label>
                    <select
                      value={activeStudent?.id || ""}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {levelStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.matricNo})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!activeStudent ? (
                <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    No students enrolled in {activeProgram?.degreeAward}{" "}
                    {activeProgram?.name} ({activeLevel}) yet.
                  </p>
                  {roleInfo.isAdminOrSenate && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("registry")}
                      className="px-4 py-2 rounded-xl bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                    >
                      Add or Import Students in Registry
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Credit Load Summary Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-slate-500 block">
                        Selected Credit Load
                      </span>
                      <strong
                        className={`text-lg font-extrabold tabular-nums ${
                          selectedTotalUnits > maxUnits
                            ? "text-rose-600"
                            : unitsWithinCap
                              ? "text-emerald-600"
                              : "text-amber-600"
                        }`}
                      >
                        {selectedTotalUnits} / {maxUnits}
                      </strong>
                      <span className="text-[11px] text-slate-500 block">
                        Min {minUnits} · Max {maxUnits}{" "}
                        {config.labels.creditUnitLabel}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Auto-Flagged Carryovers
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {activeStudentHistory.carryovers.length}
                      </strong>
                      <span className="text-[11px] text-slate-500 block">
                        {activeStudentHistory.carryovers.length > 0
                          ? "Failed core courses auto-pinned"
                          : "Zero outstanding carryovers"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Registration Status
                      </span>
                      <strong className="text-sm font-extrabold text-slate-900 dark:text-white capitalize">
                        {(activeStudentReg?.status || "Not Submitted").replace(
                          "_",
                          " ",
                        )}
                      </strong>
                      <span className="text-[11px] text-slate-500 block">
                        {activeStudentReg?.reviewedBy
                          ? `Reviewed by ${activeStudentReg.reviewedBy}`
                          : "Awaiting Adviser / HOD review"}
                      </span>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      {activeStudentReg && (
                        <button
                          type="button"
                          onClick={() => setPreviewCourseForm((v) => !v)}
                          className="px-3 py-2 rounded-xl border border-[#b8daf4] dark:border-[#254b68] bg-white dark:bg-[#0f2231] text-[#0078d4] dark:text-[#04a4ec] text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          {previewCourseForm
                            ? "Hide Printable Form"
                            : "Preview / Print PDF"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Selectable Courses Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-3 text-left w-10">Pick</th>
                          <th className="py-2.5 px-3 text-left">Code</th>
                          <th className="py-2.5 px-3 text-left">
                            Course Title
                          </th>
                          <th className="py-2.5 px-3 text-left">Category</th>
                          <th className="py-2.5 px-3 text-center">Units</th>
                          <th className="py-2.5 px-3 text-left">
                            Prerequisites / Carryover Check
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {selectableCoursesForReg.map((c) => {
                          const checked = draftSelectedCourseIds.includes(
                            c.courseId,
                          );
                          return (
                            <tr
                              key={c.courseId}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="py-2.5 px-3">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={
                                    activeStudentReg?.status === "approved" &&
                                    !roleInfo.isStaff
                                  }
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setDraftSelectedCourseIds((prev) => [
                                        ...prev,
                                        c.courseId,
                                      ]);
                                    } else {
                                      setDraftSelectedCourseIds((prev) =>
                                        prev.filter((id) => id !== c.courseId),
                                      );
                                    }
                                  }}
                                />
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                                {c.code}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                                {c.title}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-slate-600 dark:text-slate-300">
                                {c.isCarryover
                                  ? "Carryover (Core)"
                                  : c.category === "gst"
                                    ? "General Studies (GST)"
                                    : c.category === "core"
                                      ? "Core (Compulsory)"
                                      : "Elective"}
                              </td>
                              <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                                {c.creditUnits}
                              </td>
                              <td className="py-2.5 px-3 text-[11px]">
                                {c.isCarryover ? (
                                  <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                    Carryover flagged · {c.failedNote}
                                  </span>
                                ) : !c.prereqCheck.met ? (
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                    Missing prerequisite:{" "}
                                    {c.prereqCheck.missing.join(", ")}
                                  </span>
                                ) : (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                    Eligible
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Registration Submission & Adviser / HOD Approval Controls */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveCourseRegistration("draft")}
                        className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Draft</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving || selectedTotalUnits === 0}
                        onClick={() => handleSaveCourseRegistration("submitted")}
                        className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Submit to Course Adviser / HOD</span>
                      </button>
                    </div>

                    {roleInfo.isStaff && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={adviserRemarkInput}
                          onChange={(e) => setAdviserRemarkInput(e.target.value)}
                          placeholder="Course Adviser / HOD remark..."
                          className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs w-56"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveCourseRegistration("rejected")}
                          className="px-3 py-2 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
                        >
                          Request Revision
                        </button>
                        <button
                          type="button"
                          disabled={saving || selectedTotalUnits === 0}
                          onClick={() => handleSaveCourseRegistration("approved")}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Approve Course Form</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Printable Course Registration Form Preview + PDF Download */}
                  {previewCourseForm && activeStudentReg && (
                    <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Printable Course Registration Form
                        </h3>
                        <button
                          type="button"
                          disabled={exportingPdf}
                          onClick={async () => {
                            if (!courseFormRef.current) return;
                            setExportingPdf(true);
                            try {
                              await exportHigherDomSheetToPdf(
                                courseFormRef.current,
                                `Course_Form_${activeStudent.matricNo}_${activePeriod?.name || ""}`,
                              );
                            } finally {
                              setExportingPdf(false);
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-[#0078d4] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Course Form PDF</span>
                        </button>
                      </div>
                      <div ref={courseFormRef}>
                        <HigherCourseRegistrationSheet
                          config={config}
                          institutionName={institutionName}
                          orgOwnerId={orgOwnerId}
                          student={activeStudent}
                          faculty={activeFaculty}
                          department={activeDept}
                          program={activeProgram}
                          registration={activeStudentReg}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ===============================================================
              TAB 2: TUITION, ITEMIZED LEVIES, PAYSTACK SPLIT & EXAM DOCKET
          =============================================================== */}
          {activeTab === "bursary" && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    Tuition, Statutory Levies, Fee Allocation &amp; Exam
                    Clearance
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Each itemized fee routes to its designated department payout
                    account (Bursary, Faculty, Hostel, ICT/Library). Students
                    must clear required fees to unlock their Examination
                    Clearance Slip.
                  </p>
                </div>

                {levelStudents.length > 0 && (
                  <select
                    value={activeStudent?.id || ""}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold"
                  >
                    {levelStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.matricNo})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {!activeStudent || !activeStudentClearance ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Select or enrol a student in the Registry tab to manage
                  itemized fees and examination clearance.
                </p>
              ) : (
                <>
                  {/* Clearance KPI Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-slate-500 block">
                        Total Billed ({config.tuitionConfig.billingCadence.replace("_", " ")})
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {config.tuitionConfig.currency}{" "}
                        {activeStudentClearance.totalBilled.toLocaleString()}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Total Paid</span>
                      <strong className="text-lg font-extrabold tabular-nums text-emerald-600">
                        {config.tuitionConfig.currency}{" "}
                        {activeStudentClearance.totalPaid.toLocaleString()}
                      </strong>
                      <span className="text-[11px] text-slate-500 block">
                        {Math.round(activeStudentClearance.requiredPercentPaid)}%
                        of exam-required fees
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Outstanding Balance
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums text-rose-600">
                        {config.tuitionConfig.currency}{" "}
                        {activeStudentClearance.outstandingBalance.toLocaleString()}
                      </strong>
                    </div>
                    <div className="flex flex-col justify-between gap-2">
                      <div>
                        <span className="text-slate-500 block">
                          Exam Docket Status
                        </span>
                        <strong
                          className={`text-sm font-extrabold ${
                            activeStudentClearance.isExamCleared
                              ? "text-emerald-600"
                              : "text-rose-600"
                          }`}
                        >
                          {activeStudentClearance.isExamCleared
                            ? "Cleared for Exams"
                            : "Held — Unpaid Balance"}
                        </strong>
                      </div>
                      <div className="flex items-center gap-2">
                        {activeStudentClearance.isExamCleared ? (
                          <button
                            type="button"
                            onClick={() => setPreviewExamDocket((v) => !v)}
                            className="px-3 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                          >
                            {previewExamDocket
                              ? "Hide Exam Docket"
                              : "Print Exam Docket"}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                            <Lock className="w-3.5 h-3.5" />
                            Locked until cleared
                          </span>
                        )}
                        {roleInfo.isAdminOrSenate && (
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleManualBursarClearance(activeStudent)
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            {semesterDoc?.feeLedgersByStudent?.[activeStudent.id]
                              ?.manuallyClearedByBursar
                              ? "Remove Override"
                              : "Bursar Clear"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Itemized Fee Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-3 text-left">Fee Item</th>
                          <th className="py-2.5 px-3 text-left">
                            Department Payout Account
                          </th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                          <th className="py-2.5 px-3 text-right">Paid</th>
                          <th className="py-2.5 px-3 text-right">Balance</th>
                          <th className="py-2.5 px-3 text-right">
                            Pay / Record Instalment
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {config.tuitionConfig.feeItems.map((item) => {
                          const ledger =
                            semesterDoc?.feeLedgersByStudent?.[activeStudent.id];
                          const paid = ledger?.paidItemIds?.includes(item.id)
                            ? item.amount
                            : Math.min(
                                item.amount,
                                ledger?.paidAmountsByItemId?.[item.id] || 0,
                              );
                          const balance = Math.max(0, item.amount - paid);
                          return (
                            <tr key={item.id}>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {item.requiredForExamClearance
                                    ? "Required for Exam Docket"
                                    : "Optional / Auxiliary"}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {item.paystackAccountLabel ||
                                    "University Bursary"}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500">
                                  {item.paystackSubaccountCode ||
                                    "MAIN_BURSARY"}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                                {config.tuitionConfig.currency}{" "}
                                {item.amount.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold tabular-nums text-emerald-600">
                                {config.tuitionConfig.currency}{" "}
                                {paid.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold tabular-nums text-slate-700 dark:text-slate-300">
                                {config.tuitionConfig.currency}{" "}
                                {balance.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {balance === 0 ? (
                                  <span className="text-emerald-600 font-bold">
                                    Cleared
                                  </span>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={1}
                                      max={balance}
                                      placeholder={String(balance)}
                                      value={paymentInputs[item.id] || ""}
                                      onChange={(e) =>
                                        setPaymentInputs((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                      className="w-24 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold tabular-nums text-right"
                                    />
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() =>
                                        handleRecordFeePayment(
                                          activeStudent,
                                          item.id,
                                          Number(paymentInputs[item.id]) ||
                                            balance,
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                                    >
                                      Pay
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Fee Distribution by Department Payout Account
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {activeStudentClearance.subaccountBreakdown.map((sub) => (
                        <div
                          key={`${sub.subaccountCode}_${sub.accountLabel}`}
                          className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                        >
                          <div className="font-bold text-slate-900 dark:text-white">
                            {sub.accountLabel}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {sub.subaccountCode}
                          </div>
                          <div className="text-sm font-extrabold text-[#0078d4] dark:text-[#04a4ec] tabular-nums pt-1">
                            {config.tuitionConfig.currency}{" "}
                            {sub.paidAmount.toLocaleString()} /{" "}
                            {sub.billedAmount.toLocaleString()}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {sub.itemNames.join(", ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Exam Docket Preview & PDF Download */}
                  {previewExamDocket && activeStudentClearance.isExamCleared && (
                    <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Examination Clearance Slip / Admit Docket
                        </h3>
                        <button
                          type="button"
                          disabled={exportingPdf}
                          onClick={async () => {
                            if (!examDocketRef.current) return;
                            setExportingPdf(true);
                            try {
                              await exportHigherDomSheetToPdf(
                                examDocketRef.current,
                                `Exam_Docket_${activeStudent.matricNo}_${activePeriod?.name || ""}`,
                              );
                            } finally {
                              setExportingPdf(false);
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-[#0078d4] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Exam Docket PDF</span>
                        </button>
                      </div>
                      <div ref={examDocketRef}>
                        <HigherExamDocketSheet
                          config={config}
                          institutionName={institutionName}
                          orgOwnerId={orgOwnerId}
                          student={activeStudent}
                          faculty={activeFaculty}
                          department={activeDept}
                          program={activeProgram}
                          registration={activeStudentReg}
                          clearance={activeStudentClearance}
                          sessionName={activeSession?.name || ""}
                          periodName={activePeriod?.name || ""}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ===============================================================
              TAB 3: LECTURER SCORE ENTRY & TWO-STAGE SENATE APPROVAL
          =============================================================== */}
          {activeTab === "scores" && roleInfo.isStaff && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-5">
              {/* Two-Stage Governance Strip */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    Lecturer Grading &amp; Academic Senate Governance
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Stage 1: Lecturer enters CA ({scale.caWeight}%) + Exam (
                    {scale.examWeight}%) and submits · Stage 2: HOD / Faculty
                    Board / Senate locks &amp; publishes results.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Status:{" "}
                    <strong className="text-[#0078d4] dark:text-[#04a4ec] capitalize">
                      {(semesterDoc?.workflowStatus || "draft").replace(
                        /_/g,
                        " ",
                      )}
                    </strong>
                  </span>

                  {!isLockedBySenate && (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          handleSaveScoresAndGovernance("hod_review")
                        }
                        className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold cursor-pointer"
                      >
                        HOD Review
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          handleSaveScoresAndGovernance("faculty_board")
                        }
                        className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold cursor-pointer"
                      >
                        Faculty Board
                      </button>
                      {roleInfo.isAdminOrSenate && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            handleSaveScoresAndGovernance("senate_approve")
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Senate Approve &amp; Lock</span>
                        </button>
                      )}
                    </>
                  )}
                  {isLockedBySenate && roleInfo.isAdminOrSenate && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        handleSaveScoresAndGovernance("reopen_draft")
                      }
                      className="px-3 py-1.5 rounded-xl border border-amber-400 text-amber-700 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Re-Open for Senate Amendment</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Course Picker & Auto-Sync Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Course:
                  </label>
                  <select
                    value={activeCatalogCourse?.id || ""}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {levelCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title} ({c.creditUnits} units)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isLockedBySenate || !activeCatalogCourse}
                    onClick={handleAutoSyncCourseFromBackpack}
                    className="px-3.5 py-2 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Auto-Sync Backpack Assessments</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || isLockedBySenate}
                    onClick={() => handleSaveScoresAndGovernance("save_draft")}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Draft</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || isLockedBySenate || !activeCatalogCourse}
                    onClick={() =>
                      handleSaveScoresAndGovernance("submit_course")
                    }
                    className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit Course Results</span>
                  </button>
                </div>
              </div>

              {/* Score Sheet Table */}
              {!activeCatalogCourse || levelStudents.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Add students and courses for {activeProgram?.degreeAward}{" "}
                  {activeProgram?.name} ({activeLevel}) to record CA &amp; Exam
                  scores.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 px-3 text-left w-10">#</th>
                        <th className="py-2.5 px-3 text-left">
                          {config.labels.matricLabel}
                        </th>
                        <th className="py-2.5 px-3 text-left">Student Name</th>
                        <th className="py-2.5 px-2 text-center">
                          CA (/{scale.caWeight})
                        </th>
                        <th className="py-2.5 px-2 text-center">
                          Exam (/{scale.examWeight})
                        </th>
                        <th className="py-2.5 px-2 text-center">Total (/100)</th>
                        <th className="py-2.5 px-2 text-center">Grade</th>
                        <th className="py-2.5 px-2 text-center">GP / QP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {levelStudents.map((stu, idx) => {
                        const sc =
                          semesterDoc?.scoresByStudent?.[stu.id]?.[
                            activeCatalogCourse.id
                          ];
                        return (
                          <tr key={stu.id}>
                            <td className="py-2 px-3 tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-slate-800 dark:text-slate-200">
                              {stu.matricNo}
                            </td>
                            <td className="py-2 px-3 font-semibold text-slate-900 dark:text-white">
                              {stu.name}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="number"
                                min={0}
                                max={scale.caWeight}
                                step="0.5"
                                disabled={isLockedBySenate}
                                value={sc?.caScore ?? ""}
                                placeholder="—"
                                onChange={(e) =>
                                  handleUpdateScore(
                                    stu.id,
                                    activeCatalogCourse,
                                    "caScore",
                                    e.target.value,
                                  )
                                }
                                className="w-16 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold tabular-nums"
                              />
                            </td>
                            <td className="py-2 px-2 text-center">
                              <input
                                type="number"
                                min={0}
                                max={scale.examWeight}
                                step="0.5"
                                disabled={isLockedBySenate}
                                value={sc?.examScore ?? ""}
                                placeholder="—"
                                onChange={(e) =>
                                  handleUpdateScore(
                                    stu.id,
                                    activeCatalogCourse,
                                    "examScore",
                                    e.target.value,
                                  )
                                }
                                className="w-16 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold tabular-nums"
                              />
                            </td>
                            <td className="py-2 px-2 text-center font-extrabold tabular-nums">
                              {typeof sc?.totalScore === "number"
                                ? sc.totalScore
                                : "—"}
                            </td>
                            <td className="py-2 px-2 text-center font-bold">
                              <span
                                className={
                                  sc?.isPassed === false
                                    ? "text-rose-600"
                                    : "text-[#0078d4] dark:text-[#04a4ec]"
                                }
                              >
                                {sc?.grade || "—"}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center tabular-nums text-slate-600 dark:text-slate-300">
                              {typeof sc?.gradePoint === "number"
                                ? `${sc.gradePoint.toFixed(1)} / ${(sc.qualityPoints ?? 0).toFixed(1)}`
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ===============================================================
              TAB 4: AUTOMATED SENATE BROADSHEET (PDF / EXCEL / CSV)
          =============================================================== */}
          {activeTab === "broadsheet" && roleInfo.isStaff && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    Departmental / Faculty Senate Broadsheet
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeFaculty?.name} · {activeDept?.name} ·{" "}
                    {activeProgram?.degreeAward} {activeProgram?.name} (
                    {activeLevel})
                  </p>
                </div>

                {broadsheet && semesterDoc && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        exportSenateBroadsheetToPdf({
                          broadsheet,
                          resultDoc: semesterDoc,
                          config,
                          institutionName,
                        })
                      }
                      className="px-3.5 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Senate Broadsheet PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportSenateBroadsheetToExcel({
                          broadsheet,
                          resultDoc: semesterDoc,
                          config,
                          format: "xlsx",
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportSenateBroadsheetToExcel({
                          broadsheet,
                          resultDoc: semesterDoc,
                          config,
                          format: "csv",
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                  </div>
                )}
              </div>

              {broadsheet && (
                <>
                  {/* Standing Summary Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-slate-500 block">
                        Cohort Students
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums">
                        {broadsheet.summary.totalStudents}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Good Standing
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums text-emerald-600">
                        {broadsheet.summary.goodStandingCount}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Probation</span>
                      <strong className="text-lg font-extrabold tabular-nums text-amber-600">
                        {broadsheet.summary.probationCount}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Advice to Withdraw
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums text-rose-600">
                        {broadsheet.summary.withdrawnCount}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Graduating List
                      </span>
                      <strong className="text-lg font-extrabold tabular-nums text-[#0078d4] dark:text-[#04a4ec]">
                        {broadsheet.summary.graduatingCount}
                      </strong>
                    </div>
                  </div>

                  {/* Master Broadsheet Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-2.5 text-left">#</th>
                          <th className="py-2.5 px-2.5 text-left">
                            {config.labels.matricLabel}
                          </th>
                          <th className="py-2.5 px-2.5 text-left min-w-[140px]">
                            Student
                          </th>
                          {broadsheet.courses.map((c) => (
                            <th
                              key={c.id}
                              className="py-2.5 px-2 text-center whitespace-nowrap"
                            >
                              {c.code}
                              <span className="block text-[10px] font-normal">
                                ({c.creditUnits}u)
                              </span>
                            </th>
                          ))}
                          <th className="py-2.5 px-2 text-center">U.Reg</th>
                          <th className="py-2.5 px-2 text-center">U.Pass</th>
                          <th className="py-2.5 px-2 text-center">U.Fail</th>
                          <th className="py-2.5 px-2 text-center">GPA</th>
                          <th className="py-2.5 px-2 text-center">CGPA</th>
                          <th className="py-2.5 px-2.5 text-left">
                            Academic Standing
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {broadsheet.rows.map((row, idx) => {
                          const scoreMap = new Map(
                            row.courses.map((c) => [c.courseId, c]),
                          );
                          return (
                            <tr
                              key={row.student.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                            >
                              <td className="py-2 px-2.5 tabular-nums text-slate-400">
                                {idx + 1}
                              </td>
                              <td className="py-2 px-2.5 font-mono font-bold">
                                {row.student.matricNo}
                              </td>
                              <td className="py-2 px-2.5 font-semibold text-slate-900 dark:text-white">
                                {row.student.name}
                              </td>
                              {broadsheet.courses.map((c) => {
                                const sc = scoreMap.get(c.id);
                                return (
                                  <td
                                    key={c.id}
                                    className="py-2 px-2 text-center tabular-nums whitespace-nowrap"
                                  >
                                    {sc && typeof sc.totalScore === "number" ? (
                                      <span
                                        className={
                                          sc.isPassed === false
                                            ? "text-rose-600 font-bold"
                                            : "text-slate-800 dark:text-slate-200 font-semibold"
                                        }
                                      >
                                        {Math.round(sc.totalScore)} {sc.grade}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="py-2 px-2 text-center tabular-nums">
                                {row.unitsRegistered}
                              </td>
                              <td className="py-2 px-2 text-center tabular-nums text-emerald-600 font-bold">
                                {row.unitsPassed}
                              </td>
                              <td className="py-2 px-2 text-center tabular-nums text-rose-600 font-bold">
                                {row.unitsFailed}
                              </td>
                              <td className="py-2 px-2 text-center tabular-nums font-bold">
                                {scale.usePercentageHonours
                                  ? `${row.semesterGpa.toFixed(1)}%`
                                  : row.semesterGpa.toFixed(2)}
                              </td>
                              <td className="py-2 px-2 text-center tabular-nums font-extrabold text-[#0078d4] dark:text-[#04a4ec]">
                                {scale.usePercentageHonours
                                  ? `${row.cgpa.toFixed(1)}%`
                                  : row.cgpa.toFixed(2)}
                              </td>
                              <td className="py-2 px-2.5 font-bold whitespace-nowrap">
                                <span
                                  className={
                                    row.standing === "Graduating List"
                                      ? "text-[#0078d4] dark:text-[#04a4ec]"
                                      : row.standing === "Good Standing"
                                        ? "text-emerald-600"
                                        : row.standing === "Academic Probation"
                                          ? "text-amber-600"
                                          : "text-rose-600"
                                  }
                                >
                                  {row.standing}
                                </span>
                                {row.carryoverCodes.length > 0 && (
                                  <span className="block text-[10px] font-normal text-rose-500">
                                    CO: {row.carryoverCodes.join(", ")}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ===============================================================
              TAB 5: SEMESTER RESULT SLIPS, OFFICIAL TRANSCRIPT & DEGREE CERT
          =============================================================== */}
          {activeTab === "transcripts" && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                    Semester Result Slips, Official Transcripts &amp; Degree
                    Certificates
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Senate-approved CGPA progression, QR-verifiable Academic
                    Transcripts, and automatic Degree Certificate issuance once
                    graduation credit requirements are met.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {levelStudents.length > 0 && (
                    <select
                      value={activeStudent?.id || ""}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      {levelStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.matricNo})
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        ["result_slip", "CGPA Progression"],
                        ["transcript", "Official Transcript"],
                        ["certificate", "Degree Certificate"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setDocViewMode(id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                          docViewMode === id
                            ? "bg-[#0078d4] text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {!activeStudent || !activeStudentTranscript ? (
                docViewMode === "certificate" && roleInfo.isAdminOrSenate ? (() => {
                  const allMilestoneTargets = (config.faculties || []).flatMap(
                    (f) =>
                      (f.departments || []).flatMap((d) =>
                        (d.programs || [])
                          .filter((p) => (p.levelMilestones || []).length > 0)
                          .map((p) => ({
                            facultyId: f.id,
                            deptId: d.id,
                            program: p,
                          })),
                      ),
                  );
                  const programMilestones = activeProgram?.levelMilestones || [];

                  if (programMilestones.length === 0) {
                    return (
                      <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
                        <Award className="w-8 h-8 text-slate-400 mx-auto" />
                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading">
                          No Milestone Levels Configured
                          {activeProgram
                            ? ` for ${activeProgram.degreeAward} ${activeProgram.name}`
                            : ""}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                          Only programme levels with an enabled milestone in Academic Setup are available for certificate building. Link a milestone level in Settings &rarr; Academic Setup first.
                        </p>
                        {allMilestoneTargets.length > 0 && (
                          <div className="pt-2 flex flex-wrap justify-center gap-2">
                            {allMilestoneTargets.map((entry) => (
                              <button
                                key={entry.program.id}
                                type="button"
                                onClick={() => {
                                  setSelectedFacultyId(entry.facultyId);
                                  setSelectedDeptId(entry.deptId);
                                  setSelectedProgramId(entry.program.id);
                                  const firstLv =
                                    entry.program.levelMilestones?.[0]?.level ||
                                    "";
                                  if (firstLv) {
                                    setSelectedLevel(firstLv);
                                    setSelectedCertMilestoneLevel(firstLv);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold cursor-pointer transition"
                              >
                                Switch to {entry.program.degreeAward}{" "}
                                {entry.program.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const selectedMilestone =
                    programMilestones.find(
                      (m) => m.level === selectedCertMilestoneLevel,
                    ) ||
                    programMilestones.find((m) => m.level === activeLevel) ||
                    programMilestones[programMilestones.length - 1];
                  const targetKey = `${activeProgram?.id || "program"}::${selectedMilestone.level}`;
                  const savedTargetConfig =
                    config.milestoneCertificateConfig?.perTargetConfigs?.[
                      targetKey
                    ] || config.milestoneCertificateConfig;

                  return (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                            Select Milestone Level for Certificate Building
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Only levels configured as milestones for{" "}
                            {activeProgram?.degreeAward} {activeProgram?.name}{" "}
                            are available here.
                          </p>
                        </div>
                        <select
                          value={selectedMilestone.level}
                          onChange={(e) => {
                            setSelectedCertMilestoneLevel(e.target.value);
                            setSelectedLevel(e.target.value);
                          }}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                        >
                          {programMilestones.map((m) => (
                            <option key={m.level} value={m.level}>
                              {m.level} Milestone
                            </option>
                          ))}
                        </select>
                      </div>

                      <MilestoneCertificateBuilder
                        mode="higher"
                        organizationName={activeOrg.name}
                        config={savedTargetConfig}
                        targetKey={targetKey}
                        canEdit={true}
                        onSaveConfig={async (next) => {
                          const cleanNext = { ...next };
                          delete cleanNext.perTargetConfigs;
                          await saveHigherConfig({
                            ...config,
                            milestoneCertificateConfig: {
                              ...cleanNext,
                              perTargetConfigs: {
                                ...(config.milestoneCertificateConfig
                                  ?.perTargetConfigs || {}),
                                [targetKey]: cleanNext,
                              },
                            },
                          });
                          showToast(
                            `Milestone certificate template saved for ${activeProgram?.name} (${selectedMilestone.level}).`,
                          );
                        }}
                        milestoneEligible={false}
                        milestoneSummary="Enrol students and record Senate-approved semester results with zero carryovers to unlock automatic milestone certificates."
                        programOrClassLabel={
                          activeProgram
                            ? `${activeProgram.degreeAward} ${activeProgram.name} · ${selectedMilestone.level}`
                            : selectedMilestone.level
                        }
                        defaultQualificationTitle={
                          activeProgram
                            ? `${activeProgram.degreeAward} in ${activeProgram.name}`
                            : "Degree Certificate"
                        }
                        resolvedQualificationType={
                          selectedMilestone.awardedQualificationType
                        }
                        resolvedQualificationTitle={
                          selectedMilestone.qualificationTitle
                        }
                        linkedMilestoneLabel={`${selectedMilestone.level} Milestone (Zero Carryovers Required)`}
                        certificateIdSeed={`${activeOrg.id}-${activeProgram?.id || "PROG"}-${selectedMilestone.level}`}
                      />
                    </div>
                  );
                })() : (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    No student selected yet.
                  </p>
                )
              ) : roleInfo.isStudent &&
                activeStudentClearance &&
                !activeStudentClearance.isResultsCleared ? (
                <div className="p-6 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-3">
                  <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                      Bursary Clearance Required
                    </h3>
                    <p className="text-xs text-amber-800 dark:text-amber-300">
                      Your institution requires cleared tuition/statutory levies
                      before viewing or downloading Semester Result Slips and
                      Official Transcripts. Clear your balance of{" "}
                      <strong>
                        {config.tuitionConfig.currency}{" "}
                        {activeStudentClearance.outstandingBalance.toLocaleString()}
                      </strong>{" "}
                      under the Fees &amp; Exam Docket tab.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* CGPA Progression View */}
                  {docViewMode === "result_slip" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs">
                        <div>
                          <span className="text-slate-500 block">
                            Live Cumulative Standing
                          </span>
                          <strong className="text-xl font-extrabold text-[#0078d4] dark:text-[#04a4ec] tabular-nums">
                            {formatHigherGpa(activeStudentTranscript.cgpa, scale)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">
                            Degree Classification
                          </span>
                          <strong className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {activeStudentTranscript.honoursClass}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">
                            Graduation Credit Progress
                          </span>
                          <strong className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                            {activeStudentTranscript.cumulativeUnitsPassed} /{" "}
                            {activeStudentTranscript.graduationMinCredits}{" "}
                            {config.labels.creditUnitLabel}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">
                            Academic Standing
                          </span>
                          <strong className="text-sm font-extrabold text-emerald-600">
                            {activeStudentTranscript.standing}
                          </strong>
                        </div>
                      </div>

                      {activeStudentTranscript.semesters.length === 0 ? (
                        <p className="text-xs text-slate-500 py-8 text-center">
                          No Senate-approved results published yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {activeStudentTranscript.semesters.map((sem) => (
                            <div
                              key={sem.doc.id}
                              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <strong className="text-slate-900 dark:text-white">
                                  {sem.doc.sessionName} · {sem.doc.periodName} (
                                  {sem.doc.level})
                                </strong>
                                <div className="flex items-center gap-4 tabular-nums">
                                  <span>
                                    Units Passed:{" "}
                                    <strong>
                                      {sem.unitsPassed}/{sem.unitsRegistered}
                                    </strong>
                                  </span>
                                  <span>
                                    GPA:{" "}
                                    <strong>
                                      {formatHigherGpa(sem.semesterGpa, scale)}
                                    </strong>
                                  </span>
                                  <span className="text-[#0078d4] dark:text-[#04a4ec]">
                                    Running CGPA:{" "}
                                    <strong>
                                      {formatHigherGpa(sem.runningCgpa, scale)}
                                    </strong>
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Official Academic Transcript */}
                  {docViewMode === "transcript" && (
                    <div className="space-y-4">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={exportingPdf}
                          onClick={async () => {
                            if (!transcriptRef.current) return;
                            setExportingPdf(true);
                            try {
                              await exportHigherDomSheetToPdf(
                                transcriptRef.current,
                                `Official_Transcript_${activeStudent.matricNo}`,
                              );
                            } finally {
                              setExportingPdf(false);
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Verifiable Transcript PDF</span>
                        </button>
                      </div>
                      <div ref={transcriptRef}>
                        <HigherOfficialTranscriptSheet
                          config={config}
                          institutionName={institutionName}
                          orgOwnerId={orgOwnerId}
                          student={activeStudent}
                          faculty={activeFaculty}
                          department={activeDept}
                          program={activeProgram}
                          allResultDocs={
                            semesterDoc
                              ? [
                                  ...allSemesterDocs.filter(
                                    (d) => d.id !== semesterDoc.id,
                                  ),
                                  semesterDoc,
                                ]
                              : allSemesterDocs
                          }
                          onlySenateApproved={roleInfo.isStudent}
                        />
                      </div>
                    </div>
                  )}

                  {/* Statement of Result, Milestone Certificate Builder & Degree Certificate */}
                  {docViewMode === "certificate" && (() => {
                    const programMilestones = activeProgram?.levelMilestones || [];
                    const allMilestoneTargets = (config.faculties || []).flatMap(
                      (f) =>
                        (f.departments || []).flatMap((d) =>
                          (d.programs || [])
                            .filter((p) => (p.levelMilestones || []).length > 0)
                            .map((p) => ({
                              facultyId: f.id,
                              deptId: d.id,
                              program: p,
                            })),
                        ),
                    );

                    if (programMilestones.length === 0) {
                      return (
                        <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3">
                          <Award className="w-8 h-8 text-slate-400 mx-auto" />
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading">
                            No Milestone Levels Configured
                            {activeProgram
                              ? ` for ${activeProgram.degreeAward} ${activeProgram.name}`
                              : ""}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                            Only levels linked to a milestone in Academic Setup are available for certificate building and issuance.
                          </p>
                          {roleInfo.isAdminOrSenate &&
                            allMilestoneTargets.length > 0 && (
                              <div className="pt-2 flex flex-wrap justify-center gap-2">
                                {allMilestoneTargets.map((entry) => (
                                  <button
                                    key={entry.program.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedFacultyId(entry.facultyId);
                                      setSelectedDeptId(entry.deptId);
                                      setSelectedProgramId(entry.program.id);
                                      const firstLv =
                                        entry.program.levelMilestones?.[0]
                                          ?.level || "";
                                      if (firstLv) {
                                        setSelectedLevel(firstLv);
                                        setSelectedCertMilestoneLevel(firstLv);
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold cursor-pointer transition"
                                  >
                                    Switch to {entry.program.degreeAward}{" "}
                                    {entry.program.name}
                                  </button>
                                ))}
                              </div>
                            )}
                        </div>
                      );
                    }

                    const studentMatchedMilestone = programMilestones.find(
                      (m) => m.level === activeStudent.currentLevel,
                    );
                    const selectedMilestone = roleInfo.isAdminOrSenate
                      ? programMilestones.find(
                          (m) => m.level === selectedCertMilestoneLevel,
                        ) ||
                        studentMatchedMilestone ||
                        programMilestones[programMilestones.length - 1]
                      : studentMatchedMilestone;

                    if (!selectedMilestone) {
                      return (
                        <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2.5">
                          <Lock className="w-8 h-8 text-slate-400 mx-auto" />
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading">
                            Milestone Certificate Available Only at Milestone Levels
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                            {activeStudent.name} is currently at{" "}
                            <strong>{activeStudent.currentLevel}</strong>. Certificates unlock at configured milestone level(s):{" "}
                            <strong>
                              {programMilestones.map((m) => m.level).join(", ")}
                            </strong>{" "}
                            with zero outstanding carryovers.
                          </p>
                        </div>
                      );
                    }

                    const hasZeroCarryovers =
                      activeStudentTranscript.outstandingCarryovers.length === 0;
                    const studentReachedConfiguredMilestone = Boolean(
                      activeStudent.currentLevel === selectedMilestone.level ||
                        activeStudentTranscript.isGraduationEligible,
                    );
                    const hasPassedMilestoneLevelResults = Boolean(
                      activeStudentTranscript.isGraduationEligible ||
                        activeStudentTranscript.semesters.some(
                          (sem) =>
                            sem.doc.level === selectedMilestone.level &&
                            sem.unitsPassed > 0,
                        ),
                    );
                    const isMilestoneCertEligible =
                      studentReachedConfiguredMilestone &&
                      hasPassedMilestoneLevelResults &&
                      hasZeroCarryovers;

                    const milestoneSummaryText = isMilestoneCertEligible
                      ? `${activeStudent.name} (${activeStudent.matricNo}) has completed ${selectedMilestone.level} milestone requirements (${activeStudentTranscript.cumulativeUnitsPassed} ${config.labels.creditUnitLabel} passed) with zero outstanding carryovers.`
                      : !hasZeroCarryovers
                        ? `${activeStudent.name} has outstanding carryover course(s): ${activeStudentTranscript.outstandingCarryovers.join(", ")}. All carryovers must be cleared (0 carryovers) before any Higher Education milestone qualification can be awarded.`
                        : !studentReachedConfiguredMilestone
                          ? `${activeStudent.name} is currently at ${activeStudent.currentLevel}. This certificate applies to the ${selectedMilestone.level} milestone with zero carryovers.`
                          : `Earned ${activeStudentTranscript.cumulativeUnitsPassed} of ${activeStudentTranscript.graduationMinCredits} ${config.labels.creditUnitLabel} required for ${activeProgram?.degreeAward} in ${activeProgram?.name} (${activeStudentTranscript.graduationDeficitUnits} units remaining). Certificates issue automatically once ${selectedMilestone.level} milestone requirements are met without carryover.`;

                    const targetKey = `${activeProgram?.id || "program"}::${selectedMilestone.level}`;
                    const savedTargetConfig =
                      config.milestoneCertificateConfig?.perTargetConfigs?.[
                        targetKey
                      ] || config.milestoneCertificateConfig;

                    return (
                    <div className="space-y-6">
                      {roleInfo.isAdminOrSenate && (
                        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                              Select Milestone Level for Certificate Building
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Only levels with an enabled milestone in Academic Setup are available here.
                            </p>
                          </div>
                          <select
                            value={selectedMilestone.level}
                            onChange={(e) => {
                              setSelectedCertMilestoneLevel(e.target.value);
                              setSelectedLevel(e.target.value);
                            }}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                          >
                            {programMilestones.map((m) => (
                              <option key={m.level} value={m.level}>
                                {m.level} Milestone
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <MilestoneCertificateBuilder
                        mode="higher"
                        organizationName={activeOrg.name}
                        config={savedTargetConfig}
                        targetKey={targetKey}
                        canEdit={roleInfo.isAdminOrSenate}
                        onSaveConfig={async (next) => {
                          const cleanNext = { ...next };
                          delete cleanNext.perTargetConfigs;
                          await saveHigherConfig({
                            ...config,
                            milestoneCertificateConfig: {
                              ...cleanNext,
                              perTargetConfigs: {
                                ...(config.milestoneCertificateConfig
                                  ?.perTargetConfigs || {}),
                                [targetKey]: cleanNext,
                              },
                            },
                          });
                          showToast(
                            `Milestone certificate template saved for ${activeProgram?.name} (${selectedMilestone.level}).`,
                          );
                        }}
                        recipientName={activeStudent.name}
                        milestoneEligible={isMilestoneCertEligible}
                        milestoneSummary={milestoneSummaryText}
                        programOrClassLabel={`${activeProgram?.degreeAward || ""} ${activeProgram?.name || ""} · ${selectedMilestone.level}`}
                        defaultQualificationTitle={`${activeProgram?.degreeAward || "Bachelor's Degree"} in ${activeProgram?.name || "Academic Studies"}`}
                        resolvedQualificationType={
                          selectedMilestone.awardedQualificationType
                        }
                        resolvedQualificationTitle={
                          selectedMilestone.qualificationTitle
                        }
                        linkedMilestoneLabel={`${selectedMilestone.level} Milestone (Zero Carryovers Required)`}
                        certificateIdSeed={`${activeOrg.id}-${activeStudent.matricNo || activeStudent.id}-${selectedMilestone.level}`}
                      />

                      {!activeStudentTranscript.isGraduationEligible ? (
                        <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs">
                          <AlertCircle className="w-5 h-5 text-[#0078d4] shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <strong className="text-slate-900 dark:text-white text-sm block">
                              Graduation Credit Requirements Not Yet Met
                            </strong>
                            <p className="text-slate-600 dark:text-slate-300">
                              Earned{" "}
                              <strong className="tabular-nums">
                                {activeStudentTranscript.cumulativeUnitsPassed}
                              </strong>{" "}
                              of{" "}
                              <strong className="tabular-nums">
                                {activeStudentTranscript.graduationMinCredits}{" "}
                                {config.labels.creditUnitLabel}
                              </strong>{" "}
                              required for {activeProgram?.degreeAward} in{" "}
                              {activeProgram?.name} (
                              {activeStudentTranscript.graduationDeficitUnits}{" "}
                              units remaining
                              {activeStudentTranscript.outstandingCarryovers
                                .length > 0
                                ? `, plus outstanding carryovers: ${activeStudentTranscript.outstandingCarryovers.join(", ")}`
                                : ""}
                              ). Once fulfilled, the Statement of Result &amp;
                              Official Degree Certificate issues automatically.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={exportingPdf}
                              onClick={async () => {
                                if (!transcriptRef.current) return;
                                setExportingPdf(true);
                                try {
                                  await exportHigherDomSheetToPdf(
                                    transcriptRef.current,
                                    `Degree_Certificate_${activeStudent.matricNo}`,
                                    "landscape",
                                  );
                                } finally {
                                  setExportingPdf(false);
                                }
                              }}
                              className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download Official Senate Degree Sheet PDF</span>
                            </button>
                          </div>
                          <div ref={transcriptRef}>
                            <HigherDegreeCertificateSheet
                              config={config}
                              institutionName={institutionName}
                              orgOwnerId={orgOwnerId}
                              student={activeStudent}
                              faculty={activeFaculty}
                              department={activeDept}
                              program={activeProgram}
                              allResultDocs={
                                semesterDoc
                                  ? [
                                      ...allSemesterDocs.filter(
                                        (d) => d.id !== semesterDoc.id,
                                      ),
                                      semesterDoc,
                                    ]
                                  : allSemesterDocs
                              }
                              onlySenateApproved={roleInfo.isStudent}
                            />
                          </div>
                        </>
                      )}
                    </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}

          {/* ===============================================================
              TAB 6: STUDENT REGISTRY, BRANDING & STRUCTURE SETUP
          =============================================================== */}
          {activeTab === "registry" && roleInfo.isAdminOrSenate && (
            <div className="space-y-6">
              {/* Student Matriculation Registry */}
              <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading flex items-center gap-2">
                      <Users className="w-5 h-5 text-[#0078d4]" />
                      <span>
                        Matriculated Student Registry —{" "}
                        {activeProgram?.degreeAward} {activeProgram?.name} (
                        {activeLevel})
                      </span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      Add students with Matric Numbers or import enrolled
                      Backpack students into this programme and level.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleImportEnrolledStudents}
                    className="px-3.5 py-2 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Import Enrolled Backpack Students</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={newStudentName}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    placeholder="Full Name (e.g. Amina Bello)"
                    className="sm:col-span-4 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={newStudentMatric}
                    onChange={(e) => setNewStudentMatric(e.target.value)}
                    placeholder={`${config.labels.matricLabel} (auto if blank)`}
                    className="sm:col-span-3 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="email"
                    value={newStudentEmail}
                    onChange={(e) => setNewStudentEmail(e.target.value)}
                    placeholder="Student email (for self-service)"
                    className="sm:col-span-3 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                  />
                  <select
                    value={newStudentGender}
                    onChange={(e) => setNewStudentGender(e.target.value)}
                    className="sm:col-span-1 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 text-xs font-bold"
                  >
                    <option value="F">F</option>
                    <option value="M">M</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddStudent}
                    className="sm:col-span-1 px-3 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {levelStudents.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                    {levelStudents.map((s) => (
                      <div
                        key={s.id}
                        className="px-4 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <strong className="text-slate-900 dark:text-white">
                            {s.name}
                          </strong>
                          <span className="mx-2 text-slate-300">·</span>
                          <span className="font-mono text-[#0078d4] dark:text-[#04a4ec] font-bold">
                            {s.matricNo}
                          </span>
                          {s.email && (
                            <span className="ml-2 text-slate-500">
                              ({s.email})
                            </span>
                          )}
                        </div>
                        <span className="text-slate-500">
                          {s.currentLevel} · {s.status || "active"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Official Signatories & Transcript Branding */}
              <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-6 space-y-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#0078d4]" />
                  <span>
                    Senate Signatories &amp; Official Document Branding
                  </span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Registrar Name
                    </label>
                    <input
                      type="text"
                      value={config.branding?.registrarName || ""}
                      onChange={(e) =>
                        void saveHigherConfig({
                          ...config,
                          branding: {
                            ...config.branding,
                            registrarName: e.target.value,
                          },
                        })
                      }
                      placeholder="Dr. A. O. Adeyemi"
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      {config.branding?.vcOrRectorTitle || "Vice-Chancellor"} Name
                    </label>
                    <input
                      type="text"
                      value={config.branding?.vcOrRectorName || ""}
                      onChange={(e) =>
                        void saveHigherConfig({
                          ...config,
                          branding: {
                            ...config.branding,
                            vcOrRectorName: e.target.value,
                          },
                        })
                      }
                      placeholder="Prof. C. N. Okonkwo"
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      Institution Motto
                    </label>
                    <input
                      type="text"
                      value={config.branding?.motto || ""}
                      onChange={(e) =>
                        void saveHigherConfig({
                          ...config,
                          branding: {
                            ...config.branding,
                            motto: e.target.value,
                          },
                        })
                      }
                      placeholder="Knowledge, Character & Service"
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                    />
                  </div>
                </div>
              </div>

              {/* Full Higher Education Structure Editor */}
              <HigherEducationPresetEditor
                countryCode={config.countryCode}
                institutionPhase={config.institutionPhase}
                institutionName={institutionName}
                currency={config.tuitionConfig.currency}
                config={config}
                onChange={(nextCfg) => void saveHigherConfig(nextCfg)}
              />
            </div>
          )}

          {/* Performance Telemetry & Multi-Semester Growth Curves */}
          {activeTab === "telemetry" && (() => {
            const mergedDocsMap = new Map<string, HigherSemesterResultDoc>();
            allSemesterDocs.forEach((d) => {
              if (d?.id) mergedDocsMap.set(d.id, d);
            });
            if (semesterDoc?.id) {
              mergedDocsMap.set(semesterDoc.id, semesterDoc);
            }
            const scopedDocs = Array.from(mergedDocsMap.values()).filter(
              (d) => !activeProgram || !d.programId || d.programId === activeProgram.id,
            );
            const scopeLabel = [
              activeProgram?.name,
              activeDept?.name,
              activeSession?.name,
            ]
              .filter(Boolean)
              .join(" · ") || institutionName;
            const rosterStudents = (config.students || [])
              .filter((s) => !activeProgram || s.programId === activeProgram.id)
              .map((s) => ({
                id: s.id,
                name: s.name || s.matricNo || "Student",
              }));

            const summary = buildHigherHubTelemetry({
              scopeTitle: scopeLabel,
              semesterDocs: scopedDocs,
              rosterStudents,
              studentFilterId: roleInfo.isStudent ? activeStudent?.id : undefined,
            });

            if (roleInfo.isStudent) {
              const ownReport =
                summary.students.find((s) => s.studentId === activeStudent?.id) ||
                summary.students[0] || {
                  studentId: activeStudent?.id || myUid || "student",
                  studentName:
                    activeStudent?.name || currentUser?.name || "Student",
                  overallAverage: null,
                  growthDelta: null,
                  strongestSubject: null,
                  totalGradedCount: 0,
                  subjectMatters: [],
                  cycles: [],
                  subjectStrengths: [],
                  subjectSummaries: [],
                  earlyWarnings: [],
                  records: [],
                };
              return (
                <PerformanceTelemetryPanel
                  mode="student"
                  studentReport={ownReport}
                  institutionName={institutionName}
                  ownerId={orgOwnerId || activeOrg.id}
                  issuedBy={institutionName}
                  scopeLabel={scopeLabel}
                />
              );
            }

            return (
              <PerformanceTelemetryPanel
                mode="instructor"
                classSummary={summary}
                institutionName={institutionName}
                ownerId={orgOwnerId || activeOrg.id}
                issuedBy={currentUser?.name || institutionName}
                scopeLabel={scopeLabel}
              />
            );
          })()}
        </>
      )}
    </div>
  );
};

export default HigherEducationHubPage;
