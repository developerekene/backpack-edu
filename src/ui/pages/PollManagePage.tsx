import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Copy,
  Download,
  Edit3,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { usePollContext } from "../../store/PollContext";
import { getUserAffiliatedOrgIds } from "../../lib/blogStore";
import {
  canUserManagePoll,
  downloadPollCsv,
  formatPollRelativeTime,
  isPollClosed,
} from "../../lib/pollStore";
import { PlatformPoll } from "../../types";

type ManageFilter = "all" | "pending" | "approved" | "rejected" | "closed";

const PollManagePage: React.FC = () => {
  const { currentUser } = useAuth();
  const { organizations, courses, orgMembers, enrollmentRequests } =
    useAppContext();
  const { polls, togglePollClosed, deletePoll, fetchVotesForPoll } =
    usePollContext();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<ManageFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  const myManagedPolls = useMemo(
    () =>
      polls.filter((p) => canUserManagePoll(p, currentUser, manageableOrgIds)),
    [polls, currentUser, manageableOrgIds],
  );

  const filteredPolls = useMemo(() => {
    return myManagedPolls.filter((p) => {
      if (filter === "pending") return p.approvalStatus === "pending";
      if (filter === "approved") return p.approvalStatus === "approved";
      if (filter === "rejected") return p.approvalStatus === "rejected";
      if (filter === "closed") return isPollClosed(p);
      return true;
    });
  }, [myManagedPolls, filter]);

  const handleCopyLink = async (pollId: string) => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/polls/${pollId}`,
      );
      setCopiedId(pollId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleExport = async (poll: PlatformPoll) => {
    const votes = !poll.isAnonymous ? await fetchVotesForPoll(poll.id) : [];
    downloadPollCsv(poll, votes);
  };

  return (
    <div className="max-w-5xl mx-auto pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <Link
            to="/polls"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0078d4] mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Polls</span>
          </Link>
          <h1 className="text-2xl font-bold font-heading text-slate-900 dark:text-white">
            Manage Polls
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track Super Admin review status, close or reopen polls, copy share links, and export CSV results.
          </p>
        </div>

        <Link
          to="/polls/create"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Poll</span>
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/70 w-fit">
        {(
          [
            { id: "all", label: `All (${myManagedPolls.length})` },
            {
              id: "pending",
              label: `Pending Review (${myManagedPolls.filter((p) => p.approvalStatus === "pending").length})`,
            },
            {
              id: "approved",
              label: `Live / Approved (${myManagedPolls.filter((p) => p.approvalStatus === "approved").length})`,
            },
            {
              id: "rejected",
              label: `Declined (${myManagedPolls.filter((p) => p.approvalStatus === "rejected").length})`,
            },
            {
              id: "closed",
              label: `Closed (${myManagedPolls.filter((p) => isPollClosed(p)).length})`,
            },
          ] as { id: ManageFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab.id
                ? "bg-white dark:bg-[#10293d] text-slate-900 dark:text-white shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filteredPolls.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-12 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            No polls in this view
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
            Create a poll to gather feedback across public feeds, organisations, events, or classrooms.
          </p>
          <Link
            to="/polls/create"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0078d4] text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Poll</span>
          </Link>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232]">
          {filteredPolls.map((poll) => {
            const closed = isPollClosed(poll);
            return (
              <div
                key={poll.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span
                      className={`font-semibold ${
                        poll.approvalStatus === "pending"
                          ? "text-amber-600 dark:text-amber-400"
                          : poll.approvalStatus === "rejected"
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {poll.approvalStatus === "pending"
                        ? "Pending Review"
                        : poll.approvalStatus === "rejected"
                          ? "Declined"
                          : closed
                            ? "Closed"
                            : "Live"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{poll.visibility.replace("_", " ")}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {poll.totalVotes} vote{poll.totalVotes === 1 ? "" : "s"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatPollRelativeTime(poll.createdAt)}</span>
                  </div>

                  <Link
                    to={`/polls/${poll.id}`}
                    className="block text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:text-[#0078d4] dark:hover:text-[#04a4ec] truncate"
                  >
                    {poll.question}
                  </Link>

                  {poll.approvalStatus === "rejected" && poll.rejectionReason && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      Review note: {poll.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(poll.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedId === poll.id ? "Copied" : "Link"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void togglePollClosed(poll.id, !poll.isClosed)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                    onClick={() => void handleExport(poll)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/polls/edit/${poll.id}`)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  {confirmDeleteId === poll.id ? (
                    <span className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          void deletePoll(poll.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-rose-600 text-white font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(poll.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PollManagePage;
