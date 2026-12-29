import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  GraduationCap,
  History,
  Loader2,
  School,
  Shuffle,
  Users,
  X,
} from "lucide-react";
import type {
  BasicArmAssignmentStrategy,
  BasicArmStudent,
  BasicEducationConfig,
  BasicPromotionDecision,
  BasicPromotionRules,
  BasicStudentTermRecord,
} from "../../types";
import { getResolvedPromotionRules } from "../../lib/basicGradingEngine";
import {
  ARM_ASSIGNMENT_STRATEGIES,
  buildSchoolPromotionPlan,
  evaluateClassArmForPromotion,
  getNextSessionName,
  getResolvedPromotionPassMark,
  promoteClassArm,
  promoteEntireSchool,
  resolveNextClassAndArm,
  sortClassesByOrder,
} from "../../lib/basicPromotion";
import { loadSessionTermRecords } from "../../lib/basicResultsStore";

export interface PromotionCompletedInfo {
  scope: "arm" | "school";
  message: string;
  targetClassId?: string | null;
  targetArmId?: string | null;
  nextSessionId: string;
  nextTermId: string;
}

interface BasicClassPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: BasicEducationConfig;
  orgOwnerId?: string;
  externalTermRecords?: BasicStudentTermRecord[];
  initialClassId?: string;
  initialArmId?: string;
  activeArmStudents?: BasicArmStudent[];
  studentAverages?: Record<string, number>;
  performedBy?: string;
  onApplyPromotion: (
    nextConfig: BasicEducationConfig,
    info: PromotionCompletedInfo,
  ) => Promise<void> | void;
}

export const BasicClassPromotionModal: React.FC<
  BasicClassPromotionModalProps
> = (props) => {
  if (!props.isOpen) return null;
  return (
    <BasicClassPromotionModalContent
      key={`${props.initialClassId || "cls"}_${props.initialArmId || "arm"}_${props.config.activeSessionId}`}
      {...props}
    />
  );
};

const PASS_MARK_PRESETS = [40, 45, 50, 60];

const BasicClassPromotionModalContent: React.FC<
  BasicClassPromotionModalProps
> = ({
  onClose,
  config,
  orgOwnerId,
  externalTermRecords,
  initialClassId,
  initialArmId,
  activeArmStudents,
  studentAverages,
  performedBy,
  onApplyPromotion,
}) => {
  const sortedClasses = useMemo(
    () => sortClassesByOrder(config.classes || []),
    [config.classes],
  );

  const activeSession = useMemo(
    () =>
      config.sessions.find((s) => s.id === config.activeSessionId) ||
      config.sessions[0],
    [config.sessions, config.activeSessionId],
  );

  const sessionTerms = useMemo(
    () =>
      [...(activeSession?.terms || [])].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0),
      ),
    [activeSession],
  );

  const defaultClass =
    sortedClasses.find((c) => c.id === initialClassId) || sortedClasses[0];
  const defaultArm =
    defaultClass?.arms.find((a) => a.id === initialArmId) ||
    defaultClass?.arms?.[0];

  const [fetchedSessionRecords, setFetchedSessionRecords] = useState<
    BasicStudentTermRecord[]
  >([]);
  const [loadingSessionRecords, setLoadingSessionRecords] = useState(false);

  useEffect(() => {
    if (externalTermRecords || !orgOwnerId || !activeSession?.id) return;
    let cancelled = false;
    const run = async () => {
      setLoadingSessionRecords(true);
      try {
        const recs = await loadSessionTermRecords(
          orgOwnerId,
          activeSession.id,
          config.termRecords || [],
        );
        if (!cancelled) setFetchedSessionRecords(recs);
      } finally {
        if (!cancelled) setLoadingSessionRecords(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [externalTermRecords, orgOwnerId, activeSession?.id, config.termRecords]);

  const effectiveExternalRecords = externalTermRecords || fetchedSessionRecords;

  const [mode, setMode] = useState<"arm" | "school">("arm");
  const [selectedClassId, setSelectedClassId] = useState<string>(
    defaultClass?.id || "",
  );
  const [selectedArmId, setSelectedArmId] = useState<string>(
    defaultArm?.id || "",
  );
  const initialRules = useMemo(
    () => getResolvedPromotionRules(config),
    [config],
  );
  const [passMark, setPassMark] = useState<number>(() =>
    getResolvedPromotionPassMark(config, initialRules.minAnnualAverage),
  );
  const [requiredSubjects, setRequiredSubjects] = useState<string[]>(
    () => initialRules.requiredSubjectNames || [],
  );
  const [requiredSubjectPassMark, setRequiredSubjectPassMark] = useState<number>(
    () => initialRules.requiredSubjectPassMark ?? passMark,
  );
  const [fallbackDecision, setFallbackDecision] = useState<
    "repeated" | "administratively_promoted"
  >(() =>
    initialRules.fallbackDecision === "administratively_promoted"
      ? "administratively_promoted"
      : "repeated",
  );
  const [armStrategy, setArmStrategy] =
    useState<BasicArmAssignmentStrategy>("same_arm");
  const [schoolArmStrategy, setSchoolArmStrategy] =
    useState<BasicArmAssignmentStrategy>("same_arm");
  const [adminPromoteBelowPassSchool, setAdminPromoteBelowPassSchool] =
    useState<boolean>(
      () => initialRules.fallbackDecision === "administratively_promoted",
    );

  const activePromotionRules: BasicPromotionRules = useMemo(
    () => ({
      minAnnualAverage: passMark,
      requiredSubjectNames: requiredSubjects,
      requiredSubjectPassMark,
      fallbackDecision,
    }),
    [passMark, requiredSubjects, requiredSubjectPassMark, fallbackDecision],
  );

  // Per-arm 3-way decision overrides: "promoted" | "administratively_promoted" | "repeated"
  const [decisionOverridesByArmKey, setDecisionOverridesByArmKey] = useState<
    Record<string, Record<string, BasicPromotionDecision>>
  >({});
  // Manual target arm selection per student when armStrategy === "manual"
  const [manualTargetArmByStudentId, setManualTargetArmByStudentId] = useState<
    Record<string, string>
  >({});

  const [advanceSessionArm, setAdvanceSessionArm] = useState<boolean>(false);
  const [advanceSessionSchool, setAdvanceSessionSchool] =
    useState<boolean>(true);
  const [nextSessionName, setNextSessionName] = useState<string>(() =>
    getNextSessionName(activeSession?.name || ""),
  );
  const [isPromoting, setIsPromoting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const activeClass = useMemo(
    () =>
      sortedClasses.find((c) => c.id === selectedClassId) || sortedClasses[0],
    [sortedClasses, selectedClassId],
  );

  const activeArm = useMemo(
    () =>
      activeClass?.arms.find((a) => a.id === selectedArmId) ||
      activeClass?.arms?.[0],
    [activeClass, selectedArmId],
  );

  const armKey = `${activeClass?.id || ""}_${activeArm?.id || ""}`;

  const isViewingInitialArm = Boolean(
    initialClassId &&
      initialArmId &&
      activeClass?.id === initialClassId &&
      activeArm?.id === initialArmId,
  );

  const candidateStudents: BasicArmStudent[] = useMemo(() => {
    if (isViewingInitialArm && activeArmStudents?.length) {
      return activeArmStudents;
    }
    return activeArm?.students || [];
  }, [isViewingInitialArm, activeArmStudents, activeArm]);

  const armEvaluations = useMemo(() => {
    if (!activeClass || !activeArm) return {};
    return evaluateClassArmForPromotion(
      config,
      activeClass.id,
      activeArm.id,
      candidateStudents,
      passMark,
      isViewingInitialArm ? studentAverages : undefined,
      effectiveExternalRecords,
      activePromotionRules,
    );
  }, [
    config,
    activeClass,
    activeArm,
    candidateStudents,
    passMark,
    isViewingInitialArm,
    studentAverages,
    effectiveExternalRecords,
    activePromotionRules,
  ]);

  const armOverrides = useMemo(
    () => decisionOverridesByArmKey[armKey] || {},
    [decisionOverridesByArmKey, armKey],
  );

  const resolvedDecisions: Record<string, BasicPromotionDecision> = useMemo(() => {
    const out: Record<string, BasicPromotionDecision> = {};
    for (const stu of candidateStudents) {
      if (Object.prototype.hasOwnProperty.call(armOverrides, stu.id)) {
        out[stu.id] = armOverrides[stu.id];
      } else {
        out[stu.id] =
          armEvaluations[stu.id]?.suggestedDecision ||
          (armEvaluations[stu.id]?.meetsPassMark
            ? "promoted"
            : fallbackDecision);
      }
    }
    return out;
  }, [candidateStudents, armOverrides, armEvaluations, fallbackDecision]);

  const decisionCounts = useMemo(() => {
    let promoted = 0;
    let adminPromoted = 0;
    let repeated = 0;
    for (const stu of candidateStudents) {
      const dec = resolvedDecisions[stu.id] || "repeated";
      if (dec === "promoted") promoted += 1;
      else if (dec === "administratively_promoted") adminPromoted += 1;
      else repeated += 1;
    }
    return {
      promoted,
      adminPromoted,
      repeated,
      advancingTotal: promoted + adminPromoted,
    };
  }, [candidateStudents, resolvedDecisions]);

  const armHasAnyManualOverride = Object.keys(armOverrides).length > 0;
  const armStudentsWithMissingTerms = useMemo(
    () =>
      candidateStudents.filter((s) => {
        const ev = armEvaluations[s.id];
        return !ev || ev.termsRecorded < ev.totalTerms;
      }).length,
    [candidateStudents, armEvaluations],
  );

  const target = useMemo(() => {
    if (!activeClass || !activeArm) return null;
    return resolveNextClassAndArm(sortedClasses, activeClass.id, activeArm.id);
  }, [sortedClasses, activeClass, activeArm]);

  const schoolPlan = useMemo(
    () =>
      buildSchoolPromotionPlan(
        config,
        passMark,
        effectiveExternalRecords,
        activePromotionRules,
      ),
    [config, passMark, effectiveExternalRecords, activePromotionRules],
  );

  const allSchoolSubjectNames = useMemo(() => {
    const set = new Set<string>();
    const sourceSubjects =
      mode === "arm" && activeClass?.subjects?.length
        ? activeClass.subjects
        : sortedClasses.flatMap((c) => c.subjects || []);
    sourceSubjects.forEach((s) => {
      if (s.name?.trim()) set.add(s.name.trim());
    });
    return Array.from(set);
  }, [mode, activeClass, sortedClasses]);

  const toggleRequiredSubject = (subjName: string) => {
    setRequiredSubjects((prev) =>
      prev.some((s) => s.toLowerCase() === subjName.toLowerCase())
        ? prev.filter((s) => s.toLowerCase() !== subjName.toLowerCase())
        : [...prev, subjName],
    );
  };

  const schoolSummary = useMemo(() => {
    let promoting = 0;
    let adminPromoting = 0;
    let graduating = 0;
    let repeating = 0;
    let ungraded = 0;
    let totalStudents = 0;
    let classesWithStudents = 0;
    for (const row of schoolPlan) {
      if (row.studentCount > 0) {
        classesWithStudents += 1;
        totalStudents += row.studentCount;
        ungraded += row.ungradedCount;
        if (row.isGraduating) {
          graduating += adminPromoteBelowPassSchool
            ? row.studentCount
            : row.passingCount;
          if (!adminPromoteBelowPassSchool) repeating += row.repeatingCount;
        } else {
          promoting += row.passingCount;
          if (adminPromoteBelowPassSchool) {
            adminPromoting += row.repeatingCount;
          } else {
            repeating += row.repeatingCount;
          }
        }
      }
    }
    return {
      promoting,
      adminPromoting,
      graduating,
      repeating,
      ungraded,
      eligibleTotal: promoting + adminPromoting + graduating,
      totalStudents,
      classesWithStudents,
    };
  }, [schoolPlan, adminPromoteBelowPassSchool]);

  const setStudentDecision = (
    studentId: string,
    decision: BasicPromotionDecision,
  ) => {
    setDecisionOverridesByArmKey((prev) => ({
      ...prev,
      [armKey]: {
        ...(prev[armKey] || {}),
        [studentId]: decision,
      },
    }));
  };

  const resetArmToCumulativeRule = () => {
    setDecisionOverridesByArmKey((prev) => {
      const next = { ...prev };
      delete next[armKey];
      return next;
    });
  };

  const applyBulkArmPreset = (
    preset: "promote_all" | "admin_below_pass" | "retain_all",
  ) => {
    const nextOverrides: Record<string, BasicPromotionDecision> = {};
    candidateStudents.forEach((stu) => {
      if (preset === "promote_all") {
        nextOverrides[stu.id] = "promoted";
      } else if (preset === "retain_all") {
        nextOverrides[stu.id] = "repeated";
      } else {
        nextOverrides[stu.id] = armEvaluations[stu.id]?.meetsPassMark
          ? "promoted"
          : "administratively_promoted";
      }
    });
    setDecisionOverridesByArmKey((prev) => ({
      ...prev,
      [armKey]: nextOverrides,
    }));
  };

  const handleConfirmArmPromotion = async () => {
    if (!activeClass || !activeArm || !target) return;
    if (decisionCounts.advancingTotal === 0) {
      setErrorMsg(
        `No students are marked Promoted or Administratively Promoted yet.`,
      );
      return;
    }

    setIsPromoting(true);
    setErrorMsg("");
    try {
      const result = promoteClassArm(config, {
        sourceClassId: activeClass.id,
        sourceArmId: activeArm.id,
        candidateStudents,
        studentDecisions: resolvedDecisions,
        armAssignmentStrategy: armStrategy,
        manualTargetArmByStudentId,
        externalTermRecords: effectiveExternalRecords,
        evaluations: armEvaluations,
        passMark,
        promotionRules: activePromotionRules,
        advanceSession: advanceSessionArm,
        nextSessionName,
        performedBy,
      });

      const parts: string[] = [];
      if (result.log.promotedCount > 0) {
        parts.push(`${result.log.promotedCount} promoted`);
      }
      if ((result.log.administrativelyPromotedCount || 0) > 0) {
        parts.push(
          `${result.log.administrativelyPromotedCount} administratively promoted`,
        );
      }
      if (result.log.graduatedCount > 0) {
        parts.push(`${result.log.graduatedCount} graduated`);
      }
      if (result.log.repeatedCount > 0) {
        parts.push(`${result.log.repeatedCount} repeated/retained`);
      }
      const sessionPart = result.log.toSessionName
        ? ` • Session advanced to ${result.log.toSessionName}`
        : "";

      const msg = `${target.fromLabel} → ${result.log.toLabel}: ${parts.join(", ")}${sessionPart}`;

      await onApplyPromotion(result.nextConfig, {
        scope: "arm",
        message: msg,
        targetClassId: result.targetClassId,
        targetArmId: result.targetArmId,
        nextSessionId: result.nextSessionId,
        nextTermId: result.nextTermId,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not complete promotion.",
      );
    } finally {
      setIsPromoting(false);
    }
  };

  const handleConfirmSchoolPromotion = async () => {
    if (schoolSummary.totalStudents === 0) {
      setErrorMsg(
        "No students found in any class arm yet. Add students to class arms first.",
      );
      return;
    }
    if (schoolSummary.eligibleTotal === 0) {
      setErrorMsg(
        `No students across the school meet the ${passMark}% cumulative average. Record term scores, enable Administrative Promotion, or adjust the threshold.`,
      );
      return;
    }

    setIsPromoting(true);
    setErrorMsg("");
    try {
      const result = promoteEntireSchool(config, {
        passMark,
        promotionRules: activePromotionRules,
        armAssignmentStrategy: schoolArmStrategy,
        adminPromoteBelowPass: adminPromoteBelowPassSchool,
        externalTermRecords: effectiveExternalRecords,
        advanceSession: advanceSessionSchool,
        nextSessionName,
        performedBy,
      });

      const parts: string[] = [];
      if (result.log.promotedCount > 0) {
        parts.push(`${result.log.promotedCount} promoted`);
      }
      if ((result.log.administrativelyPromotedCount || 0) > 0) {
        parts.push(
          `${result.log.administrativelyPromotedCount} administratively promoted`,
        );
      }
      if (result.log.graduatedCount > 0) {
        parts.push(`${result.log.graduatedCount} graduated`);
      }
      if (result.log.repeatedCount > 0) {
        parts.push(`${result.log.repeatedCount} repeated/retained`);
      }
      const sessionPart = result.log.toSessionName
        ? ` • Session rolled over to ${result.log.toSessionName}`
        : "";

      await onApplyPromotion(result.nextConfig, {
        scope: "school",
        message: `End-of-Year School Promotion complete (Pass ≥ ${passMark}%): ${parts.join(", ")}${sessionPart}`,
        nextSessionId: result.nextSessionId,
        nextTermId: result.nextTermId,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not complete school promotion.",
      );
    } finally {
      setIsPromoting(false);
    }
  };

  const recentLogs = (config.promotionHistory || []).slice(0, 4);
  const targetArmsList = target?.targetClass?.arms || [];
  const activeStrategyMeta = ARM_ASSIGNMENT_STRATEGIES.find(
    (s) => s.id === (mode === "arm" ? armStrategy : schoolArmStrategy),
  );

  return (
    <div className="fixed inset-0 z-[10000] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-heading">
                End-of-Year Class Promotion &amp; Arm Placement
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Assign Promoted, Administratively Promoted, or Repeated / Retained
                decisions and place students into next-class arms randomly or by criteria.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode("arm");
                setErrorMsg("");
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === "arm"
                  ? "bg-[#0078d4] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Single Class Arm</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("school");
                setErrorMsg("");
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === "school"
                  ? "bg-[#0078d4] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <School className="w-3.5 h-3.5" />
              <span>Entire School (1-Click)</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {loadingSessionRecords && (
            <div className="p-3 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68] text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec] flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading all terms&apos; cloud results for cumulative averages...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Passing Cumulative Average Threshold Panel */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label className="text-xs font-extrabold text-slate-900 dark:text-white block">
                  Passing Cumulative Average Threshold
                </label>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Evaluated across all {sessionTerms.length || 3} terms (
                  {sessionTerms.map((t) => t.name).join(", ") ||
                    "First, Second & Third Term"}
                  ) in all enrolled subjects.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Pass ≥
                </span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={passMark}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setPassMark(
                      Number.isFinite(parsed)
                        ? Math.max(0, Math.min(100, parsed))
                        : 0,
                    );
                  }}
                  className="w-16 text-center font-extrabold text-sm bg-white dark:bg-[#0f2231] border border-[#0078d4]/50 rounded-lg px-2 py-1 text-slate-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                />
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  %
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Presets:
                </span>
                {PASS_MARK_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPassMark(preset)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      passMark === preset
                        ? "bg-[#0078d4] text-white"
                        : "bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0078d4]"
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Below {passMark}% or failed required subject defaults to{" "}
                {fallbackDecision === "administratively_promoted"
                  ? "Admin. Promoted"
                  : "Repeated / Retained"}
              </span>
            </div>

            {/* Configurable Promotion Rules: Required Must-Pass Subjects & Fallback Decision */}
            <div className="pt-2.5 mt-2.5 border-t border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Required Must-Pass Subjects (Optional)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const eng =
                        allSchoolSubjectNames.find((n) =>
                          n.toLowerCase().includes("english"),
                        ) || "English Language";
                      const math =
                        allSchoolSubjectNames.find((n) =>
                          n.toLowerCase().includes("math"),
                        ) || "Mathematics";
                      setRequiredSubjects([eng, math]);
                    }}
                    className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] hover:brightness-95 cursor-pointer"
                  >
                    + English &amp; Math Preset
                  </button>
                  {requiredSubjects.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRequiredSubjects([])}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {allSchoolSubjectNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {allSchoolSubjectNames.slice(0, 16).map((subjName) => {
                    const active = requiredSubjects.some(
                      (r) => r.toLowerCase() === subjName.toLowerCase(),
                    );
                    return (
                      <button
                        key={subjName}
                        type="button"
                        onClick={() => toggleRequiredSubject(subjName)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                          active
                            ? "bg-[#0078d4] text-white border-[#0078d4]"
                            : "bg-white dark:bg-[#0f2231] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0078d4]"
                        }`}
                      >
                        {active ? "✓ " : ""}
                        {subjName}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {requiredSubjects.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Min score per required subject:
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={requiredSubjectPassMark}
                      onChange={(e) =>
                        setRequiredSubjectPassMark(
                          Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        )
                      }
                      className="w-14 text-center font-bold bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-0.5 text-xs tabular-nums"
                    />
                    <span className="font-bold text-slate-500">%</span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                    If rules not met:
                  </span>
                  <select
                    value={fallbackDecision}
                    onChange={(e) => {
                      const val = e.target.value as
                        | "repeated"
                        | "administratively_promoted";
                      setFallbackDecision(val);
                      setAdminPromoteBelowPassSchool(
                        val === "administratively_promoted",
                      );
                    }}
                    className="flex-1 bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-slate-200"
                  >
                    <option value="repeated">Repeated / Retained</option>
                    <option value="administratively_promoted">
                      Administratively Promoted
                    </option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Target Class Arm Selection Criteria (BOTH Modes!) */}
          {(!target?.isGraduating || mode === "school") && (
            <div className="p-4 rounded-xl bg-[#f0f7fd]/70 dark:bg-[#132838]/70 border border-[#b8daf4] dark:border-[#254b68] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Shuffle className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec]" />
                  <span>Next-Class Arm Selection Criteria</span>
                </label>
                {mode === "arm" && targetArmsList.length > 0 && (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {targetArmsList.length} destination{" "}
                    {targetArmsList.length === 1 ? "arm" : "arms"}:{" "}
                    {targetArmsList.map((a) => a.name).join(", ")}
                  </span>
                )}
              </div>
              <select
                value={mode === "arm" ? armStrategy : schoolArmStrategy}
                onChange={(e) => {
                  const val = e.target.value as BasicArmAssignmentStrategy;
                  if (mode === "arm") setArmStrategy(val);
                  else setSchoolArmStrategy(val);
                }}
                className="w-full bg-white dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
              >
                {ARM_ASSIGNMENT_STRATEGIES.filter(
                  (s) => mode === "arm" || s.supportsSchoolWide,
                ).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              {activeStrategyMeta && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {activeStrategyMeta.description}
                </p>
              )}
            </div>
          )}

          {mode === "arm" ? (
            <>
              {/* Source Class & Arm Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Current Class
                  </label>
                  <select
                    value={activeClass?.id || ""}
                    onChange={(e) => {
                      const nextClsId = e.target.value;
                      setSelectedClassId(nextClsId);
                      const nextCls = sortedClasses.find(
                        (c) => c.id === nextClsId,
                      );
                      setSelectedArmId(nextCls?.arms?.[0]?.id || "");
                    }}
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {sortedClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.stage})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Current Arm
                  </label>
                  <select
                    value={activeArm?.id || ""}
                    onChange={(e) => setSelectedArmId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {(activeClass?.arms || []).map((a) => (
                      <option key={a.id} value={a.id}>
                        Arm {a.name} ({(a.students || []).length} students)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Promotion Path & 3-Decision Summary Banner */}
              {target && (
                <div className="p-4 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-3 py-1 rounded-lg bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-900 dark:text-white">
                        {target.fromLabel}
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 ${
                          target.isGraduating
                            ? "bg-emerald-600 text-white"
                            : "bg-[#0078d4] text-white"
                        }`}
                      >
                        {target.isGraduating && <Award className="w-3.5 h-3.5" />}
                        <span>
                          {target.isGraduating
                            ? target.toLabel
                            : armStrategy === "same_arm"
                              ? target.toLabel
                              : `${target.targetClass?.name} (${activeStrategyMeta?.shortLabel})`}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                        {decisionCounts.promoted} Promoted
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950/50 text-[#0078d4] dark:text-[#04a4ec]">
                        {decisionCounts.adminPromoted} Admin. Promoted
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                        {decisionCounts.repeated} Repeated / Retained
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {candidateStudents.length > 0 &&
                armStudentsWithMissingTerms > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {armStudentsWithMissingTerms}{" "}
                      {armStudentsWithMissingTerms === 1
                        ? "student does"
                        : "students do"}{" "}
                      not yet have scores saved for all {sessionTerms.length}{" "}
                      terms. Cumulative averages reflect all recorded terms and
                      subjects so far.
                    </span>
                  </div>
                )}

              {/* Student 3-Decision Roster */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Promotion Decisions for {target?.fromLabel || "Class Arm"} (
                    {candidateStudents.length})
                  </span>
                  {candidateStudents.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {armHasAnyManualOverride && (
                        <button
                          type="button"
                          onClick={resetArmToCumulativeRule}
                          className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Reset to ≥ {passMark}%
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => applyBulkArmPreset("promote_all")}
                        className="text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                      >
                        Promote All
                      </button>
                      <button
                        type="button"
                        onClick={() => applyBulkArmPreset("admin_below_pass")}
                        className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Admin. Promote &lt;{passMark}%
                      </button>
                      <button
                        type="button"
                        onClick={() => applyBulkArmPreset("retain_all")}
                        className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        Retain All
                      </button>
                    </div>
                  )}
                </div>

                {candidateStudents.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                    No students are currently listed in{" "}
                    <strong>{target?.fromLabel || "this arm"}</strong>. Add
                    students in the Roster tab or choose another class arm.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824]">
                    {candidateStudents.map((stu) => {
                      const decision = resolvedDecisions[stu.id] || "repeated";
                      const ev = armEvaluations[stu.id];
                      const termSummaryText = ev?.termBreakdowns
                        .map((tb, idx) =>
                          tb.average !== null
                            ? `T${idx + 1}: ${tb.average.toFixed(1)}%`
                            : `T${idx + 1}: —`,
                        )
                        .join(" · ");

                      return (
                        <div
                          key={stu.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-900/50"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {stu.name}
                              </p>
                              {stu.gender && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300">
                                  {stu.gender}
                                </span>
                              )}
                              {stu.track && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]">
                                  {stu.track}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {ev?.hasScores ? (
                                <>
                                  <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                    Cumulative: {ev.cumulativeAverage!.toFixed(1)}%
                                  </span>
                                  {termSummaryText ? ` (${termSummaryText})` : ""}
                                </>
                              ) : (
                                <span>
                                  {stu.admissionNo || stu.email || "Student"} ·
                                  No term scores recorded yet
                                </span>
                              )}
                            </p>
                            {ev?.ruleReasons && ev.ruleReasons.length > 0 && ev.hasScores && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {ev.ruleReasons.map((reason, rIdx) => (
                                  <span
                                    key={rIdx}
                                    className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60"
                                  >
                                    {reason}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {/* 3-Way Decision Segmented Buttons */}
                            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0f2231] p-0.5">
                              <button
                                type="button"
                                onClick={() => setStudentDecision(stu.id, "promoted")}
                                className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                                  decision === "promoted"
                                    ? "bg-emerald-600 text-white shadow-xs"
                                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                {target?.isGraduating ? "Graduate" : "Promoted"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setStudentDecision(
                                    stu.id,
                                    "administratively_promoted",
                                  )
                                }
                                className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                                  decision === "administratively_promoted"
                                    ? "bg-[#0078d4] text-white shadow-xs"
                                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                Admin. Promoted
                              </button>
                              <button
                                type="button"
                                onClick={() => setStudentDecision(stu.id, "repeated")}
                                className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                                  decision === "repeated"
                                    ? "bg-amber-600 text-white shadow-xs"
                                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                }`}
                              >
                                Repeated
                              </button>
                            </div>

                            {/* Manual Target Arm Dropdown */}
                            {!target?.isGraduating &&
                              armStrategy === "manual" &&
                              decision !== "repeated" &&
                              targetArmsList.length > 0 && (
                                <select
                                  value={
                                    manualTargetArmByStudentId[stu.id] ||
                                    target?.targetArm?.id ||
                                    targetArmsList[0]?.id ||
                                    ""
                                  }
                                  onChange={(e) =>
                                    setManualTargetArmByStudentId((prev) => ({
                                      ...prev,
                                      [stu.id]: e.target.value,
                                    }))
                                  }
                                  className="bg-white dark:bg-[#0f2231] border border-[#0078d4]/40 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-900 dark:text-white"
                                >
                                  {targetArmsList.map((tArm) => (
                                    <option key={tArm.id} value={tArm.id}>
                                      → {target?.targetClass?.name} {tArm.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Optional Session Rollover */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 space-y-2.5">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={advanceSessionArm}
                    onChange={(e) => setAdvanceSessionArm(e.target.checked)}
                    className="rounded border-slate-300 text-[#0078d4] focus:ring-[#0078d4]"
                  />
                  <span>
                    Also roll over academic session from{" "}
                    <strong>{activeSession?.name || "Current Session"}</strong>{" "}
                    to next session (Term 1)
                  </span>
                </label>
                {advanceSessionArm && (
                  <input
                    type="text"
                    value={nextSessionName}
                    onChange={(e) => setNextSessionName(e.target.value)}
                    placeholder="e.g. 2026/2027"
                    className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                  />
                )}
              </div>
            </>
          ) : (
            <>
              {/* Whole-School Summary */}
              <div className="p-4 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#b8daf4] dark:border-[#254b68] grid grid-cols-2 sm:grid-cols-4 gap-3 text-center tabular-nums">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Promoted
                  </span>
                  <strong className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                    {schoolSummary.promoting}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Admin. Promoted
                  </span>
                  <strong className="text-lg font-extrabold text-[#0078d4] dark:text-[#04a4ec]">
                    {schoolSummary.adminPromoting}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Graduating
                  </span>
                  <strong className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {schoolSummary.graduating}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                    Repeated / Retained
                  </span>
                  <strong className="text-lg font-extrabold text-amber-600 dark:text-amber-400">
                    {schoolSummary.repeating}
                  </strong>
                </div>
              </div>

              {/* Optional School-Wide Administrative Promotion Policy */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700">
                <label className="flex items-start gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adminPromoteBelowPassSchool}
                    onChange={(e) =>
                      setAdminPromoteBelowPassSchool(e.target.checked)
                    }
                    className="mt-0.5 rounded border-slate-300 text-[#0078d4] focus:ring-[#0078d4]"
                  />
                  <span>
                    <strong>Administratively Promote</strong> students below{" "}
                    {passMark}% instead of repeating/retaining them (tracked
                    separately in promotion records)
                  </span>
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Cumulative Promotion Map (Pass ≥ {passMark}% · processed
                  top-down so repeaters stay safely in place)
                </p>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a1824]">
                  {schoolPlan.map((row) => (
                    <div
                      key={`${row.sourceClassId}_${row.sourceArmId}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {row.fromLabel}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#0078d4] shrink-0" />
                        <span
                          className={`font-bold truncate ${
                            row.isGraduating
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-[#0078d4] dark:text-[#04a4ec]"
                          }`}
                        >
                          {row.isGraduating
                            ? row.toLabel
                            : schoolArmStrategy === "same_arm"
                              ? row.toLabel
                              : `${row.toLabel.replace(/\s+[A-Za-z0-9]+$/, "")} (${activeStrategyMeta?.shortLabel})`}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                          row.studentCount > 0
                            ? "text-slate-800 dark:text-slate-200"
                            : "text-slate-400"
                        }`}
                      >
                        {row.studentCount === 0 ? (
                          "0 students"
                        ) : (
                          <>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              {row.passingCount}{" "}
                              {row.isGraduating ? "graduate" : "promoted"}
                            </span>
                            {row.repeatingCount > 0 && (
                              <span
                                className={`ml-1.5 ${
                                  adminPromoteBelowPassSchool
                                    ? "text-[#0078d4] dark:text-[#04a4ec] font-bold"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}
                              >
                                · {row.repeatingCount}{" "}
                                {adminPromoteBelowPassSchool
                                  ? "admin. promoted"
                                  : "repeated"}
                              </span>
                            )}
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Session Rollover */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 space-y-2.5">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={advanceSessionSchool}
                    onChange={(e) => setAdvanceSessionSchool(e.target.checked)}
                    className="rounded border-slate-300 text-[#0078d4] focus:ring-[#0078d4]"
                  />
                  <span>
                    Advance active academic session from{" "}
                    <strong>{activeSession?.name || "Current Session"}</strong>{" "}
                    to next session (Term 1)
                  </span>
                </label>
                {advanceSessionSchool && (
                  <input
                    type="text"
                    value={nextSessionName}
                    onChange={(e) => setNextSessionName(e.target.value)}
                    placeholder="e.g. 2026/2027"
                    className="w-full bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white"
                  />
                )}
              </div>
            </>
          )}

          {/* Recent Promotion History */}
          {recentLogs.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  <span>Recent Promotions</span>
                </span>
                {(config.graduatedStudents?.length || 0) > 0 && (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {config.graduatedStudents?.length} Alumni Graduated
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-[11px] px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0a1824] border border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    <span className="truncate">
                      <CheckCircle2 className="w-3 h-3 text-emerald-500 inline mr-1.5" />
                      <strong>{log.fromLabel}</strong> →{" "}
                      <strong>{log.toLabel}</strong> (
                      {log.promotedCount > 0 && `${log.promotedCount} promoted`}
                      {(log.administrativelyPromotedCount || 0) > 0 &&
                        `${log.promotedCount > 0 ? ", " : ""}${log.administrativelyPromotedCount} admin. promoted`}
                      {log.graduatedCount > 0 &&
                        `${log.promotedCount > 0 || (log.administrativelyPromotedCount || 0) > 0 ? ", " : ""}${log.graduatedCount} graduated`}
                      {log.repeatedCount > 0 &&
                        `, ${log.repeatedCount} repeated`}
                      )
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(log.promotedAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0a1824]/70 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isPromoting}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f2231] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
          >
            Cancel
          </button>

          {mode === "arm" ? (
            <button
              type="button"
              onClick={handleConfirmArmPromotion}
              disabled={
                isPromoting || decisionCounts.advancingTotal === 0 || !target
              }
              className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition shadow-xs"
            >
              {isPromoting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>
                {isPromoting
                  ? "Promoting..."
                  : target?.isGraduating
                    ? `Graduate ${decisionCounts.advancingTotal} ${decisionCounts.advancingTotal === 1 ? "Student" : "Students"}`
                    : `Confirm Promotion (${decisionCounts.advancingTotal} Advancing · ${decisionCounts.repeated} Repeated)`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirmSchoolPromotion}
              disabled={isPromoting || schoolSummary.eligibleTotal === 0}
              className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition shadow-xs"
            >
              {isPromoting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <GraduationCap className="w-4 h-4" />
              )}
              <span>
                {isPromoting
                  ? "Promoting School..."
                  : `Promote ${schoolSummary.eligibleTotal} ${schoolSummary.eligibleTotal === 1 ? "Student" : "Students"} (${activeStrategyMeta?.shortLabel})`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default BasicClassPromotionModal;
