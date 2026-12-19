import type { Organization, User } from "../types";

export type OrgKycSubject = Partial<
  Pick<
    Organization & User,
    | "registrationId"
    | "kycDocumentUrl"
    | "kycVerified"
    | "registrationVerified"
    | "isAccredited"
    | "accreditingBody"
    | "accreditationDocUrl"
    | "accreditationVerified"
  >
> | null | undefined;

export function hasOrgRegistrationSubmission(org: OrgKycSubject): boolean {
  if (!org) return false;
  return Boolean(org.registrationId?.trim() || org.kycDocumentUrl?.trim());
}

export function hasOrgAccreditationSubmission(org: OrgKycSubject): boolean {
  if (!org) return false;
  return Boolean(
    org.isAccredited &&
      (org.accreditingBody?.trim() || org.accreditationDocUrl?.trim()),
  );
}

/**
 * Legal Registration is verified ONLY when registration details/documents were actually
 * submitted AND approved by Super Admin.
 * Backwards compatibility: legacy records that only stored `kycVerified: true` count as
 * registration-verified ONLY if registration details/documents exist.
 */
export function isOrgRegistrationVerified(org: OrgKycSubject): boolean {
  if (!org || !hasOrgRegistrationSubmission(org)) return false;
  if (typeof org.registrationVerified === "boolean") {
    return org.registrationVerified;
  }
  return Boolean(org.kycVerified);
}

/**
 * Accreditation is verified ONLY when accreditation details/documents were actually
 * submitted AND explicitly approved by Super Admin.
 * Backwards compatibility: legacy records that had `kycVerified: true`, no explicit
 * `accreditationVerified`, AND no registration submission (only accreditation submitted)
 * still resolve cleanly.
 */
export function isOrgAccreditationVerified(org: OrgKycSubject): boolean {
  if (!org || !hasOrgAccreditationSubmission(org)) return false;
  if (typeof org.accreditationVerified === "boolean") {
    return org.accreditationVerified;
  }
  return Boolean(org.kycVerified && !hasOrgRegistrationSubmission(org));
}

export function hasAnyOrgKycVerified(org: OrgKycSubject): boolean {
  return isOrgRegistrationVerified(org) || isOrgAccreditationVerified(org);
}

export function hasPendingOrgKyc(org: OrgKycSubject): boolean {
  const regPending =
    hasOrgRegistrationSubmission(org) && !isOrgRegistrationVerified(org);
  const accPending =
    hasOrgAccreditationSubmission(org) && !isOrgAccreditationVerified(org);
  return regPending || accPending;
}
