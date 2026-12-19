import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import type {
  HigherEducationConfig,
  HigherSemesterResultDoc,
} from "../types";
import type { HigherSenateBroadsheet } from "./higherGradingEngine";
import { formatHigherGpa } from "./higherGradingEngine";

const safeFilePart = (str: string) =>
  String(str || "document")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "document";

export const exportHigherDomSheetToPdf = async (
  element: HTMLElement,
  fileName: string,
  orientation: "portrait" | "landscape" = "portrait",
): Promise<void> => {
  const pageNodes = Array.from(
    element.querySelectorAll<HTMLElement>("[data-he-page='true']"),
  );
  const targets = pageNodes.length > 0 ? pageNodes : [element];

  const pdf = new jsPDF({
    orientation,
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 6;
  const maxW = pageWidth - margin * 2;
  const maxH = pageHeight - margin * 2;

  for (let i = 0; i < targets.length; i++) {
    const node = targets[i];
    const canvas = await html2canvas(node, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      logging: false,
    });
    const imgData = canvas.toDataURL("image/png");
    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const renderW = canvas.width * ratio;
    const renderH = canvas.height * ratio;
    const x = (pageWidth - renderW) / 2;
    const y = margin;

    if (i > 0) pdf.addPage("a4", orientation);
    pdf.addImage(imgData, "PNG", x, y, renderW, renderH, undefined, "FAST");
  }

  pdf.save(`${safeFilePart(fileName)}.pdf`);
};

export const exportSenateBroadsheetToPdf = (params: {
  broadsheet: HigherSenateBroadsheet;
  resultDoc: HigherSemesterResultDoc;
  config: HigherEducationConfig;
  institutionName: string;
}): void => {
  const { broadsheet, resultDoc, config, institutionName } = params;
  const scale = config.gradingScale;

  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: broadsheet.courses.length > 9 ? "a3" : "a4",
    compress: true,
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 10;

  const drawHeader = (pageNum: number) => {
    pdf.setFillColor(0, 120, 212);
    pdf.rect(0, 0, pageW, 18, "F");
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(12);
    pdf.text(institutionName.toUpperCase(), margin, 8);
    pdf.setFontSize(8.5);
    pdf.setFont("helvetica", "normal");
    pdf.text(
      `SENATE EXAMINATION BROADSHEET — ${resultDoc.facultyName} · ${resultDoc.departmentName} · ${resultDoc.degreeAward} ${resultDoc.programName} (${resultDoc.level})`,
      margin,
      14,
    );
    pdf.text(
      `${resultDoc.sessionName} · ${resultDoc.periodName} · Page ${pageNum}`,
      pageW - margin,
      14,
      { align: "right" },
    );
    pdf.setTextColor(15, 23, 42);
  };

  let pageNum = 1;
  drawHeader(pageNum);

  let y = 24;
  pdf.setFontSize(8);
  pdf.setFont("helvetica", "bold");
  pdf.text(
    `Status: ${resultDoc.workflowStatus.replace(/_/g, " ").toUpperCase()}   |   Scale: ${scale.name}   |   Total Students: ${broadsheet.summary.totalStudents}   |   Good Standing: ${broadsheet.summary.goodStandingCount}   |   Probation: ${broadsheet.summary.probationCount}   |   Graduating: ${broadsheet.summary.graduatingCount}`,
    margin,
    y,
  );
  y += 6;

  const courseCols = broadsheet.courses.slice(0, 12);
  const snW = 8;
  const matricW = 28;
  const nameW = 40;
  const statsW = 72;
  const availCourseW = pageW - margin * 2 - snW - matricW - nameW - statsW;
  const courseColW =
    courseCols.length > 0 ? Math.max(12, availCourseW / courseCols.length) : 0;

  const drawTableHeader = (topY: number) => {
    pdf.setFillColor(241, 245, 249);
    pdf.rect(margin, topY, pageW - margin * 2, 8, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7);
    let x = margin + 1;
    pdf.text("#", x, topY + 5);
    x += snW;
    pdf.text(config.labels.matricLabel || "Matric No", x, topY + 5);
    x += matricW;
    pdf.text("Student Name", x, topY + 5);
    x += nameW;
    courseCols.forEach((c) => {
      pdf.text(`${c.code} (${c.creditUnits}u)`, x + 1, topY + 5);
      x += courseColW;
    });
    pdf.text("U.Reg", x + 1, topY + 5);
    x += 11;
    pdf.text("U.Pas", x + 1, topY + 5);
    x += 11;
    pdf.text("GPA", x + 1, topY + 5);
    x += 12;
    pdf.text("CGPA", x + 1, topY + 5);
    x += 13;
    pdf.text("Standing", x + 1, topY + 5);
    return topY + 8;
  };

  y = drawTableHeader(y);

  broadsheet.rows.forEach((row, idx) => {
    if (y > pageH - 22) {
      pdf.addPage();
      pageNum += 1;
      drawHeader(pageNum);
      y = drawTableHeader(24);
    }

    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(margin, y, pageW - margin * 2, 7, "F");
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.line(margin, y + 7, pageW - margin, y + 7);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    let x = margin + 1;
    pdf.text(String(idx + 1), x, y + 4.8);
    x += snW;
    pdf.text(String(row.student.matricNo || "").slice(0, 16), x, y + 4.8);
    x += matricW;
    pdf.text(String(row.student.name || "").slice(0, 24), x, y + 4.8);
    x += nameW;

    const scoreMap = new Map(row.courses.map((c) => [c.courseId, c]));
    courseCols.forEach((c) => {
      const sc = scoreMap.get(c.id);
      const cell =
        sc && typeof sc.totalScore === "number"
          ? `${Math.round(sc.totalScore)} ${sc.grade || ""}`
          : "—";
      pdf.text(cell, x + 1, y + 4.8);
      x += courseColW;
    });

    pdf.text(String(row.unitsRegistered), x + 1, y + 4.8);
    x += 11;
    pdf.text(String(row.unitsPassed), x + 1, y + 4.8);
    x += 11;
    pdf.setFont("helvetica", "bold");
    pdf.text(
      scale.usePercentageHonours
        ? `${row.semesterGpa.toFixed(1)}%`
        : row.semesterGpa.toFixed(2),
      x + 1,
      y + 4.8,
    );
    x += 12;
    pdf.text(
      scale.usePercentageHonours
        ? `${row.cgpa.toFixed(1)}%`
        : row.cgpa.toFixed(2),
      x + 1,
      y + 4.8,
    );
    x += 13;
    pdf.setFont("helvetica", "normal");
    pdf.text(row.standing.slice(0, 18), x + 1, y + 4.8);
    y += 7;
  });

  // Governance Signature Footer
  const footerY = Math.min(pageH - 12, y + 12);
  pdf.setFontSize(7.5);
  pdf.setFont("helvetica", "bold");
  pdf.text(
    `HOD Review: ${resultDoc.hodReviewedBy || "Pending"}     |     Faculty Board: ${resultDoc.facultyBoardReviewedBy || "Pending"}     |     Senate Approval: ${resultDoc.senateApprovedBy || "Pending"}`,
    margin,
    footerY,
  );

  pdf.save(
    `${safeFilePart(`Senate_Broadsheet_${resultDoc.programName}_${resultDoc.level}_${resultDoc.sessionName}_${resultDoc.periodName}`)}.pdf`,
  );
};

export const exportSenateBroadsheetToExcel = (params: {
  broadsheet: HigherSenateBroadsheet;
  resultDoc: HigherSemesterResultDoc;
  config: HigherEducationConfig;
  format: "xlsx" | "csv";
}): void => {
  const { broadsheet, resultDoc, config, format } = params;
  const scale = config.gradingScale;

  const rows = broadsheet.rows.map((row, idx) => {
    const scoreMap = new Map(row.courses.map((c) => [c.courseId, c]));
    const obj: Record<string, string | number> = {
      "#": idx + 1,
      [config.labels.matricLabel || "Matric No."]: row.student.matricNo,
      "Student Name": row.student.name,
    };
    broadsheet.courses.forEach((c) => {
      const sc = scoreMap.get(c.id);
      obj[`${c.code} (${c.creditUnits}u)`] =
        sc && typeof sc.totalScore === "number"
          ? `${sc.totalScore} (${sc.grade || ""})`
          : "—";
    });
    obj["Units Registered"] = row.unitsRegistered;
    obj["Units Passed"] = row.unitsPassed;
    obj["Units Failed"] = row.unitsFailed;
    obj["Quality Points"] = row.qualityPoints;
    obj[scale.usePercentageHonours ? "Semester Avg %" : "Semester GPA"] =
      formatHigherGpa(row.semesterGpa, scale);
    obj["Cum. Units Passed"] = row.cumulativeUnitsPassed;
    obj[scale.usePercentageHonours ? "Cumulative Avg %" : "CGPA"] =
      formatHigherGpa(row.cgpa, scale);
    obj["Class / Honours"] = row.honoursClass;
    obj["Carryover Courses"] =
      row.carryoverCodes.length > 0 ? row.carryoverCodes.join(", ") : "None";
    obj["Academic Standing"] = row.standing;
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Senate Broadsheet");

  const baseName = safeFilePart(
    `Senate_Broadsheet_${resultDoc.programName}_${resultDoc.level}_${resultDoc.periodName}`,
  );
  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${baseName}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } else {
    XLSX.writeFile(wb, `${baseName}.xlsx`);
  }
};
