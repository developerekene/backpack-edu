import type { Organization, OrgMember, User } from "../types";

export const FULL_INSTITUTION_ADMIN_PERMISSIONS: string[] = [
  "profile_edit",
  "admissions_manage",
  "course_create",
  "course_edit",
  "attendance_edit",
  "member_manage",
  "payroll_manage",
  "events_manage",
  "domain_manage",
];

const INACTIVE_MEMBER_STATUSES = new Set<string>([
  "removed",
  "ended",
  "graduated",
  "completed",
]);

export function normalizeOrgIdCandidates(orgId?: string | null): string[] {
  const clean = String(orgId || "").trim();
  if (!clean) return [];
  const stripped = clean.replace(/^org_/, "");
  const out = new Set<string>([clean, stripped]);
  if (stripped) {
    out.add(`org_${stripped}`);
  }
  return Array.from(out);
}

export function getOrgIdVariants(
  org: Pick<Organization, "id" | "ownerId"> | null | undefined,
): string[] {
  if (!org) return [];
  const out = new Set<string>();
  normalizeOrgIdCandidates(org.id).forEach((v) => out.add(v));
  normalizeOrgIdCandidates(org.ownerId).forEach((v) => out.add(v));
  return Array.from(out);
}

export function doesOrgMatchId(
  org: Pick<Organization, "id" | "ownerId"> | null | undefined,
  targetOrgId?: string | null,
): boolean {
  if (!org || !targetOrgId) return false;
  const orgVariants = new Set(getOrgIdVariants(org));
  return normalizeOrgIdCandidates(targetOrgId).some((candidate) =>
    orgVariants.has(candidate),
  );
}

export function isOrgMemberAdmin(
  member: Pick<OrgMember, "role" | "isOrgAdmin" | "status"> | null | undefined,
): boolean {
  if (!member) return false;
  if (member.status && INACTIVE_MEMBER_STATUSES.has(member.status)) {
    return false;
  }
  return Boolean(
    member.isOrgAdmin ||
      member.role === "org_admin" ||
      member.role === "admin",
  );
}

export function isUserMemberMatch(
  user: Pick<User, "id" | "email"> | null | undefined,
  member: Pick<OrgMember, "id" | "userId" | "email"> | null | undefined,
): boolean {
  if (!user || !member) return false;
  if (user.id && (member.userId === user.id || member.id === user.id)) {
    return true;
  }
  const userEmail = user.email?.trim().toLowerCase();
  const memberEmail = member.email?.trim().toLowerCase();
  return Boolean(userEmail && memberEmail && userEmail === memberEmail);
}

export function isUserOrgOwner(
  user: Pick<User, "id" | "role"> | null | undefined,
  org: Pick<Organization, "id" | "ownerId"> | null | undefined,
): boolean {
  if (!user || !org) return false;
  if (user.role !== "organization") return false;
  return doesOrgMatchId(org, user.id);
}

export function isUserAdminForOrg(
  user: User | null | undefined,
  org: Organization | null | undefined,
  orgMembers: OrgMember[] = [],
): boolean {
  if (!user || !org || org.isDeleted) return false;

  if (doesOrgMatchId(org, user.id)) return true;

  if (user.role === "org_admin" && user.orgId && doesOrgMatchId(org, user.orgId)) {
    return true;
  }

  if (Array.isArray(org.adminUserIds) && org.adminUserIds.includes(user.id)) {
    return true;
  }

  const userEmail = user.email?.trim().toLowerCase();
  if (
    Array.isArray(org.admins) &&
    org.admins.some(
      (a) =>
        (a.userId && a.userId === user.id) ||
        (userEmail && a.email?.trim().toLowerCase() === userEmail),
    )
  ) {
    return true;
  }

  return orgMembers.some(
    (m) =>
      isUserMemberMatch(user, m) &&
      doesOrgMatchId(org, m.orgId) &&
      isOrgMemberAdmin(m),
  );
}

export function getUserAdminOrgs(
  user: User | null | undefined,
  organizations: Organization[] = [],
  orgMembers: OrgMember[] = [],
): Organization[] {
  if (!user) return [];
  const seen = new Set<string>();
  const result: Organization[] = [];

  for (const org of organizations) {
    if (!org || org.isDeleted) continue;
    if (isUserAdminForOrg(user, org, orgMembers) && !seen.has(org.id)) {
      seen.add(org.id);
      result.push(org);
    }
  }
  return result;
}

export function getUserAdminOrgIds(
  user: User | null | undefined,
  organizations: Organization[] = [],
  orgMembers: OrgMember[] = [],
): Set<string> {
  const ids = new Set<string>();
  if (!user) return ids;

  if (user.role === "organization") {
    normalizeOrgIdCandidates(user.id).forEach((v) => ids.add(v));
  }
  if (user.role === "org_admin" && user.orgId) {
    normalizeOrgIdCandidates(user.orgId).forEach((v) => ids.add(v));
  }

  const adminOrgs = getUserAdminOrgs(user, organizations, orgMembers);
  adminOrgs.forEach((org) => {
    getOrgIdVariants(org).forEach((v) => ids.add(v));
  });

  orgMembers.forEach((m) => {
    if (isUserMemberMatch(user, m) && isOrgMemberAdmin(m) && m.orgId) {
      normalizeOrgIdCandidates(m.orgId).forEach((v) => ids.add(v));
    }
  });

  return ids;
}

export function isUserOrgAdmin(
  user: User | null | undefined,
  organizations: Organization[] = [],
  orgMembers: OrgMember[] = [],
  targetOrgId?: string | null,
): boolean {
  if (!user) return false;
  const adminOrgIds = getUserAdminOrgIds(user, organizations, orgMembers);
  if (targetOrgId) {
    return normalizeOrgIdCandidates(targetOrgId).some((candidate) =>
      adminOrgIds.has(candidate),
    );
  }
  return adminOrgIds.size > 0;
}

export function isInstructorOrgAdmin(
  user: User | null | undefined,
  organizations: Organization[] = [],
  orgMembers: OrgMember[] = [],
): boolean {
  if (!user || user.role !== "instructor") return false;
  return isUserOrgAdmin(user, organizations, orgMembers);
}

export function getUserAdminTitleForOrg(
  user: User | null | undefined,
  org: Organization | null | undefined,
  orgMembers: OrgMember[] = [],
): string | undefined {
  if (!user || !org) return undefined;
  const userEmail = user.email?.trim().toLowerCase();
  const matchedAdmin = org.admins?.find(
    (a) =>
      (a.userId && a.userId === user.id) ||
      (userEmail && a.email?.trim().toLowerCase() === userEmail),
  );
  if (matchedAdmin?.adminTitle) return matchedAdmin.adminTitle;

  const matchedMember = orgMembers.find(
    (m) =>
      isUserMemberMatch(user, m) &&
      doesOrgMatchId(org, m.orgId) &&
      isOrgMemberAdmin(m),
  );
  return matchedMember?.adminTitle;
}
