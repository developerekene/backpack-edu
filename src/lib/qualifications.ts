export type QualificationCategory =
  | "university_degree"
  | "tertiary_diploma"
  | "basic_education"
  | "vocational_professional";

export interface QualificationTypeOption {
  value: string;
  label: string;
  shortLabel: string;
  category: QualificationCategory;
  /** True for university-awarded higher degrees (restricted strictly to Higher Education with institutionPhase === "university"). */
  requiresHigherUniversity: boolean;
  /** Allowed orgTypes when not restricted to higher university. */
  allowedOrgTypes: Array<"basic" | "higher" | "vocational">;
  /** Automatically derived Certificate Header Text. */
  certificateHeaderText: string;
  /** Example Qualification Title for placeholder guidance. */
  titlePlaceholder: string;
}

export const COMPREHENSIVE_QUALIFICATION_TYPES: QualificationTypeOption[] = [
  // ── University Higher Degrees (strictly Higher Education + institutionPhase === "university") ──
  {
    value: "bachelors",
    label: "Bachelor's Degree (B.Sc, B.A, B.Eng, B.Ed, LL.B, etc.)",
    shortLabel: "Bachelor's Degree",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Bachelor's Degree Certificate",
    titlePlaceholder: "e.g. Bachelor of Science (B.Sc) in Computer Science",
  },
  {
    value: "honours",
    label: "Bachelor's Honours Degree (B.Sc Hons, B.A Hons, B.Eng Hons)",
    shortLabel: "Bachelor's Honours Degree",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Honours Degree Certificate",
    titlePlaceholder: "e.g. Bachelor of Science (Honours) in Biochemistry",
  },
  {
    value: "medical_degree",
    label: "First Professional Degree (MBBS, MD, BDS, Pharm.D, DVM, JD)",
    shortLabel: "Professional Degree",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Professional Degree Certificate",
    titlePlaceholder: "e.g. Bachelor of Medicine, Bachelor of Surgery (MBBS)",
  },
  {
    value: "postgraduate_diploma",
    label: "Postgraduate Diploma (PGD / PGDE)",
    shortLabel: "Postgraduate Diploma",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Postgraduate Diploma Certificate",
    titlePlaceholder: "e.g. Postgraduate Diploma in Education (PGDE)",
  },
  {
    value: "masters",
    label: "Master's Degree (M.Sc, M.A, M.Eng, MBA, M.Ed, LL.M, MPH)",
    shortLabel: "Master's Degree",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Master's Degree Certificate",
    titlePlaceholder: "e.g. Master of Science (M.Sc) in Data Science",
  },
  {
    value: "mphil",
    label: "Master of Philosophy (M.Phil)",
    shortLabel: "Master of Philosophy",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Master of Philosophy Certificate",
    titlePlaceholder: "e.g. Master of Philosophy (M.Phil) in Economics",
  },
  {
    value: "doctorate",
    label: "Doctorate Degree (Ph.D, Ed.D, DBA, D.Sc, S.J.D)",
    shortLabel: "Doctorate Degree",
    category: "university_degree",
    requiresHigherUniversity: true,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Doctoral Degree Certificate",
    titlePlaceholder: "e.g. Doctor of Philosophy (Ph.D) in Artificial Intelligence",
  },

  // ── Basic Education Milestone Qualifications ──
  {
    value: "early_years_completion",
    label: "Early Years / Nursery Completion Certificate",
    shortLabel: "Early Years Completion",
    category: "basic_education",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic"],
    certificateHeaderText: "Early Years Completion Certificate",
    titlePlaceholder: "e.g. Nursery School Completion Certificate",
  },
  {
    value: "primary_leaving",
    label: "Primary School Leaving Certificate (FSLC / Primary Graduation)",
    shortLabel: "Primary Leaving Certificate",
    category: "basic_education",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic"],
    certificateHeaderText: "Primary School Leaving Certificate",
    titlePlaceholder: "e.g. First School Leaving Certificate (Primary 6)",
  },
  {
    value: "junior_secondary_cert",
    label: "Junior Secondary / Middle School Certificate (BECE / JSS 3)",
    shortLabel: "Junior Secondary Certificate",
    category: "basic_education",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic"],
    certificateHeaderText: "Junior Secondary Completion Certificate",
    titlePlaceholder: "e.g. Basic Education Certificate (JSS 3)",
  },
  {
    value: "senior_secondary_cert",
    label: "Senior Secondary / High School Diploma (SSCE / High School Graduation)",
    shortLabel: "Senior Secondary Diploma",
    category: "basic_education",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic"],
    certificateHeaderText: "Senior Secondary Graduation Certificate",
    titlePlaceholder: "e.g. Senior Secondary School Graduation Diploma (SS 3)",
  },
  {
    value: "basic_promotion_cert",
    label: "Academic Class Promotion / Honour Roll Certificate",
    shortLabel: "Class Promotion Certificate",
    category: "basic_education",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic"],
    certificateHeaderText: "Certificate of Academic Promotion",
    titlePlaceholder: "e.g. Certificate of Merit & Class Promotion",
  },

  // ── Non-University Tertiary & Sub-Degree Diplomas (Higher Education Only) ──
  {
    value: "foundation_diploma",
    label: "Foundation / Pre-Degree Certificate & Diploma",
    shortLabel: "Foundation Diploma",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Foundation Diploma Certificate",
    titlePlaceholder: "e.g. Foundation Diploma in Engineering & Computing",
  },
  {
    value: "associate",
    label: "Associate Degree (A.A, A.S, A.A.S)",
    shortLabel: "Associate Degree",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Associate Degree Certificate",
    titlePlaceholder: "e.g. Associate of Applied Science in Information Technology",
  },
  {
    value: "nd",
    label: "National Diploma (ND / OND)",
    shortLabel: "National Diploma",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "National Diploma Certificate",
    titlePlaceholder: "e.g. National Diploma (ND) in Electrical Engineering",
  },
  {
    value: "hnd",
    label: "Higher National Diploma (HND)",
    shortLabel: "Higher National Diploma",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Higher National Diploma Certificate",
    titlePlaceholder: "e.g. Higher National Diploma (HND) in Computer Science",
  },
  {
    value: "nce",
    label: "Certificate in Education (NCE / Teaching Diploma)",
    shortLabel: "Certificate in Education",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher"],
    certificateHeaderText: "Certificate in Education",
    titlePlaceholder: "e.g. Nigeria Certificate in Education (NCE) in Mathematics",
  },
  {
    value: "diploma",
    label: "Diploma",
    shortLabel: "Diploma",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher", "vocational"],
    certificateHeaderText: "Diploma Certificate",
    titlePlaceholder: "e.g. Diploma in Digital Product Design",
  },
  {
    value: "advanced_diploma",
    label: "Advanced / Executive Diploma",
    shortLabel: "Advanced Diploma",
    category: "tertiary_diploma",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher", "vocational"],
    certificateHeaderText: "Advanced Diploma Certificate",
    titlePlaceholder: "e.g. Advanced Diploma in Software Engineering",
  },

  // ── Vocational, Technical & Professional Credentials ──
  {
    value: "certificate",
    label: "Certificate of Completion",
    shortLabel: "Certificate",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic", "higher", "vocational"],
    certificateHeaderText: "Certificate of Completion",
    titlePlaceholder: "e.g. Certificate of Completion in Cloud Computing",
  },
  {
    value: "professional_certificate",
    label: "Professional Certificate",
    shortLabel: "Professional Certificate",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher", "vocational"],
    certificateHeaderText: "Professional Certificate",
    titlePlaceholder: "e.g. Certified Full-Stack Cloud Practitioner",
  },
  {
    value: "vocational_trade_cert",
    label: "Vocational / Trade Skill Certificate (NVQ / Trade Test / Craft)",
    shortLabel: "Vocational Trade Certificate",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["vocational", "higher"],
    certificateHeaderText: "Vocational & Trade Skill Certificate",
    titlePlaceholder: "e.g. National Vocational Certificate in Solar Installation",
  },
  {
    value: "apprenticeship_cert",
    label: "Apprenticeship & Practical Mastery Certificate",
    shortLabel: "Apprenticeship Certificate",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["vocational"],
    certificateHeaderText: "Apprenticeship Completion Certificate",
    titlePlaceholder: "e.g. Master Apprenticeship Certificate in Automotive Diagnostics",
  },
  {
    value: "professional",
    label: "Professional Licence / Board Accreditation",
    shortLabel: "Professional Licence",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher", "vocational"],
    certificateHeaderText: "Professional Licence & Accreditation",
    titlePlaceholder: "e.g. Licensed Clinical Pharmacy Practitioner",
  },
  {
    value: "micro_credential",
    label: "Micro-Credential / Verified Skill Badge",
    shortLabel: "Micro-Credential",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher", "vocational", "basic"],
    certificateHeaderText: "Micro-Credential Certificate",
    titlePlaceholder: "e.g. Verified Micro-Credential in Applied AI Systems",
  },
  {
    value: "fellowship",
    label: "Executive / Professional Fellowship Certificate",
    shortLabel: "Fellowship Certificate",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["higher", "vocational"],
    certificateHeaderText: "Executive Fellowship Certificate",
    titlePlaceholder: "e.g. Executive Fellowship in Educational Leadership",
  },
  {
    value: "other",
    label: "Other Qualification / Credential",
    shortLabel: "Other Credential",
    category: "vocational_professional",
    requiresHigherUniversity: false,
    allowedOrgTypes: ["basic", "higher", "vocational"],
    certificateHeaderText: "Official Qualification Certificate",
    titlePlaceholder: "e.g. Special Commendation Credential",
  },
];

export const CUSTOM_QUALIFICATION_PREFIX = "other:";

export function isCustomQualificationType(value?: string): boolean {
  if (!value) return false;
  return value === "other" || value.startsWith(CUSTOM_QUALIFICATION_PREFIX);
}

export function getCustomQualificationTypeText(value?: string): string {
  if (!value) return "";
  if (value.startsWith(CUSTOM_QUALIFICATION_PREFIX)) {
    return value.slice(CUSTOM_QUALIFICATION_PREFIX.length);
  }
  return "";
}

export function encodeCustomQualificationType(customText: string): string {
  return customText.length > 0
    ? `${CUSTOM_QUALIFICATION_PREFIX}${customText}`
    : "other";
}

export function getQualificationSelectValue(value?: string): string {
  if (!value) return "";
  return isCustomQualificationType(value) ? "other" : value;
}

export function normalizeOrgTypeForQualifications(
  rawOrgType?: string,
): "basic" | "higher" | "vocational" {
  const cleaned = (rawOrgType || "").trim().toLowerCase();
  if (
    cleaned === "basic" ||
    cleaned.includes("basic") ||
    cleaned.includes("primary") ||
    cleaned.includes("secondary") ||
    cleaned.includes("k-12") ||
    cleaned.includes("k12")
  ) {
    return "basic";
  }
  if (
    cleaned === "higher" ||
    cleaned.includes("higher") ||
    cleaned.includes("tertiary") ||
    cleaned.includes("university") ||
    cleaned.includes("polytechnic")
  ) {
    return "higher";
  }
  return "vocational";
}

export function isHigherUniversityInstitution(
  orgType?: string,
  institutionPhase?: string,
): boolean {
  return (
    normalizeOrgTypeForQualifications(orgType) === "higher" &&
    (institutionPhase || "").trim().toLowerCase() === "university"
  );
}

export function getQualificationTypeOptions(params?: {
  orgType?: string;
  institutionPhase?: string;
}): QualificationTypeOption[] {
  const orgType = normalizeOrgTypeForQualifications(params?.orgType);
  const allowHigherDegrees = isHigherUniversityInstitution(
    orgType,
    params?.institutionPhase,
  );

  return COMPREHENSIVE_QUALIFICATION_TYPES.filter((opt) => {
    if (opt.requiresHigherUniversity) {
      return allowHigherDegrees;
    }
    return opt.allowedOrgTypes.includes(orgType);
  });
}

export function isQualificationAllowedForOrg(
  value: string | undefined,
  params?: {
    orgType?: string;
    institutionPhase?: string;
  },
): boolean {
  if (!value) return false;
  if (isCustomQualificationType(value)) return true;
  return getQualificationTypeOptions(params).some((opt) => opt.value === value);
}

export function getQualificationTypeMeta(
  value?: string,
): QualificationTypeOption | undefined {
  if (!value) return undefined;
  const lookup = isCustomQualificationType(value) ? "other" : value;
  return COMPREHENSIVE_QUALIFICATION_TYPES.find((opt) => opt.value === lookup);
}

export function getQualificationTypeLabel(value?: string): string {
  if (!value) return "";
  if (isCustomQualificationType(value)) {
    const custom = getCustomQualificationTypeText(value).trim();
    return custom || "Other Qualification / Credential";
  }
  return getQualificationTypeMeta(value)?.shortLabel || value;
}

export function deriveCertificateHeaderText(
  qualificationType?: string,
  fallback = "Certificate of Completion",
): string {
  if (isCustomQualificationType(qualificationType)) {
    const custom = getCustomQualificationTypeText(qualificationType).trim();
    if (custom) return custom;
  }
  const meta = getQualificationTypeMeta(qualificationType);
  if (meta) return meta.certificateHeaderText;
  return fallback;
}

export function deriveCertificateQualificationTitle(
  qualificationTitle?: string,
  qualificationType?: string,
  fallback = "Certificate of Completion",
): string {
  const trimmed = (qualificationTitle || "").trim();
  if (trimmed) return trimmed;
  if (isCustomQualificationType(qualificationType)) {
    const custom = getCustomQualificationTypeText(qualificationType).trim();
    if (custom) return custom;
  }
  const meta = getQualificationTypeMeta(qualificationType);
  if (meta) return meta.shortLabel;
  return fallback;
}
