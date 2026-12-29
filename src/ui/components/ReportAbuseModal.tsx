import React, { useState } from "react";
import { Flag, X, CheckCircle2, AlertTriangle } from "lucide-react";
import { useAppContext } from "../../store/AppContext";
import { FileUpload } from "./FileUpload";
import type { AbuseReportCategory, AbuseReportTargetType } from "../../types";

interface ReportAbuseModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: AbuseReportTargetType;
  targetId: string;
  targetTitle: string;
  targetOwnerId?: string;
  targetOwnerName?: string;
}

const REPORT_CATEGORIES: { value: AbuseReportCategory; label: string; hint: string }[] = [
  {
    value: "fraud",
    label: "Fraud / Scam / Payment Abuse",
    hint: "Deceptive fees, fake credentials, off-platform payment coercion, or undelivered paid sessions.",
  },
  {
    value: "misleading_content",
    label: "Misleading Syllabus or Event Info",
    hint: "False claims about certification, schedule, instructors, or event content.",
  },
  {
    value: "harassment_abuse",
    label: "Harassment or Abusive Conduct",
    hint: "Hate speech, intimidation, inappropriate behaviour during classes/events, or abuse.",
  },
  {
    value: "impersonation",
    label: "Impersonation / Unauthorised Organisation",
    hint: "Pretending to represent an institution, faculty, or accredited organisation.",
  },
  {
    value: "misuse",
    label: "Spam or Platform Misuse",
    hint: "Automated spam, malware links, or unauthorised solicitation.",
  },
  {
    value: "other",
    label: "Other Safety Concern",
    hint: "Any other safety or policy concern requiring administrator review.",
  },
];

function isValidHttpUrl(value: string): boolean {
  if (!value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const ReportAbuseModal: React.FC<ReportAbuseModalProps> = ({
  isOpen,
  onClose,
  targetType,
  targetId,
  targetTitle,
  targetOwnerId,
  targetOwnerName,
}) => {
  const { submitAbuseReport } = useAppContext();
  const [category, setCategory] = useState<AbuseReportCategory>("fraud");
  const [description, setDescription] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    setSubmitted(false);
    setErrorMsg("");
    setDescription("");
    setEvidenceUrl("");
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const trimmedDesc = description.trim();
    if (trimmedDesc.length < 15) {
      setErrorMsg("Please provide at least 15 characters explaining the issue.");
      return;
    }

    if (!evidenceUrl.trim()) {
      setErrorMsg("Please upload an evidence package or provide an evidence link.");
      return;
    }

    if (!isValidHttpUrl(evidenceUrl)) {
      setErrorMsg("Evidence package link must start with http:// or https://");
      return;
    }

    setSubmitting(true);
    try {
      const trimmedEvidence = evidenceUrl.trim();
      await submitAbuseReport({
        targetType,
        targetId,
        targetTitle,
        orgId: targetOwnerId,
        orgName: targetOwnerName,
        targetOwnerId,
        targetOwnerName,
        category,
        description: trimmedDesc,
        evidenceUrl: trimmedEvidence,
        evidenceUrls: [trimmedEvidence],
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit report.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#0f2231] rounded-2xl max-w-lg w-full border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Flag className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Report {targetType === "course" ? "Course" : targetType === "event" ? "Event" : "Content"}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {targetTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                Report Submitted to Super Admin
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                Your report has been sent to Super Admin for dispute resolution and safety review.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="report-abuse-category"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Issue Category *
              </label>
              <select
                id="report-abuse-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as AbuseReportCategory)}
                onClick={(e) => e.stopPropagation()}
                className="relative z-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4] cursor-pointer"
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {REPORT_CATEGORIES.find((c) => c.value === category)?.hint}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Details &amp; What Happened *
              </label>
              <textarea
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe dates, payment claims, or specific behaviour that caused concern..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
              />
            </div>

            <div className="space-y-2">
              <FileUpload
                label="Upload Evidence Package *"
                accept="image/*,video/*,.pdf,.doc,.docx,.zip,.txt,.csv"
                onUpload={(url) => setEvidenceUrl(url)}
              />
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Evidence Package Link *
                </label>
                <input
                  type="url"
                  required
                  value={evidenceUrl}
                  onChange={(e) => setEvidenceUrl(e.target.value)}
                  placeholder="https://... (uploaded automatically above or paste external link)"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
              >
                {submitting ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
