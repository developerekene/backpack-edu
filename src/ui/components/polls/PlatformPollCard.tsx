import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  EyeOff,
  Flag,
  Lock,
  Share2,
  Star,
  Trash2,
  Unlock,
  Users,
} from "lucide-react";
import { PlatformPoll, PollVoteRecord } from "../../../types";
import { useAuth } from "../../../store/AuthContext";
import { useAppContext } from "../../../store/AppContext";
import { usePollContext } from "../../../store/PollContext";
import { getUserAffiliatedOrgIds } from "../../../lib/blogStore";
import {
  POLL_FORMAT_META,
  canUserManagePoll,
  canViewPollResults,
  downloadPollCsv,
  formatPollRelativeTime,
  formatPollTimeRemaining,
  getEffectiveVoterId,
  getOptionPercentage,
  getPollRatingAverage,
  isPollClosed,
} from "../../../lib/pollStore";
import { buildLoginRedirectUrl } from "../../../lib/authRedirect";

interface PlatformPollCardProps {
  poll: PlatformPoll;
  mode?: "feed" | "detail" | "embedded";
  onEdit?: (poll: PlatformPoll) => void;
  onDelete?: (pollId: string) => void;
  previewOnly?: boolean;
}

const VISIBILITY_LABELS: Record<PlatformPoll["visibility"], string> = {
  public: "Public Poll",
  unlisted: "Unlisted Link",
  members: "Backpack Members",
  organization: "Organisation Only",
  course: "Classroom Poll",
  event: "Event Poll",
  live_room: "Live Session Poll",
};

export const PlatformPollCard: React.FC<PlatformPollCardProps> = ({
  poll,
  mode = "feed",
  onEdit,
  onDelete,
  previewOnly = false,
}) => {
  const { currentUser } = useAuth();
  const {
    organizations,
    courses,
    orgMembers,
    enrollmentRequests,
    submitAbuseReport,
  } = useAppContext();
  const {
    myVotes,
    castVote,
    fetchMyVoteForPoll,
    fetchVotesForPoll,
    togglePollClosed,
    deletePoll,
    recordPollShare,
  } = usePollContext();
  const navigate = useNavigate();

  const { manageableOrgIds } = useMemo(
    () =>
      getUserAffiliatedOrgIds(
        currentUser,
        organizations,
        courses,
        orgMembers,
        enrollmentRequests,
      ),
    [currentUser, organizations, courses, orgMembers, enrollmentRequests],
  );

  const canManage = useMemo(
    () => !previewOnly && canUserManagePoll(poll, currentUser, manageableOrgIds),
    [previewOnly, poll, currentUser, manageableOrgIds],
  );

  const voterId = getEffectiveVoterId(currentUser);
  const myVote: PollVoteRecord | undefined =
    myVotes[`${poll.id}::${voterId}`] || myVotes[poll.id];

  const [draftSelectedIds, setDraftSelectedIds] = useState<string[] | null>(
    null,
  );
  const selectedIds = draftSelectedIds ?? myVote?.optionIds ?? [];
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [voterBreakdown, setVoterBreakdown] = useState<PollVoteRecord[] | null>(
    null,
  );
  const [loadingVoters, setLoadingVoters] = useState(false);

  // Sync myVote from Firestore on mount for detail/embedded views
  useEffect(() => {
    if (previewOnly) return;
    if (mode === "detail" || mode === "embedded") {
      void fetchMyVoteForPoll(poll.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poll.id, mode, previewOnly, currentUser?.id]);

  const closed = isPollClosed(poll);
  const hasVoted = Boolean(myVote && myVote.optionIds.length > 0);
  const showResults = canViewPollResults(poll, hasVoted, canManage);
  const ratingAvg = getPollRatingAverage(poll);
  const timeLeftLabel = formatPollTimeRemaining(poll);
  const needsSignIn = poll.requireSignIn && !currentUser;
  const canInteract =
    !previewOnly &&
    !closed &&
    !needsSignIn &&
    (!hasVoted || poll.allowVoteChange);

  const maxSelections =
    poll.format === "multiple_choice"
      ? Math.max(2, poll.maxSelections || poll.options.length)
      : 1;

  const handleToggleOption = async (optionId: string, ratingVal?: number) => {
    if (!canInteract || submitting) return;
    setErrorMsg(null);
    setFeedback(null);

    if (poll.format === "multiple_choice") {
      setDraftSelectedIds((prev) => {
        const current = prev ?? myVote?.optionIds ?? [];
        if (current.includes(optionId)) {
          return current.filter((id) => id !== optionId);
        }
        if (current.length >= maxSelections) {
          setErrorMsg(`You can pick up to ${maxSelections} options.`);
          return current;
        }
        return [...current, optionId];
      });
      return;
    }

    // Single choice, Yes/No, or Rating submits immediately on click
    setDraftSelectedIds([optionId]);
    setSubmitting(true);
    const res = await castVote(poll.id, [optionId], ratingVal);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Unable to record your vote.");
    } else {
      setDraftSelectedIds(null);
      setFeedback(hasVoted ? "Vote updated." : "Vote recorded.");
    }
  };

  const handleSubmitMulti = async () => {
    if (!canInteract || submitting) return;
    setErrorMsg(null);
    setFeedback(null);
    if (selectedIds.length === 0) {
      setErrorMsg("Select at least one option to vote.");
      return;
    }
    setSubmitting(true);
    const res = await castVote(poll.id, selectedIds);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Unable to record your vote.");
    } else {
      setDraftSelectedIds(null);
      setFeedback(hasVoted ? "Vote updated." : "Vote recorded.");
    }
  };

  const handleShare = async () => {
    if (previewOnly) return;
    const url = `${window.location.origin}/polls/${poll.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      void recordPollShare(poll.id);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setFeedback(`Share link: ${url}`);
    }
  };

  const handleExportCsv = async () => {
    if (previewOnly) return;
    const votes = !poll.isAnonymous ? await fetchVotesForPoll(poll.id) : [];
    downloadPollCsv(poll, votes);
  };

  const handleLoadVoterBreakdown = async () => {
    if (loadingVoters) return;
    setLoadingVoters(true);
    const list = await fetchVotesForPoll(poll.id);
    setVoterBreakdown(list);
    setLoadingVoters(false);
  };

  const handleDeleteConfirm = async () => {
    await deletePoll(poll.id);
    setConfirmDelete(false);
    onDelete?.(poll.id);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportReason.trim()) return;
    setReportSubmitting(true);
    try {
      await submitAbuseReport({
        targetType: "poll",
        targetId: poll.id,
        targetTitle: poll.question,
        targetOwnerId: poll.authorId,
        orgId: poll.orgId,
        orgName: poll.orgName,
        category: "misleading_content",
        description: reportReason.trim(),
      });
      setShowReportForm(false);
      setReportReason("");
      setFeedback("Report submitted to Backpack Super Admin for review.");
    } catch {
      setErrorMsg("Could not submit report right now.");
    } finally {
      setReportSubmitting(false);
    }
  };

  const leadingOptionVotes = Math.max(
    0,
    ...poll.options.map((o) => Number(o.voteCount || 0)),
  );

  const containerClass =
    mode === "embedded"
      ? "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-4 sm:p-5"
      : "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-5 sm:p-6";

  return (
    <article className={containerClass}>
      {/* Approval Banner for pending / declined public polls */}
      {poll.visibility === "public" && poll.approvalStatus === "pending" && (
        <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>
            Pending Super Admin review — only you and Super Admins can see this public poll until approved.
          </span>
        </div>
      )}
      {poll.visibility === "public" && poll.approvalStatus === "rejected" && (
        <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-800 dark:text-rose-200">
          <span className="font-semibold">Declined for public listing:</span>{" "}
          {poll.rejectionReason || "Does not meet community guidelines."}
        </div>
      )}

      {/* Clean unboxed typographic metadata header (Zero-Pill discipline) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-[#0078d4] dark:text-[#04a4ec]">
            {poll.category || "General"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{VISIBILITY_LABELS[poll.visibility]}</span>
          <span aria-hidden="true">·</span>
          <span>{POLL_FORMAT_META[poll.format].shortLabel}</span>
          {poll.courseTitle && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[180px]">{poll.courseTitle}</span>
            </>
          )}
          {poll.eventTitle && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[180px]">{poll.eventTitle}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span
            className={
              closed
                ? "text-slate-500 dark:text-slate-400 font-semibold"
                : "text-emerald-700 dark:text-emerald-400 font-semibold"
            }
          >
            {timeLeftLabel}
          </span>
        </div>
      </div>

      {/* Question Headline */}
      <div className="mb-3">
        {mode === "feed" && !previewOnly ? (
          <Link
            to={`/polls/${poll.id}`}
            className="block text-lg sm:text-xl font-bold font-heading text-slate-900 dark:text-white hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition-colors leading-snug"
          >
            {poll.question}
          </Link>
        ) : (
          <h3
            className={`${
              mode === "detail"
                ? "text-xl sm:text-2xl"
                : "text-base sm:text-lg"
            } font-bold font-heading text-slate-900 dark:text-white leading-snug`}
          >
            {poll.question}
          </h3>
        )}
        {poll.description && (
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {poll.description}
          </p>
        )}
      </div>

      {/* Author & Meta Line */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800/80">
        <span className="font-medium text-slate-700 dark:text-slate-200">
          {poll.postKind === "organization" && poll.orgName
            ? poll.orgName
            : poll.authorName}
        </span>
        {poll.postKind === "organization" && poll.orgName && (
          <>
            <span aria-hidden="true">·</span>
            <span>by {poll.authorName}</span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>{formatPollRelativeTime(poll.createdAt)}</span>
        <span aria-hidden="true">·</span>
        <span>{poll.isAnonymous ? "Anonymous votes" : "Named votes"}</span>
        {poll.requireSignIn && (
          <>
            <span aria-hidden="true">·</span>
            <span>Sign-in required</span>
          </>
        )}
      </div>

      {/* Sign-in Prompt Gate */}
      {needsSignIn && !closed && !previewOnly && (
        <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            Sign in with your Backpack account to cast a verified vote.
          </span>
          <button
            type="button"
            onClick={() =>
              navigate(buildLoginRedirectUrl(`/polls/${poll.id}`))
            }
            className="px-3 py-1.5 rounded-md bg-[#0078d4] hover:bg-[#006cbd] text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In to Vote
          </button>
        </div>
      )}

      {/* Rating Format UI */}
      {poll.format === "rating" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-5 gap-2">
            {poll.options.map((opt, idx) => {
              const score = idx + 1;
              const isSelected = selectedIds.includes(opt.id);
              const pct = getOptionPercentage(opt.voteCount, poll);
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!canInteract || submitting}
                  onClick={() => void handleToggleOption(opt.id, score)}
                  className={`flex flex-col items-center justify-center py-3 px-2 rounded-lg border text-center transition-colors ${
                    isSelected
                      ? "border-[#0078d4] bg-[#0078d4]/10 dark:bg-[#04a4ec]/15 text-[#0078d4] dark:text-[#04a4ec]"
                      : "border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/60 bg-slate-50/70 dark:bg-slate-900/40 text-slate-700 dark:text-slate-200"
                  } disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer`}
                >
                  <Star
                    className={`w-4 h-4 mb-1 ${
                      isSelected ? "fill-current" : ""
                    }`}
                  />
                  <span className="text-sm font-bold tabular-nums">{score}</span>
                  {showResults && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      {pct}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {showResults && ratingAvg !== null && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 pt-1">
              <span>Average rating</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {ratingAvg.toFixed(2)} / 5.00
              </span>
            </div>
          )}
        </div>
      ) : (
        /* Single Choice, Multiple Choice, and Yes/No Options */
        <div
          className={
            poll.format === "yes_no"
              ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              : "space-y-2.5"
          }
        >
          {poll.options.map((opt) => {
            const isSelected = selectedIds.includes(opt.id);
            const isMyCommitted = Boolean(myVote?.optionIds?.includes(opt.id));
            const pct = getOptionPercentage(opt.voteCount, poll);
            const isLeader =
              showResults &&
              leadingOptionVotes > 0 &&
              opt.voteCount === leadingOptionVotes;

            return (
              <button
                key={opt.id}
                type="button"
                disabled={!canInteract || submitting}
                onClick={() => void handleToggleOption(opt.id)}
                className={`relative w-full text-left rounded-lg border overflow-hidden transition-colors ${
                  isSelected
                    ? "border-[#0078d4] dark:border-[#04a4ec] bg-[#0078d4]/[0.04] dark:bg-[#04a4ec]/[0.08]"
                    : "border-slate-200 dark:border-slate-700/90 hover:border-slate-300 dark:hover:border-slate-600 bg-slate-50/50 dark:bg-slate-900/30"
                } disabled:cursor-default cursor-pointer`}
              >
                {/* Live Percentage Fill Bar */}
                {showResults && (
                  <div
                    className={`absolute inset-y-0 left-0 transition-opacity duration-300 pointer-events-none ${
                      isMyCommitted
                        ? "bg-[#0078d4]/15 dark:bg-[#04a4ec]/20"
                        : isLeader
                          ? "bg-slate-200/80 dark:bg-slate-700/50"
                          : "bg-slate-200/45 dark:bg-slate-800/50"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                )}

                <div className="relative z-10 flex items-center justify-between gap-3 px-3.5 py-2.5 sm:py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Selection Indicator */}
                    <span
                      className={`w-4 h-4 shrink-0 flex items-center justify-center border transition-colors ${
                        poll.format === "multiple_choice"
                          ? "rounded"
                          : "rounded-full"
                      } ${
                        isSelected
                          ? "border-[#0078d4] bg-[#0078d4] text-white"
                          : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>

                    {opt.imageUrl && (
                      <img
                        src={opt.imageUrl}
                        alt={opt.label}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    )}

                    <span
                      className={`text-sm leading-snug break-words ${
                        isSelected || isLeader
                          ? "font-semibold text-slate-900 dark:text-white"
                          : "font-medium text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {opt.label}
                    </span>
                  </div>

                  {showResults && (
                    <div className="flex items-baseline gap-1.5 shrink-0 font-mono tabular-nums text-xs">
                      <span
                        className={`font-bold ${
                          isMyCommitted || isLeader
                            ? "text-slate-900 dark:text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {pct}%
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">
                        ({opt.voteCount})
                      </span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Multi-Choice Submit Row */}
      {poll.format === "multiple_choice" && canInteract && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Select up to {maxSelections} option{maxSelections === 1 ? "" : "s"} ({selectedIds.length} selected)
          </span>
          <button
            type="button"
            disabled={submitting || selectedIds.length === 0}
            onClick={() => void handleSubmitMulti()}
            className="px-4 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {submitting
              ? "Submitting..."
              : hasVoted
                ? "Update Vote"
                : "Submit Vote"}
          </button>
        </div>
      )}

      {/* Hidden Results Notice */}
      {!showResults && (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <EyeOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            {poll.resultVisibility === "after_close"
              ? "Results are hidden until this poll closes."
              : "Vote to reveal live results."}
          </span>
        </div>
      )}

      {/* Inline Status / Error Feedback */}
      {(errorMsg || feedback) && (
        <div
          className={`mt-3 text-xs font-medium flex items-center gap-1.5 ${
            errorMsg
              ? "text-rose-600 dark:text-rose-400"
              : "text-emerald-700 dark:text-emerald-400"
          }`}
        >
          {!errorMsg && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
          <span>{errorMsg || feedback}</span>
        </div>
      )}

      {/* Footer Metrics & Actions */}
      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums">
          <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-semibold">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            {poll.totalVotes} vote{poll.totalVotes === 1 ? "" : "s"}
          </span>
          {poll.closesAt && !closed && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-sans">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                Closes{" "}
                {new Date(poll.closesAt).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
            </>
          )}
          {hasVoted && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-[#0078d4] dark:text-[#04a4ec] font-medium">
                Voted
                {poll.allowVoteChange && !closed ? " (editable)" : ""}
              </span>
            </>
          )}
        </div>

        {!previewOnly && (
          <div className="flex flex-wrap items-center gap-1.5">
            {mode !== "detail" && (
              <Link
                to={`/polls/${poll.id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Details</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Copy className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Copied
                  </span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </>
              )}
            </button>

            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => void togglePollClosed(poll.id, !poll.isClosed)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title={poll.isClosed ? "Reopen poll" : "Close poll now"}
                >
                  {poll.isClosed ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Reopen</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Close</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleExportCsv()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>

                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(poll)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}

                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 pl-1">
                    <button
                      type="button"
                      onClick={() => void handleDeleteConfirm()}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </span>
                )}
              </>
            )}

            {!canManage && currentUser && mode === "detail" && (
              <button
                type="button"
                onClick={() => setShowReportForm((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Inline Report Form */}
      {showReportForm && (
        <form
          onSubmit={(e) => void handleReportSubmit(e)}
          className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
        >
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Report this poll to Backpack Super Admin
          </label>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={2}
            placeholder="Briefly explain why this poll violates community guidelines..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0078d4]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowReportForm(false)}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reportSubmitting || !reportReason.trim()}
              className="px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {reportSubmitting ? "Sending..." : "Submit Report"}
            </button>
          </div>
        </form>
      )}

      {/* Non-Anonymous Voter Breakdown for Managers on Detail Page */}
      {mode === "detail" && canManage && !poll.isAnonymous && (
        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Named Voter Responses
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Visible only to the poll creator and authorised managers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLoadVoterBreakdown()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loadingVoters
                ? "Loading..."
                : voterBreakdown
                  ? "Refresh List"
                  : "Load Voter List"}
            </button>
          </div>

          {voterBreakdown && (
            <div className="overflow-x-auto">
              {voterBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  No votes recorded yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-semibold">Voter</th>
                      <th className="py-2 pr-4 font-semibold">Selection</th>
                      <th className="py-2 font-semibold text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {voterBreakdown.map((v) => {
                      const labels = (v.optionIds || [])
                        .map(
                          (id) =>
                            poll.options.find((o) => o.id === id)?.label || id,
                        )
                        .join(", ");
                      return (
                        <tr key={v.id}>
                          <td className="py-2 pr-4 font-medium text-slate-800 dark:text-slate-100">
                            {v.voterName || "Signed-in Member"}
                          </td>
                          <td className="py-2 pr-4 text-slate-600 dark:text-slate-300">
                            {labels}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-slate-400">
                            {formatPollRelativeTime(v.updatedAt || v.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
