import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import type { BasicTermArmResultDoc } from "../../types";
import { loadVerificationReportDoc } from "../../lib/basicResultsStore";
import { generateReportVerificationCode } from "../../lib/basicGradingEngine";
import {
  loadHigherVerificationRecord,
  type HigherVerificationRegistryRecord,
} from "../../lib/higherResultsStore";
import {
  loadTelemetryVerificationRecord,
  type TelemetryVerificationRecord,
} from "../../lib/performanceTelemetry";

export const VerifyReportCardPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get("mode") || "basic";
  const orgOwnerId = searchParams.get("org") || "";
  const telemetryOwnerId = searchParams.get("owner") || orgOwnerId;
  const docId = searchParams.get("doc") || "";
  const studentId = searchParams.get("student") || "";
  const code = (searchParams.get("code") || "").trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [armDoc, setArmDoc] = useState<BasicTermArmResultDoc | null>(null);
  const [higherRec, setHigherRec] =
    useState<HigherVerificationRegistryRecord | null>(null);
  const [telemetryRec, setTelemetryRec] =
    useState<TelemetryVerificationRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        if (mode === "telemetry") {
          const rec = await loadTelemetryVerificationRecord(
            telemetryOwnerId,
            code,
          );
          if (!cancelled) setTelemetryRec(rec);
        } else if (mode === "higher") {
          const rec = await loadHigherVerificationRecord(orgOwnerId, code);
          if (!cancelled) setHigherRec(rec);
        } else {
          const fetched = await loadVerificationReportDoc(orgOwnerId, docId);
          if (!cancelled) setArmDoc(fetched);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [mode, orgOwnerId, telemetryOwnerId, docId, code]);

  if (mode === "telemetry") {
    const isAuthenticTelemetry = Boolean(
      telemetryRec && code && telemetryRec.code.toUpperCase() === code,
    );

    return (
      <div className="max-w-2xl mx-auto px-4 py-12 font-body">
        <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Academic Telemetry Transcript Verification</span>
            </span>
            <Link
              to="/"
              className="text-xs font-bold text-slate-500 hover:text-[#0078d4] inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>
          </div>

          {loading ? (
            <div className="py-10 flex flex-col items-center gap-3 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#0078d4]" />
              <p className="text-xs font-semibold">
                Verifying official academic transcript record...
              </p>
            </div>
          ) : isAuthenticTelemetry && telemetryRec ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-base font-extrabold text-emerald-900 dark:text-emerald-200 font-heading">
                    Verified Authentic Digital Academic Transcript
                  </h1>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                    This performance record and cognitive growth transcript
                    matches the official record stored in Backpack.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Student Name
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {telemetryRec.studentName}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Verification Code
                  </span>
                  <strong className="font-mono text-[#0078d4] dark:text-[#04a4ec]">
                    {telemetryRec.code}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Institution / Issuer
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {telemetryRec.institutionName}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Academic Scope
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {telemetryRec.scopeLabel}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Overall Average &amp; Growth
                  </span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">
                    {telemetryRec.overallAverage.toFixed(1)}%
                    {telemetryRec.growthDelta !== null
                      ? ` (${telemetryRec.growthDelta >= 0 ? "+" : ""}${telemetryRec.growthDelta.toFixed(1)}% trajectory)`
                      : ""}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Strongest Subject &amp; Issued Date
                  </span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">
                    {telemetryRec.strongestSubject || `${telemetryRec.totalAssessments} graded records`} ·{" "}
                    {new Date(telemetryRec.issuedAt).toLocaleDateString()}
                  </strong>
                </div>
              </div>

              {telemetryRec.subjects && telemetryRec.subjects.length > 0 && (
                <div>
                  <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                    Verified Subject-Matter Breakdown
                  </h2>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-[#0a1824] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-3 py-2 font-medium">Subject Matter</th>
                          <th className="px-3 py-2 font-medium text-right">
                            Records
                          </th>
                          <th className="px-3 py-2 font-medium text-right">
                            Average
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {telemetryRec.subjects.map((sub, i) => (
                          <tr key={`${sub.name}_${i}`}>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                              {sub.name}
                            </td>
                            <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-400 tabular-nums">
                              {sub.assessmentCount}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                              {sub.averagePercent.toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-base font-extrabold text-rose-900 dark:text-rose-200 font-heading">
                  Transcript Could Not Be Verified
                </h1>
                <p className="text-xs text-rose-700 dark:text-rose-300">
                  The QR code or verification link does not match an officially
                  registered academic telemetry transcript in Backpack.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === "higher") {
    const isAuthenticHigher = Boolean(
      higherRec && code && higherRec.code.toUpperCase() === code,
    );
    const titleLabel =
      higherRec?.docType === "certificate"
        ? "Verified Authentic Degree Certificate / Statement of Result"
        : higherRec?.docType === "exam_docket"
          ? "Verified Examination Clearance Docket"
          : "Verified Authentic Official Academic Transcript";

    return (
      <div className="max-w-xl mx-auto px-4 py-12 font-body">
        <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Higher Education Credential Verification</span>
            </span>
            <Link
              to="/"
              className="text-xs font-bold text-slate-500 hover:text-[#0078d4] inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>
          </div>

          {loading ? (
            <div className="py-10 flex flex-col items-center gap-3 text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#0078d4]" />
              <p className="text-xs font-semibold">
                Querying official University Senate registry...
              </p>
            </div>
          ) : isAuthenticHigher && higherRec ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h1 className="text-base font-extrabold text-emerald-900 dark:text-emerald-200 font-heading">
                    {titleLabel}
                  </h1>
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                    This credential matches the Senate-approved academic record
                    in the institution&apos;s official Backpack registry.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Institution
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {higherRec.institutionName}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Verification Code
                  </span>
                  <strong className="font-mono text-[#0078d4] dark:text-[#04a4ec]">
                    {higherRec.code}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Student Name
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {higherRec.studentName}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Matric / Student ID
                  </span>
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {higherRec.matricNo}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Degree &amp; Programme
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {higherRec.degreeAward} {higherRec.programName}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Faculty / Department
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {higherRec.facultyName} · {higherRec.departmentName}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Cumulative Standing
                  </span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">
                    {higherRec.cgpaLabel} ({higherRec.totalUnitsEarned} units)
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Classification / Standing
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {higherRec.honoursClass} · {higherRec.standing}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Certified By
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {higherRec.approvedBy}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Issued Date
                  </span>
                  <strong className="text-slate-900 dark:text-white">
                    {new Date(higherRec.issuedAt).toLocaleDateString()}
                  </strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-base font-extrabold text-rose-900 dark:text-rose-200 font-heading">
                  Credential Could Not Be Verified
                </h1>
                <p className="text-xs text-rose-700 dark:text-rose-300">
                  The QR code does not match an officially issued Senate
                  transcript, degree certificate, or examination clearance slip.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const expectedCode =
    armDoc && orgOwnerId && docId && studentId
      ? generateReportVerificationCode(
          orgOwnerId,
          docId,
          studentId,
          armDoc.workflow?.verificationSalt || "bp",
        )
      : "";

  const studentRec = armDoc?.records?.find((r) => r.studentId === studentId);
  const isPublished = armDoc?.workflow?.armStatus === "approved_published";
  const isAuthentic =
    Boolean(armDoc) &&
    Boolean(studentRec) &&
    isPublished &&
    Boolean(code) &&
    code === expectedCode;

  return (
    <div className="max-w-xl mx-auto px-4 py-12 font-body">
      <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>Official Report Card Verification</span>
          </span>
          <Link
            to="/"
            className="text-xs font-bold text-slate-500 hover:text-[#0078d4] inline-flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </Link>
        </div>

        {loading ? (
          <div className="py-10 flex flex-col items-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-[#0078d4]" />
            <p className="text-xs font-semibold">
              Checking school academic registry...
            </p>
          </div>
        ) : isAuthentic && armDoc && studentRec ? (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-base font-extrabold text-emerald-900 dark:text-emerald-200 font-heading">
                  Verified Authentic Academic Report Card
                </h1>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
                  This report card matches the Principal-approved record in the
                  school&apos;s official Backpack registry.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-4 rounded-xl bg-slate-50 dark:bg-[#0a1824] border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Institution
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {armDoc.schoolName || "Verified School"}
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Verification Code
                </span>
                <strong className="font-mono text-[#0078d4] dark:text-[#04a4ec]">
                  {code}
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Student Name
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {studentRec.studentName}
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Class &amp; Arm
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {armDoc.className} {armDoc.armName}
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Academic Session &amp; Term
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {armDoc.sessionName} · {armDoc.termName}
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Subjects Graded
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {Object.keys(studentRec.subjectScores || {}).length} subjects
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Approved By
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {armDoc.workflow?.principalApprovedBy || "School Principal"}
                </strong>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  Published Date
                </span>
                <strong className="text-slate-900 dark:text-white">
                  {armDoc.workflow?.publishedAt
                    ? new Date(armDoc.workflow.publishedAt).toLocaleDateString()
                    : "Published"}
                </strong>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h1 className="text-base font-extrabold text-rose-900 dark:text-rose-200 font-heading">
                Report Card Could Not Be Verified
              </h1>
              <p className="text-xs text-rose-700 dark:text-rose-300">
                {armDoc && !isPublished
                  ? "This report card is still an unpublished draft and has not been officially approved by the Principal."
                  : "The QR verification link or code does not match an officially published report card in Backpack."}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyReportCardPage;
