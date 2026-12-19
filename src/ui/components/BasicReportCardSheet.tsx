import React from "react";
import type {
  BasicAssessmentComponent,
  BasicClassSubject,
  BasicEducationConfig,
  BasicGradingMode,
  BasicReportCardConfig,
  BasicRubricLevel,
} from "../../types";
import type {
  AnnualCumulativeStudentRow,
  FlexibleBroadsheetRow,
  FlexibleSubjectStats,
} from "../../lib/basicGradingEngine";
import {
  DEFAULT_PSYCHOMOTOR_TRAITS,
  getGradingModeMeta,
} from "../../lib/basicGradingEngine";
import { formatOrdinal } from "../../data/basicEducationPresets";

export interface BasicReportCardSheetProps {
  row: FlexibleBroadsheetRow;
  subjects: BasicClassSubject[];
  subjectStats: Record<string, FlexibleSubjectStats>;
  config: BasicEducationConfig;
  rcConfig: BasicReportCardConfig;
  mode: BasicGradingMode;
  components: BasicAssessmentComponent[];
  rubricLevels: BasicRubricLevel[];
  sessionName: string;
  termName: string;
  className: string;
  armName: string;
  formTeacherName?: string;
  totalStudentsInArm: number;
  armOverallAverage?: number;
  annualSummary?: AnnualCumulativeStudentRow;
  annualTerms?: Array<{ id: string; name: string }>;
  verificationCode?: string;
  verificationUrl?: string;
  isPublished?: boolean;
  sheetRef?: React.Ref<HTMLDivElement>;
}

export const BasicReportCardSheet: React.FC<BasicReportCardSheetProps> = ({
  row,
  subjects,
  subjectStats,
  config,
  rcConfig,
  mode,
  components,
  rubricLevels,
  sessionName,
  termName,
  className,
  armName,
  formTeacherName,
  totalStudentsInArm,
  armOverallAverage,
  annualSummary,
  annualTerms = [],
  isPublished,
  sheetRef,
}) => {
  const modeMeta = getGradingModeMeta(mode);
  const theme = rcConfig.themeColor || "#0078d4";
  const textCol = rcConfig.textColor || "#0f172a";

  // Independently toggleable modular sections
  const showRank =
    modeMeta.supportsRanking &&
    rcConfig.showClassPosition !== false &&
    row.position !== null;
  const showSubjPos =
    modeMeta.supportsRanking && rcConfig.showSubjectPosition !== false;
  const showStats =
    modeMeta.supportsNumericStats && rcConfig.showClassStats !== false;
  const showPhoto = rcConfig.showStudentPhoto !== false;
  const showAttendance = rcConfig.showAttendanceSummary !== false;
  const showAffective =
    rcConfig.showAffectiveDomains !== false &&
    (rcConfig.affectiveTraits || []).length > 0;
  const psychomotorList =
    rcConfig.psychomotorTraits?.length
      ? rcConfig.psychomotorTraits
      : DEFAULT_PSYCHOMOTOR_TRAITS;
  const showPsychomotor =
    rcConfig.showPsychomotorDomains !== false && psychomotorList.length > 0;
  const showGradingKey = rcConfig.showGradingKey !== false;
  const showNextTermAndFees =
    rcConfig.showNextTermAndFees !== false &&
    Boolean(rcConfig.nextTermResumptionDate || rcConfig.nextTermFeesSummary);
  const showSubjectRemarks = rcConfig.showSubjectRemarks !== false;
  const showSignatures = rcConfig.showSignaturesAndStamp !== false;

  const enrolledSubjects = subjects.filter((s) => row.cells[s.id]?.enrolled);
  // Clean A4 pagination: split cleanly to 2 A4 pages when 14+ subjects so nothing clips or overlaps!
  const isMultiPage = enrolledSubjects.length >= 14;
  const isCompactRows = enrolledSubjects.length >= 10 && !isMultiPage;

  const isRoyal = rcConfig.layout === "royal";
  const isModern = rcConfig.layout === "modern";
  const isMinimal = rcConfig.layout === "minimal";
  const isElegant = rcConfig.layout === "elegant";

  const rec = row.record;
  const daysOpened = rec?.daysOpened;
  const daysPresent = rec?.daysPresent;
  const daysAbsent =
    typeof daysOpened === "number" && typeof daysPresent === "number"
      ? Math.max(0, daysOpened - daysPresent)
      : null;
  const attPct =
    daysOpened && daysOpened > 0 && typeof daysPresent === "number"
      ? Math.round((daysPresent / daysOpened) * 100)
      : null;

  const pageShellStyle: React.CSSProperties = {
    color: textCol,
    border: isRoyal
      ? `6px double ${theme}`
      : isMinimal
        ? "1px solid #cbd5e1"
        : `3px solid ${theme}`,
    fontFamily: isElegant
      ? "Georgia, 'Times New Roman', serif"
      : "'Inter', system-ui, sans-serif",
  };

  const renderWatermark = () =>
    isPublished === false ? (
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10 opacity-10 select-none">
        <span className="text-7xl font-black uppercase tracking-widest -rotate-45 text-rose-700 border-8 border-rose-700 px-8 py-4">
          UNPUBLISHED DRAFT
        </span>
      </div>
    ) : null;

  const renderHeader = () => (
    <div
      className={isCompactRows ? "px-6 py-3.5" : "px-7 py-4.5"}
      style={{
        backgroundColor: isModern || isRoyal ? theme : "#ffffff",
        color: isModern || isRoyal ? "#ffffff" : textCol,
        borderBottom: isModern || isRoyal ? "none" : `2px solid ${theme}`,
      }}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="w-15 h-15 shrink-0 flex items-center justify-center rounded-xl bg-white/95 border border-slate-200 overflow-hidden">
          {rcConfig.logoUrl ? (
            <img
              src={rcConfig.logoUrl}
              alt="School Crest"
              className="w-full h-full object-contain p-1"
              crossOrigin="anonymous"
            />
          ) : (
            <span className="text-lg font-black" style={{ color: theme }}>
              {(rcConfig.schoolName || "SC").slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>

        <div className="flex-1 text-center">
          <h1 className="text-lg font-black uppercase tracking-wide leading-tight">
            {rcConfig.schoolName || "Basic Education School"}
          </h1>
          {rcConfig.schoolMotto && (
            <p className="text-[10.5px] italic opacity-85 mt-0.5">
              &ldquo;{rcConfig.schoolMotto}&rdquo;
            </p>
          )}
          {rcConfig.schoolAddress && (
            <p className="text-[9.5px] opacity-80 mt-0.5">
              {rcConfig.schoolAddress}
            </p>
          )}
          <div
            className="inline-block mt-1.5 px-3 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider"
            style={{
              backgroundColor:
                isModern || isRoyal ? "rgba(255,255,255,0.2)" : `${theme}18`,
              color: isModern || isRoyal ? "#ffffff" : theme,
            }}
          >
            {rcConfig.reportTitle || "TERMLY ACADEMIC REPORT CARD"}
          </div>
        </div>

        <div className="w-15 shrink-0" />
      </div>
    </div>
  );

  const renderBioStrip = () => (
    <div className={isCompactRows ? "px-6 pt-3 pb-2" : "px-7 pt-3.5 pb-2.5"}>
      <div className="flex items-stretch gap-3 border border-slate-200 rounded-xl p-2.5 bg-slate-50/70">
        {showPhoto && row.student.passportPhotoUrl && (
          <div className="w-16 h-20 rounded-lg overflow-hidden border border-slate-300 bg-white shrink-0">
            <img
              src={row.student.passportPhotoUrl}
              alt={row.student.name}
              className="w-full h-full object-cover"
              crossOrigin="anonymous"
            />
          </div>
        )}
        <div className="flex-1 grid grid-cols-4 gap-x-2.5 gap-y-1.5 text-[10.5px]">
          <div className="col-span-2">
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              Student Name
            </span>
            <strong className="text-xs font-extrabold text-slate-900">
              {row.student.name}
            </strong>
          </div>
          <div>
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              Admission No.
            </span>
            <strong className="font-bold text-slate-900">
              {row.student.admissionNo || "—"}
            </strong>
          </div>
          <div>
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              Class / Arm
            </span>
            <strong className="font-bold text-slate-900">
              {className} {armName}
              {row.student.track ? ` · ${row.student.track}` : ""}
            </strong>
          </div>
          <div>
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              Session &amp; Term
            </span>
            <strong className="font-bold text-slate-800">
              {sessionName} ({termName})
            </strong>
          </div>
          <div>
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              Gender / Subjects
            </span>
            <strong className="font-bold text-slate-800">
              {row.student.gender || "—"} · {enrolledSubjects.length} offered
            </strong>
          </div>
          <div>
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              Overall Standing
            </span>
            <strong className="font-extrabold" style={{ color: theme }}>
              {row.displayAverage}
              {row.overallGrade !== "—" && mode === "numeric_components"
                ? ` (${row.overallGrade})`
                : ""}
            </strong>
            {typeof armOverallAverage === "number" && armOverallAverage > 0 && (
              <span className="block text-[8px] text-slate-500">
                Arm Avg: {armOverallAverage.toFixed(1)}%
              </span>
            )}
          </div>
          <div>
            <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
              {showRank ? "Position" : "Status"}
            </span>
            <strong className="font-extrabold text-slate-900">
              {showRank && row.position
                ? `${formatOrdinal(row.position)} of ${totalStudentsInArm}`
                : row.overallRemark}
            </strong>
            {showRank && row.classPosition && row.classTotalStudents && (
              <span className="block text-[8px] text-slate-500">
                Class: {formatOrdinal(row.classPosition)} of{" "}
                {row.classTotalStudents}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const cellPad = isCompactRows ? "py-1 px-1.5" : "py-1.5 px-1.5";
  const tableText = isCompactRows ? "text-[9.5px]" : "text-[10.5px]";

  const renderAcademicTable = () => (
    <div className={isCompactRows ? "px-6 py-1.5" : "px-7 py-2"}>
      <table className={`w-full border-collapse ${tableText}`}>
        <thead>
          <tr
            style={{
              backgroundColor: `${theme}14`,
              borderTop: `2px solid ${theme}`,
              borderBottom: `1.5px solid ${theme}`,
            }}
          >
            <th className="text-left py-1.5 px-2 font-extrabold">
              Subject / Learning Area
            </th>
            {mode === "numeric_components" && (
              <>
                {components.map((c) => (
                  <th key={c.id} className="text-center py-1.5 px-1 font-bold">
                    {c.label}
                    <span className="block text-[8px] opacity-70">
                      /{c.maxScore}
                    </span>
                  </th>
                ))}
                <th className="text-center py-1.5 px-1 font-extrabold">Total</th>
                <th className="text-center py-1.5 px-1 font-extrabold">Grade</th>
              </>
            )}

            {mode === "out_of_20_weighted" && (
              <>
                <th className="text-center py-1.5 px-1 font-bold">Score (/20)</th>
                <th className="text-center py-1.5 px-1 font-bold">Coef</th>
                <th className="text-center py-1.5 px-1 font-extrabold">
                  Weighted
                </th>
                <th className="text-center py-1.5 px-1 font-bold">
                  Appreciation
                </th>
              </>
            )}

            {(mode === "rubric_competency" || mode === "standards_based") && (
              <>
                <th className="text-center py-1.5 px-2 font-extrabold">
                  Rating
                </th>
                <th className="text-left py-1.5 px-2 font-bold">
                  Competency Descriptor
                </th>
              </>
            )}

            {mode === "effort_attainment" && (
              <>
                <th className="text-center py-1.5 px-2 font-extrabold">
                  Attainment
                </th>
                <th className="text-center py-1.5 px-2 font-extrabold">
                  Effort
                </th>
              </>
            )}

            {mode === "narrative_milestone" && (
              <>
                <th className="text-center py-1.5 px-2 font-extrabold w-24">
                  Milestone
                </th>
                <th className="text-left py-1.5 px-2 font-bold">
                  Teacher Narrative Observation
                </th>
              </>
            )}

            {showSubjPos && (
              <th className="text-center py-1.5 px-1 font-bold text-slate-600">
                Pos
              </th>
            )}

            {showStats && (
              <>
                <th className="text-center py-1.5 px-1 font-bold text-slate-600">
                  High
                </th>
                <th className="text-center py-1.5 px-1 font-bold text-slate-600">
                  Low
                </th>
                <th className="text-center py-1.5 px-1 font-bold text-slate-600">
                  Avg
                </th>
              </>
            )}

            {showSubjectRemarks &&
              mode !== "narrative_milestone" &&
              mode !== "rubric_competency" &&
              mode !== "standards_based" && (
                <th className="text-left py-1.5 px-2 font-bold">Remark</th>
              )}
          </tr>
        </thead>
        <tbody>
          {enrolledSubjects.length === 0 ? (
            <tr>
              <td colSpan={14} className="text-center py-6 text-slate-400">
                No subjects enrolled for this student.
              </td>
            </tr>
          ) : (
            enrolledSubjects.map((subj, idx) => {
              const cell = row.cells[subj.id];
              const st = subjectStats[subj.id];
              const displayedRemark =
                cell?.subjectRemark?.trim() || cell?.remark || "—";

              return (
                <tr
                  key={subj.id}
                  className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}
                  style={{ borderBottom: "1px solid #e2e8f0" }}
                >
                  <td
                    className={`${isCompactRows ? "py-1 px-2" : "py-1.5 px-2"} font-semibold text-slate-900`}
                  >
                    {subj.name}
                    {subj.isElective && (
                      <span className="ml-1 text-[7.5px] uppercase font-bold text-slate-400">
                        (Elective)
                      </span>
                    )}
                  </td>

                  {mode === "numeric_components" && (
                    <>
                      {components.map((c) => (
                        <td
                          key={c.id}
                          className={`text-center ${cellPad} tabular-nums text-slate-700`}
                        >
                          {cell?.componentValues?.[c.id] !== undefined
                            ? cell.componentValues[c.id]
                            : "—"}
                        </td>
                      ))}
                      <td
                        className={`text-center ${cellPad} font-extrabold tabular-nums`}
                      >
                        {cell?.hasScore ? cell.total : "—"}
                      </td>
                      <td
                        className={`text-center ${cellPad} font-extrabold`}
                        style={{ color: theme }}
                      >
                        {cell?.grade || "—"}
                      </td>
                    </>
                  )}

                  {mode === "out_of_20_weighted" && (
                    <>
                      <td
                        className={`text-center ${cellPad} font-bold tabular-nums`}
                      >
                        {cell?.hasScore && cell.scoreOutOf20 !== undefined
                          ? cell.scoreOutOf20.toFixed(1)
                          : "—"}
                      </td>
                      <td className={`text-center ${cellPad} tabular-nums`}>
                        {cell?.coefficient ?? 1}
                      </td>
                      <td
                        className={`text-center ${cellPad} font-extrabold tabular-nums`}
                      >
                        {cell?.weightedPoints !== undefined
                          ? cell.weightedPoints.toFixed(1)
                          : "—"}
                      </td>
                      <td className={`text-center ${cellPad} font-semibold`}>
                        {cell?.grade || "—"}
                      </td>
                    </>
                  )}

                  {(mode === "rubric_competency" ||
                    mode === "standards_based") && (
                    <>
                      <td className={`text-center ${cellPad} font-extrabold`}>
                        <span
                          className="inline-block px-2 py-0.5 rounded font-black text-white text-[9.5px]"
                          style={{
                            backgroundColor: cell?.badgeColor || theme,
                          }}
                        >
                          {cell?.displayValue || "—"}
                        </span>
                      </td>
                      <td className={`${cellPad} text-slate-700`}>
                        {cell?.subjectRemark?.trim() || cell?.remark || "—"}
                      </td>
                    </>
                  )}

                  {mode === "effort_attainment" && (
                    <>
                      <td
                        className={`text-center ${cellPad} font-extrabold`}
                        style={{ color: theme }}
                      >
                        {cell?.entry?.attainmentGrade || "—"}
                      </td>
                      <td
                        className={`text-center ${cellPad} font-bold text-slate-700`}
                      >
                        {cell?.entry?.effortGrade || "—"}
                      </td>
                    </>
                  )}

                  {mode === "narrative_milestone" && (
                    <>
                      <td className={`text-center ${cellPad} font-bold`}>
                        <span
                          className="inline-block px-2 py-0.5 rounded text-white text-[9px] font-bold"
                          style={{
                            backgroundColor: cell?.badgeColor || theme,
                          }}
                        >
                          {cell?.displayValue || "Observed"}
                        </span>
                      </td>
                      <td className={`${cellPad} text-slate-700 leading-snug`}>
                        {cell?.entry?.narrativeComment ||
                          cell?.subjectRemark ||
                          cell?.remark ||
                          "—"}
                      </td>
                    </>
                  )}

                  {showSubjPos && (
                    <td
                      className={`text-center ${cellPad} tabular-nums font-bold text-slate-700`}
                    >
                      {cell?.subjectPosition
                        ? formatOrdinal(cell.subjectPosition)
                        : "—"}
                    </td>
                  )}

                  {showStats && (
                    <>
                      <td
                        className={`text-center ${cellPad} tabular-nums text-slate-500`}
                      >
                        {st?.gradedCount ? st.highest : "—"}
                      </td>
                      <td
                        className={`text-center ${cellPad} tabular-nums text-slate-500`}
                      >
                        {st?.gradedCount ? st.lowest : "—"}
                      </td>
                      <td
                        className={`text-center ${cellPad} tabular-nums text-slate-600 font-semibold`}
                      >
                        {st?.gradedCount ? st.average : "—"}
                      </td>
                    </>
                  )}

                  {showSubjectRemarks &&
                    mode !== "narrative_milestone" &&
                    mode !== "rubric_competency" &&
                    mode !== "standards_based" && (
                      <td className={`${cellPad} text-slate-600`}>
                        {displayedRemark}
                      </td>
                    )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  const renderAnnualSummaryBand = () => {
    if (!annualSummary || annualTerms.length === 0) return null;
    return (
      <div className="px-7 py-2">
        <div
          className="rounded-xl border p-2.5 text-[10px]"
          style={{
            borderColor: `${theme}55`,
            backgroundColor: `${theme}08`,
          }}
        >
          <div className="flex items-center justify-between mb-1.5">
            <h4
              className="font-extrabold uppercase tracking-wider text-[9.5px]"
              style={{ color: theme }}
            >
              Cumulative Annual Summary ({sessionName})
            </h4>
            <span
              className="px-2 py-0.5 rounded font-extrabold text-[9.5px] text-white"
              style={{
                backgroundColor:
                  annualSummary.suggestedDecision === "promoted"
                    ? "#059669"
                    : annualSummary.suggestedDecision ===
                        "administratively_promoted"
                      ? theme
                      : "#d97706",
              }}
            >
              Decision: {annualSummary.decisionLabel}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2 text-center tabular-nums">
            {annualTerms.slice(0, 3).map((t) => {
              const val = annualSummary.termAverages[t.id];
              return (
                <div
                  key={t.id}
                  className="bg-white rounded-lg border border-slate-200 py-1 px-2"
                >
                  <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
                    {t.name}
                  </span>
                  <strong className="text-xs font-extrabold text-slate-900">
                    {val !== null && val !== undefined
                      ? `${val.toFixed(1)}%`
                      : "—"}
                  </strong>
                </div>
              );
            })}
            <div className="bg-white rounded-lg border border-slate-200 py-1 px-2">
              <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
                Annual Avg
              </span>
              <strong
                className="text-xs font-extrabold"
                style={{ color: theme }}
              >
                {annualSummary.annualAverage !== null
                  ? `${annualSummary.annualAverage.toFixed(1)}%`
                  : "—"}
              </strong>
            </div>
            <div className="bg-white rounded-lg border border-slate-200 py-1 px-2">
              <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
                Annual Grade
              </span>
              <strong className="text-xs font-extrabold text-slate-900">
                {annualSummary.annualGrade}
              </strong>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const lowerBlocksCount =
    (showAttendance ? 1 : 0) +
    (showAffective ? 1 : 0) +
    (showPsychomotor ? 1 : 0) +
    (showGradingKey ? 1 : 0);

  const lowerGridCols =
    lowerBlocksCount >= 4
      ? "grid-cols-4"
      : lowerBlocksCount === 3
        ? "grid-cols-3"
        : lowerBlocksCount === 2
          ? "grid-cols-2"
          : "grid-cols-1";

  const renderLowerBlocksAndRemarks = () => (
    <>
      {lowerBlocksCount > 0 && (
        <div
          className={`${isCompactRows ? "px-6 py-1.5" : "px-7 py-2"} grid ${lowerGridCols} gap-2.5 text-[9.5px]`}
        >
          {showAttendance && (
            <div className="border border-slate-200 rounded-xl p-2 bg-slate-50/50">
              <h4
                className="font-extrabold uppercase tracking-wider text-[9px] mb-1"
                style={{ color: theme }}
              >
                Attendance
              </h4>
              <div className="space-y-0.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Days Opened:</span>
                  <strong>{daysOpened ?? "—"}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Days Present:</span>
                  <strong>{daysPresent ?? "—"}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Days Absent:</span>
                  <strong>{daysAbsent !== null ? daysAbsent : "—"}</strong>
                </div>
                <div className="flex justify-between pt-0.5 border-t border-slate-200">
                  <span className="text-slate-500">Rate:</span>
                  <strong style={{ color: theme }}>
                    {attPct !== null ? `${attPct}%` : "—"}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {showAffective && (
            <div className="border border-slate-200 rounded-xl p-2 bg-slate-50/50">
              <h4
                className="font-extrabold uppercase tracking-wider text-[9px] mb-1"
                style={{ color: theme }}
              >
                Affective (1–5)
              </h4>
              <div className="space-y-0.5">
                {(rcConfig.affectiveTraits || []).slice(0, 6).map((trait) => (
                  <div key={trait} className="flex justify-between gap-1">
                    <span className="text-slate-600 truncate">{trait}</span>
                    <strong className="tabular-nums shrink-0">
                      {rec?.affectiveRatings?.[trait]
                        ? `${rec.affectiveRatings[trait]}/5`
                        : "—"}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showPsychomotor && (
            <div className="border border-slate-200 rounded-xl p-2 bg-slate-50/50">
              <h4
                className="font-extrabold uppercase tracking-wider text-[9px] mb-1"
                style={{ color: theme }}
              >
                Psychomotor (1–5)
              </h4>
              <div className="space-y-0.5">
                {psychomotorList.slice(0, 6).map((trait) => (
                  <div key={trait} className="flex justify-between gap-1">
                    <span className="text-slate-600 truncate">{trait}</span>
                    <strong className="tabular-nums shrink-0">
                      {rec?.psychomotorRatings?.[trait]
                        ? `${rec.psychomotorRatings[trait]}/5`
                        : "—"}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showGradingKey && (
            <div className="border border-slate-200 rounded-xl p-2 bg-slate-50/50">
              <h4
                className="font-extrabold uppercase tracking-wider text-[9px] mb-1"
                style={{ color: theme }}
              >
                Grading Key
              </h4>
              {mode === "rubric_competency" ||
              mode === "standards_based" ||
              mode === "narrative_milestone" ? (
                <div className="space-y-0.5">
                  {rubricLevels.slice(0, 6).map((rl) => (
                    <div key={rl.code} className="flex justify-between gap-1">
                      <strong style={{ color: rl.color || theme }}>
                        {rl.code}
                      </strong>
                      <span className="text-slate-600 truncate">{rl.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                  {(config.gradingScale || []).slice(0, 8).map((g) => (
                    <div key={g.grade} className="flex justify-between">
                      <strong style={{ color: theme }}>{g.grade}</strong>
                      <span className="text-slate-600 tabular-nums">
                        {g.minScore}–{g.maxScore}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Next Term Resumption & Fees Summary */}
      {showNextTermAndFees && (
        <div
          className={`${isCompactRows ? "px-6 py-1" : "px-7 py-1.5"} text-[10px]`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 rounded-xl px-3 py-1.5 bg-slate-50/70">
            {rcConfig.nextTermResumptionDate && (
              <div>
                <span className="text-[8.5px] font-bold uppercase text-slate-500 mr-1.5">
                  Next Term Resumes:
                </span>
                <strong className="text-slate-900">
                  {rcConfig.nextTermResumptionDate}
                </strong>
              </div>
            )}
            {rcConfig.nextTermFeesSummary && (
              <div>
                <span className="text-[8.5px] font-bold uppercase text-slate-500 mr-1.5">
                  Next Term Fees:
                </span>
                <strong className="text-slate-900">
                  {rcConfig.nextTermFeesSummary}
                </strong>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Form Teacher & Principal Remarks */}
      <div
        className={`${isCompactRows ? "px-6 py-1.5 space-y-1.5" : "px-7 py-2 space-y-2"} text-[10px]`}
      >
        <div className="border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
            Class / Form Teacher&apos;s Remark
          </span>
          <p className="text-slate-800 mt-0.5 min-h-[14px]">
            {rec?.teacherRemark?.trim() || "—"}
          </p>
        </div>
        <div className="border border-slate-200 rounded-xl px-3 py-1.5">
          <span className="text-[8.5px] font-bold uppercase text-slate-500 block">
            Principal / Head of School&apos;s Remark
          </span>
          <p className="text-slate-800 mt-0.5 min-h-[14px]">
            {rec?.principalRemark?.trim() || "—"}
          </p>
        </div>
      </div>
    </>
  );

  const renderSignaturesFooter = (pageIndicator?: string) => (
    <div className="px-7 pb-4 pt-2.5 border-t border-slate-200 flex items-end justify-between gap-4">
      {showSignatures ? (
        <>
          <div className="text-[9.5px]">
            <div className="h-9 flex items-end mb-1">
              {rcConfig.formTeacherSignatureUrl ? (
                <img
                  src={rcConfig.formTeacherSignatureUrl}
                  alt="Form Teacher Signature"
                  className="max-h-9 object-contain"
                  crossOrigin="anonymous"
                />
              ) : (
                <span className="text-slate-400 italic text-[9px]">
                  Form Teacher Sign
                </span>
              )}
            </div>
            <div className="border-t border-slate-400 pt-1 min-w-[130px]">
              <strong className="block text-slate-900">
                {formTeacherName || "Class / Form Teacher"}
              </strong>
              <span className="text-[8.5px] text-slate-500">Form Teacher</span>
            </div>
          </div>

          {rcConfig.authorizedSealUrl && (
            <div className="w-14 h-14 flex items-center justify-center shrink-0">
              <img
                src={rcConfig.authorizedSealUrl}
                alt="Official School Seal"
                className="max-w-full max-h-full object-contain opacity-90"
                crossOrigin="anonymous"
              />
            </div>
          )}

          <div className="text-[9.5px]">
            <div className="h-9 flex items-end mb-1">
              {rcConfig.principalSignatureUrl ? (
                <img
                  src={rcConfig.principalSignatureUrl}
                  alt="Principal Signature"
                  className="max-h-9 object-contain"
                  crossOrigin="anonymous"
                />
              ) : (
                <span className="text-slate-400 italic text-[9px]">
                  Principal Sign
                </span>
              )}
            </div>
            <div className="border-t border-slate-400 pt-1 min-w-[140px]">
              <strong className="block text-slate-900">
                {rcConfig.principalName || "Principal / Head of School"}
              </strong>
              <span className="text-[8.5px] text-slate-500">
                Approved Academic Report
              </span>
            </div>
          </div>
        </>
      ) : (
        <div />
      )}

      <div className="text-right text-[9px] text-slate-500 shrink-0">
        <p className="font-bold text-slate-700">
          Issued: {new Date().toLocaleDateString()}
        </p>
        {pageIndicator && (
          <p className="text-[8.5px] font-bold text-slate-600 mt-0.5">
            {pageIndicator}
          </p>
        )}
      </div>
    </div>
  );

  // Clean 2-Page A4 Pagination when student takes 14–18+ subjects so NOTHING ever clips!
  if (isMultiPage) {
    return (
      <div ref={sheetRef} className="space-y-6">
        {/* PAGE 1: Header + Bio + Full Academic Performance Table */}
        <div
          data-rc-page="true"
          className="bg-white text-slate-900 w-[794px] min-h-[1122px] mx-auto shadow-lg overflow-hidden relative flex flex-col justify-between"
          style={pageShellStyle}
        >
          <div>
            {renderWatermark()}
            {renderHeader()}
            {renderBioStrip()}
            {renderAcademicTable()}
          </div>
          <div className="px-7 py-3 border-t border-slate-200 flex items-center justify-between text-[9px] text-slate-500">
            <span>
              {rcConfig.schoolName || "Academic Report"} · {row.student.name} (
              {className} {armName})
            </span>
            <strong className="text-slate-700">
              Continued on Page 2 · Page 1 of 2
            </strong>
          </div>
        </div>

        {/* PAGE 2: Continuation Banner + Annual Summary + Attendance + Affective/Psychomotor + Remarks + Signatures & QR */}
        <div
          data-rc-page="true"
          className="bg-white text-slate-900 w-[794px] min-h-[1122px] mx-auto shadow-lg overflow-hidden relative flex flex-col justify-between"
          style={pageShellStyle}
        >
          <div>
            {renderWatermark()}
            <div
              className="px-7 py-3.5 flex items-center justify-between"
              style={{
                backgroundColor: `${theme}14`,
                borderBottom: `2px solid ${theme}`,
              }}
            >
              <div>
                <h2 className="text-sm font-black uppercase text-slate-900">
                  {rcConfig.schoolName || "Basic Education School"}
                </h2>
                <p className="text-[10px] font-semibold text-slate-600">
                  {row.student.name} ({row.student.admissionNo || "—"}) ·{" "}
                  {className} {armName} · {sessionName} ({termName})
                </p>
              </div>
            </div>
            <div className="pt-2">
              {renderAnnualSummaryBand()}
              {renderLowerBlocksAndRemarks()}
            </div>
          </div>
          {renderSignaturesFooter("Page 2 of 2")}
        </div>
      </div>
    );
  }

  // Single Crisp A4 Page (<= 13 subjects)
  return (
    <div ref={sheetRef}>
      <div
        data-rc-page="true"
        className="bg-white text-slate-900 w-[794px] min-h-[1122px] mx-auto shadow-lg overflow-hidden relative flex flex-col justify-between"
        style={pageShellStyle}
      >
        <div>
          {renderWatermark()}
          {renderHeader()}
          {renderBioStrip()}
          {renderAcademicTable()}
          {renderAnnualSummaryBand()}
          {renderLowerBlocksAndRemarks()}
        </div>
        {renderSignaturesFooter()}
      </div>
    </div>
  );
};

export default BasicReportCardSheet;
