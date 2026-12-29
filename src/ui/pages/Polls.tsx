import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { usePollContext } from "../../store/PollContext";
import { getUserAffiliatedOrgIds } from "../../lib/blogStore";
import {
  POLL_CATEGORIES,
  canUserManagePoll,
  canUserViewPoll,
  isPollClosed,
} from "../../lib/pollStore";
import { PlatformPoll } from "../../types";
import { PlatformPollCard } from "../components/polls/PlatformPollCard";
import Footer from "../components/Footer";

type PollFeedTab = "all" | "open" | "closed" | "organization" | "mine";

const Polls: React.FC = () => {
  const { pollId } = useParams<{ pollId?: string }>();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { organizations, courses, orgMembers, enrollmentRequests } =
    useAppContext();
  const { polls, isLoadingPolls } = usePollContext();

  const [activeTab, setActiveTab] = useState<PollFeedTab>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"latest" | "popular">("latest");

  const { memberOrgIds, manageableOrgIds } = useMemo(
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

  const enrolledCourseIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentUser) return set;
    for (const req of enrollmentRequests) {
      if (
        (req.userId === currentUser.id || req.studentId === currentUser.id) &&
        req.status === "approved" &&
        req.courseId
      ) {
        set.add(req.courseId);
      }
    }
    for (const c of courses) {
      if (
        c.instructorId === currentUser.id ||
        c.createdBy === currentUser.id ||
        c.instructors?.includes(currentUser.id)
      ) {
        set.add(c.id);
      }
    }
    return set;
  }, [currentUser, enrollmentRequests, courses]);

  const handleEditPoll = (poll: PlatformPoll) => {
    navigate(`/polls/edit/${poll.id}`);
  };

  const visibleFeedPolls = useMemo(() => {
    return polls.filter((poll) => {
      const isMine =
        Boolean(currentUser) &&
        canUserManagePoll(poll, currentUser, manageableOrgIds);

      if (activeTab === "mine") {
        return isMine;
      }

      if (poll.visibility === "unlisted" || poll.visibility === "live_room") {
        return false;
      }

      if (activeTab === "organization") {
        if (poll.visibility !== "organization") return false;
      }

      const canView = canUserViewPoll(
        poll,
        currentUser,
        memberOrgIds,
        manageableOrgIds,
        enrolledCourseIds,
        false,
      );
      if (!canView) return false;

      if (
        poll.visibility === "public" &&
        poll.approvalStatus !== "approved"
      ) {
        return false;
      }

      if (activeTab === "open" && isPollClosed(poll)) return false;
      if (activeTab === "closed" && !isPollClosed(poll)) return false;

      return true;
    });
  }, [
    polls,
    activeTab,
    currentUser,
    memberOrgIds,
    manageableOrgIds,
    enrolledCourseIds,
  ]);

  const filteredPolls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = visibleFeedPolls.filter((poll) => {
      if (selectedCategory !== "All" && (poll.category || "General") !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        poll.question.toLowerCase().includes(q) ||
        (poll.description || "").toLowerCase().includes(q) ||
        poll.authorName.toLowerCase().includes(q) ||
        (poll.orgName || "").toLowerCase().includes(q) ||
        poll.options.some((o) => o.label.toLowerCase().includes(q))
      );
    });

    if (sortBy === "popular") {
      return [...list].sort(
        (a, b) => Number(b.totalVotes || 0) - Number(a.totalVotes || 0),
      );
    }
    return [...list].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [visibleFeedPolls, selectedCategory, searchQuery, sortBy]);

  const stats = useMemo(() => {
    const publicApproved = polls.filter(
      (p) => p.visibility === "public" && p.approvalStatus === "approved",
    );
    const openCount = publicApproved.filter((p) => !isPollClosed(p)).length;
    const totalVotes = publicApproved.reduce(
      (sum, p) => sum + Number(p.totalVotes || 0),
      0,
    );
    return {
      totalPublic: publicApproved.length,
      openCount,
      totalVotes,
    };
  }, [polls]);

  // Standalone Shareable Poll Viewer (/polls/:pollId)
  if (pollId) {
    const targetPoll = polls.find((p) => p.id === pollId);
    const canView = targetPoll
      ? canUserViewPoll(
          targetPoll,
          currentUser,
          memberOrgIds,
          manageableOrgIds,
          enrolledCourseIds,
          true,
        )
      : false;

    return (
      <div className="max-w-3xl mx-auto pb-16">
        <div className="mb-5 flex items-center justify-between gap-3">
          <Link
            to="/polls"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Polls</span>
          </Link>
          {currentUser && (
            <Link
              to="/polls/create"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Poll</span>
            </Link>
          )}
        </div>

        {!targetPoll ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-10 text-center">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
              Poll not found
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
              This poll may have been removed or the link may be incorrect.
            </p>
            <Link
              to="/polls"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-semibold"
            >
              Browse Public Polls
            </Link>
          </div>
        ) : !canView ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-10 text-center">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
              {targetPoll.visibility === "public" &&
              targetPoll.approvalStatus === "pending"
                ? "Poll awaiting Super Admin review"
                : "Restricted poll"}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
              {targetPoll.visibility === "public" &&
              targetPoll.approvalStatus === "pending"
                ? "This public poll is currently in the Super Admin review queue and will open once approved."
                : "You do not have permission to view this poll. Sign in with an authorised account or organisation membership."}
            </p>
            <Link
              to="/polls"
              className="inline-flex items-center px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              Return to Polls
            </Link>
          </div>
        ) : (
          <PlatformPollCard
            poll={targetPoll}
            mode="detail"
            onEdit={handleEditPoll}
            onDelete={() => navigate("/polls")}
          />
        )}

        <div className="mt-16">
          <Footer />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Header Zone */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec] mb-1.5">
            Backpack Polls
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-slate-900 dark:text-white tracking-tight text-balance">
            Community, Organisation &amp; Classroom Polls
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Run instant public polls, organisation elections, live event votes, and classroom check-ins with real-time tallies and one-vote-per-person integrity.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>{stats.openCount} open public polls</span>
            <span aria-hidden="true">·</span>
            <span>{stats.totalVotes.toLocaleString()} total votes cast</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {currentUser && (
            <Link
              to="/polls/manage"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f2232] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Manage Polls</span>
            </Link>
          )}
          <Link
            to={currentUser ? "/polls/create" : "/signup"}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Create Poll</span>
          </Link>
        </div>
      </header>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/70 w-fit">
          {(
            [
              { id: "all", label: "All Polls" },
              { id: "open", label: "Open" },
              { id: "closed", label: "Closed" },
              ...(currentUser
                ? [
                    { id: "organization", label: "My Organisation" },
                    { id: "mine", label: "Created by Me" },
                  ]
                : []),
            ] as { id: PollFeedTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? "bg-white dark:bg-[#10293d] text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search polls or options..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f2232] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f2232] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#0078d4]"
          >
            <option value="All">All Categories</option>
            {POLL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "latest" | "popular")}
            aria-label="Sort polls"
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f2232] text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#0078d4]"
          >
            <option value="latest">Newest First</option>
            <option value="popular">Most Votes</option>
          </select>
        </div>
      </div>

      {/* Main Feed */}
      {isLoadingPolls && filteredPolls.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-60 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] animate-pulse"
            />
          ))}
        </div>
      ) : filteredPolls.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-12 text-center">
          <BarChart3 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            No matching polls found
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {activeTab === "mine"
              ? "You have not created any polls yet. Launch a public, organisation, event, or classroom poll in seconds."
              : "Try adjusting your filters or be the first to create a poll in this category."}
          </p>
          <div className="mt-5">
            <Link
              to={currentUser ? "/polls/create" : "/signup"}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create a Poll</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {filteredPolls.map((poll) => (
            <PlatformPollCard
              key={poll.id}
              poll={poll}
              mode="feed"
              onEdit={handleEditPoll}
            />
          ))}
        </div>
      )}

      <div className="pt-8">
        <Footer />
      </div>
    </div>
  );
};

export default Polls;
