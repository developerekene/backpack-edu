import type {
  BasicAcademicSession,
  BasicArmAssignmentStrategy,
  BasicArmStudent,
  BasicClassArm,
  BasicClassLevel,
  BasicEducationConfig,
  BasicGraduatedStudent,
  BasicPromotionDecision,
  BasicPromotionLog,
  BasicPromotionRules,
  BasicStudentTermRecord,
} from "../types";
import {
  computeEntryPercentEquivalent,
  getGradingMode,
  getResolvedAssessmentComponents,
  getResolvedPromotionRules,
  getResolvedRubricLevels,
} from "./basicGradingEngine";

export interface ArmAssignmentStrategyMeta {
  id: BasicArmAssignmentStrategy;
  label: string;
  shortLabel: string;
  description: string;
  supportsSchoolWide: boolean;
}

export const ARM_ASSIGNMENT_STRATEGIES: ArmAssignmentStrategyMeta[] = [
  {
    id: "same_arm",
    label: "Keep Matching Arm (e.g. JSS 1A → JSS 2A)",
    shortLabel: "Matching Arm",
    description:
      "Moves students into the same arm letter/name in the next class (creates the arm if missing).",
    supportsSchoolWide: true,
  },
  {
    id: "random",
    label: "Random Shuffle Across Next Class Arms",
    shortLabel: "Random Shuffle",
    description:
      "Randomly shuffles promoted students and distributes them evenly across all arms in the next class.",
    supportsSchoolWide: true,
  },
  {
    id: "performance_streamed",
    label: "Academic Merit / Performance Streaming",
    shortLabel: "Academic Merit",
    description:
      "Places top-performing cumulative averages in Arm 1, next band in Arm 2, and so on.",
    supportsSchoolWide: true,
  },
  {
    id: "balanced_ability",
    label: "Balanced Mixed-Ability (Snake Draft)",
    shortLabel: "Balanced Ability",
    description:
      "Distributes high, mid, and developing performers evenly so every next-class arm has balanced academic strength.",
    supportsSchoolWide: true,
  },
  {
    id: "alphabetical",
    label: "Alphabetical Split (A–Z)",
    shortLabel: "Alphabetical",
    description:
      "Sorts students alphabetically by name and splits them evenly across destination arms.",
    supportsSchoolWide: true,
  },
  {
    id: "gender_balanced",
    label: "Gender-Balanced Distribution",
    shortLabel: "Gender-Balanced",
    description:
      "Balances male and female students evenly across all arms in the next class.",
    supportsSchoolWide: true,
  },
  {
    id: "track_based",
    label: "Subject Track / Elective Stream (Science / Arts / Commercial)",
    shortLabel: "Track / Stream",
    description:
      "Routes students to the destination arm matching their subject track (falls back to balanced round-robin).",
    supportsSchoolWide: true,
  },
  {
    id: "manual",
    label: "Manual Per-Student Target Arm Selection",
    shortLabel: "Manual Arm Pick",
    description:
      "Choose each promoted student's exact destination arm individually.",
    supportsSchoolWide: false,
  },
];

export interface ClassArmPromotionTarget {
  sourceClass: BasicClassLevel;
  sourceArm: BasicClassArm;
  targetClass: BasicClassLevel | null;
  targetArm: BasicClassArm | null;
  isGraduating: boolean;
  willCreateTargetArm: boolean;
  fromLabel: string;
  toLabel: string;
}

export interface StudentTermAverageBreakdown {
  termId: string;
  termName: string;
  average: number | null;
  subjectCount: number;
}

export interface StudentCumulativeEvaluation {
  studentId: string;
  cumulativeAverage: number | null;
  termBreakdowns: StudentTermAverageBreakdown[];
  termsRecorded: number;
  totalTerms: number;
  totalSubjectsGraded: number;
  hasScores: boolean;
  meetsPassMark: boolean;
  failedRequiredSubjects?: string[];
  ruleReasons?: string[];
  suggestedDecision?: BasicPromotionDecision;
  subjectAverages?: Record<string, number>;
}

export interface SchoolPromotionPlanRow {
  sourceClassId: string;
  sourceArmId: string;
  fromLabel: string;
  toLabel: string;
  isGraduating: boolean;
  studentCount: number;
  passingCount: number;
  repeatingCount: number;
  ungradedCount: number;
  order: number;
}

export function sortClassesByOrder(classes: BasicClassLevel[]): BasicClassLevel[] {
  return [...classes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function getResolvedPromotionPassMark(
  config: BasicEducationConfig,
  overridePassMark?: number,
): number {
  const raw =
    typeof overridePassMark === "number" && Number.isFinite(overridePassMark)
      ? overridePassMark
      : typeof config.promotionPassMark === "number" &&
          Number.isFinite(config.promotionPassMark)
        ? config.promotionPassMark
        : 50;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

function mergeTermRecordsPool(
  config: BasicEducationConfig,
  externalTermRecords?: BasicStudentTermRecord[],
): BasicStudentTermRecord[] {
  const map = new Map<string, BasicStudentTermRecord>();
  for (const r of config.termRecords || []) {
    const key =
      r.id || `${r.sessionId}_${r.termId}_${r.classId}_${r.armId}_${r.studentId}`;
    map.set(key, r);
  }
  for (const r of externalTermRecords || []) {
    const key =
      r.id || `${r.sessionId}_${r.termId}_${r.classId}_${r.armId}_${r.studentId}`;
    map.set(key, r);
  }
  return Array.from(map.values());
}

const normRuleText = (v?: string) =>
  String(v || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Computes a student's final cumulative average across ALL terms in the active
 * academic session and ALL recorded subjects/courses for that class.
 * Evaluates configurable Promotion Rules (min annual avg, required must-pass subjects, min subjects passed).
 * Supports all 6 global grading modes + scalable Firestore externalTermRecords.
 */
export function computeStudentCumulativeEvaluation(
  config: BasicEducationConfig,
  classId: string,
  armId: string,
  studentId: string,
  passMark?: number,
  fallbackAverage?: number,
  externalTermRecords?: BasicStudentTermRecord[],
  promotionRules?: BasicPromotionRules,
): StudentCumulativeEvaluation {
  const rules = promotionRules
    ? {
        ...getResolvedPromotionRules(config, passMark),
        ...promotionRules,
        minAnnualAverage:
          typeof passMark === "number" && Number.isFinite(passMark)
            ? passMark
            : promotionRules.minAnnualAverage,
      }
    : getResolvedPromotionRules(config, passMark);
  const threshold = Math.max(0, Math.min(100, Math.round(rules.minAnnualAverage * 10) / 10));

  const currentSession =
    config.sessions.find((s) => s.id === config.activeSessionId) ||
    config.sessions[0];
  const sessionId = currentSession?.id || config.activeSessionId;
  const sessionTerms = [...(currentSession?.terms || [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  );

  const classLevel = (config.classes || []).find((c) => c.id === classId);
  const classSubjects = classLevel?.subjects || [];
  const subjectNameByKey = new Map<string, string>();
  const subjectObjByKey = new Map<string, (typeof classSubjects)[number]>();
  classSubjects.forEach((s) => {
    subjectNameByKey.set(s.id, s.name);
    subjectNameByKey.set(s.name, s.name);
    subjectObjByKey.set(s.id, s);
    subjectObjByKey.set(s.name, s);
  });

  const mode = getGradingMode(config);
  const rubricLevels = getResolvedRubricLevels(config);

  const allRecords = mergeTermRecordsPool(config, externalTermRecords);
  const termBreakdowns: StudentTermAverageBreakdown[] = [];
  const allSubjectPercentages: number[] = [];
  const perSubjectPcts = new Map<string, number[]>();

  for (const term of sessionTerms) {
    const exactRec = allRecords.find(
      (r) =>
        r.sessionId === sessionId &&
        r.termId === term.id &&
        r.classId === classId &&
        r.armId === armId &&
        r.studentId === studentId,
    );
    const fallbackRec =
      exactRec ||
      allRecords.find(
        (r) =>
          r.sessionId === sessionId &&
          r.termId === term.id &&
          r.classId === classId &&
          r.studentId === studentId,
      );

    const subjectPercentages: number[] = [];
    if (fallbackRec?.subjectScores) {
      for (const [subjKey, entry] of Object.entries(fallbackRec.subjectScores)) {
        if (!entry) continue;
        const matchedSubj = subjectObjByKey.get(subjKey);
        const subjComponents = getResolvedAssessmentComponents(config, matchedSubj);
        const evalEntry = computeEntryPercentEquivalent(
          entry,
          mode,
          subjComponents,
          rubricLevels,
        );
        if (!evalEntry.hasScore) continue;
        subjectPercentages.push(evalEntry.percent);
        allSubjectPercentages.push(evalEntry.percent);
        const resolvedName = subjectNameByKey.get(subjKey) || subjKey;
        const arr = perSubjectPcts.get(resolvedName) || [];
        arr.push(evalEntry.percent);
        perSubjectPcts.set(resolvedName, arr);
      }
    }

    const termAvg =
      subjectPercentages.length > 0
        ? Math.round(
            (subjectPercentages.reduce((sum, v) => sum + v, 0) /
              subjectPercentages.length) *
              10,
          ) / 10
        : null;

    termBreakdowns.push({
      termId: term.id,
      termName: term.name,
      average: termAvg,
      subjectCount: subjectPercentages.length,
    });
  }

  const subjectAverages: Record<string, number> = {};
  perSubjectPcts.forEach((vals, sName) => {
    if (vals.length > 0) {
      subjectAverages[sName] =
        Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    }
  });

  const termsRecorded = termBreakdowns.filter((t) => t.average !== null).length;
  let cumulativeAverage: number | null =
    allSubjectPercentages.length > 0
      ? Math.round(
          (allSubjectPercentages.reduce((sum, v) => sum + v, 0) /
            allSubjectPercentages.length) *
            10,
        ) / 10
      : null;

  if (
    cumulativeAverage === null &&
    typeof fallbackAverage === "number" &&
    Number.isFinite(fallbackAverage)
  ) {
    cumulativeAverage = Math.round(fallbackAverage * 10) / 10;
  }

  const hasScores = cumulativeAverage !== null;
  const ruleReasons: string[] = [];
  const failedRequiredSubjects: string[] = [];

  if (!hasScores) {
    ruleReasons.push("No term scores recorded yet");
  } else if (cumulativeAverage! < threshold) {
    ruleReasons.push(
      `Cumulative avg ${cumulativeAverage!.toFixed(1)}% < ${threshold}%`,
    );
  }

  // Evaluate required must-pass subjects (e.g. English & Mathematics) using per-subject promotionPassMark when set
  const defaultReqPass = Math.max(0, Math.min(100, rules.requiredSubjectPassMark ?? threshold));
  const resolveSubjectPassMark = (subjectName: string): number => {
    const subjObj =
      subjectObjByKey.get(subjectName) ||
      classSubjects.find(
        (cs) => normRuleText(cs.name) === normRuleText(subjectName),
      );
    if (
      typeof subjObj?.promotionPassMark === "number" &&
      Number.isFinite(subjObj.promotionPassMark)
    ) {
      return Math.max(0, Math.min(100, subjObj.promotionPassMark));
    }
    return defaultReqPass;
  };

  if (hasScores && (rules.requiredSubjectNames || []).length > 0) {
    (rules.requiredSubjectNames || []).forEach((reqName) => {
      const reqNorm = normRuleText(reqName);
      if (!reqNorm) return;
      const matchedEntry = Object.entries(subjectAverages).find(([sName]) => {
        const sn = normRuleText(sName);
        return sn === reqNorm || sn.includes(reqNorm) || reqNorm.includes(sn);
      });
      if (matchedEntry) {
        const [actualName, avg] = matchedEntry;
        const subjPass = resolveSubjectPassMark(actualName);
        if (avg < subjPass) {
          failedRequiredSubjects.push(actualName);
          ruleReasons.push(`Failed ${actualName} (${avg.toFixed(1)}% < ${subjPass}%)`);
        }
      } else {
        // Check if the class offers this subject at all
        const classOffers = classSubjects.find((cs) => {
          const sn = normRuleText(cs.name);
          return sn === reqNorm || sn.includes(reqNorm) || reqNorm.includes(sn);
        });
        if (classOffers && Object.keys(subjectAverages).length > 0) {
          failedRequiredSubjects.push(classOffers.name);
          ruleReasons.push(`No score in required subject ${classOffers.name}`);
        }
      }
    });
  }

  // Evaluate optional minSubjectsPassed using per-subject promotionPassMark when set
  if (
    hasScores &&
    typeof rules.minSubjectsPassed === "number" &&
    rules.minSubjectsPassed > 0 &&
    Object.keys(subjectAverages).length > 0
  ) {
    const passedCount = Object.entries(subjectAverages).filter(
      ([sName, avg]) => avg >= resolveSubjectPassMark(sName),
    ).length;
    if (passedCount < rules.minSubjectsPassed) {
      ruleReasons.push(
        `Passed ${passedCount}/${rules.minSubjectsPassed} required subjects`,
      );
    }
  }

  const meetsPassMark = hasScores && ruleReasons.length === 0;
  const suggestedDecision: BasicPromotionDecision = meetsPassMark
    ? "promoted"
    : rules.fallbackDecision || "repeated";

  return {
    studentId,
    cumulativeAverage,
    termBreakdowns,
    termsRecorded,
    totalTerms: sessionTerms.length,
    totalSubjectsGraded: allSubjectPercentages.length,
    hasScores,
    meetsPassMark,
    failedRequiredSubjects,
    ruleReasons,
    suggestedDecision,
    subjectAverages,
  };
}

export function evaluateClassArmForPromotion(
  config: BasicEducationConfig,
  classId: string,
  armId: string,
  students: BasicArmStudent[],
  passMark?: number,
  fallbackAverages?: Record<string, number>,
  externalTermRecords?: BasicStudentTermRecord[],
  promotionRules?: BasicPromotionRules,
): Record<string, StudentCumulativeEvaluation> {
  const result: Record<string, StudentCumulativeEvaluation> = {};
  for (const stu of students) {
    result[stu.id] = computeStudentCumulativeEvaluation(
      config,
      classId,
      armId,
      stu.id,
      passMark,
      fallbackAverages?.[stu.id],
      externalTermRecords,
      promotionRules,
    );
  }
  return result;
}

export function formatClassArmLabel(className: string, armName?: string): string {
  const cls = (className || "").trim();
  const arm = (armName || "").trim();
  if (!arm) return cls;
  if (/^[A-Za-z0-9]{1,2}$/.test(arm)) {
    return `${cls}${arm}`;
  }
  return `${cls} ${arm}`;
}

export function getNextSessionName(currentName: string): string {
  const trimmed = (currentName || "").trim();
  if (!trimmed) {
    const yr = new Date().getFullYear();
    return `${yr}/${yr + 1}`;
  }

  const slashOrDashMatch = trimmed.match(/(\d{4})\s*([/-])\s*(\d{4})/);
  if (slashOrDashMatch) {
    const startYear = Number(slashOrDashMatch[1]);
    const sep = slashOrDashMatch[2];
    const endYear = Number(slashOrDashMatch[3]);
    if (!Number.isNaN(startYear) && !Number.isNaN(endYear)) {
      return trimmed.replace(
        slashOrDashMatch[0],
        `${startYear + 1}${sep}${endYear + 1}`,
      );
    }
  }

  const singleYearMatch = trimmed.match(/\b(20\d{2})\b/);
  if (singleYearMatch) {
    const yr = Number(singleYearMatch[1]);
    return trimmed.replace(singleYearMatch[1], String(yr + 1));
  }

  return `${trimmed} (Next)`;
}

export function resolveNextClassAndArm(
  classes: BasicClassLevel[],
  sourceClassId: string,
  sourceArmId: string,
): ClassArmPromotionTarget | null {
  const sorted = sortClassesByOrder(classes);
  const idx = sorted.findIndex((c) => c.id === sourceClassId);
  if (idx < 0) return null;

  const sourceClass = sorted[idx];
  const sourceArm =
    sourceClass.arms.find((a) => a.id === sourceArmId) || sourceClass.arms[0];
  if (!sourceArm) return null;

  const fromLabel = formatClassArmLabel(sourceClass.name, sourceArm.name);
  const nextClass = sorted[idx + 1] || null;

  if (!nextClass) {
    return {
      sourceClass,
      sourceArm,
      targetClass: null,
      targetArm: null,
      isGraduating: true,
      willCreateTargetArm: false,
      fromLabel,
      toLabel: "Graduated / Alumni",
    };
  }

  const normalizedArmName = sourceArm.name.trim().toLowerCase();
  const matchingArm =
    nextClass.arms.find(
      (a) => a.name.trim().toLowerCase() === normalizedArmName,
    ) || null;

  const willCreateTargetArm = !matchingArm;
  const resolvedArmName = matchingArm ? matchingArm.name : sourceArm.name;

  return {
    sourceClass,
    sourceArm,
    targetClass: nextClass,
    targetArm: matchingArm,
    isGraduating: false,
    willCreateTargetArm,
    fromLabel,
    toLabel: formatClassArmLabel(nextClass.name, resolvedArmName),
  };
}

export function buildSchoolPromotionPlan(
  config: BasicEducationConfig,
  passMark?: number,
  externalTermRecords?: BasicStudentTermRecord[],
  promotionRules?: BasicPromotionRules,
): SchoolPromotionPlanRow[] {
  const resolvedPassMark = getResolvedPromotionPassMark(config, passMark);
  const sorted = sortClassesByOrder(config.classes || []);
  const rows: SchoolPromotionPlanRow[] = [];

  for (let i = sorted.length - 1; i >= 0; i--) {
    const cls = sorted[i];
    for (const arm of cls.arms || []) {
      const target = resolveNextClassAndArm(sorted, cls.id, arm.id);
      if (!target) continue;
      const students = arm.students || [];
      let passingCount = 0;
      let repeatingCount = 0;
      let ungradedCount = 0;

      for (const stu of students) {
        const evalResult = computeStudentCumulativeEvaluation(
          config,
          cls.id,
          arm.id,
          stu.id,
          resolvedPassMark,
          undefined,
          externalTermRecords,
          promotionRules,
        );
        if (!evalResult.hasScores) {
          ungradedCount += 1;
          repeatingCount += 1;
        } else if (evalResult.meetsPassMark) {
          passingCount += 1;
        } else {
          repeatingCount += 1;
        }
      }

      rows.push({
        sourceClassId: cls.id,
        sourceArmId: arm.id,
        fromLabel: target.fromLabel,
        toLabel: target.toLabel,
        isGraduating: target.isGraduating,
        studentCount: students.length,
        passingCount,
        repeatingCount,
        ungradedCount,
        order: cls.order ?? i,
      });
    }
  }

  return rows;
}

function sameStudent(a: BasicArmStudent, b: BasicArmStudent): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  if (
    a.admissionNo &&
    b.admissionNo &&
    a.admissionNo.trim().toLowerCase() === b.admissionNo.trim().toLowerCase()
  ) {
    return true;
  }
  if (
    a.email &&
    b.email &&
    a.email.trim().toLowerCase() === b.email.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

function mergeUniqueStudents(
  existing: BasicArmStudent[],
  incoming: BasicArmStudent[],
): BasicArmStudent[] {
  const next = [...existing];
  for (const stu of incoming) {
    if (!next.some((e) => sameStudent(e, stu))) {
      next.push(stu);
    }
  }
  return next;
}

/**
 * Assigns promoted students into target class arms based on the selected criteria.
 * Returns a map of targetArmId -> students[] (and any newly created arm if `same_arm` didn't exist).
 */
export function assignStudentsToTargetArms(params: {
  students: BasicArmStudent[];
  targetClass: BasicClassLevel;
  strategy: BasicArmAssignmentStrategy;
  sourceArmName?: string;
  evaluations?: Record<string, StudentCumulativeEvaluation>;
  manualArmByStudentId?: Record<string, string>;
  seedOffset?: number;
}): {
  assignmentsByArmId: Record<string, BasicArmStudent[]>;
  createdArm: BasicClassArm | null;
} {
  const {
    students,
    targetClass,
    strategy,
    sourceArmName,
    evaluations = {},
    manualArmByStudentId = {},
  } = params;

  const existingArms = targetClass.arms || [];
  let createdArm: BasicClassArm | null = null;
  let armsPool: BasicClassArm[] = [...existingArms];

  if (armsPool.length === 0) {
    createdArm = {
      id: `${targetClass.id}_arm_${Date.now()}`,
      name: sourceArmName || "A",
      formTeacherName: "",
      students: [],
    };
    armsPool = [createdArm];
  }

  const assignmentsByArmId: Record<string, BasicArmStudent[]> = {};
  armsPool.forEach((a) => {
    assignmentsByArmId[a.id] = [];
  });

  if (students.length === 0) {
    return { assignmentsByArmId, createdArm };
  }

  const findMatchingArm = (name?: string): BasicClassArm => {
    const norm = (name || "").trim().toLowerCase();
    const match = armsPool.find((a) => a.name.trim().toLowerCase() === norm);
    if (match) return match;
    if (strategy === "same_arm" && name) {
      createdArm = {
        id: `${targetClass.id}_arm_${Date.now()}`,
        name,
        formTeacherName: "",
        students: [],
      };
      armsPool.push(createdArm);
      assignmentsByArmId[createdArm.id] = [];
      return createdArm;
    }
    return armsPool[0];
  };

  if (strategy === "same_arm") {
    const dest = findMatchingArm(sourceArmName);
    assignmentsByArmId[dest.id].push(...students);
    return { assignmentsByArmId, createdArm };
  }

  if (strategy === "manual") {
    const fallbackArm = findMatchingArm(sourceArmName);
    students.forEach((stu) => {
      const chosenId = manualArmByStudentId[stu.id];
      const destId =
        chosenId && assignmentsByArmId[chosenId] ? chosenId : fallbackArm.id;
      assignmentsByArmId[destId].push(stu);
    });
    return { assignmentsByArmId, createdArm };
  }

  if (strategy === "random") {
    const shuffled = [...students];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    shuffled.forEach((stu, idx) => {
      const dest = armsPool[idx % armsPool.length];
      assignmentsByArmId[dest.id].push(stu);
    });
    return { assignmentsByArmId, createdArm };
  }

  if (strategy === "alphabetical") {
    const sorted = [...students].sort((a, b) =>
      (a.name || "").localeCompare(b.name || ""),
    );
    const chunkSize = Math.ceil(sorted.length / armsPool.length);
    sorted.forEach((stu, idx) => {
      const armIdx = Math.min(armsPool.length - 1, Math.floor(idx / chunkSize));
      assignmentsByArmId[armsPool[armIdx].id].push(stu);
    });
    return { assignmentsByArmId, createdArm };
  }

  if (strategy === "performance_streamed") {
    const sorted = [...students].sort(
      (a, b) =>
        (evaluations[b.id]?.cumulativeAverage ?? -1) -
        (evaluations[a.id]?.cumulativeAverage ?? -1),
    );
    const chunkSize = Math.ceil(sorted.length / armsPool.length);
    sorted.forEach((stu, idx) => {
      const armIdx = Math.min(armsPool.length - 1, Math.floor(idx / chunkSize));
      assignmentsByArmId[armsPool[armIdx].id].push(stu);
    });
    return { assignmentsByArmId, createdArm };
  }

  if (strategy === "balanced_ability") {
    const sorted = [...students].sort(
      (a, b) =>
        (evaluations[b.id]?.cumulativeAverage ?? -1) -
        (evaluations[a.id]?.cumulativeAverage ?? -1),
    );
    const n = armsPool.length;
    sorted.forEach((stu, idx) => {
      const cycle = Math.floor(idx / n);
      const pos = idx % n;
      const armIdx = cycle % 2 === 0 ? pos : n - 1 - pos;
      assignmentsByArmId[armsPool[armIdx].id].push(stu);
    });
    return { assignmentsByArmId, createdArm };
  }

  if (strategy === "gender_balanced") {
    const females: BasicArmStudent[] = [];
    const males: BasicArmStudent[] = [];
    const others: BasicArmStudent[] = [];
    students.forEach((s) => {
      const g = (s.gender || "").trim().toUpperCase();
      if (g === "F" || g === "FEMALE") females.push(s);
      else if (g === "M" || g === "MALE") males.push(s);
      else others.push(s);
    });
    let cursor = 0;
    [...females, ...males, ...others].forEach((stu) => {
      const dest = armsPool[cursor % armsPool.length];
      assignmentsByArmId[dest.id].push(stu);
      cursor += 1;
    });
    return { assignmentsByArmId, createdArm };
  }

  // track_based
  let fallbackIdx = 0;
  students.forEach((stu) => {
    const trackNorm = (stu.track || "").trim().toLowerCase();
    const matched = trackNorm
      ? armsPool.find(
          (a) =>
            (a.track || "").trim().toLowerCase() === trackNorm ||
            a.name.trim().toLowerCase().includes(trackNorm),
        )
      : undefined;
    const dest = matched || armsPool[fallbackIdx++ % armsPool.length];
    assignmentsByArmId[dest.id].push(stu);
  });

  return { assignmentsByArmId, createdArm };
}

export function ensureNextAcademicSession(
  config: BasicEducationConfig,
  customSessionName?: string,
): {
  sessions: BasicAcademicSession[];
  activeSessionId: string;
  activeTermId: string;
  fromSessionName: string;
  toSessionName: string;
} {
  const currentSession =
    config.sessions.find((s) => s.id === config.activeSessionId) ||
    config.sessions[0];
  const fromSessionName = currentSession?.name || "Current Session";
  const toSessionName = (
    customSessionName?.trim() || getNextSessionName(fromSessionName)
  ).trim();

  const existingNext = config.sessions.find(
    (s) => s.name.trim().toLowerCase() === toSessionName.toLowerCase(),
  );

  if (existingNext) {
    return {
      sessions: config.sessions,
      activeSessionId: existingNext.id,
      activeTermId: existingNext.terms[0]?.id || config.activeTermId,
      fromSessionName,
      toSessionName: existingNext.name,
    };
  }

  const ts = Date.now();
  const newSessionId = `bses_${ts}`;
  const templateTerms = currentSession?.terms?.length
    ? currentSession.terms
    : [
        { id: "t1", name: "First Term", order: 1 },
        { id: "t2", name: "Second Term", order: 2 },
        { id: "t3", name: "Third Term", order: 3 },
      ];

  const newTerms = templateTerms.map((t, idx) => ({
    id: `${newSessionId}_t${idx + 1}`,
    name: t.name,
    order: idx + 1,
  }));

  const createdSession: BasicAcademicSession = {
    id: newSessionId,
    name: toSessionName,
    terms: newTerms,
  };

  return {
    sessions: [...config.sessions, createdSession],
    activeSessionId: createdSession.id,
    activeTermId: newTerms[0]?.id || "",
    fromSessionName,
    toSessionName,
  };
}

export interface PromoteClassArmOptions {
  sourceClassId: string;
  sourceArmId: string;
  candidateStudents?: BasicArmStudent[];
  /** Explicit 3-way decisions: "promoted" | "administratively_promoted" | "repeated". */
  studentDecisions?: Record<string, BasicPromotionDecision>;
  /** Legacy fallback list of student IDs to promote if studentDecisions is omitted. */
  studentIdsToPromote?: string[];
  armAssignmentStrategy?: BasicArmAssignmentStrategy;
  manualTargetArmByStudentId?: Record<string, string>;
  externalTermRecords?: BasicStudentTermRecord[];
  evaluations?: Record<string, StudentCumulativeEvaluation>;
  passMark?: number;
  promotionRules?: BasicPromotionRules;
  advanceSession?: boolean;
  nextSessionName?: string;
  performedBy?: string;
}

export interface PromoteClassArmResult {
  nextConfig: BasicEducationConfig;
  log: BasicPromotionLog;
  targetClassId: string | null;
  targetArmId: string | null;
  nextSessionId: string;
  nextTermId: string;
}

export function promoteClassArm(
  config: BasicEducationConfig,
  options: PromoteClassArmOptions,
): PromoteClassArmResult {
  const target = resolveNextClassAndArm(
    config.classes || [],
    options.sourceClassId,
    options.sourceArmId,
  );
  if (!target) {
    throw new Error("Could not find the selected class arm to promote.");
  }

  const resolvedPassMark = getResolvedPromotionPassMark(
    config,
    options.passMark,
  );
  const strategy: BasicArmAssignmentStrategy =
    options.armAssignmentStrategy || "same_arm";

  const currentSession =
    config.sessions.find((s) => s.id === config.activeSessionId) ||
    config.sessions[0];
  const fromSessionName = currentSession?.name || "Current Session";
  const nowIso = new Date().toISOString();

  const roster = options.candidateStudents?.length
    ? options.candidateStudents
    : target.sourceArm.students || [];

  const legacyPromoteSet = new Set(options.studentIdsToPromote || []);

  const regularPromoted: BasicArmStudent[] = [];
  const adminPromoted: BasicArmStudent[] = [];
  const repeatedStudents: BasicArmStudent[] = [];

  for (const stu of roster) {
    const decision: BasicPromotionDecision = options.studentDecisions
      ? options.studentDecisions[stu.id] || "repeated"
      : legacyPromoteSet.has(stu.id)
        ? "promoted"
        : "repeated";

    if (decision === "promoted") {
      regularPromoted.push({
        ...stu,
        lastPromotionDecision: "promoted",
      });
    } else if (decision === "administratively_promoted") {
      adminPromoted.push({
        ...stu,
        lastPromotionDecision: "administratively_promoted",
      });
    } else {
      repeatedStudents.push({
        ...stu,
        lastPromotionDecision: "repeated",
      });
    }
  }

  const advancingStudents = [...regularPromoted, ...adminPromoted];
  let resolvedTargetArmId: string | null = target.targetArm?.id || null;
  const graduatedAdditions: BasicGraduatedStudent[] = [];

  const evaluations =
    options.evaluations ||
    evaluateClassArmForPromotion(
      config,
      target.sourceClass.id,
      target.sourceArm.id,
      roster,
      resolvedPassMark,
      undefined,
      options.externalTermRecords,
      options.promotionRules,
    );

  const assignmentPlan =
    !target.isGraduating && target.targetClass
      ? assignStudentsToTargetArms({
          students: advancingStudents,
          targetClass: target.targetClass,
          strategy,
          sourceArmName: target.sourceArm.name,
          evaluations,
          manualArmByStudentId: options.manualTargetArmByStudentId,
        })
      : null;

  if (assignmentPlan?.createdArm) {
    resolvedTargetArmId = assignmentPlan.createdArm.id;
  } else if (assignmentPlan && target.targetClass) {
    const firstNonEmpty = Object.entries(assignmentPlan.assignmentsByArmId).find(
      ([, list]) => list.length > 0,
    );
    if (firstNonEmpty) resolvedTargetArmId = firstNonEmpty[0];
  }

  const nextClasses: BasicClassLevel[] = (config.classes || []).map((cls) => {
    if (cls.id === target.sourceClass.id) {
      return {
        ...cls,
        arms: cls.arms.map((arm) =>
          arm.id !== target.sourceArm.id
            ? arm
            : {
                ...arm,
                students: repeatedStudents,
              },
        ),
      };
    }

    if (target.targetClass && cls.id === target.targetClass.id && assignmentPlan) {
      const updatedArms = cls.arms.map((arm) => {
        const incoming = assignmentPlan.assignmentsByArmId[arm.id] || [];
        if (incoming.length === 0) return arm;
        return {
          ...arm,
          students: mergeUniqueStudents(arm.students || [], incoming),
        };
      });

      if (assignmentPlan.createdArm) {
        const incomingNew =
          assignmentPlan.assignmentsByArmId[assignmentPlan.createdArm.id] || [];
        updatedArms.push({
          ...assignmentPlan.createdArm,
          students: incomingNew,
        });
      }

      return {
        ...cls,
        arms: updatedArms,
      };
    }

    return cls;
  });

  if (target.isGraduating) {
    for (const stu of advancingStudents) {
      graduatedAdditions.push({
        id: stu.id,
        name: stu.name,
        email: stu.email,
        admissionNo: stu.admissionNo,
        gender: stu.gender,
        graduatedFromClass: target.sourceClass.name,
        graduatedFromArm: target.sourceArm.name,
        sessionName: fromSessionName,
        graduatedAt: nowIso,
      });
    }
  }

  const sessionRollover = options.advanceSession
    ? ensureNextAcademicSession(config, options.nextSessionName)
    : {
        sessions: config.sessions,
        activeSessionId: config.activeSessionId,
        activeTermId: config.activeTermId,
        fromSessionName,
        toSessionName: undefined,
      };

  const toLabelResolved = target.isGraduating
    ? "Graduated / Alumni"
    : strategy === "same_arm"
      ? target.toLabel
      : `${target.targetClass?.name || "Next Class"} (${
          ARM_ASSIGNMENT_STRATEGIES.find((s) => s.id === strategy)?.shortLabel ||
          strategy
        })`;

  const log: BasicPromotionLog = {
    id: `promo_${Date.now()}`,
    scope: "arm",
    fromLabel: target.fromLabel,
    toLabel: toLabelResolved,
    promotedCount: target.isGraduating ? 0 : regularPromoted.length,
    administrativelyPromotedCount: target.isGraduating ? 0 : adminPromoted.length,
    repeatedCount: repeatedStudents.length,
    graduatedCount: target.isGraduating ? advancingStudents.length : 0,
    armAssignmentStrategy: strategy,
    passMarkUsed: resolvedPassMark,
    fromSessionName,
    toSessionName: sessionRollover.toSessionName,
    promotedAt: nowIso,
    performedBy: options.performedBy,
  };

  const nextConfig: BasicEducationConfig = {
    ...config,
    promotionPassMark: resolvedPassMark,
    promotionRules: options.promotionRules || config.promotionRules,
    sessions: sessionRollover.sessions,
    activeSessionId: sessionRollover.activeSessionId,
    activeTermId: sessionRollover.activeTermId,
    classes: nextClasses,
    graduatedStudents: [...graduatedAdditions, ...(config.graduatedStudents || [])],
    promotionHistory: [log, ...(config.promotionHistory || [])].slice(0, 25),
    updatedAt: nowIso,
  };

  return {
    nextConfig,
    log,
    targetClassId: target.targetClass?.id || null,
    targetArmId: resolvedTargetArmId,
    nextSessionId: sessionRollover.activeSessionId,
    nextTermId: sessionRollover.activeTermId,
  };
}

export interface PromoteEntireSchoolOptions {
  passMark?: number;
  promotionRules?: BasicPromotionRules;
  armAssignmentStrategy?: BasicArmAssignmentStrategy;
  /** If true, students below pass mark (or ungraded) are Administratively Promoted instead of Repeated. */
  adminPromoteBelowPass?: boolean;
  externalTermRecords?: BasicStudentTermRecord[];
  advanceSession?: boolean;
  nextSessionName?: string;
  performedBy?: string;
}

export interface PromoteEntireSchoolResult {
  nextConfig: BasicEducationConfig;
  log: BasicPromotionLog;
  nextSessionId: string;
  nextTermId: string;
}

/**
 * Promotes eligible students across ALL classes in ONE click, processing strictly
 * top-down so repeaters stay safely in place, and distributing advancing cohorts
 * into the next class arms according to the chosen `armAssignmentStrategy`.
 */
export function promoteEntireSchool(
  config: BasicEducationConfig,
  options: PromoteEntireSchoolOptions = {},
): PromoteEntireSchoolResult {
  const resolvedPassMark = getResolvedPromotionPassMark(
    config,
    options.passMark,
  );
  const strategy: BasicArmAssignmentStrategy =
    options.armAssignmentStrategy && options.armAssignmentStrategy !== "manual"
      ? options.armAssignmentStrategy
      : "same_arm";

  const sorted = sortClassesByOrder(config.classes || []);
  const currentSession =
    config.sessions.find((s) => s.id === config.activeSessionId) ||
    config.sessions[0];
  const fromSessionName = currentSession?.name || "Current Session";
  const nowIso = new Date().toISOString();

  const workingClasses: BasicClassLevel[] = sorted.map((cls) => ({
    ...cls,
    arms: (cls.arms || []).map((arm) => ({
      ...arm,
      students: [...(arm.students || [])],
    })),
  }));

  let totalPromoted = 0;
  let totalAdminPromoted = 0;
  let totalRepeated = 0;
  let totalGraduated = 0;
  const graduatedAdditions: BasicGraduatedStudent[] = [];

  for (let i = workingClasses.length - 1; i >= 0; i--) {
    const sourceClass = workingClasses[i];
    const targetClass = workingClasses[i + 1] || null;

    // Collect advancing students across all arms of `sourceClass` for pooled strategies
    // while keeping `same_arm` per-arm faithful.
    const pooledAdvancing: BasicArmStudent[] = [];
    const pooledEvals: Record<string, StudentCumulativeEvaluation> = {};

    for (let aIdx = 0; aIdx < sourceClass.arms.length; aIdx++) {
      const sourceArm = sourceClass.arms[aIdx];
      const roster = sourceArm.students || [];
      if (roster.length === 0) continue;

      const passingStudents: BasicArmStudent[] = [];
      const adminPromStudents: BasicArmStudent[] = [];
      const repeatingStudents: BasicArmStudent[] = [];

      for (const stu of roster) {
        const evaluation = computeStudentCumulativeEvaluation(
          config,
          sourceClass.id,
          sourceArm.id,
          stu.id,
          resolvedPassMark,
          undefined,
          options.externalTermRecords,
          options.promotionRules,
        );
        pooledEvals[stu.id] = evaluation;

        if (evaluation.meetsPassMark) {
          passingStudents.push({ ...stu, lastPromotionDecision: "promoted" });
        } else if (
          options.adminPromoteBelowPass ||
          options.promotionRules?.fallbackDecision === "administratively_promoted"
        ) {
          adminPromStudents.push({
            ...stu,
            lastPromotionDecision: "administratively_promoted",
          });
        } else {
          repeatingStudents.push({ ...stu, lastPromotionDecision: "repeated" });
        }
      }

      sourceArm.students = repeatingStudents;
      totalRepeated += repeatingStudents.length;

      const advancingArm = [...passingStudents, ...adminPromStudents];
      if (advancingArm.length === 0) continue;

      if (!targetClass) {
        for (const stu of advancingArm) {
          graduatedAdditions.push({
            id: stu.id,
            name: stu.name,
            email: stu.email,
            admissionNo: stu.admissionNo,
            gender: stu.gender,
            graduatedFromClass: sourceClass.name,
            graduatedFromArm: sourceArm.name,
            sessionName: fromSessionName,
            graduatedAt: nowIso,
          });
        }
        totalGraduated += advancingArm.length;
      } else if (strategy === "same_arm") {
        const normalizedArm = sourceArm.name.trim().toLowerCase();
        let targetArm = targetClass.arms.find(
          (a) => a.name.trim().toLowerCase() === normalizedArm,
        );

        if (!targetArm) {
          targetArm = {
            id: `${targetClass.id}_arm_${Date.now()}_${aIdx}`,
            name: sourceArm.name,
            formTeacherName: "",
            students: [],
          };
          targetClass.arms.push(targetArm);
        }

        targetArm.students = mergeUniqueStudents(
          targetArm.students,
          advancingArm,
        );
        totalPromoted += passingStudents.length;
        totalAdminPromoted += adminPromStudents.length;
      } else {
        pooledAdvancing.push(...advancingArm);
        totalPromoted += passingStudents.length;
        totalAdminPromoted += adminPromStudents.length;
      }
    }

    if (targetClass && strategy !== "same_arm" && pooledAdvancing.length > 0) {
      const plan = assignStudentsToTargetArms({
        students: pooledAdvancing,
        targetClass,
        strategy,
        evaluations: pooledEvals,
      });

      if (plan.createdArm) {
        targetClass.arms.push({
          ...plan.createdArm,
          students: plan.assignmentsByArmId[plan.createdArm.id] || [],
        });
      } else {
        targetClass.arms.forEach((arm) => {
          const incoming = plan.assignmentsByArmId[arm.id] || [];
          if (incoming.length > 0) {
            arm.students = mergeUniqueStudents(arm.students, incoming);
          }
        });
      }
    }
  }

  const sessionRollover = options.advanceSession
    ? ensureNextAcademicSession(config, options.nextSessionName)
    : {
        sessions: config.sessions,
        activeSessionId: config.activeSessionId,
        activeTermId: config.activeTermId,
        fromSessionName,
        toSessionName: undefined,
      };

  const firstClassName = workingClasses[0]?.name || "All Classes";
  const lastClassName =
    workingClasses[workingClasses.length - 1]?.name || "Final Class";

  const log: BasicPromotionLog = {
    id: `promo_school_${Date.now()}`,
    scope: "school",
    fromLabel:
      workingClasses.length > 1
        ? `${firstClassName} – ${lastClassName}`
        : firstClassName,
    toLabel: `Next Class Level / Alumni (${
      ARM_ASSIGNMENT_STRATEGIES.find((s) => s.id === strategy)?.shortLabel ||
      strategy
    })`,
    promotedCount: totalPromoted,
    administrativelyPromotedCount: totalAdminPromoted,
    repeatedCount: totalRepeated,
    graduatedCount: totalGraduated,
    armAssignmentStrategy: strategy,
    passMarkUsed: resolvedPassMark,
    fromSessionName,
    toSessionName: sessionRollover.toSessionName,
    promotedAt: nowIso,
    performedBy: options.performedBy,
  };

  const nextConfig: BasicEducationConfig = {
    ...config,
    promotionPassMark: resolvedPassMark,
    promotionRules: options.promotionRules || config.promotionRules,
    sessions: sessionRollover.sessions,
    activeSessionId: sessionRollover.activeSessionId,
    activeTermId: sessionRollover.activeTermId,
    classes: workingClasses,
    graduatedStudents: [
      ...graduatedAdditions,
      ...(config.graduatedStudents || []),
    ],
    promotionHistory: [log, ...(config.promotionHistory || [])].slice(0, 25),
    updatedAt: nowIso,
  };

  return {
    nextConfig,
    log,
    nextSessionId: sessionRollover.activeSessionId,
    nextTermId: sessionRollover.activeTermId,
  };
}
