import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Archive,
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  TrendingUp,
  Unlock,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import type {
  BasicArmStudent,
  BasicAssessmentComponent,
  BasicAutoCommentBand,
  BasicClassSubject,
  BasicEducationConfig,
  BasicGradingMode,
  BasicReportCardConfig,
  BasicReportCardLayout,
  BasicStudentTermRecord,
  BasicSubjectScoreEntry,
  BasicTermArmResultDoc,
  Organization,
} from "../../types";
import {
  createBasicEducationConfigFromPreset,
  formatOrdinal,
} from "../../data/basicEducationPresets";
import {
  ATTAINMENT_GRADES,
  BASIC_GRADING_MODES,
  COMPONENT_PRESETS,
  DEFAULT_AUTO_COMMENT_BANDS,
  DEFAULT_MILESTONE_LEVELS,
  DEFAULT_PSYCHOMOTOR_TRAITS,
  DEFAULT_RUBRIC_COMPETENCY_LEVELS,
  DEFAULT_STANDARDS_LEVELS,
  EFFORT_GRADES,
  buildReportVerificationUrl,
  computeAnnualCumulativeBroadsheet,
  computeFlexibleBroadsheet,
  generateReportVerificationCode,
  getGradingMode,
  getGradingModeMeta,
  getResolvedAssessmentComponents,
  getResolvedRubricLevels,
  isStudentEnrolledInSubject,
  matchAutoCommentBand,
  resolveStudentFeeClearance,
  syncScoresAndAttendanceFromBackpack,
} from "../../lib/basicGradingEngine";
import {
  buildArmResultDocId,
  createDefaultArmWorkflow,
  getOrgOwnerStorageId,
  loadAllOrgArmResultDocs,
  loadArmTermResultDoc,
  loadSessionTermRecords,
  saveArmTermResultDoc,
} from "../../lib/basicResultsStore";
import {
  exportBatchDomReportCardsToPdf,
  exportBatchDomReportCardsToZip,
  exportBroadsheetToCsv,
  exportBroadsheetToPdf,
  exportDomReportCardToPdf,
} from "../../lib/basicPdfExport";
import {
  downloadSubjectScoreTemplate,
  exportBroadsheetToExcel,
  parseSubjectScoreUpload,
} from "../../lib/basicSpreadsheetIO";
import { BasicReportCardSheet } from "../components/BasicReportCardSheet";
import { MilestoneCertificateBuilder } from "../components/MilestoneCertificateBuilder";
import {
  BasicClassPromotionModal,
  type PromotionCompletedInfo,
} from "../components/BasicClassPromotionModal";
import { uploadFile } from "../../lib/upload";
import { isSuperAdminUser } from "../../lib/approval";
import {
  getUserBasicEducationOrgs,
  isBasicEducationOrg,
} from "../../lib/academicSetup";
import { PerformanceTelemetryPanel } from "../components/PerformanceTelemetryPanel";
import { buildBasicHubTelemetry } from "../../lib/performanceTelemetry";

type HubTab =
  | "scores"
  | "broadsheet"
  | "report_cards"
  | "telemetry"
  | "certificates"
  | "roster"
  | "grading";

const DEFAULT_TRACKS = ["General", "Science", "Arts", "Commercial", "Technical"];

const WORKFLOW_STEPS = [
  { key: "draft", label: "1. Draft" },
  { key: "submitted_by_teacher", label: "2. Teachers Submitted" },
  { key: "reviewed_by_form_teacher", label: "3. Form Teacher Reviewed" },
  { key: "approved_published", label: "4. Principal Published" },
] as const;

const workflowStepIndex = (status?: string) => {
  if (status === "approved_published") return 3;
  if (status === "reviewed_by_form_teacher") return 2;
  if (status === "submitted_by_teacher") return 1;
  return 0;
};

export const BasicResultsHubPage: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    organizations,
    courses,
    orgMembers,
    enrollmentRequests,
    assessments,
    submissions,
    attendanceRecords,
    updateOrganization,
  } = useAppContext();

  const [searchParams, setSearchParams] = useSearchParams();
  const qpOrgId = searchParams.get("orgId") || "";
  const qpClassId = searchParams.get("classId") || "";
  const qpArmId = searchParams.get("armId") || "";
  const qpSubjectId = searchParams.get("subjectId") || "";
  const qpTab = (searchParams.get("tab") as HubTab | null) || null;

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const myEmail = (currentUser?.email || "").trim().toLowerCase();
  const myUid = currentUser?.id || "";

  // Resolve accessible Basic Education schools for the signed-in user (strictly orgType === "basic")
  const accessibleBasicOrgs = useMemo(
    () =>
      getUserBasicEducationOrgs(
        currentUser,
        organizations,
        orgMembers,
        courses,
        enrollmentRequests,
      ),
    [currentUser, organizations, orgMembers, courses, enrollmentRequests],
  );

  const [selectedOrgId, setSelectedOrgId] = useState<string>(qpOrgId);
  const activeOrg: Organization | null = useMemo(() => {
    if (selectedOrgId) {
      const found = accessibleBasicOrgs.find((o) => o.id === selectedOrgId);
      if (found) return found;
    }
    return accessibleBasicOrgs[0] || null;
  }, [accessibleBasicOrgs, selectedOrgId]);

  const orgOwnerId = useMemo(
    () => getOrgOwnerStorageId(activeOrg),
    [activeOrg],
  );

  // Ensure BasicEducationConfig exists for the chosen Basic Ed org
  const config: BasicEducationConfig | null = useMemo(() => {
    if (!activeOrg || !isBasicEducationOrg(activeOrg)) return null;
    if (activeOrg.basicEducationConfig) return activeOrg.basicEducationConfig;
    return createBasicEducationConfigFromPreset(
      activeOrg.country || "NG",
      {
        institutionPhase: activeOrg.institutionPhase || "Secondary School",
        schoolName: activeOrg.name,
        currency: activeOrg.baseCurrency || "NGN",
      },
    );
  }, [activeOrg]);

  // Role & permissions resolution for this school
  const userSchoolRole = useMemo(() => {
    if (!activeOrg || !isBasicEducationOrg(activeOrg) || !currentUser) {
      return {
        isPrincipalOrAdmin: false,
        isTeacher: false,
        isStudent: true,
      };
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
    const isPrincipalOrAdmin =
      isOwner ||
      isAdminListed ||
      isAdminMember ||
      (isSuperAdmin && isBasicEducationOrg(activeOrg));

    const isTeacherMember = orgMembers.some(
      (m) =>
        orgIds.has(m.orgId) &&
        m.status !== "removed" &&
        m.status !== "ended" &&
        m.role !== "student" &&
        (m.userId === myUid ||
          (myEmail && (m.email || "").toLowerCase() === myEmail)),
    );
    const isTeacher = isPrincipalOrAdmin || isTeacherMember;

    return {
      isPrincipalOrAdmin,
      isTeacher,
      isStudent: !isTeacher,
    };
  }, [activeOrg, currentUser, myUid, myEmail, orgMembers, isSuperAdmin]);

  // Selection state (Session, Term, Class, Arm, Subject, Student)
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [selectedTermId, setSelectedTermId] = useState<string>("");
  const [selectedClassId, setSelectedClassId] = useState<string>(qpClassId);
  const [selectedArmId, setSelectedArmId] = useState<string>(qpArmId);
  const [selectedSubjectId, setSelectedSubjectId] =
    useState<string>(qpSubjectId);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [selectedCertMilestoneClassId, setSelectedCertMilestoneClassId] =
    useState<string>("");

  const [activeTab, setActiveTab] = useState<HubTab>(
    qpTab || (userSchoolRole.isStudent ? "report_cards" : "scores"),
  );
  const [designDrawerOpen, setDesignDrawerOpen] = useState(false);
  const [commentTemplatesOpen, setCommentTemplatesOpen] = useState(false);
  const [broadsheetViewMode, setBroadsheetViewMode] = useState<"term" | "annual">("term");
  const [promotionModalOpen, setPromotionModalOpen] = useState(false);
  const [sessionRecordsForPromo, setSessionRecordsForPromo] = useState<
    BasicStudentTermRecord[]
  >([]);
  const [allOrgDocs, setAllOrgDocs] = useState<BasicTermArmResultDoc[]>([]);
  const [importingSheet, setImportingSheet] = useState(false);
  const scoreUploadInputRef = useRef<HTMLInputElement | null>(null);

  const activeSession = useMemo(() => {
    if (!config) return null;
    return (
      config.sessions.find((s) => s.id === selectedSessionId) ||
      config.sessions.find((s) => s.id === config.activeSessionId) ||
      config.sessions[0] ||
      null
    );
  }, [config, selectedSessionId]);

  const activeTerm = useMemo(() => {
    if (!activeSession) return null;
    return (
      activeSession.terms.find((t) => t.id === selectedTermId) ||
      activeSession.terms.find((t) => t.id === config?.activeTermId) ||
      activeSession.terms[0] ||
      null
    );
  }, [activeSession, selectedTermId, config?.activeTermId]);

  // For students, auto-locate their enrolled class & arm if not explicitly set
  const studentHomePlacement = useMemo(() => {
    if (!config || !userSchoolRole.isStudent) return null;
    for (const cls of config.classes || []) {
      for (const arm of cls.arms || []) {
        const match = (arm.students || []).find(
          (s) =>
            s.id === myUid ||
            (myEmail && (s.email || "").toLowerCase() === myEmail),
        );
        if (match) {
          return { classId: cls.id, armId: arm.id, studentId: match.id };
        }
      }
    }
    return null;
  }, [config, userSchoolRole.isStudent, myUid, myEmail]);

  const activeClass = useMemo(() => {
    if (!config) return null;
    const targetId =
      selectedClassId || studentHomePlacement?.classId || config.classes[0]?.id;
    return (
      config.classes.find((c) => c.id === targetId) || config.classes[0] || null
    );
  }, [config, selectedClassId, studentHomePlacement]);

  const activeArm = useMemo(() => {
    if (!activeClass) return null;
    const targetId =
      selectedArmId || studentHomePlacement?.armId || activeClass.arms[0]?.id;
    return (
      activeClass.arms.find((a) => a.id === targetId) ||
      activeClass.arms[0] ||
      null
    );
  }, [activeClass, selectedArmId, studentHomePlacement]);

  const activeSubjects = useMemo(
    () => activeClass?.subjects || [],
    [activeClass],
  );
  const activeStudents = useMemo(() => activeArm?.students || [], [activeArm]);

  // Determine if current teacher is Form Teacher for this arm or assigned to specific subjects
  const isFormTeacherForArm = useMemo(() => {
    if (userSchoolRole.isPrincipalOrAdmin) return true;
    if (!activeArm || !currentUser) return false;
    if (activeArm.formTeacherUserId && activeArm.formTeacherUserId === myUid) {
      return true;
    }
    if (
      activeArm.formTeacherEmail &&
      myEmail &&
      activeArm.formTeacherEmail.toLowerCase() === myEmail
    ) {
      return true;
    }
    if (
      activeArm.formTeacherName &&
      currentUser.name &&
      activeArm.formTeacherName.trim().toLowerCase() ===
        currentUser.name.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  }, [userSchoolRole.isPrincipalOrAdmin, activeArm, currentUser, myUid, myEmail]);

  const editableSubjectIds = useMemo(() => {
    if (userSchoolRole.isPrincipalOrAdmin) {
      return new Set(activeSubjects.map((s) => s.id));
    }
    if (!userSchoolRole.isTeacher || !activeOrg || !activeClass) {
      return new Set<string>();
    }
    const allowed = new Set<string>();
    activeSubjects.forEach((subj) => {
      if (subj.teacherUserId && subj.teacherUserId === myUid) {
        allowed.add(subj.id);
        return;
      }
      if (
        subj.teacherEmail &&
        myEmail &&
        subj.teacherEmail.toLowerCase() === myEmail
      ) {
        allowed.add(subj.id);
        return;
      }
      if (
        subj.instructorName &&
        currentUser?.name &&
        subj.instructorName.trim().toLowerCase() ===
          currentUser.name.trim().toLowerCase()
      ) {
        allowed.add(subj.id);
        return;
      }
      // Also check if teacher owns a Backpack course linked to this subject
      const orgIds = new Set([activeOrg.id, activeOrg.ownerId].filter(Boolean));
      const taughtCourse = courses.some(
        (c) =>
          (c.id === subj.linkedCourseId ||
            (orgIds.has(c.orgId) &&
              (c.basicSubjectName || "").toLowerCase() === subj.name.toLowerCase())) &&
          (c.instructorId === myUid ||
            (currentUser?.name &&
              (c.instructor || c.instructorName || "").toLowerCase() ===
                currentUser.name.toLowerCase())),
      );
      if (taughtCourse) {
        allowed.add(subj.id);
      }
    });
    // If no subjects have explicit teacher assignments yet, allow school teachers to edit
    // while keeping principal-only design/publish strictly gated.
    if (allowed.size === 0 && !activeSubjects.some((s) => s.teacherUserId || s.teacherEmail)) {
      activeSubjects.forEach((s) => allowed.add(s.id));
    }
    return allowed;
  }, [
    userSchoolRole.isPrincipalOrAdmin,
    userSchoolRole.isTeacher,
    activeSubjects,
    activeOrg,
    activeClass,
    myUid,
    myEmail,
    currentUser?.name,
    courses,
  ]);

  const activeSubject = useMemo(() => {
    if (activeSubjects.length === 0) return null;
    return (
      activeSubjects.find((s) => s.id === selectedSubjectId) ||
      activeSubjects.find((s) => editableSubjectIds.has(s.id)) ||
      activeSubjects[0]
    );
  }, [activeSubjects, selectedSubjectId, editableSubjectIds]);

  // Scalable per-arm result document state loaded from `/backpack/{orgOwnerId}/basicTermResults/{docId}`
  const [armDoc, setArmDoc] = useState<BasicTermArmResultDoc | null>(null);
  const [loadingArmDoc, setLoadingArmDoc] = useState(false);
  const [savingCloud, setSavingCloud] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "info" | "error";
    text: string;
  } | null>(null);

  const showToast = (text: string, type: "success" | "info" | "error" = "success") => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  useEffect(() => {
    if (
      !activeOrg ||
      !orgOwnerId ||
      !activeSession ||
      !activeTerm ||
      !activeClass ||
      !activeArm ||
      !config
    ) {
      return;
    }
    let cancelled = false;
    const run = async () => {
      setLoadingArmDoc(true);
      try {
        const loaded = await loadArmTermResultDoc({
          orgId: activeOrg.id,
          orgOwnerId,
          sessionId: activeSession.id,
          termId: activeTerm.id,
          classId: activeClass.id,
          armId: activeArm.id,
          config,
          schoolName: config.reportCardConfig?.schoolName || activeOrg.name,
          sessionName: activeSession.name,
          termName: activeTerm.name,
          className: activeClass.name,
          armName: activeArm.name,
        });
        if (!cancelled) {
          setArmDoc(loaded);
          setDirty(false);
        }
      } finally {
        if (!cancelled) setLoadingArmDoc(false);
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
    activeTerm,
    activeClass,
    activeArm,
    config,
  ]);

  // Load all org arm result docs for cross-arm Class-wide ranking, Annual Broadsheet, and Student Session->Term history
  useEffect(() => {
    if (!orgOwnerId) return;
    let cancelled = false;
    const run = async () => {
      const docs = await loadAllOrgArmResultDocs(orgOwnerId);
      if (!cancelled) setAllOrgDocs(docs);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [orgOwnerId, armDoc?.updatedAt]);

  const currentDocId =
    activeSession && activeTerm && activeClass && activeArm
      ? buildArmResultDocId(
          activeSession.id,
          activeTerm.id,
          activeClass.id,
          activeArm.id,
        )
      : "";

  const activeRecords = useMemo(() => armDoc?.records || [], [armDoc]);
  const activeWorkflow = useMemo(
    () =>
      armDoc?.workflow ||
      createDefaultArmWorkflow(
        activeSession?.id || "",
        activeTerm?.id || "",
        activeClass?.id || "",
        activeArm?.id || "",
        config?.requireFeeClearanceDefault,
      ),
    [
      armDoc?.workflow,
      activeSession?.id,
      activeTerm?.id,
      activeClass?.id,
      activeArm?.id,
      config?.requireFeeClearanceDefault,
    ],
  );

  // Class-wide students & records across ALL arms of the active class for Class-wide Position & Average
  const classWideStudents = useMemo(
    () => (activeClass?.arms || []).flatMap((a) => a.students || []),
    [activeClass],
  );
  const classWideRecords = useMemo(() => {
    if (!activeSession || !activeTerm || !activeClass) return activeRecords;
    const recs: BasicStudentTermRecord[] = [];
    allOrgDocs.forEach((doc) => {
      if (
        doc.sessionId === activeSession.id &&
        doc.termId === activeTerm.id &&
        doc.classId === activeClass.id
      ) {
        recs.push(...(doc.records || []));
      }
    });
    return recs.length > 0 ? recs : activeRecords;
  }, [allOrgDocs, activeSession, activeTerm, activeClass, activeRecords]);

  // All records across ALL terms in the active session (for Previous Terms weight sync & True Cumulative Annual Broadsheet)
  const sessionAllRecords = useMemo(() => {
    if (!activeSession || !activeClass) return activeRecords;
    const map = new Map<string, BasicStudentTermRecord>();
    (config?.termRecords || []).forEach((r) => {
      if (r.sessionId === activeSession.id && r.classId === activeClass.id) {
        map.set(r.id || `${r.termId}_${r.studentId}`, r);
      }
    });
    allOrgDocs.forEach((doc) => {
      if (doc.sessionId === activeSession.id && doc.classId === activeClass.id) {
        (doc.records || []).forEach((r) => {
          map.set(r.id || `${r.termId}_${r.studentId}`, r);
        });
      }
    });
    activeRecords.forEach((r) => {
      map.set(r.id || `${r.termId}_${r.studentId}`, r);
    });
    return Array.from(map.values());
  }, [allOrgDocs, activeSession, activeClass, activeRecords, config?.termRecords]);

  const previousSessionRecords = useMemo(
    () =>
      sessionAllRecords.filter((r) => !activeTerm || r.termId !== activeTerm.id),
    [sessionAllRecords, activeTerm],
  );

  const broadsheet = useMemo(() => {
    if (!config) return null;
    const hasMultiArms = (activeClass?.arms?.length || 0) > 1;
    return computeFlexibleBroadsheet({
      students: activeStudents,
      subjects: activeSubjects,
      records: activeRecords,
      config,
      classWideStudents: hasMultiArms ? classWideStudents : undefined,
      classWideRecords: hasMultiArms ? classWideRecords : undefined,
    });
  }, [
    activeStudents,
    activeSubjects,
    activeRecords,
    config,
    activeClass?.arms?.length,
    classWideStudents,
    classWideRecords,
  ]);

  // True Cumulative Annual Broadsheet across all terms in the active session
  const annualBroadsheet = useMemo(() => {
    if (!config || !activeSession || !activeClass || !activeArm) return null;
    return computeAnnualCumulativeBroadsheet({
      students: activeStudents,
      subjects: activeSubjects,
      sessionId: activeSession.id,
      terms: activeSession.terms || [],
      classId: activeClass.id,
      armId: activeArm.id,
      sessionRecords: sessionAllRecords,
      config,
    });
  }, [
    config,
    activeSession,
    activeClass,
    activeArm,
    activeStudents,
    activeSubjects,
    sessionAllRecords,
  ]);

  const annualByStudentId = useMemo(() => {
    const map: Record<
      string,
      NonNullable<typeof annualBroadsheet>["rows"][number]
    > = {};
    (annualBroadsheet?.rows || []).forEach((r) => {
      map[r.student.id] = r;
    });
    return map;
  }, [annualBroadsheet]);

  const isFinalTerm = useMemo(() => {
    const terms = [...(activeSession?.terms || [])].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0),
    );
    if (terms.length === 0 || !activeTerm) return false;
    return terms[terms.length - 1].id === activeTerm.id;
  }, [activeSession, activeTerm]);

  // Dedicated Student / Parent Published Report Cards grouped by Session -> Term
  const studentPublishedCardsBySession = useMemo(() => {
    if (!userSchoolRole.isStudent || !config) return [];
    const matchedStudentIds = new Set<string>([myUid]);
    (config.classes || []).forEach((c) =>
      (c.arms || []).forEach((a) =>
        (a.students || []).forEach((s) => {
          if (
            s.id === myUid ||
            (myEmail && (s.email || "").toLowerCase() === myEmail)
          ) {
            matchedStudentIds.add(s.id);
          }
        }),
      ),
    );

    const publishedDocs = allOrgDocs.filter((doc) => {
      if (doc.workflow?.armStatus !== "approved_published") return false;
      const inDocRecords = (doc.records || []).some((r) =>
        matchedStudentIds.has(r.studentId),
      );
      const cls = config.classes.find((c) => c.id === doc.classId);
      const arm = cls?.arms.find((a) => a.id === doc.armId);
      const inArmRoster = (arm?.students || []).some((s) =>
        matchedStudentIds.has(s.id),
      );
      return inDocRecords || inArmRoster;
    });

    const bySession = new Map<
      string,
      {
        sessionId: string;
        sessionName: string;
        items: BasicTermArmResultDoc[];
      }
    >();
    publishedDocs.forEach((doc) => {
      const ses = config.sessions.find((s) => s.id === doc.sessionId);
      const group = bySession.get(doc.sessionId) || {
        sessionId: doc.sessionId,
        sessionName: ses?.name || doc.sessionName || "Academic Session",
        items: [],
      };
      group.items.push(doc);
      bySession.set(doc.sessionId, group);
    });
    return Array.from(bySession.values());
  }, [userSchoolRole.isStudent, config, allOrgDocs, myUid, myEmail]);

  const mode: BasicGradingMode = config
    ? getGradingMode(config)
    : "numeric_components";
  const modeMeta = getGradingModeMeta(mode);
  const components = getResolvedAssessmentComponents(config, activeSubject);
  const rubricLevels = getResolvedRubricLevels(config);
  const rcConfig: BasicReportCardConfig = useMemo(
    () =>
      config?.reportCardConfig || {
        enabled: true,
        reportTitle: "TERMLY ACADEMIC REPORT CARD",
        broadsheetTitle: "CLASS ARM MASTER BROADSHEET",
        schoolName: activeOrg?.name || "",
        themeColor: "#0078d4",
        textColor: "#0f172a",
        layout: "modern",
        showClassPosition: true,
        showAffectiveDomains: true,
        showAttendanceSummary: true,
        showGradingKey: true,
        showClassStats: true,
        showQrVerification: true,
        broadsheetPaperSize: "a4",
        affectiveTraits: [
          "Punctuality",
          "Neatness",
          "Politeness",
          "Honesty",
          "Cooperation",
          "Attentiveness",
        ],
      },
    [config?.reportCardConfig, activeOrg?.name],
  );

  // Active student for Report Card preview (students locked strictly to themselves)
  const activeStudentRow = useMemo(() => {
    if (!broadsheet || broadsheet.rows.length === 0) return null;
    if (userSchoolRole.isStudent) {
      return (
        broadsheet.rows.find(
          (r) =>
            r.student.id === myUid ||
            (myEmail && (r.student.email || "").toLowerCase() === myEmail),
        ) || null
      );
    }
    return (
      broadsheet.rows.find((r) => r.student.id === selectedStudentId) ||
      broadsheet.rows[0]
    );
  }, [broadsheet, userSchoolRole.isStudent, myUid, myEmail, selectedStudentId]);

  const activeStudentFeeStatus = useMemo(() => {
    if (!activeStudentRow || !activeOrg) {
      return { cleared: true, reason: "" };
    }
    return resolveStudentFeeClearance({
      student: activeStudentRow.student,
      workflow: activeWorkflow,
      org: activeOrg,
      courses,
      enrollmentRequests,
    });
  }, [activeStudentRow, activeWorkflow, activeOrg, courses, enrollmentRequests]);

  // Helper: persist structural config cleanly WITHOUT bloating `organization.basicEducationConfig.termRecords`
  const persistOrgConfig = async (nextConfig: BasicEducationConfig) => {
    if (
      !activeOrg ||
      !isBasicEducationOrg(activeOrg) ||
      !userSchoolRole.isPrincipalOrAdmin
    ) {
      return;
    }
    const compactConfig: BasicEducationConfig = {
      ...nextConfig,
      // Keep legacy termRecords slim — all new/edited results live in `/backpack/{orgOwnerId}/basicTermResults`
      termRecords: [],
      updatedAt: new Date().toISOString(),
    };
    await updateOrganization(activeOrg.id, {
      basicEducationConfig: compactConfig,
    });
  };

  // Helper: mutate armDoc in state
  const mutateArmDoc = (
    updater: (prev: BasicTermArmResultDoc) => BasicTermArmResultDoc,
  ) => {
    setArmDoc((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setDirty(true);
      return next;
    });
  };

  const upsertStudentRecord = (
    student: BasicArmStudent,
    patchFn: (rec: BasicStudentTermRecord) => BasicStudentTermRecord,
  ) => {
    if (!activeSession || !activeTerm || !activeClass || !activeArm) return;
    mutateArmDoc((prev) => {
      const idx = prev.records.findIndex((r) => r.studentId === student.id);
      const base: BasicStudentTermRecord =
        idx >= 0
          ? prev.records[idx]
          : {
              id: `${activeSession.id}_${activeTerm.id}_${activeClass.id}_${activeArm.id}_${student.id}`,
              sessionId: activeSession.id,
              termId: activeTerm.id,
              classId: activeClass.id,
              armId: activeArm.id,
              studentId: student.id,
              studentName: student.name,
              subjectScores: {},
              affectiveRatings: {},
              updatedAt: new Date().toISOString(),
            };
      const updated = {
        ...patchFn(base),
        studentName: student.name,
        updatedAt: new Date().toISOString(),
      };
      const nextRecs = [...prev.records];
      if (idx >= 0) nextRecs[idx] = updated;
      else nextRecs.push(updated);
      return { ...prev, records: nextRecs };
    });
  };

  const updateSubjectScoreEntry = (
    student: BasicArmStudent,
    subjectId: string,
    patch: Partial<BasicSubjectScoreEntry>,
  ) => {
    upsertStudentRecord(student, (rec) => {
      const prevEntry = rec.subjectScores?.[subjectId] || {};
      return {
        ...rec,
        subjectScores: {
          ...(rec.subjectScores || {}),
          [subjectId]: {
            ...prevEntry,
            ...patch,
          },
        },
      };
    });
  };

  const handleSaveArmDocToCloud = async (
    overrideDoc?: BasicTermArmResultDoc,
    successMessage?: string,
  ) => {
    const docToSave = overrideDoc || armDoc;
    if (!docToSave) return;
    setSavingCloud(true);
    try {
      const saved = await saveArmTermResultDoc({
        ...docToSave,
        schoolName: rcConfig.schoolName || activeOrg?.name || "",
        sessionName: activeSession?.name || "",
        termName: activeTerm?.name || "",
        className: activeClass?.name || "",
        armName: activeArm?.name || "",
        gradingMode: mode,
      });
      setArmDoc(saved);
      setDirty(false);
      showToast(
        successMessage ||
          "Class arm results saved to scalable cloud storage.",
        "success",
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to save results.",
        "error",
      );
    } finally {
      setSavingCloud(false);
    }
  };

  // Auto-sync from Backpack Assessments & Live/Campus Attendance
  const handleAutoSyncFromBackpack = async (onlyCurrentSubject: boolean) => {
    if (
      !activeOrg ||
      !activeSession ||
      !activeTerm ||
      !activeClass ||
      !activeArm ||
      !config ||
      !armDoc
    ) {
      return;
    }

    const syncResult = syncScoresAndAttendanceFromBackpack({
      org: activeOrg,
      sessionId: activeSession.id,
      termId: activeTerm.id,
      classLevel: activeClass,
      arm: activeArm,
      subjects: activeSubjects,
      existingRecords: armDoc.records,
      courses,
      assessments,
      submissions,
      attendanceRecords,
      config,
      onlySubjectId: onlyCurrentSubject ? activeSubject?.id : undefined,
      previousSessionRecords,
    });

    const nextDoc: BasicTermArmResultDoc = {
      ...armDoc,
      records: syncResult.nextRecords,
    };
    setArmDoc(nextDoc);
    setDirty(true);

    if (
      syncResult.syncedScoreCellsCount === 0 &&
      syncResult.syncedAttendanceCount === 0
    ) {
      showToast(
        syncResult.matchedCourseCount === 0
          ? "No linked Backpack courses found for this class/subject yet. Link a course in Roster & Subjects or grade assessments first."
          : "Matched courses found, but no graded student submissions or attendance logs exist yet.",
        "info",
      );
      return;
    }

    await handleSaveArmDocToCloud(
      nextDoc,
      `Synced ${syncResult.syncedScoreCellsCount} subject score entries and ${syncResult.syncedAttendanceCount} attendance summaries from Backpack.`,
    );
  };

  // 4-Stage Approval Workflow Transitions
  const handleSubmitSubjectForReview = async () => {
    if (!armDoc || !activeSubject || !currentUser) return;
    const nextStatuses = {
      ...(armDoc.workflow.subjectStatuses || {}),
      [activeSubject.id]: {
        status: "submitted" as const,
        submittedBy: currentUser.name || currentUser.email,
        submittedByUserId: currentUser.id,
        submittedAt: new Date().toISOString(),
      },
    };
    const nextStatus =
      armDoc.workflow.armStatus === "draft"
        ? "submitted_by_teacher"
        : armDoc.workflow.armStatus;
    const nextDoc: BasicTermArmResultDoc = {
      ...armDoc,
      workflow: {
        ...armDoc.workflow,
        armStatus: nextStatus,
        subjectStatuses: nextStatuses,
      },
    };
    await handleSaveArmDocToCloud(
      nextDoc,
      `Submitted ${activeSubject.name} scores for Form Teacher review.`,
    );
  };

  const handleFormTeacherMarkReviewed = async () => {
    if (!armDoc || !currentUser) return;
    const nextDoc: BasicTermArmResultDoc = {
      ...armDoc,
      workflow: {
        ...armDoc.workflow,
        armStatus: "reviewed_by_form_teacher",
        formTeacherReviewedBy: currentUser.name || currentUser.email,
        formTeacherReviewedAt: new Date().toISOString(),
      },
    };
    await handleSaveArmDocToCloud(
      nextDoc,
      "Arm reviewed by Class / Form Teacher and forwarded to Principal.",
    );
  };

  const handlePrincipalTogglePublish = async (publish: boolean) => {
    if (!armDoc || !currentUser) return;
    const nextDoc: BasicTermArmResultDoc = {
      ...armDoc,
      workflow: {
        ...armDoc.workflow,
        armStatus: publish ? "approved_published" : "reviewed_by_form_teacher",
        principalApprovedBy: publish
          ? currentUser.name || currentUser.email
          : armDoc.workflow.principalApprovedBy,
        principalApprovedAt: publish
          ? new Date().toISOString()
          : armDoc.workflow.principalApprovedAt,
        publishedAt: publish ? new Date().toISOString() : undefined,
      },
    };
    await handleSaveArmDocToCloud(
      nextDoc,
      publish
        ? "Results approved & published! Fee-cleared students can now view & verify their Report Cards."
        : "Results unpublished and returned to Form Teacher Review.",
    );
  };

  const handleToggleFeeClearanceLock = async (requireLock: boolean) => {
    if (!armDoc) return;
    const nextDoc: BasicTermArmResultDoc = {
      ...armDoc,
      workflow: {
        ...armDoc.workflow,
        requireFeeClearance: requireLock,
      },
    };
    await handleSaveArmDocToCloud(
      nextDoc,
      requireLock
        ? "Fee-Clearance Lock enabled — unpaid students cannot view Report Cards until cleared."
        : "Fee-Clearance Lock disabled for this arm.",
    );
  };

  const handleToggleStudentFeeClearance = async (
    studentId: string,
    cleared: boolean,
  ) => {
    if (!armDoc) return;
    const nextDoc: BasicTermArmResultDoc = {
      ...armDoc,
      workflow: {
        ...armDoc.workflow,
        feeClearedStudentIds: {
          ...(armDoc.workflow.feeClearedStudentIds || {}),
          [studentId]: cleared,
        },
      },
    };
    setArmDoc(nextDoc);
    await handleSaveArmDocToCloud(
      nextDoc,
      cleared ? "Student cleared for Report Card access." : "Student Report Card held pending tuition.",
    );
  };

  // Roster & Subject Management state
  const [newStuName, setNewStuName] = useState("");
  const [newStuEmail, setNewStuEmail] = useState("");
  const [newStuAdmNo, setNewStuAdmNo] = useState("");
  const [newStuGender, setNewStuGender] = useState<"M" | "F" | "">("");
  const [newStuTrack, setNewStuTrack] = useState<string>("General");
  const [newStuGuardianName, setNewStuGuardianName] = useState("");
  const [newStuGuardianPhone, setNewStuGuardianPhone] = useState("");

  const [newSubjName, setNewSubjName] = useState("");
  const [newSubjCode, setNewSubjCode] = useState("");
  const [newSubjElective, setNewSubjElective] = useState(false);
  const [newSubjTrack, setNewSubjTrack] = useState("");
  const [newSubjCoef, setNewSubjCoef] = useState(1);

  const orgCourses = useMemo(() => {
    if (!activeOrg) return [];
    const orgIds = new Set([activeOrg.id, activeOrg.ownerId].filter(Boolean));
    return courses.filter((c) => orgIds.has(c.orgId));
  }, [courses, activeOrg]);

  const orgTeachers = useMemo(() => {
    if (!activeOrg) return [];
    const orgIds = new Set([activeOrg.id, activeOrg.ownerId].filter(Boolean));
    return orgMembers.filter(
      (m) =>
        orgIds.has(m.orgId) &&
        m.status !== "removed" &&
        (m.role === "instructor" ||
          m.role === "org_admin" ||
          m.role === "admin" ||
          m.isOrgAdmin),
    );
  }, [orgMembers, activeOrg]);

  const handleAddStudentToArm = async () => {
    if (!config || !activeClass || !activeArm || !newStuName.trim()) return;
    const created: BasicArmStudent = {
      id: `bstu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: newStuName.trim(),
      email: newStuEmail.trim() || undefined,
      admissionNo: newStuAdmNo.trim() || undefined,
      gender: newStuGender || undefined,
      track: newStuTrack || "General",
      guardianName: newStuGuardianName.trim() || undefined,
      guardianPhone: newStuGuardianPhone.trim() || undefined,
    };
    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : {
              ...c,
              arms: c.arms.map((a) =>
                a.id !== activeArm.id
                  ? a
                  : { ...a, students: [...(a.students || []), created] },
              ),
            },
      ),
    };
    await persistOrgConfig(nextConfig);
    setNewStuName("");
    setNewStuEmail("");
    setNewStuAdmNo("");
    setNewStuGuardianName("");
    setNewStuGuardianPhone("");
    showToast(`Added ${created.name} to ${activeClass.name} ${activeArm.name}.`);
  };

  const handleImportEnrolledStudentsToArm = async () => {
    if (!config || !activeOrg || !activeClass || !activeArm) return;
    const classCourses = orgCourses.filter(
      (c) =>
        (c.basicClassName || "").toLowerCase() ===
          activeClass.name.toLowerCase() ||
        c.title.toLowerCase().includes(activeClass.name.toLowerCase()),
    );
    const courseIds = new Set(
      (classCourses.length > 0 ? classCourses : orgCourses).map((c) => c.id),
    );
    const approvedReqs = enrollmentRequests.filter((r) => {
      if (r.status !== "approved") return false;
      const matchesClassCourse = courseIds.has(r.courseId);
      const matchesBasicClass =
        (r.basicClassId && r.basicClassId === activeClass.id) ||
        (r.basicClassName &&
          r.basicClassName.toLowerCase() === activeClass.name.toLowerCase());
      if (!matchesClassCourse && !matchesBasicClass) return false;
      // Skip students explicitly assigned to a DIFFERENT arm of this class
      if (r.basicArmId && r.basicArmId !== activeArm.id) return false;
      if (
        !r.basicArmId &&
        r.basicArmName &&
        r.basicArmName.toLowerCase() !== activeArm.name.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
    // Exclude students already placed in ANY arm of activeClass so each student belongs to one arm only
    const classStudents = (activeClass.arms || []).flatMap((a) => a.students || []);
    const existingEmails = new Set(
      classStudents.map((s) => (s.email || "").toLowerCase()).filter(Boolean),
    );
    const existingIds = new Set(classStudents.map((s) => s.id));
    const additions: BasicArmStudent[] = [];

    approvedReqs.forEach((req) => {
      const em = (req.userEmail || "").toLowerCase();
      if (existingIds.has(req.userId) || (em && existingEmails.has(em))) return;
      existingIds.add(req.userId);
      if (em) existingEmails.add(em);
      additions.push({
        id: req.userId,
        name: req.userName || req.userEmail || "Student",
        email: req.userEmail,
        track: activeArm.track || "General",
        feeCleared:
          req.paymentStatus === "paid" || req.feeWaived || req.isSponsored,
      });
    });

    if (additions.length === 0) {
      showToast("All unassigned approved Backpack enrolments for this class are already placed in an arm.", "info");
      return;
    }

    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : {
              ...c,
              arms: c.arms.map((a) =>
                a.id !== activeArm.id
                  ? a
                  : { ...a, students: [...(a.students || []), ...additions] },
              ),
            },
      ),
    };
    await persistOrgConfig(nextConfig);
    showToast(`Imported ${additions.length} students from Backpack enrolments.`);
  };

  const handleUpdateArmStudent = async (
    studentId: string,
    patch: Partial<BasicArmStudent>,
  ) => {
    if (!config || !activeClass || !activeArm) return;
    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : {
              ...c,
              arms: c.arms.map((a) =>
                a.id !== activeArm.id
                  ? a
                  : {
                      ...a,
                      students: a.students.map((s) =>
                        s.id === studentId ? { ...s, ...patch } : s,
                      ),
                    },
              ),
            },
      ),
    };
    await persistOrgConfig(nextConfig);
  };

  const handleToggleStudentElective = async (
    student: BasicArmStudent,
    subjectId: string,
  ) => {
    const currentlyEnrolled = isStudentEnrolledInSubject(student, {
      id: subjectId,
      name: "",
      isElective: true,
    });
    const baseIds = Array.isArray(student.enrolledSubjectIds)
      ? [...student.enrolledSubjectIds]
      : activeSubjects
          .filter((s) => isStudentEnrolledInSubject(student, s))
          .map((s) => s.id);

    const nextIds = currentlyEnrolled
      ? baseIds.filter((id) => id !== subjectId)
      : Array.from(new Set([...baseIds, subjectId]));

    await handleUpdateArmStudent(student.id, { enrolledSubjectIds: nextIds });
  };

  const handleRemoveStudentFromArm = async (studentId: string) => {
    if (!config || !activeClass || !activeArm) return;
    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : {
              ...c,
              arms: c.arms.map((a) =>
                a.id !== activeArm.id
                  ? a
                  : {
                      ...a,
                      students: a.students.filter((s) => s.id !== studentId),
                    },
              ),
            },
      ),
    };
    await persistOrgConfig(nextConfig);
  };

  const handleAddSubjectToClass = async () => {
    if (!config || !activeClass || !newSubjName.trim()) return;
    const created: BasicClassSubject = {
      id: `bsubj_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: newSubjName.trim(),
      code:
        newSubjCode.trim().toUpperCase() ||
        newSubjName.trim().slice(0, 4).toUpperCase(),
      isElective: newSubjElective,
      track: newSubjTrack.trim() || undefined,
      coefficient: Math.max(1, Number(newSubjCoef) || 1),
    };
    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : { ...c, subjects: [...(c.subjects || []), created] },
      ),
    };
    await persistOrgConfig(nextConfig);
    setNewSubjName("");
    setNewSubjCode("");
    setNewSubjElective(false);
    setNewSubjTrack("");
    setNewSubjCoef(1);
    showToast(`Added ${created.name} to ${activeClass.name}.`);
  };

  const handleUpdateSubject = async (
    subjectId: string,
    patch: Partial<BasicClassSubject>,
  ) => {
    if (!config || !activeClass) return;
    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : {
              ...c,
              subjects: c.subjects.map((s) =>
                s.id === subjectId ? { ...s, ...patch } : s,
              ),
            },
      ),
    };
    await persistOrgConfig(nextConfig);
  };

  const handleDeleteSubject = async (subjectId: string) => {
    if (!config || !activeClass) return;
    const nextConfig: BasicEducationConfig = {
      ...config,
      classes: config.classes.map((c) =>
        c.id !== activeClass.id
          ? c
          : { ...c, subjects: c.subjects.filter((s) => s.id !== subjectId) },
      ),
    };
    await persistOrgConfig(nextConfig);
  };

  // Global Grading Mode & Components Handlers (Principal Only)
  const handleChangeGradingMode = async (nextMode: BasicGradingMode) => {
    if (!config) return;
    const nextRubric =
      nextMode === "standards_based"
        ? DEFAULT_STANDARDS_LEVELS
        : nextMode === "narrative_milestone"
          ? DEFAULT_MILESTONE_LEVELS
          : nextMode === "rubric_competency"
            ? DEFAULT_RUBRIC_COMPETENCY_LEVELS
            : config.rubricLevels;

    const nextConfig: BasicEducationConfig = {
      ...config,
      gradingMode: nextMode,
      rubricLevels: nextRubric,
      reportCardConfig: {
        ...rcConfig,
        showClassPosition:
          nextMode === "narrative_milestone" ||
          nextMode === "rubric_competency" ||
          nextMode === "standards_based"
            ? false
            : rcConfig.showClassPosition,
      },
    };
    await persistOrgConfig(nextConfig);
    showToast(
      `Grading system updated to ${getGradingModeMeta(nextMode).shortLabel}.`,
    );
  };

  const handleSaveComponents = async (
    nextComponents: BasicAssessmentComponent[],
  ) => {
    if (!config) return;
    await persistOrgConfig({
      ...config,
      assessmentComponents: nextComponents,
    });
    showToast("Assessment components updated.");
  };

  const handleUpdateRcConfig = async (
    patch: Partial<BasicReportCardConfig>,
  ) => {
    if (!config) return;
    await persistOrgConfig({
      ...config,
      reportCardConfig: {
        ...rcConfig,
        ...patch,
      },
    });
  };

  const handleAssetUpload = async (
    file: File | undefined,
    field:
      | "logoUrl"
      | "principalSignatureUrl"
      | "formTeacherSignatureUrl"
      | "authorizedSealUrl",
  ) => {
    if (!file) return;
    try {
      const url = await uploadFile(file);
      await handleUpdateRcConfig({ [field]: url });
      showToast("Uploaded image to report card template.");
    } catch {
      showToast("Failed to upload image.", "error");
    }
  };

  const handleStudentPhotoUpload = async (
    studentId: string,
    file: File | undefined,
  ) => {
    if (!file) return;
    try {
      const url = await uploadFile(file);
      await handleUpdateArmStudent(studentId, { passportPhotoUrl: url });
      showToast("Uploaded student passport photo.");
    } catch {
      showToast("Failed to upload student photo.", "error");
    }
  };

  // Excel / CSV Subject Score Sheet Download & Upload
  const handleDownloadSubjectTemplate = (format: "xlsx" | "csv") => {
    if (!activeClass || !activeArm || !activeSubject || !activeSession || !activeTerm) {
      return;
    }
    const enrolled = activeStudents.filter((s) =>
      isStudentEnrolledInSubject(s, activeSubject),
    );
    downloadSubjectScoreTemplate({
      format,
      className: activeClass.name,
      armName: activeArm.name,
      subject: activeSubject,
      sessionName: activeSession.name,
      termName: activeTerm.name,
      mode,
      components,
      students: enrolled,
      existingRecords: activeRecords,
    });
  };

  const handleUploadSubjectScores = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeSubject || !armDoc || !canEditCurrentSubject) return;
    setImportingSheet(true);
    try {
      const enrolled = activeStudents.filter((s) =>
        isStudentEnrolledInSubject(s, activeSubject),
      );
      const parsed = await parseSubjectScoreUpload({
        file,
        mode,
        components,
        students: enrolled,
      });
      if (parsed.matchedRows === 0) {
        showToast(
          "No student rows matched this arm. Download the Excel/CSV template first so StudentID/Name match.",
          "error",
        );
        return;
      }
      enrolled.forEach((stu) => {
        const patch = parsed.entriesByStudentId[stu.id];
        if (!patch) return;
        updateSubjectScoreEntry(stu, activeSubject.id, patch);
      });
      showToast(
        `Imported ${parsed.matchedRows} student scores for ${activeSubject.name} from ${file.name}. Click Save Changes to persist.`,
        "success",
      );
    } catch {
      showToast("Could not parse that Excel/CSV file.", "error");
    } finally {
      setImportingSheet(false);
    }
  };

  // Customizable Score-Band Auto-Comment Templates
  const autoCommentBands: BasicAutoCommentBand[] = useMemo(
    () =>
      rcConfig.autoCommentTemplates?.length
        ? rcConfig.autoCommentTemplates
        : DEFAULT_AUTO_COMMENT_BANDS,
    [rcConfig.autoCommentTemplates],
  );

  const handleAutoFillRemarksForStudent = (
    row: NonNullable<typeof broadsheet>["rows"][number],
  ) => {
    const band = matchAutoCommentBand(row.averagePercent, rcConfig);
    if (!band) return;
    upsertStudentRecord(row.student, (r) => ({
      ...r,
      teacherRemark: band.teacherComment,
      principalRemark: userSchoolRole.isPrincipalOrAdmin
        ? band.principalComment
        : r.principalRemark,
    }));
    showToast(
      `Auto-filled remarks for ${row.student.name} (${band.minScore}–${band.maxScore}% band).`,
    );
  };

  const handleAutoFillAllArmRemarks = () => {
    if (!broadsheet) return;
    let count = 0;
    broadsheet.rows.forEach((row) => {
      if (row.gradedSubjectsCount === 0) return;
      const band = matchAutoCommentBand(row.averagePercent, rcConfig);
      if (!band) return;
      count += 1;
      upsertStudentRecord(row.student, (r) => ({
        ...r,
        teacherRemark: band.teacherComment,
        principalRemark: userSchoolRole.isPrincipalOrAdmin
          ? band.principalComment
          : r.principalRemark,
      }));
    });
    showToast(
      count > 0
        ? `Auto-filled remarks for ${count} students by score band. Click Save Changes to persist.`
        : "No graded students found to auto-fill remarks yet.",
      count > 0 ? "success" : "info",
    );
  };

  // PDF & ZIP Export refs & handlers
  const singleSheetRef = useRef<HTMLDivElement>(null);
  const batchContainerRef = useRef<HTMLDivElement>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [paperSize, setPaperSize] = useState<"a4" | "a3">(
    rcConfig.broadsheetPaperSize || "a4",
  );

  const handleDownloadSingleReportCard = async () => {
    if (!singleSheetRef.current || !activeStudentRow) return;
    setExportingPdf(true);
    try {
      const safeName = `${activeStudentRow.student.name}_${activeClass?.name}_${activeArm?.name}`
        .replace(/[^a-zA-Z0-9_-]/g, "_");
      await exportDomReportCardToPdf(
        singleSheetRef.current,
        `ReportCard_${safeName}.pdf`,
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadBatchReportCards = async () => {
    if (!batchContainerRef.current || !broadsheet || broadsheet.rows.length === 0) {
      return;
    }
    setExportingPdf(true);
    try {
      const nodes = Array.from(
        batchContainerRef.current.querySelectorAll<HTMLElement>(
          "[data-batch-rc-sheet='true']",
        ),
      );
      const safeClass = `${activeClass?.name}_${activeArm?.name}`.replace(
        /[^a-zA-Z0-9_-]/g,
        "_",
      );
      await exportBatchDomReportCardsToPdf(
        nodes,
        `All_ReportCards_${safeClass}.pdf`,
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadBatchReportCardsZip = async () => {
    if (!batchContainerRef.current || !broadsheet || broadsheet.rows.length === 0) {
      return;
    }
    setExportingPdf(true);
    try {
      const nodes = Array.from(
        batchContainerRef.current.querySelectorAll<HTMLElement>(
          "[data-batch-rc-sheet='true']",
        ),
      );
      const items = nodes.map((el, idx) => ({
        element: el,
        studentName: broadsheet.rows[idx]?.student.name || `Student_${idx + 1}`,
        admissionNo: broadsheet.rows[idx]?.student.admissionNo,
      }));
      const safeClass = `${activeClass?.name}_${activeArm?.name}_${activeTerm?.name || ""}`.replace(
        /[^a-zA-Z0-9_-]/g,
        "_",
      );
      await exportBatchDomReportCardsToZip(items, `ReportCards_${safeClass}.zip`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleOpenPromotionModal = async () => {
    if (orgOwnerId && activeSession?.id && config) {
      const recs = await loadSessionTermRecords(
        orgOwnerId,
        activeSession.id,
        config.termRecords || [],
      );
      setSessionRecordsForPromo(recs);
    }
    setPromotionModalOpen(true);
  };

  const handleApplyPromotion = async (
    nextConfig: BasicEducationConfig,
    info: PromotionCompletedInfo,
  ) => {
    await persistOrgConfig(nextConfig);
    if (info.targetClassId) setSelectedClassId(info.targetClassId);
    if (info.targetArmId) setSelectedArmId(info.targetArmId);
    if (info.nextSessionId) setSelectedSessionId(info.nextSessionId);
    if (info.nextTermId) setSelectedTermId(info.nextTermId);
    showToast(info.message, "success");
  };

  // Access restriction if user has no Basic Education schools
  if (!activeOrg || !config) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white font-heading">
            Basic Education Institutions Only
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            School Report Cards, Master Broadsheets, Class-Arm Rosters, and
            Class Promotion are exclusively available to Basic Education
            institution accounts and their enrolled students or staff.
          </p>
          <div className="pt-2">
            <Link
              to="/dashboard"
              className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition shadow-xs"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isPublished = activeWorkflow.armStatus === "approved_published";
  const canEditCurrentSubject =
    Boolean(activeSubject) &&
    editableSubjectIds.has(activeSubject!.id) &&
    (!isPublished || userSchoolRole.isPrincipalOrAdmin);
  const currentStepIdx = workflowStepIndex(activeWorkflow.armStatus);

  const submittedSubjectsCount = activeSubjects.filter(
    (s) => activeWorkflow.subjectStatuses?.[s.id]?.status === "submitted",
  ).length;

  const activeVerificationCode =
    activeStudentRow && orgOwnerId && currentDocId
      ? generateReportVerificationCode(
          orgOwnerId,
          currentDocId,
          activeStudentRow.student.id,
          activeWorkflow.verificationSalt || "bp",
        )
      : "";
  const activeVerificationUrl =
    activeStudentRow && orgOwnerId && currentDocId
      ? buildReportVerificationUrl({
          orgOwnerId,
          docId: currentDocId,
          studentId: activeStudentRow.student.id,
          salt: activeWorkflow.verificationSalt || "bp",
        })
      : "";

  const studentBlockedByUnpublished = userSchoolRole.isStudent && !isPublished;
  const studentBlockedByFees =
    userSchoolRole.isStudent && isPublished && !activeStudentFeeStatus.cleared;

  const availableTabs: Array<{
    id: HubTab;
    label: string;
    icon: React.ReactNode;
  }> = userSchoolRole.isStudent
    ? [
        {
          id: "report_cards",
          label: "My Report Card",
          icon: <FileText className="w-4 h-4" />,
        },
        {
          id: "telemetry",
          label: "Growth & Transcript",
          icon: <TrendingUp className="w-4 h-4" />,
        },
        {
          id: "certificates",
          label: "My Certificates",
          icon: <Award className="w-4 h-4" />,
        },
      ]
    : [
        {
          id: "scores",
          label: "Score Entry & Sync",
          icon: <BookOpen className="w-4 h-4" />,
        },
        {
          id: "broadsheet",
          label: "Arm Broadsheet",
          icon: <FileSpreadsheet className="w-4 h-4" />,
        },
        {
          id: "report_cards",
          label: "Report Cards",
          icon: <FileText className="w-4 h-4" />,
        },
        {
          id: "telemetry",
          label: "Growth & Telemetry",
          icon: <TrendingUp className="w-4 h-4" />,
        },
        {
          id: "certificates",
          label: "Certificate Builder",
          icon: <Award className="w-4 h-4" />,
        },
        ...(isFormTeacherForArm || userSchoolRole.isPrincipalOrAdmin
          ? [
              {
                id: "roster" as HubTab,
                label: "Roster, Electives & Fees",
                icon: <Users className="w-4 h-4" />,
              },
            ]
          : []),
        ...(userSchoolRole.isPrincipalOrAdmin
          ? [
              {
                id: "grading" as HubTab,
                label: "School Grading Setup",
                icon: <Sliders className="w-4 h-4" />,
              },
            ]
          : []),
      ];

  const effectiveTab: HubTab = availableTabs.some((t) => t.id === activeTab)
    ? activeTab
    : availableTabs[0].id;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-5 font-body">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[9990] max-w-md px-4 py-3 rounded-xl shadow-xl border text-xs font-bold flex items-center gap-2.5 ${
            toast.type === "error"
              ? "bg-rose-600 text-white border-rose-500"
              : toast.type === "info"
                ? "bg-slate-900 text-white border-slate-700"
                : "bg-emerald-600 text-white border-emerald-500"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top School Header & Context Bar */}
      <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0078d4] text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white font-heading">
                  School Report Cards &amp; Broadsheets
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]">
                  {userSchoolRole.isPrincipalOrAdmin
                    ? "Principal / Admin"
                    : isFormTeacherForArm
                      ? "Class / Form Teacher"
                      : userSchoolRole.isTeacher
                        ? "Subject Teacher"
                        : "Student View"}
                </span>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {modeMeta.shortLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeOrg.name} · Unified class-arm results combining all
                enrolled subjects, Backpack auto-sync, approval workflow, and
                official printable PDFs.
              </p>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {accessibleBasicOrgs.length > 1 && (
              <select
                value={activeOrg.id}
                onChange={(e) => {
                  setSelectedOrgId(e.target.value);
                  setSearchParams((prev) => {
                    prev.set("orgId", e.target.value);
                    return prev;
                  });
                }}
                className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
              >
                {accessibleBasicOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}

            {userSchoolRole.isTeacher && (
              <button
                type="button"
                onClick={() => handleSaveArmDocToCloud()}
                disabled={savingCloud || !dirty}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  dirty
                    ? "bg-[#0078d4] hover:bg-[#006cbd] text-white shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed"
                }`}
              >
                {savingCloud ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{savingCloud ? "Saving..." : dirty ? "Save Changes" : "Saved"}</span>
              </button>
            )}

            {userSchoolRole.isPrincipalOrAdmin && (
              <button
                type="button"
                onClick={handleOpenPromotionModal}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <GraduationCap className="w-4 h-4" />
                <span>Class Promotion</span>
              </button>
            )}
          </div>
        </div>

        {/* Session / Term / Class / Arm Context Selectors */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Academic Session
            </label>
            <select
              value={activeSession?.id || ""}
              onChange={(e) => {
                setSelectedSessionId(e.target.value);
                const s = config.sessions.find((x) => x.id === e.target.value);
                if (s?.terms?.[0]) setSelectedTermId(s.terms[0].id);
              }}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
            >
              {config.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Term / Grading Period
            </label>
            <select
              value={activeTerm?.id || ""}
              onChange={(e) => setSelectedTermId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
            >
              {(activeSession?.terms || []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Class Level
            </label>
            <select
              value={activeClass?.id || ""}
              disabled={userSchoolRole.isStudent && Boolean(studentHomePlacement)}
              onChange={(e) => {
                const nextClsId = e.target.value;
                setSelectedClassId(nextClsId);
                const c = config.classes.find((x) => x.id === nextClsId);
                setSelectedArmId(c?.arms?.[0]?.id || "");
                setSelectedSubjectId(c?.subjects?.[0]?.id || "");
              }}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white disabled:opacity-60"
            >
              {config.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.stage})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              Class Arm
            </label>
            <select
              value={activeArm?.id || ""}
              disabled={userSchoolRole.isStudent && Boolean(studentHomePlacement)}
              onChange={(e) => setSelectedArmId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white disabled:opacity-60"
            >
              {(activeClass?.arms || []).map((a) => (
                <option key={a.id} value={a.id}>
                  Arm {a.name} ({a.students.length} students)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Workspace 3: Dedicated Student / Parent Published Report Cards Organized by Session -> Term */}
        {userSchoolRole.isStudent && (
          <div className="p-3.5 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  My Published Report Cards (Organised by Session &rarr; Term)
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Only Principal-published terms appear below
              </span>
            </div>
            {studentPublishedCardsBySession.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                No published report cards are available for your account yet.
                Once the Principal approves and publishes a term, it will appear
                here immediately for official PDF download.
              </p>
            ) : (
              <div className="space-y-2">
                {studentPublishedCardsBySession.map((grp) => (
                  <div
                    key={grp.sessionId}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 min-w-[100px]">
                      {grp.sessionName}:
                    </span>
                    {grp.items.map((doc) => {
                      const isSelected =
                        activeSession?.id === doc.sessionId &&
                        activeTerm?.id === doc.termId &&
                        activeClass?.id === doc.classId &&
                        activeArm?.id === doc.armId;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => {
                            setSelectedSessionId(doc.sessionId);
                            setSelectedTermId(doc.termId);
                            setSelectedClassId(doc.classId);
                            setSelectedArmId(doc.armId);
                            setActiveTab("report_cards");
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                            isSelected
                              ? "bg-[#0078d4] text-white shadow-xs"
                              : "bg-white dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] text-slate-800 dark:text-slate-200 hover:border-[#0078d4]"
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>
                            {doc.termName || "Term"} ({doc.className}{" "}
                            {doc.armName})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4-Stage Approval Workflow & Publishing Gate Banner (Staff View) */}
        {userSchoolRole.isTeacher && (
          <div className="p-3.5 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {WORKFLOW_STEPS.map((step, idx) => {
                  const done = idx <= currentStepIdx;
                  return (
                    <span
                      key={step.key}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                        done
                          ? idx === 3
                            ? "bg-emerald-600 text-white"
                            : "bg-[#0078d4] text-white"
                          : "bg-white/80 dark:bg-[#0f2231] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {done && <CheckCircle2 className="w-3 h-3" />}
                      <span>{step.label}</span>
                    </span>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Subjects submitted: <strong>{submittedSubjectsCount}</strong> /{" "}
                <strong>{activeSubjects.length}</strong>
                {activeWorkflow.formTeacherReviewedBy && (
                  <> · Reviewed by {activeWorkflow.formTeacherReviewedBy}</>
                )}
                {activeWorkflow.principalApprovedBy && isPublished && (
                  <> · Published by {activeWorkflow.principalApprovedBy}</>
                )}
                {activeWorkflow.requireFeeClearance && (
                  <span className="ml-2 inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-bold">
                    <Lock className="w-3 h-3" /> Fee Clearance Active
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeSubject && canEditCurrentSubject && !isPublished && (
                <button
                  type="button"
                  onClick={handleSubmitSubjectForReview}
                  disabled={savingCloud}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#0f2231] border border-[#0078d4] text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#e2f0fb] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit {activeSubject.name}</span>
                </button>
              )}

              {isFormTeacherForArm &&
                activeWorkflow.armStatus !== "reviewed_by_form_teacher" &&
                !isPublished && (
                  <button
                    type="button"
                    onClick={handleFormTeacherMarkReviewed}
                    disabled={savingCloud}
                    className="px-3 py-1.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Form Teacher Verify</span>
                  </button>
                )}

              {userSchoolRole.isPrincipalOrAdmin && (
                <button
                  type="button"
                  onClick={() => handlePrincipalTogglePublish(!isPublished)}
                  disabled={savingCloud}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    isPublished
                      ? "bg-amber-600 hover:bg-amber-700 text-white"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                  }`}
                >
                  {isPublished ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Unpublish Results</span>
                    </>
                  ) : (
                    <>
                      <Award className="w-3.5 h-3.5" />
                      <span>Approve &amp; Publish</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Workspace Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer ${
                effectiveTab === tab.id
                  ? "bg-[#0078d4] text-white shadow-xs"
                  : "bg-slate-50 dark:bg-[#0a1824] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-[#0078d4]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Loading Indicator */}
      {loadingArmDoc && (
        <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-8 flex items-center justify-center gap-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-[#0078d4]" />
          <span>Loading class arm term results...</span>
        </div>
      )}

      {/* ================= TAB 1: SCORE ENTRY & BACKPACK AUTO-SYNC ================= */}
      {!loadingArmDoc && effectiveTab === "scores" && broadsheet && (
        <div className="space-y-4">
          {/* Subject Bar + 1-Click Backpack Sync */}
          <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Active Subject:
              </label>
              <select
                value={activeSubject?.id || ""}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
              >
                {activeSubjects.map((s) => {
                  const subStatus = activeWorkflow.subjectStatuses?.[s.id]?.status;
                  const canEdit = editableSubjectIds.has(s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.isElective ? " (Elective)" : ""}
                      {subStatus === "submitted" ? " ✓ Submitted" : ""}
                      {!canEdit ? " [Read-Only]" : ""}
                    </option>
                  );
                })}
              </select>

              {activeSubject && !canEditCurrentSubject && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                  {isPublished
                    ? "Published (Principal must unpublish to edit)"
                    : "Read-Only — assigned to another subject teacher"}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEditCurrentSubject && activeSubject && (
                <>
                  <button
                    type="button"
                    onClick={() => handleAutoSyncFromBackpack(true)}
                    disabled={savingCloud}
                    className="px-3 py-2 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#d0e7f9] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sync {activeSubject.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSubjectTemplate("xlsx")}
                    disabled={activeStudents.length === 0}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824] text-slate-700 dark:text-slate-200 hover:border-[#0078d4] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Download offline Excel template for this subject"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadSubjectTemplate("csv")}
                    disabled={activeStudents.length === 0}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824] text-slate-700 dark:text-slate-200 hover:border-[#0078d4] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    title="Download offline CSV template for this subject"
                  >
                    <span>CSV</span>
                  </button>
                  <input
                    ref={scoreUploadInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleUploadSubjectScores}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => scoreUploadInputRef.current?.click()}
                    disabled={importingSheet || activeStudents.length === 0}
                    className="px-2.5 py-2 rounded-xl border border-[#b8daf4] dark:border-[#254b68] bg-white dark:bg-[#0a1824] text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#f0f7fd] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {importingSheet ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Upload Sheet</span>
                  </button>
                </>
              )}

              {(userSchoolRole.isPrincipalOrAdmin || isFormTeacherForArm) &&
                !isPublished && (
                  <button
                    type="button"
                    onClick={() => handleAutoSyncFromBackpack(false)}
                    disabled={savingCloud}
                    className="px-3 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Auto-Sync All Arm Subjects &amp; Attendance</span>
                  </button>
                )}
            </div>
          </div>

          {/* Score Entry Grid — Dynamically Adapts to All 6 Global Grading Modes */}
          <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl overflow-hidden shadow-xs">
            {activeStudents.length === 0 || !activeSubject ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Add students in the <strong>Roster, Electives &amp; Fees</strong>{" "}
                tab and ensure subjects exist for {activeClass?.name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="text-left px-4 py-3 font-bold">#</th>
                      <th className="text-left px-4 py-3 font-bold">Student</th>

                      {mode === "numeric_components" && (
                        <>
                          {components.map((comp) => (
                            <th
                              key={comp.id}
                              className="text-center px-3 py-3 font-bold"
                            >
                              {comp.label}
                              <span className="block text-[10px] font-normal text-slate-400">
                                max {comp.maxScore}
                              </span>
                            </th>
                          ))}
                          <th className="text-center px-3 py-3 font-extrabold">
                            Total
                          </th>
                          <th className="text-center px-3 py-3 font-extrabold">
                            Grade
                          </th>
                        </>
                      )}

                      {mode === "out_of_20_weighted" && (
                        <>
                          <th className="text-center px-3 py-3 font-bold">
                            Score (0–20)
                          </th>
                          <th className="text-center px-3 py-3 font-bold">
                            Coef
                          </th>
                          <th className="text-center px-3 py-3 font-extrabold">
                            Weighted Pts
                          </th>
                          <th className="text-center px-3 py-3 font-bold">
                            Standing
                          </th>
                        </>
                      )}

                      {(mode === "rubric_competency" ||
                        mode === "standards_based") && (
                        <>
                          <th className="text-left px-3 py-3 font-bold">
                            Competency / Standard Rating
                          </th>
                          <th className="text-left px-3 py-3 font-bold">
                            Descriptor
                          </th>
                        </>
                      )}

                      {mode === "effort_attainment" && (
                        <>
                          <th className="text-center px-3 py-3 font-bold">
                            Attainment Grade
                          </th>
                          <th className="text-center px-3 py-3 font-bold">
                            Effort Grade
                          </th>
                        </>
                      )}

                      {mode === "narrative_milestone" && (
                        <>
                          <th className="text-left px-3 py-3 font-bold w-44">
                            Developmental Milestone
                          </th>
                          <th className="text-left px-3 py-3 font-bold">
                            Teacher Narrative Observation
                          </th>
                        </>
                      )}

                      <th className="text-left px-3 py-3 font-bold min-w-[160px]">
                        Subject Remark
                      </th>
                      <th className="text-left px-3 py-3 font-bold">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {broadsheet.rows.map((row, idx) => {
                      const cell = row.cells[activeSubject.id];
                      const enrolled = cell?.enrolled !== false;

                      if (!enrolled) {
                        return (
                          <tr
                            key={row.student.id}
                            className="bg-slate-50/50 dark:bg-slate-900/30 opacity-65"
                          >
                            <td className="px-4 py-2.5 text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-slate-500">
                              {row.student.name}
                            </td>
                            <td
                              colSpan={10}
                              className="px-4 py-2.5 text-[11px] italic text-slate-400"
                            >
                              Not enrolled in elective{" "}
                              <strong>{activeSubject.name}</strong> (excluded
                              from average &amp; class stats)
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr
                          key={row.student.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                        >
                          <td className="px-4 py-2.5 text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {row.student.name}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {row.student.admissionNo ||
                                row.student.track ||
                                "Student"}
                            </p>
                          </td>

                          {mode === "numeric_components" && (
                            <>
                              {components.map((comp) => {
                                const val = cell?.componentValues?.[comp.id];
                                return (
                                  <td
                                    key={comp.id}
                                    className="px-2 py-2 text-center"
                                  >
                                    <input
                                      type="number"
                                      min={0}
                                      max={comp.maxScore}
                                      step={0.5}
                                      disabled={!canEditCurrentSubject}
                                      value={val ?? ""}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        const num =
                                          raw === ""
                                            ? undefined
                                            : Math.max(
                                                0,
                                                Math.min(
                                                  comp.maxScore,
                                                  Number(raw),
                                                ),
                                              );
                                        const nextComps = {
                                          ...(cell?.entry?.components || {}),
                                        };
                                        if (num === undefined) {
                                          delete nextComps[comp.id];
                                        } else {
                                          nextComps[comp.id] = num;
                                        }
                                        const patch: Partial<BasicSubjectScoreEntry> =
                                          { components: nextComps };
                                        if (comp.id === "ca1") patch.ca1 = num;
                                        if (comp.id === "ca2") patch.ca2 = num;
                                        if (comp.id === "exam") patch.exam = num;
                                        updateSubjectScoreEntry(
                                          row.student,
                                          activeSubject.id,
                                          patch,
                                        );
                                      }}
                                      className="w-16 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 font-bold text-slate-900 dark:text-white tabular-nums disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                                    />
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2 text-center font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {cell?.hasScore ? cell.total : "—"}
                              </td>
                              <td className="px-3 py-2 text-center font-extrabold text-[#0078d4] dark:text-[#04a4ec]">
                                {cell?.grade || "—"}
                              </td>
                            </>
                          )}

                          {mode === "out_of_20_weighted" && (
                            <>
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={20}
                                  step={0.25}
                                  disabled={!canEditCurrentSubject}
                                  value={cell?.entry?.scoreOutOf20 ?? ""}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const num =
                                      raw === ""
                                        ? undefined
                                        : Math.max(0, Math.min(20, Number(raw)));
                                    updateSubjectScoreEntry(
                                      row.student,
                                      activeSubject.id,
                                      { scoreOutOf20: num },
                                    );
                                  }}
                                  className="w-20 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 font-bold tabular-nums"
                                />
                              </td>
                              <td className="px-3 py-2 text-center font-bold tabular-nums text-slate-600 dark:text-slate-300">
                                x{activeSubject.coefficient || 1}
                              </td>
                              <td className="px-3 py-2 text-center font-extrabold tabular-nums">
                                {cell?.weightedPoints !== undefined
                                  ? cell.weightedPoints.toFixed(1)
                                  : "—"}
                              </td>
                              <td className="px-3 py-2 text-center font-semibold text-[#0078d4]">
                                {cell?.grade || "—"}
                              </td>
                            </>
                          )}

                          {(mode === "rubric_competency" ||
                            mode === "standards_based") && (
                            <>
                              <td className="px-3 py-2">
                                <select
                                  disabled={!canEditCurrentSubject}
                                  value={cell?.entry?.rubricCode || ""}
                                  onChange={(e) =>
                                    updateSubjectScoreEntry(
                                      row.student,
                                      activeSubject.id,
                                      { rubricCode: e.target.value || undefined },
                                    )
                                  }
                                  className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold text-slate-900 dark:text-white"
                                >
                                  <option value="">Select rating...</option>
                                  {rubricLevels.map((rl) => (
                                    <option key={rl.code} value={rl.code}>
                                      {rl.code} — {rl.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                                {cell?.remark || "—"}
                              </td>
                            </>
                          )}

                          {mode === "effort_attainment" && (
                            <>
                              <td className="px-3 py-2 text-center">
                                <select
                                  disabled={!canEditCurrentSubject}
                                  value={cell?.entry?.attainmentGrade || ""}
                                  onChange={(e) =>
                                    updateSubjectScoreEntry(
                                      row.student,
                                      activeSubject.id,
                                      {
                                        attainmentGrade:
                                          e.target.value || undefined,
                                      },
                                    )
                                  }
                                  className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold"
                                >
                                  <option value="">—</option>
                                  {ATTAINMENT_GRADES.map((g) => (
                                    <option key={g} value={g}>
                                      {g}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2 text-center">
                                <select
                                  disabled={!canEditCurrentSubject}
                                  value={cell?.entry?.effortGrade || ""}
                                  onChange={(e) =>
                                    updateSubjectScoreEntry(
                                      row.student,
                                      activeSubject.id,
                                      {
                                        effortGrade:
                                          e.target.value || undefined,
                                      },
                                    )
                                  }
                                  className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold"
                                >
                                  <option value="">—</option>
                                  {EFFORT_GRADES.map((eg) => (
                                    <option key={eg.code} value={eg.code}>
                                      {eg.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </>
                          )}

                          {mode === "narrative_milestone" && (
                            <>
                              <td className="px-3 py-2">
                                <select
                                  disabled={!canEditCurrentSubject}
                                  value={cell?.entry?.milestoneStatus || ""}
                                  onChange={(e) =>
                                    updateSubjectScoreEntry(
                                      row.student,
                                      activeSubject.id,
                                      {
                                        milestoneStatus:
                                          e.target.value || undefined,
                                      },
                                    )
                                  }
                                  className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold"
                                >
                                  <option value="">Select milestone...</option>
                                  {rubricLevels.map((rl) => (
                                    <option key={rl.code} value={rl.code}>
                                      {rl.code}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  disabled={!canEditCurrentSubject}
                                  value={cell?.entry?.narrativeComment || ""}
                                  onChange={(e) =>
                                    updateSubjectScoreEntry(
                                      row.student,
                                      activeSubject.id,
                                      { narrativeComment: e.target.value },
                                    )
                                  }
                                  placeholder="Observed developmental progress & narrative..."
                                  className="w-full min-w-[240px] bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                                />
                              </td>
                            </>
                          )}

                          <td className="px-3 py-2">
                            <input
                              type="text"
                              disabled={!canEditCurrentSubject}
                              value={cell?.entry?.subjectRemark || ""}
                              onChange={(e) =>
                                updateSubjectScoreEntry(
                                  row.student,
                                  activeSubject.id,
                                  { subjectRemark: e.target.value },
                                )
                              }
                              placeholder="Brief subject remark..."
                              className="w-full min-w-[150px] bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                            />
                          </td>

                          <td className="px-3 py-2 text-[10px] text-slate-400">
                            {cell?.entry?.syncedSourceSummary || "Manual"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Form Teacher & Principal Panel: Attendance, Affective Traits & Remarks */}
          {(isFormTeacherForArm || userSchoolRole.isPrincipalOrAdmin) &&
            activeStudents.length > 0 && (
              <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                      Form Teacher &amp; Principal Remarks, Attendance &amp;
                      Affective Traits
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Only the Class / Form Teacher and Principal edit attendance
                      summaries, behaviour ratings, and term remarks.
                    </p>
                  </div>
                  <select
                    value={activeStudentRow?.student.id || ""}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {activeStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {activeStudentRow && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-5 space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800">
                        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Term Attendance (Days Opened / Present / Absent)
                        </h4>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Days Opened
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={activeStudentRow.record?.daysOpened ?? ""}
                              onChange={(e) =>
                                upsertStudentRecord(activeStudentRow.student, (r) => ({
                                  ...r,
                                  daysOpened:
                                    e.target.value === ""
                                      ? undefined
                                      : Number(e.target.value),
                                }))
                              }
                              className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Days Present
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={activeStudentRow.record?.daysPresent ?? ""}
                              onChange={(e) =>
                                upsertStudentRecord(activeStudentRow.student, (r) => ({
                                  ...r,
                                  daysPresent:
                                    e.target.value === ""
                                      ? undefined
                                      : Number(e.target.value),
                                }))
                              }
                              className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-slate-500 block mb-1">
                              Days Absent
                            </label>
                            <div className="w-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-300 tabular-nums">
                              {typeof activeStudentRow.record?.daysOpened ===
                                "number" &&
                              typeof activeStudentRow.record?.daysPresent ===
                                "number"
                                ? Math.max(
                                    0,
                                    activeStudentRow.record.daysOpened -
                                      activeStudentRow.record.daysPresent,
                                  )
                                : "—"}
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Affective Traits (1–5)
                          </h4>
                          {(rcConfig.affectiveTraits || []).map((trait) => (
                            <div
                              key={trait}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-slate-600 dark:text-slate-300 truncate">
                                {trait}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {[1, 2, 3, 4, 5].map((n) => {
                                  const active =
                                    activeStudentRow.record?.affectiveRatings?.[
                                      trait
                                    ] === n;
                                  return (
                                    <button
                                      key={n}
                                      type="button"
                                      onClick={() =>
                                        upsertStudentRecord(
                                          activeStudentRow.student,
                                          (r) => ({
                                            ...r,
                                            affectiveRatings: {
                                              ...(r.affectiveRatings || {}),
                                              [trait]: n,
                                            },
                                          }),
                                        )
                                      }
                                      className={`w-6 h-6 rounded-md text-[11px] font-bold cursor-pointer ${
                                        active
                                          ? "bg-[#0078d4] text-white"
                                          : "bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                      }`}
                                    >
                                      {n}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Psychomotor Skills (1–5)
                          </h4>
                          {(rcConfig.psychomotorTraits?.length
                            ? rcConfig.psychomotorTraits
                            : DEFAULT_PSYCHOMOTOR_TRAITS
                          ).map((trait) => (
                            <div
                              key={trait}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-slate-600 dark:text-slate-300 truncate">
                                {trait}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {[1, 2, 3, 4, 5].map((n) => {
                                  const active =
                                    activeStudentRow.record?.psychomotorRatings?.[
                                      trait
                                    ] === n;
                                  return (
                                    <button
                                      key={n}
                                      type="button"
                                      onClick={() =>
                                        upsertStudentRecord(
                                          activeStudentRow.student,
                                          (r) => ({
                                            ...r,
                                            psychomotorRatings: {
                                              ...(r.psychomotorRatings || {}),
                                              [trait]: n,
                                            },
                                          }),
                                        )
                                      }
                                      className={`w-6 h-6 rounded-md text-[11px] font-bold cursor-pointer ${
                                        active
                                          ? "bg-emerald-600 text-white"
                                          : "bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                      }`}
                                    >
                                      {n}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="lg:col-span-7 space-y-3">
                        {/* Auto-Comment Templates Toolbar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68]">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                            <Sparkles className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                            <span>Score-Band Auto-Comments</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleAutoFillRemarksForStudent(activeStudentRow)
                              }
                              className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-[11px] font-bold cursor-pointer hover:bg-[#006cbd]"
                            >
                              Auto-Fill This Student
                            </button>
                            <button
                              type="button"
                              onClick={handleAutoFillAllArmRemarks}
                              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0f2231] border border-[#0078d4]/40 text-[#0078d4] dark:text-[#04a4ec] text-[11px] font-bold cursor-pointer"
                            >
                              Auto-Fill Entire Arm
                            </button>
                            {userSchoolRole.isPrincipalOrAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCommentTemplatesOpen((v) => !v)
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                              >
                                {commentTemplatesOpen
                                  ? "Hide Templates"
                                  : "Edit Templates"}
                              </button>
                            )}
                          </div>
                        </div>

                        {commentTemplatesOpen &&
                          userSchoolRole.isPrincipalOrAdmin && (
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                                Customisable Score-Band Auto-Comment Templates
                              </p>
                              {autoCommentBands.map((band, bIdx) => (
                                <div
                                  key={band.id || `${band.minScore}_${band.maxScore}_${bIdx}`}
                                  className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center"
                                >
                                  <span className="sm:col-span-2 font-extrabold text-[11px] text-[#0078d4] tabular-nums">
                                    {band.minScore}–{band.maxScore}%
                                  </span>
                                  <input
                                    type="text"
                                    value={band.teacherComment}
                                    onChange={(e) => {
                                      const next = autoCommentBands.map((b, i) =>
                                        i === bIdx
                                          ? { ...b, teacherComment: e.target.value }
                                          : b,
                                      );
                                      void handleUpdateRcConfig({
                                        autoCommentTemplates: next,
                                      });
                                    }}
                                    placeholder="Form Teacher template..."
                                    className="sm:col-span-5 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px]"
                                  />
                                  <input
                                    type="text"
                                    value={band.principalComment}
                                    onChange={(e) => {
                                      const next = autoCommentBands.map((b, i) =>
                                        i === bIdx
                                          ? {
                                              ...b,
                                              principalComment: e.target.value,
                                            }
                                          : b,
                                      );
                                      void handleUpdateRcConfig({
                                        autoCommentTemplates: next,
                                      });
                                    }}
                                    placeholder="Principal template..."
                                    className="sm:col-span-5 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px]"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                        <div>
                          <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block mb-1">
                            Class / Form Teacher&apos;s Remark
                          </label>
                          <textarea
                            rows={3}
                            value={activeStudentRow.record?.teacherRemark || ""}
                            onChange={(e) =>
                              upsertStudentRecord(activeStudentRow.student, (r) => ({
                                ...r,
                                teacherRemark: e.target.value,
                              }))
                            }
                            placeholder="Enter form teacher's holistic feedback for this student..."
                            className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label className="text-xs font-bold text-slate-800 dark:text-slate-200 block mb-1">
                            Principal / Head of School&apos;s Remark
                            {!userSchoolRole.isPrincipalOrAdmin && (
                              <span className="ml-2 text-[10px] font-normal text-slate-400">
                                (Principal Only)
                              </span>
                            )}
                          </label>
                          <textarea
                            rows={3}
                            disabled={!userSchoolRole.isPrincipalOrAdmin}
                            value={activeStudentRow.record?.principalRemark || ""}
                            onChange={(e) =>
                              upsertStudentRecord(activeStudentRow.student, (r) => ({
                                ...r,
                                principalRemark: e.target.value,
                              }))
                            }
                            placeholder="Principal's final term remark..."
                            className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-900 dark:text-white disabled:opacity-60"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
        </div>
      )}

      {/* ================= TAB 2: CLASS ARM BROADSHEET (TERM + ANNUAL CUMULATIVE) ================= */}
      {!loadingArmDoc && effectiveTab === "broadsheet" && broadsheet && (
        <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                    {activeClass?.name} {activeArm?.name}{" "}
                    {broadsheetViewMode === "annual"
                      ? "Annual Cumulative Broadsheet"
                      : "Master Broadsheet"}{" "}
                    ({activeSubjects.length} subjects · {activeStudents.length}{" "}
                    students)
                  </h2>
                  {broadsheet.armOverallAverage > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] text-[10px] font-extrabold tabular-nums">
                      Arm Avg: {broadsheet.armOverallAverage.toFixed(1)}%
                    </span>
                  )}
                  {(activeClass?.arms?.length || 0) > 1 &&
                    broadsheet.classOverallAverage > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold tabular-nums">
                        Class Avg: {broadsheet.classOverallAverage.toFixed(1)}%
                      </span>
                    )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {broadsheetViewMode === "annual"
                    ? `Cumulative across all terms in ${activeSession?.name} evaluated against your school's configurable Promotion Rules.`
                    : "Electives not taken display — and never drag down averages or distort class stats."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Term vs Annual Cumulative Broadsheet Switcher */}
                <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0a1824] p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setBroadsheetViewMode("term")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      broadsheetViewMode === "term"
                        ? "bg-[#0078d4] text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Term Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => setBroadsheetViewMode("annual")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      broadsheetViewMode === "annual"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Annual Cumulative{isFinalTerm ? " ★" : ""}
                  </button>
                </div>

                <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0a1824] p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setPaperSize("a4")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      paperSize === "a4"
                        ? "bg-[#0078d4] text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    A4
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperSize("a3")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      paperSize === "a3"
                        ? "bg-[#0078d4] text-white"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    A3 (14–18+ Subj)
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    exportBroadsheetToPdf({
                      paperSize,
                      rcConfig,
                      mode,
                      sessionName: activeSession?.name || "",
                      termName: activeTerm?.name || "",
                      className: activeClass?.name || "",
                      armName: activeArm?.name || "",
                      subjects: activeSubjects,
                      rows: broadsheet.rows,
                      subjectStats: broadsheet.subjectStats,
                      showRanking:
                        modeMeta.supportsRanking &&
                        rcConfig.showClassPosition !== false,
                      workflowLabel:
                        WORKFLOW_STEPS[currentStepIdx]?.label || "Draft",
                      armOverallAverage: broadsheet.armOverallAverage,
                      classOverallAverage: broadsheet.classOverallAverage,
                      isAnnual: broadsheetViewMode === "annual",
                      annualTerms: annualBroadsheet?.terms || [],
                      annualRowsByStudentId: annualByStudentId,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const annualExportMap: Record<
                      string,
                      {
                        termAverages: Record<string, number | null>;
                        annualAverage: number | null;
                        annualGrade: string;
                        decisionLabel: string;
                      }
                    > = {};
                    Object.entries(annualByStudentId).forEach(([sid, ar]) => {
                      annualExportMap[sid] = {
                        termAverages: ar.termAveragesByName,
                        annualAverage: ar.annualAverage,
                        annualGrade: ar.annualGrade,
                        decisionLabel: ar.decisionLabel,
                      };
                    });
                    exportBroadsheetToExcel({
                      className: activeClass?.name || "",
                      armName: activeArm?.name || "",
                      sessionName: activeSession?.name || "",
                      termName: activeTerm?.name || "",
                      subjects: activeSubjects,
                      rows: broadsheet.rows,
                      showRanking:
                        modeMeta.supportsRanking &&
                        rcConfig.showClassPosition !== false,
                      isAnnual: broadsheetViewMode === "annual",
                      annualTermNames: (annualBroadsheet?.terms || []).map(
                        (t) => t.name,
                      ),
                      annualRowsByStudentId: annualExportMap,
                    });
                  }}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportBroadsheetToCsv({
                      className: activeClass?.name || "",
                      armName: activeArm?.name || "",
                      sessionName: activeSession?.name || "",
                      termName: activeTerm?.name || "",
                      subjects: activeSubjects,
                      rows: broadsheet.rows,
                      showRanking:
                        modeMeta.supportsRanking &&
                        rcConfig.showClassPosition !== false,
                    })
                  }
                  className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {/* Subject Teacher Submission Status Chips */}
            {activeSubjects.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  Subject Submissions:
                </span>
                {activeSubjects.map((s) => {
                  const sub = activeWorkflow.subjectStatuses?.[s.id];
                  const isSub = sub?.status === "submitted";
                  return (
                    <span
                      key={s.id}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        isSub
                          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                          : "bg-slate-50 dark:bg-[#0a1824] text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800"
                      }`}
                      title={
                        isSub
                          ? `Submitted by ${sub?.submittedBy || "Subject Teacher"}`
                          : "Pending subject teacher submission"
                      }
                    >
                      {isSub ? "✓ " : "○ "}
                      {s.code || s.name}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {broadsheetViewMode === "annual" && annualBroadsheet ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-bold">#</th>
                    <th className="text-left px-3 py-2.5 font-bold min-w-[170px]">
                      Student
                    </th>
                    {annualBroadsheet.terms.map((t) => (
                      <th
                        key={t.id}
                        className="text-center px-3 py-2.5 font-bold whitespace-nowrap"
                      >
                        {t.name}
                      </th>
                    ))}
                    <th className="text-center px-3 py-2.5 font-extrabold">
                      Annual Average
                    </th>
                    <th className="text-center px-3 py-2.5 font-extrabold">
                      Annual Grade
                    </th>
                    {modeMeta.supportsRanking &&
                      rcConfig.showClassPosition !== false && (
                        <th className="text-center px-3 py-2.5 font-extrabold">
                          Arm Pos
                        </th>
                      )}
                    <th className="text-left px-3 py-2.5 font-extrabold">
                      Promotion Decision (Rule Preview)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {annualBroadsheet.rows.map((ar, idx) => (
                    <tr
                      key={ar.student.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/40"
                    >
                      <td className="px-3 py-2.5 text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white">
                        <div>{ar.student.name}</div>
                        <span className="text-[10px] font-normal text-slate-400">
                          {ar.student.admissionNo || ar.student.track || "Student"}
                        </span>
                      </td>
                      {annualBroadsheet.terms.map((t) => {
                        const val = ar.termAverages[t.id];
                        return (
                          <td
                            key={t.id}
                            className="px-3 py-2.5 text-center font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {val !== null && val !== undefined
                              ? `${val.toFixed(1)}%`
                              : "—"}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-center font-extrabold text-[#0078d4] dark:text-[#04a4ec]">
                        {ar.annualAverage !== null
                          ? `${ar.annualAverage.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold">
                        {ar.annualGrade}
                      </td>
                      {modeMeta.supportsRanking &&
                        rcConfig.showClassPosition !== false && (
                          <td className="px-3 py-2.5 text-center font-extrabold text-emerald-600 dark:text-emerald-400">
                            {ar.armPosition ? formatOrdinal(ar.armPosition) : "—"}
                          </td>
                        )}
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                            ar.suggestedDecision === "promoted"
                              ? "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300"
                              : ar.suggestedDecision ===
                                  "administratively_promoted"
                                ? "bg-sky-100 dark:bg-sky-950/50 text-[#0078d4] dark:text-[#04a4ec]"
                                : "bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {ar.decisionLabel}
                        </span>
                        {ar.ruleReasons.length > 0 && (
                          <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                            {ar.ruleReasons.join(" · ")}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-bold sticky left-0 bg-slate-50 dark:bg-[#0a1824] z-10">
                      #
                    </th>
                    <th className="text-left px-3 py-2.5 font-bold sticky left-8 bg-slate-50 dark:bg-[#0a1824] z-10 min-w-[160px]">
                      Student
                    </th>
                    {activeSubjects.map((s) => (
                      <th
                        key={s.id}
                        className="text-center px-2 py-2.5 font-bold whitespace-nowrap"
                        title={s.name}
                      >
                        {s.code || s.name.slice(0, 7)}
                        {mode === "out_of_20_weighted" && (
                          <span className="block text-[9px] text-slate-400">
                            x{s.coefficient || 1}
                          </span>
                        )}
                      </th>
                    ))}
                    <th className="text-center px-3 py-2.5 font-extrabold">
                      Total
                    </th>
                    <th className="text-center px-3 py-2.5 font-extrabold">
                      Average / Standing
                    </th>
                    <th className="text-center px-3 py-2.5 font-extrabold">
                      Grade
                    </th>
                    {modeMeta.supportsRanking &&
                      rcConfig.showClassPosition !== false && (
                        <>
                          <th className="text-center px-3 py-2.5 font-extrabold">
                            Arm Pos
                          </th>
                          {(activeClass?.arms?.length || 0) > 1 && (
                            <th className="text-center px-3 py-2.5 font-extrabold">
                              Class Pos
                            </th>
                          )}
                        </>
                      )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {broadsheet.rows.map((row, idx) => (
                    <tr
                      key={row.student.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/40"
                    >
                      <td className="px-3 py-2 text-slate-400 sticky left-0 bg-white dark:bg-[#0f2231]">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900 dark:text-white sticky left-8 bg-white dark:bg-[#0f2231]">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate">{row.student.name}</span>
                          {row.student.track && row.student.track !== "General" && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] font-bold shrink-0">
                              {row.student.track}
                            </span>
                          )}
                        </div>
                      </td>
                      {activeSubjects.map((s) => {
                        const c = row.cells[s.id];
                        return (
                          <td
                            key={s.id}
                            className={`px-2 py-2 text-center ${
                              !c?.enrolled
                                ? "text-slate-300 dark:text-slate-600"
                                : "font-semibold text-slate-800 dark:text-slate-200"
                            }`}
                          >
                            {!c?.enrolled
                              ? "—"
                              : c.hasScore
                                ? c.displayValue
                                : "·"}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-center font-extrabold">
                        {row.gradedSubjectsCount > 0 ? row.totalScore : "—"}
                      </td>
                      <td className="px-3 py-2 text-center font-extrabold text-[#0078d4] dark:text-[#04a4ec]">
                        {row.displayAverage}
                      </td>
                      <td className="px-3 py-2 text-center font-bold">
                        {row.overallGrade}
                      </td>
                      {modeMeta.supportsRanking &&
                        rcConfig.showClassPosition !== false && (
                          <>
                            <td className="px-3 py-2 text-center font-extrabold text-emerald-600 dark:text-emerald-400">
                              {row.position ? formatOrdinal(row.position) : "—"}
                            </td>
                            {(activeClass?.arms?.length || 0) > 1 && (
                              <td className="px-3 py-2 text-center font-bold text-slate-600 dark:text-slate-300">
                                {row.classPosition
                                  ? formatOrdinal(row.classPosition)
                                  : "—"}
                              </td>
                            )}
                          </>
                        )}
                    </tr>
                  ))}
                </tbody>
                {modeMeta.supportsNumericStats && broadsheet.rows.length > 0 && (
                  <tfoot className="bg-[#f0f7fd] dark:bg-[#132838] border-t-2 border-[#b8daf4] dark:border-[#254b68] text-[11px] font-bold tabular-nums">
                    {(["highest", "lowest", "average"] as const).map((metric) => (
                      <tr key={metric}>
                        <td
                          colSpan={2}
                          className="px-3 py-1.5 text-[#0078d4] dark:text-[#04a4ec] capitalize"
                        >
                          Class {metric}
                        </td>
                        {activeSubjects.map((s) => {
                          const st = broadsheet.subjectStats[s.id];
                          return (
                            <td key={s.id} className="px-2 py-1.5 text-center">
                              {st?.gradedCount ? st[metric] : "—"}
                            </td>
                          );
                        })}
                        <td colSpan={5} />
                      </tr>
                    ))}
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: REPORT CARDS, QR VERIFICATION & PRINCIPAL DESIGN ================= */}
      {!loadingArmDoc && effectiveTab === "report_cards" && broadsheet && (
        <div className="space-y-4">
          {studentBlockedByUnpublished ? (
            <div className="bg-white dark:bg-[#0f2231] border border-amber-200 dark:border-amber-800 rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                Report Card Awaiting Principal Approval
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Your {activeTerm?.name} results for {activeClass?.name}{" "}
                {activeArm?.name} are currently being compiled and reviewed. Once
                the Principal approves and publishes the term results, your
                official verifiable report card will appear here.
              </p>
            </div>
          ) : studentBlockedByFees ? (
            <div className="bg-white dark:bg-[#0f2231] border border-rose-200 dark:border-rose-800 rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center">
                <CreditCard className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                Tuition Fee Clearance Required
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Your {activeTerm?.name} Report Card has been published, but
                access is currently held pending tuition fee clearance (
                {activeStudentFeeStatus.reason}). Please contact the school
                bursar or administration to clear your balance.
              </p>
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {!userSchoolRole.isStudent && (
                    <>
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Student:
                      </label>
                      <select
                        value={activeStudentRow?.student.id || ""}
                        onChange={(e) => setSelectedStudentId(e.target.value)}
                        className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                      >
                        {broadsheet.rows.map((r) => (
                          <option key={r.student.id} value={r.student.id}>
                            {r.student.name} ({r.displayAverage})
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {userSchoolRole.isPrincipalOrAdmin && (
                    <button
                      type="button"
                      onClick={() => setDesignDrawerOpen((v) => !v)}
                      className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>
                        {designDrawerOpen ? "Hide Template Design" : "School Template Design"}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDownloadSingleReportCard}
                    disabled={exportingPdf || !activeStudentRow}
                    className="px-3.5 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    {exportingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>Download PDF</span>
                  </button>

                  {!userSchoolRole.isStudent && broadsheet.rows.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={handleDownloadBatchReportCards}
                        disabled={exportingPdf}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Batch All ({broadsheet.rows.length}) PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBatchReportCardsZip}
                        disabled={exportingPdf}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Batch ZIP</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Principal-Only Modular Report Card Designer Panel */}
              {designDrawerOpen && userSchoolRole.isPrincipalOrAdmin && (
                <div className="bg-white dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] rounded-2xl p-5 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                      School-Wide Modular Report Card Designer
                    </h3>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Principal / School Admin Only
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        School Name on Report
                      </label>
                      <input
                        type="text"
                        value={rcConfig.schoolName || ""}
                        onChange={(e) =>
                          handleUpdateRcConfig({ schoolName: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        School Motto
                      </label>
                      <input
                        type="text"
                        value={rcConfig.schoolMotto || ""}
                        onChange={(e) =>
                          handleUpdateRcConfig({ schoolMotto: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Principal Name
                      </label>
                      <input
                        type="text"
                        value={rcConfig.principalName || ""}
                        onChange={(e) =>
                          handleUpdateRcConfig({ principalName: e.target.value })
                        }
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Visual Layout
                      </label>
                      <select
                        value={rcConfig.layout}
                        onChange={(e) =>
                          handleUpdateRcConfig({
                            layout: e.target.value as BasicReportCardLayout,
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-bold"
                      >
                        <option value="classic">Classic Academic</option>
                        <option value="modern">Modern Banner</option>
                        <option value="minimal">Clean Minimal</option>
                        <option value="elegant">Serif Editorial</option>
                        <option value="royal">Royal Double-Border</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Next Term Resumption Date
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Sept 14, 2026"
                        value={rcConfig.nextTermResumptionDate || ""}
                        onChange={(e) =>
                          handleUpdateRcConfig({
                            nextTermResumptionDate: e.target.value,
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Next Term Fees Summary
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Tuition ₦85,000 · Due before resumption"
                        value={rcConfig.nextTermFeesSummary || ""}
                        onChange={(e) =>
                          handleUpdateRcConfig({
                            nextTermFeesSummary: e.target.value,
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Theme Accent Colour
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={rcConfig.themeColor || "#0078d4"}
                          onChange={(e) =>
                            handleUpdateRcConfig({ themeColor: e.target.value })
                          }
                          className="w-10 h-9 rounded-lg border border-slate-200 cursor-pointer"
                        />
                        <span className="font-mono text-xs text-slate-500">
                          {rcConfig.themeColor}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Uploads: Logo, Form Teacher Signature, Principal Signature, Official Stamp */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    {(
                      [
                        ["logoUrl", "School Crest / Logo"],
                        ["formTeacherSignatureUrl", "Form Teacher Sign"],
                        ["principalSignatureUrl", "Principal Signature"],
                        ["authorizedSealUrl", "Official School Stamp"],
                      ] as const
                    ).map(([field, label]) => (
                      <label
                        key={field}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-[#0078d4]"
                      >
                        <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                          {label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#0078d4] font-bold shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload</span>
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleAssetUpload(e.target.files?.[0], field)
                          }
                        />
                      </label>
                    ))}
                  </div>

                  {/* Modular Section Toggles */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    {(
                      [
                        ["showClassPosition", "Class Position / Rank"],
                        ["showSubjectPosition", "Subject Position"],
                        ["showClassStats", "Subject High / Low / Avg"],
                        ["showStudentPhoto", "Student Passport Photo"],
                        ["showAttendanceSummary", "Attendance Summary"],
                        ["showAffectiveDomains", "Affective Ratings (1–5)"],
                        ["showPsychomotorDomains", "Psychomotor Ratings (1–5)"],
                        ["showGradingKey", "Grading Key Legend"],
                        ["showNextTermAndFees", "Next Term & Fees Box"],
                        ["showSubjectRemarks", "Subject Remarks Column"],
                        ["showSignaturesAndStamp", "Signatures & Official Stamp"],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={rcConfig[key] !== false}
                          onChange={(e) =>
                            handleUpdateRcConfig({ [key]: e.target.checked })
                          }
                          className="rounded border-slate-300 text-[#0078d4]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Live A4 Report Card Preview (Auto-Paginates Cleanly to 2 A4 Pages for 14-18+ Subjects) */}
              {activeStudentRow ? (
                <div className="overflow-x-auto pb-4">
                  <BasicReportCardSheet
                    sheetRef={singleSheetRef}
                    row={activeStudentRow}
                    subjects={activeSubjects}
                    subjectStats={broadsheet.subjectStats}
                    config={config}
                    rcConfig={rcConfig}
                    mode={mode}
                    components={components}
                    rubricLevels={rubricLevels}
                    sessionName={activeSession?.name || ""}
                    termName={activeTerm?.name || ""}
                    className={activeClass?.name || ""}
                    armName={activeArm?.name || ""}
                    formTeacherName={activeArm?.formTeacherName}
                    totalStudentsInArm={activeStudents.length}
                    armOverallAverage={broadsheet.armOverallAverage}
                    annualSummary={
                      isFinalTerm
                        ? annualByStudentId[activeStudentRow.student.id]
                        : undefined
                    }
                    annualTerms={annualBroadsheet?.terms}
                    verificationCode={activeVerificationCode}
                    verificationUrl={activeVerificationUrl}
                    isPublished={isPublished}
                  />
                </div>
              ) : (
                <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500">
                  No student record found in this arm yet.
                </div>
              )}

              {/* Offscreen Batch Render Container for 1-Click All-Arm PDF & ZIP Export */}
              {!userSchoolRole.isStudent && broadsheet.rows.length > 1 && (
                <div
                  ref={batchContainerRef}
                  className="fixed -left-[9999px] top-0 pointer-events-none"
                  aria-hidden="true"
                >
                  {broadsheet.rows.map((r) => (
                    <div key={r.student.id} data-batch-rc-sheet="true">
                      <BasicReportCardSheet
                        row={r}
                        subjects={activeSubjects}
                        subjectStats={broadsheet.subjectStats}
                        config={config}
                        rcConfig={rcConfig}
                        mode={mode}
                        components={components}
                        rubricLevels={rubricLevels}
                        sessionName={activeSession?.name || ""}
                        termName={activeTerm?.name || ""}
                        className={activeClass?.name || ""}
                        armName={activeArm?.name || ""}
                        formTeacherName={activeArm?.formTeacherName}
                        totalStudentsInArm={activeStudents.length}
                        armOverallAverage={broadsheet.armOverallAverage}
                        annualSummary={
                          isFinalTerm
                            ? annualByStudentId[r.student.id]
                            : undefined
                        }
                        annualTerms={annualBroadsheet?.terms}
                        verificationCode={generateReportVerificationCode(
                          orgOwnerId,
                          currentDocId,
                          r.student.id,
                          activeWorkflow.verificationSalt || "bp",
                        )}
                        verificationUrl={buildReportVerificationUrl({
                          orgOwnerId,
                          docId: currentDocId,
                          studentId: r.student.id,
                          salt: activeWorkflow.verificationSalt || "bp",
                        })}
                        isPublished={isPublished}
                      />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ================= TAB 4: UNIFIED CLASS ARM ROSTER, ELECTIVES & FEE CLEARANCE ================= */}
      {!loadingArmDoc && effectiveTab === "roster" && (
        <div className="space-y-5">
          {/* Fee Clearance Lock Control */}
          {userSchoolRole.isPrincipalOrAdmin && (
            <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 flex items-center justify-center shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Tuition Fee-Clearance Report Card Lock
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    When enabled, students with unpaid tuition balances cannot
                    view or download their published report card until cleared.
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(activeWorkflow.requireFeeClearance)}
                  onChange={(e) =>
                    handleToggleFeeClearanceLock(e.target.checked)
                  }
                  className="rounded border-slate-300 text-[#0078d4]"
                />
                <span>
                  {activeWorkflow.requireFeeClearance
                    ? "Lock Enabled"
                    : "Lock Disabled"}
                </span>
              </label>
            </div>
          )}

          {/* Unified Class Arm Roster */}
          <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                  {activeClass?.name} {activeArm?.name} — Unified Student Roster
                  ({activeStudents.length})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Set each student&apos;s gender (for gender-balanced promotion),
                  subject track (Science/Arts/Commercial), elective subjects,
                  and tuition clearance.
                </p>
              </div>
              <button
                type="button"
                onClick={handleImportEnrolledStudentsToArm}
                className="px-3 py-2 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#d0e7f9] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Import Approved Backpack Students</span>
              </button>
            </div>

            {/* Quick Add Student Form (with Guardian Contact) */}
            <div className="grid grid-cols-1 sm:grid-cols-8 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs">
              <input
                type="text"
                placeholder="Student Full Name*"
                value={newStuName}
                onChange={(e) => setNewStuName(e.target.value)}
                className="sm:col-span-2 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
              />
              <input
                type="text"
                placeholder="Adm No."
                value={newStuAdmNo}
                onChange={(e) => setNewStuAdmNo(e.target.value)}
                className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
              />
              <input
                type="email"
                placeholder="Student Email"
                value={newStuEmail}
                onChange={(e) => setNewStuEmail(e.target.value)}
                className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
              />
              <input
                type="text"
                placeholder="Guardian Name"
                value={newStuGuardianName}
                onChange={(e) => setNewStuGuardianName(e.target.value)}
                className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
              />
              <input
                type="text"
                placeholder="Guardian Phone"
                value={newStuGuardianPhone}
                onChange={(e) => setNewStuGuardianPhone(e.target.value)}
                className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
              />
              <div className="flex gap-1">
                <select
                  value={newStuGender}
                  onChange={(e) =>
                    setNewStuGender(e.target.value as "M" | "F" | "")
                  }
                  className="w-14 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-2 font-bold"
                >
                  <option value="">Sex</option>
                  <option value="F">F</option>
                  <option value="M">M</option>
                </select>
                <select
                  value={newStuTrack}
                  onChange={(e) => setNewStuTrack(e.target.value)}
                  className="flex-1 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-2 font-bold"
                >
                  {(config.tracks || DEFAULT_TRACKS).map((tr) => (
                    <option key={tr} value={tr}>
                      {tr}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddStudentToArm}
                disabled={!newStuName.trim()}
                className="px-3 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {/* Roster Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-bold">
                      Student &amp; Passport
                    </th>
                    <th className="text-center px-2 py-2.5 font-bold">Sex</th>
                    <th className="text-left px-2 py-2.5 font-bold">Track</th>
                    <th className="text-left px-3 py-2.5 font-bold">
                      Elective Subjects Taken
                    </th>
                    <th className="text-center px-2 py-2.5 font-bold">
                      Fee Status
                    </th>
                    <th className="text-right px-3 py-2.5 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeStudents.map((stu) => {
                    const electiveSubjects = activeSubjects.filter(
                      (s) => s.isElective || s.track,
                    );
                    const feeStatus = resolveStudentFeeClearance({
                      student: stu,
                      workflow: activeWorkflow,
                      org: activeOrg,
                      courses,
                      enrollmentRequests,
                    });
                    return (
                      <tr key={stu.id}>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <label
                              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#0a1824] overflow-hidden flex items-center justify-center cursor-pointer hover:border-[#0078d4] shrink-0 relative group"
                              title="Upload student passport photo"
                            >
                              {stu.passportPhotoUrl ? (
                                <img
                                  src={stu.passportPhotoUrl}
                                  alt={stu.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Camera className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0078d4]" />
                              )}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleStudentPhotoUpload(
                                    stu.id,
                                    e.target.files?.[0],
                                  )
                                }
                              />
                            </label>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {stu.name}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate">
                                {stu.admissionNo || stu.email || "—"}
                                {(stu.guardianName || stu.guardianPhone) && (
                                  <>
                                    {" "}
                                    · Guardian:{" "}
                                    {stu.guardianName || stu.guardianPhone}
                                    {stu.guardianName && stu.guardianPhone
                                      ? ` (${stu.guardianPhone})`
                                      : ""}
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          <select
                            value={stu.gender || ""}
                            onChange={(e) =>
                              handleUpdateArmStudent(stu.id, {
                                gender: e.target.value || undefined,
                              })
                            }
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-[11px] font-bold"
                          >
                            <option value="">—</option>
                            <option value="F">F</option>
                            <option value="M">M</option>
                          </select>
                        </td>
                        <td className="px-2 py-2.5">
                          <select
                            value={stu.track || "General"}
                            onChange={(e) =>
                              handleUpdateArmStudent(stu.id, {
                                track: e.target.value,
                              })
                            }
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold"
                          >
                            {(config.tracks || DEFAULT_TRACKS).map((tr) => (
                              <option key={tr} value={tr}>
                                {tr}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2.5">
                          {electiveSubjects.length === 0 ? (
                            <span className="text-[11px] text-slate-400">
                              All subjects are Core
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {electiveSubjects.map((subj) => {
                                const taking = isStudentEnrolledInSubject(
                                  stu,
                                  subj,
                                );
                                return (
                                  <button
                                    key={subj.id}
                                    type="button"
                                    onClick={() =>
                                      handleToggleStudentElective(stu, subj.id)
                                    }
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition ${
                                      taking
                                        ? "bg-[#0078d4] text-white border-[#0078d4]"
                                        : "bg-slate-50 dark:bg-[#0a1824] text-slate-500 border-slate-200 dark:border-slate-700"
                                    }`}
                                  >
                                    {subj.code || subj.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={!userSchoolRole.isPrincipalOrAdmin}
                            onClick={() =>
                              handleToggleStudentFeeClearance(
                                stu.id,
                                !feeStatus.cleared,
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer disabled:cursor-default ${
                              feeStatus.cleared
                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
                            }`}
                            title={feeStatus.reason}
                          >
                            {feeStatus.cleared ? "Cleared" : "Held"}
                          </button>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveStudentFromArm(stu.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Remove student"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Class Subjects: Core vs Elective, Track, Coefficient, Teacher & Course Link */}
          {userSchoolRole.isPrincipalOrAdmin && (
            <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                  {activeClass?.name} Subjects, Electives, Teachers &amp; Course
                  Links
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Assign subject teachers (enforcing per-subject score entry
                  permissions), set electives/tracks, set coefficients for /20
                  weighted grading, and link Backpack courses for 1-click sync.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs">
                <input
                  type="text"
                  placeholder="Subject Name (e.g. Physics)"
                  value={newSubjName}
                  onChange={(e) => setNewSubjName(e.target.value)}
                  className="sm:col-span-2 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
                />
                <input
                  type="text"
                  placeholder="Code (PHY)"
                  value={newSubjCode}
                  onChange={(e) => setNewSubjCode(e.target.value)}
                  className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2"
                />
                <select
                  value={newSubjTrack}
                  onChange={(e) => setNewSubjTrack(e.target.value)}
                  className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 font-bold"
                >
                  <option value="">All Tracks (Core)</option>
                  {(config.tracks || DEFAULT_TRACKS)
                    .filter((t) => t !== "General")
                    .map((tr) => (
                      <option key={tr} value={tr}>
                        {tr} Track
                      </option>
                    ))}
                </select>
                <div className="flex items-center gap-2 px-2">
                  <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSubjElective}
                      onChange={(e) => setNewSubjElective(e.target.checked)}
                      className="rounded border-slate-300 text-[#0078d4]"
                    />
                    <span>Elective</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={newSubjCoef}
                    onChange={(e) => setNewSubjCoef(Number(e.target.value) || 1)}
                    title="Coefficient"
                    className="w-12 text-center bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg py-1 font-bold"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddSubjectToClass}
                  disabled={!newSubjName.trim()}
                  className="px-3 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Subject</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a1824] border-b border-slate-200 dark:border-slate-800 text-[11px]">
                    <tr>
                      <th className="text-left px-3 py-2 font-bold">Subject</th>
                      <th className="text-center px-2 py-2 font-bold">Type</th>
                      <th className="text-center px-2 py-2 font-bold">Coef</th>
                      <th className="text-left px-2 py-2 font-bold">
                        Assigned Teacher
                      </th>
                      <th className="text-left px-2 py-2 font-bold">
                        Linked Backpack Course
                      </th>
                      <th className="text-right px-3 py-2 font-bold">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeSubjects.map((subj) => (
                      <tr key={subj.id}>
                        <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">
                          {subj.name}{" "}
                          <span className="text-[10px] text-slate-400">
                            ({subj.code || "—"})
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSubject(subj.id, {
                                isElective: !subj.isElective,
                              })
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${
                              subj.isElective
                                ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {subj.isElective
                              ? `Elective${subj.track ? ` · ${subj.track}` : ""}`
                              : "Core"}
                          </button>
                        </td>
                        <td className="px-2 py-2 text-center">
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={subj.coefficient || 1}
                            onChange={(e) =>
                              handleUpdateSubject(subj.id, {
                                coefficient: Math.max(
                                  1,
                                  Number(e.target.value) || 1,
                                ),
                              })
                            }
                            className="w-12 text-center bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg py-1 font-bold"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={subj.teacherUserId || ""}
                            onChange={(e) => {
                              const picked = orgTeachers.find(
                                (t) => (t.userId || t.id) === e.target.value,
                              );
                              handleUpdateSubject(subj.id, {
                                teacherUserId: picked?.userId || picked?.id || undefined,
                                teacherEmail: picked?.email || undefined,
                                instructorName: picked?.name || undefined,
                              });
                            }}
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-semibold max-w-[170px]"
                          >
                            <option value="">Any School Teacher</option>
                            {orgTeachers.map((t) => (
                              <option key={t.id} value={t.userId || t.id}>
                                {t.name || t.email}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={subj.linkedCourseId || ""}
                            onChange={(e) =>
                              handleUpdateSubject(subj.id, {
                                linkedCourseId: e.target.value || undefined,
                              })
                            }
                            className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-semibold max-w-[200px]"
                          >
                            <option value="">Auto-match by name</option>
                            {orgCourses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.title}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteSubject(subj.id)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 5: GLOBAL FLEXIBLE GRADING SYSTEM SETUP (PRINCIPAL ONLY) ================= */}
      {!loadingArmDoc &&
        effectiveTab === "grading" &&
        userSchoolRole.isPrincipalOrAdmin && (
          <div className="space-y-5">
            <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
                  <Settings2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white font-heading">
                    School Grading Model
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Choose the exact assessment philosophy used by your school —
                    from customisable CA + Project + Exam weights to /20 with
                    coefficients, competency rubrics (EE/ME/AE/BE),
                    standards-based, effort &amp; attainment, or Early Years
                    narrative milestones.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {BASIC_GRADING_MODES.map((gm) => {
                  const selected = gm.id === mode;
                  return (
                    <button
                      key={gm.id}
                      type="button"
                      onClick={() => handleChangeGradingMode(gm.id)}
                      className={`text-left p-4 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        selected
                          ? "bg-[#f0f7fd] dark:bg-[#132838] border-[#0078d4] ring-1 ring-[#0078d4]"
                          : "bg-slate-50 dark:bg-[#0a1824] border-slate-200 dark:border-slate-800 hover:border-[#0078d4]/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {gm.shortLabel}
                        </strong>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-[#0078d4] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {gm.description}
                      </p>
                      <p className="text-[10px] font-bold text-[#0078d4] dark:text-[#04a4ec] pt-1">
                        {gm.exampleRegion}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Flexible N-Component Editor (when Numeric Components mode is active) */}
            {mode === "numeric_components" && (
              <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white font-heading">
                      Custom Assessment Components (Total:{" "}
                      {components.reduce((acc, c) => acc + (c.maxScore || 0), 0)}{" "}
                      pts)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Add or customise as many components as your school uses and
                      map each to a Backpack assessment category for 1-click
                      auto-sync.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveComponents([
                        ...components,
                        {
                          id: `comp_${Date.now()}`,
                          label: `CA ${components.length + 1}`,
                          maxScore: 10,
                          sourceCategory: "ca",
                        },
                      ])
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#0078d4] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Component</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {COMPONENT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSaveComponents(preset.components)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {components.map((comp, idx) => (
                    <div
                      key={comp.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <input
                        type="text"
                        value={comp.label}
                        onChange={(e) => {
                          const next = components.map((c, i) =>
                            i === idx ? { ...c, label: e.target.value } : c,
                          );
                          void handleSaveComponents(next);
                        }}
                        className="sm:col-span-4 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-bold"
                      />
                      <div className="sm:col-span-3 flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500">Max:</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={comp.maxScore}
                          onChange={(e) => {
                            const next = components.map((c, i) =>
                              i === idx
                                ? { ...c, maxScore: Number(e.target.value) || 0 }
                                : c,
                            );
                            void handleSaveComponents(next);
                          }}
                          className="w-20 text-center bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 font-bold tabular-nums"
                        />
                      </div>
                      <select
                        value={comp.sourceCategory || "ca"}
                        onChange={(e) => {
                          const next = components.map((c, i) =>
                            i === idx
                              ? {
                                  ...c,
                                  sourceCategory: e.target
                                    .value as BasicAssessmentComponent["sourceCategory"],
                                }
                              : c,
                          );
                          void handleSaveComponents(next);
                        }}
                        className="sm:col-span-4 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold"
                      >
                        <option value="ca">Auto-sync: Continuous Assessment</option>
                        <option value="quiz">Auto-sync: Quizzes / Tests</option>
                        <option value="assignment">
                          Auto-sync: Assignments / Homework
                        </option>
                        <option value="project">
                          Auto-sync: Projects / Practicals
                        </option>
                        <option value="exam">Auto-sync: Final Exam</option>
                        <option value="attendance">
                          Auto-sync: Course Attendance Rate
                        </option>
                        <option value="previous_terms">
                          Auto-sync: Previous Terms Cumulative
                        </option>
                        <option value="manual">Manual Entry Only</option>
                      </select>
                      <div className="sm:col-span-1 text-right">
                        {components.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSaveComponents(
                                components.filter((_, i) => i !== idx),
                              )
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Info callout on non-ranking modes */}
            {!modeMeta.supportsRanking && (
              <div className="p-4 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68] flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
                <AlertCircle className="w-4 h-4 text-[#0078d4] shrink-0 mt-0.5" />
                <span>
                  <strong>No Class Ranking Enforced:</strong>{" "}
                  {modeMeta.shortLabel} automatically hides class positions and
                  percentage averages on Report Cards and Broadsheets to respect
                  developmental &amp; competency-based pedagogy.
                </span>
              </div>
            )}
          </div>
        )}

      {/* TAB: MILESTONE CERTIFICATE BUILDER */}
      {effectiveTab === "certificates" && activeOrg && (() => {
        const milestoneClasses = config.classes.filter((c) =>
          Boolean(c.isMilestoneClass),
        );

        if (milestoneClasses.length === 0) {
          return (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-8 text-center space-y-2.5">
              <Award className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading">
                No Milestone Classes Configured
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Only classes configured as a Milestone Class in Academic Setup are available for certificate building. Enable a Milestone Class and link its Awarded Qualification in Settings &rarr; Academic Setup first.
              </p>
            </div>
          );
        }

        const studentClassIsMilestone = Boolean(activeClass?.isMilestoneClass);
        const selectedMilestoneClass = userSchoolRole.isStudent
          ? studentClassIsMilestone
            ? activeClass
            : undefined
          : milestoneClasses.find((c) => c.id === selectedCertMilestoneClassId) ||
            (activeClass?.isMilestoneClass ? activeClass : undefined) ||
            milestoneClasses[0];

        if (userSchoolRole.isStudent && !selectedMilestoneClass) {
          return (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-8 text-center space-y-2.5">
              <Lock className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading">
                Milestone Certificates Available Only for Milestone Classes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {activeClass?.name || "Your current class"} is not a milestone class. Certificates unlock when completing a configured milestone class:{" "}
                <strong>{milestoneClasses.map((c) => c.name).join(", ")}</strong>.
              </p>
            </div>
          );
        }

        if (!selectedMilestoneClass) return null;

        const targetMatchesActiveClass =
          activeClass?.id === selectedMilestoneClass.id;
        const previewStudentRow = targetMatchesActiveClass
          ? activeStudentRow
          : undefined;
        const stuAnnual = previewStudentRow
          ? annualByStudentId[previewStudentRow.student.id]
          : undefined;

        const passedOrPromoted = Boolean(
          previewStudentRow &&
            isPublished &&
            activeStudentFeeStatus.cleared &&
            (stuAnnual?.suggestedDecision === "promoted" ||
              stuAnnual?.suggestedDecision === "administratively_promoted" ||
              previewStudentRow.averagePercent >=
                (config.promotionPassMark ?? 50)),
        );
        const milestoneSummary = !previewStudentRow
          ? `Building certificate template for ${selectedMilestoneClass.name}. Switch the active class filter to ${selectedMilestoneClass.name} and select a student to preview live eligibility.`
          : !isPublished
            ? "Term/session results must be approved and published by the Principal before milestone certificates unlock."
            : !activeStudentFeeStatus.cleared
              ? `Fee clearance is required (${activeStudentFeeStatus.reason}) before milestone certificates can be issued.`
              : passedOrPromoted
                ? `${previewStudentRow.student.name} has met the Basic Education milestone requirements for ${selectedMilestoneClass.name} (${activeSession?.name || "current session"}).`
                : `${previewStudentRow.student.name} has not yet met the promotion/graduation milestone threshold (${config.promotionPassMark ?? 50}% pass mark) for ${selectedMilestoneClass.name}.`;

        const stageLower = (selectedMilestoneClass.stage || "").toLowerCase();
        const defaultQual = stageLower.includes("senior")
          ? "Senior Secondary Graduation Certificate"
          : stageLower.includes("junior")
            ? "Junior Secondary Completion Certificate"
            : stageLower.includes("primary")
              ? "Primary Education Milestone Certificate"
              : "Basic Education Milestone Certificate";

        const savedTargetConfig =
          config.milestoneCertificateConfig?.perTargetConfigs?.[
            selectedMilestoneClass.id
          ] || config.milestoneCertificateConfig;

        return (
          <div className="space-y-4">
            {!userSchoolRole.isStudent && (
              <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Select Milestone Class for Certificate Building
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Only classes with an enabled milestone in Academic Setup are available here.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedMilestoneClass.id}
                    onChange={(e) => {
                      const nextClassId = e.target.value;
                      setSelectedCertMilestoneClassId(nextClassId);
                      setSelectedClassId(nextClassId);
                    }}
                    className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {milestoneClasses.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} (Milestone Class)
                      </option>
                    ))}
                  </select>

                  {targetMatchesActiveClass && activeStudents.length > 0 && (
                    <select
                      value={previewStudentRow?.student.id || ""}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {activeStudents.map((stu) => (
                        <option key={stu.id} value={stu.id}>
                          {stu.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            <MilestoneCertificateBuilder
              mode="basic"
              organizationName={activeOrg.name}
              config={savedTargetConfig}
              targetKey={selectedMilestoneClass.id}
              canEdit={userSchoolRole.isPrincipalOrAdmin}
              onSaveConfig={async (next) => {
                const cleanNext = { ...next };
                delete cleanNext.perTargetConfigs;
                await persistOrgConfig({
                  ...config,
                  milestoneCertificateConfig: {
                    ...cleanNext,
                    perTargetConfigs: {
                      ...(config.milestoneCertificateConfig?.perTargetConfigs ||
                        {}),
                      [selectedMilestoneClass.id]: cleanNext,
                    },
                  },
                });
                showToast(
                  `Milestone certificate template saved for ${selectedMilestoneClass.name}.`,
                  "success",
                );
              }}
              recipientName={previewStudentRow?.student.name}
              milestoneEligible={passedOrPromoted}
              milestoneSummary={milestoneSummary}
              programOrClassLabel={[
                selectedMilestoneClass.name,
                targetMatchesActiveClass && activeArm?.name
                  ? `Arm ${activeArm.name}`
                  : "",
                activeSession?.name,
              ]
                .filter(Boolean)
                .join(" · ")}
              defaultQualificationTitle={defaultQual}
              resolvedQualificationType={
                selectedMilestoneClass.awardedQualificationType
              }
              resolvedQualificationTitle={
                selectedMilestoneClass.qualificationTitle
              }
              linkedMilestoneLabel={`${selectedMilestoneClass.name} Milestone Class`}
              certificateIdSeed={`${activeOrg.id}-${selectedMilestoneClass.id}-${previewStudentRow?.student.id || "TEMPLATE"}`}
            />
          </div>
        );
      })()}

      {/* Performance Telemetry & Term-over-Term Growth Curves */}
      {effectiveTab === "telemetry" && (() => {
        const scopeLabel = [
          activeClass?.name,
          activeArm?.name ? `Arm ${activeArm.name}` : "",
          activeSession?.name,
        ]
          .filter(Boolean)
          .join(" · ") || activeOrg.name;
        const schoolName = config.reportCardConfig?.schoolName || activeOrg.name;
        const matchingStudentId = userSchoolRole.isStudent
          ? activeStudents.find(
              (s) =>
                s.id === myUid ||
                (myEmail && (s.email || "").toLowerCase() === myEmail),
            )?.id || myUid
          : undefined;

        const summary = buildBasicHubTelemetry({
          scopeTitle: scopeLabel,
          records: sessionAllRecords,
          subjects: activeSubjects.map((s) => ({
            id: s.id,
            name: s.name,
            category: s.track,
          })),
          terms: (activeSession?.terms || []).map((t, idx) => ({
            id: t.id,
            name: t.name,
            order: idx + 1,
          })),
          armDocs: allOrgDocs.filter(
            (d) =>
              (!activeSession || d.sessionId === activeSession.id) &&
              (!activeClass || d.classId === activeClass.id) &&
              (!activeArm || d.armId === activeArm.id),
          ),
          rosterStudents: activeStudents.map((s) => ({
            id: s.id,
            name: s.name,
          })),
          studentFilterId: matchingStudentId,
        });

        if (userSchoolRole.isStudent) {
          const ownReport =
            summary.students.find((s) => s.studentId === matchingStudentId) ||
            summary.students[0] || {
              studentId: matchingStudentId || myUid || "student",
              studentName: currentUser?.name || "Student",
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
              institutionName={schoolName}
              ownerId={orgOwnerId || activeOrg.id}
              issuedBy={schoolName}
              scopeLabel={scopeLabel}
            />
          );
        }

        return (
          <PerformanceTelemetryPanel
            mode="instructor"
            classSummary={summary}
            institutionName={schoolName}
            ownerId={orgOwnerId || activeOrg.id}
            issuedBy={currentUser?.name || schoolName}
            scopeLabel={scopeLabel}
          />
        );
      })()}

      {/* Upgraded End-of-Year Class Promotion Modal */}
      <BasicClassPromotionModal
        isOpen={promotionModalOpen}
        onClose={() => setPromotionModalOpen(false)}
        config={config}
        orgOwnerId={orgOwnerId}
        externalTermRecords={sessionRecordsForPromo}
        initialClassId={activeClass?.id}
        initialArmId={activeArm?.id}
        activeArmStudents={activeStudents}
        performedBy={currentUser?.name || currentUser?.email}
        onApplyPromotion={handleApplyPromotion}
      />
    </div>
  );
};

export default BasicResultsHubPage;
