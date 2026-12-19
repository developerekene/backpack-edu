import type {
  Assessment,
  Course,
  HigherAcademicStanding,
  HigherCatalogCourse,
  HigherCourseRegistrationDoc,
  HigherEducationConfig,
  HigherFeeItem,
  HigherGradeBand,
  HigherGradingScaleConfig,
  HigherProgram,
  HigherSemesterResultDoc,
  HigherStudentCourseScore,
  HigherStudentFeeLedger,
  HigherStudentRecord,
  Submission,
} from "../types";

// =========================================================================
// GRADE & HONOURS COMPUTATION
// =========================================================================

export const computeHigherCourseGrade = (
  totalScore: number,
  scale: HigherGradingScaleConfig,
): HigherGradeBand => {
  const clamped = Math.max(0, Math.min(100, Math.round(totalScore * 10) / 10));
  const sorted = [...(scale.bands || [])].sort(
    (a, b) => b.minScore - a.minScore,
  );
  const found = sorted.find(
    (b) => clamped >= b.minScore && clamped <= b.maxScore + 0.99,
  );
  if (found) return found;
  return (
    sorted[sorted.length - 1] || {
      grade: "F",
      minScore: 0,
      maxScore: 39,
      gradePoint: 0,
      remark: "Fail",
      isPassing: false,
    }
  );
};

export const computeHigherHonoursClass = (
  cgpaOrPercent: number,
  scale: HigherGradingScaleConfig,
): string => {
  const sorted = [...(scale.honoursBands || [])].sort(
    (a, b) => b.minGpaOrPercent - a.minGpaOrPercent,
  );
  const match = sorted.find((h) => cgpaOrPercent >= h.minGpaOrPercent - 0.001);
  return match?.label || "Unclassified";
};

export const formatHigherGpa = (
  value: number,
  scale: HigherGradingScaleConfig,
): string => {
  if (scale.usePercentageHonours) {
    return `${value.toFixed(1)}%`;
  }
  return `${value.toFixed(2)} / ${scale.maxGpa.toFixed(1)}`;
};

// =========================================================================
// CARRYOVER & PREREQUISITE ENGINE
// =========================================================================

export interface CarryoverCandidate {
  courseId: string;
  code: string;
  title: string;
  creditUnits: number;
  category: "core" | "elective" | "gst";
  failedSessionName: string;
  failedPeriodName: string;
  lastScore: number;
  lastGrade: string;
}

/**
 * Inspects a student's historical Senate-approved semester results and detects:
 * 1) Passed course codes (used to verify prerequisites)
 * 2) Outstanding failed core/GST courses that must be flagged as Carryovers
 */
export const analyzeStudentAcademicHistory = (
  studentId: string,
  allResultDocs: HigherSemesterResultDoc[],
  scale: HigherGradingScaleConfig,
  options?: { excludeDocId?: string; onlySenateApproved?: boolean },
) => {
  const passedCodes = new Set<string>();
  const failedMap = new Map<string, CarryoverCandidate>();

  const relevantDocs = allResultDocs
    .filter((d) => d.id !== options?.excludeDocId)
    .filter((d) =>
      options?.onlySenateApproved ? d.workflowStatus === "senate_approved" : true,
    )
    .sort((a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || ""));

  relevantDocs.forEach((doc) => {
    const stuScores = doc.scoresByStudent?.[studentId] || {};
    Object.values(stuScores).forEach((entry) => {
      if (typeof entry.totalScore !== "number") return;
      const band = computeHigherCourseGrade(entry.totalScore, scale);
      const normCode = entry.code.trim().toUpperCase();
      if (band.isPassing && entry.totalScore >= scale.passMark) {
        passedCodes.add(normCode);
        failedMap.delete(normCode);
      } else if (entry.category === "core" || entry.category === "gst") {
        failedMap.set(normCode, {
          courseId: entry.courseId,
          code: entry.code,
          title: entry.title,
          creditUnits: entry.creditUnits,
          category: entry.category,
          failedSessionName: doc.sessionName,
          failedPeriodName: doc.periodName,
          lastScore: entry.totalScore,
          lastGrade: band.grade,
        });
      }
    });
  });

  return {
    passedCodes,
    carryovers: Array.from(failedMap.values()),
  };
};

export const checkCoursePrerequisites = (
  course: HigherCatalogCourse,
  passedCodes: Set<string>,
): { met: boolean; missing: string[] } => {
  const missing = (course.prerequisiteCodes || [])
    .map((c) => c.trim().toUpperCase())
    .filter((code) => code && !passedCodes.has(code));
  return { met: missing.length === 0, missing };
};

// =========================================================================
// TUITION, ITEMIZED LEVIES & PAYSTACK SPLIT CLEARANCE ENGINE
// =========================================================================

export interface StudentClearanceSummary {
  totalBilled: number;
  requiredForExamTotal: number;
  totalPaid: number;
  requiredForExamPaid: number;
  percentPaid: number;
  requiredPercentPaid: number;
  outstandingBalance: number;
  lateFeeDue: number;
  isRegistrationCleared: boolean;
  isExamCleared: boolean;
  isResultsCleared: boolean;
  subaccountBreakdown: Array<{
    subaccountCode: string;
    accountLabel: string;
    billedAmount: number;
    paidAmount: number;
    itemNames: string[];
  }>;
}

export const evaluateStudentFeeClearance = (
  ledger: HigherStudentFeeLedger | undefined,
  config: HigherEducationConfig,
  options?: { isLateRegistration?: boolean },
): StudentClearanceSummary => {
  const feeItems: HigherFeeItem[] = config.tuitionConfig?.feeItems || [];
  const paidAmounts = ledger?.paidAmountsByItemId || {};
  const paidIds = new Set(ledger?.paidItemIds || []);

  let totalBilled = 0;
  let requiredForExamTotal = 0;
  let requiredForRegTotal = 0;
  let totalPaid = 0;
  let requiredForExamPaid = 0;
  let requiredForRegPaid = 0;

  const subMap = new Map<
    string,
    {
      subaccountCode: string;
      accountLabel: string;
      billedAmount: number;
      paidAmount: number;
      itemNames: string[];
    }
  >();

  feeItems.forEach((item) => {
    const rawPaid =
      paidIds.has(item.id)
        ? item.amount
        : Math.min(item.amount, Number(paidAmounts[item.id] || 0));

    if (!item.optional || rawPaid > 0) {
      totalBilled += item.amount;
      totalPaid += rawPaid;
    }

    if (item.requiredForExamClearance) {
      requiredForExamTotal += item.amount;
      requiredForExamPaid += rawPaid;
    }
    if (item.requiredForRegistration) {
      requiredForRegTotal += item.amount;
      requiredForRegPaid += rawPaid;
    }

    const subKey = `${item.paystackSubaccountCode || "MAIN"}__${item.paystackAccountLabel || "Bursary Main Account"}`;
    const bucket = subMap.get(subKey) || {
      subaccountCode: item.paystackSubaccountCode || "MAIN_BURSARY",
      accountLabel: item.paystackAccountLabel || "University Bursary Main",
      billedAmount: 0,
      paidAmount: 0,
      itemNames: [],
    };
    if (!item.optional || rawPaid > 0) {
      bucket.billedAmount += item.amount;
      bucket.paidAmount += rawPaid;
      bucket.itemNames.push(item.name);
    }
    subMap.set(subKey, bucket);
  });

  const lateFeeDue =
    config.tuitionConfig?.lateRegistrationEnabled &&
    (ledger?.lateFeeApplied || options?.isLateRegistration) &&
    !ledger?.lateFeePaid
      ? config.tuitionConfig.lateRegistrationPenaltyAmount || 0
      : 0;

  if (lateFeeDue > 0) {
    totalBilled += lateFeeDue;
    requiredForExamTotal += lateFeeDue;
  }

  const percentPaid =
    totalBilled > 0 ? Math.min(100, (totalPaid / totalBilled) * 100) : 100;
  const requiredPercentPaid =
    requiredForExamTotal > 0
      ? Math.min(100, (requiredForExamPaid / requiredForExamTotal) * 100)
      : 100;
  const minPct = config.tuitionConfig?.minPercentForExamClearance ?? 100;
  const manuallyCleared = Boolean(ledger?.manuallyClearedByBursar);

  const isRegistrationCleared =
    manuallyCleared ||
    requiredForRegTotal === 0 ||
    requiredForRegPaid >= requiredForRegTotal;
  const isExamCleared =
    !config.tuitionConfig?.holdExamDocketUntilCleared ||
    manuallyCleared ||
    (requiredPercentPaid >= minPct && lateFeeDue === 0);
  const isResultsCleared =
    !config.tuitionConfig?.holdResultsUntilCleared ||
    manuallyCleared ||
    (requiredPercentPaid >= minPct && lateFeeDue === 0);

  return {
    totalBilled,
    requiredForExamTotal,
    totalPaid,
    requiredForExamPaid,
    percentPaid,
    requiredPercentPaid,
    outstandingBalance: Math.max(0, totalBilled - totalPaid),
    lateFeeDue,
    isRegistrationCleared,
    isExamCleared,
    isResultsCleared,
    subaccountBreakdown: Array.from(subMap.values()),
  };
};

// =========================================================================
// SENATE BROADSHEET & CUMULATIVE GPA / TRANSCRIPT ENGINE
// =========================================================================

export interface HigherStudentSemesterMetrics {
  student: HigherStudentRecord;
  courses: HigherStudentCourseScore[];
  unitsRegistered: number;
  unitsPassed: number;
  unitsFailed: number;
  qualityPoints: number;
  semesterGpa: number; // GPA or weighted average % for UK Honours
  cumulativeUnitsAttempted: number;
  cumulativeUnitsPassed: number;
  cumulativeQualityPoints: number;
  cgpa: number;
  honoursClass: string;
  standing: HigherAcademicStanding;
  carryoverCodes: string[];
  isGraduationEligible: boolean;
  graduationDeficitUnits: number;
  clearance: StudentClearanceSummary;
}

export interface HigherSenateBroadsheet {
  courses: HigherCatalogCourse[];
  rows: HigherStudentSemesterMetrics[];
  summary: {
    totalStudents: number;
    goodStandingCount: number;
    probationCount: number;
    withdrawnCount: number;
    graduatingCount: number;
    classAverageGpa: number;
  };
}

export const computeHigherStudentHistoryAndTranscript = (params: {
  student: HigherStudentRecord;
  program?: HigherProgram;
  allResultDocs: HigherSemesterResultDoc[];
  config: HigherEducationConfig;
  onlySenateApproved?: boolean;
}) => {
  const { student, program, allResultDocs, config, onlySenateApproved } = params;
  const scale = config.gradingScale;

  const studentDocs = allResultDocs
    .filter((d) =>
      onlySenateApproved ? d.workflowStatus === "senate_approved" : true,
    )
    .filter((d) => {
      const stuScores = d.scoresByStudent?.[student.id];
      return stuScores && Object.keys(stuScores).length > 0;
    })
    .sort((a, b) =>
      `${a.sessionName}_${a.periodName}`.localeCompare(
        `${b.sessionName}_${b.periodName}`,
      ),
    );

  let cumAttempted = 0;
  let cumPassed = 0;
  let cumQP = 0;
  let cumWeightedPercentSum = 0;
  const passedCodes = new Set<string>();
  const failedCoreMap = new Map<string, string>();

  const semesters = studentDocs.map((doc) => {
    const rawEntries = Object.values(doc.scoresByStudent?.[student.id] || {});
    let semAttempted = 0;
    let semPassed = 0;
    let semFailed = 0;
    let semQP = 0;
    let semWeightedPercent = 0;

    const evaluatedCourses: HigherStudentCourseScore[] = rawEntries.map((c) => {
      const total =
        typeof c.totalScore === "number"
          ? c.totalScore
          : typeof c.caScore === "number" || typeof c.examScore === "number"
            ? Math.min(100, (c.caScore || 0) + (c.examScore || 0))
            : undefined;
      if (typeof total !== "number") return c;
      const band = computeHigherCourseGrade(total, scale);
      const passed = band.isPassing && total >= scale.passMark;
      const qp = Math.round(band.gradePoint * c.creditUnits * 100) / 100;

      semAttempted += c.creditUnits;
      if (passed) {
        semPassed += c.creditUnits;
        passedCodes.add(c.code.trim().toUpperCase());
        failedCoreMap.delete(c.code.trim().toUpperCase());
      } else {
        semFailed += c.creditUnits;
        if (c.category === "core" || c.category === "gst") {
          failedCoreMap.set(c.code.trim().toUpperCase(), c.code);
        }
      }
      semQP += qp;
      semWeightedPercent += total * c.creditUnits;

      return {
        ...c,
        totalScore: Math.round(total * 10) / 10,
        grade: band.grade,
        gradePoint: band.gradePoint,
        qualityPoints: qp,
        isPassed: passed,
      };
    });

    cumAttempted += semAttempted;
    cumPassed += semPassed;
    cumQP += semQP;
    cumWeightedPercentSum += semWeightedPercent;

    const semesterGpa =
      semAttempted > 0
        ? scale.usePercentageHonours
          ? Math.round((semWeightedPercent / semAttempted) * 10) / 10
          : Math.round((semQP / semAttempted) * 100) / 100
        : 0;

    const runningCgpa =
      cumAttempted > 0
        ? scale.usePercentageHonours
          ? Math.round((cumWeightedPercentSum / cumAttempted) * 10) / 10
          : Math.round((cumQP / cumAttempted) * 100) / 100
        : 0;

    return {
      doc,
      courses: evaluatedCourses,
      unitsRegistered: semAttempted,
      unitsPassed: semPassed,
      unitsFailed: semFailed,
      qualityPoints: Math.round(semQP * 100) / 100,
      semesterGpa,
      runningCgpa,
    };
  });

  const finalCgpa =
    cumAttempted > 0
      ? scale.usePercentageHonours
        ? Math.round((cumWeightedPercentSum / cumAttempted) * 10) / 10
        : Math.round((cumQP / cumAttempted) * 100) / 100
      : 0;

  const honoursClass = computeHigherHonoursClass(finalCgpa, scale);
  const outstandingCarryovers = Array.from(failedCoreMap.values());
  const gradMin = program?.graduationMinCredits || 120;
  const isGraduationEligible =
    cumPassed >= gradMin &&
    outstandingCarryovers.length === 0 &&
    finalCgpa >= scale.probationThreshold;

  let standing: HigherAcademicStanding = "Good Standing";
  if (isGraduationEligible) {
    standing = "Graduating List";
  } else if (cumAttempted > 0 && finalCgpa < scale.withdrawalThreshold) {
    standing = "Advice to Withdraw";
  } else if (cumAttempted > 0 && finalCgpa < scale.probationThreshold) {
    standing = "Academic Probation";
  }

  return {
    semesters,
    cumulativeUnitsAttempted: cumAttempted,
    cumulativeUnitsPassed: cumPassed,
    cumulativeQualityPoints: Math.round(cumQP * 100) / 100,
    cgpa: finalCgpa,
    honoursClass,
    standing,
    outstandingCarryovers,
    isGraduationEligible,
    graduationMinCredits: gradMin,
    graduationDeficitUnits: Math.max(0, gradMin - cumPassed),
  };
};

export const computeSenateBroadsheet = (params: {
  currentDoc: HigherSemesterResultDoc;
  allResultDocs: HigherSemesterResultDoc[];
  registrations: HigherCourseRegistrationDoc[];
  program: HigherProgram;
  students: HigherStudentRecord[];
  config: HigherEducationConfig;
}): HigherSenateBroadsheet => {
  const { currentDoc, allResultDocs, registrations, program, students, config } =
    params;
  const scale = config.gradingScale;

  // Determine all courses relevant to this semester broadsheet (program catalog courses + any carryovers registered/scored)
  const courseMap = new Map<string, HigherCatalogCourse>();
  program.courses
    .filter((c) => c.level === currentDoc.level)
    .forEach((c) => courseMap.set(c.id, c));

  // Include any additional courses present in registrations or scores
  registrations.forEach((reg) => {
    reg.courses.forEach((rc) => {
      if (!courseMap.has(rc.courseId)) {
        courseMap.set(rc.courseId, {
          id: rc.courseId,
          code: rc.code,
          title: rc.title,
          creditUnits: rc.creditUnits,
          category: rc.category,
          level: currentDoc.level,
          periodIndex: 1,
          prerequisiteCodes: [],
        });
      }
    });
  });

  // Merge currentDoc into allResultDocs so live edits reflect immediately in CGPA
  const mergedDocs = [
    ...allResultDocs.filter((d) => d.id !== currentDoc.id),
    currentDoc,
  ];

  const rows: HigherStudentSemesterMetrics[] = students.map((student) => {
    const stuScores = Object.values(
      currentDoc.scoresByStudent?.[student.id] || {},
    );
    let unitsRegistered = 0;
    let unitsPassed = 0;
    let unitsFailed = 0;
    let qualityPoints = 0;
    let weightedPercentSum = 0;

    const evaluated: HigherStudentCourseScore[] = stuScores.map((c) => {
      const total =
        typeof c.totalScore === "number"
          ? c.totalScore
          : typeof c.caScore === "number" || typeof c.examScore === "number"
            ? Math.min(100, (c.caScore || 0) + (c.examScore || 0))
            : undefined;
      if (typeof total !== "number") return c;
      const band = computeHigherCourseGrade(total, scale);
      const passed = band.isPassing && total >= scale.passMark;
      const qp = Math.round(band.gradePoint * c.creditUnits * 100) / 100;
      unitsRegistered += c.creditUnits;
      if (passed) unitsPassed += c.creditUnits;
      else unitsFailed += c.creditUnits;
      qualityPoints += qp;
      weightedPercentSum += total * c.creditUnits;
      return {
        ...c,
        totalScore: Math.round(total * 10) / 10,
        grade: band.grade,
        gradePoint: band.gradePoint,
        qualityPoints: qp,
        isPassed: passed,
      };
    });

    const semesterGpa =
      unitsRegistered > 0
        ? scale.usePercentageHonours
          ? Math.round((weightedPercentSum / unitsRegistered) * 10) / 10
          : Math.round((qualityPoints / unitsRegistered) * 100) / 100
        : 0;

    const hist = computeHigherStudentHistoryAndTranscript({
      student,
      program,
      allResultDocs: mergedDocs,
      config,
      onlySenateApproved: false,
    });

    const reg = registrations.find((r) => r.studentId === student.id);
    const clearance = evaluateStudentFeeClearance(
      currentDoc.feeLedgersByStudent?.[student.id],
      config,
      { isLateRegistration: reg?.isLateRegistration },
    );

    return {
      student,
      courses: evaluated,
      unitsRegistered,
      unitsPassed,
      unitsFailed,
      qualityPoints: Math.round(qualityPoints * 100) / 100,
      semesterGpa,
      cumulativeUnitsAttempted: hist.cumulativeUnitsAttempted,
      cumulativeUnitsPassed: hist.cumulativeUnitsPassed,
      cumulativeQualityPoints: hist.cumulativeQualityPoints,
      cgpa: hist.cgpa,
      honoursClass: hist.honoursClass,
      standing: hist.standing,
      carryoverCodes: hist.outstandingCarryovers,
      isGraduationEligible: hist.isGraduationEligible,
      graduationDeficitUnits: hist.graduationDeficitUnits,
      clearance,
    };
  });

  const gradedRows = rows.filter((r) => r.unitsRegistered > 0);
  const classAverageGpa =
    gradedRows.length > 0
      ? Math.round(
          (gradedRows.reduce((s, r) => s + r.semesterGpa, 0) /
            gradedRows.length) *
            100,
        ) / 100
      : 0;

  return {
    courses: Array.from(courseMap.values()),
    rows,
    summary: {
      totalStudents: rows.length,
      goodStandingCount: rows.filter((r) => r.standing === "Good Standing").length,
      probationCount: rows.filter((r) => r.standing === "Academic Probation").length,
      withdrawnCount: rows.filter((r) => r.standing === "Advice to Withdraw").length,
      graduatingCount: rows.filter((r) => r.standing === "Graduating List").length,
      classAverageGpa,
    },
  };
};

// =========================================================================
// AUTO-SYNC FROM BACKPACK ASSESSMENTS (CA + EXAM)
// =========================================================================

export const syncHigherCourseScoresFromBackpack = (params: {
  catalogCourse: HigherCatalogCourse;
  students: HigherStudentRecord[];
  existingScoresByStudent: Record<string, Record<string, HigherStudentCourseScore>>;
  courses: Course[];
  assessments: Assessment[];
  submissions: Submission[];
  scale: HigherGradingScaleConfig;
}): {
  nextScoresByStudent: Record<string, Record<string, HigherStudentCourseScore>>;
  syncedCount: number;
} => {
  const {
    catalogCourse,
    students,
    existingScoresByStudent,
    courses,
    assessments,
    submissions,
    scale,
  } = params;

  const matchedCourse =
    courses.find((c) => c.id === catalogCourse.linkedCourseId) ||
    courses.find(
      (c) =>
        c.title.toLowerCase().includes(catalogCourse.code.toLowerCase()) ||
        c.title.toLowerCase().includes(catalogCourse.title.toLowerCase()),
    );

  const nextScoresByStudent: Record<
    string,
    Record<string, HigherStudentCourseScore>
  > = { ...existingScoresByStudent };

  if (!matchedCourse) {
    return { nextScoresByStudent, syncedCount: 0 };
  }

  const courseAssessments = assessments.filter(
    (a) => a.courseId === matchedCourse.id,
  );
  if (courseAssessments.length === 0) {
    return { nextScoresByStudent, syncedCount: 0 };
  }

  const assById = new Map(courseAssessments.map((a) => [a.id, a]));
  let syncedCount = 0;

  students.forEach((stu) => {
    const stuSubs = submissions.filter(
      (s) =>
        s.courseId === matchedCourse.id &&
        (s.userId === stu.userId ||
          s.userId === stu.id ||
          s.studentId === stu.id ||
          (s.userName &&
            s.userName.toLowerCase() === stu.name.toLowerCase())),
    );
    if (stuSubs.length === 0) return;

    const caRatios: number[] = [];
    const examRatios: number[] = [];

    stuSubs.forEach((sub) => {
      const ass = assById.get(sub.assessmentId);
      if (!ass) return;
      const raw =
        typeof sub.score === "number"
          ? sub.score
          : typeof sub.autoGradedPoints === "number"
            ? sub.autoGradedPoints
            : null;
      if (raw === null) return;
      const max =
        (typeof sub.autoGradedMax === "number" && sub.autoGradedMax > 0
          ? sub.autoGradedMax
          : ass.maxScore) || 100;
      const ratio = Math.max(0, Math.min(1, raw / max));
      if (ass.type === "exam") {
        examRatios.push(ratio);
      } else {
        caRatios.push(ratio);
      }
    });

    if (caRatios.length === 0 && examRatios.length === 0) return;

    const prevMap = { ...(nextScoresByStudent[stu.id] || {}) };
    const prevEntry = prevMap[catalogCourse.id] || {
      courseId: catalogCourse.id,
      code: catalogCourse.code,
      title: catalogCourse.title,
      creditUnits: catalogCourse.creditUnits,
      category: catalogCourse.category,
    };

    const caScore =
      caRatios.length > 0
        ? Math.round(
            (caRatios.reduce((a, b) => a + b, 0) / caRatios.length) *
              scale.caWeight *
              10,
          ) / 10
        : prevEntry.caScore ?? 0;

    const examScore =
      examRatios.length > 0
        ? Math.round(
            (examRatios.reduce((a, b) => a + b, 0) / examRatios.length) *
              scale.examWeight *
              10,
          ) / 10
        : prevEntry.examScore ?? 0;

    const total = Math.min(100, Math.round((caScore + examScore) * 10) / 10);
    const band = computeHigherCourseGrade(total, scale);

    prevMap[catalogCourse.id] = {
      ...prevEntry,
      caScore,
      examScore,
      totalScore: total,
      grade: band.grade,
      gradePoint: band.gradePoint,
      qualityPoints: Math.round(band.gradePoint * catalogCourse.creditUnits * 100) / 100,
      isPassed: band.isPassing && total >= scale.passMark,
      autoSyncedAt: new Date().toISOString(),
    };

    nextScoresByStudent[stu.id] = prevMap;
    syncedCount += 1;
  });

  return { nextScoresByStudent, syncedCount };
};

// =========================================================================
// QR VERIFICATION CODE & URL
// =========================================================================

export const generateHigherVerificationCode = (
  orgOwnerId: string,
  docType: string,
  studentId: string,
  salt = "he",
): string => {
  const seed = `${orgOwnerId}|${docType}|${studentId}|${salt}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(0, 6);
  const part2 = (h2 >>> 0).toString(36).toUpperCase().padStart(4, "0").slice(0, 4);
  return `HE-${part1}-${part2}`;
};

export const buildHigherVerificationUrl = (params: {
  orgOwnerId: string;
  code: string;
  docType: "transcript" | "certificate" | "result_slip" | "exam_docket" | "course_form";
}): string => {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://backpack.edu";
  const qs = new URLSearchParams({
    mode: "higher",
    org: params.orgOwnerId,
    code: params.code,
    type: params.docType,
  });
  return `${origin}/verify-report?${qs.toString()}`;
};
