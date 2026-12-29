import { AbuseReportStatus, AppEvent, BlogPost, Course, Organization, OrgMember, User } from "../types";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export function isSuperAdminUser(
  user?: { email?: string | null; role?: string | null } | null,
): boolean {
  if (!user) return false;
  if (user.role === "super_admin") return true;
  return (user.email || "").trim().toLowerCase() === "ekenehq@gmail.com";
}

export function getCourseApprovalStatus(
  course?: Pick<Course, "approvalStatus"> | null,
): ApprovalStatus {
  if (!course) return "pending";
  if (course.approvalStatus === "approved") return "approved";
  if (course.approvalStatus === "rejected") return "rejected";
  return "pending";
}

export function isCourseApproved(
  course?: Pick<Course, "approvalStatus"> | null,
): boolean {
  return getCourseApprovalStatus(course) === "approved";
}

export function getEventApprovalStatus(
  event?: Pick<AppEvent, "approvalStatus"> | null,
): ApprovalStatus {
  if (!event) return "pending";
  if (event.approvalStatus === "approved") return "approved";
  if (event.approvalStatus === "rejected") return "rejected";
  return "pending";
}

export function isEventApproved(
  event?: Pick<AppEvent, "approvalStatus"> | null,
): boolean {
  return getEventApprovalStatus(event) === "approved";
}

export function getBlogApprovalStatus(
  post?: Pick<BlogPost, "approvalStatus"> | null,
): ApprovalStatus {
  if (!post) return "pending";
  if (post.approvalStatus === "approved") return "approved";
  if (post.approvalStatus === "rejected") return "rejected";
  return "pending";
}

export function isBlogApproved(
  post?: Pick<BlogPost, "approvalStatus"> | null,
): boolean {
  return getBlogApprovalStatus(post) === "approved";
}

export function getAbuseReportStatusLabel(status?: AbuseReportStatus): string {
  switch (status) {
    case "under_review":
      return "Under Review";
    case "resolved":
      return "Resolved";
    case "dismissed":
      return "Dismissed";
    default:
      return "Open";
  }
}

export function canManageOrPreviewCourse(
  course: Course | null | undefined,
  currentUser: User | null | undefined,
  organizations: Organization[] = [],
  orgMembers: OrgMember[] = [],
): boolean {
  if (!course || !currentUser) return false;
  if (isSuperAdminUser(currentUser)) return true;

  const uid = currentUser.id;
  if (
    course.createdBy === uid ||
    course.instructorId === uid ||
    (Array.isArray(course.instructors) && course.instructors.includes(uid)) ||
    course.orgId === uid ||
    course.orgId === `org_${uid}`
  ) {
    return true;
  }

  const ownsOrAdminsOrg = organizations.some(
    (o) =>
      (o.id === course.orgId ||
        o.ownerId === course.orgId ||
        `org_${o.ownerId}` === course.orgId ||
        `org_${o.id}` === course.orgId) &&
      (o.ownerId === uid ||
        o.id === uid ||
        (Array.isArray(o.adminUserIds) && o.adminUserIds.includes(uid)) ||
        (Array.isArray(o.admins) &&
          o.admins.some(
            (a) =>
              a.userId === uid ||
              (!!currentUser.email &&
                a.email?.toLowerCase() === currentUser.email.toLowerCase()),
          ))),
  );
  if (ownsOrAdminsOrg) return true;

  const normalizedOrgId = course.orgId?.replace(/^org_/, "");
  return orgMembers.some(
    (m) =>
      m.status !== "removed" &&
      m.status !== "ended" &&
      (m.userId === uid ||
        (!!currentUser.email &&
          m.email?.toLowerCase() === currentUser.email.toLowerCase())) &&
      (m.orgId === course.orgId ||
        m.orgId === normalizedOrgId ||
        `org_${m.orgId}` === course.orgId) &&
      (Boolean(m.isOrgAdmin) ||
        m.role === "org_admin" ||
        m.role === "admin" ||
        (m.status === "active" &&
          (m.role === "instructor" ||
            (m.assignedCourses || []).includes(course.id)))),
  );
}

export function isEventOrganizer(
  event: AppEvent | null | undefined,
  currentUser: User | null | undefined,
  organizations: Organization[] = [],
  orgMembers: OrgMember[] = [],
): boolean {
  if (!event || !currentUser) return false;
  if (isSuperAdminUser(currentUser)) return true;

  const uid = currentUser.id;
  const normalizedEmail = currentUser.email?.trim().toLowerCase();

  if (
    event.createdBy?.id === uid ||
    event.storageUid === uid ||
    event.facilitatorId === uid ||
    event.orgId === uid ||
    event.orgId === `org_${uid}` ||
    (event.facilitators || []).some(
      (f) =>
        f.id === uid ||
        (normalizedEmail && f.email?.trim().toLowerCase() === normalizedEmail),
    )
  ) {
    return true;
  }

  const orgMatches = organizations.some(
    (o) =>
      (o.id === event.orgId ||
        o.ownerId === event.orgId ||
        o.ownerId === event.storageUid ||
        `org_${o.ownerId}` === event.orgId) &&
      (o.ownerId === uid ||
        o.id === uid ||
        (Array.isArray(o.adminUserIds) && o.adminUserIds.includes(uid)) ||
        (Array.isArray(o.admins) &&
          o.admins.some(
            (a) =>
              a.userId === uid ||
              (normalizedEmail &&
                a.email?.trim().toLowerCase() === normalizedEmail),
          ))),
  );
  if (orgMatches) return true;

  if (event.orgId && orgMembers.length > 0) {
    const normalizedOrgId = event.orgId.replace(/^org_/, "");
    return orgMembers.some(
      (m) =>
        m.status !== "removed" &&
        m.status !== "ended" &&
        (Boolean(m.isOrgAdmin) ||
          m.role === "org_admin" ||
          m.role === "admin") &&
        (m.userId === uid ||
          (normalizedEmail &&
            m.email?.trim().toLowerCase() === normalizedEmail)) &&
        (m.orgId === event.orgId ||
          m.orgId === normalizedOrgId ||
          `org_${m.orgId}` === event.orgId),
    );
  }

  return false;
}
