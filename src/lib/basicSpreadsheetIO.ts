import * as XLSX from "xlsx";
import type {
  BasicArmStudent,
  BasicAssessmentComponent,
  BasicClassSubject,
  BasicGradingMode,
  BasicStudentTermRecord,
  BasicSubjectScoreEntry,
} from "../types";
import type { FlexibleBroadsheetRow } from "./basicGradingEngine";
import { getComponentValueFromEntry } from "./basicGradingEngine";
import { formatOrdinal } from "../data/basicEducationPresets";

/**
 * Generates and downloads a ready-to-fill Excel (.xlsx) or CSV score sheet template
 * for a single subject & class arm so teachers can enter scores offline and upload in 2 seconds.
 */
export const downloadSubjectScoreTemplate = (params: {
  format: "xlsx" | "csv";
  className: string;
  armName: string;
  subject: BasicClassSubject;
  sessionName: string;
  termName: string;
  mode: BasicGradingMode;
  components: BasicAssessmentComponent[];
  students: BasicArmStudent[];
  existingRecords: BasicStudentTermRecord[];
}): void => {
  const {
    format,
    className,
    armName,
    subject,
    sessionName,
    termName,
    mode,
    components,
    students,
    existingRecords,
  } = params;

  const recByStu = new Map<string, BasicStudentTermRecord>();
  existingRecords.forEach((r) => recByStu.set(r.studentId, r));

  const rows = students.map((stu, idx) => {
    const rec = recByStu.get(stu.id);
    const entry =
      rec?.subjectScores?.[subject.id] || rec?.subjectScores?.[subject.name];

    const base: Record<string, string | number> = {
      "S/N": idx + 1,
      StudentID: stu.id,
      AdmissionNo: stu.admissionNo || "",
      StudentName: stu.name,
    };

    if (mode === "numeric_components") {
      components.forEach((comp) => {
        const val = getComponentValueFromEntry(entry, comp);
        base[`${comp.label} (/${comp.maxScore})`] = val ?? "";
      });
    } else if (mode === "out_of_20_weighted") {
      base["Score (/20)"] = entry?.scoreOutOf20 ?? "";
    } else if (mode === "rubric_competency" || mode === "standards_based") {
      base["Rating Code"] = entry?.rubricCode || "";
    } else if (mode === "effort_attainment") {
      base["Attainment (A*-F)"] = entry?.attainmentGrade || "";
      base["Effort (1-5)"] = entry?.effortGrade || "";
    } else {
      base["Milestone"] = entry?.milestoneStatus || "";
      base["Narrative"] = entry?.narrativeComment || "";
    }

    base["Subject Remark"] = entry?.subjectRemark || "";
    return base;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    (subject.code || subject.name).slice(0, 28),
  );

  const safeFile =
    `Scores_${className}_${armName}_${subject.name}_${sessionName}_${termName}`
      .replace(/[^a-zA-Z0-9_-]/g, "_");

  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeFile}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    XLSX.writeFile(wb, `${safeFile}.xlsx`);
  }
};

const normKey = (s: string) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Parses an uploaded Excel (.xlsx/.xls) or CSV file for a subject and maps matched rows
 * back to `BasicSubjectScoreEntry` updates keyed by `studentId`.
 */
export const parseSubjectScoreUpload = async (params: {
  file: File;
  mode: BasicGradingMode;
  components: BasicAssessmentComponent[];
  students: BasicArmStudent[];
}): Promise<{
  entriesByStudentId: Record<string, Partial<BasicSubjectScoreEntry>>;
  matchedRows: number;
  skippedRows: number;
}> => {
  const { file, mode, components, students } = params;
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    return { entriesByStudentId: {}, matchedRows: 0, skippedRows: 0 };
  }
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });

  const stuById = new Map<string, BasicArmStudent>();
  const stuByAdm = new Map<string, BasicArmStudent>();
  const stuByName = new Map<string, BasicArmStudent>();
  students.forEach((s) => {
    stuById.set(s.id.trim().toLowerCase(), s);
    if (s.admissionNo) stuByAdm.set(s.admissionNo.trim().toLowerCase(), s);
    stuByName.set(normKey(s.name), s);
  });

  const entriesByStudentId: Record<string, Partial<BasicSubjectScoreEntry>> = {};
  let matchedRows = 0;
  let skippedRows = 0;

  for (const row of rawRows) {
    const entries = Object.entries(row);
    const findCol = (candidates: string[]): unknown => {
      for (const [k, v] of entries) {
        const nk = normKey(k);
        if (candidates.some((c) => nk === c || nk.startsWith(c))) {
          return v;
        }
      }
      return undefined;
    };

    const rawId = String(findCol(["studentid", "id"]) ?? "").trim().toLowerCase();
    const rawAdm = String(
      findCol(["admissionno", "admno", "regno"]) ?? "",
    )
      .trim()
      .toLowerCase();
    const rawName = normKey(
      String(findCol(["studentname", "name", "fullname"]) ?? ""),
    );

    const matchedStudent =
      (rawId && stuById.get(rawId)) ||
      (rawAdm && stuByAdm.get(rawAdm)) ||
      (rawName && stuByName.get(rawName));

    if (!matchedStudent) {
      skippedRows += 1;
      continue;
    }

    const patch: Partial<BasicSubjectScoreEntry> = {};

    if (mode === "numeric_components") {
      const nextComps: Record<string, number> = {};
      components.forEach((comp) => {
        const compKeyNorm = normKey(comp.label);
        const compIdNorm = normKey(comp.id);
        let foundVal: unknown = undefined;
        for (const [k, v] of entries) {
          const nk = normKey(k);
          if (
            nk === compKeyNorm ||
            nk.startsWith(compKeyNorm) ||
            nk === compIdNorm
          ) {
            foundVal = v;
            break;
          }
        }
        if (foundVal !== undefined && String(foundVal).trim() !== "") {
          const parsed = Number(foundVal);
          if (Number.isFinite(parsed)) {
            const clamped = Math.max(0, Math.min(comp.maxScore, parsed));
            nextComps[comp.id] = clamped;
            if (comp.id === "ca1") patch.ca1 = clamped;
            if (comp.id === "ca2") patch.ca2 = clamped;
            if (comp.id === "exam") patch.exam = clamped;
          }
        }
      });
      if (Object.keys(nextComps).length > 0) {
        patch.components = nextComps;
      }
    } else if (mode === "out_of_20_weighted") {
      const raw = findCol(["score20", "score", "outof20", "mark"]);
      if (raw !== undefined && String(raw).trim() !== "") {
        const n = Number(raw);
        if (Number.isFinite(n)) patch.scoreOutOf20 = Math.max(0, Math.min(20, n));
      }
    } else if (mode === "rubric_competency" || mode === "standards_based") {
      const raw = String(
        findCol(["ratingcode", "rating", "rubric", "level", "grade"]) ?? "",
      ).trim();
      if (raw) patch.rubricCode = raw;
    } else if (mode === "effort_attainment") {
      const att = String(findCol(["attainment", "grade"]) ?? "").trim();
      const eff = String(findCol(["effort"]) ?? "").trim();
      if (att) patch.attainmentGrade = att;
      if (eff) patch.effortGrade = eff;
    } else {
      const ms = String(findCol(["milestone", "status"]) ?? "").trim();
      const nar = String(findCol(["narrative", "observation"]) ?? "").trim();
      if (ms) patch.milestoneStatus = ms;
      if (nar) patch.narrativeComment = nar;
    }

    const remark = String(
      findCol(["subjectremark", "remark", "comment"]) ?? "",
    ).trim();
    if (remark) patch.subjectRemark = remark;

    patch.syncedSourceSummary = `Imported from ${file.name}`;
    patch.autoSyncedAt = new Date().toISOString();

    entriesByStudentId[matchedStudent.id] = patch;
    matchedRows += 1;
  }

  return { entriesByStudentId, matchedRows, skippedRows };
};

/**
 * Exports the full Class Arm Broadsheet to a real Excel (.xlsx) workbook.
 */
export const exportBroadsheetToExcel = (params: {
  className: string;
  armName: string;
  sessionName: string;
  termName: string;
  subjects: BasicClassSubject[];
  rows: FlexibleBroadsheetRow[];
  showRanking: boolean;
  isAnnual?: boolean;
  annualTermNames?: string[];
  annualRowsByStudentId?: Record<
    string,
    {
      termAverages: Record<string, number | null>;
      annualAverage: number | null;
      annualGrade: string;
      decisionLabel: string;
    }
  >;
}): void => {
  const {
    className,
    armName,
    sessionName,
    termName,
    subjects,
    rows,
    showRanking,
    isAnnual,
    annualTermNames = [],
    annualRowsByStudentId,
  } = params;

  const dataRows = rows.map((row, idx) => {
    const out: Record<string, string | number> = {
      "S/N": idx + 1,
      "Student Name": row.student.name,
      "Admission No": row.student.admissionNo || "",
      Gender: row.student.gender || "",
      Track: row.student.track || "General",
    };

    subjects.forEach((s) => {
      const cell = row.cells[s.id];
      out[s.name] = !cell?.enrolled ? "-" : cell.hasScore ? cell.displayValue : "";
    });

    out["Total"] = row.gradedSubjectsCount > 0 ? row.totalScore : "";
    out["Term Average"] = row.displayAverage;
    out["Grade"] = row.overallGrade;

    if (showRanking) {
      out["Arm Pos"] = row.position ? formatOrdinal(row.position) : "";
      if (row.classPosition) {
        out["Class Pos"] = formatOrdinal(row.classPosition);
      }
    }

    if (isAnnual && annualRowsByStudentId?.[row.student.id]) {
      const ann = annualRowsByStudentId[row.student.id];
      annualTermNames.forEach((tName) => {
        const val = ann.termAverages[tName];
        out[tName] = val !== null && val !== undefined ? `${val.toFixed(1)}%` : "-";
      });
      out["Annual Average"] =
        ann.annualAverage !== null ? `${ann.annualAverage.toFixed(1)}%` : "-";
      out["Annual Grade"] = ann.annualGrade;
      out["Promotion Decision"] = ann.decisionLabel;
    }

    return out;
  });

  const ws = XLSX.utils.json_to_sheet(dataRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, isAnnual ? "Annual Broadsheet" : "Term Broadsheet");
  const safeName = `${isAnnual ? "Annual_" : ""}Broadsheet_${className}_${armName}_${sessionName}_${termName}`.replace(
    /[^a-zA-Z0-9_-]/g,
    "_",
  );
  XLSX.writeFile(wb, `${safeName}.xlsx`);
};
