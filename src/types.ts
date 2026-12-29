export type Role = "student" | "organization" | "instructor" | "super_admin" | "org_admin";

export interface OrganizationAdmin {
  id: string;
  email: string;
  name?: string;
  role: "admin" | "staff";
  adminTitle?: string;
  permissions: string[]; // e.g. ["profile_edit", "admissions_manage", "course_create", "course_edit", "attendance_edit", "member_manage", "payroll_manage", "events_manage", "domain_manage"]
  orgId: string;
  password?: string; // For mock local auth if needed, though we prefer linking to a user
  userId?: string;
  addedAt?: string;
}

export interface PaystackSubaccount {
  subaccount_code: string;
  business_name: string;
  bank_code: string;
  bank_name?: string;
  country?: string;
  currency?: string;
  account_number: string;
  account_name?: string;
  percentage_charge: number; // e.g., 85 (%) goes to provider, 15% to platform
  description?: string;
  is_verified?: boolean;
  is_active?: boolean;
  // is_live?: boolean; // Commented out per user instruction
  mode?: "test" | "live";
  updatedAt?: string;
}

export interface PaystackSplitTransaction {
  id: string;
  reference: string;
  courseId: string;
  courseTitle: string;
  studentId: string;
  studentEmail: string;
  providerId: string;
  providerType: "organization" | "instructor";
  providerName: string;
  subaccountCode: string;
  subaccount_code?: string;
  // is_live?: boolean; // Commented out per user instruction
  mode?: "test" | "live";
  totalAmount: number;
  providerShareAmount: number;
  platformFeeAmount: number;
  percentageCharge: number;
  currency: string;
  status: "initialized" | "success" | "failed";
  createdAt: string;
  paymentUrl?: string;
}

export interface InstructorPayrollRecipient {
  id: string;
  orgId: string;
  instructorId: string;
  instructorName: string;
  instructorEmail?: string;
  subaccountCode: string;
  bankCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  currency: string;
  defaultSalary?: number;
  roleTitle?: string;
  source?: "online" | "offline";
  createdAt: string;
  updatedAt?: string;
}

export interface PayrollSalaryLineItem {
  id: string;
  label: string;
  amount: number;
}

export interface PayrollSalaryBreakdown {
  basicSalary: number;
  allowances: PayrollSalaryLineItem[];
  deductions: PayrollSalaryLineItem[];
  grossSalary: number;
  totalAllowances: number;
  totalDeductions: number;
  netSalary: number;
}

export interface PayrollSplitMember {
  instructorId: string;
  instructorName: string;
  instructorEmail?: string;
  roleTitle?: string;
  subaccountCode: string;
  bankName?: string;
  accountNumber?: string;
  amount: number; // Fixed amount in major currency unit (e.g. NGN 150000) when flat split
  sharePercentage?: number; // % share when percentage split
  breakdown?: PayrollSalaryBreakdown;
}

export interface PayrollSplitGroup {
  id: string;
  orgId: string;
  name: string;
  splitCode: string; // Live split code
  paystackSplitId?: number | string;
  type: "flat" | "percentage";
  currency: string;
  bearerType: "all-proportional" | "all" | "subaccount" | "account";
  bearerSubaccount?: string;
  members: PayrollSplitMember[];
  totalAmount?: number;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface PayrollPayslip {
  id: string;
  payslipNumber: string;
  disbursementId: string;
  reference: string;
  orgId: string;
  organizationName: string;
  instructorId: string;
  instructorName: string;
  instructorEmail?: string;
  roleTitle?: string;
  subaccountCode: string;
  bankName?: string;
  accountNumberMasked?: string;
  currency: string;
  netSalary: number;
  breakdown?: PayrollSalaryBreakdown;
  payPeriod?: string;
  settlementSchedule: string;
  issuedAt: string;
  paidAt: string;
  verifiedVia: "webhook" | "verification" | "checkout";
}

export interface PayrollDedicatedAccount {
  bankName: string;
  accountNumber: string;
  accountName: string;
  splitCode: string;
  customerCode?: string;
  reference: string;
  currency: string;
  amount: number;
  assignedAt: string;
}

export interface PayrollDisbursement {
  id: string;
  orgId: string;
  reference: string;
  paymentType: "individual" | "split_group" | "batch_split";
  paymentChannel?: "checkout" | "bank_transfer";
  splitGroupId?: string;
  splitCode?: string;
  splitGroupName?: string;
  payerEmail: string;
  currency: string;
  netSalariesTotal?: number;
  feePerStaff?: number;
  totalAmount: number;
  platformCut: number;
  dedicatedAccount?: PayrollDedicatedAccount;
  webhookConfirmed?: boolean;
  settlementStatus?: "awaiting_transfer" | "confirmed_settling" | "settled";
  payslips?: PayrollPayslip[];
  recipients: Array<{
    instructorId: string;
    instructorName: string;
    instructorEmail?: string;
    roleTitle?: string;
    subaccountCode: string;
    bankName?: string;
    accountNumber?: string;
    amount: number;
    breakdown?: PayrollSalaryBreakdown;
  }>;
  status: "success" | "failed" | "initialized";
  note?: string;
  payPeriod?: string;
  paidAt: string;
  createdAt: string;
  initiatedBy?: string;
}

export interface UserDocument {
  id: string;
  title: string;
  url: string;
  category: "cv" | "certificate" | "id_proof" | "transcript" | "other";
  uploadedAt: string;
}

export interface SpecialNeedsAccommodations {
  enabled: boolean;
  disabilityCategories: string[]; // e.g. "visual_impairment", "hearing_impairment", "adhd_neurodivergent", "dyslexia_reading", "motor_mobility", "chronic_illness", "mental_health", "temporary_injury", "other"
  otherCategoryDescription?: string;
  examTimeMultiplier: 1.0 | 1.25 | 1.5 | 2.0;
  preferredFormatting: string[]; // e.g. "large_text", "dyslexia_font", "extra_breaks", "screen_reader_optimized", "captioning_subtitles", "reduced_motion"
  medicalNotes?: string;
  emergencyHealthNotice?: string;
  requestedServices?: string[]; // e.g. "sign_language", "captions", "notetaker", "braille_tactile", "assistive_tech", "flexible_deadlines"
  allowInstructorVisibility?: boolean;
  allowReviewerVisibility?: boolean;
  updatedAt?: string;
}

export interface ParentGuardianInfo {
  name: string;
  relationship: string;
  email: string;
  phone?: string;
  receiveAttendanceAlerts?: boolean;
  receiveGradebookAlerts?: boolean;
  receivePerformanceSummaries?: boolean;
  confirmedByStudent?: boolean;
  confirmedAt?: string;
  lastUpdateSentAt?: string;
  updatedAt?: string;
}

export interface User {
  id: string;
  name: string;
  role: Role;
  email: string;
  orgId?: string;
  bio?: string;
  headline?: string;
  cvUrl?: string;
  kycVerified?: boolean;
  registrationVerified?: boolean;
  accreditationVerified?: boolean;
  kycDocumentUrl?: string;
  userDocuments?: UserDocument[];
  paystackSubaccount?: PaystackSubaccount;
  createdAt?: string;
  lastRoleSwitchAt?: string;
  accommodations?: SpecialNeedsAccommodations;
  parentGuardian?: ParentGuardianInfo;
  isSuspended?: boolean;
  suspendedAt?: string;
  suspendedReason?: string;

  // Organization attributes stored directly in personalInformation map
  description?: string;
  location?: string;
  country?: string;
  baseCurrency?: string;
  orgType?: "basic" | "higher" | "vocational";
  institutionPhase?: string;
  basicEducationConfig?: BasicEducationConfig;
  higherEducationConfig?: HigherEducationConfig;
  academicSetupCompleted?: boolean;
  academicSetupCompletedAt?: string;
  academicSetupSkippedAt?: string;
  address?: string;
  registrationId?: string;
  isAccredited?: boolean;
  accreditingBody?: string;
  accreditationStatus?: "accredited" | "pending" | "unaccredited";
  accreditationDocUrl?: string;
  ownerId?: string;
  logoUrl?: string;
  motto?: string;
  phone?: string;
  website?: string;
  themeColor?: string;
  academicHighlights?: string[];
  isDeleted?: boolean;
  enrolledCourseIds?: string[];
  courseIds?: string[];
}

export interface Organization {
  id: string;
  name: string;
  description: string;
  logoUrl?: string;
  ownerId: string;
  baseCurrency: string;
  location?: string;
  country?: string;
  orgType?: "basic" | "higher" | "vocational";
  institutionPhase?: string;
  basicEducationConfig?: BasicEducationConfig;
  higherEducationConfig?: HigherEducationConfig;
  academicSetupCompleted?: boolean;
  academicSetupCompletedAt?: string;
  academicSetupSkippedAt?: string;
  kycVerified?: boolean;
  registrationVerified?: boolean;
  accreditationVerified?: boolean;
  kycDocumentUrl?: string;
  address?: string;
  registrationId?: string;
  isAccredited?: boolean;
  accreditingBody?: string;
  accreditationStatus?: "accredited" | "pending" | "unaccredited";
  accreditationDocUrl?: string;
  motto?: string;
  phone?: string;
  website?: string;
  themeColor?: string;
  academicHighlights?: string[];
  isDeleted?: boolean;
  paystackSubaccount?: PaystackSubaccount;
  // Domain Verification
  domain?: string; // e.g. "academy.edu"
  isDomainVerified?: boolean;
  domainVerificationToken?: string;
  domainVerificationMethod?: "dns" | "html" | "meta";
  // Staff / Org Admins
  admins?: OrganizationAdmin[];
  adminUserIds?: string[];
}

export interface AdmissionSession {
  id: string;
  name: string; // e.g. "2026/2027 Session", "Fall 2026 Cohort", "Batch A - 2026"
  status: "open" | "closed";
  admissionPolicy?: "fixed_session" | "rolling";
  admissionOpenDate?: string; // YYYY-MM-DD
  startDate?: string; // Session start date (for Basic Ed, starts once admission closes)
  endDate?: string;
  applicationDeadline?: string; // YYYY-MM-DD (required for Basic Education)
  academicYear?: string;
  notes?: string;
  createdAt: string;
  closedAt?: string;
  sessionStartedAt?: string;
}

export interface CourseReview {
  id: string;
  userId?: string;
  userName: string;
  userAvatar?: string;
  rating: number;
  date: string;
  title: string;
  comment: string;
  verified: boolean;
  role?: string;
}

export type AbuseReportTargetType =
  | "course"
  | "event"
  | "organization"
  | "instructor"
  | "user"
  | "poll";

export type AbuseReportCategory =
  | "fraud"
  | "scam_payment"
  | "harassment_abuse"
  | "misleading_content"
  | "impersonation"
  | "misuse"
  | "other";

export type AbuseReportStatus =
  | "open"
  | "under_review"
  | "resolved"
  | "dismissed";

export interface AbuseReport {
  id: string;
  targetType: AbuseReportTargetType;
  targetId: string;
  targetTitle: string;
  orgId?: string;
  orgName?: string;
  targetOwnerId?: string;
  targetOwnerName?: string;
  reporterId: string;
  reporterName: string;
  reporterEmail?: string;
  reporterRole?: Role;
  category: AbuseReportCategory;
  severity?: "low" | "medium" | "high" | "critical";
  description: string;
  evidenceUrl?: string;
  evidenceUrls?: string[];
  status: AbuseReportStatus;
  adminNote?: string;
  resolutionNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CourseFAQ {
  question: string;
  answer: string;
  category?: string;
}

export interface Course {
  id: string;
  orgId: string;
  createdBy?: string;
  title: string;
  subtitle?: string;
  description: string;
  coverImageUrl?: string;
  price: number;
  currency: string;
  paymentTerms?: "one-time" | "installment";
  paymentTermsAllowed?: "one-time" | "installment" | "both";
  installmentInterval?: "weekly" | "monthly" | "custom";
  customMilestonesText?: string;
  // Basic Education Placement & Billing (Basic Schools ONLY)
  basicTuitionBilling?: "per_term" | "per_session";
  basicSessionId?: string;
  basicSessionName?: string;
  basicClassId?: string;
  basicClassName?: string;
  basicArmId?: string;
  basicArmName?: string;
  basicTermId?: string;
  basicTermName?: string;
  basicSubjectName?: string;
  basicTermSyllabi?: BasicTermSyllabus[];
  // Higher Education Placement (Higher Ed Institutions ONLY)
  higherSessionId?: string;
  higherSessionName?: string;
  higherFacultyId?: string;
  higherFacultyName?: string;
  higherDepartmentId?: string;
  higherDepartmentName?: string;
  higherProgramId?: string;
  higherProgramName?: string;
  higherLevel?: string;
  higherPeriodId?: string;
  higherPeriodName?: string;
  higherCatalogCourseId?: string;
  higherCourseCode?: string;
  higherCreditUnits?: number;
  higherCourseCategory?: HigherCourseCategory;
  examAttendanceGateEnabled?: boolean;
  minAttendanceForExamPercent?: number;
  qualificationTitle?: string;
  qualificationType?:
    | "bachelors"
    | "honours"
    | "medical_degree"
    | "postgraduate_diploma"
    | "masters"
    | "mphil"
    | "doctorate"
    | "early_years_completion"
    | "primary_leaving"
    | "junior_secondary_cert"
    | "senior_secondary_cert"
    | "basic_promotion_cert"
    | "foundation_diploma"
    | "associate"
    | "nd"
    | "hnd"
    | "nce"
    | "diploma"
    | "advanced_diploma"
    | "certificate"
    | "professional_certificate"
    | "vocational_trade_cert"
    | "apprenticeship_cert"
    | "professional"
    | "micro_credential"
    | "fellowship"
    | "other"
    | string;
  instructorName?: string;
  instructorId?: string;
  instructor?: string;
  instructors?: string[];
  enrolledStudentIds?: string[];
  category?: string;
  instructorBio?: string;
  instructorTitle?: string;
  instructorAvatarUrl?: string;
  pacing?: "self-paced" | "live-online" | "blended";
  timeCommitment?: string;
  durationWeeks?: number | string;
  totalHours?: number | string;
  language?: string;
  subtitles?: string[];
  accessDuration?: string;
  accessType?: "graduation_removal" | "lifetime" | "session_bound" | "fixed_term" | "custom";
  studentRemovalOnGraduation?: boolean;
  learningObjectives?: string[];
  whyItMatters?: string;
  prerequisites?: string[];
  certificationDetails?: string;
  refundPolicy?: string;
  rating?: number;
  reviewCount?: number;
  reviews?: CourseReview[];
  faqs?: CourseFAQ[];
  studentMetrics?: {
    enrolledCount?: number;
    completionRate?: string;
    satisfactionRate?: string;
  };
  requiredDocuments?: string[];
  requirements?: string;
  applicationProcess?: string;
  instructorRequirements?: string;
  admissionStatus?: "open" | "closed"; // 'open' = accepting applications, 'closed' = admissions closed
  status?: "active" | "completed" | "ended" | "archived";
  activeSessionId?: string;
  activeSessionName?: string;
  admissionSessions?: AdmissionSession[];
  fundingModel?: "direct_tuition" | "donations_sponsorships";
  tuitionCostPerStudent?: number;
  totalDonationsReceived?: number;
  donationTargetAmount?: number;
  modules: CourseModule[];
  certificateConfig?: {
    enabled: boolean;
    logoUrl?: string;
    signatureUrl?: string;
    customText?: string;
    orgName?: string;
    gradeLevel?: string;
    authorizedSealUrl?: string;
    qualificationTitle?: string;
    themeColor?: string;
    textColor?: string;
    layout?: "classic" | "modern" | "minimal" | "elegant" | "creative";
  };
  approvalStatus?: "pending" | "approved" | "rejected";
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface CourseModuleMedia {
  id: string;
  name: string;
  url: string;
  type: "image" | "video" | "document";
}

export interface CourseModuleItem {
  id: string;
  title: string;
  type: "text" | "video" | "document" | "audio" | "picture" | "embed" | "link";
  description?: string;
  content?: string;
  url?: string;
  videoUrl?: string;
  documentUrl?: string;
  audioUrl?: string;
  pictureUrl?: string;
  embedUrl?: string;
  formats?: ("text" | "video" | "document" | "audio" | "picture" | "embed" | "link")[];
  duration?: string;
  learningOutcome?: string;
}

export type CourseLecture = CourseModuleItem;

export interface CourseSection {
  id: string;
  title: string;
  description?: string;
  learningObjectives?: string;
  items?: CourseModuleItem[];
  lectures?: CourseModuleItem[];
}

export interface BasicTermSyllabus {
  termId: string;
  termName: string;
  overview?: string;
}

export interface CourseModule {
  id: string;
  title: string;
  description?: string;
  learningGoals?: string;
  termId?: string;
  termName?: string;
  sections?: CourseSection[];
  items?: CourseModuleItem[];

  content?: string;
  fileUrls?: string[];
  media?: CourseModuleMedia[];
}

export interface OrgJoinRequest {
  id: string;
  userId: string;
  orgId: string;
  userName: string;
  orgName: string;
  status: "pending" | "approved" | "rejected";
}

export interface ReapplicationRecord {
  id: string;
  sessionId?: string;
  sessionName?: string;
  appliedAt: string;
  status: "rejected" | "cancelled";
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface EnrollmentRequest {
  id: string;
  userId: string;
  studentId?: string;
  orgId: string;
  courseId: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  paymentStatus?: "unpaid" | "paid";
  userName?: string;
  userEmail?: string;
  courseTitle?: string;
  paymentMethod?: "one-time" | "installment";
  sessionId?: string;
  sessionName?: string;
  documents?: Record<string, string>; // docName -> fileUrl
  additionalDocuments?: Array<{ id: string; name: string; url: string }>;
  requirementAnswers?: Record<string, string>;
  studentNotes?: string;
  requirementFileUrl?: string;
  appliedAt?: string;
  cancelledAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  rejectedSessionId?: string;
  reapplicationHistory?: ReapplicationRecord[];
  isSponsored?: boolean;
  sponsorName?: string;
  sponsorEmail?: string;
  feeWaived?: boolean;
  paidViaBackpack?: boolean;
  paidAmount?: number;
  paymentReference?: string;
  paidAt?: string;
  accommodations?: SpecialNeedsAccommodations;
  basicClassId?: string;
  basicClassName?: string;
  basicArmId?: string;
  basicArmName?: string;
  // Higher Education Program-Level Application & Alternate Program Suggestion
  higherFacultyId?: string;
  higherFacultyName?: string;
  higherDepartmentId?: string;
  higherDepartmentName?: string;
  higherProgramId?: string;
  higherProgramName?: string;
  higherDegreeAward?: string;
  higherEntryLevel?: string;
  suggestedProgramId?: string;
  suggestedProgramName?: string;
  suggestedDepartmentId?: string;
  suggestedDepartmentName?: string;
  suggestedFacultyId?: string;
  suggestedFacultyName?: string;
  suggestedProgramNote?: string;
  suggestedProgramStatus?: "pending_student" | "accepted" | "declined";
  suggestedAt?: string;
}

export interface CourseDonation {
  id: string;
  courseId: string;
  courseTitle?: string;
  orgId: string;
  amount: number;
  currency: string;
  donorId?: string;
  donorName?: string;
  donorEmail: string;
  isAnonymous?: boolean;
  donationType: "general" | "sponsorship";
  numberOfStudents?: number;
  sponsoredStudentEmails?: string[];
  sponsoredStudents?: { name?: string; email: string }[];
  donorNote?: string;
  message?: string;
  paymentReference?: string;
  transactionRef?: string;
  status?: string;
  donorOrganization?: string;
  seatsSponsored?: number;
  createdAt: string;
}

export interface UserProgress {
  id?: string;
  userId: string;
  courseId: string;
  completedModuleIds: string[];
  completedItemIds?: string[];
  performanceScore: number;
}

export type AttendanceMode = "physical" | "online" | "hybrid";
export type AttendanceStatus = "present" | "late" | "absent" | "excused";
export type TeacherDutyType =
  | "teaching"
  | "office_hours"
  | "grading"
  | "lab_supervision"
  | "department_duty"
  | "general_duty";
export type TeacherDutyStatus = "on_duty" | "completed" | "delayed";

export interface GateLogMovement {
  id: string;
  type: "in" | "out";
  timestampMs: number;
  timeDisplay: string; // e.g. "07:54 AM"
  location?: string;
  note?: string;
  recordedBy?: string;
}

export interface GateLogRecord {
  id: string;
  orgId: string;
  date: string; // YYYY-MM-DD
  personId: string;
  personName: string;
  personEmail?: string;
  personRole: "teacher" | "student";
  personType?: "online" | "offline";
  status: "on_campus" | "left_campus";
  firstArrivalTime?: string;
  lastCheckOutTime?: string;
  movements: GateLogMovement[];
  totalCampusMinutes: number;
  location?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OfflineRosterStudent {
  id: string;
  orgId?: string;
  courseId: string;
  name: string;
  code?: string;
  email?: string;
  studentType: "offline";
  addedAt: string;
  addedBy?: string;
}

export interface SchoolOfflineMember {
  id: string;
  orgId: string;
  name: string;
  role: "teacher" | "student";
  code?: string;
  email?: string;
  department?: string;
  addedAt: string;
  addedBy?: string;
}

export interface TeacherDutyRecord {
  id: string;
  orgId: string;
  teacherId: string;
  teacherName: string;
  teacherEmail?: string;
  date: string; // YYYY-MM-DD
  checkInTime: string; // e.g. "08:15 AM"
  checkOutTime?: string; // e.g. "04:30 PM"
  totalMinutes?: number;
  mode: "physical" | "online" | "hybrid";
  location?: string; // e.g. "Campus Block B Faculty Room", "Virtual Academic Station"
  dutyType: TeacherDutyType;
  status: TeacherDutyStatus;
  workNotes?: string;
  courseId?: string;
  courseTitle?: string;
  verifiedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TruancySummary {
  studentId: string;
  studentName: string;
  studentEmail?: string;
  courseId: string;
  courseTitle: string;
  totalSessions: number;
  attendedSessions: number;
  unexcusedAbsences: number;
  excusedAbsences: number;
  lateArrivals: number;
  attendanceRate: number; // 0 - 100 percentage
  truancyLevel: "good" | "warning" | "critical";
  lastAbsenceDate?: string;
}

export interface AttendanceMovement {
  action: "in" | "out";
  time: string;
  timestampMs: number;
  channel?: "offline" | "online";
}

export interface AttendanceEntry {
  id?: string;
  userId: string;
  userName: string;
  userEmail?: string;
  role: "student" | "instructor";
  participantType?: "online" | "offline"; // Online auto-registered vs Offline added
  participantRoleLabel?: string; // e.g., "Host / Instructor", "Guest Speaker", "Guest", "Attendee"
  status: AttendanceStatus;
  activeInClass?: boolean; // True while currently in class awaiting check-out
  checkInTime?: string; // e.g. "08:30 AM"
  checkInMs?: number;
  checkOutTime?: string; // e.g. "12:45 PM"
  checkOutMs?: number;
  movements?: AttendanceMovement[];
  durationMinutes: number; // accumulated class engagement duration in minutes
  location?: string; // e.g. "Campus Hall A", "Online Live Classroom"
  verifiedBy?: string; // admin or instructor name
  method?: "manual" | "duty_terminal" | "live_online" | "verification_code" | "self_clock" | "campus_terminal";
  notes?: string;
  truancyWarning?: boolean;
  excuseReason?:
    | "medical"
    | "authorized_leave"
    | "family_emergency"
    | "school_event"
    | "technical_disruption";
  excuseNotes?: string;
}

export interface AttendanceRecord {
  id?: string;
  courseId: string;
  courseTitle?: string;
  eventId?: string;
  roomName?: string;
  hostId?: string;
  storageUid?: string;
  orgId?: string;
  date: string; // YYYY-MM-DD
  records?: Record<string, boolean>; // backward-compatible userId -> isPresent
  mode?: AttendanceMode; // "physical" | "online" | "hybrid"
  sessionStatus?: "live" | "ended";
  sessionTitle?: string; // e.g., "Physical Day 14 Lecture", "Campus Morning Attendance", "Live Online Class"
  location?: string; // e.g., "Campus Block B, Hall 102"
  startTime?: string;
  startMs?: number;
  endTime?: string;
  endMs?: number;
  expectedDurationMinutes?: number;
  verificationCode?: string; // 6-digit session pin for student roll call
  schoolType?: "physical" | "online" | "hybrid";
  truancyThresholdPercent?: number; // e.g. 10
  entries?: AttendanceEntry[];
  instructorEngagement?: {
    instructorId: string;
    instructorName: string;
    participantType?: "online" | "offline";
    activeInClass?: boolean;
    checkInTime?: string;
    checkInMs?: number;
    checkOutTime?: string;
    checkOutMs?: number;
    durationMinutes: number;
    status: AttendanceStatus;
    dutyType?: TeacherDutyType;
    workNotes?: string;
  };
  totalAttendees?: number;
  avgEngagementMinutes?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Material {
  id?: string;
  courseId: string;
  title: string;
  url?: string;
  type: "pdf" | "doc" | "video" | "link" | "notes";
  content?: string;
  uploadedBy?: string;
  createdAt?: string;
}

export interface OrgMember {
  id: string;
  orgId: string;
  userId?: string;
  name: string;
  email: string;
  role: "instructor" | "student" | "org_admin" | "admin";
  isOrgAdmin?: boolean;
  adminTitle?: string;
  department?: string;
  courseIds?: string[];
  assignedCourses?: string[];
  joinedAt: string;
  status: "active" | "invited" | "pending" | "graduated" | "completed" | "ended" | "removed";
  requiresPayment?: boolean;
  requiresDocuments?: boolean;
  requiredDocNames?: string[];
  inviteNote?: string;
  basicClassId?: string;
  basicClassName?: string;
  basicArmId?: string;
  basicArmName?: string;
}

export interface ChatMessage {
  id?: string;
  courseId: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  fileUrl?: string;
  fileType?: "image" | "video" | "document";
}

export interface DiscussionChannel {
  id: string;
  courseId: string;
  name: string;
  description?: string;
  pinned?: boolean;
  order?: number;
  createdAt: string;
  resources?: DiscussionResource[];
  subscriberIds?: string[];
}

export interface DiscussionMessage {
  id: string;
  channelId: string;
  courseId: string;
  parentId?: string;
  senderId: string;
  senderName: string;
  senderRole?: "instructor" | "ta" | "student";
  text: string;
  fileUrl?: string;
  fileType?: "image" | "video" | "document";
  reactions?: Record<string, string[]>;
  verified?: boolean;
  replyCount?: number;
  createdAt: number;
  pinned?: boolean;
  links?: { label: string; url: string }[];
}

export interface DiscussionResource {
  id: string;
  name: string;
  url: string;
  sizeLabel?: string;
  addedByName?: string;
  verified?: boolean;
  createdAt: string;
}

export interface DiscussionPollOption {
  id: string;
  label: string;
  votes: string[];
}

export interface DiscussionPoll {
  id: string;
  channelId: string;
  courseId: string;
  question: string;
  options: DiscussionPollOption[];
  closesAt: number;
  createdAt: number;
}
export interface CoursePresence {
  id: string;
  courseId: string;
  userId: string;
  userName: string;
  role?: "instructor" | "ta" | "student";
  lastActiveAt: number;
}

// export interface Assessment {
//   id: string;
//   courseId: string;
//   title: string;
//   type: 'assignment' | 'test' | 'exam' | 'project';
//   maxScore: number;
//   dueDate: string;
//   isGroup?: boolean;
// }

export type AssessmentType =
  | "assignment"
  | "quiz"
  | "test"
  | "exam"
  | "project"
  | "classwork";

export type GradingType = "points" | "percentage" | "letter";

export type QuestionType =
  | "multiple_choice"
  | "true_false"
  | "short_answer"
  | "essay"
  | "file_upload"
  | "mixed";

export type SubmissionMethod = "online" | "file_upload" | "in_class";

export interface Assessment {
  id: string;
  courseId: string;
  questions?: AssessmentQuestion[];

  // 1. Basic Assessment Information
  title: string;
  type: AssessmentType;
  subject?: string;
  gradeLevel?: string;
  description?: string;
  instructorName?: string;

  // 2. Scheduling
  startDate?: string;
  dueDate: string;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;

  // 3. Grading
  maxScore: number;
  passingScore?: number;
  gradingType?: GradingType;
  weight?: number;

  // 4. Assessment Format
  questionType?: QuestionType;
  numberOfQuestions?: number;
  pointsPerQuestion?: number;
  attachments?: string[];
  referenceMaterials?: string;

  // 5. Student / Group Settings
  assignedStudentIds?: string[];
  isGroup?: boolean;
  groupSize?: number;
  randomizeQuestions?: boolean;
  allowMultipleAttempts?: boolean;
  maxAttempts?: number;

  // 6. Submission Settings
  submissionMethod?: SubmissionMethod;
  allowedFileTypes?: string[];
  maxFileSizeMb?: number;
  allowResubmission?: boolean;
  requireStudentComments?: boolean;

  // 7. Results & Feedback
  showScoreImmediately?: boolean;
  releaseResultsDate?: string;
  showCorrectAnswers?: boolean;
  teacherFeedback?: string;
  allowStudentReview?: boolean;
}

export interface AssessmentQuestionOption {
  id: string;
  text: string;
  isCorrect?: boolean;
}

export interface AssessmentQuestion {
  id: string;
  format: "objective" | "essay";
  questionType: "multiple_choice" | "true_false" | "essay";
  prompt: string;
  points: number;
  options?: AssessmentQuestionOption[];
  correctBoolean?: boolean;
  rubric?: string;
}

export interface Submission {
  id: string;
  assessmentId: string;
  userId: string;
  studentId?: string;
  userName?: string;
  courseId: string;
  submittedAt: string;
  content: string;
  fileUrl?: string;
  score?: number;
  feedback?: string;
  status: "submitted" | "graded";
  answers?: Record<string, string>;
  autoGradedPoints?: number;
  autoGradedMax?: number;
  pendingEssayGrading?: boolean;
  essayScores?: Record<string, number>;
}

export interface ScheduleEvent {
  id: string;
  courseId: string;
  title: string;
  date: string;
  time: string;
  endTime?: string;
  durationMins: number;
  type: "lecture" | "meeting" | "exam";
  meetingUrl?: string; // For the video call
  isActive?: boolean;
  createdAt?: string | number;
  endedAt?: string | number;
  updatedAt?: string | number;
}

export interface AppNotification {
  id: string;
  userId?: string;
  courseId?: string;
  title: string;
  message: string;
  type: "live_class" | "enrollment" | "grade" | "material" | "info";
  read: boolean;
  createdAt: string;
  linkUrl?: string;
  senderId?: string;
  senderName?: string;
  senderEmail?: string;
  notificationCategory?:
    | "suspension_query"
    | "unsuspend_request"
    | "suspension_reply"
    | "approval_request"
    | "approval_decision";
  replyToNotificationId?: string;
  replied?: boolean;
  repliedAt?: string;
}

export type EventVisibilityType = "go_live" | "private";
export type EventFormatCategory =
  | "webinar"
  | "conference"
  | "summit"
  | "workshop"
  | "seminar"
  | "lecture"
  | "meeting"
  | "other";

export type EventScheduleType =
  | "fixed"
  | "continuous_anytime"
  | "continuous_weekly";

export type EventBannerSize = "standard" | "full";

export interface EventCreator {
  id: string;
  name: string;
  email?: string;
  role?: Role;
}

export interface EventAttendee {
  userId: string;
  name: string;
  email?: string;
  role?: Role | "guest" | "guest_speaker";
  isGuestSpeaker?: boolean;
  sessionId?: string;
  status: "going" | "maybe" | "not_going";
  courseId?: string;
  courseTitle?: string;
  joinedAt: string;
}

export interface EventFacilitator {
  id: string;
  name: string;
  email?: string;
  role?: Role;
}

export interface EventWaitingParticipant {
  userId: string;
  name: string;
  email?: string;
  role?: Role | "guest" | "guest_speaker";
  isGuestSpeaker?: boolean;
  sessionId?: string;
  requestedAt: string;
  status: "waiting" | "admitted" | "rejected";
  admittedAt?: string;
}

export interface EventRegistration {
  userId: string;
  name: string;
  email?: string;
  role?: Role;
  registeredAt: string;
}

export interface AppEvent {
  id: string;
  title: string;
  subject: string;
  description?: string;
  date: string;
  endDate?: string;
  time: string;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  scheduleType?: EventScheduleType;
  recurringDays?: number[];
  bannerUrl?: string;
  bannerSize?: EventBannerSize;
  location: string;
  link?: string;
  roomName?: string;
  liveSessionActive?: boolean;
  liveSessionId?: string;
  liveStartedAt?: string;
  liveEndedAt?: string;
  eventType?: EventVisibilityType;
  category?: EventFormatCategory;
  orgId?: string;
  orgName?: string;
  storageUid?: string;
  courseId?: string;
  courseTitle?: string;
  courseType?: string;
  privateAudience?: "anyone_invited" | "org_affiliates" | "course";
  mode?: "online";
  facilitatorId?: string;
  facilitatorName?: string;
  facilitatorEmail?: string;
  facilitators?: EventFacilitator[];
  createdBy: EventCreator;
  attendees: EventAttendee[];
  waitingRoom?: EventWaitingParticipant[];
  registrations?: EventRegistration[];
  approvalStatus?: "pending" | "approved" | "rejected";
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  rating?: number;
  reviewCount?: number;
  reviews?: CourseReview[];
  createdAt: string;
  updatedAt?: string;
}

export type BlogVisibility =
  | "public"
  | "members"
  | "organization"
  | "custom"
  | "private";

export type BlogMediaLayout = "none" | "image" | "video" | "slideshow";

export interface BlogMediaItem {
  id: string;
  type: "image" | "video";
  url: string;
  caption?: string;
  name?: string;
  displaySize?: EventBannerSize;
}

export interface BlogComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  text: string;
  createdAt: string;
}

export interface BlogAttachmentItem {
  id: string;
  name: string;
  url: string;
  size?: number;
  mimeType?: string;
}

export interface BlogPost {
  id: string;
  postKind: "personal" | "organization";
  title?: string;
  subtitle?: string;
  coverImage?: string;
  coverImageSize?: EventBannerSize;
  isFeatured?: boolean;
  content: string;
  category?: string;
  tags?: string[];
  authorId: string;
  authorName: string;
  authorRole: Role;
  orgId?: string;
  orgName?: string;
  mediaLayout: BlogMediaLayout;
  media: BlogMediaItem[];
  attachments?: BlogAttachmentItem[];
  visibility: BlogVisibility;
  allowedUserIds?: string[];
  excludedUserIds?: string[];
  likes: string[];
  comments: BlogComment[];
  sharesCount: number;
  approvalStatus?: "pending" | "approved" | "rejected";
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt?: string;
  adminEditedAt?: string;
  coverImageCustomized?: boolean;
  embeddedPollId?: string;
}

export type PollVisibility =
  | "public"
  | "unlisted"
  | "members"
  | "organization"
  | "course"
  | "event"
  | "live_room";

export type PollFormat =
  | "single_choice"
  | "multiple_choice"
  | "yes_no"
  | "rating";

export type PollResultVisibility =
  | "always"
  | "after_vote"
  | "after_close";

export interface PollOption {
  id: string;
  label: string;
  imageUrl?: string;
  voteCount: number;
}

export interface PollVoteRecord {
  id: string;
  pollId: string;
  voterId: string;
  voterName?: string;
  voterRole?: Role | "guest";
  optionIds: string[];
  ratingValue?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface PlatformPoll {
  id: string;
  postKind: "personal" | "organization";
  question: string;
  description?: string;
  format: PollFormat;
  options: PollOption[];
  maxSelections?: number;
  category?: string;
  tags?: string[];
  authorId: string;
  authorName: string;
  authorRole: Role;
  orgId?: string;
  orgName?: string;
  courseId?: string;
  courseTitle?: string;
  channelId?: string;
  eventId?: string;
  eventTitle?: string;
  liveRoomName?: string;
  visibility: PollVisibility;
  resultVisibility: PollResultVisibility;
  requireSignIn: boolean;
  isAnonymous: boolean;
  allowVoteChange: boolean;
  closesAt?: string;
  isClosed?: boolean;
  totalVotes: number;
  totalSelections?: number;
  sharesCount: number;
  isFeatured?: boolean;
  approvalStatus: "pending" | "approved" | "rejected";
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt?: string;
}

// =========================================================================
// BASIC EDUCATION SYSTEM (Country Preset + Institution Phase,
// Session -> Classes -> Class Arms -> Terms -> Courses/Subjects,
// Per-Term / Per-Session Tuition, Broadsheets & Custom PDF Report Cards)
// =========================================================================

export interface BasicGradingBand {
  grade: string;
  minScore: number;
  maxScore: number;
  remark: string;
}

export interface BasicTermDefinition {
  id: string;
  name: string; // e.g. "First Term", "Second Term", "Third Term"
  order: number;
  nextTermBegins?: string;
  isCurrent?: boolean;
}

export interface BasicAcademicSession {
  id: string;
  name: string; // e.g. "2026/2027 Academic Session"
  isCurrent?: boolean;
  admissionOpenDate?: string; // YYYY-MM-DD
  admissionDeadline?: string; // YYYY-MM-DD (required close/deadline date)
  sessionStartDate?: string; // YYYY-MM-DD (starts once admission closes)
  admissionStatus?: "open" | "closed";
  terms: BasicTermDefinition[];
}

export type BasicPromotionDecision =
  | "promoted"
  | "administratively_promoted"
  | "repeated";

export type BasicArmAssignmentStrategy =
  | "same_arm"
  | "random"
  | "performance_streamed"
  | "balanced_ability"
  | "alphabetical"
  | "gender_balanced"
  | "track_based"
  | "manual";

export type BasicGradingMode =
  | "numeric_components"
  | "out_of_20_weighted"
  | "rubric_competency"
  | "standards_based"
  | "effort_attainment"
  | "narrative_milestone";

export type BasicResultWorkflowStatus =
  | "draft"
  | "submitted_by_teacher"
  | "reviewed_by_form_teacher"
  | "approved_published";

export interface BasicAssessmentComponent {
  id: string;
  label: string;
  maxScore: number;
  sourceCategory?:
    | "ca"
    | "assignment"
    | "quiz"
    | "project"
    | "exam"
    | "attendance"
    | "previous_terms"
    | "manual";
}

export interface BasicRubricLevel {
  code: string;
  label: string;
  description?: string;
  numericEquivalent?: number;
  color?: string;
}

export interface BasicArmStudent {
  id: string;
  name: string;
  email?: string;
  admissionNo?: string;
  gender?: "M" | "F" | string;
  passportPhotoUrl?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  track?: string; // e.g., "Science", "Arts", "Commercial", "General"
  enrolledSubjectIds?: string[]; // explicit elective/subject overrides; empty = core + track match
  feeCleared?: boolean;
  lastPromotionDecision?: BasicPromotionDecision;
  lastPromotionNote?: string;
}

export interface BasicClassArm {
  id: string;
  name: string; // e.g. "A", "B", "Gold", "Science"
  formTeacherName?: string;
  formTeacherUserId?: string;
  formTeacherEmail?: string;
  track?: string; // optional arm specialization e.g. "Science", "Arts"
  students: BasicArmStudent[];
}

export interface BasicClassSubject {
  id: string;
  name: string; // e.g. "Mathematics", "English Studies"
  code?: string;
  instructorName?: string;
  teacherUserId?: string;
  teacherEmail?: string;
  linkedCourseId?: string;
  isElective?: boolean;
  track?: string; // e.g., "Science", "Arts", "Commercial"
  coefficient?: number; // used in out_of_20_weighted (e.g., 1..6)
  assessmentWeights?: {
    ca1Label: string;
    ca1Max: number;
    ca2Label: string;
    ca2Max: number;
    examLabel: string;
    examMax: number;
  };
  promotionPassMark?: number;
}

export interface BasicClassLevel {
  id: string;
  name: string; // e.g. "Nursery 1", "Primary 4", "JSS 2", "SS 3"
  stage: "Early Years" | "Primary" | "Junior Secondary" | "Senior Secondary" | string;
  order: number;
  arms: BasicClassArm[];
  subjects: BasicClassSubject[];
  tuitionPerTerm?: number;
  tuitionPerSession?: number;
  requirements?: string[];
  requiredDocuments?: string[];
  isMilestoneClass?: boolean;
  awardedQualificationType?: string;
  qualificationTitle?: string;
  certificationDetails?: string;
  refundPolicy?: string;
}

export interface BasicTuitionConfig {
  billingCadence: "per_term" | "per_session";
  currency: string;
  paymentTermsAllowed: "one-time" | "installment" | "both";
  installmentInterval: "weekly" | "monthly" | "custom";
  customMilestonesText?: string;
}

export interface BasicSubjectScoreEntry {
  // Legacy numeric fields kept for full backwards compatibility
  ca1?: number;
  ca2?: number;
  exam?: number;
  // Flexible N-component scores (keyed by BasicAssessmentComponent.id)
  components?: Record<string, number>;
  // Out-of-20 weighted mode
  scoreOutOf20?: number;
  // Rubric / Competency / Standards-based mode (e.g., "EE", "ME", "4", "3")
  rubricCode?: string;
  // Effort & Attainment mode
  attainmentGrade?: string;
  effortGrade?: string;
  // Narrative / Early Years developmental milestone mode
  milestoneStatus?: string;
  narrativeComment?: string;
  // Subject Teacher brief remark for this student in this subject
  subjectRemark?: string;
  // Auto-sync provenance
  autoSyncedAt?: string;
  syncedSourceSummary?: string;
}

export interface BasicStudentTermRecord {
  id: string; // `${sessionId}_${termId}_${classId}_${armId}_${studentId}`
  sessionId: string;
  termId: string;
  classId: string;
  armId: string;
  studentId: string;
  studentName: string;
  subjectScores: Record<string, BasicSubjectScoreEntry>; // keyed by subjectId or normalized subject name
  daysOpened?: number;
  daysPresent?: number;
  teacherRemark?: string;
  principalRemark?: string;
  affectiveRatings?: Record<string, number>; // 1..5 per trait
  psychomotorRatings?: Record<string, number>; // 1..5 per psychomotor skill
  updatedAt?: string;
}

export interface BasicSubjectSubmissionStatus {
  status: "draft" | "submitted";
  submittedBy?: string;
  submittedByUserId?: string;
  submittedAt?: string;
}

export interface BasicArmWorkflowState {
  sessionId: string;
  termId: string;
  classId: string;
  armId: string;
  armStatus: BasicResultWorkflowStatus;
  subjectStatuses: Record<string, BasicSubjectSubmissionStatus>;
  formTeacherReviewedBy?: string;
  formTeacherReviewedAt?: string;
  principalApprovedBy?: string;
  principalApprovedAt?: string;
  publishedAt?: string;
  requireFeeClearance?: boolean;
  feeClearedStudentIds?: Record<string, boolean>;
  verificationSalt?: string;
}

export interface BasicTermArmResultDoc {
  id: string; // `${sessionId}__${termId}__${classId}__${armId}`
  orgId: string;
  orgOwnerId: string;
  sessionId: string;
  termId: string;
  classId: string;
  armId: string;
  schoolName?: string;
  sessionName?: string;
  termName?: string;
  className?: string;
  armName?: string;
  gradingMode?: BasicGradingMode;
  records: BasicStudentTermRecord[];
  workflow: BasicArmWorkflowState;
  updatedAt: string;
}

export type BasicReportCardLayout =
  | "classic"
  | "modern"
  | "minimal"
  | "elegant"
  | "royal";

export interface BasicAutoCommentBand {
  id: string;
  minScore: number;
  maxScore: number;
  teacherComment: string;
  principalComment: string;
}

export interface BasicPromotionRules {
  minAnnualAverage: number; // e.g., 50
  requiredSubjectNames: string[]; // e.g., ["English", "Mathematics"]
  requiredSubjectPassMark: number; // e.g., 50
  minSubjectsPassed?: number;
  fallbackDecision: "repeated" | "administratively_promoted";
}

export interface BasicReportCardConfig {
  enabled: boolean;
  reportTitle: string;
  broadsheetTitle: string;
  schoolName?: string;
  schoolMotto?: string;
  schoolAddress?: string;
  logoUrl?: string;
  principalName?: string;
  principalSignatureUrl?: string;
  formTeacherSignatureUrl?: string;
  authorizedSealUrl?: string;
  themeColor: string;
  textColor: string;
  layout: BasicReportCardLayout;
  showClassPosition: boolean;
  showSubjectPosition?: boolean;
  showStudentPhoto?: boolean;
  showAffectiveDomains: boolean;
  showPsychomotorDomains?: boolean;
  showAttendanceSummary: boolean;
  showGradingKey: boolean;
  showClassStats: boolean;
  showNextTermAndFees?: boolean;
  showSubjectRemarks?: boolean;
  showSignaturesAndStamp?: boolean;
  showQrVerification?: boolean;
  broadsheetPaperSize?: "a4" | "a3";
  nextTermResumptionDate?: string;
  nextTermFeesSummary?: string;
  affectiveTraits: string[];
  psychomotorTraits?: string[];
  autoCommentTemplates?: BasicAutoCommentBand[];
}

export interface BasicGraduatedStudent {
  id: string;
  name: string;
  email?: string;
  admissionNo?: string;
  gender?: "M" | "F" | string;
  graduatedFromClass: string;
  graduatedFromArm: string;
  sessionName: string;
  graduatedAt: string;
}

export interface BasicPromotionLog {
  id: string;
  scope: "arm" | "school";
  fromLabel: string;
  toLabel: string;
  promotedCount: number;
  administrativelyPromotedCount?: number;
  repeatedCount: number;
  graduatedCount: number;
  armAssignmentStrategy?: BasicArmAssignmentStrategy;
  passMarkUsed?: number;
  fromSessionName: string;
  toSessionName?: string;
  promotedAt: string;
  performedBy?: string;
}

export interface BasicEducationConfig {
  countryCode: string; // ISO-2 e.g. "NG", "GH", "KE", "ZA", "GB", "US", etc.
  countryName: string;
  institutionPhase?: string;
  systemName: string;
  curriculumMode: "preset" | "british" | "american" | "custom";
  activeSessionId: string;
  activeTermId: string;
  sessions: BasicAcademicSession[];
  classes: BasicClassLevel[];
  gradingMode?: BasicGradingMode;
  assessmentComponents?: BasicAssessmentComponent[];
  rubricLevels?: BasicRubricLevel[];
  requireFeeClearanceDefault?: boolean;
  tracks?: string[];
  promotionRules?: BasicPromotionRules;
  assessmentWeights: {
    ca1Label: string;
    ca1Max: number;
    ca2Label: string;
    ca2Max: number;
    examLabel: string;
    examMax: number;
  };
  gradingScale: BasicGradingBand[];
  promotionPassMark?: number;
  sessionsPerYear?: number; // e.g. 1 (every Sept like Nigeria) or 2, 3, etc. as fixed by school
  intakeScheduleLabel?: string;
  tuitionConfig: BasicTuitionConfig;
  reportCardConfig: BasicReportCardConfig;
  termRecords: BasicStudentTermRecord[];
  graduatedStudents?: BasicGraduatedStudent[];
  promotionHistory?: BasicPromotionLog[];
  milestoneCertificateConfig?: MilestoneCertificateConfig;
  updatedAt?: string;
}

export interface MilestoneCertificateConfig {
  enabled: boolean;
  milestoneRule?: string;
  milestoneLabel?: string;
  qualificationTitle?: string;
  orgName?: string;
  gradeLevel?: string;
  customText?: string;
  citationText?: string;
  logoUrl?: string;
  signatureUrl?: string;
  authorizedSealUrl?: string;
  themeColor?: string;
  textColor?: string;
  layout?: "classic" | "modern" | "minimal" | "elegant" | "creative";
  perTargetConfigs?: Record<string, Omit<MilestoneCertificateConfig, "perTargetConfigs">>;
  updatedAt?: string;
}

// =========================================================================
// HIGHER EDUCATION INSTITUTIONS WORLDWIDE
// (Universities, Polytechnics, Colleges of Education, Graduate Schools, etc.)
// =========================================================================

export type HigherInstitutionPhase =
  | "university"
  | "polytechnic"
  | "college_of_education"
  | "graduate_research"
  | "medical_law"
  | "professional_college";

export type HigherPeriodCadence = "semester" | "trimester" | "quarter";

export type HigherGradingScaleId =
  | "gpa_5"
  | "gpa_4"
  | "uk_honours"
  | "ects"
  | "custom";

export type HigherCourseCategory = "core" | "elective" | "gst";

export type HigherAcademicStanding =
  | "Good Standing"
  | "Academic Probation"
  | "Advice to Withdraw"
  | "Graduating List";

export type HigherRegistrationStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "rejected";

export type HigherResultApprovalStatus =
  | "draft"
  | "submitted_by_lecturer"
  | "hod_reviewed"
  | "faculty_board_reviewed"
  | "senate_approved";

export interface HigherHierarchyLabels {
  facultyLabel: string; // e.g., "Faculty", "School", "College"
  departmentLabel: string; // e.g., "Department", "Academic Unit"
  programLabel: string; // e.g., "Degree / Program"
  levelLabel: string; // e.g., "Level", "Year", "Classification"
  periodLabel: string; // e.g., "Semester", "Trimester", "Quarter"
  creditUnitLabel: string; // e.g., "Credit Units", "Credit Hours", "ECTS", "CATS"
  matricLabel: string; // e.g., "Matric No.", "Student ID", "Reg. No."
}

export interface HigherGradeBand {
  grade: string; // e.g., "A", "B+", "First", "A (ECTS)"
  minScore: number;
  maxScore: number;
  gradePoint: number; // e.g., 5.0, 4.0, 3.7, etc.
  remark: string; // e.g., "Excellent", "Distinction", "Fail"
  isPassing: boolean;
}

export interface HigherHonoursBand {
  label: string; // e.g., "First Class Honours", "Summa Cum Laude", "Distinction"
  minGpaOrPercent: number;
  maxGpaOrPercent: number;
}

export interface HigherGradingScaleConfig {
  scaleId: HigherGradingScaleId;
  name: string;
  maxGpa: number; // 5.0, 4.0, or 100 (for percentage honours)
  usePercentageHonours?: boolean; // true for UK Honours / ZA percentage
  passMark: number; // e.g., 45 or 40 or 50
  probationThreshold: number; // e.g., 1.50 on 5.0, 2.00 on 4.0, 40 on UK %
  withdrawalThreshold: number; // e.g., 1.00 on 5.0, 1.50 on 4.0, 35 on UK %
  caWeight: number; // e.g., 30 or 40
  examWeight: number; // e.g., 70 or 60
  bands: HigherGradeBand[];
  honoursBands: HigherHonoursBand[];
}

export interface HigherPeriodDefinition {
  id: string;
  name: string; // e.g., "First Semester", "Fall Semester", "Trimester 1"
  index: number; // 1, 2, 3, 4
  startDate?: string;
  endDate?: string;
  registrationDeadline?: string;
  lateRegistrationEndDate?: string;
}

export interface HigherAcademicSession {
  id: string;
  name: string; // e.g., "2025/2026 Academic Session"
  startDate?: string;
  endDate?: string;
  periods: HigherPeriodDefinition[];
}

export interface HigherCatalogCourse {
  id: string;
  code: string; // e.g., "CSC 201"
  title: string; // e.g., "Data Structures & Algorithms"
  creditUnits: number; // e.g., 3
  category: HigherCourseCategory; // "core" | "elective" | "gst"
  level: string; // e.g., "200L", "Sophomore", "Year 2"
  periodIndex: number; // 1 = First Semester / Fall, 2 = Second Semester / Spring
  prerequisiteCodes: string[]; // e.g., ["CSC 101"]
  lecturerName?: string;
  lecturerEmail?: string;
  lecturerUserId?: string;
  linkedCourseId?: string; // Backpack Course.id
  examAttendanceGateEnabled?: boolean;
  minAttendanceForExamPercent?: number;
}

export interface HigherProgram {
  id: string;
  name: string; // e.g., "Computer Science"
  degreeAward: string; // e.g., "B.Sc", "B.Eng", "HND", "ND", "NCE", "MBBS", "LL.B", "M.Sc", "MBA", "PhD"
  durationYears: number;
  levels: string[]; // e.g., ["100L", "200L", "300L", "400L"]
  minCreditsPerPeriod: number; // e.g., 15
  maxCreditsPerPeriod: number; // e.g., 24
  graduationMinCredits: number; // e.g., 120
  courses: HigherCatalogCourse[];
  requirements?: string[];
  requiredDocuments?: string[];
  admissionStatus?: "open" | "closed";
  applicationInstructions?: string;
  levelMilestones?: HigherLevelMilestone[];
  certificationDetails?: string;
  refundPolicy?: string;
}

export interface HigherLevelMilestone {
  level: string; // e.g., "400L", "500L", "ND 2", "HND 2"
  awardedQualificationType: string;
  qualificationTitle: string;
  requireZeroCarryovers: boolean;
}

export interface HigherDepartment {
  id: string;
  name: string; // e.g., "Department of Computer Science"
  code?: string; // e.g., "CSC"
  hodName?: string;
  hodEmail?: string;
  hodUserId?: string;
  courseAdviserName?: string;
  courseAdviserEmail?: string;
  programs: HigherProgram[];
}

export interface HigherFaculty {
  id: string;
  name: string; // e.g., "Faculty of Science", "School of Engineering", "College of Medicine"
  unitType?: "Faculty" | "School" | "College" | string;
  deanName?: string;
  deanEmail?: string;
  departments: HigherDepartment[];
}

export interface HigherFeeItem {
  id: string;
  name: string; // e.g., "Tuition Fee", "Acceptance Fee", "Faculty/Departmental Dues", "Lab/Studio Fee", "ICT/Library Levy", "Accommodation/Hostel", "Transcript/Convocation Fee"
  category:
    | "acceptance"
    | "tuition"
    | "faculty_dept_dues"
    | "lab_studio"
    | "ict_library"
    | "hostel"
    | "transcript_convocation"
    | "late_registration"
    | "other";
  amount: number;
  cadence: "per_session" | "per_semester" | "one_time";
  requiredForRegistration: boolean;
  requiredForExamClearance: boolean;
  paystackSubaccountCode?: string; // e.g., "ACCT_bursary_01"
  paystackAccountLabel?: string; // e.g., "University Bursary", "Faculty Dues Account", "Hostel Account"
  optional?: boolean;
}

export interface HigherTuitionConfig {
  billingCadence: "per_semester" | "per_session";
  currency: string;
  allowInstallments: boolean;
  maxInstallments: number; // e.g., 2 or 3
  minPercentForExamClearance: number; // e.g., 100 or 70
  holdExamDocketUntilCleared: boolean;
  holdResultsUntilCleared: boolean;
  lateRegistrationEnabled: boolean;
  lateRegistrationPenaltyAmount: number;
  feeItems: HigherFeeItem[];
}

export interface HigherStudentRecord {
  id: string;
  userId?: string;
  name: string;
  email?: string;
  matricNo: string; // e.g., "UNI/2024/CSC/001"
  gender?: "M" | "F" | string;
  passportPhotoUrl?: string;
  facultyId: string;
  departmentId: string;
  programId: string;
  currentLevel: string; // e.g., "200L"
  admissionSession?: string;
  entryMode?: "UTME" | "Direct Entry" | "Transfer" | "Postgraduate" | string;
  status?: "active" | "probation" | "graduated" | "withdrawn";
}

export interface HigherDocumentBranding {
  institutionName?: string;
  motto?: string;
  address?: string;
  logoUrl?: string;
  registrarName?: string;
  registrarSignatureUrl?: string;
  vcOrRectorName?: string;
  vcOrRectorTitle?: string; // "Vice-Chancellor", "Rector", "Provost", "President"
  vcSignatureUrl?: string;
  officialSealUrl?: string;
  themeColor: string;
}

export interface HigherEducationConfig {
  countryCode: string;
  countryName: string;
  presetId: string; // e.g., "NG_NUC", "NG_NBTE", "UK_QAA", "US_SEM", "EU_ECTS", "GH_GTEC", "KE_CUE", "ZA_CHE", "CUSTOM"
  systemName: string;
  institutionPhase: HigherInstitutionPhase | string;
  periodCadence: HigherPeriodCadence;
  labels: HigherHierarchyLabels;
  activeSessionId: string;
  activePeriodId: string;
  sessions: HigherAcademicSession[];
  faculties: HigherFaculty[];
  gradingScale: HigherGradingScaleConfig;
  examAttendanceGateEnabled?: boolean;
  minAttendanceForExamPercent?: number;
  tuitionConfig: HigherTuitionConfig;
  students: HigherStudentRecord[];
  branding: HigherDocumentBranding;
  milestoneCertificateConfig?: MilestoneCertificateConfig;
  updatedAt?: string;
}

// Scalable Subcollection Documents (stored under /backpack/{orgOwnerId}/higherSemesterResults & higherRegistrations)

export interface HigherRegisteredCourseItem {
  courseId: string;
  code: string;
  title: string;
  creditUnits: number;
  category: HigherCourseCategory;
  isCarryover?: boolean;
  originalFailedSession?: string;
}

export interface HigherCourseRegistrationDoc {
  id: string; // `${sessionId}__${periodId}__${studentId}`
  orgId: string;
  orgOwnerId: string;
  sessionId: string;
  sessionName: string;
  periodId: string;
  periodName: string;
  facultyId: string;
  departmentId: string;
  programId: string;
  level: string;
  studentId: string;
  studentName: string;
  matricNo: string;
  courses: HigherRegisteredCourseItem[];
  totalUnits: number;
  status: HigherRegistrationStatus;
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  adviserRemark?: string;
  isLateRegistration?: boolean;
  updatedAt: string;
}

export interface HigherStudentCourseScore {
  courseId: string;
  code: string;
  title: string;
  creditUnits: number;
  category: HigherCourseCategory;
  isCarryover?: boolean;
  caScore?: number;
  examScore?: number;
  totalScore?: number;
  grade?: string;
  gradePoint?: number;
  qualityPoints?: number;
  isPassed?: boolean;
  lecturerRemark?: string;
  autoSyncedAt?: string;
}

export interface HigherCourseSubmissionStatus {
  status: "draft" | "submitted";
  submittedBy?: string;
  submittedAt?: string;
}

export interface HigherStudentFeeLedger {
  studentId: string;
  paidItemIds: string[]; // feeItem.id fully paid
  paidAmountsByItemId: Record<string, number>; // supports partial installments
  lateFeeApplied?: boolean;
  lateFeePaid?: boolean;
  manuallyClearedByBursar?: boolean;
  bursarNote?: string;
  examDocketCode?: string;
  clearedAt?: string;
  paymentHistory: Array<{
    id: string;
    feeItemId: string;
    feeItemName: string;
    amount: number;
    subaccountCode?: string;
    subaccountLabel?: string;
    reference: string;
    paidAt: string;
  }>;
}

export interface HigherSemesterResultDoc {
  id: string; // `${sessionId}__${periodId}__${programId}__${level}`
  orgId: string;
  orgOwnerId: string;
  sessionId: string;
  sessionName: string;
  periodId: string;
  periodName: string;
  facultyId: string;
  facultyName: string;
  departmentId: string;
  departmentName: string;
  programId: string;
  programName: string;
  degreeAward: string;
  level: string;
  institutionName?: string;
  workflowStatus: HigherResultApprovalStatus;
  courseStatuses: Record<string, HigherCourseSubmissionStatus>;
  hodReviewedBy?: string;
  hodReviewedAt?: string;
  facultyBoardReviewedBy?: string;
  facultyBoardReviewedAt?: string;
  senateApprovedBy?: string;
  senateApprovedAt?: string;
  verificationSalt?: string;
  // keyed by studentId -> keyed by courseId
  scoresByStudent: Record<string, Record<string, HigherStudentCourseScore>>;
  // keyed by studentId -> fee ledger for this session/semester
  feeLedgersByStudent: Record<string, HigherStudentFeeLedger>;
  updatedAt: string;
}

