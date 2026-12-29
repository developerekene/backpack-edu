import React, { useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  Layers,
  Pencil,
  Plus,
  Save,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import type {
  HigherCourseCategory,
  HigherEducationConfig,
  HigherFeeItem,
  HigherGradeBand,
  HigherGradingScaleId,
  HigherLevelMilestone,
  HigherPeriodCadence,
} from "../../types";
import {
  buildPeriodsForCadence,
  createHigherEducationConfigFromPreset,
  createHigherGradingScale,
  HIGHER_EDUCATION_PRESETS,
} from "../../data/higherEducationPresets";
import {
  deriveCertificateHeaderText,
  deriveCertificateQualificationTitle,
  encodeCustomQualificationType,
  getCustomQualificationTypeText,
  getQualificationSelectValue,
  getQualificationTypeMeta,
  getQualificationTypeOptions,
  isCustomQualificationType,
  isHigherUniversityInstitution,
  isQualificationAllowedForOrg,
} from "../../lib/qualifications";

interface HigherEducationPresetEditorProps {
  countryCode: string;
  institutionPhase: string;
  institutionName?: string;
  currency?: string;
  config: HigherEducationConfig;
  onChange: (nextConfig: HigherEducationConfig) => void;
  compact?: boolean;
  onSaveSetup?: (nextConfig: HigherEducationConfig) => Promise<void> | void;
  savingSetup?: boolean;
  setupSavedNotice?: boolean;
}

const DEGREE_SUGGESTIONS = [
  "B.Sc",
  "B.Eng",
  "B.A",
  "B.Ed",
  "HND",
  "ND",
  "NCE",
  "MBBS",
  "LL.B",
  "M.Sc",
  "MBA",
  "PhD",
];

const LEVEL_PACKS: { label: string; levels: string[] }[] = [
  { label: "4-Yr (100L–400L)", levels: ["100L", "200L", "300L", "400L"] },
  {
    label: "5-Yr (100L–500L)",
    levels: ["100L", "200L", "300L", "400L", "500L"],
  },
  {
    label: "6-Yr (100L–600L)",
    levels: ["100L", "200L", "300L", "400L", "500L", "600L"],
  },
  { label: "ND/HND", levels: ["ND 1", "ND 2", "HND 1", "HND 2"] },
  { label: "Year 1–3", levels: ["Year 1", "Year 2", "Year 3"] },
];

export const HigherEducationPresetEditor: React.FC<
  HigherEducationPresetEditorProps
> = ({
  countryCode,
  institutionPhase,
  institutionName,
  currency,
  config,
  onChange,
  onSaveSetup,
  savingSetup = false,
  setupSavedNotice = false,
}) => {
  // Start expanded when structure is empty so users can add their own entries using examples.
  const [expanded, setExpanded] = useState(
    () => (config.faculties || []).length === 0,
  );
  const [section, setSection] = useState<
    "hierarchy" | "grading" | "tuition" | "labels"
  >("hierarchy");
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>("");
  const [selectedDeptId, setSelectedDeptId] = useState<string>("");
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");

  const [hasCustomized, setHasCustomized] = useState(false);
  const [pendingPresetConfirm, setPendingPresetConfirm] = useState<{
    presetId: string;
    label: string;
  } | null>(null);
  const [confirmClearFaculties, setConfirmClearFaculties] = useState(false);

  const [newFacultyName, setNewFacultyName] = useState("");
  const [newDeptName, setNewDeptName] = useState("");
  const [newProgramName, setNewProgramName] = useState("");
  const [newProgramDegree, setNewProgramDegree] = useState("B.Sc");
  const [newLevelName, setNewLevelName] = useState("");

  // Inline rename states
  const [renamingFaculty, setRenamingFaculty] = useState(false);
  const [renameFacultyDraft, setRenameFacultyDraft] = useState("");
  const [renamingDept, setRenamingDept] = useState(false);
  const [renameDeptDraft, setRenameDeptDraft] = useState("");
  const [renamingProgram, setRenamingProgram] = useState(false);
  const [renameProgramNameDraft, setRenameProgramNameDraft] = useState("");
  const [renameProgramDegreeDraft, setRenameProgramDegreeDraft] = useState("");

  // Course catalog add & inline edit
  const [newCourseCode, setNewCourseCode] = useState("");
  const [newCourseTitle, setNewCourseTitle] = useState("");
  const [newCourseUnits, setNewCourseUnits] = useState("3");
  const [newCourseCategory, setNewCourseCategory] =
    useState<HigherCourseCategory>("core");
  const [newCourseLevel, setNewCourseLevel] = useState("");
  const [newCoursePeriodIdx, setNewCoursePeriodIdx] = useState("1");
  const [newCoursePrereqs, setNewCoursePrereqs] = useState("");
  const [newCourseExamGateEnabled, setNewCourseExamGateEnabled] = useState(false);
  const [newCourseMinAttendance, setNewCourseMinAttendance] = useState("75");
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editCourseDraft, setEditCourseDraft] = useState<{
    code: string;
    title: string;
    creditUnits: number;
    level: string;
    periodIndex: number;
    category: HigherCourseCategory;
    examAttendanceGateEnabled?: boolean;
    minAttendanceForExamPercent?: number;
  } | null>(null);

  // Per-program Requirements & Required Documents
  const [newProgramReq, setNewProgramReq] = useState("");
  const [newProgramDoc, setNewProgramDoc] = useState("");

  // Tuition fee add
  const [newFeeName, setNewFeeName] = useState("");
  const [newFeeAmount, setNewFeeAmount] = useState("");
  const [newFeeSubaccount, setNewFeeSubaccount] = useState("");
  const [newFeeLabel, setNewFeeLabel] = useState("");

  // Multi-session add
  const [newSessionName, setNewSessionName] = useState("");

  const activeSession =
    config.sessions.find((s) => s.id === config.activeSessionId) ||
    config.sessions[0];

  const activeFaculty =
    config.faculties.find((f) => f.id === selectedFacultyId) ||
    config.faculties[0];
  const activeDept =
    activeFaculty?.departments.find((d) => d.id === selectedDeptId) ||
    activeFaculty?.departments[0];
  const activeProgram =
    activeDept?.programs.find((p) => p.id === selectedProgramId) ||
    activeDept?.programs[0];

  const resolvedCourseLevel =
    newCourseLevel || activeProgram?.levels?.[0] || "100L";

  const emitChange = (next: HigherEducationConfig, markCustom = true) => {
    if (markCustom) setHasCustomized(true);
    onChange({ ...next, updatedAt: new Date().toISOString() });
  };

  const applyPresetImmediately = (presetId: string) => {
    const fresh = createHigherEducationConfigFromPreset(countryCode, {
      presetId,
      institutionPhase,
      institutionName: institutionName || config.branding?.institutionName,
      currency: currency || config.tuitionConfig.currency,
    });
    fresh.students = config.students || [];
    fresh.branding = {
      ...fresh.branding,
      ...config.branding,
      institutionName:
        config.branding?.institutionName || institutionName || "",
    };
    setHasCustomized(false);
    setPendingPresetConfirm(null);
    setSelectedFacultyId("");
    setSelectedDeptId("");
    setSelectedProgramId("");
    onChange(fresh);
  };

  const handleRequestApplyPreset = (presetId: string, isReset = false) => {
    const presetMeta = HIGHER_EDUCATION_PRESETS.find((p) => p.id === presetId);
    const label = isReset
      ? `reset to ${presetMeta?.name || "preset defaults"}`
      : `switch to ${presetMeta?.name || presetId}`;
    if (hasCustomized || config.faculties.length > 2) {
      setPendingPresetConfirm({ presetId, label });
      return;
    }
    applyPresetImmediately(presetId);
  };

  const handleCadenceChange = (cadence: HigherPeriodCadence) => {
    const nowYear = new Date().getFullYear();
    const periods = buildPeriodsForCadence(cadence, nowYear);
    const nextSessions = config.sessions.map((s) =>
      s.id === activeSession?.id ? { ...s, periods } : s,
    );
    emitChange({
      ...config,
      periodCadence: cadence,
      activePeriodId: periods[0].id,
      sessions: nextSessions,
      labels: {
        ...config.labels,
        periodLabel:
          cadence === "trimester"
            ? "Trimester"
            : cadence === "quarter"
              ? "Quarter"
              : "Semester",
      },
    });
  };

  const handleScaleChange = (scaleId: HigherGradingScaleId) => {
    const freshScale = createHigherGradingScale(scaleId, {
      isPolytechnic:
        institutionPhase === "polytechnic" && config.presetId === "NG_NUC",
    });
    emitChange({
      ...config,
      gradingScale: freshScale,
    });
  };

  const handleAddFaculty = () => {
    const names = newFacultyName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) return;
    const now = Date.now();
    const added = names.map((name, idx) => ({
      id: `fac_${now}_${idx}`,
      name,
      unitType: config.labels.facultyLabel,
      departments: [],
    }));
    emitChange({
      ...config,
      faculties: [...config.faculties, ...added],
    });
    setSelectedFacultyId(added[0].id);
    setSelectedDeptId("");
    setSelectedProgramId("");
    setNewFacultyName("");
  };

  const handleSaveRenameFaculty = () => {
    if (!activeFaculty || !renameFacultyDraft.trim()) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? { ...f, name: renameFacultyDraft.trim() }
          : f,
      ),
    });
    setRenamingFaculty(false);
  };

  const handleDeleteFaculty = () => {
    if (!activeFaculty) return;
    const remaining = config.faculties.filter((f) => f.id !== activeFaculty.id);
    emitChange({ ...config, faculties: remaining });
    setSelectedFacultyId(remaining[0]?.id || "");
    setSelectedDeptId("");
    setSelectedProgramId("");
  };

  const handleAddDepartment = () => {
    if (!activeFaculty) return;
    const names = newDeptName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) return;
    const now = Date.now();
    const added = names.map((name, idx) => ({
      id: `dept_${now}_${idx}`,
      name,
      code: name.slice(0, 3).toUpperCase(),
      programs: [],
    }));
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? { ...f, departments: [...f.departments, ...added] }
          : f,
      ),
    });
    setSelectedDeptId(added[0].id);
    setSelectedProgramId("");
    setNewDeptName("");
  };

  const handleSaveRenameDept = () => {
    if (!activeFaculty || !activeDept || !renameDeptDraft.trim()) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      name: renameDeptDraft.trim(),
                      code: renameDeptDraft.trim().slice(0, 3).toUpperCase(),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
    setRenamingDept(false);
  };

  const handleDeleteDepartment = () => {
    if (!activeFaculty || !activeDept) return;
    const remainingDepts = activeFaculty.departments.filter(
      (d) => d.id !== activeDept.id,
    );
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id ? { ...f, departments: remainingDepts } : f,
      ),
    });
    setSelectedDeptId(remainingDepts[0]?.id || "");
    setSelectedProgramId("");
  };

  const handleAddProgram = () => {
    if (!activeFaculty || !activeDept) return;
    const names = newProgramName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) return;
    const now = Date.now();
    const defaultLevels: string[] = [];
    const added = names.map((name, idx) => ({
      id: `prog_${now}_${idx}`,
      name,
      degreeAward: newProgramDegree,
      durationYears: defaultLevels.length,
      levels: [...defaultLevels],
      minCreditsPerPeriod: activeProgram?.minCreditsPerPeriod ?? 15,
      maxCreditsPerPeriod: activeProgram?.maxCreditsPerPeriod ?? 24,
      graduationMinCredits: activeProgram?.graduationMinCredits ?? 120,
      courses: [],
    }));
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? { ...d, programs: [...d.programs, ...added] }
                  : d,
              ),
            }
          : f,
      ),
    });
    setSelectedProgramId(added[0].id);
    setNewProgramName("");
  };

  const handleSaveRenameProgram = () => {
    if (
      !activeFaculty ||
      !activeDept ||
      !activeProgram ||
      !renameProgramNameDraft.trim()
    )
      return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id
                          ? {
                              ...p,
                              name: renameProgramNameDraft.trim(),
                              degreeAward:
                                renameProgramDegreeDraft.trim() ||
                                p.degreeAward,
                            }
                          : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
    setRenamingProgram(false);
  };

  const handleDeleteProgram = () => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    const remainingProgs = activeDept.programs.filter(
      (p) => p.id !== activeProgram.id,
    );
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id ? { ...d, programs: remainingProgs } : d,
              ),
            }
          : f,
      ),
    });
    setSelectedProgramId(remainingProgs[0]?.id || "");
  };

  const updateActiveProgramLevels = (nextLevels: string[]) => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    const cleaned = Array.from(
      new Set(nextLevels.map((l) => l.trim()).filter(Boolean)),
    );
    if (cleaned.length === 0) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id
                          ? {
                              ...p,
                              levels: cleaned,
                              durationYears: cleaned.length,
                            }
                          : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
  };

  const handleAddLevel = () => {
    if (!activeProgram) return;
    const extras = newLevelName
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (extras.length === 0) return;
    updateActiveProgramLevels([...activeProgram.levels, ...extras]);
    setNewLevelName("");
  };

  const handleAddCourse = () => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    const code = newCourseCode.trim().toUpperCase();
    const title = newCourseTitle.trim();
    if (!code || !title) return;
    const prereqs = newCoursePrereqs
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const id = `hc_${Date.now()}`;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id
                          ? {
                              ...p,
                              courses: [
                                ...p.courses,
                                {
                                  id,
                                  code,
                                  title,
                                  creditUnits: Math.max(
                                    1,
                                    Number(newCourseUnits) || 3,
                                  ),
                                  category: newCourseCategory,
                                  level: resolvedCourseLevel,
                                  periodIndex: Math.max(
                                    1,
                                    Number(newCoursePeriodIdx) || 1,
                                  ),
                                  prerequisiteCodes: prereqs,
                                  examAttendanceGateEnabled: newCourseExamGateEnabled,
                                  minAttendanceForExamPercent: Math.max(
                                    1,
                                    Math.min(
                                      100,
                                      Number(newCourseMinAttendance) || 75,
                                    ),
                                  ),
                                },
                              ],
                            }
                          : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
    setNewCourseCode("");
    setNewCourseTitle("");
    setNewCoursePrereqs("");
    setNewCourseExamGateEnabled(false);
    setNewCourseMinAttendance("75");
  };

  const handleSaveEditCourse = (courseId: string) => {
    if (!activeFaculty || !activeDept || !activeProgram || !editCourseDraft)
      return;
    const code = editCourseDraft.code.trim().toUpperCase();
    const title = editCourseDraft.title.trim();
    if (!code || !title) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id
                          ? {
                              ...p,
                              courses: p.courses.map((c) =>
                                c.id === courseId
                                  ? {
                                      ...c,
                                      code,
                                      title,
                                      creditUnits: Math.max(
                                        1,
                                        Number(editCourseDraft.creditUnits) || 3,
                                      ),
                                      level: editCourseDraft.level,
                                      periodIndex: Math.max(
                                        1,
                                        Number(editCourseDraft.periodIndex) || 1,
                                      ),
                                      category: editCourseDraft.category,
                                      examAttendanceGateEnabled: Boolean(
                                        editCourseDraft.examAttendanceGateEnabled,
                                      ),
                                      minAttendanceForExamPercent: Math.max(
                                        1,
                                        Math.min(
                                          100,
                                          Number(
                                            editCourseDraft.minAttendanceForExamPercent,
                                          ) || 75,
                                        ),
                                      ),
                                    }
                                  : c,
                              ),
                            }
                          : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
    setEditingCourseId(null);
    setEditCourseDraft(null);
  };

  const handleToggleCourseExamGate = (
    courseId: string,
    enabled: boolean,
    minPercent?: number,
  ) => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id
                          ? {
                              ...p,
                              courses: p.courses.map((c) =>
                                c.id === courseId
                                  ? {
                                      ...c,
                                      examAttendanceGateEnabled: enabled,
                                      minAttendanceForExamPercent:
                                        minPercent ??
                                        c.minAttendanceForExamPercent ??
                                        75,
                                    }
                                  : c,
                              ),
                            }
                          : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
  };

  const updateActiveProgramRequirements = (patch: {
    requirements?: string[];
    requiredDocuments?: string[];
    levelMilestones?: HigherLevelMilestone[];
    certificationDetails?: string;
    refundPolicy?: string;
  }) => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id ? { ...p, ...patch } : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
  };

  const handleDeleteCourse = (courseId: string) => {
    if (!activeFaculty || !activeDept || !activeProgram) return;
    emitChange({
      ...config,
      faculties: config.faculties.map((f) =>
        f.id === activeFaculty.id
          ? {
              ...f,
              departments: f.departments.map((d) =>
                d.id === activeDept.id
                  ? {
                      ...d,
                      programs: d.programs.map((p) =>
                        p.id === activeProgram.id
                          ? {
                              ...p,
                              courses: p.courses.filter(
                                (c) => c.id !== courseId,
                              ),
                            }
                          : p,
                      ),
                    }
                  : d,
              ),
            }
          : f,
      ),
    });
  };

  const handleUpdateBand = (idx: number, patch: Partial<HigherGradeBand>) => {
    const nextBands = config.gradingScale.bands.map((b, i) =>
      i === idx ? { ...b, ...patch } : b,
    );
    emitChange({
      ...config,
      gradingScale: {
        ...config.gradingScale,
        bands: nextBands,
      },
    });
  };

  const handleAddBand = () => {
    const nextBand: HigherGradeBand = {
      grade: "P",
      minScore: 40,
      maxScore: 44,
      gradePoint: 1.0,
      remark: "Pass",
      isPassing: true,
    };
    emitChange({
      ...config,
      gradingScale: {
        ...config.gradingScale,
        bands: [...config.gradingScale.bands, nextBand],
      },
    });
  };

  const handleDeleteBand = (idx: number) => {
    if (config.gradingScale.bands.length <= 1) return;
    emitChange({
      ...config,
      gradingScale: {
        ...config.gradingScale,
        bands: config.gradingScale.bands.filter((_, i) => i !== idx),
      },
    });
  };

  const handleUpdateFeeItem = (
    itemId: string,
    patch: Partial<HigherFeeItem>,
  ) => {
    emitChange({
      ...config,
      tuitionConfig: {
        ...config.tuitionConfig,
        feeItems: config.tuitionConfig.feeItems.map((it) =>
          it.id === itemId ? { ...it, ...patch } : it,
        ),
      },
    });
  };

  const handleAddFeeItem = () => {
    const name = newFeeName.trim();
    if (!name) return;
    const item: HigherFeeItem = {
      id: `fee_${Date.now()}`,
      name,
      category: "other",
      amount: Math.max(0, Number(newFeeAmount) || 0),
      cadence: config.tuitionConfig.billingCadence,
      requiredForRegistration: false,
      requiredForExamClearance: true,
      paystackSubaccountCode: newFeeSubaccount.trim() || undefined,
      paystackAccountLabel: newFeeLabel.trim() || "University Bursary",
    };
    emitChange({
      ...config,
      tuitionConfig: {
        ...config.tuitionConfig,
        feeItems: [...config.tuitionConfig.feeItems, item],
      },
    });
    setNewFeeName("");
    setNewFeeAmount("");
    setNewFeeSubaccount("");
    setNewFeeLabel("");
  };

  const handleAddSession = () => {
    const trimmed = newSessionName.trim();
    if (!trimmed) return;
    const yearMatch = trimmed.match(/\d{4}/);
    const startYear = yearMatch ? Number(yearMatch[0]) : new Date().getFullYear();
    const periods = buildPeriodsForCadence(config.periodCadence, startYear);
    const id = `hsess_${Date.now()}`;
    emitChange({
      ...config,
      activeSessionId: id,
      activePeriodId: periods[0]?.id || config.activePeriodId,
      sessions: [
        ...config.sessions,
        {
          id,
          name: trimmed,
          periods,
        },
      ],
    });
    setNewSessionName("");
  };

  const handleDeleteSession = (sessionId: string) => {
    if (config.sessions.length <= 1) return;
    const remaining = config.sessions.filter((s) => s.id !== sessionId);
    const nextActive =
      config.activeSessionId === sessionId
        ? remaining[0]
        : remaining.find((s) => s.id === config.activeSessionId) ||
          remaining[0];
    emitChange({
      ...config,
      activeSessionId: nextActive.id,
      activePeriodId: nextActive.periods[0]?.id || config.activePeriodId,
      sessions: remaining,
    });
  };

  const totalPrograms = config.faculties.reduce(
    (s, f) => s + f.departments.reduce((ds, d) => ds + d.programs.length, 0),
    0,
  );
  const totalCourses = config.faculties.reduce(
    (s, f) =>
      s +
      f.departments.reduce(
        (ds, d) => ds + d.programs.reduce((ps, p) => ps + p.courses.length, 0),
        0,
      ),
    0,
  );

  return (
    <div className="rounded-2xl border border-[#b8daf4] dark:border-[#1e3a52] bg-[#f8fbfe] dark:bg-[#0d1f2d] p-5 space-y-5">
      {/* Header Summary */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[#0078d4] dark:text-[#04a4ec]">
            <GraduationCap className="w-5 h-5 shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading leading-snug">
              Higher Education Academic Structure &amp; Governance
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Nothing is pre-filled for you. Use the examples below to add your
            organisation&apos;s own {config.labels.facultyLabel.toLowerCase()}s,
            departments, programmes, grading scale, exam rules, and fees.
          </p>
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {config.faculties.length} {config.labels.facultyLabel}s ·{" "}
            {totalPrograms} Programmes · {totalCourses} Catalogue Courses ·{" "}
            {config.gradingScale.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{expanded ? "Hide Details" : "Configure Structure"}</span>
          </button>
        </div>
      </div>

      {/* Inline Preset Switch / Reset Confirmation (Never silently overwrite custom edits) */}
      {pendingPresetConfirm && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              Are you sure you want to{" "}
              <strong>{pendingPresetConfirm.label}</strong>? This replaces your
              current {config.labels.facultyLabel.toLowerCase()}s, programmes,
              grading scale, and fee items (enrolled students are kept).
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPendingPresetConfirm(null)}
              className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              Keep Current
            </button>
            <button
              type="button"
              onClick={() =>
                applyPresetImmediately(pendingPresetConfirm.presetId)
              }
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
            >
              Yes, Replace
            </button>
          </div>
        </div>
      )}

      {/* Quick-Start Row: Regional Framework + Active Session + Term Cadence */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Regional Grading &amp; Naming Reference
          </label>
          <select
            value={config.presetId}
            onChange={(e) => handleRequestApplyPreset(e.target.value, false)}
            className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
          >
            {HIGHER_EDUCATION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Active Academic Session
          </label>
          <input
            type="text"
            value={activeSession?.name || ""}
            onChange={(e) => {
              const val = e.target.value;
              emitChange({
                ...config,
                sessions: config.sessions.map((s) =>
                  s.id === activeSession?.id ? { ...s, name: val } : s,
                ),
              });
            }}
            placeholder="Example: 2026/2027 Academic Session"
            className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
            Academic Term Cadence
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl">
            {(
              ["semester", "trimester", "quarter"] as HigherPeriodCadence[]
            ).map((cad) => (
              <button
                key={cad}
                type="button"
                onClick={() => handleCadenceChange(cad)}
                className={`py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer transition ${
                  config.periodCadence === cad
                    ? "bg-[#0078d4] text-white"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {cad}s
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Faculty Overview Strip (click any faculty to jump straight into editing it) */}
      {!expanded && config.faculties.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-bold text-slate-500 dark:text-slate-400 mr-1">
            Configured {config.labels.facultyLabel}s:
          </span>
          {config.faculties.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setSelectedFacultyId(f.id);
                setSelectedDeptId("");
                setSelectedProgramId("");
                setSection("hierarchy");
                setExpanded(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#0078d4] font-semibold cursor-pointer"
            >
              {f.name} ({f.departments.length} dept
              {f.departments.length === 1 ? "" : "s"})
            </button>
          ))}
        </div>
      )}

      {expanded && (
        <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700/80">
          {/* Sub-section Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl w-fit">
            {[
              {
                id: "hierarchy" as const,
                label: `${config.labels.facultyLabel}s, Programmes & Courses`,
                icon: Building2,
              },
              {
                id: "grading" as const,
                label: "Grading Scale & GPA",
                icon: BookOpen,
              },
              {
                id: "tuition" as const,
                label: "Tuition, Levies & Fee Routing",
                icon: CreditCard,
              },
              {
                id: "labels" as const,
                label: "Terminology & Sessions",
                icon: Layers,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                    section === tab.id
                      ? "bg-[#0078d4] text-white"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* SECTION 1: ACADEMIC HIERARCHY */}
          {section === "hierarchy" && (
            <div className="space-y-4">
              {/* Examples & clear option */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                <span>
                  <strong>Examples:</strong> Add {config.labels.facultyLabel}s
                  like{" "}
                  <span className="font-mono text-slate-800 dark:text-slate-100">
                    Faculty of Science, Faculty of Engineering, School of Law
                  </span>
                  , then add Departments (e.g.{" "}
                  <span className="font-mono text-slate-800 dark:text-slate-100">
                    Computer Science
                  </span>
                  ) and Programmes (e.g.{" "}
                  <span className="font-mono text-slate-800 dark:text-slate-100">
                    B.Sc Computer Science
                  </span>
                  ). Separate multiple names with commas.
                </span>
                {config.faculties.length > 0 && !confirmClearFaculties && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearFaculties(true)}
                    className="text-rose-600 dark:text-rose-400 hover:underline font-semibold cursor-pointer"
                  >
                    Clear All {config.labels.facultyLabel}s
                  </button>
                )}
                {confirmClearFaculties && (
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-rose-700 dark:text-rose-300">
                      Clear all sample {config.labels.facultyLabel.toLowerCase()}
                      s?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        emitChange({ ...config, faculties: [] });
                        setSelectedFacultyId("");
                        setSelectedDeptId("");
                        setSelectedProgramId("");
                        setConfirmClearFaculties(false);
                      }}
                      className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      Yes, Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearFaculties(false)}
                      className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-600 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* 1. Faculty / School / College */}
                <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      1. {config.labels.facultyLabel} ({config.faculties.length}
                      )
                    </label>
                    {activeFaculty && !renamingFaculty && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenameFacultyDraft(activeFaculty.name);
                            setRenamingFaculty(true);
                          }}
                          title={`Rename ${config.labels.facultyLabel}`}
                          className="p-1 text-slate-400 hover:text-[#0078d4] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteFaculty}
                          title={`Delete ${config.labels.facultyLabel}`}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {renamingFaculty && activeFaculty ? (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={renameFacultyDraft}
                        onChange={(e) => setRenameFacultyDraft(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === "Enter" && handleSaveRenameFaculty()
                        }
                        className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-[#0078d4] rounded-lg px-2 py-1 text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={handleSaveRenameFaculty}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                        title="Save name"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingFaculty(false)}
                        className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <select
                      value={activeFaculty?.id || ""}
                      onChange={(e) => {
                        setSelectedFacultyId(e.target.value);
                        setSelectedDeptId("");
                        setSelectedProgramId("");
                        setRenamingFaculty(false);
                        setRenamingDept(false);
                        setRenamingProgram(false);
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                    >
                      {config.faculties.length === 0 && (
                        <option value="">
                          No {config.labels.facultyLabel.toLowerCase()}s yet
                        </option>
                      )}
                      {config.faculties.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newFacultyName}
                      onChange={(e) => setNewFacultyName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddFaculty()}
                      placeholder={`Example: Faculty of Science, Faculty of Arts`}
                      className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddFaculty}
                      className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 2. Department */}
                <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      2. {config.labels.departmentLabel} (
                      {activeFaculty?.departments.length || 0})
                    </label>
                    {activeDept && !renamingDept && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenameDeptDraft(activeDept.name);
                            setRenamingDept(true);
                          }}
                          title={`Rename ${config.labels.departmentLabel}`}
                          className="p-1 text-slate-400 hover:text-[#0078d4] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteDepartment}
                          title={`Delete ${config.labels.departmentLabel}`}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {renamingDept && activeDept ? (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={renameDeptDraft}
                        onChange={(e) => setRenameDeptDraft(e.target.value)}
                        onKeyDown={(e) =>
                          e.key === "Enter" && handleSaveRenameDept()
                        }
                        className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-[#0078d4] rounded-lg px-2 py-1 text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={handleSaveRenameDept}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingDept(false)}
                        className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <select
                      value={activeDept?.id || ""}
                      onChange={(e) => {
                        setSelectedDeptId(e.target.value);
                        setSelectedProgramId("");
                        setRenamingDept(false);
                        setRenamingProgram(false);
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                    >
                      {(activeFaculty?.departments || []).length === 0 && (
                        <option value="">
                          No {config.labels.departmentLabel.toLowerCase()}s yet
                        </option>
                      )}
                      {(activeFaculty?.departments || []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newDeptName}
                      onChange={(e) => setNewDeptName(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && handleAddDepartment()
                      }
                      disabled={!activeFaculty}
                      placeholder={
                        activeFaculty
                          ? `Example: Computer Science, Mathematics`
                          : `Add a ${config.labels.facultyLabel} first`
                      }
                      className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={handleAddDepartment}
                      disabled={!activeFaculty}
                      className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 3. Program / Degree */}
                <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      3. {config.labels.programLabel} (
                      {activeDept?.programs.length || 0})
                    </label>
                    {activeProgram && !renamingProgram && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenameProgramNameDraft(activeProgram.name);
                            setRenameProgramDegreeDraft(
                              activeProgram.degreeAward,
                            );
                            setRenamingProgram(true);
                          }}
                          title={`Rename ${config.labels.programLabel}`}
                          className="p-1 text-slate-400 hover:text-[#0078d4] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteProgram}
                          title={`Delete ${config.labels.programLabel}`}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {renamingProgram && activeProgram ? (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={renameProgramDegreeDraft}
                        onChange={(e) =>
                          setRenameProgramDegreeDraft(e.target.value)
                        }
                        placeholder="B.Sc"
                        className="w-16 bg-slate-50 dark:bg-[#0a1824] border border-[#0078d4] rounded-lg px-1.5 py-1 text-xs font-bold"
                      />
                      <input
                        type="text"
                        value={renameProgramNameDraft}
                        onChange={(e) =>
                          setRenameProgramNameDraft(e.target.value)
                        }
                        onKeyDown={(e) =>
                          e.key === "Enter" && handleSaveRenameProgram()
                        }
                        className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-[#0078d4] rounded-lg px-2 py-1 text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={handleSaveRenameProgram}
                        className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingProgram(false)}
                        className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <select
                      value={activeProgram?.id || ""}
                      onChange={(e) => {
                        setSelectedProgramId(e.target.value);
                        setRenamingProgram(false);
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                    >
                      {(activeDept?.programs || []).length === 0 && (
                        <option value="">
                          No {config.labels.programLabel.toLowerCase()}s yet
                        </option>
                      )}
                      {(activeDept?.programs || []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.degreeAward} {p.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex gap-1.5">
                    <select
                      value={newProgramDegree}
                      onChange={(e) => setNewProgramDegree(e.target.value)}
                      className="w-20 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold"
                    >
                      {DEGREE_SUGGESTIONS.map((deg) => (
                        <option key={deg} value={deg}>
                          {deg}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newProgramName}
                      onChange={(e) => setNewProgramName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddProgram()}
                      disabled={!activeDept}
                      placeholder={
                        activeDept
                          ? "Example: Computer Science"
                          : `Add ${config.labels.departmentLabel} first`
                      }
                      className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={handleAddProgram}
                      disabled={!activeDept}
                      className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Program Levels, Credit Caps & Course Catalog */}
              {activeProgram && activeFaculty && activeDept && (
                <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
                  {/* Program Levels Editor (100L-400L, 500L, 600L, ND/HND, custom) */}
                  <div className="space-y-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {activeProgram.degreeAward} {activeProgram.name} —{" "}
                        {config.labels.levelLabel}s (
                        {activeProgram.levels.length})
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-500 mr-1">
                          Examples (click to add):
                        </span>
                        {LEVEL_PACKS.map((pack) => (
                          <button
                            key={pack.label}
                            type="button"
                            onClick={() =>
                              updateActiveProgramLevels(pack.levels)
                            }
                            className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#0078d4] hover:text-[#0078d4] cursor-pointer"
                          >
                            + {pack.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeProgram.levels.length === 0 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        No {config.labels.levelLabel.toLowerCase()}s added yet.
                        Type your own below (e.g.{" "}
                        <span className="font-mono">100L</span>,{" "}
                        <span className="font-mono">Year 1</span>,{" "}
                        <span className="font-mono">ND 1</span>) or click an
                        example above.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeProgram.levels.map((lv) => (
                        <span
                          key={lv}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                        >
                          <span>{lv}</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveProgramLevels(
                                activeProgram.levels.filter((x) => x !== lv),
                              )
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            title={`Remove ${lv}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="text"
                          value={newLevelName}
                          onChange={(e) => setNewLevelName(e.target.value)}
                          onKeyDown={(e) =>
                            e.key === "Enter" && handleAddLevel()
                          }
                          placeholder={`Example: 100L`}
                          className="w-36 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddLevel}
                          className="px-2 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Milestone Levels & Awarded Qualifications (Zero Carryover Required) */}
                    {activeProgram.levels.length > 0 && (() => {
                      const effectiveHigherPhase =
                        config.institutionPhase || institutionPhase;
                      const higherQualOptions = getQualificationTypeOptions({
                        orgType: "higher",
                        institutionPhase: effectiveHigherPhase,
                      });
                      const isUniversityPhase = isHigherUniversityInstitution(
                        "higher",
                        effectiveHigherPhase,
                      );
                      const existingMilestones = activeProgram.levelMilestones || [];
                      const defaultHigherQualType = isUniversityPhase
                        ? "bachelors"
                        : higherQualOptions[0]?.value || "diploma";

                      const toggleLevelMilestone = (level: string, enabled: boolean) => {
                        if (!enabled) {
                          updateActiveProgramRequirements({
                            levelMilestones: existingMilestones.filter(
                              (m) => m.level !== level,
                            ),
                          });
                          return;
                        }
                        if (existingMilestones.some((m) => m.level === level)) return;
                        const levelLower = level.toLowerCase();
                        const inferredType =
                          levelLower.includes("hnd")
                            ? "hnd"
                            : levelLower.includes("nd")
                              ? "nd"
                              : levelLower.includes("nce")
                                ? "nce"
                                : defaultHigherQualType;
                        const safeType = higherQualOptions.some(
                          (o) => o.value === inferredType,
                        )
                          ? inferredType
                          : higherQualOptions[0]?.value || "certificate";
                        const defaultTitle = `${activeProgram.degreeAward || ""} ${activeProgram.name}`.trim();
                        updateActiveProgramRequirements({
                          levelMilestones: [
                            ...existingMilestones,
                            {
                              level,
                              awardedQualificationType: safeType,
                              qualificationTitle: defaultTitle,
                              requireZeroCarryovers: true,
                            },
                          ],
                        });
                      };

                      const updateLevelMilestone = (
                        level: string,
                        patch: Partial<HigherLevelMilestone>,
                      ) => {
                        updateActiveProgramRequirements({
                          levelMilestones: existingMilestones.map((m) =>
                            m.level === level
                              ? { ...m, ...patch, requireZeroCarryovers: true }
                              : m,
                          ),
                        });
                      };

                      return (
                        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                              <Award className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                              <span>
                                Milestone Levels &amp; Awarded Qualifications (Without Carryover)
                              </span>
                            </span>
                            {!isUniversityPhase && (
                              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                Higher degrees require University phase
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Select which {config.labels.levelLabel.toLowerCase()}(s) award a qualification upon completion with zero carryovers. Certificate Header Text and Qualification Title populate automatically in the Higher Ed Portal.
                          </p>

                          <div className="space-y-2">
                            {activeProgram.levels.map((lv) => {
                              const linked = existingMilestones.find(
                                (m) => m.level === lv,
                              );
                              return (
                                <div
                                  key={`ms_${lv}`}
                                  className={`p-3 rounded-xl border transition ${
                                    linked
                                      ? "bg-[#f0f7fd]/70 dark:bg-[#0a1824] border-[#b8daf4] dark:border-[#254b68]"
                                      : "bg-slate-50/60 dark:bg-[#0a1824]/50 border-slate-200 dark:border-slate-800"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(linked)}
                                        onChange={(e) =>
                                          toggleLevelMilestone(lv, e.target.checked)
                                        }
                                        className="w-4 h-4 accent-[#0078d4] rounded cursor-pointer"
                                      />
                                      <span>
                                        {lv} Milestone Qualification
                                      </span>
                                    </label>
                                    {linked && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                        Zero Carryover Required
                                      </span>
                                    )}
                                  </div>

                                  {linked && (() => {
                                    const safeLinkedQualType =
                                      isQualificationAllowedForOrg(
                                        linked.awardedQualificationType,
                                        {
                                          orgType: "higher",
                                          institutionPhase: effectiveHigherPhase,
                                        },
                                      )
                                        ? linked.awardedQualificationType
                                        : defaultHigherQualType;
                                    const linkedSelectVal =
                                      getQualificationSelectValue(safeLinkedQualType);
                                    const isLinkedCustom =
                                      isCustomQualificationType(safeLinkedQualType);
                                    const linkedCustomText =
                                      getCustomQualificationTypeText(safeLinkedQualType);
                                    return (
                                    <div className="mt-2.5 space-y-2.5">
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        <div>
                                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                                            Awarded Qualification Type
                                          </label>
                                          <select
                                            value={linkedSelectVal}
                                            onChange={(e) =>
                                              updateLevelMilestone(lv, {
                                                awardedQualificationType:
                                                  e.target.value === "other"
                                                    ? encodeCustomQualificationType(linkedCustomText)
                                                    : e.target.value,
                                              })
                                            }
                                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                                          >
                                            {higherQualOptions.map((opt) => (
                                              <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                              </option>
                                            ))}
                                          </select>
                                          {isLinkedCustom && (
                                            <div className="mt-2 p-2.5 rounded-lg bg-[#f0f7fd] dark:bg-[#0d2233] border border-[#b7dcf7] dark:border-[#1e4666] space-y-1">
                                              <label className="block text-[10px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec]">
                                                Specify Custom Qualification / Credential Type *
                                              </label>
                                              <input
                                                type="text"
                                                value={linkedCustomText}
                                                onChange={(e) =>
                                                  updateLevelMilestone(lv, {
                                                    awardedQualificationType:
                                                      encodeCustomQualificationType(e.target.value),
                                                  })
                                                }
                                                placeholder="Type the exact qualification type (e.g. Postgraduate Research Fellowship)"
                                                className="w-full bg-white dark:bg-slate-900 border border-[#0078d4]/40 dark:border-[#04a4ec]/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30"
                                              />
                                              {!linkedCustomText.trim() && (
                                                <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                                  Please explicitly type the custom qualification or credential type above.
                                                </p>
                                              )}
                                            </div>
                                          )}
                                        </div>

                                        <div>
                                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                                            Qualification Title
                                          </label>
                                          <input
                                            type="text"
                                            value={linked.qualificationTitle}
                                            onChange={(e) =>
                                              updateLevelMilestone(lv, {
                                                qualificationTitle: e.target.value,
                                              })
                                            }
                                            placeholder={
                                              getQualificationTypeMeta(
                                                safeLinkedQualType,
                                              )?.titlePlaceholder ||
                                              `e.g. ${activeProgram.degreeAward} in ${activeProgram.name}`
                                            }
                                            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                                          />
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                                        <div>
                                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                            Auto Certificate Header Text
                                          </span>
                                          <span className="font-bold text-slate-800 dark:text-slate-100">
                                            {deriveCertificateHeaderText(
                                              safeLinkedQualType,
                                            )}
                                          </span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                            Auto Certificate Qualification Title
                                          </span>
                                          <span className="font-bold text-slate-800 dark:text-slate-100">
                                            {deriveCertificateQualificationTitle(
                                              linked.qualificationTitle,
                                              safeLinkedQualType,
                                              `${activeProgram.degreeAward} in ${activeProgram.name}`,
                                            )}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                    );
                                  })()}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Program Certification & Digital Credentials Description + Refund Policy & Guarantee Window */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Certification &amp; Digital Credentials Description ({activeProgram.degreeAward} {activeProgram.name})
                      </label>
                      <textarea
                        rows={3}
                        value={activeProgram.certificationDetails || ""}
                        onChange={(e) =>
                          updateActiveProgramRequirements({
                            certificationDetails: e.target.value,
                          })
                        }
                        placeholder="Describe the qualification certificate, digital transcript, Senate verification ID, or accreditation details..."
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white leading-relaxed"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Refund Policy &amp; Guarantee Window ({activeProgram.degreeAward} {activeProgram.name})
                      </label>
                      <textarea
                        rows={3}
                        value={activeProgram.refundPolicy || ""}
                        onChange={(e) =>
                          updateActiveProgramRequirements({
                            refundPolicy: e.target.value,
                          })
                        }
                        placeholder="e.g. Tuition refund available within 14 days of semester registration before add/drop closes."
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white leading-relaxed"
                      />
                    </div>
                  </div>

                  {/* Program Credit Caps */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Min {config.labels.creditUnitLabel} /{" "}
                        {config.labels.periodLabel}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={activeProgram.minCreditsPerPeriod}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          emitChange({
                            ...config,
                            faculties: config.faculties.map((f) =>
                              f.id === activeFaculty.id
                                ? {
                                    ...f,
                                    departments: f.departments.map((d) =>
                                      d.id === activeDept.id
                                        ? {
                                            ...d,
                                            programs: d.programs.map((p) =>
                                              p.id === activeProgram.id
                                                ? {
                                                    ...p,
                                                    minCreditsPerPeriod: val,
                                                  }
                                                : p,
                                            ),
                                          }
                                        : d,
                                    ),
                                  }
                                : f,
                            ),
                          });
                        }}
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Max {config.labels.creditUnitLabel} /{" "}
                        {config.labels.periodLabel}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={activeProgram.maxCreditsPerPeriod}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          emitChange({
                            ...config,
                            faculties: config.faculties.map((f) =>
                              f.id === activeFaculty.id
                                ? {
                                    ...f,
                                    departments: f.departments.map((d) =>
                                      d.id === activeDept.id
                                        ? {
                                            ...d,
                                            programs: d.programs.map((p) =>
                                              p.id === activeProgram.id
                                                ? {
                                                    ...p,
                                                    maxCreditsPerPeriod: val,
                                                  }
                                                : p,
                                            ),
                                          }
                                        : d,
                                    ),
                                  }
                                : f,
                            ),
                          });
                        }}
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Graduation Min {config.labels.creditUnitLabel}
                      </label>
                      <input
                        type="number"
                        min={10}
                        value={activeProgram.graduationMinCredits}
                        onChange={(e) => {
                          const val = Math.max(
                            10,
                            Number(e.target.value) || 120,
                          );
                          emitChange({
                            ...config,
                            faculties: config.faculties.map((f) =>
                              f.id === activeFaculty.id
                                ? {
                                    ...f,
                                    departments: f.departments.map((d) =>
                                      d.id === activeDept.id
                                        ? {
                                            ...d,
                                            programs: d.programs.map((p) =>
                                              p.id === activeProgram.id
                                                ? {
                                                    ...p,
                                                    graduationMinCredits: val,
                                                  }
                                                : p,
                                            ),
                                          }
                                        : d,
                                    ),
                                  }
                                : f,
                            ),
                          });
                        }}
                        className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Course Catalog Add Row */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <strong className="text-slate-700 dark:text-slate-200">
                        Course Catalogue:
                      </strong>{" "}
                      Add courses for this programme (example:{" "}
                      <span className="font-mono">CSC 101</span> —{" "}
                      <span className="font-mono">
                        Introduction to Computer Science
                      </span>
                      , 3 units).
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Course Code
                        </label>
                        <input
                          type="text"
                          value={newCourseCode}
                          onChange={(e) => setNewCourseCode(e.target.value)}
                          placeholder="CSC 301"
                          className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Course Title
                        </label>
                        <input
                          type="text"
                          value={newCourseTitle}
                          onChange={(e) => setNewCourseTitle(e.target.value)}
                          placeholder="Operating Systems"
                          className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Units
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={newCourseUnits}
                          onChange={(e) => setNewCourseUnits(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          Tag
                        </label>
                        <select
                          value={newCourseCategory}
                          onChange={(e) =>
                            setNewCourseCategory(
                              e.target.value as HigherCourseCategory,
                            )
                          }
                          className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-semibold"
                        >
                          <option value="core">Core (Compulsory)</option>
                          <option value="elective">Elective</option>
                          <option value="gst">General Studies (GST)</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                          {config.labels.levelLabel} &amp; Period
                        </label>
                        <div className="flex gap-1">
                          <select
                            value={resolvedCourseLevel}
                            onChange={(e) => setNewCourseLevel(e.target.value)}
                            className="w-1/2 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-1.5 text-[11px]"
                          >
                            {activeProgram.levels.map((lv) => (
                              <option key={lv} value={lv}>
                                {lv}
                              </option>
                            ))}
                          </select>
                          <select
                            value={newCoursePeriodIdx}
                            onChange={(e) =>
                              setNewCoursePeriodIdx(e.target.value)
                            }
                            className="w-1/2 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-1.5 text-[11px]"
                          >
                            {(activeSession?.periods || []).map((p) => (
                              <option key={p.id} value={String(p.index)}>
                                P{p.index}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="sm:col-span-2 flex gap-1">
                        <input
                          type="text"
                          value={newCoursePrereqs}
                          onChange={(e) => setNewCoursePrereqs(e.target.value)}
                          placeholder="Prereq: CSC 101"
                          className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddCourse}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newCourseExamGateEnabled}
                          onChange={(e) =>
                            setNewCourseExamGateEnabled(e.target.checked)
                          }
                          className="rounded border-slate-300 text-[#0078d4]"
                        />
                        <span>Gate Exam by Attendance for this course</span>
                      </label>
                      {newCourseExamGateEnabled && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-slate-500 font-semibold">
                            Min %:
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={newCourseMinAttendance}
                            onChange={(e) =>
                              setNewCourseMinAttendance(e.target.value)
                            }
                            className="w-16 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums text-center"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Course Catalog List */}
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-lg">
                    {activeProgram.courses.length === 0 && (
                      <div className="px-3 py-4 text-center text-xs text-slate-400">
                        No catalogue courses added yet — courses published under
                        this programme will automatically appear here.
                      </div>
                    )}
                    {activeProgram.courses.map((c) => {
                      const isEditing = editingCourseId === c.id && editCourseDraft;
                      if (isEditing) {
                        return (
                          <div
                            key={c.id}
                            className="px-3 py-2 flex flex-wrap items-center gap-1.5 text-xs bg-slate-50 dark:bg-[#0a1824]"
                          >
                            <input
                              type="text"
                              value={editCourseDraft.code}
                              onChange={(e) =>
                                setEditCourseDraft({
                                  ...editCourseDraft,
                                  code: e.target.value,
                                })
                              }
                              className="w-20 bg-white dark:bg-[#0f2231] border border-slate-300 dark:border-slate-600 rounded px-1.5 py-1 text-xs font-mono font-bold"
                            />
                            <input
                              type="text"
                              value={editCourseDraft.title}
                              onChange={(e) =>
                                setEditCourseDraft({
                                  ...editCourseDraft,
                                  title: e.target.value,
                                })
                              }
                              className="flex-1 min-w-[140px] bg-white dark:bg-[#0f2231] border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-xs"
                            />
                            <input
                              type="number"
                              min={1}
                              value={editCourseDraft.creditUnits}
                              onChange={(e) =>
                                setEditCourseDraft({
                                  ...editCourseDraft,
                                  creditUnits: Math.max(
                                    1,
                                    Number(e.target.value) || 1,
                                  ),
                                })
                              }
                              className="w-14 bg-white dark:bg-[#0f2231] border border-slate-300 dark:border-slate-600 rounded px-1.5 py-1 text-xs font-bold tabular-nums"
                            />
                            <select
                              value={editCourseDraft.level}
                              onChange={(e) =>
                                setEditCourseDraft({
                                  ...editCourseDraft,
                                  level: e.target.value,
                                })
                              }
                              className="bg-white dark:bg-[#0f2231] border border-slate-300 dark:border-slate-600 rounded px-1.5 py-1 text-xs"
                            >
                              {activeProgram.levels.map((lv) => (
                                <option key={lv} value={lv}>
                                  {lv}
                                </option>
                              ))}
                            </select>
                            <label className="inline-flex items-center gap-1 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0f2231] text-[11px] font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(
                                  editCourseDraft.examAttendanceGateEnabled,
                                )}
                                onChange={(e) =>
                                  setEditCourseDraft({
                                    ...editCourseDraft,
                                    examAttendanceGateEnabled: e.target.checked,
                                  })
                                }
                              />
                              <span>Exam Gate</span>
                            </label>
                            {editCourseDraft.examAttendanceGateEnabled && (
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={
                                  editCourseDraft.minAttendanceForExamPercent ?? 75
                                }
                                onChange={(e) =>
                                  setEditCourseDraft({
                                    ...editCourseDraft,
                                    minAttendanceForExamPercent: Math.max(
                                      1,
                                      Math.min(100, Number(e.target.value) || 75),
                                    ),
                                  })
                                }
                                title="Min Attendance %"
                                className="w-14 bg-white dark:bg-[#0f2231] border border-slate-300 dark:border-slate-600 rounded px-1.5 py-1 text-xs font-bold tabular-nums text-center"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleSaveEditCourse(c.id)}
                              className="p-1.5 rounded bg-emerald-600 text-white cursor-pointer"
                              title="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCourseId(null);
                                setEditCourseDraft(null);
                              }}
                              className="p-1.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={c.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {c.code}
                            </span>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span className="text-slate-700 dark:text-slate-200">
                              {c.title}
                            </span>
                            <div className="text-[11px] text-slate-500">
                              {c.level} · {config.labels.periodLabel}{" "}
                              {c.periodIndex} · {c.category.toUpperCase()} ·{" "}
                              {c.creditUnits} units
                              {c.prerequisiteCodes.length > 0
                                ? ` · Prereq: ${c.prerequisiteCodes.join(", ")}`
                                : ""}
                              {c.examAttendanceGateEnabled
                                ? ` · Exam Gate ≥ ${c.minAttendanceForExamPercent ?? 75}%`
                                : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleCourseExamGate(
                                  c.id,
                                  !c.examAttendanceGateEnabled,
                                  c.minAttendanceForExamPercent ?? 75,
                                )
                              }
                              title="Toggle Exam Attendance Gate for this course"
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer border transition ${
                                c.examAttendanceGateEnabled
                                  ? "bg-[#0078d4]/10 border-[#0078d4]/30 text-[#0078d4] dark:text-[#04a4ec]"
                                  : "bg-slate-50 dark:bg-[#0a1824] border-slate-200 dark:border-slate-700 text-slate-500"
                              }`}
                            >
                              {c.examAttendanceGateEnabled
                                ? `Exam Gate: ${c.minAttendanceForExamPercent ?? 75}%`
                                : "Exam Gate: Off"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCourseId(c.id);
                                setEditCourseDraft({
                                  code: c.code,
                                  title: c.title,
                                  creditUnits: c.creditUnits,
                                  level: c.level,
                                  periodIndex: c.periodIndex,
                                  category: c.category,
                                  examAttendanceGateEnabled:
                                    c.examAttendanceGateEnabled,
                                  minAttendanceForExamPercent:
                                    c.minAttendanceForExamPercent ?? 75,
                                });
                              }}
                              className="p-1.5 text-slate-400 hover:text-[#0078d4] cursor-pointer"
                              title="Edit course"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCourse(c.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove course"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Program Requirements & Required Documents (Per Program) */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                        Programme Entry Requirements ({activeProgram.degreeAward}{" "}
                        {activeProgram.name})
                      </label>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Eligibility rules shown when students apply to this
                        programme (example: 5 O&apos;Level credits including
                        Mathematics &amp; English).
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newProgramReq}
                          onChange={(e) => setNewProgramReq(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              const val = newProgramReq.trim();
                              if (!val) return;
                              updateActiveProgramRequirements({
                                requirements: [
                                  ...(activeProgram.requirements || []),
                                  val,
                                ],
                              });
                              setNewProgramReq("");
                            }
                          }}
                          placeholder="Example: Minimum JAMB / UTME score of 200"
                          className="flex-1 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = newProgramReq.trim();
                            if (!val) return;
                            updateActiveProgramRequirements({
                              requirements: [
                                ...(activeProgram.requirements || []),
                                val,
                              ],
                            });
                            setNewProgramReq("");
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {(activeProgram.requirements || []).length > 0 && (
                        <ul className="space-y-1">
                          {(activeProgram.requirements || []).map((req, i) => (
                            <li
                              key={`${req}_${i}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                            >
                              <span>• {req}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateActiveProgramRequirements({
                                    requirements: (
                                      activeProgram.requirements || []
                                    ).filter((_, idx) => idx !== i),
                                  })
                                }
                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                        Required Admission Documents ({activeProgram.degreeAward}{" "}
                        {activeProgram.name})
                      </label>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Documents applicants must upload when applying to this
                        programme (example: O&apos;Level Result, Birth Certificate).
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newProgramDoc}
                          onChange={(e) => setNewProgramDoc(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              const val = newProgramDoc.trim();
                              if (!val) return;
                              updateActiveProgramRequirements({
                                requiredDocuments: [
                                  ...(activeProgram.requiredDocuments || []),
                                  val,
                                ],
                              });
                              setNewProgramDoc("");
                            }
                          }}
                          placeholder="Example: Official Secondary School Transcript"
                          className="flex-1 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = newProgramDoc.trim();
                            if (!val) return;
                            updateActiveProgramRequirements({
                              requiredDocuments: [
                                ...(activeProgram.requiredDocuments || []),
                                val,
                              ],
                            });
                            setNewProgramDoc("");
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {(activeProgram.requiredDocuments || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {(activeProgram.requiredDocuments || []).map(
                            (doc, i) => (
                              <span
                                key={`${doc}_${i}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] text-xs font-semibold"
                              >
                                <span>{doc}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateActiveProgramRequirements({
                                      requiredDocuments: (
                                        activeProgram.requiredDocuments || []
                                      ).filter((_, idx) => idx !== i),
                                    })
                                  }
                                  className="hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: GRADING SCALE & GPA */}
          {section === "grading" && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Institutional Grading Scale
                  </label>
                  <select
                    value={config.gradingScale.scaleId}
                    onChange={(e) =>
                      handleScaleChange(e.target.value as HigherGradingScaleId)
                    }
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-semibold"
                  >
                    <option value="gpa_5">
                      5.0 GPA Scale (Nigeria / West Africa)
                    </option>
                    <option value="gpa_4">
                      4.0 GPA Scale (US, Canada, Ghana, Kenya, Polytechnic)
                    </option>
                    <option value="uk_honours">
                      UK Honours / Percentage (1st ≥ 70%, 2:1 ≥ 60%)
                    </option>
                    <option value="ects">Europe Bologna / ECTS (A–F)</option>
                    <option value="custom">Custom Institutional Scale</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    CA / Exam Weighting (%)
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={config.gradingScale.caWeight}
                      onChange={(e) => {
                        const ca = Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0),
                        );
                        emitChange({
                          ...config,
                          gradingScale: {
                            ...config.gradingScale,
                            caWeight: ca,
                            examWeight: 100 - ca,
                          },
                        });
                      }}
                      className="w-1/2 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-xs font-bold tabular-nums text-center"
                    />
                    <span className="text-xs text-slate-400">/</span>
                    <input
                      type="number"
                      readOnly
                      value={config.gradingScale.examWeight}
                      className="w-1/2 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-xs font-bold tabular-nums text-center text-slate-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Pass Mark (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={config.gradingScale.passMark}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        gradingScale: {
                          ...config.gradingScale,
                          passMark: Math.max(0, Number(e.target.value) || 40),
                        },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Probation Cutoff
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={config.gradingScale.probationThreshold}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        gradingScale: {
                          ...config.gradingScale,
                          probationThreshold: Number(e.target.value) || 1.5,
                        },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Edit any grade letter, score range, grade point, or remark
                  directly below.
                </p>
                <button
                  type="button"
                  onClick={handleAddBand}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-xs font-semibold text-[#0078d4] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Grade Band</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500">
                      <th className="py-1.5 text-left pr-2">Grade</th>
                      <th className="py-1.5 text-left pr-2">Min %</th>
                      <th className="py-1.5 text-left pr-2">Max %</th>
                      <th className="py-1.5 text-left pr-2">Grade Point</th>
                      <th className="py-1.5 text-left pr-2">Remark</th>
                      <th className="py-1.5 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {config.gradingScale.bands.map((b, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-2">
                          <input
                            type="text"
                            value={b.grade}
                            onChange={(e) =>
                              handleUpdateBand(idx, { grade: e.target.value })
                            }
                            className="w-16 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded px-2 py-1 font-bold"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={b.minScore}
                            onChange={(e) =>
                              handleUpdateBand(idx, {
                                minScore: Number(e.target.value) || 0,
                              })
                            }
                            className="w-16 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded px-2 py-1 tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={b.maxScore}
                            onChange={(e) =>
                              handleUpdateBand(idx, {
                                maxScore: Number(e.target.value) || 0,
                              })
                            }
                            className="w-16 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded px-2 py-1 tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            value={b.gradePoint}
                            onChange={(e) =>
                              handleUpdateBand(idx, {
                                gradePoint: Number(e.target.value) || 0,
                              })
                            }
                            className="w-20 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded px-2 py-1 tabular-nums font-bold text-[#0078d4] dark:text-[#04a4ec]"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="text"
                            value={b.remark}
                            onChange={(e) =>
                              handleUpdateBand(idx, { remark: e.target.value })
                            }
                            className="w-full min-w-[120px] bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded px-2 py-1 text-slate-700 dark:text-slate-200"
                          />
                        </td>
                        <td className="py-1.5 text-right">
                          {config.gradingScale.bands.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBand(idx)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Remove band"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 3: TUITION, LEVIES & PAYSTACK SPLIT ACCOUNTING */}
          {section === "tuition" && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Billing Cadence
                  </label>
                  <select
                    value={config.tuitionConfig.billingCadence}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        tuitionConfig: {
                          ...config.tuitionConfig,
                          billingCadence: e.target.value as
                            | "per_semester"
                            | "per_session",
                        },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 font-semibold"
                  >
                    <option value="per_session">Per Academic Session</option>
                    <option value="per_semester">
                      Per {config.labels.periodLabel}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Min % Paid for Exam Docket
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={config.tuitionConfig.minPercentForExamClearance}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        tuitionConfig: {
                          ...config.tuitionConfig,
                          minPercentForExamClearance: Math.max(
                            0,
                            Math.min(100, Number(e.target.value) || 0),
                          ),
                        },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Late Registration Penalty ({config.tuitionConfig.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={config.tuitionConfig.lateRegistrationPenaltyAmount}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        tuitionConfig: {
                          ...config.tuitionConfig,
                          lateRegistrationPenaltyAmount: Math.max(
                            0,
                            Number(e.target.value) || 0,
                          ),
                        },
                      })
                    }
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.tuitionConfig.holdExamDocketUntilCleared}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        tuitionConfig: {
                          ...config.tuitionConfig,
                          holdExamDocketUntilCleared: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Hold Exam Docket / Clearance Slip until cleared</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.tuitionConfig.holdResultsUntilCleared}
                    onChange={(e) =>
                      emitChange({
                        ...config,
                        tuitionConfig: {
                          ...config.tuitionConfig,
                          holdResultsUntilCleared: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>Hold Result Slip &amp; Transcript PDF until cleared</span>
                </label>
              </div>

              {/* Itemized Levies & Paystack Subaccount Routing */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Itemized Organisation Fees &amp; Optional Department Payout Account
                </p>
                {config.tuitionConfig.feeItems.length === 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    No fee items added yet. Examples: Tuition Fee, Lab Levy,
                    Library &amp; ICT Fee, Hostel Accommodation. Add your own
                    below.
                  </p>
                )}
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {config.tuitionConfig.feeItems.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) =>
                            handleUpdateFeeItem(item.id, {
                              name: e.target.value,
                            })
                          }
                          className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          value={item.amount}
                          onChange={(e) =>
                            handleUpdateFeeItem(item.id, {
                              amount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-bold tabular-nums"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={item.paystackAccountLabel || ""}
                          onChange={(e) =>
                            handleUpdateFeeItem(item.id, {
                              paystackAccountLabel: e.target.value,
                            })
                          }
                          placeholder="Bursary / Faculty / Hostel"
                          className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={item.paystackSubaccountCode || ""}
                          onChange={(e) =>
                            handleUpdateFeeItem(item.id, {
                              paystackSubaccountCode: e.target.value,
                            })
                          }
                          placeholder="Payout account code (optional)"
                          className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            emitChange({
                              ...config,
                              tuitionConfig: {
                                ...config.tuitionConfig,
                                feeItems: config.tuitionConfig.feeItems.filter(
                                  (f) => f.id !== item.id,
                                ),
                              },
                            })
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add custom levy */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                  <input
                    type="text"
                    value={newFeeName}
                    onChange={(e) => setNewFeeName(e.target.value)}
                    placeholder="New fee / levy name..."
                    className="sm:col-span-3 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={newFeeAmount}
                    onChange={(e) => setNewFeeAmount(e.target.value)}
                    placeholder="Amount"
                    className="sm:col-span-2 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <input
                    type="text"
                    value={newFeeLabel}
                    onChange={(e) => setNewFeeLabel(e.target.value)}
                    placeholder="Account Label (e.g. Lab)"
                    className="sm:col-span-3 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={newFeeSubaccount}
                    onChange={(e) => setNewFeeSubaccount(e.target.value)}
                    placeholder="Payout account code (optional)"
                    className="sm:col-span-3 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddFeeItem}
                    className="sm:col-span-1 px-2.5 py-1.5 rounded-lg bg-[#0078d4] text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: CUSTOM TERMINOLOGY & SESSIONS */}
          {section === "labels" && (
            <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Customise every academic label to match your institution&apos;s
                nomenclature (e.g., Faculty vs. School vs. College, Credit Units
                vs. ECTS vs. Credit Hours).
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {(
                  [
                    ["facultyLabel", "Faculty / School / College"],
                    ["departmentLabel", "Department Unit"],
                    ["programLabel", "Degree / Programme"],
                    ["levelLabel", "Level / Year"],
                    ["periodLabel", "Semester / Trimester"],
                    ["creditUnitLabel", "Credit Unit Label"],
                    ["matricLabel", "Matric / Student ID"],
                  ] as const
                ).map(([key, caption]) => (
                  <div key={key}>
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      {caption}
                    </label>
                    <input
                      type="text"
                      value={config.labels[key]}
                      onChange={(e) =>
                        emitChange({
                          ...config,
                          labels: { ...config.labels, [key]: e.target.value },
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                    />
                  </div>
                ))}
              </div>

              {/* Multi-Session Management & Active Session Deadlines */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Calendar className="w-3.5 h-3.5 text-[#0078d4]" />
                    <span>
                      Academic Sessions &amp; Optional Registration Deadlines
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newSessionName}
                      onChange={(e) => setNewSessionName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleAddSession()}
                      placeholder="New session (e.g. 2027/2028)"
                      className="w-44 bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddSession}
                      className="px-2.5 py-1 rounded-lg bg-[#0078d4] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Session</span>
                    </button>
                  </div>
                </div>

                {/* Session Switcher Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {config.sessions.map((s) => {
                    const isActive = s.id === activeSession?.id;
                    return (
                      <div
                        key={s.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                          isActive
                            ? "bg-[#0078d4] text-white border-[#0078d4]"
                            : "bg-slate-50 dark:bg-[#0a1824] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            emitChange({
                              ...config,
                              activeSessionId: s.id,
                              activePeriodId:
                                s.periods[0]?.id || config.activePeriodId,
                            })
                          }
                          className="cursor-pointer"
                        >
                          {s.name}
                        </button>
                        {config.sessions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(s.id)}
                            className={`cursor-pointer ${
                              isActive
                                ? "text-white/80 hover:text-white"
                                : "text-slate-400 hover:text-rose-600"
                            }`}
                            title={`Delete ${s.name}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {activeSession && (
                  <div className="space-y-2">
                    {activeSession.periods.map((period) => (
                      <div
                        key={period.id}
                        className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center text-xs"
                      >
                        <input
                          type="text"
                          value={period.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            emitChange({
                              ...config,
                              sessions: config.sessions.map((s) =>
                                s.id === activeSession.id
                                  ? {
                                      ...s,
                                      periods: s.periods.map((p) =>
                                        p.id === period.id
                                          ? { ...p, name: val }
                                          : p,
                                      ),
                                    }
                                  : s,
                              ),
                            });
                          }}
                          className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 font-semibold"
                        />
                        <input
                          type="date"
                          value={period.startDate || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            emitChange({
                              ...config,
                              sessions: config.sessions.map((s) =>
                                s.id === activeSession.id
                                  ? {
                                      ...s,
                                      periods: s.periods.map((p) =>
                                        p.id === period.id
                                          ? { ...p, startDate: val }
                                          : p,
                                      ),
                                    }
                                  : s,
                              ),
                            });
                          }}
                          className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5"
                        />
                        <input
                          type="date"
                          value={period.registrationDeadline || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            emitChange({
                              ...config,
                              sessions: config.sessions.map((s) =>
                                s.id === activeSession.id
                                  ? {
                                      ...s,
                                      periods: s.periods.map((p) =>
                                        p.id === period.id
                                          ? { ...p, registrationDeadline: val }
                                          : p,
                                      ),
                                    }
                                  : s,
                              ),
                            });
                          }}
                          title="Optional Course Registration Deadline"
                          className="bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5"
                        />
                        <span className="text-[11px] text-slate-500">
                          Reg. closes {period.registrationDeadline || "open"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dedicated Save Academic Setup Bar (when used inside Settings) */}
      {onSaveSetup && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {setupSavedNotice ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                Academic setup saved! Your team can now create courses right
                away.
              </span>
            ) : (
              <span>
                Save your academic setup directly here without needing to update
                legal or KYC details below.
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={savingSetup}
            onClick={() => onSaveSetup(config)}
            className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSetup ? "Saving..." : "Save Academic Setup"}</span>
          </button>
        </div>
      )}
    </div>
  );
};
