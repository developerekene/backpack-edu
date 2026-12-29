import {
  PlatformPoll,
  PollFormat,
  PollOption,
  PollVoteRecord,
  User,
} from "../types";
import { isSuperAdminUser } from "./approval";
import { normalizeOrgId } from "./blogStore";

export const POLL_STORAGE_KEY = "bp_platform_polls_v1";
export const POLL_MY_VOTES_STORAGE_KEY = "bp_platform_poll_my_votes_v1";
export const POLL_VISITOR_ID_KEY = "bp_poll_visitor_id_v1";

export const POLL_CATEGORIES = [
  "General",
  "Community & Culture",
  "Education & Campus",
  "Events & Conferences",
  "Technology & Product",
  "Governance & Elections",
  "Feedback & Research",
] as const;

export const POLL_FORMAT_META: Record<
  PollFormat,
  { label: string; shortLabel: string; description: string }
> = {
  single_choice: {
    label: "Single Choice",
    shortLabel: "Single choice",
    description: "Voters pick one option from your list.",
  },
  multiple_choice: {
    label: "Multiple Choice",
    shortLabel: "Multi-select",
    description: "Voters can choose multiple options up to your limit.",
  },
  yes_no: {
    label: "Yes / No",
    shortLabel: "Yes / No",
    description: "Quick binary decision poll.",
  },
  rating: {
    label: "1–5 Rating",
    shortLabel: "Rating",
    description: "Collect structured 1-to-5 feedback scores.",
  },
};

export function getPollVisitorId(): string {
  if (typeof window === "undefined") return "guest_server";
  try {
    const existing = window.localStorage.getItem(POLL_VISITOR_ID_KEY);
    if (existing) return existing;
    const created = `pv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    window.localStorage.setItem(POLL_VISITOR_ID_KEY, created);
    return created;
  } catch {
    return "pv_local";
  }
}

export function getEffectiveVoterId(currentUser?: User | null): string {
  if (currentUser?.id) return currentUser.id;
  return getPollVisitorId();
}

export function isPollClosed(poll: PlatformPoll, nowMs = Date.now()): boolean {
  if (poll.isClosed) return true;
  if (!poll.closesAt) return false;
  const closeTime = new Date(poll.closesAt).getTime();
  return Number.isFinite(closeTime) && nowMs >= closeTime;
}

export function formatPollTimeRemaining(
  poll: PlatformPoll,
  nowMs = Date.now(),
): string {
  if (poll.isClosed) return "Closed";
  if (!poll.closesAt) return "Open";
  const closeTime = new Date(poll.closesAt).getTime();
  if (!Number.isFinite(closeTime)) return "Open";
  const diff = closeTime - nowMs;
  if (diff <= 0) return "Closed";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m left`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h left`;
  const days = Math.ceil(hours / 24);
  return `${days}d left`;
}

export function formatPollRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return "Just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function canUserManagePoll(
  poll: PlatformPoll,
  currentUser: User | null | undefined,
  manageableOrgIds: Set<string>,
): boolean {
  if (!currentUser) return false;
  if (isSuperAdminUser(currentUser)) return true;
  if (poll.authorId === currentUser.id) return true;
  if (poll.postKind === "organization" && poll.orgId) {
    if (
      manageableOrgIds.has(poll.orgId) ||
      manageableOrgIds.has(normalizeOrgId(poll.orgId))
    ) {
      return true;
    }
  }
  return false;
}

export function canUserViewPoll(
  poll: PlatformPoll,
  currentUser: User | null | undefined,
  memberOrgIds: Set<string>,
  manageableOrgIds: Set<string>,
  enrolledCourseIds?: Set<string>,
  isDirectLink = false,
): boolean {
  if (canUserManagePoll(poll, currentUser, manageableOrgIds)) return true;

  // Public polls must be approved by Super Admin before appearing to others
  if (poll.visibility === "public" && poll.approvalStatus !== "approved") {
    return false;
  }

  switch (poll.visibility) {
    case "public":
      return true;
    case "unlisted":
      return isDirectLink;
    case "members":
      return Boolean(currentUser);
    case "organization":
      if (!currentUser || !poll.orgId) return false;
      return (
        memberOrgIds.has(poll.orgId) ||
        memberOrgIds.has(normalizeOrgId(poll.orgId))
      );
    case "course":
      if (isDirectLink && Boolean(currentUser)) return true;
      if (!currentUser || !poll.courseId) return false;
      return Boolean(enrolledCourseIds?.has(poll.courseId));
    case "event":
    case "live_room":
      return isDirectLink || Boolean(currentUser);
    default:
      return false;
  }
}

export function canViewPollResults(
  poll: PlatformPoll,
  hasVoted: boolean,
  canManage: boolean,
  nowMs = Date.now(),
): boolean {
  if (canManage) return true;
  const closed = isPollClosed(poll, nowMs);
  if (closed) return true;
  if (poll.resultVisibility === "always") return true;
  if (poll.resultVisibility === "after_vote") return hasVoted;
  return false; // after_close
}

export function getDefaultOptionsForFormat(format: PollFormat): PollOption[] {
  if (format === "yes_no") {
    return [
      { id: "opt_yes", label: "Yes", voteCount: 0 },
      { id: "opt_no", label: "No", voteCount: 0 },
    ];
  }
  if (format === "rating") {
    return [
      { id: "rate_1", label: "1 — Poor", voteCount: 0 },
      { id: "rate_2", label: "2 — Fair", voteCount: 0 },
      { id: "rate_3", label: "3 — Good", voteCount: 0 },
      { id: "rate_4", label: "4 — Very Good", voteCount: 0 },
      { id: "rate_5", label: "5 — Excellent", voteCount: 0 },
    ];
  }
  return [
    { id: "opt_1", label: "", voteCount: 0 },
    { id: "opt_2", label: "", voteCount: 0 },
  ];
}

export function getPollRatingAverage(poll: PlatformPoll): number | null {
  if (poll.format !== "rating") return null;
  let weightedSum = 0;
  let total = 0;
  poll.options.forEach((opt, idx) => {
    const score = idx + 1;
    const count = Number(opt.voteCount || 0);
    weightedSum += score * count;
    total += count;
  });
  if (total === 0) return null;
  return Number((weightedSum / total).toFixed(2));
}

export function getOptionPercentage(
  optionVotes: number,
  poll: PlatformPoll,
): number {
  const denom =
    poll.format === "multiple_choice"
      ? Math.max(
          poll.totalVotes || 0,
          poll.options.reduce((s, o) => s + Number(o.voteCount || 0), 0) > 0
            ? poll.totalVotes || 1
            : 0,
        )
      : poll.options.reduce((s, o) => s + Number(o.voteCount || 0), 0);
  if (denom <= 0) return 0;
  return Math.min(100, Math.round((Number(optionVotes || 0) / denom) * 100));
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPollCsv(
  poll: PlatformPoll,
  votes: PollVoteRecord[],
): string {
  const lines: string[] = [];
  lines.push(["Poll Question", escapeCsvCell(poll.question)].join(","));
  lines.push(["Category", escapeCsvCell(poll.category || "General")].join(","));
  lines.push(["Format", escapeCsvCell(POLL_FORMAT_META[poll.format].label)].join(","));
  lines.push(["Visibility", escapeCsvCell(poll.visibility)].join(","));
  lines.push(["Total Voters", String(poll.totalVotes || 0)].join(","));
  lines.push(["Status", isPollClosed(poll) ? "Closed" : "Open"].join(","));
  lines.push("");
  lines.push(["Option", "Votes", "Percentage"].join(","));
  for (const opt of poll.options) {
    const pct = getOptionPercentage(opt.voteCount, poll);
    lines.push([escapeCsvCell(opt.label), String(opt.voteCount || 0), `${pct}%`].join(","));
  }

  if (!poll.isAnonymous && votes.length > 0) {
    const labelById = new Map(poll.options.map((o) => [o.id, o.label]));
    lines.push("");
    lines.push(["Voter Name", "Voter Role", "Selected Options", "Submitted At"].join(","));
    for (const v of votes) {
      const selected = (v.optionIds || [])
        .map((id) => labelById.get(id) || id)
        .join(" | ");
      lines.push(
        [
          escapeCsvCell(v.voterName || "Signed-in User"),
          escapeCsvCell(v.voterRole || "member"),
          escapeCsvCell(selected),
          escapeCsvCell(v.updatedAt || v.createdAt),
        ].join(","),
      );
    }
  }

  return lines.join("\n");
}

export function downloadPollCsv(
  poll: PlatformPoll,
  votes: PollVoteRecord[],
): void {
  if (typeof window === "undefined") return;
  const csv = buildPollCsv(poll, votes);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const slug = poll.question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backpack-poll-${slug || poll.id}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const INITIAL_SAMPLE_POLLS: PlatformPoll[] = [
  {
    id: "poll_welcome_backpack_community",
    postKind: "organization",
    question: "Which Backpack experience do you use most each week?",
    description:
      "Help shape our next set of product improvements across live sessions, classes, journals, and community polls.",
    format: "single_choice",
    options: [
      { id: "opt_live_events", label: "Live Events, Summits & Webinars", voteCount: 0 },
      { id: "opt_classes", label: "Live Classrooms & Courses", voteCount: 0 },
      { id: "opt_journal", label: "Reading & Publishing on Backpack Journal", voteCount: 0 },
      { id: "opt_admin", label: "School Administration & Attendance", voteCount: 0 },
    ],
    category: "Community & Culture",
    tags: ["community", "feedback", "backpack"],
    authorId: "backpack_official",
    authorName: "Backpack Editorial",
    authorRole: "super_admin",
    orgId: "backpack_editorial",
    orgName: "Backpack Official",
    visibility: "public",
    resultVisibility: "after_vote",
    requireSignIn: false,
    isAnonymous: true,
    allowVoteChange: true,
    totalVotes: 0,
    totalSelections: 0,
    sharesCount: 0,
    isFeatured: true,
    approvalStatus: "approved",
    createdAt: "2026-04-01T09:00:00.000Z",
    approvedAt: "2026-04-01T09:00:00.000Z",
  },
];
