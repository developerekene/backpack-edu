import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import type {
  BasicClassSubject,
  BasicGradingMode,
  BasicReportCardConfig,
} from "../types";
import type {
  AnnualCumulativeStudentRow,
  FlexibleBroadsheetRow,
  FlexibleSubjectStats,
} from "./basicGradingEngine";
import { formatOrdinal } from "../data/basicEducationPresets";

const getReportCardPageNodes = (root: HTMLElement): HTMLElement[] => {
  const pages = Array.from(
    root.querySelectorAll<HTMLElement>("[data-rc-page='true']"),
  );
  return pages.length > 0 ? pages : [root];
};

const renderNodeOntoPdf = async (
  pdf: jsPDF,
  node: HTMLElement,
  addPageFirst: boolean,
  scale: number,
): Promise<void> => {
  const canvas = await html2canvas(node, {
    scale,
    useCORS: true,
    backgroundColor: "#ffffff",
  });
  const imgData = canvas.toDataURL("image/png");
  if (addPageFirst) {
    pdf.addPage("a4", "portrait");
  }
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  const imgRatio = canvas.height / canvas.width;
  const targetH = Math.min(pdfH, pdfW * imgRatio);
  pdf.addImage(imgData, "PNG", 0, 0, pdfW, targetH);
};

export const exportDomReportCardToPdf = async (
  element: HTMLElement,
  fileName: string,
): Promise<void> => {
  const pageNodes = getReportCardPageNodes(element);
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  for (let i = 0; i < pageNodes.length; i++) {
    await renderNodeOntoPdf(pdf, pageNodes[i], i > 0, 2);
  }

  pdf.save(fileName);
};

export const exportBatchDomReportCardsToPdf = async (
  elements: HTMLElement[],
  fileName: string,
): Promise<void> => {
  if (elements.length === 0) return;
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  let pageIndex = 0;
  for (const el of elements) {
    const pageNodes = getReportCardPageNodes(el);
    for (const node of pageNodes) {
      await renderNodeOntoPdf(pdf, node, pageIndex > 0, 1.75);
      pageIndex += 1;
    }
  }

  pdf.save(fileName);
};

/**
 * Generates an individual A4 PDF (1 or 2 pages cleanly) per student and bundles
 * them all into a single downloadable `.zip` archive.
 */
export const exportBatchDomReportCardsToZip = async (
  items: Array<{
    element: HTMLElement;
    studentName: string;
    admissionNo?: string;
  }>,
  zipFileName: string,
): Promise<void> => {
  if (items.length === 0) return;
  const zip = new JSZip();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const pageNodes = getReportCardPageNodes(item.element);
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "pt",
      format: "a4",
    });

    for (let p = 0; p < pageNodes.length; p++) {
      await renderNodeOntoPdf(pdf, pageNodes[p], p > 0, 1.75);
    }

    const arrayBuffer = pdf.output("arraybuffer");
    const safeStudent = `${item.admissionNo ? `${item.admissionNo}_` : ""}${item.studentName}`
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 60);
    zip.file(`${String(i + 1).padStart(2, "0")}_${safeStudent}_ReportCard.pdf`, arrayBuffer);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = zipFileName.endsWith(".zip") ? zipFileName : `${zipFileName}.zip`;
  a.click();
  URL.revokeObjectURL(url);
};

/**
 * Generates a crisp Landscape A4 or A3 Class Arm Broadsheet PDF capable of cleanly
 * handling 12–18+ subjects, elective `—` markers, per-subject Class High/Low/Avg footer,
 * optional Annual Cumulative columns (T1 | T2 | T3 | Annual Avg | Promotion Decision),
 * and automatic multi-page pagination.
 */
export const exportBroadsheetToPdf = (params: {
  paperSize: "a4" | "a3";
  rcConfig: BasicReportCardConfig;
  mode: BasicGradingMode;
  sessionName: string;
  termName: string;
  className: string;
  armName: string;
  subjects: BasicClassSubject[];
  rows: FlexibleBroadsheetRow[];
  subjectStats: Record<string, FlexibleSubjectStats>;
  showRanking: boolean;
  workflowLabel: string;
  armOverallAverage?: number;
  classOverallAverage?: number;
  isAnnual?: boolean;
  annualTerms?: Array<{ id: string; name: string }>;
  annualRowsByStudentId?: Record<string, AnnualCumulativeStudentRow>;
}): void => {
  const {
    paperSize,
    rcConfig,
    mode,
    sessionName,
    termName,
    className,
    armName,
    subjects,
    rows,
    subjectStats,
    showRanking,
    workflowLabel,
    armOverallAverage,
    classOverallAverage,
    isAnnual,
    annualTerms = [],
    annualRowsByStudentId,
  } = params;

  const format = paperSize === "a3" ? "a3" : "a4";
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format,
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 24;
  const usableW = pageW - margin * 2;

  const avgBannerPart =
    typeof armOverallAverage === "number" && armOverallAverage > 0
      ? `  •  Arm Avg: ${armOverallAverage.toFixed(1)}%${
          typeof classOverallAverage === "number" && classOverallAverage > 0
            ? ` · Class Avg: ${classOverallAverage.toFixed(1)}%`
            : ""
        }`
      : "";

  // Annual Cumulative Broadsheet Layout
  if (isAnnual && annualRowsByStudentId) {
    const snW = 26;
    const nameW = paperSize === "a3" ? 200 : 150;
    const admW = 72;
    const trackW = 68;
    const decisionW = 128;
    const gradeW = 54;
    const avgW = 72;
    const posW = showRanking ? 52 : 0;
    const fixedW = snW + nameW + admW + trackW + decisionW + gradeW + avgW + posW;
    const termColW = Math.max(
      48,
      (usableW - fixedW) / Math.max(1, annualTerms.length),
    );

    const drawAnnualHeader = (pageNum: number) => {
      pdf.setFillColor(0, 120, 212);
      pdf.rect(margin, margin, usableW, 44, "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.text(
        (rcConfig.schoolName || "SCHOOL ACADEMIC BROADSHEET").toUpperCase(),
        margin + 12,
        margin + 18,
      );
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.5);
      pdf.text(
        `ANNUAL CUMULATIVE BROADSHEET & PROMOTION SHEET  •  ${className} ${armName}  •  ${sessionName}  •  Status: ${workflowLabel}`,
        margin + 12,
        margin + 33,
      );
      pdf.setFontSize(8);
      pdf.text(
        `${paperSize.toUpperCase()} Landscape · Page ${pageNum}`,
        pageW - margin - 12,
        margin + 18,
        { align: "right" },
      );

      const headerY = margin + 52;
      const headerH = 24;
      pdf.setFillColor(240, 247, 253);
      pdf.setDrawColor(184, 218, 244);
      pdf.rect(margin, headerY, usableW, headerH, "FD");
      pdf.setTextColor(15, 23, 42);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);

      let x = margin;
      pdf.text("#", x + snW / 2, headerY + 15, { align: "center" });
      x += snW;
      pdf.text("Student Name", x + 4, headerY + 15);
      x += nameW;
      pdf.text("Adm. No", x + 4, headerY + 15);
      x += admW;
      pdf.text("Track", x + 4, headerY + 15);
      x += trackW;
      annualTerms.forEach((t) => {
        pdf.text(t.name, x + termColW / 2, headerY + 15, { align: "center" });
        x += termColW;
      });
      pdf.text("Annual Avg", x + avgW / 2, headerY + 15, { align: "center" });
      x += avgW;
      pdf.text("Grade", x + gradeW / 2, headerY + 15, { align: "center" });
      x += gradeW;
      if (showRanking) {
        pdf.text("Arm Pos", x + posW / 2, headerY + 15, { align: "center" });
        x += posW;
      }
      pdf.text("Promotion Decision", x + decisionW / 2, headerY + 15, {
        align: "center",
      });
      return headerY + headerH;
    };

    let pageNum = 1;
    let y = drawAnnualHeader(pageNum);
    const rowH = 19;

    rows.forEach((row, idx) => {
      if (y + rowH > pageH - margin) {
        pdf.addPage(format, "landscape");
        pageNum += 1;
        y = drawAnnualHeader(pageNum);
      }
      const ann = annualRowsByStudentId[row.student.id];
      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(margin, y, usableW, rowH, "F");
      }
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y + rowH, margin + usableW, y + rowH);

      pdf.setTextColor(15, 23, 42);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);

      let x = margin;
      pdf.text(String(idx + 1), x + snW / 2, y + 13, { align: "center" });
      x += snW;
      pdf.setFont("helvetica", "bold");
      pdf.text(row.student.name.slice(0, 30), x + 4, y + 13);
      x += nameW;
      pdf.setFont("helvetica", "normal");
      pdf.text(row.student.admissionNo || "—", x + 4, y + 13);
      x += admW;
      pdf.text(row.student.track || "General", x + 4, y + 13);
      x += trackW;

      annualTerms.forEach((t) => {
        const val = ann?.termAverages?.[t.id];
        pdf.text(
          val !== null && val !== undefined ? `${val.toFixed(1)}%` : "—",
          x + termColW / 2,
          y + 13,
          { align: "center" },
        );
        x += termColW;
      });

      pdf.setFont("helvetica", "bold");
      pdf.text(
        ann?.annualAverage !== null && ann?.annualAverage !== undefined
          ? `${ann.annualAverage.toFixed(1)}%`
          : "—",
        x + avgW / 2,
        y + 13,
        { align: "center" },
      );
      x += avgW;
      pdf.text(ann?.annualGrade || "—", x + gradeW / 2, y + 13, {
        align: "center",
      });
      x += gradeW;
      if (showRanking) {
        pdf.text(
          ann?.armPosition ? formatOrdinal(ann.armPosition) : "—",
          x + posW / 2,
          y + 13,
          { align: "center" },
        );
        x += posW;
      }
      pdf.text(ann?.decisionLabel || "Pending", x + decisionW / 2, y + 13, {
        align: "center",
      });
      y += rowH;
    });

    const safeClass = `${className}_${armName}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    pdf.save(`Annual_Broadsheet_${safeClass}_${paperSize.toUpperCase()}.pdf`);
    return;
  }

  // Standard Term Broadsheet Layout
  const snW = 24;
  const nameW = paperSize === "a3" ? 155 : 120;
  const trackW = paperSize === "a3" ? 64 : 0;
  const summaryColsCount = showRanking ? 4 : 3;
  const summaryColW = paperSize === "a3" ? 56 : 44;
  const fixedW = snW + nameW + trackW + summaryColsCount * summaryColW;
  const subjCount = Math.max(1, subjects.length);
  const subjColW = Math.max(24, (usableW - fixedW) / subjCount);

  const fontSizeHeader = subjCount > 14 && paperSize === "a4" ? 6.5 : 7.5;
  const fontSizeCell = subjCount > 14 && paperSize === "a4" ? 6.8 : 7.8;

  const drawHeader = (pageNum: number) => {
    pdf.setFillColor(0, 120, 212);
    pdf.rect(margin, margin, usableW, 44, "F");

    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(
      (rcConfig.schoolName || "SCHOOL ACADEMIC BROADSHEET").toUpperCase(),
      margin + 12,
      margin + 18,
    );

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.text(
      `${rcConfig.broadsheetTitle || "CLASS ARM MASTER BROADSHEET"}  •  ${className} ${armName}  •  ${sessionName} (${termName})  •  Status: ${workflowLabel}${avgBannerPart}`,
      margin + 12,
      margin + 33,
    );

    pdf.setFontSize(8);
    pdf.text(
      `${paperSize.toUpperCase()} Landscape · Page ${pageNum}`,
      pageW - margin - 12,
      margin + 18,
      { align: "right" },
    );

    // Table Column Headers
    const headerY = margin + 52;
    const headerH = 26;
    pdf.setFillColor(240, 247, 253);
    pdf.setDrawColor(184, 218, 244);
    pdf.rect(margin, headerY, usableW, headerH, "FD");

    pdf.setTextColor(15, 23, 42);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(fontSizeHeader);

    let x = margin;
    pdf.text("#", x + snW / 2, headerY + 15, { align: "center" });
    x += snW;
    pdf.text("Student Name", x + 4, headerY + 15);
    x += nameW;
    if (trackW > 0) {
      pdf.text("Track", x + 4, headerY + 15);
      x += trackW;
    }

    subjects.forEach((s) => {
      const shortName =
        s.code?.trim() ||
        (s.name.length > 9 ? `${s.name.slice(0, 8)}.` : s.name);
      pdf.text(shortName, x + subjColW / 2, headerY + 12, {
        align: "center",
        maxWidth: subjColW - 2,
      });
      if (mode === "out_of_20_weighted") {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(6);
        pdf.text(`x${s.coefficient || 1}`, x + subjColW / 2, headerY + 21, {
          align: "center",
        });
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(fontSizeHeader);
      }
      x += subjColW;
    });

    pdf.text(
      mode === "out_of_20_weighted" ? "Pts" : "Total",
      x + summaryColW / 2,
      headerY + 15,
      { align: "center" },
    );
    x += summaryColW;
    pdf.text("Avg / Score", x + summaryColW / 2, headerY + 15, {
      align: "center",
    });
    x += summaryColW;
    pdf.text("Standing", x + summaryColW / 2, headerY + 15, {
      align: "center",
    });
    x += summaryColW;
    if (showRanking) {
      pdf.text("Pos", x + summaryColW / 2, headerY + 15, { align: "center" });
    }

    return headerY + headerH;
  };

  let pageNum = 1;
  let y = drawHeader(pageNum);
  const rowH = 18;

  rows.forEach((row, idx) => {
    if (y + rowH > pageH - 72) {
      pdf.addPage(format, "landscape");
      pageNum += 1;
      y = drawHeader(pageNum);
    }

    if (idx % 2 === 1) {
      pdf.setFillColor(248, 250, 252);
      pdf.rect(margin, y, usableW, rowH, "F");
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.line(margin, y + rowH, margin + usableW, y + rowH);

    pdf.setTextColor(15, 23, 42);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(fontSizeCell);

    let x = margin;
    pdf.text(String(idx + 1), x + snW / 2, y + 12, { align: "center" });
    x += snW;

    pdf.setFont("helvetica", "bold");
    const clippedName =
      row.student.name.length > 26
        ? `${row.student.name.slice(0, 25)}…`
        : row.student.name;
    pdf.text(clippedName, x + 4, y + 12);
    x += nameW;

    pdf.setFont("helvetica", "normal");
    if (trackW > 0) {
      pdf.text(row.student.track || "General", x + 4, y + 12);
      x += trackW;
    }

    subjects.forEach((s) => {
      const cell = row.cells[s.id];
      const txt = !cell?.enrolled ? "—" : cell.hasScore ? cell.displayValue : "·";
      if (!cell?.enrolled) {
        pdf.setTextColor(148, 163, 184);
      } else {
        pdf.setTextColor(15, 23, 42);
      }
      pdf.text(txt, x + subjColW / 2, y + 12, {
        align: "center",
        maxWidth: subjColW - 2,
      });
      x += subjColW;
    });

    pdf.setTextColor(15, 23, 42);
    pdf.setFont("helvetica", "bold");
    pdf.text(
      row.gradedSubjectsCount > 0 ? String(row.totalScore) : "—",
      x + summaryColW / 2,
      y + 12,
      { align: "center" },
    );
    x += summaryColW;
    pdf.text(row.displayAverage, x + summaryColW / 2, y + 12, {
      align: "center",
    });
    x += summaryColW;
    pdf.text(row.overallGrade, x + summaryColW / 2, y + 12, {
      align: "center",
    });
    x += summaryColW;
    if (showRanking) {
      pdf.text(
        row.position ? formatOrdinal(row.position) : "—",
        x + summaryColW / 2,
        y + 12,
        { align: "center" },
      );
    }

    y += rowH;
  });

  // Subject Class Stats Footer (High / Low / Avg) for numeric modes
  if (mode === "numeric_components" || mode === "out_of_20_weighted") {
    if (y + 52 > pageH - margin) {
      pdf.addPage(format, "landscape");
      pageNum += 1;
      y = drawHeader(pageNum);
    }
    const statRows: Array<{ label: string; key: "highest" | "lowest" | "average" }> = [
      { label: "Class Highest", key: "highest" },
      { label: "Class Lowest", key: "lowest" },
      { label: "Class Average", key: "average" },
    ];
    statRows.forEach((sr) => {
      pdf.setFillColor(240, 247, 253);
      pdf.rect(margin, y, usableW, 16, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(fontSizeCell);
      pdf.setTextColor(0, 120, 212);
      pdf.text(sr.label, margin + snW + 4, y + 11);

      let x = margin + snW + nameW + trackW;
      subjects.forEach((s) => {
        const st = subjectStats[s.id];
        pdf.text(
          st && st.gradedCount > 0 ? String(st[sr.key]) : "—",
          x + subjColW / 2,
          y + 11,
          { align: "center" },
        );
        x += subjColW;
      });
      y += 16;
    });
  }

  const safeClass = `${className}_${armName}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  pdf.save(`Broadsheet_${safeClass}_${paperSize.toUpperCase()}.pdf`);
};

export const exportBroadsheetToCsv = (params: {
  className: string;
  armName: string;
  sessionName: string;
  termName: string;
  subjects: BasicClassSubject[];
  rows: FlexibleBroadsheetRow[];
  showRanking: boolean;
}): void => {
  const {
    className,
    armName,
    sessionName,
    termName,
    subjects,
    rows,
    showRanking,
  } = params;

  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const headers = [
    "S/N",
    "Student Name",
    "Admission No",
    "Track",
    ...subjects.map((s) => s.name),
    "Total",
    "Average / Standing",
    "Overall Grade",
    ...(showRanking ? ["Arm Position", "Class Position"] : []),
  ];

  const lines = [headers.map(esc).join(",")];
  rows.forEach((row, idx) => {
    const line = [
      idx + 1,
      row.student.name,
      row.student.admissionNo || "",
      row.student.track || "General",
      ...subjects.map((s) => {
        const c = row.cells[s.id];
        if (!c?.enrolled) return "N/A";
        return c.hasScore ? c.displayValue : "";
      }),
      row.gradedSubjectsCount > 0 ? row.totalScore : "",
      row.displayAverage,
      row.overallGrade,
      ...(showRanking
        ? [
            row.position ? formatOrdinal(row.position) : "",
            row.classPosition ? formatOrdinal(row.classPosition) : "",
          ]
        : []),
    ];
    lines.push(line.map(esc).join(","));
  });

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Broadsheet_${className}_${armName}_${sessionName}_${termName}`
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .concat(".csv");
  a.click();
  URL.revokeObjectURL(url);
};
