import type {
  Assessment,
  AttendanceRecord,
  BasicArmStudent,
  BasicArmWorkflowState,
  BasicAssessmentComponent,
  BasicAutoCommentBand,
  BasicClassArm,
  BasicClassLevel,
  BasicClassSubject,
  BasicEducationConfig,
  BasicGradingBand,
  BasicGradingMode,
  BasicPromotionDecision,
  BasicPromotionRules,
  BasicReportCardConfig,
  BasicRubricLevel,
  BasicStudentTermRecord,
  BasicSubjectScoreEntry,
  Course,
  EnrollmentRequest,
  Organization,
  Submission,
} from "../types";
import { computeBasicGrade } from "../data/basicEducationPresets";

export interface GradingModeMeta {
  id: BasicGradingMode;
  label: string;
  shortLabel: string;
  description: string;
  supportsRanking: boolean;
  supportsNumericStats: boolean;
  exampleRegion: string;
}

export const BASIC_GRADING_MODES: GradingModeMeta[] = [
  {
    id: "numeric_components",
    label: "Flexible Numeric Components (Customisable CAs + Project + Exam)",
    shortLabel: "Numeric Components (%)",
    description:
      "Define any number of assessment components (e.g. CA1 + CA2 + Exam, or CA1 + CA2 + CA3 + Project + Exam) summing to 100%.",
    supportsRanking: true,
    supportsNumericStats: true,
    exampleRegion: "West Africa, UK/Intl, US, Asia, Global",
  },
  {
    id: "out_of_20_weighted",
    label: "Scores Out of 20 with Subject Coefficients",
    shortLabel: "Out of 20 (Weighted)",
    description:
      "Grade each subject out of 20 with custom subject coefficients (e.g. Math x4, Art x1) for weighted term averages.",
    supportsRanking: true,
    supportsNumericStats: true,
    exampleRegion: "France, Francophone Africa, Europe, Morocco",
  },
  {
    id: "rubric_competency",
    label: "Competency Rubric Ratings (EE, ME, AE, BE)",
    shortLabel: "Competency Rubric",
    description:
      "Non-numeric competency descriptors (Exceeding, Meeting, Approaching, Below Expectations) without raw percentage pressure.",
    supportsRanking: false,
    supportsNumericStats: false,
    exampleRegion: "Kenya CBC, Modern Competency Curricula",
  },
  {
    id: "standards_based",
    label: "Standards-Based Mastery (4, 3, 2, 1)",
    shortLabel: "Standards-Based (4–1)",
    description:
      "Mastery levels per learning standard (4 Exemplary, 3 Proficient, 2 Developing, 1 Emerging) with optional teacher narrative.",
    supportsRanking: false,
    supportsNumericStats: false,
    exampleRegion: "US Elementary/Middle, IB PYP/MYP, International",
  },
  {
    id: "effort_attainment",
    label: "Attainment & Effort Dual Grades",
    shortLabel: "Effort & Attainment",
    description:
      "Separates academic Attainment (A*–F) from student Effort/Conduct (1–5) so progress and attitude are both recognised.",
    supportsRanking: false,
    supportsNumericStats: false,
    exampleRegion: "British Independent, Commonwealth, Intl Schools",
  },
  {
    id: "narrative_milestone",
    label: "Early Years Developmental Milestones & Narrative Report",
    shortLabel: "Narrative & Milestones",
    description:
      "Holistic developmental milestone tracking and narrative observations per learning area — zero percentages and no class ranking.",
    supportsRanking: false,
    supportsNumericStats: false,
    exampleRegion: "EYFS, Montessori, Kindergarten & Nursery",
  },
];

export const DEFAULT_RUBRIC_COMPETENCY_LEVELS: BasicRubricLevel[] = [
  {
    code: "EE",
    label: "Exceeding Expectations",
    description: "Consistently demonstrates mastery beyond grade-level expectations.",
    numericEquivalent: 90,
    color: "#059669",
  },
  {
    code: "ME",
    label: "Meeting Expectations",
    description: "Solidly meets learning objectives independently.",
    numericEquivalent: 75,
    color: "#0078d4",
  },
  {
    code: "AE",
    label: "Approaching Expectations",
    description: "Progressing toward expectations with occasional guidance.",
    numericEquivalent: 55,
    color: "#d97706",
  },
  {
    code: "BE",
    label: "Below Expectations",
    description: "Requires targeted support and foundational reinforcement.",
    numericEquivalent: 35,
    color: "#e11d48",
  },
];

export const DEFAULT_STANDARDS_LEVELS: BasicRubricLevel[] = [
  {
    code: "4",
    label: "Exemplary Mastery",
    description: "Applies concepts independently in complex, novel contexts.",
    numericEquivalent: 95,
    color: "#059669",
  },
  {
    code: "3",
    label: "Proficient",
    description: "Meets grade-level standard consistently and accurately.",
    numericEquivalent: 80,
    color: "#0078d4",
  },
  {
    code: "2",
    label: "Developing",
    description: "Demonstrates partial understanding; needs continued practice.",
    numericEquivalent: 60,
    color: "#d97706",
  },
  {
    code: "1",
    label: "Emerging",
    description: "Beginning to develop foundational skills with teacher support.",
    numericEquivalent: 40,
    color: "#e11d48",
  },
];

export const DEFAULT_MILESTONE_LEVELS: BasicRubricLevel[] = [
  {
    code: "Exceeding",
    label: "Exceeding Early Learning Goal",
    numericEquivalent: 90,
    color: "#059669",
  },
  {
    code: "Expected",
    label: "Expected Developmental Milestone",
    numericEquivalent: 75,
    color: "#0078d4",
  },
  {
    code: "Developing",
    label: "Developing Steadily",
    numericEquivalent: 55,
    color: "#d97706",
  },
  {
    code: "Emerging",
    label: "Emerging — Supported Practice",
    numericEquivalent: 40,
    color: "#e11d48",
  },
];

export const ATTAINMENT_GRADES = ["A*", "A", "B", "C", "D", "E", "F"];
export const EFFORT_GRADES = [
  { code: "1", label: "1 — Outstanding Effort" },
  { code: "2", label: "2 — Good Effort" },
  { code: "3", label: "3 — Satisfactory" },
  { code: "4", label: "4 — Inconsistent" },
  { code: "5", label: "5 — Needs Attention" },
];

export const DEFAULT_PSYCHOMOTOR_TRAITS = [
  "Handwriting",
  "Sports & Games",
  "Craft / Practical Skills",
  "Musical / Creative Arts",
  "Lab / Tool Handling",
];

export const DEFAULT_AUTO_COMMENT_BANDS: BasicAutoCommentBand[] = [
  {
    id: "band_exc",
    minScore: 80,
    maxScore: 100,
    teacherComment:
      "Outstanding performance across subjects. Demonstrates strong curiosity, discipline, and leadership in class.",
    principalComment:
      "An exemplary result! Keep upholding this high standard of excellence.",
  },
  {
    id: "band_vg",
    minScore: 70,
    maxScore: 79.9,
    teacherComment:
      "Very good and consistent performance this term. Participates actively and completes work neatly.",
    principalComment:
      "Impressive term result. With a little extra push, top honours are well within reach.",
  },
  {
    id: "band_good",
    minScore: 60,
    maxScore: 69.9,
    teacherComment:
      "Good effort and steady progress shown across most subjects. More focus on weaker topics will raise grades.",
    principalComment:
      "A commendable performance. Stay consistent and aim even higher next term.",
  },
  {
    id: "band_avg",
    minScore: 50,
    maxScore: 59.9,
    teacherComment:
      "Satisfactory performance, though capable of much stronger results with more regular revision and homework.",
    principalComment:
      "Fair progress recorded. Greater consistency and dedicated study habits are encouraged.",
  },
  {
    id: "band_sup",
    minScore: 0,
    maxScore: 49.9,
    teacherComment:
      "Needs closer academic support, consistent attendance, and regular home practice to strengthen core foundations.",
    principalComment:
      "Below expected benchmark. Parent-teacher collaboration and structured extra study are strongly advised.",
  },
];

export const matchAutoCommentBand = (
  avgPercent: number,
  rcConfig?: BasicReportCardConfig | null,
): BasicAutoCommentBand => {
  const bands =
    rcConfig?.autoCommentTemplates && rcConfig.autoCommentTemplates.length > 0
      ? rcConfig.autoCommentTemplates
      : DEFAULT_AUTO_COMMENT_BANDS;
  const found = bands.find(
    (b) => avgPercent >= b.minScore && avgPercent <= b.maxScore,
  );
  return found || bands[bands.length - 1];
};

export const COMPONENT_PRESETS: Array<{
  id: string;
  label: string;
  components: BasicAssessmentComponent[];
}> = [
  {
    id: "ca2_exam",
    label: "Classic: CA1 (20) + CA2 (20) + Exam (60)",
    components: [
      { id: "ca1", label: "1st CA", maxScore: 20, sourceCategory: "ca" },
      { id: "ca2", label: "2nd CA", maxScore: 20, sourceCategory: "quiz" },
      { id: "exam", label: "Exam", maxScore: 60, sourceCategory: "exam" },
    ],
  },
  {
    id: "att_ca_exam",
    label: "Attendance + CA + Exam: Attendance (10) + Cumulative CA (30) + Exam (60)",
    components: [
      { id: "att", label: "Attendance", maxScore: 10, sourceCategory: "attendance" },
      { id: "ca", label: "Cumulative CA", maxScore: 30, sourceCategory: "ca" },
      { id: "exam", label: "Exam", maxScore: 60, sourceCategory: "exam" },
    ],
  },
  {
    id: "att_ca_exam_prev",
    label: "Carry-Over: Attendance (10) + CA (30) + Exam (40) + Prev. Terms (20)",
    components: [
      { id: "att", label: "Attendance", maxScore: 10, sourceCategory: "attendance" },
      { id: "ca", label: "Cumulative CA", maxScore: 30, sourceCategory: "ca" },
      { id: "exam", label: "Exam", maxScore: 40, sourceCategory: "exam" },
      {
        id: "prev_terms",
        label: "Prev. Terms",
        maxScore: 20,
        sourceCategory: "previous_terms",
      },
    ],
  },
  {
    id: "ca3_proj_exam",
    label: "Extended: CA1 (10) + CA2 (10) + CA3 (10) + Project (10) + Exam (60)",
    components: [
      { id: "ca1", label: "CA 1", maxScore: 10, sourceCategory: "ca" },
      { id: "ca2", label: "CA 2", maxScore: 10, sourceCategory: "quiz" },
      { id: "ca3", label: "CA 3", maxScore: 10, sourceCategory: "assignment" },
      { id: "project", label: "Project", maxScore: 10, sourceCategory: "project" },
      { id: "exam", label: "Exam", maxScore: 60, sourceCategory: "exam" },
    ],
  },
  {
    id: "us_weighted",
    label: "Coursework: Homework (20) + Quizzes (20) + Project (20) + Final (40)",
    components: [
      { id: "hw", label: "Homework", maxScore: 20, sourceCategory: "assignment" },
      { id: "quiz", label: "Quizzes", maxScore: 20, sourceCategory: "quiz" },
      { id: "project", label: "Project", maxScore: 20, sourceCategory: "project" },
      { id: "exam", label: "Final Exam", maxScore: 40, sourceCategory: "exam" },
    ],
  },
  {
    id: "uk_term",
    label: "Termly: Classwork (30) + Term Assessment (70)",
    components: [
      { id: "ca1", label: "Classwork", maxScore: 30, sourceCategory: "assignment" },
      { id: "exam", label: "Term Exam", maxScore: 70, sourceCategory: "exam" },
    ],
  },
];

export const getGradingMode = (
  config?: BasicEducationConfig | null,
): BasicGradingMode => config?.gradingMode || "numeric_components";

export const getGradingModeMeta = (mode: BasicGradingMode): GradingModeMeta =>
  BASIC_GRADING_MODES.find((m) => m.id === mode) || BASIC_GRADING_MODES[0];

export const getResolvedAssessmentComponents = (
  config?: BasicEducationConfig | null,
  subject?: BasicClassSubject | null,
): BasicAssessmentComponent[] => {
  if (subject?.assessmentWeights) {
    const sw = subject.assessmentWeights;
    return [
      { id: "ca1", label: sw.ca1Label || "1st CA", maxScore: sw.ca1Max ?? 20, sourceCategory: "ca" },
      { id: "ca2", label: sw.ca2Label || "2nd CA", maxScore: sw.ca2Max ?? 20, sourceCategory: "quiz" },
      { id: "exam", label: sw.examLabel || "Exam", maxScore: sw.examMax ?? 60, sourceCategory: "exam" },
    ];
  }
  if (config?.assessmentComponents && config.assessmentComponents.length > 0) {
    return config.assessmentComponents;
  }
  const w = config?.assessmentWeights || {
    ca1Label: "1st CA",
    ca1Max: 20,
    ca2Label: "2nd CA",
    ca2Max: 20,
    examLabel: "Exam",
    examMax: 60,
  };
  return [
    { id: "ca1", label: w.ca1Label || "1st CA", maxScore: w.ca1Max ?? 20, sourceCategory: "ca" },
    { id: "ca2", label: w.ca2Label || "2nd CA", maxScore: w.ca2Max ?? 20, sourceCategory: "quiz" },
    { id: "exam", label: w.examLabel || "Exam", maxScore: w.examMax ?? 60, sourceCategory: "exam" },
  ];
};

export const getResolvedRubricLevels = (
  config?: BasicEducationConfig | null,
): BasicRubricLevel[] => {
  if (config?.rubricLevels && config.rubricLevels.length > 0) {
    return config.rubricLevels;
  }
  const mode = getGradingMode(config);
  if (mode === "standards_based") return DEFAULT_STANDARDS_LEVELS;
  if (mode === "narrative_milestone") return DEFAULT_MILESTONE_LEVELS;
  return DEFAULT_RUBRIC_COMPETENCY_LEVELS;
};

/**
 * Determines whether a student in a class arm is enrolled in a given subject.
 * Core subjects (not elective and no track restriction) apply to all students unless explicitly overridden.
 */
export const isStudentEnrolledInSubject = (
  student: BasicArmStudent,
  subject: BasicClassSubject,
): boolean => {
  const hasExplicitList =
    Array.isArray(student.enrolledSubjectIds) &&
    student.enrolledSubjectIds.length > 0;

  if (!subject.isElective && !subject.track) {
    // Core subject: enrolled unless the student explicitly dropped it when using a custom list
    if (!hasExplicitList) return true;
    // Keep core subjects enrolled by default unless student has an explicit list AND subject is elective
    return true;
  }

  if (hasExplicitList) {
    return student.enrolledSubjectIds!.includes(subject.id);
  }

  if (subject.track && student.track) {
    return (
      subject.track.trim().toLowerCase() === student.track.trim().toLowerCase()
    );
  }

  // If subject is marked elective with no student track/override yet, treat as NOT enrolled
  // so un-enrolled students aren't penalized with 0s.
  if (subject.isElective) return false;
  return true;
};

export const getComponentValueFromEntry = (
  entry: BasicSubjectScoreEntry | undefined,
  component: BasicAssessmentComponent,
): number | undefined => {
  if (!entry) return undefined;
  if (entry.components && typeof entry.components[component.id] === "number") {
    return entry.components[component.id];
  }
  if (component.id === "ca1" && typeof entry.ca1 === "number") return entry.ca1;
  if (component.id === "ca2" && typeof entry.ca2 === "number") return entry.ca2;
  if (component.id === "exam" && typeof entry.exam === "number") return entry.exam;
  return undefined;
};

export const computeEntryPercentEquivalent = (
  entry: BasicSubjectScoreEntry | undefined,
  mode: BasicGradingMode,
  components: BasicAssessmentComponent[],
  rubricLevels: BasicRubricLevel[],
): { hasScore: boolean; percent: number; rawNumeric: number; maxPossible: number } => {
  if (!entry) {
    return { hasScore: false, percent: 0, rawNumeric: 0, maxPossible: 100 };
  }

  if (mode === "numeric_components") {
    let any = false;
    let sum = 0;
    let maxSum = 0;
    components.forEach((comp) => {
      const val = getComponentValueFromEntry(entry, comp);
      maxSum += comp.maxScore || 0;
      if (typeof val === "number" && !Number.isNaN(val)) {
        any = true;
        sum += val;
      }
    });
    const denom = maxSum > 0 ? maxSum : 100;
    const pct = any ? Math.round((sum / denom) * 1000) / 10 : 0;
    return {
      hasScore: any,
      percent: pct,
      rawNumeric: Math.round(sum * 10) / 10,
      maxPossible: denom,
    };
  }

  if (mode === "out_of_20_weighted") {
    if (typeof entry.scoreOutOf20 === "number" && !Number.isNaN(entry.scoreOutOf20)) {
      const clamped = Math.max(0, Math.min(20, entry.scoreOutOf20));
      return {
        hasScore: true,
        percent: Math.round((clamped / 20) * 1000) / 10,
        rawNumeric: Math.round(clamped * 100) / 100,
        maxPossible: 20,
      };
    }
    return { hasScore: false, percent: 0, rawNumeric: 0, maxPossible: 20 };
  }

  if (mode === "rubric_competency" || mode === "standards_based") {
    const code = (entry.rubricCode || "").trim();
    if (!code) return { hasScore: false, percent: 0, rawNumeric: 0, maxPossible: 100 };
    const found = rubricLevels.find(
      (r) => r.code.toLowerCase() === code.toLowerCase(),
    );
    const eq = found?.numericEquivalent ?? 70;
    return { hasScore: true, percent: eq, rawNumeric: eq, maxPossible: 100 };
  }

  if (mode === "effort_attainment") {
    const att = (entry.attainmentGrade || "").trim().toUpperCase();
    if (!att) return { hasScore: false, percent: 0, rawNumeric: 0, maxPossible: 100 };
    const map: Record<string, number> = {
      "A*": 95,
      A: 85,
      B: 75,
      C: 65,
      D: 55,
      E: 45,
      F: 30,
    };
    const eq = map[att] ?? 65;
    return { hasScore: true, percent: eq, rawNumeric: eq, maxPossible: 100 };
  }

  // narrative_milestone
  const ms = (entry.milestoneStatus || "").trim();
  const hasAny = Boolean(ms || (entry.narrativeComment || "").trim());
  if (!hasAny) return { hasScore: false, percent: 0, rawNumeric: 0, maxPossible: 100 };
  const found = rubricLevels.find(
    (r) => r.code.toLowerCase() === ms.toLowerCase(),
  );
  const eq = found?.numericEquivalent ?? 75;
  return { hasScore: true, percent: eq, rawNumeric: eq, maxPossible: 100 };
};

export interface FlexibleSubjectCell {
  subjectId: string;
  subjectName: string;
  coefficient: number;
  enrolled: boolean;
  hasScore: boolean;
  entry?: BasicSubjectScoreEntry;
  componentValues: Record<string, number | undefined>;
  total: number; // percent or raw numeric sum
  scoreOutOf20?: number;
  weightedPoints?: number;
  displayValue: string; // e.g. "82", "16.5/20", "EE", "A / 2", "Expected"
  grade: string;
  remark: string;
  subjectRemark?: string;
  subjectPosition?: number | null;
  badgeColor?: string;
}

export interface FlexibleSubjectStats {
  subjectId: string;
  highest: number;
  lowest: number;
  average: number;
  gradedCount: number;
  enrolledCount: number;
}

export interface FlexibleBroadsheetRow {
  student: BasicArmStudent;
  record?: BasicStudentTermRecord;
  cells: Record<string, FlexibleSubjectCell>;
  enrolledSubjectsCount: number;
  gradedSubjectsCount: number;
  totalScore: number; // sum of totals (or weighted points in out_of_20)
  totalCoefficients: number;
  averagePercent: number; // 0..100
  averageOutOf20: number; // 0..20
  displayAverage: string; // e.g. "81.4%", "15.8 / 20", "ME (Meeting)", "A / Effort 1.8"
  overallGrade: string;
  overallRemark: string;
  position: number | null; // arm position (null if ranking suppressed/ungraded)
  classPosition?: number | null; // class-wide position across all arms
  classTotalStudents?: number;
}

export const computeFlexibleBroadsheet = (params: {
  students: BasicArmStudent[];
  subjects: BasicClassSubject[];
  records: BasicStudentTermRecord[];
  config: BasicEducationConfig;
  classWideRecords?: BasicStudentTermRecord[];
  classWideStudents?: BasicArmStudent[];
}): {
  mode: BasicGradingMode;
  components: BasicAssessmentComponent[];
  rubricLevels: BasicRubricLevel[];
  rows: FlexibleBroadsheetRow[];
  subjectStats: Record<string, FlexibleSubjectStats>;
  armOverallAverage: number;
  classOverallAverage: number;
} => {
  const {
    students,
    subjects,
    records,
    config,
    classWideRecords,
    classWideStudents,
  } = params;
  const mode = getGradingMode(config);
  const modeMeta = getGradingModeMeta(mode);
  const components = getResolvedAssessmentComponents(config);
  const rubricLevels = getResolvedRubricLevels(config);
  const scale: BasicGradingBand[] = config.gradingScale || [];

  const recByStudentId = new Map<string, BasicStudentTermRecord>();
  records.forEach((r) => recByStudentId.set(r.studentId, r));

  const subjectScoresPool: Record<string, { values: number[]; enrolledCount: number }> = {};
  subjects.forEach((s) => {
    subjectScoresPool[s.id] = { values: [], enrolledCount: 0 };
  });

  const rows: FlexibleBroadsheetRow[] = students.map((student) => {
    const rec = recByStudentId.get(student.id);
    const cells: Record<string, FlexibleSubjectCell> = {};

    let enrolledCount = 0;
    let gradedCount = 0;
    let totalScore = 0;
    let totalWeighted20 = 0;
    let totalCoefs = 0;
    let percentSum = 0;
    const rubricCounts: Record<string, number> = {};
    const effortNums: number[] = [];

    subjects.forEach((subj) => {
      const enrolled = isStudentEnrolledInSubject(student, subj);
      const coef = Math.max(1, Number(subj.coefficient || 1));

      if (enrolled) {
        enrolledCount += 1;
        subjectScoresPool[subj.id].enrolledCount += 1;
      }

      const entry =
        rec?.subjectScores?.[subj.id] || rec?.subjectScores?.[subj.name];

      const subjComponents = getResolvedAssessmentComponents(config, subj);
      const componentValues: Record<string, number | undefined> = {};
      subjComponents.forEach((c) => {
        componentValues[c.id] = getComponentValueFromEntry(entry, c);
      });

      if (!enrolled) {
        cells[subj.id] = {
          subjectId: subj.id,
          subjectName: subj.name,
          coefficient: coef,
          enrolled: false,
          hasScore: false,
          entry: undefined,
          componentValues,
          total: 0,
          displayValue: "—",
          grade: "—",
          remark: "Not Enrolled",
        };
        return;
      }

      const evalRes = computeEntryPercentEquivalent(
        entry,
        mode,
        subjComponents,
        rubricLevels,
      );

      let displayValue = "—";
      let grade = "—";
      let remark = "—";
      let badgeColor: string | undefined;
      let weightedPoints: number | undefined;

      if (evalRes.hasScore) {
        gradedCount += 1;
        percentSum += evalRes.percent;

        if (mode === "numeric_components") {
          const band = computeBasicGrade(evalRes.percent, scale);
          displayValue = `${evalRes.rawNumeric}`;
          grade = band.grade;
          remark = band.remark;
          totalScore += evalRes.rawNumeric;
          subjectScoresPool[subj.id].values.push(evalRes.rawNumeric);
        } else if (mode === "out_of_20_weighted") {
          const s20 = evalRes.rawNumeric;
          weightedPoints = Math.round(s20 * coef * 100) / 100;
          totalWeighted20 += weightedPoints;
          totalCoefs += coef;
          totalScore += weightedPoints;
          const band = computeBasicGrade(evalRes.percent, scale);
          displayValue = `${s20.toFixed(1)}/20`;
          grade = s20 >= 16 ? "Très Bien" : s20 >= 14 ? "Bien" : s20 >= 12 ? "Assez Bien" : s20 >= 10 ? "Passable" : "Insuffisant";
          remark = band.remark;
          subjectScoresPool[subj.id].values.push(s20);
        } else if (mode === "rubric_competency" || mode === "standards_based") {
          const code = (entry?.rubricCode || "").trim();
          const rl = rubricLevels.find(
            (r) => r.code.toLowerCase() === code.toLowerCase(),
          );
          displayValue = code;
          grade = code;
          remark = rl?.label || code;
          badgeColor = rl?.color;
          rubricCounts[code] = (rubricCounts[code] || 0) + 1;
        } else if (mode === "effort_attainment") {
          const att = (entry?.attainmentGrade || "—").trim();
          const eff = (entry?.effortGrade || "—").trim();
          displayValue = `${att} / E${eff}`;
          grade = att;
          remark = `Effort ${eff}`;
          const effNum = Number(eff);
          if (!Number.isNaN(effNum) && effNum > 0) effortNums.push(effNum);
        } else {
          // narrative_milestone
          const ms = (entry?.milestoneStatus || "Observed").trim();
          const rl = rubricLevels.find(
            (r) => r.code.toLowerCase() === ms.toLowerCase(),
          );
          displayValue = ms;
          grade = ms;
          remark = entry?.narrativeComment?.trim() || rl?.label || "Observed";
          badgeColor = rl?.color;
          rubricCounts[ms] = (rubricCounts[ms] || 0) + 1;
        }
      }

      cells[subj.id] = {
        subjectId: subj.id,
        subjectName: subj.name,
        coefficient: coef,
        enrolled: true,
        hasScore: evalRes.hasScore,
        entry,
        componentValues,
        total: mode === "out_of_20_weighted" ? evalRes.rawNumeric : evalRes.rawNumeric,
        scoreOutOf20: mode === "out_of_20_weighted" ? evalRes.rawNumeric : undefined,
        weightedPoints,
        displayValue,
        grade,
        remark,
        subjectRemark: entry?.subjectRemark,
        subjectPosition: null,
        badgeColor,
      };
    });

    const avgPercent =
      gradedCount > 0 ? Math.round((percentSum / gradedCount) * 10) / 10 : 0;
    const avg20 =
      totalCoefs > 0
        ? Math.round((totalWeighted20 / totalCoefs) * 100) / 100
        : 0;

    let displayAverage = "—";
    let overallGrade = "—";
    let overallRemark = "Pending";

    if (gradedCount > 0) {
      if (mode === "numeric_components") {
        const band = computeBasicGrade(avgPercent, scale);
        displayAverage = `${avgPercent.toFixed(1)}%`;
        overallGrade = band.grade;
        overallRemark = band.remark;
      } else if (mode === "out_of_20_weighted") {
        displayAverage = `${avg20.toFixed(2)} / 20`;
        overallGrade =
          avg20 >= 16
            ? "Très Bien"
            : avg20 >= 14
              ? "Bien"
              : avg20 >= 12
                ? "Assez Bien"
                : avg20 >= 10
                  ? "Passable"
                  : "Insuffisant";
        overallRemark = avg20 >= 10 ? "Pass" : "Needs Support";
      } else if (mode === "rubric_competency" || mode === "standards_based" || mode === "narrative_milestone") {
        const topCode = Object.entries(rubricCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
        const rl = rubricLevels.find((r) => r.code === topCode);
        displayAverage = topCode;
        overallGrade = topCode;
        overallRemark = rl?.label || "Observed";
      } else if (mode === "effort_attainment") {
        const band = computeBasicGrade(avgPercent, scale);
        const avgEff =
          effortNums.length > 0
            ? (effortNums.reduce((a, b) => a + b, 0) / effortNums.length).toFixed(1)
            : "—";
        displayAverage = `${band.grade} (Effort ${avgEff})`;
        overallGrade = band.grade;
        overallRemark = `Avg Effort ${avgEff}`;
      }
    }

    return {
      student,
      record: rec,
      cells,
      enrolledSubjectsCount: enrolledCount,
      gradedSubjectsCount: gradedCount,
      totalScore: Math.round(totalScore * 100) / 100,
      totalCoefficients: totalCoefs,
      averagePercent: avgPercent,
      averageOutOf20: avg20,
      displayAverage,
      overallGrade,
      overallRemark,
      position: null,
    };
  });

  // Compute arm ranking + per-subject ranking + optional class-wide ranking across ALL arms
  const allowRanking =
    modeMeta.supportsRanking && config.reportCardConfig?.showClassPosition !== false;
  const allowSubjectRanking =
    modeMeta.supportsRanking && config.reportCardConfig?.showSubjectPosition !== false;

  if (allowRanking) {
    const rankable = rows
      .filter((r) => r.gradedSubjectsCount > 0)
      .sort((a, b) =>
        mode === "out_of_20_weighted"
          ? b.averageOutOf20 - a.averageOutOf20
          : b.averagePercent - a.averagePercent,
      );

    let lastVal = -1;
    let lastRank = 0;
    rankable.forEach((row, idx) => {
      const val =
        mode === "out_of_20_weighted" ? row.averageOutOf20 : row.averagePercent;
      if (val === lastVal) {
        row.position = lastRank;
      } else {
        row.position = idx + 1;
        lastRank = idx + 1;
        lastVal = val;
      }
    });
  }

  if (allowSubjectRanking) {
    subjects.forEach((subj) => {
      const scoredCells = rows
        .map((r) => r.cells[subj.id])
        .filter((c) => c && c.enrolled && c.hasScore)
        .sort((a, b) => b.total - a.total);
      let lastScore = -1;
      let lastPos = 0;
      scoredCells.forEach((cell, idx) => {
        if (cell.total === lastScore) {
          cell.subjectPosition = lastPos;
        } else {
          cell.subjectPosition = idx + 1;
          lastPos = idx + 1;
          lastScore = cell.total;
        }
      });
    });
  }

  // Compute overall arm average & optional class-wide average/position across all arms
  const gradedArmRows = rows.filter((r) => r.gradedSubjectsCount > 0);
  const armOverallAverage =
    gradedArmRows.length > 0
      ? Math.round(
          (gradedArmRows.reduce((acc, r) => acc + r.averagePercent, 0) /
            gradedArmRows.length) *
            10,
        ) / 10
      : 0;

  let classOverallAverage = armOverallAverage;

  if (
    classWideStudents &&
    classWideStudents.length > 0 &&
    classWideRecords &&
    classWideRecords.length > 0
  ) {
    const recMapAll = new Map<string, BasicStudentTermRecord>();
    classWideRecords.forEach((r) => recMapAll.set(r.studentId, r));
    records.forEach((r) => recMapAll.set(r.studentId, r));

    const classMetricList: Array<{ studentId: string; avgPct: number; avg20: number }> = [];
    classWideStudents.forEach((stu) => {
      const r = recMapAll.get(stu.id);
      if (!r?.subjectScores) return;
      let cnt = 0;
      let pctSum = 0;
      let w20Sum = 0;
      let coefSum = 0;
      subjects.forEach((subj) => {
        if (!isStudentEnrolledInSubject(stu, subj)) return;
        const entry = r.subjectScores[subj.id] || r.subjectScores[subj.name];
        const ev = computeEntryPercentEquivalent(entry, mode, components, rubricLevels);
        if (!ev.hasScore) return;
        cnt += 1;
        pctSum += ev.percent;
        const coef = Math.max(1, Number(subj.coefficient || 1));
        w20Sum += ev.rawNumeric * coef;
        coefSum += coef;
      });
      if (cnt > 0) {
        classMetricList.push({
          studentId: stu.id,
          avgPct: Math.round((pctSum / cnt) * 10) / 10,
          avg20: coefSum > 0 ? Math.round((w20Sum / coefSum) * 100) / 100 : 0,
        });
      }
    });

    if (classMetricList.length > 0) {
      classOverallAverage =
        Math.round(
          (classMetricList.reduce((acc, m) => acc + m.avgPct, 0) /
            classMetricList.length) *
            10,
        ) / 10;

      if (allowRanking) {
        classMetricList.sort((a, b) =>
          mode === "out_of_20_weighted" ? b.avg20 - a.avg20 : b.avgPct - a.avgPct,
        );
        const classRankMap = new Map<string, number>();
        let lastVal = -1;
        let lastRank = 0;
        classMetricList.forEach((item, idx) => {
          const val = mode === "out_of_20_weighted" ? item.avg20 : item.avgPct;
          if (val === lastVal) {
            classRankMap.set(item.studentId, lastRank);
          } else {
            classRankMap.set(item.studentId, idx + 1);
            lastRank = idx + 1;
            lastVal = val;
          }
        });
        rows.forEach((row) => {
          row.classPosition = classRankMap.get(row.student.id) ?? null;
          row.classTotalStudents = classWideStudents.length;
        });
      }
    }
  }

  // Per-subject class stats computed strictly over enrolled + graded students
  const subjectStats: Record<string, FlexibleSubjectStats> = {};
  subjects.forEach((subj) => {
    const pool = subjectScoresPool[subj.id];
    const vals = pool.values;
    if (vals.length === 0) {
      subjectStats[subj.id] = {
        subjectId: subj.id,
        highest: 0,
        lowest: 0,
        average: 0,
        gradedCount: 0,
        enrolledCount: pool.enrolledCount,
      };
    } else {
      subjectStats[subj.id] = {
        subjectId: subj.id,
        highest: Math.max(...vals),
        lowest: Math.min(...vals),
        average:
          Math.round(
            (vals.reduce((acc, v) => acc + v, 0) / vals.length) * 10,
          ) / 10,
        gradedCount: vals.length,
        enrolledCount: pool.enrolledCount,
      };
    }
  });

  return {
    mode,
    components,
    rubricLevels,
    rows,
    subjectStats,
    armOverallAverage,
    classOverallAverage,
  };
};

const normText = (v?: string) =>
  String(v || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Matches a BasicClassSubject to its Backpack Course(s) for auto-syncing assessments & attendance.
 */
export const findMatchingCoursesForSubject = (
  org: Organization,
  classLevel: BasicClassLevel,
  subject: BasicClassSubject,
  courses: Course[],
): Course[] => {
  const orgIdVariants = new Set([org.id, org.ownerId].filter(Boolean));
  const orgCourses = courses.filter((c) => orgIdVariants.has(c.orgId));

  if (subject.linkedCourseId) {
    const exact = orgCourses.filter((c) => c.id === subject.linkedCourseId);
    if (exact.length > 0) return exact;
  }

  const classNorm = normText(classLevel.name);
  const subjNorm = normText(subject.name);

  return orgCourses.filter((c) => {
    const titleNorm = normText(c.title);
    const courseClassNorm = normText(c.basicClassName || c.basicClassId);
    const courseSubjNorm = normText(c.basicSubjectName);

    const subjectMatch =
      (courseSubjNorm && courseSubjNorm === subjNorm) ||
      titleNorm.includes(subjNorm);
    const classMatch =
      !classNorm ||
      courseClassNorm === classNorm ||
      titleNorm.includes(classNorm);

    return subjectMatch && classMatch;
  });
};

const classifyAssessmentCategory = (
  a: Assessment,
): "quiz" | "assignment" | "project" | "exam" | "ca" => {
  const t = String(a.type || "").toLowerCase();
  const title = String(a.title || "").toLowerCase();
  if (t.includes("exam") || title.includes("exam") || title.includes("final")) {
    return "exam";
  }
  if (t.includes("project") || title.includes("project") || title.includes("practical")) {
    return "project";
  }
  if (t.includes("quiz") || t.includes("test") || title.includes("quiz") || title.includes("test")) {
    return "quiz";
  }
  if (t.includes("assign") || title.includes("homework") || title.includes("assignment")) {
    return "assignment";
  }
  return "ca";
};

/**
 * Auto-syncs graded Backpack Assessments (quizzes, assignments, projects, exams)
 * AND live/campus Attendance records into a class arm's term records!
 */
export const syncScoresAndAttendanceFromBackpack = (params: {
  org: Organization;
  sessionId: string;
  termId: string;
  classLevel: BasicClassLevel;
  arm: BasicClassArm;
  subjects: BasicClassSubject[];
  existingRecords: BasicStudentTermRecord[];
  courses: Course[];
  assessments: Assessment[];
  submissions: Submission[];
  attendanceRecords: AttendanceRecord[];
  config: BasicEducationConfig;
  onlySubjectId?: string;
  /** Earlier terms' records in the same session for `previous_terms` carry-over weight components. */
  previousSessionRecords?: BasicStudentTermRecord[];
}): {
  nextRecords: BasicStudentTermRecord[];
  syncedScoreCellsCount: number;
  syncedAttendanceCount: number;
  matchedCourseCount: number;
} => {
  const {
    org,
    sessionId,
    termId,
    classLevel,
    arm,
    subjects,
    existingRecords,
    courses,
    assessments,
    submissions,
    attendanceRecords,
    config,
    onlySubjectId,
    previousSessionRecords = [],
  } = params;

  const mode = getGradingMode(config);
  const components = getResolvedAssessmentComponents(config);
  const rubricLevels = getResolvedRubricLevels(config);

  const targetSubjects = onlySubjectId
    ? subjects.filter((s) => s.id === onlySubjectId)
    : subjects;

  const matchedCourseIds = new Set<string>();
  const subjectCourseIdsMap = new Map<string, string[]>();

  targetSubjects.forEach((subj) => {
    const matched = findMatchingCoursesForSubject(org, classLevel, subj, courses);
    const ids = matched.map((c) => c.id);
    ids.forEach((id) => matchedCourseIds.add(id));
    subjectCourseIdsMap.set(subj.id, ids);
  });

  // Also gather all courses for this class level for attendance sync
  const classNorm = normText(classLevel.name);
  const orgIdVariants = new Set([org.id, org.ownerId].filter(Boolean));
  courses.forEach((c) => {
    if (
      orgIdVariants.has(c.orgId) &&
      (normText(c.basicClassName) === classNorm ||
        normText(c.title).includes(classNorm))
    ) {
      matchedCourseIds.add(c.id);
    }
  });

  const recordMap = new Map<string, BasicStudentTermRecord>();
  existingRecords.forEach((r) => {
    recordMap.set(r.studentId, {
      ...r,
      subjectScores: { ...(r.subjectScores || {}) },
    });
  });

  const ensureRecord = (stu: BasicArmStudent): BasicStudentTermRecord => {
    const existing = recordMap.get(stu.id);
    if (existing) return existing;
    const fresh: BasicStudentTermRecord = {
      id: `${sessionId}_${termId}_${classLevel.id}_${arm.id}_${stu.id}`,
      sessionId,
      termId,
      classId: classLevel.id,
      armId: arm.id,
      studentId: stu.id,
      studentName: stu.name,
      subjectScores: {},
      affectiveRatings: {},
      psychomotorRatings: {},
      updatedAt: new Date().toISOString(),
    };
    recordMap.set(stu.id, fresh);
    return fresh;
  };

  let syncedScoreCellsCount = 0;
  let syncedAttendanceCount = 0;
  const nowIso = new Date().toISOString();

  // Helper: compute student's attendance ratio (0..1) for specific course IDs
  const computeStudentCourseAttendanceRatio = (
    stu: BasicArmStudent,
    courseIdPool: Set<string>,
  ): { ratio: number | null; opened: number; present: number } => {
    if (courseIdPool.size === 0) return { ratio: null, opened: 0, present: 0 };
    const relevantAtt = attendanceRecords.filter((att) =>
      courseIdPool.has(att.courseId),
    );
    const uniqueDates = new Set(relevantAtt.map((a) => a.date));
    if (uniqueDates.size === 0) return { ratio: null, opened: 0, present: 0 };

    const stuEmailNorm = (stu.email || "").trim().toLowerCase();
    const stuNameNorm = normText(stu.name);
    const presentDates = new Set<string>();
    const recordedDates = new Set<string>();

    relevantAtt.forEach((att) => {
      const match = (att.entries || []).find(
        (e) =>
          e.userId === stu.id ||
          (stuEmailNorm &&
            (e.userEmail || "").trim().toLowerCase() === stuEmailNorm) ||
          (stuNameNorm && normText(e.userName) === stuNameNorm),
      );
      if (match) {
        recordedDates.add(att.date);
        if (match.status === "present" || match.status === "late") {
          presentDates.add(att.date);
        }
      }
    });

    if (recordedDates.size === 0) return { ratio: null, opened: 0, present: 0 };
    const opened = Math.max(uniqueDates.size, recordedDates.size);
    return {
      ratio: Math.max(0, Math.min(1, presentDates.size / opened)),
      opened,
      present: presentDates.size,
    };
  };

  // Helper: compute student's cumulative ratio (0..1) from earlier terms in the same session for a subject
  const computePreviousTermsSubjectRatio = (
    stu: BasicArmStudent,
    subj: BasicClassSubject,
  ): number | null => {
    const earlier = previousSessionRecords.filter(
      (r) =>
        r.sessionId === sessionId &&
        r.termId !== termId &&
        r.classId === classLevel.id &&
        r.studentId === stu.id,
    );
    if (earlier.length === 0) return null;
    const pcts: number[] = [];
    earlier.forEach((rec) => {
      const e = rec.subjectScores?.[subj.id] || rec.subjectScores?.[subj.name];
      const ev = computeEntryPercentEquivalent(e, mode, components, rubricLevels);
      if (ev.hasScore) pcts.push(ev.percent);
    });
    if (pcts.length === 0) return null;
    const avgPct = pcts.reduce((a, b) => a + b, 0) / pcts.length;
    return Math.max(0, Math.min(1, avgPct / 100));
  };

  // 1. Sync Scores per subject (Assessments + Attendance Weight + Previous Terms Carry-Over)
  targetSubjects.forEach((subj) => {
    const cIds = subjectCourseIdsMap.get(subj.id) || [];
    const subjectCourseSet = new Set(cIds);

    const subjectAssessments = assessments.filter((a) =>
      cIds.includes(a.courseId),
    );
    const assessmentById = new Map<string, Assessment>();
    subjectAssessments.forEach((a) => assessmentById.set(a.id, a));

    const hasAttendanceComp = components.some(
      (c) => c.sourceCategory === "attendance",
    );
    const hasPrevTermsComp = components.some(
      (c) => c.sourceCategory === "previous_terms",
    );

    arm.students.forEach((stu) => {
      if (!isStudentEnrolledInSubject(stu, subj)) return;

      const stuNameNorm = normText(stu.name);
      const stuEmailNorm = (stu.email || "").trim().toLowerCase();

      const stuSubs = submissions.filter((sub) => {
        if (!assessmentById.has(sub.assessmentId)) return false;
        const hasNumeric =
          typeof sub.score === "number" ||
          typeof sub.autoGradedPoints === "number";
        if (!hasNumeric) return false;
        if (sub.userId === stu.id || sub.studentId === stu.id) return true;
        if (stuNameNorm && normText(sub.userName) === stuNameNorm) return true;
        if (stuEmailNorm && normText(sub.userName) === normText(stuEmailNorm)) {
          return true;
        }
        return false;
      });

      const attInfo = hasAttendanceComp
        ? computeStudentCourseAttendanceRatio(
            stu,
            subjectCourseSet.size > 0 ? subjectCourseSet : matchedCourseIds,
          )
        : { ratio: null, opened: 0, present: 0 };
      const prevTermsRatio = hasPrevTermsComp
        ? computePreviousTermsSubjectRatio(stu, subj)
        : null;

      if (
        stuSubs.length === 0 &&
        attInfo.ratio === null &&
        prevTermsRatio === null
      ) {
        return;
      }

      // Group normalized percentages (0..1) by category
      const bucketRatios: Record<string, number[]> = {
        ca: [],
        quiz: [],
        assignment: [],
        project: [],
        exam: [],
        all: [],
      };

      stuSubs.forEach((sub) => {
        const ass = assessmentById.get(sub.assessmentId);
        if (!ass) return;
        const rawScore =
          typeof sub.score === "number"
            ? sub.score
            : typeof sub.autoGradedPoints === "number"
              ? sub.autoGradedPoints
              : 0;
        const maxScore =
          (typeof sub.autoGradedMax === "number" && sub.autoGradedMax > 0
            ? sub.autoGradedMax
            : ass.maxScore) || 100;
        const ratio = Math.max(0, Math.min(1, rawScore / maxScore));
        const cat = classifyAssessmentCategory(ass);
        bucketRatios[cat].push(ratio);
        bucketRatios.all.push(ratio);
      });

      const avgRatio = (arr: number[]) =>
        arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
      const overallRatio = avgRatio(bucketRatios.all);

      const rec = ensureRecord(stu);
      const prevEntry: BasicSubjectScoreEntry = {
        ...(rec.subjectScores[subj.id] || {}),
      };

      const sourceNotes: string[] = [];

      if (mode === "numeric_components") {
        const subjComponents = getResolvedAssessmentComponents(config, subj);
        const nextComps: Record<string, number> = {
          ...(prevEntry.components || {}),
        };
        subjComponents.forEach((comp) => {
          const cat = comp.sourceCategory || "ca";
          let ratio: number | null;
          if (cat === "manual") {
            ratio = null;
          } else if (cat === "attendance") {
            ratio = attInfo.ratio;
            if (ratio !== null) sourceNotes.push("Attendance");
          } else if (cat === "previous_terms") {
            ratio = prevTermsRatio;
            if (ratio !== null) sourceNotes.push("Prev. Terms");
          } else {
            ratio =
              avgRatio(bucketRatios[cat] || []) ??
              (cat === "ca"
                ? avgRatio([
                    ...bucketRatios.ca,
                    ...bucketRatios.quiz,
                    ...bucketRatios.assignment,
                  ])
                : null) ??
              overallRatio;
          }
          if (ratio !== null) {
            const val = Math.round(ratio * comp.maxScore * 10) / 10;
            nextComps[comp.id] = val;
            if (comp.id === "ca1") prevEntry.ca1 = val;
            if (comp.id === "ca2") prevEntry.ca2 = val;
            if (comp.id === "exam") prevEntry.exam = val;
          }
        });
        prevEntry.components = nextComps;
      } else if (overallRatio !== null) {
        if (mode === "out_of_20_weighted") {
          prevEntry.scoreOutOf20 = Math.round(overallRatio * 20 * 10) / 10;
        } else if (mode === "rubric_competency" || mode === "standards_based") {
          const pct = overallRatio * 100;
          const sorted = [...rubricLevels].sort(
            (a, b) => (b.numericEquivalent ?? 0) - (a.numericEquivalent ?? 0),
          );
          const picked =
            sorted.find((r) => pct >= (r.numericEquivalent ?? 0) - 8) ||
            sorted[sorted.length - 1];
          if (picked) prevEntry.rubricCode = picked.code;
        } else if (mode === "effort_attainment") {
          const pct = overallRatio * 100;
          prevEntry.attainmentGrade =
            pct >= 90
              ? "A*"
              : pct >= 80
                ? "A"
                : pct >= 70
                  ? "B"
                  : pct >= 60
                    ? "C"
                    : pct >= 50
                      ? "D"
                      : pct >= 40
                        ? "E"
                        : "F";
          if (!prevEntry.effortGrade) prevEntry.effortGrade = "2";
        } else {
          const pct = overallRatio * 100;
          prevEntry.milestoneStatus =
            pct >= 85
              ? "Exceeding"
              : pct >= 65
                ? "Expected"
                : pct >= 45
                  ? "Developing"
                  : "Emerging";
        }
      }

      if (stuSubs.length > 0) {
        sourceNotes.unshift(
          `${stuSubs.length} assessment${stuSubs.length === 1 ? "" : "s"}`,
        );
      }
      prevEntry.autoSyncedAt = nowIso;
      prevEntry.syncedSourceSummary = `Synced (${Array.from(new Set(sourceNotes)).join(" + ")})`;
      rec.subjectScores[subj.id] = prevEntry;
      rec.updatedAt = nowIso;
      syncedScoreCellsCount += 1;
    });
  });

  // 2. Sync Attendance across all matched class/subject courses (skip if single-subject teacher sync)
  if (!onlySubjectId && matchedCourseIds.size > 0) {
    const relevantAtt = attendanceRecords.filter((att) =>
      matchedCourseIds.has(att.courseId),
    );
    const uniqueDates = new Set(relevantAtt.map((a) => a.date));

    if (uniqueDates.size > 0) {
      arm.students.forEach((stu) => {
        const stuEmailNorm = (stu.email || "").trim().toLowerCase();
        const stuNameNorm = normText(stu.name);
        const presentDates = new Set<string>();
        const recordedDates = new Set<string>();

        relevantAtt.forEach((att) => {
          const match = (att.entries || []).find(
            (e) =>
              e.userId === stu.id ||
              (stuEmailNorm &&
                (e.userEmail || "").trim().toLowerCase() === stuEmailNorm) ||
              (stuNameNorm && normText(e.userName) === stuNameNorm),
          );
          if (match) {
            recordedDates.add(att.date);
            if (match.status === "present" || match.status === "late") {
              presentDates.add(att.date);
            }
          }
        });

        if (recordedDates.size > 0) {
          const rec = ensureRecord(stu);
          rec.daysOpened = Math.max(uniqueDates.size, recordedDates.size);
          rec.daysPresent = presentDates.size;
          rec.updatedAt = nowIso;
          syncedAttendanceCount += 1;
        }
      });
    }
  }

  return {
    nextRecords: Array.from(recordMap.values()),
    syncedScoreCellsCount,
    syncedAttendanceCount,
    matchedCourseCount: matchedCourseIds.size,
  };
};

/**
 * Resolves whether a student has passed tuition fee clearance for report card viewing.
 */
export const resolveStudentFeeClearance = (params: {
  student: BasicArmStudent;
  workflow: BasicArmWorkflowState;
  org: Organization;
  courses: Course[];
  enrollmentRequests: EnrollmentRequest[];
}): { cleared: boolean; reason: string } => {
  const { student, workflow, org, courses, enrollmentRequests } = params;

  if (!workflow.requireFeeClearance) {
    return { cleared: true, reason: "Fee clearance lock not enabled" };
  }

  // Explicit principal override on this term's workflow takes highest priority
  const workflowOverride = workflow.feeClearedStudentIds?.[student.id];
  if (typeof workflowOverride === "boolean") {
    return {
      cleared: workflowOverride,
      reason: workflowOverride
        ? "Cleared by Principal / Bursar"
        : "Held by Principal / Bursar",
    };
  }

  if (typeof student.feeCleared === "boolean") {
    return {
      cleared: student.feeCleared,
      reason: student.feeCleared
        ? "Cleared on student roster"
        : "Pending tuition clearance",
    };
  }

  // Check Backpack enrollmentRequests for paid/waived/sponsored tuition
  const orgIdVariants = new Set([org.id, org.ownerId].filter(Boolean));
  const orgCourseIds = new Set(
    courses.filter((c) => orgIdVariants.has(c.orgId)).map((c) => c.id),
  );
  const stuEmail = (student.email || "").trim().toLowerCase();
  const stuNameNorm = normText(student.name);

  const matchingReqs = enrollmentRequests.filter((req) => {
    if (!orgCourseIds.has(req.courseId)) return false;
    return (
      req.userId === student.id ||
      (stuEmail && (req.userEmail || "").trim().toLowerCase() === stuEmail) ||
      (stuNameNorm && normText(req.userName) === stuNameNorm)
    );
  });

  if (matchingReqs.length > 0) {
    const anyPaid = matchingReqs.some(
      (r) =>
        r.paymentStatus === "paid" ||
        r.feeWaived === true ||
        r.isSponsored === true,
    );
    if (anyPaid) {
      return { cleared: true, reason: "Tuition verified via Backpack enrolment" };
    }
    return { cleared: false, reason: "Unpaid tuition balance in Backpack" };
  }

  return { cleared: false, reason: "Awaiting Principal / Bursar fee clearance" };
};

/**
 * Deterministic short report verification code for QR & tamper checking.
 */
export const generateReportVerificationCode = (
  orgOwnerId: string,
  docId: string,
  studentId: string,
  salt = "bp",
): string => {
  const input = `${orgOwnerId}|${docId}|${studentId}|${salt}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex =
    ((h2 >>> 0).toString(16).padStart(8, "0") +
      (h1 >>> 0).toString(16).padStart(8, "0"))
      .slice(0, 8)
      .toUpperCase();
  return `BP-RC-${hex}`;
};

export const buildReportVerificationUrl = (params: {
  orgOwnerId: string;
  docId: string;
  studentId: string;
  salt?: string;
}): string => {
  const code = generateReportVerificationCode(
    params.orgOwnerId,
    params.docId,
    params.studentId,
    params.salt,
  );
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://backpack.app";
  const qs = new URLSearchParams({
    org: params.orgOwnerId,
    doc: params.docId,
    student: params.studentId,
    code,
  });
  return `${origin}/verify-report?${qs.toString()}`;
};

export interface AnnualCumulativeStudentRow {
  student: BasicArmStudent;
  termAverages: Record<string, number | null>; // keyed by termId
  termAveragesByName: Record<string, number | null>;
  subjectAnnualAverages: Record<
    string,
    {
      termScores: Record<string, number | null>;
      annualAverage: number | null;
      enrolled: boolean;
    }
  >;
  annualAverage: number | null;
  annualGrade: string;
  annualRemark: string;
  armPosition: number | null;
  suggestedDecision: BasicPromotionDecision;
  decisionLabel: string;
  ruleReasons: string[];
}

export const getResolvedPromotionRules = (
  config: BasicEducationConfig,
  overridePassMark?: number,
): BasicPromotionRules => {
  const basePass =
    typeof overridePassMark === "number" && Number.isFinite(overridePassMark)
      ? overridePassMark
      : config.promotionRules?.minAnnualAverage ??
        config.promotionPassMark ??
        50;
  return {
    minAnnualAverage: Math.max(0, Math.min(100, basePass)),
    requiredSubjectNames: config.promotionRules?.requiredSubjectNames || [],
    requiredSubjectPassMark:
      config.promotionRules?.requiredSubjectPassMark ?? basePass,
    minSubjectsPassed: config.promotionRules?.minSubjectsPassed,
    fallbackDecision: config.promotionRules?.fallbackDecision || "repeated",
  };
};

/**
 * Computes a True Cumulative Annual Broadsheet across ALL terms in an academic session:
 * Term 1 | Term 2 | Term 3 | Annual Average | Annual Grade | Arm Position | Promotion Decision
 * evaluated against the school's configurable Promotion Rules (e.g. Annual Avg >= 50% AND passed English & Math).
 */
export const computeAnnualCumulativeBroadsheet = (params: {
  students: BasicArmStudent[];
  subjects: BasicClassSubject[];
  sessionId: string;
  terms: Array<{ id: string; name: string; order: number }>;
  classId: string;
  armId: string;
  sessionRecords: BasicStudentTermRecord[];
  config: BasicEducationConfig;
}): {
  terms: Array<{ id: string; name: string; order: number }>;
  rows: AnnualCumulativeStudentRow[];
  rules: BasicPromotionRules;
} => {
  const {
    students,
    subjects,
    sessionId,
    terms,
    classId,
    armId,
    sessionRecords,
    config,
  } = params;

  const sortedTerms = [...terms].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const mode = getGradingMode(config);
  const modeMeta = getGradingModeMeta(mode);
  const rubricLevels = getResolvedRubricLevels(config);
  const scale = config.gradingScale || [];
  const rules = getResolvedPromotionRules(config);

  const rows: AnnualCumulativeStudentRow[] = students.map((student) => {
    const termAverages: Record<string, number | null> = {};
    const termAveragesByName: Record<string, number | null> = {};
    const subjectAnnualAverages: AnnualCumulativeStudentRow["subjectAnnualAverages"] = {};
    const allPcts: number[] = [];

    subjects.forEach((subj) => {
      const enrolled = isStudentEnrolledInSubject(student, subj);
      const termScores: Record<string, number | null> = {};
      const subjPcts: number[] = [];

      sortedTerms.forEach((term) => {
        const rec =
          sessionRecords.find(
            (r) =>
              r.sessionId === sessionId &&
              r.termId === term.id &&
              r.classId === classId &&
              r.armId === armId &&
              r.studentId === student.id,
          ) ||
          sessionRecords.find(
            (r) =>
              r.sessionId === sessionId &&
              r.termId === term.id &&
              r.classId === classId &&
              r.studentId === student.id,
          );
        if (!enrolled || !rec?.subjectScores) {
          termScores[term.id] = null;
          return;
        }
        const entry =
          rec.subjectScores[subj.id] || rec.subjectScores[subj.name];
        const subjComponents = getResolvedAssessmentComponents(config, subj);
        const ev = computeEntryPercentEquivalent(
          entry,
          mode,
          subjComponents,
          rubricLevels,
        );
        if (ev.hasScore) {
          termScores[term.id] = ev.percent;
          subjPcts.push(ev.percent);
        } else {
          termScores[term.id] = null;
        }
      });

      const subjAvg =
        subjPcts.length > 0
          ? Math.round(
              (subjPcts.reduce((a, b) => a + b, 0) / subjPcts.length) * 10,
            ) / 10
          : null;

      subjectAnnualAverages[subj.id] = {
        termScores,
        annualAverage: subjAvg,
        enrolled,
      };
    });

    sortedTerms.forEach((term) => {
      const termPcts: number[] = [];
      subjects.forEach((subj) => {
        const val = subjectAnnualAverages[subj.id]?.termScores[term.id];
        if (typeof val === "number") {
          termPcts.push(val);
          allPcts.push(val);
        }
      });
      const avg =
        termPcts.length > 0
          ? Math.round(
              (termPcts.reduce((a, b) => a + b, 0) / termPcts.length) * 10,
            ) / 10
          : null;
      termAverages[term.id] = avg;
      termAveragesByName[term.name] = avg;
    });

    const annualAverage =
      allPcts.length > 0
        ? Math.round(
            (allPcts.reduce((a, b) => a + b, 0) / allPcts.length) * 10,
          ) / 10
        : null;

    const band =
      annualAverage !== null
        ? computeBasicGrade(annualAverage, scale)
        : { grade: "—", remark: "Pending" };

    // Evaluate Configurable Promotion Rules
    const ruleReasons: string[] = [];
    if (annualAverage === null) {
      ruleReasons.push("No term scores recorded yet");
    } else if (annualAverage < rules.minAnnualAverage) {
      ruleReasons.push(
        `Annual avg ${annualAverage.toFixed(1)}% < ${rules.minAnnualAverage}%`,
      );
    }

    // Check required subjects (e.g. English & Mathematics) using per-subject promotionPassMark when configured
    (rules.requiredSubjectNames || []).forEach((reqName) => {
      const reqNorm = normText(reqName);
      if (!reqNorm) return;
      const matchedSubj = subjects.find((s) => {
        const sn = normText(s.name);
        return sn === reqNorm || sn.includes(reqNorm) || reqNorm.includes(sn);
      });
      if (!matchedSubj) return;
      const info = subjectAnnualAverages[matchedSubj.id];
      if (!info?.enrolled) return;
      const subjPassMark =
        typeof matchedSubj.promotionPassMark === "number" &&
        Number.isFinite(matchedSubj.promotionPassMark)
          ? matchedSubj.promotionPassMark
          : rules.requiredSubjectPassMark;
      if (info.annualAverage === null) {
        ruleReasons.push(`No score in required subject ${matchedSubj.name}`);
      } else if (info.annualAverage < subjPassMark) {
        ruleReasons.push(
          `Failed ${matchedSubj.name} (${info.annualAverage.toFixed(1)}% < ${subjPassMark}%)`,
        );
      }
    });

    // Optional minimum subjects passed (each subject evaluated against its own promotionPassMark when set)
    if (rules.minSubjectsPassed && rules.minSubjectsPassed > 0) {
      const passedCount = subjects.filter((s) => {
        const a = subjectAnnualAverages[s.id]?.annualAverage;
        const subjPassMark =
          typeof s.promotionPassMark === "number" &&
          Number.isFinite(s.promotionPassMark)
            ? s.promotionPassMark
            : rules.requiredSubjectPassMark;
        return typeof a === "number" && a >= subjPassMark;
      }).length;
      if (passedCount < rules.minSubjectsPassed) {
        ruleReasons.push(
          `Passed ${passedCount}/${rules.minSubjectsPassed} required subjects`,
        );
      }
    }

    const meetsAll = annualAverage !== null && ruleReasons.length === 0;
    const suggestedDecision: BasicPromotionDecision = meetsAll
      ? "promoted"
      : rules.fallbackDecision;
    const decisionLabel =
      suggestedDecision === "promoted"
        ? "Promoted"
        : suggestedDecision === "administratively_promoted"
          ? "Admin. Promoted"
          : "Repeated / Retained";

    return {
      student,
      termAverages,
      termAveragesByName,
      subjectAnnualAverages,
      annualAverage,
      annualGrade: band.grade,
      annualRemark: band.remark,
      armPosition: null,
      suggestedDecision,
      decisionLabel,
      ruleReasons,
    };
  });

  if (
    modeMeta.supportsRanking &&
    config.reportCardConfig?.showClassPosition !== false
  ) {
    const rankable = rows
      .filter((r) => r.annualAverage !== null)
      .sort((a, b) => (b.annualAverage ?? -1) - (a.annualAverage ?? -1));
    let lastVal = -1;
    let lastRank = 0;
    rankable.forEach((row, idx) => {
      const val = row.annualAverage ?? -1;
      if (val === lastVal) row.armPosition = lastRank;
      else {
        row.armPosition = idx + 1;
        lastRank = idx + 1;
        lastVal = val;
      }
    });
  }

  return { terms: sortedTerms, rows, rules };
};

