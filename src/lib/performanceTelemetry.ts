import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import type {
  Assessment,
  BasicStudentTermRecord,
  BasicSubjectScoreEntry,
  BasicTermArmResultDoc,
  Course,
  HigherSemesterResultDoc,
  Submission,
} from "../types";

export const EARLY_INTERVENTION_THRESHOLD = 60;

export interface TelemetryRecordPoint {
  id: string;
  studentId: string;
  studentName: string;
  courseId?: string;
  assessmentId?: string;
  subjectName: string;
  subjectMatter: string;
  conceptTitle: string;
  cycleKey: string;
  cycleLabel: string;
  cycleOrder: number;
  score: number;
  maxScore: number;
  percent: number;
  recordedAt: string;
  source: "course" | "basic" | "higher";
}

export interface TelemetryGrowthCycle {
  cycleKey: string;
  label: string;
  order: number;
  averagePercent: number;
  subjectAverages: Record<string, number>;
  assessmentCount: number;
  belowThresholdCount: number;
}

export interface TelemetrySubjectStrength {
  subjectMatter: string;
  courseId?: string;
  averagePercent: number;
  previousAveragePercent: number | null;
  trendDelta: number | null;
  recordCount: number;
  topicCount: number;
  belowThresholdCount: number;
  topTopics: Array<{ name: string; averagePercent: number }>;
}

export interface EarlyInterventionFlag {
  id: string;
  studentId: string;
  studentName: string;
  courseId?: string;
  assessmentId?: string;
  subjectName: string;
  subjectMatter: string;
  conceptTitle: string;
  cycleLabel: string;
  score: number;
  maxScore: number;
  percent: number;
  severity: "critical" | "support";
  recordedAt: string;
  recoveredLater: boolean;
  source: "course" | "basic" | "higher";
}

export interface TelemetrySubjectSummary {
  subjectKey: string;
  subjectName: string;
  subjectMatter: string;
  courseId?: string;
  averagePercent: number;
  latestPercent: number;
  trendDelta: number | null;
  assessmentCount: number;
  belowThresholdCount: number;
}

export interface StudentTelemetryReport {
  studentId: string;
  studentName: string;
  overallAverage: number | null;
  growthDelta: number | null;
  strongestSubject: string | null;
  totalGradedCount: number;
  subjectMatters: string[];
  cycles: TelemetryGrowthCycle[];
  subjectStrengths: TelemetrySubjectStrength[];
  subjectSummaries: TelemetrySubjectSummary[];
  earlyWarnings: EarlyInterventionFlag[];
  records: TelemetryRecordPoint[];
}

export interface ClassTelemetrySummary {
  scopeTitle: string;
  totalStudents: number;
  activeStudentsWithScores: number;
  classAverage: number | null;
  growthDelta: number | null;
  studentsNeedingSupportCount: number;
  totalFlagsCount: number;
  subjectMatters: string[];
  cycles: TelemetryGrowthCycle[];
  subjectStrengths: TelemetrySubjectStrength[];
  earlyWarnings: EarlyInterventionFlag[];
  students: StudentTelemetryReport[];
}

export interface TelemetryVerificationRecord {
  code: string;
  ownerId: string;
  studentId: string;
  studentName: string;
  institutionName: string;
  scopeLabel: string;
  overallAverage: number;
  growthDelta: number | null;
  strongestSubject: string | null;
  totalAssessments: number;
  subjects: Array<{
    name: string;
    averagePercent: number;
    assessmentCount: number;
    trendDelta?: number | null;
  }>;
  cycles: Array<{
    label: string;
    averagePercent: number;
  }>;
  issuedBy: string;
  issuedAt: string;
}

function sanitizeSegment(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 80);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return round1(Math.max(0, Math.min(100, value)));
}

function cleanLabel(raw?: string): string {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts a clean subject-matter label from an assessment title when no explicit
 * subject or module match is available (e.g., "Quadratic Equations Quiz 1" -> "Quadratic Equations").
 */
function inferTopicFromAssessmentTitle(title?: string): string {
  const cleaned = cleanLabel(title);
  if (!cleaned) return "";
  const stripped = cleaned
    .replace(
      /\b(continuous\s+assessment|assessment|assignment|homework|classwork|worksheet|mid[\s-]?term|final\s+exam|mock\s+exam|exam|examination|test|quiz|ca|lab|practical|project|module|unit|week|chapter|part)\b[\s:#-]*\d*\b/gi,
      " ",
    )
    .replace(/[\s\-–—:|/()]+$/g, "")
    .replace(/^[\s\-–—:|/()]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.length >= 3 ? stripped : cleaned;
}

/**
 * Resolves the real subject matter treated in a course or subject directly
 * from its subject, module, or topic metadata.
 */
export function resolveSubjectMatter(input: {
  assessmentSubject?: string;
  assessmentTitle?: string;
  courseTitle?: string;
  courseCategory?: string;
  moduleTitles?: string[];
  subjectName?: string;
  singleCourseMode?: boolean;
}): string {
  const explicitSubject = cleanLabel(input.assessmentSubject || input.subjectName);
  const courseTitle = cleanLabel(input.courseTitle);
  const courseCategory = cleanLabel(input.courseCategory);
  const assessmentTitle = cleanLabel(input.assessmentTitle);

  if (input.singleCourseMode) {
    // Inside a single course, break down by the specific subject matter / module / topic treated
    if (
      explicitSubject &&
      explicitSubject.toLowerCase() !== courseTitle.toLowerCase()
    ) {
      return explicitSubject;
    }

    if (assessmentTitle && input.moduleTitles && input.moduleTitles.length > 0) {
      const lowerTitle = assessmentTitle.toLowerCase();
      const matchedModule = input.moduleTitles.find((m) => {
        const cleanMod = cleanLabel(m);
        if (cleanMod.length < 3) return false;
        const lowerMod = cleanMod.toLowerCase();
        if (lowerTitle.includes(lowerMod) || lowerMod.includes(lowerTitle)) {
          return true;
        }
        const words = lowerMod
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 4);
        return (
          words.length > 0 &&
          words.some((w) => lowerTitle.includes(w))
        );
      });
      if (matchedModule) return cleanLabel(matchedModule);
    }

    const inferredTopic = inferTopicFromAssessmentTitle(assessmentTitle);
    if (inferredTopic) return inferredTopic;
    return explicitSubject || courseTitle || courseCategory || "Course Topics";
  }

  // Across multiple courses/subjects, group by the actual subject or course subject matter
  if (explicitSubject) return explicitSubject;
  if (courseTitle) return courseTitle;
  if (courseCategory) return courseCategory;
  return inferTopicFromAssessmentTitle(assessmentTitle) || "General Studies";
}

export function extractSubmissionPercent(
  submission: Submission,
  assessment?: Assessment,
): { score: number; maxScore: number; percent: number } | null {
  const maxScore = Math.max(
    1,
    Number(assessment?.maxScore || submission.autoGradedMax || 100),
  );
  if (typeof submission.score === "number" && Number.isFinite(submission.score)) {
    const pct = clampPercent((submission.score / maxScore) * 100);
    return { score: round1(submission.score), maxScore, percent: pct };
  }
  if (
    typeof submission.autoGradedPoints === "number" &&
    Number.isFinite(submission.autoGradedPoints)
  ) {
    const autoMax = Math.max(1, Number(submission.autoGradedMax || maxScore));
    const pct = clampPercent((submission.autoGradedPoints / autoMax) * 100);
    return {
      score: round1(submission.autoGradedPoints),
      maxScore: autoMax,
      percent: pct,
    };
  }
  return null;
}

export function extractBasicEntryPercent(
  entry?: BasicSubjectScoreEntry,
): { score: number; maxScore: number; percent: number } | null {
  if (!entry) return null;
  if (entry.components && Object.keys(entry.components).length > 0) {
    const values = Object.values(entry.components).filter(
      (n): n is number => typeof n === "number" && Number.isFinite(n),
    );
    if (values.length > 0) {
      const total = values.reduce((acc, n) => acc + n, 0);
      return { score: round1(total), maxScore: 100, percent: clampPercent(total) };
    }
  }
  const hasLegacy =
    typeof entry.ca1 === "number" ||
    typeof entry.ca2 === "number" ||
    typeof entry.exam === "number";
  if (hasLegacy) {
    const total =
      (Number.isFinite(entry.ca1) ? Number(entry.ca1) : 0) +
      (Number.isFinite(entry.ca2) ? Number(entry.ca2) : 0) +
      (Number.isFinite(entry.exam) ? Number(entry.exam) : 0);
    return { score: round1(total), maxScore: 100, percent: clampPercent(total) };
  }
  if (typeof entry.scoreOutOf20 === "number" && Number.isFinite(entry.scoreOutOf20)) {
    return {
      score: round1(entry.scoreOutOf20),
      maxScore: 20,
      percent: clampPercent(entry.scoreOutOf20 * 5),
    };
  }
  const rubric = (entry.rubricCode || entry.attainmentGrade || "").trim().toUpperCase();
  if (rubric) {
    const rubricMap: Record<string, number> = {
      EE: 92,
      EXCEEDING: 92,
      A1: 90,
      A: 88,
      "A*": 95,
      "4": 94,
      ME: 76,
      MEETING: 76,
      B2: 74,
      B3: 68,
      B: 75,
      "3": 76,
      C4: 63,
      C5: 58,
      C6: 52,
      C: 62,
      AE: 54,
      APPROACHING: 54,
      D7: 46,
      D: 48,
      "2": 54,
      BE: 36,
      BELOW: 36,
      E8: 41,
      F9: 30,
      F: 30,
      "1": 35,
    };
    if (rubricMap[rubric] !== undefined) {
      return { score: rubricMap[rubric], maxScore: 100, percent: rubricMap[rubric] };
    }
  }
  return null;
}

function buildGrowthCycles(records: TelemetryRecordPoint[]): TelemetryGrowthCycle[] {
  if (records.length === 0) return [];
  const byCycle = new Map<
    string,
    { label: string; order: number; items: TelemetryRecordPoint[] }
  >();
  for (const r of records) {
    const existing = byCycle.get(r.cycleKey);
    if (existing) {
      existing.items.push(r);
      existing.order = Math.min(existing.order, r.cycleOrder);
    } else {
      byCycle.set(r.cycleKey, {
        label: r.cycleLabel,
        order: r.cycleOrder,
        items: [r],
      });
    }
  }

  return Array.from(byCycle.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([cycleKey, group]) => {
      const overallAvg = round1(
        group.items.reduce((sum, i) => sum + i.percent, 0) / group.items.length,
      );

      const perSubject = new Map<string, { sum: number; count: number }>();
      for (const item of group.items) {
        const cur = perSubject.get(item.subjectMatter) || { sum: 0, count: 0 };
        cur.sum += item.percent;
        cur.count += 1;
        perSubject.set(item.subjectMatter, cur);
      }

      const subjectAverages: Record<string, number> = {};
      for (const [subj, stat] of perSubject.entries()) {
        subjectAverages[subj] = round1(stat.sum / stat.count);
      }

      return {
        cycleKey,
        label: group.label,
        order: group.order,
        averagePercent: overallAvg,
        subjectAverages,
        assessmentCount: group.items.length,
        belowThresholdCount: group.items.filter(
          (i) => i.percent < EARLY_INTERVENTION_THRESHOLD,
        ).length,
      };
    });
}

function buildSubjectStrengths(
  records: TelemetryRecordPoint[],
  cycles: TelemetryGrowthCycle[],
): TelemetrySubjectStrength[] {
  const bySubject = new Map<string, TelemetryRecordPoint[]>();
  for (const r of records) {
    const list = bySubject.get(r.subjectMatter) || [];
    list.push(r);
    bySubject.set(r.subjectMatter, list);
  }

  return Array.from(bySubject.entries())
    .map(([subjectMatter, items]) => {
      const averagePercent = round1(
        items.reduce((sum, r) => sum + r.percent, 0) / items.length,
      );

      const cycleValues = cycles
        .map((c) => c.subjectAverages[subjectMatter])
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

      const previousAveragePercent =
        cycleValues.length >= 2 ? cycleValues[cycleValues.length - 2] : null;
      const latestCyclePercent =
        cycleValues.length >= 1 ? cycleValues[cycleValues.length - 1] : null;
      const trendDelta =
        previousAveragePercent !== null && latestCyclePercent !== null
          ? round1(latestCyclePercent - previousAveragePercent)
          : items.length >= 2
            ? round1(items[items.length - 1].percent - items[0].percent)
            : null;

      const byTopic = new Map<string, { sum: number; count: number }>();
      for (const r of items) {
        const prev = byTopic.get(r.conceptTitle) || { sum: 0, count: 0 };
        prev.sum += r.percent;
        prev.count += 1;
        byTopic.set(r.conceptTitle, prev);
      }

      const topTopics = Array.from(byTopic.entries())
        .map(([name, stat]) => ({
          name,
          averagePercent: round1(stat.sum / stat.count),
        }))
        .sort((a, b) => b.averagePercent - a.averagePercent)
        .slice(0, 4);

      const courseId = items.find((i) => i.courseId)?.courseId;

      return {
        subjectMatter,
        courseId,
        averagePercent,
        previousAveragePercent,
        trendDelta,
        recordCount: items.length,
        topicCount: byTopic.size,
        belowThresholdCount: items.filter(
          (i) => i.percent < EARLY_INTERVENTION_THRESHOLD,
        ).length,
        topTopics,
      };
    })
    .sort((a, b) => b.averagePercent - a.averagePercent);
}

function buildStudentReportFromPoints(
  studentId: string,
  studentName: string,
  records: TelemetryRecordPoint[],
): StudentTelemetryReport {
  const sorted = [...records].sort((a, b) => {
    if (a.cycleOrder !== b.cycleOrder) return a.cycleOrder - b.cycleOrder;
    return a.recordedAt.localeCompare(b.recordedAt);
  });

  const cycles = buildGrowthCycles(sorted);
  const subjectStrengths = buildSubjectStrengths(sorted, cycles);
  const subjectMatters = subjectStrengths.map((s) => s.subjectMatter);

  const overallAverage =
    sorted.length > 0
      ? round1(sorted.reduce((sum, r) => sum + r.percent, 0) / sorted.length)
      : null;

  const growthDelta =
    cycles.length >= 2
      ? round1(cycles[cycles.length - 1].averagePercent - cycles[0].averagePercent)
      : null;

  const strongestSubject = subjectStrengths[0]?.subjectMatter ?? null;

  const bySubject = new Map<string, TelemetryRecordPoint[]>();
  for (const r of sorted) {
    const key = r.subjectMatter.toLowerCase();
    const list = bySubject.get(key) || [];
    list.push(r);
    bySubject.set(key, list);
  }

  const subjectSummaries: TelemetrySubjectSummary[] = Array.from(
    bySubject.entries(),
  )
    .map(([subjectKey, items]) => {
      const avg = round1(
        items.reduce((sum, i) => sum + i.percent, 0) / items.length,
      );
      const latest = items[items.length - 1];
      const first = items[0];
      return {
        subjectKey,
        subjectName: latest.subjectName,
        subjectMatter: latest.subjectMatter,
        courseId: latest.courseId,
        averagePercent: avg,
        latestPercent: latest.percent,
        trendDelta: items.length >= 2 ? round1(latest.percent - first.percent) : null,
        assessmentCount: items.length,
        belowThresholdCount: items.filter(
          (i) => i.percent < EARLY_INTERVENTION_THRESHOLD,
        ).length,
      };
    })
    .sort((a, b) => a.averagePercent - b.averagePercent);

  const earlyWarnings: EarlyInterventionFlag[] = sorted
    .filter((r) => r.percent < EARLY_INTERVENTION_THRESHOLD)
    .map((r) => {
      const laterSameSubject = sorted.some(
        (other) =>
          other.id !== r.id &&
          other.subjectMatter.toLowerCase() === r.subjectMatter.toLowerCase() &&
          (other.cycleOrder > r.cycleOrder ||
            (other.cycleOrder === r.cycleOrder && other.recordedAt > r.recordedAt)) &&
          other.percent >= EARLY_INTERVENTION_THRESHOLD,
      );
      return {
        id: `flag_${r.id}`,
        studentId: r.studentId,
        studentName: r.studentName,
        courseId: r.courseId,
        assessmentId: r.assessmentId,
        subjectName: r.subjectName,
        subjectMatter: r.subjectMatter,
        conceptTitle: r.conceptTitle,
        cycleLabel: r.cycleLabel,
        score: r.score,
        maxScore: r.maxScore,
        percent: r.percent,
        severity: (r.percent < 40 ? "critical" : "support") as EarlyInterventionFlag["severity"],
        recordedAt: r.recordedAt,
        recoveredLater: laterSameSubject,
        source: r.source,
      };
    })
    .sort((a, b) => {
      if (a.recoveredLater !== b.recoveredLater) return a.recoveredLater ? 1 : -1;
      return a.percent - b.percent;
    });

  return {
    studentId,
    studentName,
    overallAverage,
    growthDelta,
    strongestSubject,
    totalGradedCount: sorted.length,
    subjectMatters,
    cycles,
    subjectStrengths,
    subjectSummaries,
    earlyWarnings,
    records: sorted,
  };
}

function buildClassSummaryFromPoints(
  scopeTitle: string,
  points: TelemetryRecordPoint[],
  rosterStudents: Array<{ id: string; name: string }> = [],
): ClassTelemetrySummary {
  const byStudent = new Map<
    string,
    { name: string; records: TelemetryRecordPoint[] }
  >();

  for (const s of rosterStudents) {
    if (!s.id) continue;
    byStudent.set(s.id, { name: s.name || "Student", records: [] });
  }

  for (const p of points) {
    const existing = byStudent.get(p.studentId);
    if (existing) {
      if (!existing.name || existing.name === "Student") {
        existing.name = p.studentName || existing.name;
      }
      existing.records.push(p);
    } else {
      byStudent.set(p.studentId, {
        name: p.studentName || "Student",
        records: [p],
      });
    }
  }

  const students = Array.from(byStudent.entries())
    .map(([studentId, group]) =>
      buildStudentReportFromPoints(studentId, group.name, group.records),
    )
    .sort((a, b) => {
      const aFlags = a.earlyWarnings.filter((w) => !w.recoveredLater).length;
      const bFlags = b.earlyWarnings.filter((w) => !w.recoveredLater).length;
      if (aFlags !== bFlags) return bFlags - aFlags;
      return (a.overallAverage ?? 999) - (b.overallAverage ?? 999);
    });

  const cycles = buildGrowthCycles(points);
  const subjectStrengths = buildSubjectStrengths(points, cycles);
  const subjectMatters = subjectStrengths.map((s) => s.subjectMatter);

  const classAverage =
    points.length > 0
      ? round1(points.reduce((sum, p) => sum + p.percent, 0) / points.length)
      : null;
  const growthDelta =
    cycles.length >= 2
      ? round1(cycles[cycles.length - 1].averagePercent - cycles[0].averagePercent)
      : null;

  const earlyWarnings = students
    .flatMap((s) => s.earlyWarnings)
    .sort((a, b) => {
      if (a.recoveredLater !== b.recoveredLater) return a.recoveredLater ? 1 : -1;
      return a.percent - b.percent;
    });

  const studentsNeedingSupportSet = new Set(
    earlyWarnings.filter((w) => !w.recoveredLater).map((w) => w.studentId),
  );

  return {
    scopeTitle,
    totalStudents: Math.max(students.length, rosterStudents.length),
    activeStudentsWithScores: students.filter((s) => s.totalGradedCount > 0).length,
    classAverage,
    growthDelta,
    studentsNeedingSupportCount: studentsNeedingSupportSet.size,
    totalFlagsCount: earlyWarnings.filter((w) => !w.recoveredLater).length,
    subjectMatters,
    cycles,
    subjectStrengths,
    earlyWarnings,
    students,
  };
}

function extractCourseTelemetryPoints(params: {
  courses: Course[];
  assessments: Assessment[];
  submissions: Submission[];
  studentFilterId?: string;
  studentNamesById?: Record<string, string>;
}): TelemetryRecordPoint[] {
  const courseById = new Map<string, Course>();
  for (const c of params.courses) {
    courseById.set(c.id, c);
  }
  const assessmentById = new Map<string, Assessment>();
  for (const a of params.assessments) {
    assessmentById.set(a.id, a);
  }

  const assessmentsSorted = [...params.assessments].sort((a, b) => {
    const aTime = Date.parse(a.dueDate || a.startDate || "") || 0;
    const bTime = Date.parse(b.dueDate || b.startDate || "") || 0;
    if (aTime !== bTime) return aTime - bTime;
    return a.title.localeCompare(b.title);
  });

  const cycleMetaByAssessmentId = new Map<
    string,
    { key: string; label: string; order: number }
  >();
  const singleCourseMode = params.courses.length === 1;

  if (singleCourseMode) {
    assessmentsSorted.forEach((a, idx) => {
      const shortTitle =
        a.title.length > 22 ? `${a.title.slice(0, 20).trim()}…` : a.title;
      cycleMetaByAssessmentId.set(a.id, {
        key: `assess_${a.id}`,
        label: shortTitle || `Cycle ${idx + 1}`,
        order: idx + 1,
      });
    });
  } else {
    const seenDates = assessmentsSorted
      .map((a) => Date.parse(a.dueDate || a.startDate || ""))
      .filter((t) => Number.isFinite(t) && t > 0);
    const distinctMonths = new Set(
      seenDates.map((t) => {
        const d = new Date(t);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      }),
    );

    if (distinctMonths.size >= 2) {
      assessmentsSorted.forEach((a, idx) => {
        const parsed = Date.parse(a.dueDate || a.startDate || "");
        if (Number.isFinite(parsed) && parsed > 0) {
          const d = new Date(parsed);
          const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
          const label = d.toLocaleDateString(undefined, {
            month: "short",
            year: "numeric",
          });
          cycleMetaByAssessmentId.set(a.id, {
            key: `month_${ym}`,
            label,
            order: d.getFullYear() * 100 + (d.getMonth() + 1),
          });
        } else {
          cycleMetaByAssessmentId.set(a.id, {
            key: `cycle_${idx + 1}`,
            label: `Cycle ${idx + 1}`,
            order: idx + 1,
          });
        }
      });
    } else {
      const courseSeq = new Map<string, number>();
      assessmentsSorted.forEach((a) => {
        const seq = (courseSeq.get(a.courseId) || 0) + 1;
        courseSeq.set(a.courseId, seq);
        cycleMetaByAssessmentId.set(a.id, {
          key: `cycle_${seq}`,
          label: `Cycle ${seq}`,
          order: seq,
        });
      });
    }
  }

  const points: TelemetryRecordPoint[] = [];
  for (const sub of params.submissions) {
    const sid = sub.userId || sub.studentId || "";
    if (!sid) continue;
    if (
      params.studentFilterId &&
      sid !== params.studentFilterId &&
      sub.studentId !== params.studentFilterId
    ) {
      continue;
    }
    const course = courseById.get(sub.courseId);
    if (!course) continue;
    const assessment = assessmentById.get(sub.assessmentId);
    const extracted = extractSubmissionPercent(sub, assessment);
    if (!extracted) continue;

    const moduleTitles = (course.modules || [])
      .map((m) => m.title)
      .filter((t): t is string => Boolean(t && t.trim()));

    const subjectMatter = resolveSubjectMatter({
      assessmentSubject: assessment?.subject,
      assessmentTitle: assessment?.title,
      courseTitle: course.title,
      courseCategory: course.category,
      moduleTitles,
      singleCourseMode,
    });

    const subjectName =
      cleanLabel(assessment?.subject) || course.title || subjectMatter;
    const conceptTitle = cleanLabel(assessment?.title) || subjectMatter;

    const cycleMeta = cycleMetaByAssessmentId.get(sub.assessmentId) || {
      key: `sub_${sub.id}`,
      label: "Cycle 1",
      order: Date.parse(sub.submittedAt || "") || 1,
    };

    const studentName =
      sub.userName || params.studentNamesById?.[sid] || "Student";

    points.push({
      id: `course_${sub.id}`,
      studentId: sid,
      studentName,
      courseId: course.id,
      assessmentId: assessment?.id || sub.assessmentId,
      subjectName,
      subjectMatter,
      conceptTitle,
      cycleKey: cycleMeta.key,
      cycleLabel: cycleMeta.label,
      cycleOrder: cycleMeta.order,
      score: extracted.score,
      maxScore: extracted.maxScore,
      percent: extracted.percent,
      recordedAt: sub.submittedAt || assessment?.dueDate || new Date().toISOString(),
      source: "course",
    });
  }

  return points;
}

export function buildCourseStudentTelemetry(params: {
  studentId: string;
  studentName: string;
  courses: Course[];
  assessments: Assessment[];
  submissions: Submission[];
  extraPoints?: TelemetryRecordPoint[];
}): StudentTelemetryReport {
  const coursePoints = extractCourseTelemetryPoints({
    courses: params.courses,
    assessments: params.assessments,
    submissions: params.submissions,
    studentFilterId: params.studentId,
    studentNamesById: { [params.studentId]: params.studentName },
  });
  const combined = [...coursePoints, ...(params.extraPoints || [])];
  return buildStudentReportFromPoints(
    params.studentId,
    params.studentName,
    combined,
  );
}

export function buildCourseClassTelemetry(params: {
  scopeTitle: string;
  courses: Course[];
  assessments: Assessment[];
  submissions: Submission[];
  rosterStudents?: Array<{ id: string; name: string }>;
}): ClassTelemetrySummary {
  const namesById: Record<string, string> = {};
  for (const r of params.rosterStudents || []) {
    if (r.id) namesById[r.id] = r.name;
  }
  const points = extractCourseTelemetryPoints({
    courses: params.courses,
    assessments: params.assessments,
    submissions: params.submissions,
    studentNamesById: namesById,
  });
  return buildClassSummaryFromPoints(
    params.scopeTitle,
    points,
    params.rosterStudents || [],
  );
}

export function buildBasicHubTelemetry(params: {
  scopeTitle: string;
  records: BasicStudentTermRecord[];
  subjects: Array<{ id: string; name: string; category?: string }>;
  terms: Array<{ id: string; name: string; order?: number }>;
  armDocs?: BasicTermArmResultDoc[];
  rosterStudents?: Array<{ id: string; name: string }>;
  studentFilterId?: string;
}): ClassTelemetrySummary {
  const subjectById = new Map<string, { name: string; category?: string }>();
  for (const s of params.subjects) {
    subjectById.set(s.id, s);
    subjectById.set(s.name.toLowerCase(), s);
  }
  const termById = new Map<string, { name: string; order: number }>();
  params.terms.forEach((t, idx) => {
    termById.set(t.id, { name: t.name, order: t.order ?? idx + 1 });
  });

  const deduped = new Map<string, BasicStudentTermRecord>();
  for (const docItem of params.armDocs || []) {
    for (const rec of docItem.records || []) {
      const k = rec.id || `${rec.sessionId}_${rec.termId}_${rec.studentId}`;
      deduped.set(k, rec);
    }
  }
  for (const rec of params.records) {
    const k = rec.id || `${rec.sessionId}_${rec.termId}_${rec.studentId}`;
    deduped.set(k, rec);
  }

  const points: TelemetryRecordPoint[] = [];
  for (const rec of deduped.values()) {
    if (params.studentFilterId && rec.studentId !== params.studentFilterId) {
      continue;
    }
    const termInfo = termById.get(rec.termId) || {
      name: rec.termId || "Term",
      order: 1,
    };
    const entries = Object.entries(rec.subjectScores || {});
    for (const [subKey, scoreEntry] of entries) {
      const extracted = extractBasicEntryPercent(scoreEntry);
      if (!extracted) continue;
      const subjectMeta =
        subjectById.get(subKey) || subjectById.get(subKey.toLowerCase());
      const subjectName = cleanLabel(subjectMeta?.name || subKey) || "Subject";

      points.push({
        id: `basic_${rec.id}_${subKey}`,
        studentId: rec.studentId,
        studentName: rec.studentName || "Student",
        subjectName,
        subjectMatter: subjectName,
        conceptTitle: `${subjectName} (${termInfo.name})`,
        cycleKey: `term_${rec.sessionId}_${rec.termId}`,
        cycleLabel: termInfo.name,
        cycleOrder: termInfo.order,
        score: extracted.score,
        maxScore: extracted.maxScore,
        percent: extracted.percent,
        recordedAt: rec.updatedAt || new Date().toISOString(),
        source: "basic",
      });
    }
  }

  return buildClassSummaryFromPoints(
    params.scopeTitle,
    points,
    params.rosterStudents || [],
  );
}

export function buildHigherHubTelemetry(params: {
  scopeTitle: string;
  semesterDocs: HigherSemesterResultDoc[];
  rosterStudents?: Array<{ id: string; name: string }>;
  studentFilterId?: string;
}): ClassTelemetrySummary {
  const namesById = new Map<string, string>();
  for (const s of params.rosterStudents || []) {
    if (s.id) namesById.set(s.id, s.name);
  }

  const sortedDocs = [...params.semesterDocs].sort((a, b) => {
    const aKey = `${a.sessionName || a.sessionId}__${a.periodName || a.periodId}`;
    const bKey = `${b.sessionName || b.sessionId}__${b.periodName || b.periodId}`;
    return aKey.localeCompare(bKey);
  });

  const cycleOrderByKey = new Map<string, number>();
  let orderCounter = 0;

  const points: TelemetryRecordPoint[] = [];
  for (const semDoc of sortedDocs) {
    const cycleKey = `sem_${semDoc.sessionId}_${semDoc.periodId}`;
    if (!cycleOrderByKey.has(cycleKey)) {
      orderCounter += 1;
      cycleOrderByKey.set(cycleKey, orderCounter);
    }
    const cycleOrder = cycleOrderByKey.get(cycleKey)!;
    const cycleLabel = `${semDoc.sessionName || semDoc.sessionId} · ${semDoc.periodName || semDoc.periodId}`;

    for (const [studentId, courseMap] of Object.entries(
      semDoc.scoresByStudent || {},
    )) {
      if (params.studentFilterId && studentId !== params.studentFilterId) {
        continue;
      }
      const studentName = namesById.get(studentId) || studentId;
      for (const [courseKey, scoreObj] of Object.entries(courseMap || {})) {
        const total =
          typeof scoreObj.totalScore === "number" &&
          Number.isFinite(scoreObj.totalScore)
            ? scoreObj.totalScore
            : typeof scoreObj.caScore === "number" ||
                typeof scoreObj.examScore === "number"
              ? (Number(scoreObj.caScore) || 0) + (Number(scoreObj.examScore) || 0)
              : null;
        if (total === null) continue;

        const subjectName =
          cleanLabel(scoreObj.title || scoreObj.code || courseKey) || "Course";
        const conceptTitle = scoreObj.code
          ? `${scoreObj.code} — ${scoreObj.title || subjectName}`
          : subjectName;

        points.push({
          id: `higher_${semDoc.id}_${studentId}_${courseKey}`,
          studentId,
          studentName,
          subjectName,
          subjectMatter: subjectName,
          conceptTitle,
          cycleKey,
          cycleLabel,
          cycleOrder,
          score: round1(total),
          maxScore: 100,
          percent: clampPercent(total),
          recordedAt: semDoc.updatedAt || new Date().toISOString(),
          source: "higher",
        });
      }
    }
  }

  return buildClassSummaryFromPoints(
    params.scopeTitle,
    points,
    params.rosterStudents || [],
  );
}

// --- Verifiable Academic Telemetry Transcripts ---

export function generateTelemetryVerificationCode(
  ownerId: string,
  studentId: string,
  overallAverage: number,
  totalAssessments: number,
): string {
  const seed = `bp-telemetry|${ownerId}|${studentId}|${Math.round(overallAverage * 10)}|${totalAssessments}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const part1 = (hash >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(0, 6);
  const part2 = Math.abs(
    (studentId.length * 97 + totalAssessments * 31 + Math.round(overallAverage * 13)) %
      1296,
  )
    .toString(36)
    .toUpperCase()
    .padStart(2, "0");
  return `BP-TR-${part1}${part2}`;
}

export function buildTelemetryVerificationUrl(params: {
  ownerId: string;
  code: string;
}): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://backpack-edu.com";
  const qs = new URLSearchParams({
    mode: "telemetry",
    owner: params.ownerId,
    code: params.code.toUpperCase(),
  });
  return `${origin}/verify-report?${qs.toString()}`;
}

const telemetryVerifyCacheKey = (ownerId: string, code: string) =>
  `bp_telemetry_verify_v1_${sanitizeSegment(ownerId)}_${sanitizeSegment(code.toUpperCase())}`;

export async function saveTelemetryVerificationRecord(
  record: TelemetryVerificationRecord,
): Promise<void> {
  const cleanCode = record.code.trim().toUpperCase();
  const payload: TelemetryVerificationRecord = {
    ...record,
    code: cleanCode,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        telemetryVerifyCacheKey(payload.ownerId, cleanCode),
        JSON.stringify(payload),
      );
    } catch {
      // ignore storage errors
    }
  }
  if (db && payload.ownerId && cleanCode) {
    try {
      const ref = doc(
        db,
        "backpack",
        payload.ownerId,
        "telemetryVerifications",
        cleanCode,
      );
      await setDoc(ref, payload, { merge: true });
    } catch (err) {
      console.warn("[performanceTelemetry] Verification record write fallback:", err);
    }
  }
}

export async function loadTelemetryVerificationRecord(
  ownerId: string,
  code: string,
): Promise<TelemetryVerificationRecord | null> {
  const cleanCode = (code || "").trim().toUpperCase();
  if (!ownerId || !cleanCode) return null;

  if (db) {
    try {
      const ref = doc(
        db,
        "backpack",
        ownerId,
        "telemetryVerifications",
        cleanCode,
      );
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return snap.data() as TelemetryVerificationRecord;
      }
    } catch (err) {
      console.warn("[performanceTelemetry] Verification record read fallback:", err);
    }
  }

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(
        telemetryVerifyCacheKey(ownerId, cleanCode),
      );
      if (raw) {
        return JSON.parse(raw) as TelemetryVerificationRecord;
      }
    } catch {
      // ignore
    }
  }
  return null;
}
