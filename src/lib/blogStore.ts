import { BlogPost, Course, EnrollmentRequest, OrgMember, Organization, User } from "../types";
import { isSuperAdminUser } from "./approval";
import { INITIAL_EDITORIAL_BLOG_POSTS } from "../data/editorialArticles";

export const BLOG_STORAGE_KEY = "bp_blog_posts_v1";
export const BLOG_VISITOR_ID_KEY = "bp_blog_visitor_id_v1";

export function getBlogVisitorId(): string {
  if (typeof window === "undefined") return "guest_server";
  try {
    const existing = window.localStorage.getItem(BLOG_VISITOR_ID_KEY);
    if (existing) return existing;
    const created = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(BLOG_VISITOR_ID_KEY, created);
    return created;
  } catch {
    return "guest_local";
  }
}

export const BLOG_CATEGORIES = [
  "General",
  "Campus News",
  "Study Notes",
  "Research",
  "Announcement",
  "Career & Internships",
  "Events & Highlights",
] as const;

export function normalizeOrgId(id?: string): string {
  if (!id) return "";
  return id.startsWith("org_") ? id.slice(4) : id;
}

export function getUserAffiliatedOrgIds(
  currentUser: User | null | undefined,
  organizations: Organization[],
  courses: Course[],
  orgMembers: OrgMember[],
  enrollmentRequests: EnrollmentRequest[],
): { memberOrgIds: Set<string>; manageableOrgIds: Set<string>; manageableOrgs: Organization[] } {
  const memberOrgIds = new Set<string>();
  const manageableOrgIds = new Set<string>();

  if (!currentUser) {
    return { memberOrgIds, manageableOrgIds, manageableOrgs: [] };
  }

  const addOrg = (set: Set<string>, orgId?: string) => {
    if (!orgId) return;
    set.add(orgId);
    set.add(normalizeOrgId(orgId));
    if (!orgId.startsWith("org_")) set.add(`org_${orgId}`);
  };

  if (currentUser.role === "organization") {
    addOrg(memberOrgIds, currentUser.id);
    addOrg(manageableOrgIds, currentUser.id);
  }

  if (currentUser.orgId) {
    addOrg(memberOrgIds, currentUser.orgId);
    if (currentUser.role === "instructor" || currentUser.role === "org_admin") {
      addOrg(manageableOrgIds, currentUser.orgId);
    }
  }

  for (const org of organizations) {
    if (org.ownerId === currentUser.id || org.id === currentUser.id) {
      addOrg(memberOrgIds, org.id);
      addOrg(manageableOrgIds, org.id);
    }
  }

  const email = currentUser.email?.toLowerCase().trim();
  for (const m of orgMembers) {
    const isMe =
      m.userId === currentUser.id ||
      m.id === currentUser.id ||
      (email && m.email?.toLowerCase().trim() === email);
    if (!isMe || m.status === "invited") continue;

    addOrg(memberOrgIds, m.orgId);
    if (m.role === "instructor") {
      addOrg(manageableOrgIds, m.orgId);
    }
  }

  for (const req of enrollmentRequests) {
    if (
      (req.userId === currentUser.id || req.studentId === currentUser.id) &&
      req.status === "approved"
    ) {
      addOrg(memberOrgIds, req.orgId);
      const course = courses.find((c) => c.id === req.courseId);
      if (course?.orgId) addOrg(memberOrgIds, course.orgId);
    }
  }

  for (const c of courses) {
    if (
      c.instructorId === currentUser.id ||
      c.createdBy === currentUser.id ||
      c.instructors?.includes(currentUser.id)
    ) {
      addOrg(memberOrgIds, c.orgId);
      addOrg(manageableOrgIds, c.orgId);
    }
  }

  const manageableOrgs = organizations.filter(
    (o) => !o.isDeleted && (manageableOrgIds.has(o.id) || manageableOrgIds.has(normalizeOrgId(o.id))),
  );

  return { memberOrgIds, manageableOrgIds, manageableOrgs };
}

export function canUserManagePost(
  post: BlogPost,
  currentUser: User | null | undefined,
  manageableOrgIds: Set<string>,
): boolean {
  if (!currentUser) return false;
  if (isSuperAdminUser(currentUser)) return true;
  if (post.authorId === currentUser.id) return true;

  // Instructors & organization owners can manage their organization's blog posts
  if (post.postKind === "organization" && post.orgId) {
    if (
      manageableOrgIds.has(post.orgId) ||
      manageableOrgIds.has(normalizeOrgId(post.orgId))
    ) {
      return true;
    }
  }
  return false;
}

export function canUserViewPost(
  post: BlogPost,
  currentUser: User | null | undefined,
  memberOrgIds: Set<string>,
  manageableOrgIds: Set<string>,
): boolean {
  if (canUserManagePost(post, currentUser, manageableOrgIds)) return true;

  // Explicit exclusion overrides visibility
  if (currentUser?.id && post.excludedUserIds?.includes(currentUser.id)) {
    return false;
  }

  switch (post.visibility) {
    case "public":
      return true;
    case "members":
      return Boolean(currentUser);
    case "organization":
      if (!currentUser || !post.orgId) return false;
      return (
        memberOrgIds.has(post.orgId) ||
        memberOrgIds.has(normalizeOrgId(post.orgId))
      );
    case "custom":
      if (!currentUser?.id) return false;
      return Boolean(post.allowedUserIds?.includes(currentUser.id));
    case "private":
      return false;
    default:
      return true;
  }
}

export function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (isNaN(ts)) return "Just now";
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function getEmbedVideoUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.startsWith("/shorts/")) {
        const id = u.pathname.split("/shorts/")[1]?.split("/")[0];
        if (id) return `https://www.youtube.com/embed/${id}`;
      }
    }
    if (u.hostname === "youtu.be") {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (u.hostname.includes("vimeo.com")) {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function plainTextFromHtml(raw: string): string {
  if (!raw) return "";
  if (typeof document !== "undefined") {
    const div = document.createElement("div");
    div.innerHTML = raw;
    return (div.textContent || div.innerText || "").trim();
  }
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function estimateReadingTime(rawContent: string): string {
  const text = plainTextFromHtml(rawContent);
  const words = text ? text.split(/\s+/).length : 0;
  const mins = Math.max(1, Math.ceil(words / 200));
  return `${mins} min read`;
}

export function sanitizeBlogHtml(raw: string): string {
  if (!raw) return "";
  // If plain text without HTML tags, convert newlines to paragraphs
  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (!looksLikeHtml) {
    return raw
      .split(/\n{2,}/)
      .map((para) => `<p>${para.replace(/\n/g, "<br/>")}</p>`)
      .join("");
  }

  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/\son\w+\s*=\s*[^\s>]+/gi, "")
    .replace(/javascript:/gi, "");
}

export const INITIAL_SAMPLE_POSTS: BlogPost[] = [
  ...INITIAL_EDITORIAL_BLOG_POSTS,
  {
    id: "post_welcome_journal",
    postKind: "organization",
    isFeatured: false,
    title: "Welcome to Backpack Journal: Stories, Research & Campus Updates",
    subtitle: "Publish articles, study notes, slideshows, and announcements with custom audience controls.",
    coverImage: "/images/backpack-home-hero.jpg",
    content:
      "<p><strong>Backpack Journal</strong> brings together campus announcements, instructor insights, and student reflections in one clean editorial space.</p><ul><li>Write formatted articles with headings, bold/italic emphasis, lists, and indentation, or import an existing text document.</li><li>Attach images, videos, downloadable documents, or multi-slide decks.</li><li>Choose exactly who sees each post, from public articles to organization-only updates or selected peers.</li></ul>",
    category: "Announcement",
    tags: ["Backpack", "Community", "Guidelines"],
    authorId: "backpack_editorial",
    authorName: "Backpack Academic Network",
    authorRole: "organization",
    orgId: "backpack_editorial",
    orgName: "Backpack Academic Network",
    mediaLayout: "none",
    media: [],
    visibility: "public",
    allowedUserIds: [],
    excludedUserIds: [],
    likes: [],
    comments: [
      {
        id: "cmt_welcome_1",
        postId: "post_welcome_journal",
        authorId: "backpack_editorial",
        authorName: "Backpack Editorial",
        authorRole: "instructor",
        text: "Instructors can also create and manage posts on behalf of their institutions from the composer.",
        createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      },
    ],
    sharesCount: 2,
    approvalStatus: "approved",
    approvedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    approvedBy: "system",
    createdAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
  },
];
