import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  Printer,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  EARLY_INTERVENTION_THRESHOLD,
  buildTelemetryVerificationUrl,
  generateTelemetryVerificationCode,
  saveTelemetryVerificationRecord,
  type ClassTelemetrySummary,
  type EarlyInterventionFlag,
  type StudentTelemetryReport,
  type TelemetryGrowthCycle,
  type TelemetrySubjectStrength,
  type TelemetryVerificationRecord,
} from "../../lib/performanceTelemetry";

interface PerformanceTelemetryPanelProps {
  mode: "student" | "instructor";
  studentReport?: StudentTelemetryReport | null;
  classSummary?: ClassTelemetrySummary | null;
  institutionName: string;
  ownerId: string;
  issuedBy: string;
  scopeLabel?: string;
}

const SUBJECT_PALETTE = [
  { stroke: "#0078d4", bar: "bg-[#0078d4]" },
  { stroke: "#0f766e", bar: "bg-teal-600 dark:bg-teal-500" },
  { stroke: "#b45309", bar: "bg-amber-600 dark:bg-amber-500" },
  { stroke: "#4f46e5", bar: "bg-indigo-600 dark:bg-indigo-500" },
  { stroke: "#0369a1", bar: "bg-sky-700 dark:bg-sky-500" },
  { stroke: "#be123c", bar: "bg-rose-700 dark:bg-rose-500" },
];

function getSubjectColor(subjectIndex: number) {
  return SUBJECT_PALETTE[Math.abs(subjectIndex) % SUBJECT_PALETTE.length];
}

function formatDelta(delta: number | null): string {
  if (delta === null) return "Baseline";
  if (delta > 0) return `+${delta.toFixed(1)}%`;
  if (delta < 0) return `${delta.toFixed(1)}%`;
  return "0.0%";
}

function getCycleSeriesValue(
  cycle: TelemetryGrowthCycle,
  subjectFilter: string,
): number | null {
  if (subjectFilter === "ALL") return cycle.averagePercent;
  const val = cycle.subjectAverages[subjectFilter];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

const GrowthTrajectoryChart: React.FC<{
  cycles: TelemetryGrowthCycle[];
  subjectMatters: string[];
  subjectFilter: string;
  onSubjectFilterChange: (next: string) => void;
  title: string;
  subtitle: string;
}> = ({
  cycles,
  subjectMatters,
  subjectFilter,
  onSubjectFilterChange,
  title,
  subtitle,
}) => {
  const effectiveFilter =
    subjectFilter === "ALL" || subjectMatters.includes(subjectFilter)
      ? subjectFilter
      : "ALL";

  const chartData = useMemo(() => {
    return cycles.map((c) => ({
      label: c.label,
      value: getCycleSeriesValue(c, effectiveFilter),
      overall: c.averagePercent,
      assessmentCount: c.assessmentCount,
      belowCount: c.belowThresholdCount,
    }));
  }, [cycles, effectiveFilter]);

  const hasPoints = chartData.some((d) => d.value !== null);
  const subjectIdx =
    effectiveFilter === "ALL" ? 0 : Math.max(0, subjectMatters.indexOf(effectiveFilter));
  const strokeColor =
    effectiveFilter === "ALL" ? "#0078d4" : getSubjectColor(subjectIdx).stroke;
  const gradientId = `telemetryCurve_${subjectIdx}_${effectiveFilter === "ALL" ? "all" : "sub"}`;

  const quickSubjects = subjectMatters.slice(0, 4);
  const hasOverflowSubjects = subjectMatters.length > 4;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white tracking-tight">
            {title}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {subtitle}
          </p>
        </div>

        {subjectMatters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <div
              className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-0.5"
              role="tablist"
              aria-label="Filter growth curve by subject matter"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveFilter === "ALL"}
                onClick={() => onSubjectFilterChange("ALL")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  effectiveFilter === "ALL"
                    ? "bg-white dark:bg-[#163147] text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                All Subjects
              </button>
              {quickSubjects.map((subj) => {
                const active = effectiveFilter === subj;
                const shortLabel =
                  subj.length > 18 ? `${subj.slice(0, 16).trim()}…` : subj;
                return (
                  <button
                    key={subj}
                    type="button"
                    role="tab"
                    title={subj}
                    aria-selected={active}
                    onClick={() => onSubjectFilterChange(subj)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      active
                        ? "bg-white dark:bg-[#163147] text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>

            {hasOverflowSubjects && (
              <select
                aria-label="Choose any subject matter"
                value={effectiveFilter}
                onChange={(e) => onSubjectFilterChange(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">All ({subjectMatters.length})</option>
                {subjectMatters.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {!hasPoints ? (
        <div className="h-56 flex flex-col items-center justify-center text-center px-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30">
          <TrendingUp className="w-6 h-6 text-slate-400 mb-2" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No graded scores yet for{" "}
            {effectiveFilter === "ALL" ? "this view" : effectiveFilter}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
            Growth curves populate automatically as assessments, term scores, or
            semester results are graded.
          </p>
        </div>
      ) : (
        <>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={strokeColor} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(148, 163, 184, 0.25)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={{ stroke: "rgba(148, 163, 184, 0.35)" }}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 20, 40, 60, 80, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine
                  y={EARLY_INTERVENTION_THRESHOLD}
                  stroke="#d97706"
                  strokeDasharray="4 4"
                  label={{
                    value: `${EARLY_INTERVENTION_THRESHOLD}% threshold`,
                    position: "insideTopRight",
                    fill: "#b45309",
                    fontSize: 10,
                  }}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as {
                      value: number | null;
                      assessmentCount: number;
                      belowCount: number;
                    };
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1f2d] px-3 py-2 shadow-lg text-xs">
                        <div className="font-semibold text-slate-900 dark:text-white mb-1">
                          {label}
                        </div>
                        <div className="text-slate-700 dark:text-slate-200 tabular-nums">
                          {effectiveFilter === "ALL"
                            ? "Overall Average"
                            : `${effectiveFilter} Average`}
                          :{" "}
                          <span className="font-semibold">
                            {row.value !== null ? `${row.value.toFixed(1)}%` : "—"}
                          </span>
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {row.assessmentCount} graded{" "}
                          {row.assessmentCount === 1 ? "item" : "items"}
                          {row.belowCount > 0
                            ? ` · ${row.belowCount} under ${EARLY_INTERVENTION_THRESHOLD}%`
                            : ""}
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  connectNulls
                  stroke={strokeColor}
                  strokeWidth={2.25}
                  fill={`url(#${gradientId})`}
                  dot={{ r: 4, fill: strokeColor, strokeWidth: 2, stroke: "#ffffff" }}
                  activeDot={{ r: 5.5, fill: strokeColor, strokeWidth: 2, stroke: "#ffffff" }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {cycles.length === 1 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Showing baseline cycle. Additional assessments, terms, or semesters
              will plot your progression line automatically.
            </p>
          )}
        </>
      )}
    </div>
  );
};

const SubjectStrengthGrid: React.FC<{
  strengths: TelemetrySubjectStrength[];
  onSelectSubject?: (subjectMatter: string) => void;
}> = ({ strengths, onSelectSubject }) => {
  const [showAll, setShowAll] = useState(false);

  if (strengths.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-5 text-center">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Subject-matter mastery cards appear automatically once graded scores are recorded
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Each subject or topic treated in your courses gets its own strength score and progression trend.
        </p>
      </div>
    );
  }

  const visible = showAll ? strengths : strengths.slice(0, 6);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Mastery by Subject Matter Treated
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Grouped directly by the actual subjects and topics treated — click any card to focus its growth curve
          </p>
        </div>
        {strengths.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-xs font-medium text-[#0078d4] hover:underline cursor-pointer shrink-0"
          >
            {showAll ? "Show top 6" : `Show all ${strengths.length} subjects`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((item, idx) => {
          const colors = getSubjectColor(idx);
          const isBelow = item.averagePercent < EARLY_INTERVENTION_THRESHOLD;
          return (
            <button
              key={item.subjectMatter}
              type="button"
              onClick={() => onSelectSubject?.(item.subjectMatter)}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] hover:border-[#0078d4]/60 dark:hover:border-[#04a4ec]/50 p-4 flex flex-col justify-between transition-colors cursor-pointer"
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate"
                    title={item.subjectMatter}
                  >
                    {item.subjectMatter}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {item.topicCount} {item.topicCount === 1 ? "topic" : "topics"} ·{" "}
                    {item.recordCount} {item.recordCount === 1 ? "score" : "scores"}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-2.5">
                  <span
                    className={`text-2xl font-bold tabular-nums ${
                      isBelow
                        ? "text-amber-700 dark:text-amber-400"
                        : "text-slate-900 dark:text-white"
                    }`}
                  >
                    {item.averagePercent.toFixed(1)}%
                  </span>
                  {item.trendDelta !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-medium tabular-nums ${
                        item.trendDelta > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : item.trendDelta < 0
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {item.trendDelta > 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : item.trendDelta < 0 ? (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      ) : null}
                      {formatDelta(item.trendDelta)}
                    </span>
                  )}
                </div>

                <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isBelow ? "bg-amber-500" : colors.bar
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, item.averagePercent))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                {item.topTopics.length > 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {item.topTopics
                      .slice(0, 3)
                      .map((t) => `${t.name} (${t.averagePercent.toFixed(0)}%)`)
                      .join(" · ")}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Graded record logged
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const VerifiableTranscriptModal: React.FC<{
  report: StudentTelemetryReport;
  institutionName: string;
  ownerId: string;
  issuedBy: string;
  scopeLabel: string;
  onClose: () => void;
}> = ({ report, institutionName, ownerId, issuedBy, scopeLabel, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [registeredCode, setRegisteredCode] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);

  const overallAvg = report.overallAverage ?? 0;
  const code = useMemo(
    () =>
      generateTelemetryVerificationCode(
        ownerId || "backpack",
        report.studentId,
        overallAvg,
        report.totalGradedCount,
      ),
    [ownerId, report.studentId, overallAvg, report.totalGradedCount],
  );
  const saving = registeredCode !== code;

  const verifyUrl = useMemo(
    () => buildTelemetryVerificationUrl({ ownerId: ownerId || "backpack", code }),
    [ownerId, code],
  );

  const verifyPath = useMemo(() => {
    const qs = new URLSearchParams({
      mode: "telemetry",
      owner: ownerId || "backpack",
      code,
    });
    return `/verify-report?${qs.toString()}`;
  }, [ownerId, code]);

  const recordPayload: TelemetryVerificationRecord = useMemo(() => {
    return {
      code,
      ownerId: ownerId || "backpack",
      studentId: report.studentId,
      studentName: report.studentName,
      institutionName: institutionName || "Backpack Academy",
      scopeLabel,
      overallAverage: overallAvg,
      growthDelta: report.growthDelta,
      strongestSubject: report.strongestSubject,
      totalAssessments: report.totalGradedCount,
      subjects: report.subjectSummaries.map((s) => ({
        name: s.subjectMatter,
        averagePercent: s.averagePercent,
        assessmentCount: s.assessmentCount,
        trendDelta: s.trendDelta,
      })),
      cycles: report.cycles.map((c) => ({
        label: c.label,
        averagePercent: c.averagePercent,
      })),
      issuedBy: issuedBy || institutionName || "Academic Registry",
      issuedAt: new Date().toISOString(),
    };
  }, [report, code, ownerId, institutionName, scopeLabel, overallAvg, issuedBy]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      saveTelemetryVerificationRecord(recordPayload),
      QRCode.toDataURL(verifyUrl, {
        width: 168,
        margin: 1,
        color: { dark: "#0f172a", light: "#ffffff" },
      }),
    ])
      .then(([, dataUrl]) => {
        if (!cancelled) {
          setQrDataUrl(dataUrl);
          setRegisteredCode(code);
        }
      })
      .catch(() => {
        if (!cancelled) setRegisteredCode(code);
      });
    return () => {
      cancelled = true;
    };
  }, [recordPayload, verifyUrl, code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Official Verifiable Academic Transcript"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1f2d] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 print:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0078d4]" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              Official Verifiable Transcript
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Link Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Verify Link
                </>
              )}
            </button>
            <Link
              to={verifyPath}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Verifier
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#0066b8] text-xs font-medium text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close transcript modal"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto print:max-h-none">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-[#0078d4]">
                Official Academic Telemetry Record
              </p>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                {report.studentName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {institutionName} · {scopeLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Verification Code:{" "}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {code}
                </span>
                {" · "}
                Issued {new Date(recordPayload.issuedAt).toLocaleDateString()}
              </p>
            </div>

            <div className="flex flex-col items-center shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR verification code ${code}`}
                  className="w-28 h-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
                />
              ) : (
                <div className="w-28 h-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-[11px] text-slate-400">
                  Generating QR…
                </div>
              )}
              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5">
                {saving ? "Registering record…" : "Scan to verify authenticity"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Overall Average
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {overallAvg.toFixed(1)}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Growth Trajectory
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatDelta(report.growthDelta)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Graded Records
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {report.totalGradedCount}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Strongest Subject
              </div>
              <div
                className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate"
                title={report.strongestSubject || "—"}
              >
                {report.strongestSubject || "—"}
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Verified Subject-Matter Breakdown
            </h4>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3 py-2 font-medium">Subject Matter Treated</th>
                    <th className="px-3 py-2 font-medium text-right">Records</th>
                    <th className="px-3 py-2 font-medium text-right">Average</th>
                    <th className="px-3 py-2 font-medium text-right">Growth</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {report.subjectSummaries.map((sub) => (
                    <tr key={sub.subjectKey}>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                        {sub.subjectMatter}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-400 tabular-nums">
                        {sub.assessmentCount}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                        {sub.averagePercent.toFixed(1)}%
                      </td>
                      <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-400 tabular-nums">
                        {formatDelta(sub.trendDelta)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            Universities and employers can verify this record independently by
            scanning the QR code or visiting{" "}
            <span className="font-mono break-all text-slate-700 dark:text-slate-300">
              {verifyUrl}
            </span>
            .
          </p>
        </div>
      </div>
    </div>
  );
};

const StudentTelemetryView: React.FC<{
  report: StudentTelemetryReport;
  institutionName: string;
  ownerId: string;
  issuedBy: string;
  scopeLabel: string;
  onBackToClass?: () => void;
}> = ({
  report,
  institutionName,
  ownerId,
  issuedBy,
  scopeLabel,
  onBackToClass,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [showTranscript, setShowTranscript] = useState(false);

  const activeWarnings = useMemo(
    () => report.earlyWarnings.filter((w) => !w.recoveredLater),
    [report.earlyWarnings],
  );
  const recoveredWarnings = useMemo(
    () => report.earlyWarnings.filter((w) => w.recoveredLater),
    [report.earlyWarnings],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {onBackToClass && (
            <button
              type="button"
              onClick={onBackToClass}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0078d4] hover:underline mb-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Class Overview
            </button>
          )}
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            {onBackToClass
              ? `${report.studentName} · Performance & Growth`
              : "Performance & Growth"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {scopeLabel} · Automatically computed by subject matters treated across your courses
          </p>
        </div>

        <button
          type="button"
          disabled={report.totalGradedCount === 0}
          onClick={() => setShowTranscript(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0078d4] hover:bg-[#0066b8] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors self-start sm:self-auto cursor-pointer"
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          Verifiable Transcript
        </button>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Overall Average
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {report.overallAverage !== null
              ? `${report.overallAverage.toFixed(1)}%`
              : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {report.totalGradedCount}{" "}
            {report.totalGradedCount === 1 ? "graded score" : "graded scores"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Term-over-Term Growth
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              report.growthDelta !== null && report.growthDelta > 0
                ? "text-emerald-700 dark:text-emerald-400"
                : report.growthDelta !== null && report.growthDelta < 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-slate-900 dark:text-white"
            }`}
          >
            {formatDelta(report.growthDelta)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {report.cycles.length}{" "}
            {report.cycles.length === 1 ? "cycle" : "cycles"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Strongest Subject Matter
          </div>
          <div
            className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white truncate"
            title={report.strongestSubject || "—"}
          >
            {report.strongestSubject || "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {report.subjectMatters.length > 0
              ? `${report.subjectMatters.length} ${report.subjectMatters.length === 1 ? "subject matter" : "subject matters"} tracked`
              : "Awaiting graded scores"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Topics to Review (&lt; 60%)
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              activeWarnings.length > 0
                ? "text-amber-700 dark:text-amber-400"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {activeWarnings.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {activeWarnings.length === 0
              ? "All recent concepts on track"
              : `${recoveredWarnings.length} recovered in later cycles`}
          </div>
        </div>
      </div>

      {/* Growth Curve */}
      <GrowthTrajectoryChart
        cycles={report.cycles}
        subjectMatters={report.subjectMatters}
        subjectFilter={subjectFilter}
        onSubjectFilterChange={setSubjectFilter}
        title="Growth Trajectory Across Test Cycles"
        subtitle="Scores plotted chronologically by subject matter with a 60% mastery reference line"
      />

      {/* Mastery by Subject Matter Treated */}
      <SubjectStrengthGrid
        strengths={report.subjectStrengths}
        onSelectSubject={(subj) =>
          setSubjectFilter((cur) => (cur === subj ? "ALL" : subj))
        }
      />

      {/* Early Intervention: Topics to Review */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Topics to Review (Below {EARLY_INTERVENTION_THRESHOLD}%)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Specific concepts flagged for focused review before the next cycle
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {activeWarnings.length} active
          </span>
        </div>

        {activeWarnings.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-4 py-3.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {report.totalGradedCount === 0
                  ? "No concepts flagged yet"
                  : "All graded concepts are at or above 60%"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {report.totalGradedCount === 0
                  ? "As assessments are graded, any concept below 60% will appear here automatically."
                  : "Keep steady momentum across your upcoming cycles."}
              </p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {activeWarnings.map((flag) => (
              <div
                key={flag.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        flag.severity === "critical"
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    />
                    <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {flag.conceptTitle}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 pl-6">
                    {flag.subjectMatter} · {flag.cycleLabel} ·{" "}
                    <span
                      className={
                        flag.severity === "critical"
                          ? "font-medium text-rose-700 dark:text-rose-400"
                          : "font-medium text-amber-700 dark:text-amber-400"
                      }
                    >
                      {flag.severity === "critical"
                        ? "Priority support"
                        : "Needs review"}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-3 pl-6 sm:pl-0 shrink-0">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                    {flag.percent.toFixed(1)}%
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
                      ({flag.score}/{flag.maxScore})
                    </span>
                  </span>
                  {flag.courseId && (
                    <Link
                      to={`/course/${flag.courseId}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0078d4] hover:underline"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Review Course
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subject Performance Breakdown */}
      {report.subjectSummaries.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Subject-Matter Performance Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically organized by the subject matters treated across graded assessments
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-medium">Subject Matter</th>
                  <th className="py-2 px-3 font-medium text-right">Records</th>
                  <th className="py-2 px-3 font-medium text-right">Latest</th>
                  <th className="py-2 px-3 font-medium text-right">Average</th>
                  <th className="py-2 pl-3 font-medium text-right">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.subjectSummaries.map((sub) => (
                  <tr key={sub.subjectKey}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                      {sub.courseId ? (
                        <Link
                          to={`/course/${sub.courseId}`}
                          className="hover:text-[#0078d4] hover:underline"
                        >
                          {sub.subjectMatter}
                        </Link>
                      ) : (
                        sub.subjectMatter
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400 tabular-nums">
                      {sub.assessmentCount}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400 tabular-nums">
                      {sub.latestPercent.toFixed(1)}%
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold tabular-nums ${
                        sub.averagePercent < EARLY_INTERVENTION_THRESHOLD
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {sub.averagePercent.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {formatDelta(sub.trendDelta)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showTranscript && (
        <VerifiableTranscriptModal
          report={report}
          institutionName={institutionName}
          ownerId={ownerId}
          issuedBy={issuedBy}
          scopeLabel={scopeLabel}
          onClose={() => setShowTranscript(false)}
        />
      )}
    </div>
  );
};

export const PerformanceTelemetryPanel: React.FC<PerformanceTelemetryPanelProps> = ({
  mode,
  studentReport,
  classSummary,
  institutionName,
  ownerId,
  issuedBy,
  scopeLabel,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [warningSubjectFilter, setWarningSubjectFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const selectedStudentReport = useMemo(() => {
    if (!selectedStudentId || !classSummary) return null;
    return classSummary.students.find((s) => s.studentId === selectedStudentId) || null;
  }, [selectedStudentId, classSummary]);

  const filteredWarnings = useMemo(() => {
    if (!classSummary) return [] as EarlyInterventionFlag[];
    const q = searchQuery.trim().toLowerCase();
    return classSummary.earlyWarnings
      .filter((w) => !w.recoveredLater)
      .filter(
        (w) =>
          warningSubjectFilter === "ALL" || w.subjectMatter === warningSubjectFilter,
      )
      .filter((w) => {
        if (!q) return true;
        return (
          w.studentName.toLowerCase().includes(q) ||
          w.subjectMatter.toLowerCase().includes(q) ||
          w.conceptTitle.toLowerCase().includes(q)
        );
      });
  }, [classSummary, searchQuery, warningSubjectFilter]);

  const filteredStudents = useMemo(() => {
    if (!classSummary) return [] as StudentTelemetryReport[];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classSummary.students;
    return classSummary.students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.subjectSummaries.some((sub) =>
          sub.subjectMatter.toLowerCase().includes(q),
        ),
    );
  }, [classSummary, searchQuery]);

  if (mode === "student") {
    if (!studentReport) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-6 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Performance telemetry will appear here automatically once scores are recorded.
          </p>
        </div>
      );
    }
    return (
      <StudentTelemetryView
        report={studentReport}
        institutionName={institutionName}
        ownerId={ownerId}
        issuedBy={issuedBy}
        scopeLabel={scopeLabel || "All Enrolled Courses"}
      />
    );
  }

  if (!classSummary) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-6 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Academic telemetry will populate automatically as student scores are graded.
        </p>
      </div>
    );
  }

  if (selectedStudentReport) {
    return (
      <StudentTelemetryView
        report={selectedStudentReport}
        institutionName={institutionName}
        ownerId={ownerId}
        issuedBy={issuedBy}
        scopeLabel={scopeLabel || classSummary.scopeTitle}
        onBackToClass={() => setSelectedStudentId(null)}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Academic Performance Telemetry
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {scopeLabel || classSummary.scopeTitle} · Zero manual entry — live growth
            curves by subject matter treated, early alerts (&lt; 60%), and verifiable transcripts
          </p>
        </div>
      </div>

      {/* 4-column Class KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Cohort Average
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {classSummary.classAverage !== null
              ? `${classSummary.classAverage.toFixed(1)}%`
              : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {classSummary.activeStudentsWithScores} of {classSummary.totalStudents}{" "}
            students graded
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Cycle-over-Cycle Growth
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              classSummary.growthDelta !== null && classSummary.growthDelta > 0
                ? "text-emerald-700 dark:text-emerald-400"
                : classSummary.growthDelta !== null && classSummary.growthDelta < 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-slate-900 dark:text-white"
            }`}
          >
            {formatDelta(classSummary.growthDelta)}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {classSummary.cycles.length}{" "}
            {classSummary.cycles.length === 1 ? "cycle" : "cycles"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Students Needing Support
          </div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              classSummary.studentsNeedingSupportCount > 0
                ? "text-amber-700 dark:text-amber-400"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {classSummary.studentsNeedingSupportCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Scored under {EARLY_INTERVENTION_THRESHOLD}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Active Concept Flags
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {classSummary.totalFlagsCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Unresolved concepts &lt; 60%
          </div>
        </div>
      </div>

      {/* Cohort Growth Curve */}
      <GrowthTrajectoryChart
        cycles={classSummary.cycles}
        subjectMatters={classSummary.subjectMatters}
        subjectFilter={subjectFilter}
        onSubjectFilterChange={setSubjectFilter}
        title="Cohort Growth Trajectory"
        subtitle="Term-over-term and test-cycle average across all subject matters treated"
      />

      {/* Mastery by Subject Matter Treated */}
      <SubjectStrengthGrid
        strengths={classSummary.subjectStrengths}
        onSelectSubject={(subj) =>
          setSubjectFilter((cur) => (cur === subj ? "ALL" : subj))
        }
      />

      {/* Early Intervention Queue (< 60%) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Early Intervention Alerts (Below {EARLY_INTERVENTION_THRESHOLD}%)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Specific students and concepts requiring targeted support — click any
              student to inspect their growth curve or issue a verifiable transcript
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student or concept…"
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0078d4]"
              />
            </div>

            {classSummary.subjectMatters.length > 0 && (
              <select
                aria-label="Filter alerts by subject matter"
                value={warningSubjectFilter}
                onChange={(e) => setWarningSubjectFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ALL">All Subject Matters</option>
                {classSummary.subjectMatters.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {filteredWarnings.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-4 py-3.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No active early-intervention alerts match this filter
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Students who score under {EARLY_INTERVENTION_THRESHOLD}% on any
                assessment or subject are flagged here automatically.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-medium">Student</th>
                  <th className="py-2 px-3 font-medium">Flagged Concept</th>
                  <th className="py-2 px-3 font-medium">Subject Matter · Cycle</th>
                  <th className="py-2 px-3 font-medium text-right">Score</th>
                  <th className="py-2 pl-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredWarnings.slice(0, 25).map((flag) => (
                  <tr
                    key={flag.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {flag.studentName}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                      {flag.conceptTitle}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {flag.subjectMatter} · {flag.cycleLabel}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                      <span
                        className={`font-semibold ${
                          flag.severity === "critical"
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-amber-700 dark:text-amber-400"
                        }`}
                      >
                        {flag.percent.toFixed(1)}%
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {flag.severity === "critical" ? "Priority" : "Needs review"}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(flag.studentId)}
                        className="text-xs font-medium text-[#0078d4] hover:underline cursor-pointer"
                      >
                        View Curve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredWarnings.length > 25 && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                Showing top 25 lowest-scoring concepts of {filteredWarnings.length}{" "}
                total. Use the search box to narrow to a specific student or subject.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Student Roster Growth & Transcripts Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2231] p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Student Growth Curves &amp; Verifiable Transcripts
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredStudents.length}{" "}
            {filteredStudents.length === 1 ? "student" : "students"}
          </span>
        </div>

        {filteredStudents.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            No students found yet in this scope.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3 font-medium">Student</th>
                  <th className="py-2 px-3 font-medium text-right">Average</th>
                  <th className="py-2 px-3 font-medium text-right">Growth</th>
                  <th className="py-2 px-3 font-medium">Strongest Subject</th>
                  <th className="py-2 px-3 font-medium text-right">Flags &lt; 60%</th>
                  <th className="py-2 pl-3 font-medium text-right">Record</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredStudents.map((stu) => {
                  const activeCount = stu.earlyWarnings.filter(
                    (w) => !w.recoveredLater,
                  ).length;
                  return (
                    <tr
                      key={stu.studentId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                        {stu.studentName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-slate-900 dark:text-white tabular-nums">
                        {stu.overallAverage !== null
                          ? `${stu.overallAverage.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums ${
                          stu.growthDelta !== null && stu.growthDelta > 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : stu.growthDelta !== null && stu.growthDelta < 0
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {formatDelta(stu.growthDelta)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {stu.strongestSubject || "—"}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums ${
                          activeCount > 0
                            ? "font-semibold text-amber-700 dark:text-amber-400"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {activeCount}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedStudentId(stu.studentId)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0078d4] hover:underline cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" />
                          Inspect &amp; Transcript
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
