import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import type {
  HigherCourseRegistrationDoc,
  HigherDepartment,
  HigherEducationConfig,
  HigherFaculty,
  HigherProgram,
  HigherSemesterResultDoc,
  HigherStudentRecord,
} from "../../types";
import type {
  StudentClearanceSummary,
} from "../../lib/higherGradingEngine";
import {
  buildHigherVerificationUrl,
  computeHigherStudentHistoryAndTranscript,
  formatHigherGpa,
  generateHigherVerificationCode,
} from "../../lib/higherGradingEngine";
import { saveHigherVerificationRecord } from "../../lib/higherResultsStore";

const useQrDataUrl = (text: string) => {
  const [url, setUrl] = useState<string>("");
  useEffect(() => {
    if (!text) return;
    let active = true;
    QRCode.toDataURL(text, { width: 112, margin: 1 })
      .then((res) => {
        if (active) setUrl(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [text]);
  return url;
};

interface SharedDocumentContext {
  config: HigherEducationConfig;
  institutionName: string;
  orgOwnerId: string;
  student: HigherStudentRecord;
  faculty?: HigherFaculty;
  department?: HigherDepartment;
  program?: HigherProgram;
}

// =========================================================================
// 1. PRINTABLE COURSE REGISTRATION FORM
// =========================================================================

export const HigherCourseRegistrationSheet: React.FC<
  SharedDocumentContext & {
    registration: HigherCourseRegistrationDoc;
  }
> = ({
  config,
  institutionName,
  orgOwnerId,
  student,
  faculty,
  department,
  program,
  registration,
}) => {
  const theme = config.branding?.themeColor || "#0078d4";
  const verifyCode = generateHigherVerificationCode(
    orgOwnerId,
    "course_form",
    `${student.id}_${registration.sessionId}_${registration.periodId}`,
  );
  const verifyUrl = buildHigherVerificationUrl({
    orgOwnerId,
    code: verifyCode,
    docType: "course_form",
  });
  const qrUrl = useQrDataUrl(verifyUrl);

  return (
    <div
      data-he-page="true"
      className="bg-white text-slate-900 border border-slate-200 rounded-xl p-8 max-w-[820px] mx-auto shadow-xs font-body"
    >
      {/* Header */}
      <div
        className="flex items-start justify-between gap-4 pb-5 border-b-2"
        style={{ borderColor: theme }}
      >
        <div className="flex items-center gap-4">
          {config.branding?.logoUrl && (
            <img
              src={config.branding.logoUrl}
              alt={institutionName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 object-contain rounded-lg border border-slate-200 p-1"
            />
          )}
          <div>
            <h2
              className="text-xl font-extrabold font-heading tracking-tight"
              style={{ color: theme }}
            >
              {institutionName}
            </h2>
            {config.branding?.motto && (
              <p className="text-xs italic text-slate-500">
                {config.branding.motto}
              </p>
            )}
            <p className="text-xs font-bold uppercase tracking-wider text-slate-700 mt-1">
              Official Semester Course Registration Form
            </p>
          </div>
        </div>
        {qrUrl && (
          <div className="text-center shrink-0">
            <img
              src={qrUrl}
              alt="Verification QR"
              className="w-20 h-20 border border-slate-200 rounded-md p-0.5 mx-auto"
            />
            <span className="text-[9px] font-mono text-slate-500 block mt-0.5">
              {verifyCode}
            </span>
          </div>
        )}
      </div>

      {/* Student Metadata */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-4 text-xs border-b border-slate-200">
        <div>
          <span className="text-[10px] text-slate-400 block">Student Name</span>
          <strong className="text-slate-900">{student.name}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.matricLabel}
          </span>
          <strong className="font-mono text-slate-900">
            {student.matricNo}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            Session &amp; {config.labels.periodLabel}
          </span>
          <strong className="text-slate-900">
            {registration.sessionName} · {registration.periodName}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.facultyLabel}
          </span>
          <strong className="text-slate-900">{faculty?.name || "—"}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.departmentLabel}
          </span>
          <strong className="text-slate-900">{department?.name || "—"}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.programLabel} / {config.labels.levelLabel}
          </span>
          <strong className="text-slate-900">
            {program?.degreeAward} {program?.name} ({registration.level})
          </strong>
        </div>
      </div>

      {/* Courses Table */}
      <table className="w-full text-xs mt-5 border-collapse">
        <thead>
          <tr className="bg-slate-100 text-slate-700 border-y border-slate-300">
            <th className="py-2 px-2.5 text-left w-8">#</th>
            <th className="py-2 px-2.5 text-left">Course Code</th>
            <th className="py-2 px-2.5 text-left">Course Title</th>
            <th className="py-2 px-2.5 text-left">Status</th>
            <th className="py-2 px-2.5 text-right">
              {config.labels.creditUnitLabel}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {registration.courses.map((c, idx) => (
            <tr key={`${c.courseId}_${idx}`}>
              <td className="py-2 px-2.5 tabular-nums text-slate-500">
                {idx + 1}
              </td>
              <td className="py-2 px-2.5 font-mono font-bold text-slate-900">
                {c.code}
              </td>
              <td className="py-2 px-2.5 text-slate-800">{c.title}</td>
              <td className="py-2 px-2.5 text-slate-700 capitalize">
                {c.isCarryover ? "Carryover (Core)" : c.category.toUpperCase()}
              </td>
              <td className="py-2 px-2.5 text-right font-bold tabular-nums">
                {c.creditUnits}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 border-y border-slate-300 font-bold">
            <td colSpan={4} className="py-2.5 px-2.5 text-right">
              Total Registered {config.labels.creditUnitLabel} (Allowed:{" "}
              {program?.minCreditsPerPeriod ?? 15}–
              {program?.maxCreditsPerPeriod ?? 24})
            </td>
            <td className="py-2.5 px-2.5 text-right tabular-nums text-sm">
              {registration.totalUnits}
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Approvals */}
      <div className="grid grid-cols-3 gap-6 mt-8 pt-6 border-t border-slate-200 text-xs">
        <div>
          <p className="font-bold text-slate-800">Student Signature &amp; Date</p>
          <div className="h-8 border-b border-slate-400 mt-4" />
          <p className="text-[10px] text-slate-500 mt-1">
            Submitted:{" "}
            {registration.submittedAt
              ? new Date(registration.submittedAt).toLocaleDateString()
              : "Draft"}
          </p>
        </div>
        <div>
          <p className="font-bold text-slate-800">Course Adviser / HOD</p>
          <div className="h-8 border-b border-slate-400 mt-4 flex items-end pb-1 font-semibold text-emerald-700">
            {registration.status === "approved"
              ? `Approved by ${registration.reviewedBy || "Course Adviser"}`
              : "Pending Approval"}
          </div>
          <p className="text-[10px] text-slate-500 mt-1">
            {registration.reviewedAt
              ? new Date(registration.reviewedAt).toLocaleDateString()
              : "Awaiting review"}
          </p>
        </div>
        <div>
          <p className="font-bold text-slate-800">Faculty Officer / Registrar</p>
          <div className="h-8 border-b border-slate-400 mt-4" />
          <p className="text-[10px] text-slate-500 mt-1">
            Official Stamp &amp; Date
          </p>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. PRINTABLE EXAM DOCKET / EXAMINATION CLEARANCE SLIP
// =========================================================================

export const HigherExamDocketSheet: React.FC<
  SharedDocumentContext & {
    registration?: HigherCourseRegistrationDoc;
    clearance: StudentClearanceSummary;
    sessionName: string;
    periodName: string;
  }
> = ({
  config,
  institutionName,
  orgOwnerId,
  student,
  faculty,
  department,
  program,
  registration,
  clearance,
  sessionName,
  periodName,
}) => {
  const theme = config.branding?.themeColor || "#0078d4";
  const verifyCode = generateHigherVerificationCode(
    orgOwnerId,
    "exam_docket",
    `${student.id}_${sessionName}_${periodName}`,
  );
  const verifyUrl = buildHigherVerificationUrl({
    orgOwnerId,
    code: verifyCode,
    docType: "exam_docket",
  });
  const qrUrl = useQrDataUrl(verifyUrl);

  return (
    <div
      data-he-page="true"
      className="bg-white text-slate-900 border border-slate-200 rounded-xl p-8 max-w-[820px] mx-auto shadow-xs font-body"
    >
      <div
        className="flex items-start justify-between gap-4 pb-4 border-b-2"
        style={{ borderColor: theme }}
      >
        <div>
          <h2
            className="text-xl font-extrabold font-heading"
            style={{ color: theme }}
          >
            {institutionName}
          </h2>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-800 mt-0.5">
            Examination Clearance Slip &amp; Admit Docket
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {sessionName} · {periodName}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {student.passportPhotoUrl && (
            <img
              src={student.passportPhotoUrl}
              alt={student.name}
              referrerPolicy="no-referrer"
              className="w-16 h-20 object-cover rounded-md border border-slate-300"
            />
          )}
          {qrUrl && (
            <div className="text-center">
              <img
                src={qrUrl}
                alt="Docket QR"
                className="w-20 h-20 border border-slate-200 rounded-md p-0.5"
              />
              <span className="text-[9px] font-mono text-slate-500 block">
                {verifyCode}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
        <strong className="text-emerald-900">
          BURSARY &amp; ACADEMIC CLEARANCE: CLEARED FOR EXAMINATIONS
        </strong>
        <span className="font-mono font-bold text-emerald-800 tabular-nums">
          Paid: {config.tuitionConfig.currency}{" "}
          {clearance.totalPaid.toLocaleString()} (
          {Math.round(clearance.requiredPercentPaid)}%)
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-4 text-xs border-b border-slate-200">
        <div>
          <span className="text-[10px] text-slate-400 block">Candidate</span>
          <strong>{student.name}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.matricLabel}
          </span>
          <strong className="font-mono">{student.matricNo}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.levelLabel}
          </span>
          <strong>{student.currentLevel}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.facultyLabel}
          </span>
          <strong>{faculty?.name || "—"}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.departmentLabel}
          </span>
          <strong>{department?.name || "—"}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.programLabel}
          </span>
          <strong>
            {program?.degreeAward} {program?.name}
          </strong>
        </div>
      </div>

      <p className="text-xs font-bold text-slate-800 mt-4 mb-2">
        Cleared Examination Courses (Invigilator Sign-Off Table)
      </p>
      <table className="w-full text-xs border-collapse border border-slate-300">
        <thead>
          <tr className="bg-slate-100">
            <th className="py-2 px-2.5 border border-slate-300 text-left">
              Code
            </th>
            <th className="py-2 px-2.5 border border-slate-300 text-left">
              Course Title
            </th>
            <th className="py-2 px-2.5 border border-slate-300 text-center w-14">
              Units
            </th>
            <th className="py-2 px-2.5 border border-slate-300 text-left w-36">
              Invigilator Sign &amp; Date
            </th>
          </tr>
        </thead>
        <tbody>
          {(registration?.courses || []).map((c) => (
            <tr key={c.courseId}>
              <td className="py-2 px-2.5 border border-slate-300 font-mono font-bold">
                {c.code}
              </td>
              <td className="py-2 px-2.5 border border-slate-300">
                {c.title}
                {c.isCarryover ? " (Carryover)" : ""}
              </td>
              <td className="py-2 px-2.5 border border-slate-300 text-center tabular-nums">
                {c.creditUnits}
              </td>
              <td className="py-2 px-2.5 border border-slate-300" />
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate-200 text-[11px] text-slate-500">
        <span>
          Bursary Clearance Verified · Present this slip and valid Student ID at
          every examination hall.
        </span>
        <span className="font-mono font-bold text-slate-700">
          {verifyCode}
        </span>
      </div>
    </div>
  );
};

// =========================================================================
// 3. OFFICIAL ACADEMIC TRANSCRIPT (MULTI-SEMESTER + QR VERIFICATION)
// =========================================================================

export const HigherOfficialTranscriptSheet: React.FC<
  SharedDocumentContext & {
    allResultDocs: HigherSemesterResultDoc[];
    onlySenateApproved?: boolean;
  }
> = ({
  config,
  institutionName,
  orgOwnerId,
  student,
  faculty,
  department,
  program,
  allResultDocs,
  onlySenateApproved = true,
}) => {
  const theme = config.branding?.themeColor || "#0078d4";
  const scale = config.gradingScale;
  const transcript = computeHigherStudentHistoryAndTranscript({
    student,
    program,
    allResultDocs,
    config,
    onlySenateApproved,
  });

  const verifyCode = generateHigherVerificationCode(
    orgOwnerId,
    "transcript",
    student.id,
    "senate",
  );
  const verifyUrl = buildHigherVerificationUrl({
    orgOwnerId,
    code: verifyCode,
    docType: "transcript",
  });
  const qrUrl = useQrDataUrl(verifyUrl);

  useEffect(() => {
    if (!orgOwnerId || transcript.semesters.length === 0) return;
    void saveHigherVerificationRecord({
      code: verifyCode,
      docType: "transcript",
      orgOwnerId,
      institutionName,
      studentId: student.id,
      studentName: student.name,
      matricNo: student.matricNo,
      facultyName: faculty?.name || "",
      departmentName: department?.name || "",
      programName: program?.name || "",
      degreeAward: program?.degreeAward || "",
      sessionLabel:
        transcript.semesters[transcript.semesters.length - 1]?.doc.sessionName ||
        "",
      cgpaLabel: formatHigherGpa(transcript.cgpa, scale),
      honoursClass: transcript.honoursClass,
      standing: transcript.standing,
      totalUnitsEarned: transcript.cumulativeUnitsPassed,
      approvedBy: config.branding?.registrarName || "University Senate / Registrar",
      issuedAt: new Date().toISOString(),
    });
  }, [
    orgOwnerId,
    verifyCode,
    institutionName,
    student.id,
    student.name,
    student.matricNo,
    faculty?.name,
    department?.name,
    program?.name,
    program?.degreeAward,
    transcript.semesters,
    transcript.cgpa,
    transcript.honoursClass,
    transcript.standing,
    transcript.cumulativeUnitsPassed,
    scale,
    config.branding?.registrarName,
  ]);

  return (
    <div
      data-he-page="true"
      className="bg-white text-slate-900 border border-slate-200 rounded-xl p-8 max-w-[850px] mx-auto shadow-xs font-body"
    >
      {/* Header */}
      <div
        className="flex items-start justify-between gap-4 pb-5 border-b-2"
        style={{ borderColor: theme }}
      >
        <div className="flex items-center gap-4">
          {config.branding?.logoUrl && (
            <img
              src={config.branding.logoUrl}
              alt={institutionName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 object-contain rounded-lg border border-slate-200 p-1"
            />
          )}
          <div>
            <h2
              className="text-xl font-extrabold font-heading tracking-tight"
              style={{ color: theme }}
            >
              {institutionName}
            </h2>
            {config.branding?.address && (
              <p className="text-[11px] text-slate-500">
                {config.branding.address}
              </p>
            )}
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900 mt-1">
              Official Academic Transcript
            </p>
          </div>
        </div>
        {qrUrl && (
          <div className="text-center shrink-0">
            <img
              src={qrUrl}
              alt="Transcript QR"
              className="w-20 h-20 border border-slate-200 rounded-md p-0.5 mx-auto"
            />
            <span className="text-[9px] font-mono text-slate-500 block mt-0.5">
              {verifyCode}
            </span>
          </div>
        )}
      </div>

      {/* Student Bio */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-4 text-xs border-b border-slate-200">
        <div>
          <span className="text-[10px] text-slate-400 block">Full Name</span>
          <strong className="text-slate-900">{student.name}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.matricLabel}
          </span>
          <strong className="font-mono text-slate-900">
            {student.matricNo}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.programLabel}
          </span>
          <strong>
            {program?.degreeAward} {program?.name}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.facultyLabel}
          </span>
          <strong>{faculty?.name || "—"}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            {config.labels.departmentLabel}
          </span>
          <strong>{department?.name || "—"}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-400 block">
            Grading Scale
          </span>
          <strong>{scale.name}</strong>
        </div>
      </div>

      {/* Semester-by-Semester History */}
      <div className="space-y-5 mt-5">
        {transcript.semesters.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No Senate-approved semester results recorded yet for this student.
          </p>
        ) : (
          transcript.semesters.map((sem) => (
            <div
              key={sem.doc.id}
              className="border border-slate-200 rounded-lg overflow-hidden"
            >
              <div className="bg-slate-50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 text-xs">
                <strong className="text-slate-900">
                  {sem.doc.sessionName} · {sem.doc.periodName} ({sem.doc.level})
                </strong>
                <div className="flex items-center gap-3 text-[11px] font-semibold tabular-nums text-slate-700">
                  <span>Units: {sem.unitsPassed}/{sem.unitsRegistered}</span>
                  <span>
                    GPA: <strong>{formatHigherGpa(sem.semesterGpa, scale)}</strong>
                  </span>
                  <span>
                    CGPA:{" "}
                    <strong style={{ color: theme }}>
                      {formatHigherGpa(sem.runningCgpa, scale)}
                    </strong>
                  </span>
                </div>
              </div>
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 px-3 text-left">Code</th>
                    <th className="py-1.5 px-3 text-left">Course Title</th>
                    <th className="py-1.5 px-2 text-center">Units</th>
                    <th className="py-1.5 px-2 text-center">Score</th>
                    <th className="py-1.5 px-2 text-center">Grade</th>
                    <th className="py-1.5 px-3 text-right">GP / QP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sem.courses.map((c) => (
                    <tr key={c.courseId}>
                      <td className="py-1.5 px-3 font-mono font-bold">
                        {c.code}
                      </td>
                      <td className="py-1.5 px-3">{c.title}</td>
                      <td className="py-1.5 px-2 text-center tabular-nums">
                        {c.creditUnits}
                      </td>
                      <td className="py-1.5 px-2 text-center tabular-nums">
                        {typeof c.totalScore === "number" ? c.totalScore : "—"}
                      </td>
                      <td className="py-1.5 px-2 text-center font-bold">
                        {c.grade || "—"}
                      </td>
                      <td className="py-1.5 px-3 text-right tabular-nums">
                        {typeof c.gradePoint === "number"
                          ? `${c.gradePoint.toFixed(1)} / ${(c.qualityPoints ?? 0).toFixed(1)}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </div>

      {/* Cumulative Summary */}
      <div className="mt-6 p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-[10px] text-slate-500 block">
            Cumulative {config.labels.creditUnitLabel} Earned
          </span>
          <strong className="text-sm tabular-nums text-slate-900">
            {transcript.cumulativeUnitsPassed} / {transcript.graduationMinCredits}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 block">
            {scale.usePercentageHonours ? "Cumulative Average" : "Cumulative GPA"}
          </span>
          <strong className="text-sm tabular-nums" style={{ color: theme }}>
            {formatHigherGpa(transcript.cgpa, scale)}
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 block">
            Degree Classification
          </span>
          <strong className="text-slate-900">{transcript.honoursClass}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 block">
            Academic Standing
          </span>
          <strong className="text-slate-900">{transcript.standing}</strong>
        </div>
      </div>

      {/* Registrar Signatures */}
      <div className="grid grid-cols-2 gap-8 mt-8 pt-6 border-t border-slate-200 text-xs">
        <div>
          {config.branding?.registrarSignatureUrl && (
            <img
              src={config.branding.registrarSignatureUrl}
              alt="Registrar Signature"
              referrerPolicy="no-referrer"
              className="h-10 object-contain mb-1"
            />
          )}
          <div className="border-t border-slate-400 pt-1.5 font-bold text-slate-800">
            {config.branding?.registrarName || "Office of the Registrar"}
          </div>
          <p className="text-[10px] text-slate-500">
            Registrar &amp; Secretary to Senate
          </p>
        </div>
        <div className="text-right">
          {config.branding?.officialSealUrl && (
            <img
              src={config.branding.officialSealUrl}
              alt="Institutional Seal"
              referrerPolicy="no-referrer"
              className="h-12 object-contain ml-auto mb-1"
            />
          )}
          <p className="text-[10px] text-slate-500">
            Issued {new Date().toLocaleDateString()} · Verify online with code{" "}
            <strong className="font-mono text-slate-800">{verifyCode}</strong>
          </p>
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 4. STATEMENT OF RESULT & OFFICIAL DEGREE CERTIFICATE
// =========================================================================

export const HigherDegreeCertificateSheet: React.FC<
  SharedDocumentContext & {
    allResultDocs: HigherSemesterResultDoc[];
    onlySenateApproved?: boolean;
  }
> = ({
  config,
  institutionName,
  orgOwnerId,
  student,
  faculty,
  department,
  program,
  allResultDocs,
  onlySenateApproved = true,
}) => {
  const theme = config.branding?.themeColor || "#0078d4";
  const scale = config.gradingScale;
  const transcript = computeHigherStudentHistoryAndTranscript({
    student,
    program,
    allResultDocs,
    config,
    onlySenateApproved,
  });

  const verifyCode = generateHigherVerificationCode(
    orgOwnerId,
    "certificate",
    student.id,
    "degree",
  );
  const verifyUrl = buildHigherVerificationUrl({
    orgOwnerId,
    code: verifyCode,
    docType: "certificate",
  });
  const qrUrl = useQrDataUrl(verifyUrl);

  useEffect(() => {
    if (!orgOwnerId || !transcript.isGraduationEligible) return;
    void saveHigherVerificationRecord({
      code: verifyCode,
      docType: "certificate",
      orgOwnerId,
      institutionName,
      studentId: student.id,
      studentName: student.name,
      matricNo: student.matricNo,
      facultyName: faculty?.name || "",
      departmentName: department?.name || "",
      programName: program?.name || "",
      degreeAward: program?.degreeAward || "",
      sessionLabel:
        transcript.semesters[transcript.semesters.length - 1]?.doc.sessionName ||
        "Graduating Cohort",
      cgpaLabel: formatHigherGpa(transcript.cgpa, scale),
      honoursClass: transcript.honoursClass,
      standing: "Graduated / Senate Conferred",
      totalUnitsEarned: transcript.cumulativeUnitsPassed,
      approvedBy:
        config.branding?.vcOrRectorName ||
        config.branding?.vcOrRectorTitle ||
        "Senate",
      issuedAt: new Date().toISOString(),
    });
  }, [
    orgOwnerId,
    verifyCode,
    institutionName,
    student.id,
    student.name,
    student.matricNo,
    faculty?.name,
    department?.name,
    program?.name,
    program?.degreeAward,
    transcript.isGraduationEligible,
    transcript.semesters,
    transcript.cgpa,
    transcript.honoursClass,
    transcript.cumulativeUnitsPassed,
    scale,
    config.branding?.vcOrRectorName,
    config.branding?.vcOrRectorTitle,
  ]);

  return (
    <div
      data-he-page="true"
      className="bg-white text-slate-900 border-4 border-double rounded-xl p-10 max-w-[850px] mx-auto shadow-xs font-body text-center relative"
      style={{ borderColor: theme }}
    >
      <div className="flex flex-col items-center space-y-2">
        {config.branding?.logoUrl && (
          <img
            src={config.branding.logoUrl}
            alt={institutionName}
            referrerPolicy="no-referrer"
            className="w-20 h-20 object-contain mb-1"
          />
        )}
        <h2
          className="text-2xl font-extrabold font-heading tracking-wide uppercase"
          style={{ color: theme }}
        >
          {institutionName}
        </h2>
        {config.branding?.motto && (
          <p className="text-xs italic text-slate-500">
            {config.branding.motto}
          </p>
        )}
        <div className="pt-4">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-slate-500">
            Statement of Result &amp; Degree Certificate
          </p>
        </div>
      </div>

      <div className="my-7 space-y-3 max-w-2xl mx-auto">
        <p className="text-sm text-slate-600">
          This is to certify that upon fulfilling all prescribed academic
          requirements and earning{" "}
          <strong className="tabular-nums text-slate-900">
            {transcript.cumulativeUnitsPassed} {config.labels.creditUnitLabel}
          </strong>
          , the Senate of <strong>{institutionName}</strong> hereby confers upon
        </p>

        <h3 className="text-3xl font-extrabold font-heading text-slate-900 py-2 border-y border-slate-200">
          {student.name}
        </h3>

        <p className="text-xs font-mono text-slate-500">
          {config.labels.matricLabel}: {student.matricNo} ·{" "}
          {faculty?.name || ""} · {department?.name || ""}
        </p>

        <p className="text-sm text-slate-700 pt-2">the award of</p>

        <div
          className="text-xl font-extrabold font-heading"
          style={{ color: theme }}
        >
          {program?.degreeAward} in {program?.name}
        </div>

        <p className="text-base font-bold text-slate-900">
          {transcript.honoursClass}
        </p>
        <p className="text-xs font-semibold text-slate-600 tabular-nums">
          Cumulative Standing: {formatHigherGpa(transcript.cgpa, scale)} ·{" "}
          {scale.name}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-6 items-end mt-10 pt-6 border-t border-slate-200 text-xs">
        <div className="text-left">
          {config.branding?.vcSignatureUrl && (
            <img
              src={config.branding.vcSignatureUrl}
              alt="Chief Executive Signature"
              referrerPolicy="no-referrer"
              className="h-10 object-contain mb-1"
            />
          )}
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
            {config.branding?.vcOrRectorName ||
              config.branding?.vcOrRectorTitle ||
              "Vice-Chancellor"}
          </div>
          <span className="text-[10px] text-slate-500">
            {config.branding?.vcOrRectorTitle || "Vice-Chancellor / Rector"}
          </span>
        </div>

        <div className="flex flex-col items-center">
          {qrUrl && (
            <img
              src={qrUrl}
              alt="Degree QR Verification"
              className="w-20 h-20 border border-slate-200 rounded-md p-0.5"
            />
          )}
          <span className="text-[9px] font-mono font-bold text-slate-600 mt-1">
            {verifyCode}
          </span>
        </div>

        <div className="text-right">
          {config.branding?.registrarSignatureUrl && (
            <img
              src={config.branding.registrarSignatureUrl}
              alt="Registrar Signature"
              referrerPolicy="no-referrer"
              className="h-10 object-contain ml-auto mb-1"
            />
          )}
          <div className="border-t border-slate-400 pt-1 font-bold text-slate-900">
            {config.branding?.registrarName || "University Registrar"}
          </div>
          <span className="text-[10px] text-slate-500">
            Registrar &amp; Secretary to Senate
          </span>
        </div>
      </div>
    </div>
  );
};
