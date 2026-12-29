import type {
  BasicEducationConfig,
  Course,
  EnrollmentRequest,
  HigherEducationConfig,
  Organization,
  OrgMember,
  User,
} from "../types";
import {
  createBasicEducationConfigFromPreset,
  inferCountryCodeFromLocation,
} from "../data/basicEducationPresets";
import { createHigherEducationConfigFromPreset } from "../data/higherEducationPresets";
import {
  doesOrgMatchId,
  getUserAdminOrgs,
  isOrgMemberAdmin,
  isUserOrgAdmin,
} from "./orgPermissions";
import { isSuperAdminUser } from "./approval";

/**
 * Strictly checks whether an organization belongs to the Higher Education institution category.
 * Never falls back to checking the presence of a legacy higherEducationConfig object.
 */
export function isHigherEducationOrg(
  org?: Pick<Organization, "orgType" | "isDeleted"> | null,
): boolean {
  return Boolean(org && !org.isDeleted && org.orgType === "higher");
}

/**
 * Strictly checks whether the current user is a Higher Education institution account
 * (owner of an orgType === "higher" institution account, or an explicit admin of an orgType === "higher" institution).
 * Returns false for Basic Education orgs, Vocational orgs, students, independent instructors, and unaffiliated accounts.
 */
export function isHigherEducationInstitutionAccount(
  user: User | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
): boolean {
  if (!user) return false;

  // Organization account: strictly determined by its own organization's category
  if (user.role === "organization") {
    const ownedOrg = organizations.find(
      (o) =>
        !o.isDeleted &&
        (o.ownerId === user.id || o.id === user.id || o.id === `org_${user.id}`),
    );
    if (ownedOrg) {
      return isHigherEducationOrg(ownedOrg);
    }
    return user.orgType === "higher";
  }

  // Dedicated org_admin account: strictly determined by its assigned Higher Education org
  if (user.role === "org_admin") {
    if (user.orgId) {
      const assignedOrg = organizations.find(
        (o) => !o.isDeleted && doesOrgMatchId(o, user.orgId),
      );
      if (assignedOrg) return isHigherEducationOrg(assignedOrg);
    }
    return getUserAdminOrgs(user, organizations, orgMembers).some((o) =>
      isHigherEducationOrg(o),
    );
  }

  // Explicitly appointed org admin of a Higher Education institution (e.g., instructor promoted to Higher Ed org admin)
  if (user.role === "instructor") {
    return getUserAdminOrgs(user, organizations, orgMembers).some((o) =>
      isHigherEducationOrg(o),
    );
  }

  return false;
}

/**
 * Returns ONLY the Higher Education institutions (orgType === "higher") that the given user
 * owns, administers, is an active member of, or is enrolled in via an approved course enrollment.
 * If the user is a Basic or Vocational organization account, always returns [].
 */
export function getUserHigherEducationOrgs(
  user: User | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
  courses: Course[] = [],
  enrollmentRequests: EnrollmentRequest[] = [],
): Organization[] {
  if (!user) return [];

  // Organization accounts are strictly scoped to their own institution only
  if (user.role === "organization") {
    const ownedOrg = organizations.find(
      (o) =>
        !o.isDeleted &&
        (o.ownerId === user.id || o.id === user.id || o.id === `org_${user.id}`),
    );
    if (!ownedOrg) return [];
    return isHigherEducationOrg(ownedOrg) ? [ownedOrg] : [];
  }

  const higherOrgs = organizations.filter((o) => isHigherEducationOrg(o));
  if (higherOrgs.length === 0) return [];

  const uid = user.id || "";
  const emailLower = (user.email || "").trim().toLowerCase();

  const enrolledCourseIds = new Set<string>(
    enrollmentRequests
      .filter(
        (req) =>
          req.status === "approved" &&
          ((uid && req.userId === uid) ||
            (emailLower && (req.userEmail || "").trim().toLowerCase() === emailLower)),
      )
      .map((req) => req.courseId),
  );

  const enrolledOrgIds = new Set<string>();
  courses.forEach((c) => {
    if (c.orgId && enrolledCourseIds.has(c.id)) {
      enrolledOrgIds.add(c.orgId);
    }
  });

  return higherOrgs.filter((org) => {
    if (
      (uid &&
        (org.ownerId === uid ||
          org.id === uid ||
          org.id === `org_${uid}`)) ||
      (user.orgId && doesOrgMatchId(org, user.orgId))
    ) {
      return true;
    }

    if (
      (uid && (org.adminUserIds || []).includes(uid)) ||
      (org.admins || []).some(
        (a) =>
          (uid && a.userId === uid) ||
          (emailLower && (a.email || "").trim().toLowerCase() === emailLower),
      )
    ) {
      return true;
    }

    const hasActiveMembership = orgMembers.some(
      (m) =>
        doesOrgMatchId(org, m.orgId) &&
        m.status !== "removed" &&
        m.status !== "ended" &&
        ((uid && (m.userId === uid || m.id === uid)) ||
          (emailLower && (m.email || "").trim().toLowerCase() === emailLower)),
    );
    if (hasActiveMembership) return true;

    for (const enrolledOrgId of enrolledOrgIds) {
      if (doesOrgMatchId(org, enrolledOrgId)) return true;
    }

    return false;
  });
}

/**
 * Returns true if the current user is on a Higher Education institution account.
 */
export function userHasHigherEducationAccess(
  user: User | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
): boolean {
  return isHigherEducationInstitutionAccount(user, organizations, orgMembers);
}

/**
 * Strictly checks whether an organization belongs to the Basic Education institution category.
 * Never falls back to checking the presence of a legacy basicEducationConfig object.
 */
export function isBasicEducationOrg(
  org?: Pick<Organization, "orgType" | "isDeleted"> | null,
): boolean {
  return Boolean(org && !org.isDeleted && org.orgType === "basic");
}

/**
 * Strictly checks whether the current user is a Basic Education institution account
 * (owner of an orgType === "basic" institution account, or an explicit admin of an orgType === "basic" institution).
 * Returns false for Higher Education orgs, Vocational orgs, students, independent instructors, and unaffiliated accounts.
 */
export function isBasicEducationInstitutionAccount(
  user: User | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
): boolean {
  if (!user) return false;

  // Organization account: strictly determined by its own organization's category
  if (user.role === "organization") {
    const ownedOrg = organizations.find(
      (o) =>
        !o.isDeleted &&
        (o.ownerId === user.id || o.id === user.id || o.id === `org_${user.id}`),
    );
    if (ownedOrg) {
      return isBasicEducationOrg(ownedOrg);
    }
    return user.orgType === "basic";
  }

  // Dedicated org_admin account: strictly determined by its assigned Basic Education org
  if (user.role === "org_admin") {
    if (user.orgId) {
      const assignedOrg = organizations.find(
        (o) => !o.isDeleted && doesOrgMatchId(o, user.orgId),
      );
      if (assignedOrg) return isBasicEducationOrg(assignedOrg);
    }
    return getUserAdminOrgs(user, organizations, orgMembers).some((o) =>
      isBasicEducationOrg(o),
    );
  }

  // Explicitly appointed org admin of a Basic Education institution
  if (user.role === "instructor") {
    return getUserAdminOrgs(user, organizations, orgMembers).some((o) =>
      isBasicEducationOrg(o),
    );
  }

  return false;
}

/**
 * Returns ONLY the Basic Education institutions (orgType === "basic") that the given user
 * owns, administers, is an active member of, is enrolled in via an approved course enrollment,
 * or appears in the class-arm student roster of.
 * If the user is a Higher Education or Vocational organization account, always returns [].
 */
export function getUserBasicEducationOrgs(
  user: User | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
  courses: Course[] = [],
  enrollmentRequests: EnrollmentRequest[] = [],
): Organization[] {
  if (!user) return [];

  // Organization accounts are strictly scoped to their own institution only
  if (user.role === "organization") {
    const ownedOrg = organizations.find(
      (o) =>
        !o.isDeleted &&
        (o.ownerId === user.id || o.id === user.id || o.id === `org_${user.id}`),
    );
    if (!ownedOrg) return [];
    return isBasicEducationOrg(ownedOrg) ? [ownedOrg] : [];
  }

  const basicOrgs = organizations.filter((o) => isBasicEducationOrg(o));
  if (basicOrgs.length === 0) return [];

  const uid = user.id || "";
  const emailLower = (user.email || "").trim().toLowerCase();

  const enrolledCourseIds = new Set<string>(
    enrollmentRequests
      .filter(
        (req) =>
          req.status === "approved" &&
          ((uid && req.userId === uid) ||
            (emailLower && (req.userEmail || "").trim().toLowerCase() === emailLower)),
      )
      .map((req) => req.courseId),
  );

  const enrolledOrgIds = new Set<string>();
  courses.forEach((c) => {
    if (c.orgId && enrolledCourseIds.has(c.id)) {
      enrolledOrgIds.add(c.orgId);
    }
  });

  return basicOrgs.filter((org) => {
    if (
      (uid &&
        (org.ownerId === uid ||
          org.id === uid ||
          org.id === `org_${uid}`)) ||
      (user.orgId && doesOrgMatchId(org, user.orgId))
    ) {
      return true;
    }

    if (
      (uid && (org.adminUserIds || []).includes(uid)) ||
      (org.admins || []).some(
        (a) =>
          (uid && a.userId === uid) ||
          (emailLower && (a.email || "").trim().toLowerCase() === emailLower),
      )
    ) {
      return true;
    }

    const hasActiveMembership = orgMembers.some(
      (m) =>
        doesOrgMatchId(org, m.orgId) &&
        m.status !== "removed" &&
        m.status !== "ended" &&
        ((uid && (m.userId === uid || m.id === uid)) ||
          (emailLower && (m.email || "").trim().toLowerCase() === emailLower)),
    );
    if (hasActiveMembership) return true;

    for (const enrolledOrgId of enrolledOrgIds) {
      if (doesOrgMatchId(org, enrolledOrgId)) return true;
    }

    const rosterMatch = (org.basicEducationConfig?.classes || []).some((cls) =>
      (cls.arms || []).some((arm) =>
        (arm.students || []).some(
          (s) =>
            (uid && s.id === uid) ||
            (emailLower && (s.email || "").trim().toLowerCase() === emailLower),
        ),
      ),
    );
    return rosterMatch;
  });
}

/**
 * Returns true if the current user is on a Basic Education institution account.
 */
export function userHasBasicEducationAccess(
  user: User | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
): boolean {
  return isBasicEducationInstitutionAccount(user, organizations, orgMembers);
}

/**
 * Returns true if the institution category requires Academic Setup
 * (Basic Education System Preset or Higher Education Academic Structure & Governance).
 */
export function requiresAcademicSetup(
  orgOrType?: Pick<Organization, "orgType"> | "basic" | "higher" | "vocational" | null,
): boolean {
  const orgType =
    typeof orgOrType === "string" ? orgOrType : orgOrType?.orgType;
  return orgType === "basic" || orgType === "higher";
}

/**
 * Returns the human-readable title of the Academic Setup required for an institution category.
 */
export function getAcademicSetupTitle(
  orgType?: "basic" | "higher" | "vocational" | string,
): string {
  if (orgType === "higher") {
    return "Higher Education Academic Structure & Governance";
  }
  return "Basic Education System Preset";
}

/**
 * Returns true if the Higher Education configuration has at least one catalog course
 * configured inside a faculty -> department -> program.
 */
export function hasHigherEdCatalogCourse(
  config?: HigherEducationConfig | null,
): boolean {
  if (!config || !Array.isArray(config.faculties)) return false;
  return config.faculties.some((fac) =>
    (fac.departments || []).some((dept) =>
      (dept.programs || []).some((prog) => (prog.courses || []).length > 0),
    ),
  );
}

/**
 * Checks whether an institution has completed its Academic Setup.
 * Vocational institutions do not require Academic Setup (always returns true).
 * Basic institutions must configure classes and sessions; Higher Education institutions
 * must configure sessions and at least one catalog course before opening the course creator.
 */
export function isAcademicSetupComplete(
  org?: Organization | null,
  ownerFallbackUser?: User | null,
): boolean {
  if (!org) {
    if (
      ownerFallbackUser?.role === "organization" &&
      requiresAcademicSetup(ownerFallbackUser.orgType)
    ) {
      if (ownerFallbackUser.orgType === "higher") {
        return (
          ownerFallbackUser.academicSetupCompleted === true &&
          hasHigherEdCatalogCourse(ownerFallbackUser.higherEducationConfig)
        );
      }
      return ownerFallbackUser.academicSetupCompleted === true;
    }
    return true;
  }

  if (!requiresAcademicSetup(org.orgType)) {
    return true;
  }

  if (org.orgType === "higher") {
    const higherCfg =
      org.higherEducationConfig || ownerFallbackUser?.higherEducationConfig;
    const isMarkedComplete =
      org.academicSetupCompleted === true ||
      (org.academicSetupCompleted !== false &&
        ownerFallbackUser &&
        (ownerFallbackUser.id === org.ownerId || ownerFallbackUser.id === org.id) &&
        ownerFallbackUser.academicSetupCompleted === true);
    return Boolean(
      isMarkedComplete &&
        higherCfg &&
        (higherCfg.sessions?.length || 0) > 0 &&
        hasHigherEdCatalogCourse(higherCfg),
    );
  }

  if (org.academicSetupCompleted === true) {
    if (org.orgType === "basic") {
      return Boolean(
        org.basicEducationConfig &&
          (org.basicEducationConfig.classes?.length || 0) > 0 &&
          (org.basicEducationConfig.sessions?.length || 0) > 0,
      );
    }
    return true;
  }

  if (org.academicSetupCompleted === false) {
    return false;
  }

  if (
    ownerFallbackUser &&
    (ownerFallbackUser.id === org.ownerId || ownerFallbackUser.id === org.id) &&
    ownerFallbackUser.academicSetupCompleted === true
  ) {
    return true;
  }

  return false;
}

/**
 * Checks whether the given user has admin permissions to complete Academic Setup for an organization.
 */
export function canUserCompleteAcademicSetup(
  user: User | null | undefined,
  org: Organization | null | undefined,
  organizations: Organization[],
  orgMembers: OrgMember[],
): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  if (!org) return user.role === "organization";
  if (org.ownerId === user.id || org.id === user.id || org.id === `org_${user.id}`) {
    return true;
  }
  return isUserOrgAdmin(user, organizations, orgMembers, org.id);
}

/**
 * Collects unique user IDs of the organization owner and all active organization admins
 * so non-admin staff can send them an in-app notification to complete Academic Setup.
 */
export function getOrgAdminRecipientIds(
  org: Organization | null | undefined,
  orgMembers: OrgMember[],
  allUsers: User[],
): string[] {
  if (!org) return [];
  const ids = new Set<string>();

  if (org.ownerId) ids.add(org.ownerId);
  if (org.id && !org.id.startsWith("org_")) ids.add(org.id);

  (org.adminUserIds || []).forEach((uid) => {
    if (uid) ids.add(uid);
  });

  (org.admins || []).forEach((admin) => {
    if (admin.userId) ids.add(admin.userId);
    if (admin.email) {
      const matched = allUsers.find(
        (u) => u.email?.toLowerCase() === admin.email?.toLowerCase(),
      );
      if (matched?.id) ids.add(matched.id);
    }
  });

  orgMembers
    .filter(
      (m) =>
        doesOrgMatchId(org, m.orgId) &&
        isOrgMemberAdmin(m) &&
        m.status !== "removed" &&
        m.status !== "ended",
    )
    .forEach((m) => {
      if (m.userId) ids.add(m.userId);
      if (m.email) {
        const matched = allUsers.find(
          (u) => u.email?.toLowerCase() === m.email?.toLowerCase(),
        );
        if (matched?.id) ids.add(matched.id);
      }
    });

  return Array.from(ids).filter(Boolean);
}

/**
 * Builds a Settings deep-link that opens the Institution tab and scrolls straight to Academic Setup.
 */
export function buildAcademicSetupSettingsUrl(orgId?: string): string {
  const params = new URLSearchParams();
  params.set("tab", "institution");
  params.set("section", "academic-setup");
  if (orgId) params.set("orgId", orgId);
  return `/settings?${params.toString()}`;
}

/**
 * Builds a recommended 1-click Academic Setup payload from the institution's
 * country/phase preset so new Basic & Higher Ed schools can launch immediately.
 */
export function buildRecommendedQuickUnlockPayload(
  organization: Organization | null | undefined,
  effectiveOrgType: "basic" | "higher",
  fallbackName?: string,
  fallbackLocation?: string,
  fallbackCurrency?: string,
) {
  const savedAtIso = new Date().toISOString();
  const countryCode =
    organization?.country ||
    inferCountryCodeFromLocation(
      organization?.location || fallbackLocation || "Nigeria",
    );
  const currency = organization?.baseCurrency || fallbackCurrency || "NGN";
  const orgName = organization?.name || fallbackName || "My Institution";
  const phase =
    organization?.institutionPhase ||
    (effectiveOrgType === "higher" ? "university" : "combined");

  if (effectiveOrgType === "higher") {
    const config: HigherEducationConfig =
      organization?.higherEducationConfig ||
      createHigherEducationConfigFromPreset(countryCode, {
        institutionPhase: phase,
        institutionName: orgName,
        currency,
      });
    return {
      higherEducationConfig: { ...config, updatedAt: savedAtIso },
      academicSetupCompleted: true,
      academicSetupCompletedAt: savedAtIso,
    };
  }

  const config: BasicEducationConfig =
    organization?.basicEducationConfig ||
    createBasicEducationConfigFromPreset(countryCode, {
      institutionPhase: phase,
      schoolName: orgName,
      currency,
    });
  return {
    basicEducationConfig: { ...config, updatedAt: savedAtIso },
    academicSetupCompleted: true,
    academicSetupCompletedAt: savedAtIso,
  };
}
