import type {
  BasicAcademicSession,
  BasicClassLevel,
  BasicEducationConfig,
  BasicGradingBand,
  BasicReportCardConfig,
  BasicStudentTermRecord,
  BasicTermDefinition,
  BasicTuitionConfig,
} from "../types";

// =========================================================================
// INSTITUTION PHASES (Placed directly below Institution Category)
// =========================================================================

export interface InstitutionPhaseOption {
  value: string;
  label: string;
  description: string;
  includedStages?: string[];
}

export const BASIC_INSTITUTION_PHASES: InstitutionPhaseOption[] = [
  {
    value: "all_through",
    label: "All-Through (Nursery, Primary & Secondary)",
    description: "Full K–12 / Early Years through Senior Secondary",
    includedStages: ["Early Years", "Primary", "Junior Secondary", "Senior Secondary"],
  },
  {
    value: "nursery_primary",
    label: "Nursery & Primary School",
    description: "Early Years / Kindergarten through Primary",
    includedStages: ["Early Years", "Primary"],
  },
  {
    value: "early_years",
    label: "Early Years / Creche & Nursery Only",
    description: "Creche, Pre-Nursery, Nursery & Kindergarten",
    includedStages: ["Early Years"],
  },
  {
    value: "primary",
    label: "Primary / Elementary School Only",
    description: "Primary / Elementary grades only",
    includedStages: ["Primary"],
  },
  {
    value: "secondary",
    label: "Full Secondary School (Junior & Senior)",
    description: "Junior Secondary through Senior Secondary / High School",
    includedStages: ["Junior Secondary", "Senior Secondary"],
  },
  {
    value: "junior_secondary",
    label: "Junior Secondary / Middle School Only",
    description: "Lower Secondary / Middle School grades",
    includedStages: ["Junior Secondary"],
  },
  {
    value: "senior_secondary",
    label: "Senior Secondary / High School Only",
    description: "Upper Secondary / High School / Sixth Form",
    includedStages: ["Senior Secondary"],
  },
  {
    value: "custom",
    label: "Custom / Personal School Phase",
    description: "Define your own classes and stage progression",
    includedStages: ["Early Years", "Primary", "Junior Secondary", "Senior Secondary"],
  },
];

export const HIGHER_INSTITUTION_PHASES: InstitutionPhaseOption[] = [
  {
    value: "university",
    label: "University (Undergraduate & Postgraduate)",
    description: "Full degree-awarding university (B.Sc, B.Eng, B.A, M.Sc, PhD)",
  },
  {
    value: "polytechnic",
    label: "Polytechnic / Technical College",
    description: "Applied science & technology diplomas (ND, HND, B.Tech)",
  },
  {
    value: "college_of_education",
    label: "College of Education",
    description: "Teacher education & pedagogy (NCE, B.Ed, PGDE)",
  },
  {
    value: "graduate_research",
    label: "Graduate / Business School & Research Institute",
    description: "Master's, MBA, Executive & Doctoral programmes",
  },
  {
    value: "medical_law",
    label: "Medical, Health Sciences & Law School",
    description: "Professional degrees (MBBS, BDS, Pharm.D, LL.B, BL)",
  },
  {
    value: "professional_college",
    label: "Monotechnic / Professional & Online College",
    description: "Specialised higher diplomas, online degrees & professional tracks",
  },
];

export const VOCATIONAL_INSTITUTION_PHASES: InstitutionPhaseOption[] = [
  {
    value: "tvet_institute",
    label: "Technical & Vocational Education (TVET) Institute",
    description: "Accredited trade, engineering & technical skills institute",
  },
  {
    value: "coding_digital_academy",
    label: "Coding Bootcamp & Digital Skills Academy",
    description: "Software engineering, data, design, AI & tech career training",
  },
  {
    value: "professional_corporate_training",
    label: "Professional & Corporate Training Centre",
    description: "Industry certifications, executive upskilling & workplace cohorts",
  },
  {
    value: "trade_apprenticeship_school",
    label: "Trade, Craft & Apprenticeship School",
    description: "Hands-on electrical, automotive, carpentry, plumbing & artisan trades",
  },
  {
    value: "creative_fashion_culinary",
    label: "Creative Arts, Fashion, Culinary & Beauty Academy",
    description: "Fashion design, culinary arts, media production & cosmetology",
  },
  {
    value: "ngo_community_skills",
    label: "NGO / Non-Profit & Community Skills Centre",
    description: "Sponsored, grant-funded & community empowerment training programmes",
  },
  {
    value: "health_caregiver_institute",
    label: "Allied Health & Caregiver Training Centre",
    description: "Healthcare support, caregiving, first aid & clinical skills",
  },
  {
    value: "entrepreneurship_hub",
    label: "Entrepreneurship & Business Incubation Hub",
    description: "SME training, founder accelerators & agribusiness cohorts",
  },
  {
    value: "independent_skills_academy",
    label: "Independent Skills Academy / Online Studio",
    description: "Creator-led or boutique skills academy across practical disciplines",
  },
  {
    value: "custom_vocational",
    label: "Other / Custom Vocational Institution",
    description: "Tailored vocational or continuing-education institution",
  },
];

export const getPhaseOptionsForCategory = (
  orgType: "basic" | "higher" | "vocational",
): InstitutionPhaseOption[] => {
  if (orgType === "higher") return HIGHER_INSTITUTION_PHASES;
  if (orgType === "vocational") return VOCATIONAL_INSTITUTION_PHASES;
  return BASIC_INSTITUTION_PHASES;
};

export const getDefaultPhaseForCategory = (
  orgType: "basic" | "higher" | "vocational",
): string => {
  if (orgType === "higher") return "university";
  if (orgType === "vocational") return "tvet_institute";
  return "all_through";
};

// =========================================================================
// EDUCATION SYSTEM FRAMEWORKS (Mapped across all 195 countries)
// =========================================================================

export type EducationFrameworkId =
  | "NG"
  | "GH"
  | "KE"
  | "ZA"
  | "GB"
  | "US"
  | "FR"
  | "IN"
  | "UG_TZ"
  | "RW"
  | "ZW_ZM"
  | "CA_AU"
  | "DE"
  | "INTL";

export interface PresetClassTemplate {
  name: string;
  stage: "Early Years" | "Primary" | "Junior Secondary" | "Senior Secondary";
  defaultArms: string[];
  defaultSubjects: string[];
  suggestedTermFee: number;
}

export interface EducationFrameworkPreset {
  id: EducationFrameworkId;
  systemName: string;
  description: string;
  defaultTermCount: number;
  defaultTerms: Array<{ name: string }>;
  assessmentWeights: {
    ca1Label: string;
    ca1Max: number;
    ca2Label: string;
    ca2Max: number;
    examLabel: string;
    examMax: number;
  };
  gradingScale: BasicGradingBand[];
  classes: PresetClassTemplate[];
}

const WAEC_GRADING: BasicGradingBand[] = [
  { grade: "A1", minScore: 75, maxScore: 100, remark: "Excellent" },
  { grade: "B2", minScore: 70, maxScore: 74, remark: "Very Good" },
  { grade: "B3", minScore: 65, maxScore: 69, remark: "Good" },
  { grade: "C4", minScore: 60, maxScore: 64, remark: "Credit" },
  { grade: "C5", minScore: 55, maxScore: 59, remark: "Credit" },
  { grade: "C6", minScore: 50, maxScore: 54, remark: "Credit" },
  { grade: "D7", minScore: 45, maxScore: 49, remark: "Pass" },
  { grade: "E8", minScore: 40, maxScore: 44, remark: "Pass" },
  { grade: "F9", minScore: 0, maxScore: 39, remark: "Fail" },
];

const KENYA_CBC_GRADING: BasicGradingBand[] = [
  { grade: "EE", minScore: 80, maxScore: 100, remark: "Exceeding Expectation" },
  { grade: "ME", minScore: 60, maxScore: 79, remark: "Meeting Expectation" },
  { grade: "AE", minScore: 40, maxScore: 59, remark: "Approaching Expectation" },
  { grade: "BE", minScore: 0, maxScore: 39, remark: "Below Expectation" },
];

const SA_CAPS_GRADING: BasicGradingBand[] = [
  { grade: "7", minScore: 80, maxScore: 100, remark: "Outstanding Achievement" },
  { grade: "6", minScore: 70, maxScore: 79, remark: "Meritorious Achievement" },
  { grade: "5", minScore: 60, maxScore: 69, remark: "Substantial Achievement" },
  { grade: "4", minScore: 50, maxScore: 59, remark: "Adequate Achievement" },
  { grade: "3", minScore: 40, maxScore: 49, remark: "Moderate Achievement" },
  { grade: "2", minScore: 30, maxScore: 39, remark: "Elementary Achievement" },
  { grade: "1", minScore: 0, maxScore: 29, remark: "Not Achieved" },
];

const UK_GCSE_GRADING: BasicGradingBand[] = [
  { grade: "9", minScore: 90, maxScore: 100, remark: "Exceptional" },
  { grade: "8", minScore: 80, maxScore: 89, remark: "Distinction" },
  { grade: "7", minScore: 70, maxScore: 79, remark: "Very Good" },
  { grade: "6", minScore: 60, maxScore: 69, remark: "Strong Pass" },
  { grade: "5", minScore: 50, maxScore: 59, remark: "Good Pass" },
  { grade: "4", minScore: 40, maxScore: 49, remark: "Standard Pass" },
  { grade: "3", minScore: 30, maxScore: 39, remark: "Developing" },
  { grade: "2", minScore: 20, maxScore: 29, remark: "Emerging" },
  { grade: "1", minScore: 0, maxScore: 19, remark: "Needs Support" },
];

const US_GPA_GRADING: BasicGradingBand[] = [
  { grade: "A+", minScore: 97, maxScore: 100, remark: "Outstanding" },
  { grade: "A", minScore: 90, maxScore: 96, remark: "Excellent" },
  { grade: "B+", minScore: 87, maxScore: 89, remark: "Very Good" },
  { grade: "B", minScore: 80, maxScore: 86, remark: "Good" },
  { grade: "C+", minScore: 77, maxScore: 79, remark: "Above Average" },
  { grade: "C", minScore: 70, maxScore: 76, remark: "Satisfactory" },
  { grade: "D", minScore: 60, maxScore: 69, remark: "Passing" },
  { grade: "F", minScore: 0, maxScore: 59, remark: "Failing" },
];

const FRANCOPHONE_GRADING: BasicGradingBand[] = [
  { grade: "TB", minScore: 80, maxScore: 100, remark: "Très Bien (16–20/20)" },
  { grade: "B", minScore: 70, maxScore: 79, remark: "Bien (14–15.9/20)" },
  { grade: "AB", minScore: 60, maxScore: 69, remark: "Assez Bien (12–13.9/20)" },
  { grade: "P", minScore: 50, maxScore: 59, remark: "Passable (10–11.9/20)" },
  { grade: "I", minScore: 0, maxScore: 49, remark: "Insuffisant (<10/20)" },
];

const INDIA_CBSE_GRADING: BasicGradingBand[] = [
  { grade: "A1", minScore: 91, maxScore: 100, remark: "Outstanding" },
  { grade: "A2", minScore: 81, maxScore: 90, remark: "Excellent" },
  { grade: "B1", minScore: 71, maxScore: 80, remark: "Very Good" },
  { grade: "B2", minScore: 61, maxScore: 70, remark: "Good" },
  { grade: "C1", minScore: 51, maxScore: 60, remark: "Fair" },
  { grade: "C2", minScore: 41, maxScore: 50, remark: "Average" },
  { grade: "D", minScore: 33, maxScore: 40, remark: "Pass" },
  { grade: "E", minScore: 0, maxScore: 32, remark: "Needs Improvement" },
];

const NG_NURSERY_SUBJECTS = [
  "Numeracy",
  "Literacy & Phonics",
  "Rhymes & Songs",
  "Health Habits",
  "Social Habits",
  "Handwriting & Creative Arts",
];

const NG_PRIMARY_SUBJECTS = [
  "English Studies",
  "Mathematics",
  "Basic Science & Technology",
  "National Values (Civic & Social Studies)",
  "Pre-Vocational Studies",
  "Christian / Islamic Religious Studies",
  "Cultural & Creative Arts",
  "Nigerian Language",
  "Computer Studies / ICT",
];

const NG_JSS_SUBJECTS = [
  "English Studies",
  "Mathematics",
  "Basic Science",
  "Basic Technology",
  "Social Studies",
  "Civic Education",
  "Business Studies",
  "Agricultural Science",
  "Home Economics",
  "Computer Studies",
  "Cultural & Creative Arts",
  "French / Nigerian Language",
];

const NG_SSS_SUBJECTS = [
  "English Language",
  "General Mathematics",
  "Civic Education",
  "Physics",
  "Chemistry",
  "Biology",
  "Economics",
  "Government",
  "Literature-in-English",
  "Financial Accounting",
  "Commerce",
  "Data Processing / ICT",
];

const GENERAL_EARLY_SUBS = ["Literacy & Phonics", "Early Numeracy", "Discovery & Play", "Creative Arts", "Physical Development"];
const GENERAL_PRIMARY_SUBS = ["English Language", "Mathematics", "Science", "Social Studies", "Creative Arts", "ICT / Computing", "Physical Education"];
const GENERAL_JSS_SUBS = ["English Language", "Mathematics", "Integrated Science", "Social Studies", "Civic Education", "Computing / ICT", "Foreign Language", "Creative Arts"];
const GENERAL_SSS_SUBS = ["English Language", "Mathematics", "Physics", "Chemistry", "Biology", "Economics", "History / Government", "Computer Science", "Literature"];

export const EDUCATION_FRAMEWORKS: Record<EducationFrameworkId, EducationFrameworkPreset> = {
  NG: {
    id: "NG",
    systemName: "Nigerian 6-3-3-4 / NERDC System",
    description: "Creche / Kindergarten / Nursery 1–3 – SS 3 • 3 Terms • CA1 (20) + CA2 (20) + Exam (60) • WAEC A1–F9",
    defaultTermCount: 3,
    defaultTerms: [{ name: "First Term" }, { name: "Second Term" }, { name: "Third Term" }],
    assessmentWeights: { ca1Label: "1st CA", ca1Max: 20, ca2Label: "2nd CA", ca2Max: 20, examLabel: "Exam", examMax: 60 },
    gradingScale: WAEC_GRADING,
    classes: [
      { name: "Creche", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: NG_NURSERY_SUBJECTS, suggestedTermFee: 55000 },
      { name: "Pre-Nursery", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: NG_NURSERY_SUBJECTS, suggestedTermFee: 60000 },
      { name: "Kindergarten", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: NG_NURSERY_SUBJECTS, suggestedTermFee: 62000 },
      { name: "Nursery 1", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: NG_NURSERY_SUBJECTS, suggestedTermFee: 65000 },
      { name: "Nursery 2", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: NG_NURSERY_SUBJECTS, suggestedTermFee: 70000 },
      { name: "Nursery 3", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: NG_NURSERY_SUBJECTS, suggestedTermFee: 75000 },
      { name: "Primary 1", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: NG_PRIMARY_SUBJECTS, suggestedTermFee: 85000 },
      { name: "Primary 2", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: NG_PRIMARY_SUBJECTS, suggestedTermFee: 85000 },
      { name: "Primary 3", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: NG_PRIMARY_SUBJECTS, suggestedTermFee: 90000 },
      { name: "Primary 4", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: NG_PRIMARY_SUBJECTS, suggestedTermFee: 95000 },
      { name: "Primary 5", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: NG_PRIMARY_SUBJECTS, suggestedTermFee: 100000 },
      { name: "Primary 6", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: NG_PRIMARY_SUBJECTS, suggestedTermFee: 110000 },
      { name: "JSS 1", stage: "Junior Secondary", defaultArms: ["A", "B", "C"], defaultSubjects: NG_JSS_SUBJECTS, suggestedTermFee: 135000 },
      { name: "JSS 2", stage: "Junior Secondary", defaultArms: ["A", "B", "C"], defaultSubjects: NG_JSS_SUBJECTS, suggestedTermFee: 140000 },
      { name: "JSS 3", stage: "Junior Secondary", defaultArms: ["A", "B", "C"], defaultSubjects: NG_JSS_SUBJECTS, suggestedTermFee: 150000 },
      { name: "SS 1", stage: "Senior Secondary", defaultArms: ["Science", "Art", "Commercial"], defaultSubjects: NG_SSS_SUBJECTS, suggestedTermFee: 165000 },
      { name: "SS 2", stage: "Senior Secondary", defaultArms: ["Science", "Art", "Commercial"], defaultSubjects: NG_SSS_SUBJECTS, suggestedTermFee: 175000 },
      { name: "SS 3", stage: "Senior Secondary", defaultArms: ["Science", "Art", "Commercial"], defaultSubjects: NG_SSS_SUBJECTS, suggestedTermFee: 190000 },
    ],
  },
  GH: {
    id: "GH",
    systemName: "Ghana GES / NaCCA System",
    description: "Creche / Nursery 1–2 / KG 1–2 – SHS 3 • 3 Terms • SBA (30) + Exam (70) • WAEC A1–F9",
    defaultTermCount: 3,
    defaultTerms: [{ name: "First Term" }, { name: "Second Term" }, { name: "Third Term" }],
    assessmentWeights: { ca1Label: "Class Work", ca1Max: 15, ca2Label: "Project/SBA", ca2Max: 15, examLabel: "Exam", examMax: 70 },
    gradingScale: WAEC_GRADING,
    classes: [
      { name: "Creche", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1000 },
      { name: "Nursery 1", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1100 },
      { name: "Nursery 2", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1150 },
      { name: "KG 1", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1200 },
      { name: "KG 2", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1200 },
      { name: "Basic 1", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_PRIMARY_SUBS, suggestedTermFee: 1500 },
      { name: "Basic 2", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_PRIMARY_SUBS, suggestedTermFee: 1500 },
      { name: "Basic 3", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_PRIMARY_SUBS, suggestedTermFee: 1600 },
      { name: "Basic 4", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_PRIMARY_SUBS, suggestedTermFee: 1700 },
      { name: "Basic 5", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_PRIMARY_SUBS, suggestedTermFee: 1800 },
      { name: "Basic 6", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_PRIMARY_SUBS, suggestedTermFee: 1900 },
      { name: "JHS 1", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_JSS_SUBS, suggestedTermFee: 2200 },
      { name: "JHS 2", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_JSS_SUBS, suggestedTermFee: 2300 },
      { name: "JHS 3", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: GENERAL_JSS_SUBS, suggestedTermFee: 2500 },
      { name: "SHS 1", stage: "Senior Secondary", defaultArms: ["Science", "Arts", "Business"], defaultSubjects: GENERAL_SSS_SUBS, suggestedTermFee: 2800 },
      { name: "SHS 2", stage: "Senior Secondary", defaultArms: ["Science", "Arts", "Business"], defaultSubjects: GENERAL_SSS_SUBS, suggestedTermFee: 2900 },
      { name: "SHS 3", stage: "Senior Secondary", defaultArms: ["Science", "Arts", "Business"], defaultSubjects: GENERAL_SSS_SUBS, suggestedTermFee: 3000 },
    ],
  },
  KE: {
    id: "KE",
    systemName: "Kenya CBC (2-6-3-3) System",
    description: "Playgroup / PP1 – Grade 12 • 3 Terms • Competency Assessment (EE–BE)",
    defaultTermCount: 3,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }, { name: "Term 3" }],
    assessmentWeights: { ca1Label: "Opener/CAT 1", ca1Max: 20, ca2Label: "Mid-Term", ca2Max: 20, examLabel: "End-Term", examMax: 60 },
    gradingScale: KENYA_CBC_GRADING,
    classes: [
      { name: "Playgroup / Daycare", stage: "Early Years", defaultArms: ["East", "West"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 12000 },
      { name: "PP 1", stage: "Early Years", defaultArms: ["East", "West"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 15000 },
      { name: "PP 2", stage: "Early Years", defaultArms: ["East", "West"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 15000 },
      ...Array.from({ length: 6 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["East", "West"],
        defaultSubjects: ["English", "Kiswahili", "Mathematics", "Science & Technology", "Social Studies", "CRE / IRE", "Creative Arts"],
        suggestedTermFee: 22000 + i * 1500,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 7}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["East", "West"],
        defaultSubjects: ["English", "Kiswahili", "Mathematics", "Integrated Science", "Pre-Technical Studies", "Social Studies", "Agriculture & Nutrition", "Computer Science"],
        suggestedTermFee: 32000 + i * 2000,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 10}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["STEM", "Social Sciences", "Arts & Sports"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 42000 + i * 2500,
      })),
    ],
  },
  ZA: {
    id: "ZA",
    systemName: "South Africa CAPS / NSC System",
    description: "Creche / Grade RR – Grade 12 • 4 Terms • SBA (25) + Exam (75) • NSC Levels 7–1",
    defaultTermCount: 4,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }, { name: "Term 3" }, { name: "Term 4" }],
    assessmentWeights: { ca1Label: "SBA Task 1", ca1Max: 15, ca2Label: "SBA Task 2", ca2Max: 10, examLabel: "Exam", examMax: 75 },
    gradingScale: SA_CAPS_GRADING,
    classes: [
      { name: "Creche / Playgroup", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: ["Home Language", "Early Numeracy", "Life Skills"], suggestedTermFee: 3000 },
      { name: "Grade RR", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: ["Home Language", "Mathematics", "Life Skills"], suggestedTermFee: 3250 },
      { name: "Grade R", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: ["Home Language", "Mathematics", "Life Skills"], suggestedTermFee: 3500 },
      ...Array.from({ length: 7 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["Home Language", "First Additional Language", "Mathematics", "Natural Sciences & Technology", "Social Sciences", "Life Skills"],
        suggestedTermFee: 4200 + i * 250,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        name: `Grade ${i + 8}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["Home Language", "First Additional Language", "Mathematics", "Natural Sciences", "Social Sciences", "Economic & Management Sciences", "Technology", "Life Orientation"],
        suggestedTermFee: 6000 + i * 300,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 10}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["Home Language", "First Additional Language", "Mathematics", "Physical Sciences", "Life Sciences", "Accounting", "Life Orientation"],
        suggestedTermFee: 7000 + i * 400,
      })),
    ],
  },
  GB: {
    id: "GB",
    systemName: "British National Curriculum (EYFS – KS5)",
    description: "Pre-Nursery / Nursery / Reception – Year 13 • 3 Terms • GCSE 9–1",
    defaultTermCount: 3,
    defaultTerms: [{ name: "Autumn Term" }, { name: "Spring Term" }, { name: "Summer Term" }],
    assessmentWeights: { ca1Label: "Coursework", ca1Max: 20, ca2Label: "Mid-Term", ca2Max: 20, examLabel: "Term Exam", examMax: 60 },
    gradingScale: UK_GCSE_GRADING,
    classes: [
      { name: "Pre-Nursery (EYFS)", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1700 },
      { name: "Nursery (EYFS)", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1800 },
      { name: "Reception", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1900 },
      ...Array.from({ length: 6 }, (_, i) => ({
        name: `Year ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English", "Mathematics", "Science", "Computing", "History", "Geography", "Art & Design", "PE"],
        suggestedTermFee: 2400 + i * 100,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Year ${i + 7}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English", "Mathematics", "Biology", "Chemistry", "Physics", "Computing", "Modern Languages", "Humanities"],
        suggestedTermFee: 3200 + i * 150,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Year ${i + 10}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English Literature", "Mathematics", "Physics", "Chemistry", "Biology", "Economics", "Computer Science", "History"],
        suggestedTermFee: 3800 + i * 200,
      })),
    ],
  },
  US: {
    id: "US",
    systemName: "American K–12 System",
    description: "Preschool / Pre-K / Kindergarten – Grade 12 • 2 Semesters • A+ to F Grading Scale",
    defaultTermCount: 2,
    defaultTerms: [{ name: "Fall Semester" }, { name: "Spring Semester" }],
    assessmentWeights: { ca1Label: "Homework/Labs", ca1Max: 25, ca2Label: "Midterm", ca2Max: 25, examLabel: "Final Exam", examMax: 50 },
    gradingScale: US_GPA_GRADING,
    classes: [
      { name: "Preschool / Nursery", stage: "Early Years", defaultArms: ["Room 1", "Room 2"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1850 },
      { name: "Pre-K", stage: "Early Years", defaultArms: ["Room 1", "Room 2"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 2000 },
      { name: "Kindergarten", stage: "Early Years", defaultArms: ["Room 1", "Room 2"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 2200 },
      ...Array.from({ length: 5 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English Language Arts", "Mathematics", "Science", "Social Studies", "Art & Music", "PE"],
        suggestedTermFee: 2800,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 6}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English Language Arts", "Pre-Algebra / Math", "General Science", "World History", "Computer Science", "Spanish / French"],
        suggestedTermFee: 3400,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Grade ${i + 9}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English", "Algebra / Calculus", "Biology / Chemistry / Physics", "US & World History", "Computer Science", "Economics"],
        suggestedTermFee: 4000,
      })),
    ],
  },
  FR: {
    id: "FR",
    systemName: "Francophone System (Maternelle – Terminale)",
    description: "Maternelle (TPS / PS / MS / GS) – Terminale • 3 Trimestres • Mentions TB – I",
    defaultTermCount: 3,
    defaultTerms: [{ name: "1er Trimestre" }, { name: "2e Trimestre" }, { name: "3e Trimestre" }],
    assessmentWeights: { ca1Label: "Interrogation", ca1Max: 20, ca2Label: "Devoir", ca2Max: 20, examLabel: "Composition", examMax: 60 },
    gradingScale: FRANCOPHONE_GRADING,
    classes: [
      { name: "Toute Petite Section", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 420 },
      { name: "Petite Section", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 450 },
      { name: "Moyenne Section", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 450 },
      { name: "Grande Section", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 450 },
      { name: "CP", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "Sciences", "Histoire-Géographie", "Éducation Civique"], suggestedTermFee: 550 },
      { name: "CE1", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "Sciences", "Histoire-Géographie", "Éducation Civique"], suggestedTermFee: 550 },
      { name: "CE2", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "Sciences", "Histoire-Géographie", "Éducation Civique"], suggestedTermFee: 550 },
      { name: "CM1", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "Sciences", "Histoire-Géographie", "Anglais"], suggestedTermFee: 600 },
      { name: "CM2", stage: "Primary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "Sciences", "Histoire-Géographie", "Anglais"], suggestedTermFee: 600 },
      { name: "6ème", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "SVT", "Physique-Chimie", "Histoire-Géo", "Anglais", "Informatique"], suggestedTermFee: 700 },
      { name: "5ème", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "SVT", "Physique-Chimie", "Histoire-Géo", "Anglais", "Informatique"], suggestedTermFee: 700 },
      { name: "4ème", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "SVT", "Physique-Chimie", "Histoire-Géo", "Anglais", "Informatique"], suggestedTermFee: 750 },
      { name: "3ème", stage: "Junior Secondary", defaultArms: ["A", "B"], defaultSubjects: ["Français", "Mathématiques", "SVT", "Physique-Chimie", "Histoire-Géo", "Anglais", "Informatique"], suggestedTermFee: 750 },
      { name: "Seconde", stage: "Senior Secondary", defaultArms: ["S", "L"], defaultSubjects: ["Français", "Mathématiques", "Physique-Chimie", "SVT", "Philosophie", "Anglais", "Économie"], suggestedTermFee: 850 },
      { name: "Première", stage: "Senior Secondary", defaultArms: ["S", "L"], defaultSubjects: ["Français", "Mathématiques", "Physique-Chimie", "SVT", "Philosophie", "Anglais", "Économie"], suggestedTermFee: 850 },
      { name: "Terminale", stage: "Senior Secondary", defaultArms: ["S", "L"], defaultSubjects: ["Français", "Mathématiques", "Physique-Chimie", "SVT", "Philosophie", "Anglais", "Économie"], suggestedTermFee: 900 },
    ],
  },
  IN: {
    id: "IN",
    systemName: "Indian CBSE / ICSE System",
    description: "Playgroup / Nursery / LKG / UKG – Class 12 • 2 Terms • CBSE A1–E Grading",
    defaultTermCount: 2,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }],
    assessmentWeights: { ca1Label: "Periodic Test", ca1Max: 20, ca2Label: "Internal Assessment", ca2Max: 20, examLabel: "Term Exam", examMax: 60 },
    gradingScale: INDIA_CBSE_GRADING,
    classes: [
      { name: "Playgroup", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 15000 },
      { name: "Nursery", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 16500 },
      { name: "LKG", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 18000 },
      { name: "UKG", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 18000 },
      ...Array.from({ length: 5 }, (_, i) => ({
        name: `Class ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English", "Hindi / Regional Language", "Mathematics", "Environmental Studies", "Computer Science"],
        suggestedTermFee: 24000,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Class ${i + 6}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English", "Mathematics", "Science", "Social Science", "Second Language", "Computer Applications"],
        suggestedTermFee: 28000,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Class ${i + 9}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["Science", "Commerce", "Humanities"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 34000,
      })),
    ],
  },
  UG_TZ: {
    id: "UG_TZ",
    systemName: "East African Primary & O/A-Level System",
    description: "Baby / Middle / Top Class – Senior 6 / Form 6 • 3 Terms • CA (30) + Exam (70)",
    defaultTermCount: 3,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }, { name: "Term 3" }],
    assessmentWeights: { ca1Label: "BOT / Quiz", ca1Max: 15, ca2Label: "Mid-Term", ca2Max: 15, examLabel: "End of Term", examMax: 70 },
    gradingScale: WAEC_GRADING,
    classes: [
      { name: "Baby Class", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 420000 },
      { name: "Middle Class", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 450000 },
      { name: "Top Class", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 480000 },
      ...Array.from({ length: 7 }, (_, i) => ({
        name: `Primary ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_PRIMARY_SUBS,
        suggestedTermFee: 600000,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Senior ${i + 1}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_JSS_SUBS,
        suggestedTermFee: 850000,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        name: `Senior ${i + 5}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["Science", "Arts"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 950000,
      })),
    ],
  },
  RW: {
    id: "RW",
    systemName: "Rwanda REB Competence-Based System",
    description: "Nursery 1–3 – S6 • 3 Terms • Continuous Assessment + Exam",
    defaultTermCount: 3,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }, { name: "Term 3" }],
    assessmentWeights: { ca1Label: "Quiz / CA1", ca1Max: 20, ca2Label: "Test / CA2", ca2Max: 20, examLabel: "Exam", examMax: 60 },
    gradingScale: WAEC_GRADING,
    classes: [
      { name: "Nursery 1", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 120000 },
      { name: "Nursery 2", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 120000 },
      { name: "Nursery 3", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 125000 },
      ...Array.from({ length: 6 }, (_, i) => ({
        name: `P${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: ["English", "Kinyarwanda", "French", "Mathematics", "Science & Elementary Tech", "Social Studies"],
        suggestedTermFee: 180000,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `S${i + 1}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_JSS_SUBS,
        suggestedTermFee: 240000,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `S${i + 4}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["STEM", "Humanities"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 280000,
      })),
    ],
  },
  ZW_ZM: {
    id: "ZW_ZM",
    systemName: "Southern African ECD – Form 6 System",
    description: "Creche / ECD A–B – Form 6 • 3 Terms • Continuous Assessment + Exam",
    defaultTermCount: 3,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }, { name: "Term 3" }],
    assessmentWeights: { ca1Label: "CA 1", ca1Max: 20, ca2Label: "CA 2", ca2Max: 20, examLabel: "End of Term Exam", examMax: 60 },
    gradingScale: WAEC_GRADING,
    classes: [
      { name: "Creche / Playgroup", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 250 },
      { name: "ECD A", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 300 },
      { name: "ECD B", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 300 },
      ...Array.from({ length: 7 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_PRIMARY_SUBS,
        suggestedTermFee: 450,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Form ${i + 1}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_JSS_SUBS,
        suggestedTermFee: 600,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        name: `Form ${i + 5}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["Sciences", "Commercials", "Arts"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 700,
      })),
    ],
  },
  CA_AU: {
    id: "CA_AU",
    systemName: "Commonwealth K–12 / Year 13 System",
    description: "Pre-School / JK / Kindergarten / Prep – Grade 12 / Year 13 • 3–4 Terms • A+ to F",
    defaultTermCount: 3,
    defaultTerms: [{ name: "Term 1" }, { name: "Term 2" }, { name: "Term 3" }],
    assessmentWeights: { ca1Label: "Assignments", ca1Max: 25, ca2Label: "Mid-Term", ca2Max: 25, examLabel: "Final Exam", examMax: 50 },
    gradingScale: US_GPA_GRADING,
    classes: [
      { name: "Pre-School / Nursery", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1600 },
      { name: "Junior Kindergarten", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1700 },
      { name: "Kindergarten / Prep", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1800 },
      ...Array.from({ length: 6 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_PRIMARY_SUBS,
        suggestedTermFee: 2200,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 7}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_JSS_SUBS,
        suggestedTermFee: 2600,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: i === 3 ? "Grade 13 / Year 13" : `Grade ${i + 10}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 3000,
      })),
    ],
  },
  DE: {
    id: "DE",
    systemName: "European Grundschule – Sekundarstufe System",
    description: "Kita / Vorschule – Klasse 13 • 2 Halbjahre • Continuous Assessment & Exams",
    defaultTermCount: 2,
    defaultTerms: [{ name: "1. Semester / Term 1" }, { name: "2. Semester / Term 2" }],
    assessmentWeights: { ca1Label: "Oral / Classwork", ca1Max: 25, ca2Label: "Written Test", ca2Max: 25, examLabel: "Final Exam", examMax: 50 },
    gradingScale: US_GPA_GRADING,
    classes: [
      { name: "Kita / Nursery", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 900 },
      { name: "Vorschule / Kindergarten", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 1000 },
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_PRIMARY_SUBS,
        suggestedTermFee: 1400,
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        name: `Grade ${i + 5}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_JSS_SUBS,
        suggestedTermFee: 1800,
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        name: `Grade ${i + 10}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 2200,
      })),
    ],
  },
  INTL: {
    id: "INTL",
    systemName: "General Basic Education (K–12) System",
    description: "Creche / Nursery / Kindergarten – Grade 12 • 3 Terms • CA1 (20) + CA2 (20) + Exam (60)",
    defaultTermCount: 3,
    defaultTerms: [{ name: "First Term" }, { name: "Second Term" }, { name: "Third Term" }],
    assessmentWeights: { ca1Label: "CA 1", ca1Max: 20, ca2Label: "CA 2", ca2Max: 20, examLabel: "Exam", examMax: 60 },
    gradingScale: US_GPA_GRADING,
    classes: [
      { name: "Creche / Playgroup", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 450 },
      { name: "Pre-Nursery / Pre-K", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 480 },
      { name: "Nursery", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 500 },
      { name: "Kindergarten", stage: "Early Years", defaultArms: ["A", "B"], defaultSubjects: GENERAL_EARLY_SUBS, suggestedTermFee: 550 },
      ...Array.from({ length: 6 }, (_, i) => ({
        name: `Grade ${i + 1}`,
        stage: "Primary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_PRIMARY_SUBS,
        suggestedTermFee: 650,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 7}`,
        stage: "Junior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_JSS_SUBS,
        suggestedTermFee: 800,
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `Grade ${i + 10}`,
        stage: "Senior Secondary" as const,
        defaultArms: ["A", "B"],
        defaultSubjects: GENERAL_SSS_SUBS,
        suggestedTermFee: 950,
      })),
    ],
  },
};

// =========================================================================
// COMPREHENSIVE WORLD COUNTRY LIST (195 Countries -> Currency + System)
// =========================================================================

export interface CountryCatalogEntry {
  code: string;
  name: string;
  currency: string;
  framework: EducationFrameworkId;
  customSystemLabel?: string;
}

const RAW_COUNTRIES: Array<[string, string, string, EducationFrameworkId, string?]> = [
  ["AF", "Afghanistan", "USD", "INTL"],
  ["AL", "Albania", "USD", "INTL"],
  ["DZ", "Algeria", "USD", "FR", "Algerian National System (Primaire – Lycée)"],
  ["AD", "Andorra", "USD", "FR"],
  ["AO", "Angola", "USD", "INTL"],
  ["AG", "Antigua and Barbuda", "USD", "GB"],
  ["AR", "Argentina", "USD", "INTL"],
  ["AM", "Armenia", "USD", "INTL"],
  ["AU", "Australia", "USD", "CA_AU", "Australian Curriculum (Prep – Year 12)"],
  ["AT", "Austria", "USD", "DE"],
  ["AZ", "Azerbaijan", "USD", "INTL"],
  ["BS", "Bahamas", "USD", "GB"],
  ["BH", "Bahrain", "USD", "INTL"],
  ["BD", "Bangladesh", "USD", "IN", "Bangladesh National Curriculum (Class 1 – 12)"],
  ["BB", "Barbados", "USD", "GB"],
  ["BY", "Belarus", "USD", "INTL"],
  ["BE", "Belgium", "USD", "FR"],
  ["BZ", "Belize", "USD", "GB"],
  ["BJ", "Benin", "USD", "FR", "Benin Francophone System (Maternelle – Terminale)"],
  ["BT", "Bhutan", "USD", "IN"],
  ["BO", "Bolivia", "USD", "INTL"],
  ["BA", "Bosnia and Herzegovina", "USD", "INTL"],
  ["BW", "Botswana", "USD", "ZW_ZM", "Botswana Basic Education (Std 1 – Form 5)"],
  ["BR", "Brazil", "USD", "INTL", "Brazilian BNCC (Infantil – Ensino Médio)"],
  ["BN", "Brunei", "USD", "GB"],
  ["BG", "Bulgaria", "USD", "INTL"],
  ["BF", "Burkina Faso", "USD", "FR", "Burkina Faso National System (CP – Terminale)"],
  ["BI", "Burundi", "USD", "FR"],
  ["CV", "Cabo Verde", "USD", "INTL"],
  ["KH", "Cambodia", "USD", "INTL"],
  ["CM", "Cameroon", "USD", "NG", "Cameroon Basic & Secondary (Anglophone/Francophone)"],
  ["CA", "Canada", "USD", "CA_AU", "Canadian Provincial K–12 System"],
  ["CF", "Central African Republic", "USD", "FR"],
  ["TD", "Chad", "USD", "FR"],
  ["CL", "Chile", "USD", "INTL"],
  ["CN", "China", "USD", "INTL", "Chinese K–12 National System"],
  ["CO", "Colombia", "USD", "INTL"],
  ["KM", "Comoros", "USD", "FR"],
  ["CG", "Congo (Republic of the)", "USD", "FR"],
  ["CD", "Congo (Democratic Republic of the)", "USD", "FR", "DRC National System (Maternelle – 6e Secondaire)"],
  ["CR", "Costa Rica", "USD", "INTL"],
  ["CI", "Côte d'Ivoire", "USD", "FR", "Ivorian National System (Maternelle – Terminale)"],
  ["HR", "Croatia", "USD", "INTL"],
  ["CU", "Cuba", "USD", "INTL"],
  ["CY", "Cyprus", "USD", "GB"],
  ["CZ", "Czech Republic", "USD", "DE"],
  ["DK", "Denmark", "USD", "INTL"],
  ["DJ", "Djibouti", "USD", "FR"],
  ["DM", "Dominica", "USD", "GB"],
  ["DO", "Dominican Republic", "USD", "INTL"],
  ["EC", "Ecuador", "USD", "INTL"],
  ["EG", "Egypt", "USD", "INTL", "Egyptian National K–12 (KG – Thanawiya Amma)"],
  ["SV", "El Salvador", "USD", "INTL"],
  ["GQ", "Equatorial Guinea", "USD", "INTL"],
  ["ER", "Eritrea", "USD", "INTL"],
  ["EE", "Estonia", "USD", "INTL"],
  ["SZ", "Eswatini", "ZAR", "ZW_ZM"],
  ["ET", "Ethiopia", "USD", "INTL", "Ethiopian National K–12 (KG – Grade 12)"],
  ["FJ", "Fiji", "USD", "CA_AU"],
  ["FI", "Finland", "USD", "INTL", "Finnish Comprehensive Basic Education"],
  ["FR", "France", "USD", "FR", "French National Curriculum (Maternelle – Terminale)"],
  ["GA", "Gabon", "USD", "FR"],
  ["GM", "Gambia", "USD", "NG", "Gambian 9-3 / WAEC Basic Education System"],
  ["GE", "Georgia", "USD", "INTL"],
  ["DE", "Germany", "USD", "DE", "German Grundschule – Sekundarstufe System"],
  ["GH", "Ghana", "GHS", "GH", "Ghana GES / NaCCA System (KG 1 – SHS 3)"],
  ["GR", "Greece", "USD", "INTL"],
  ["GD", "Grenada", "USD", "GB"],
  ["GT", "Guatemala", "USD", "INTL"],
  ["GN", "Guinea", "USD", "FR"],
  ["GW", "Guinea-Bissau", "USD", "INTL"],
  ["GY", "Guyana", "USD", "GB"],
  ["HT", "Haiti", "USD", "FR"],
  ["HN", "Honduras", "USD", "INTL"],
  ["HU", "Hungary", "USD", "INTL"],
  ["IS", "Iceland", "USD", "INTL"],
  ["IN", "India", "USD", "IN", "Indian CBSE / ICSE System (LKG – Class 12)"],
  ["ID", "Indonesia", "USD", "INTL", "Indonesian Kurikulum Merdeka (TK – SMA)"],
  ["IR", "Iran", "USD", "INTL"],
  ["IQ", "Iraq", "USD", "INTL"],
  ["IE", "Ireland", "USD", "GB", "Irish Primary & Post-Primary System"],
  ["IL", "Israel", "USD", "INTL"],
  ["IT", "Italy", "USD", "INTL"],
  ["JM", "Jamaica", "USD", "GB", "Jamaican CSEC / CAPE System"],
  ["JP", "Japan", "USD", "INTL", "Japanese 6-3-3 System"],
  ["JO", "Jordan", "USD", "INTL"],
  ["KZ", "Kazakhstan", "USD", "INTL"],
  ["KE", "Kenya", "KES", "KE", "Kenya CBC (2-6-3-3) System (PP1 – Grade 12)"],
  ["KI", "Kiribati", "USD", "CA_AU"],
  ["KP", "Korea (North)", "USD", "INTL"],
  ["KR", "Korea (South)", "USD", "INTL", "South Korean 6-3-3 K–12 System"],
  ["KW", "Kuwait", "USD", "INTL"],
  ["KG", "Kyrgyzstan", "USD", "INTL"],
  ["LA", "Laos", "USD", "INTL"],
  ["LV", "Latvia", "USD", "INTL"],
  ["LB", "Lebanon", "USD", "FR"],
  ["LS", "Lesotho", "ZAR", "ZW_ZM"],
  ["LR", "Liberia", "USD", "NG", "Liberian WAEC 6-3-3 Basic System"],
  ["LY", "Libya", "USD", "INTL"],
  ["LI", "Liechtenstein", "USD", "DE"],
  ["LT", "Lithuania", "USD", "INTL"],
  ["LU", "Luxembourg", "USD", "FR"],
  ["MG", "Madagascar", "USD", "FR"],
  ["MW", "Malawi", "USD", "ZW_ZM", "Malawi Primary & MSCE Secondary System"],
  ["MY", "Malaysia", "USD", "GB", "Malaysian KSSR / KSSM System"],
  ["MV", "Maldives", "USD", "GB"],
  ["ML", "Mali", "USD", "FR"],
  ["MT", "Malta", "USD", "GB"],
  ["MH", "Marshall Islands", "USD", "US"],
  ["MR", "Mauritania", "USD", "FR"],
  ["MU", "Mauritius", "USD", "GB"],
  ["MX", "Mexico", "USD", "INTL", "Mexican SEP Básica & Media Superior"],
  ["FM", "Micronesia", "USD", "US"],
  ["MD", "Moldova", "USD", "INTL"],
  ["MC", "Monaco", "USD", "FR"],
  ["MN", "Mongolia", "USD", "INTL"],
  ["ME", "Montenegro", "USD", "INTL"],
  ["MA", "Morocco", "USD", "FR", "Moroccan National System (Primaire – Baccalauréat)"],
  ["MZ", "Mozambique", "USD", "INTL"],
  ["MM", "Myanmar", "USD", "INTL"],
  ["NA", "Namibia", "ZAR", "ZA", "Namibian Basic Education (Pre-Primary – Grade 12)"],
  ["NR", "Nauru", "USD", "CA_AU"],
  ["NP", "Nepal", "USD", "IN"],
  ["NL", "Netherlands", "USD", "DE"],
  ["NZ", "New Zealand", "USD", "CA_AU", "New Zealand NCEA / Year 1–13 System"],
  ["NI", "Nicaragua", "USD", "INTL"],
  ["NE", "Niger", "USD", "FR"],
  ["NG", "Nigeria", "NGN", "NG", "Nigerian 6-3-3-4 / NERDC System (Creche / Kindergarten / Nursery 1–3 – SS 3)"],
  ["MK", "North Macedonia", "USD", "INTL"],
  ["NO", "Norway", "USD", "INTL"],
  ["OM", "Oman", "USD", "INTL"],
  ["PK", "Pakistan", "USD", "IN", "Pakistani Matric / FSc & O/A-Level System"],
  ["PW", "Palau", "USD", "US"],
  ["PS", "Palestine", "USD", "INTL"],
  ["PA", "Panama", "USD", "INTL"],
  ["PG", "Papua New Guinea", "USD", "CA_AU"],
  ["PY", "Paraguay", "USD", "INTL"],
  ["PE", "Peru", "USD", "INTL"],
  ["PH", "Philippines", "USD", "US", "Philippine DepEd K–12 System"],
  ["PL", "Poland", "USD", "INTL"],
  ["PT", "Portugal", "USD", "INTL"],
  ["QA", "Qatar", "USD", "INTL"],
  ["RO", "Romania", "USD", "INTL"],
  ["RU", "Russia", "USD", "INTL"],
  ["RW", "Rwanda", "USD", "RW", "Rwanda REB Competence-Based System (Nursery – S6)"],
  ["KN", "Saint Kitts and Nevis", "USD", "GB"],
  ["LC", "Saint Lucia", "USD", "GB"],
  ["VC", "Saint Vincent and the Grenadines", "USD", "GB"],
  ["WS", "Samoa", "USD", "CA_AU"],
  ["SM", "San Marino", "USD", "INTL"],
  ["ST", "Sao Tome and Principe", "USD", "INTL"],
  ["SA", "Saudi Arabia", "USD", "INTL"],
  ["SN", "Senegal", "USD", "FR", "Senegalese National System (Maternelle – Terminale)"],
  ["RS", "Serbia", "USD", "INTL"],
  ["SC", "Seychelles", "USD", "GB"],
  ["SL", "Sierra Leone", "USD", "NG", "Sierra Leone 6-3-3-4 / WAEC System"],
  ["SG", "Singapore", "USD", "GB", "Singapore MOE Primary & Secondary System"],
  ["SK", "Slovakia", "USD", "DE"],
  ["SI", "Slovenia", "USD", "INTL"],
  ["SB", "Solomon Islands", "USD", "CA_AU"],
  ["SO", "Somalia", "USD", "INTL"],
  ["ZA", "South Africa", "ZAR", "ZA", "South Africa CAPS / NSC System (Grade R – Grade 12)"],
  ["SS", "South Sudan", "USD", "UG_TZ"],
  ["ES", "Spain", "USD", "INTL"],
  ["LK", "Sri Lanka", "USD", "IN"],
  ["SD", "Sudan", "USD", "INTL"],
  ["SR", "Suriname", "USD", "INTL"],
  ["SE", "Sweden", "USD", "INTL"],
  ["CH", "Switzerland", "USD", "DE"],
  ["SY", "Syria", "USD", "INTL"],
  ["TW", "Taiwan", "USD", "INTL"],
  ["TJ", "Tajikistan", "USD", "INTL"],
  ["TZ", "Tanzania", "USD", "UG_TZ", "Tanzania NECTA System (Nursery – Form 6)"],
  ["TH", "Thailand", "USD", "INTL"],
  ["TL", "Timor-Leste", "USD", "INTL"],
  ["TG", "Togo", "USD", "FR", "Togolese National System (CP – Terminale)"],
  ["TO", "Tonga", "USD", "CA_AU"],
  ["TT", "Trinidad and Tobago", "USD", "GB"],
  ["TN", "Tunisia", "USD", "FR"],
  ["TR", "Turkey", "USD", "INTL"],
  ["TM", "Turkmenistan", "USD", "INTL"],
  ["TV", "Tuvalu", "USD", "CA_AU"],
  ["UG", "Uganda", "USD", "UG_TZ", "Uganda UNEB System (Nursery – Senior 6)"],
  ["UA", "Ukraine", "USD", "INTL"],
  ["AE", "United Arab Emirates", "USD", "GB", "UAE MOE / British / IB K–12 System"],
  ["GB", "United Kingdom", "GBP", "GB", "British National Curriculum (Nursery – Year 13)"],
  ["US", "United States", "USD", "US", "American K–12 System (Pre-K – Grade 12)"],
  ["UY", "Uruguay", "USD", "INTL"],
  ["UZ", "Uzbekistan", "USD", "INTL"],
  ["VU", "Vanuatu", "USD", "CA_AU"],
  ["VA", "Vatican City", "USD", "INTL"],
  ["VE", "Venezuela", "USD", "INTL"],
  ["VN", "Vietnam", "USD", "INTL"],
  ["YE", "Yemen", "USD", "INTL"],
  ["ZM", "Zambia", "USD", "ZW_ZM", "Zambia ECZ System (ECE – Grade 12)"],
  ["ZW", "Zimbabwe", "USD", "ZW_ZM", "Zimbabwe ZIMSEC System (ECD – Form 6)"],
];

export const ALL_COUNTRIES: CountryCatalogEntry[] = RAW_COUNTRIES.map(
  ([code, name, currency, framework, customSystemLabel]) => ({
    code,
    name,
    currency,
    framework,
    customSystemLabel,
  }),
);

export const getCountryEntry = (countryCodeOrName?: string): CountryCatalogEntry => {
  const q = (countryCodeOrName || "NG").trim().toLowerCase();
  return (
    ALL_COUNTRIES.find(
      (c) => c.code.toLowerCase() === q || c.name.toLowerCase() === q,
    ) || ALL_COUNTRIES.find((c) => c.code === "NG")!
  );
};

export const inferCountryCodeFromLocation = (location?: string): string => {
  const lower = (location || "").toLowerCase();
  if (!lower) return "NG";
  if (lower.includes("lagos") || lower.includes("abuja") || lower.includes("port harcourt") || lower.includes("ibadan") || lower.includes("enugu") || lower.includes("kano")) return "NG";
  if (lower.includes("accra") || lower.includes("kumasi")) return "GH";
  if (lower.includes("nairobi") || lower.includes("mombasa")) return "KE";
  if (lower.includes("johannesburg") || lower.includes("cape town") || lower.includes("pretoria")) return "ZA";
  if (lower.includes("london") || lower.includes("manchester") || lower.includes("uk")) return "GB";
  if (lower.includes("new york") || lower.includes("california") || lower.includes("texas") || lower.includes("usa")) return "US";
  const direct = ALL_COUNTRIES.find((c) => lower.includes(c.name.toLowerCase()));
  return direct?.code || "NG";
};

export const filterClassesByPhase = (
  classes: PresetClassTemplate[],
  institutionPhase?: string,
): PresetClassTemplate[] => {
  const phaseDef = BASIC_INSTITUTION_PHASES.find((p) => p.value === institutionPhase);
  if (!phaseDef || !phaseDef.includedStages || phaseDef.value === "all_through" || phaseDef.value === "custom") {
    return classes;
  }
  const filtered = classes.filter((c) => phaseDef.includedStages!.includes(c.stage));
  return filtered.length > 0 ? filtered : classes;
};

export const getPresetClassTemplates = (
  countryCode: string,
  options?: {
    institutionPhase?: string;
    curriculumMode?: "preset" | "british" | "american" | "custom";
  },
): { preset: EducationFrameworkPreset; classes: PresetClassTemplate[] } => {
  const country = getCountryEntry(countryCode);
  const frameworkId: EducationFrameworkId =
    options?.curriculumMode === "british"
      ? "GB"
      : options?.curriculumMode === "american"
        ? "US"
        : country.framework;
  const preset = EDUCATION_FRAMEWORKS[frameworkId] || EDUCATION_FRAMEWORKS.INTL;
  const institutionPhase = options?.institutionPhase || "all_through";
  const classes = filterClassesByPhase(preset.classes, institutionPhase);
  return { preset, classes };
};

export const buildBasicClassFromTemplate = (
  cls: PresetClassTemplate,
  order: number,
  defaultTermCount: number,
  customId?: string,
  defaultWeights?: {
    ca1Label: string;
    ca1Max: number;
    ca2Label: string;
    ca2Max: number;
    examLabel: string;
    examMax: number;
  },
  defaultPassMark = 50,
): BasicClassLevel => {
  const classId = customId || `bcls_${Date.now()}_${order}`;
  const seededWeights = defaultWeights
    ? { ...defaultWeights }
    : {
        ca1Label: "1st CA",
        ca1Max: 20,
        ca2Label: "2nd CA",
        ca2Max: 20,
        examLabel: "Exam",
        examMax: 60,
      };
  return {
    id: classId,
    name: cls.name,
    stage: cls.stage,
    order,
    arms: [],
    subjects: cls.defaultSubjects.map((subName, sIdx) => ({
      id: `${classId}_sub_${sIdx + 1}`,
      name: subName,
      code: `${cls.name.replace(/\s+/g, "").slice(0, 4).toUpperCase()}${101 + sIdx}`,
      instructorName: "",
      assessmentWeights: { ...seededWeights },
      promotionPassMark: defaultPassMark,
    })),
    tuitionPerTerm: cls.suggestedTermFee,
    tuitionPerSession: cls.suggestedTermFee * defaultTermCount,
  };
};

export const createBasicEducationConfigFromPreset = (
  countryCode: string,
  options?: {
    institutionPhase?: string;
    schoolName?: string;
    schoolAddress?: string;
    schoolMotto?: string;
    logoUrl?: string;
    currency?: string;
    curriculumMode?: "preset" | "british" | "american" | "custom";
    billingCadence?: "per_term" | "per_session";
    paymentTermsAllowed?: "one-time" | "installment" | "both";
    includePresetClasses?: boolean;
  },
): BasicEducationConfig => {
  const country = getCountryEntry(countryCode);
  const institutionPhase = options?.institutionPhase || "all_through";
  const { preset, classes: phasedClasses } = getPresetClassTemplates(countryCode, {
    institutionPhase,
    curriculumMode: options?.curriculumMode,
  });

  const year = new Date().getFullYear();
  const sessionName = `${year}/${year + 1} Academic Session`;
  const sessionId = `bsess_${year}_${year + 1}`;
  const billingCadence = options?.billingCadence || "per_term";

  const terms: BasicTermDefinition[] = preset.defaultTerms.map((t, idx) => ({
    id: `bterm_${idx + 1}`,
    name: t.name,
    order: idx + 1,
    isCurrent: idx === 0,
    nextTermBegins: "",
  }));

  const shouldIncludeClasses = options?.includePresetClasses !== false;
  const classes: BasicClassLevel[] = shouldIncludeClasses
    ? phasedClasses.map((cls, cIdx) =>
        buildBasicClassFromTemplate(
          cls,
          cIdx + 1,
          preset.defaultTermCount,
          `bcls_${cIdx + 1}`,
          preset.assessmentWeights,
          50,
        ),
      )
    : [];

  const sessions: BasicAcademicSession[] = [
    {
      id: sessionId,
      name: sessionName,
      isCurrent: true,
      terms,
    },
  ];

  const tuitionConfig: BasicTuitionConfig = {
    billingCadence,
    currency: options?.currency || country.currency || "USD",
    paymentTermsAllowed: options?.paymentTermsAllowed || "both",
    installmentInterval: "custom",
    customMilestonesText:
      billingCadence === "per_session"
        ? "40% First Term, 30% Second Term, 30% Third Term"
        : "50% on Resumption, 50% before Mid-Term Break",
  };

  const reportCardConfig: BasicReportCardConfig = {
    enabled: true,
    reportTitle: "TERMLY CONTINUOUS ASSESSMENT REPORT SHEET",
    broadsheetTitle: "CLASS MASTER BROADSHEET",
    schoolName: options?.schoolName || "",
    schoolMotto: options?.schoolMotto || "Knowledge, Discipline & Excellence",
    schoolAddress: options?.schoolAddress || "",
    logoUrl: options?.logoUrl || "",
    principalName: "School Principal",
    principalSignatureUrl: "",
    authorizedSealUrl: "",
    themeColor: "#0078d4",
    textColor: "#0f172a",
    layout: "classic",
    showClassPosition: true,
    showAffectiveDomains: true,
    showAttendanceSummary: true,
    showGradingKey: true,
    showClassStats: true,
    nextTermResumptionDate: "",
    affectiveTraits: [
      "Punctuality",
      "Neatness",
      "Politeness",
      "Attentiveness in Class",
      "Leadership & Teamwork",
    ],
  };

  const systemLabel =
    options?.curriculumMode === "custom"
      ? `${country.name} — Personal School Structure`
      : options?.curriculumMode === "british"
        ? `British Curriculum (${country.name})`
        : options?.curriculumMode === "american"
          ? `American K–12 Curriculum (${country.name})`
          : country.customSystemLabel || `${country.name} — ${preset.systemName}`;

  return {
    countryCode: country.code,
    countryName: country.name,
    institutionPhase,
    systemName: systemLabel,
    curriculumMode: options?.curriculumMode || "preset",
    activeSessionId: sessionId,
    activeTermId: terms[0]?.id || "bterm_1",
    sessions,
    classes,
    assessmentWeights: { ...preset.assessmentWeights },
    gradingScale: preset.gradingScale.map((g) => ({ ...g })),
    tuitionConfig,
    reportCardConfig,
    termRecords: [],
    updatedAt: new Date().toISOString(),
  };
};

// =========================================================================
// GRADING & BROADSHEET CALCULATIONS
// =========================================================================

export const computeGradeBand = (
  score: number,
  scale: BasicGradingBand[],
): BasicGradingBand => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const sorted = [...scale].sort((a, b) => b.minScore - a.minScore);
  for (const band of sorted) {
    if (clamped >= band.minScore && clamped <= band.maxScore) {
      return band;
    }
  }
  return (
    sorted[sorted.length - 1] || {
      grade: "F9",
      minScore: 0,
      maxScore: 39,
      remark: "Fail",
    }
  );
};

export const formatOrdinalPosition = (pos: number): string => {
  if (!Number.isFinite(pos) || pos <= 0) return "—";
  const mod100 = pos % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${pos}th`;
  switch (pos % 10) {
    case 1:
      return `${pos}st`;
    case 2:
      return `${pos}nd`;
    case 3:
      return `${pos}rd`;
    default:
      return `${pos}th`;
  }
};

export interface ComputedBroadsheetRow {
  studentId: string;
  studentName: string;
  admissionNo?: string;
  subjectTotals: Record<
    string,
    { ca1: number; ca2: number; exam: number; total: number; grade: string; remark: string }
  >;
  totalObtained: number;
  totalPossible: number;
  average: number;
  overallGrade: string;
  overallRemark: string;
  position: number;
  record?: BasicStudentTermRecord;
}

export interface ComputedBroadsheetStats {
  rows: ComputedBroadsheetRow[];
  subjectStats: Record<
    string,
    { highest: number; lowest: number; average: number; count: number }
  >;
  classAverage: number;
}

export const computeBroadsheet = (
  students: Array<{ id: string; name: string; admissionNo?: string }>,
  subjects: Array<{ id: string; name: string }>,
  records: BasicStudentTermRecord[],
  gradingScale: BasicGradingBand[],
  maxPerSubject = 100,
): ComputedBroadsheetStats => {
  const recordByStudent = new Map(records.map((r) => [r.studentId, r]));

  const rawRows: ComputedBroadsheetRow[] = students.map((stu) => {
    const rec = recordByStudent.get(stu.id);
    const subjectTotals: ComputedBroadsheetRow["subjectTotals"] = {};
    let totalObtained = 0;
    let gradedSubjectCount = 0;

    for (const sub of subjects) {
      const s = rec?.subjectScores?.[sub.id];
      const ca1 = Number(s?.ca1 ?? 0);
      const ca2 = Number(s?.ca2 ?? 0);
      const exam = Number(s?.exam ?? 0);
      const total = Math.min(maxPerSubject, Math.max(0, ca1 + ca2 + exam));
      const band = computeGradeBand(
        maxPerSubject > 0 ? (total / maxPerSubject) * 100 : total,
        gradingScale,
      );
      subjectTotals[sub.id] = {
        ca1,
        ca2,
        exam,
        total,
        grade: band.grade,
        remark: band.remark,
      };
      if (s && (s.ca1 !== undefined || s.ca2 !== undefined || s.exam !== undefined)) {
        totalObtained += total;
        gradedSubjectCount += 1;
      }
    }

    const totalPossible =
      (gradedSubjectCount > 0 ? gradedSubjectCount : subjects.length) *
      maxPerSubject;
    const average =
      gradedSubjectCount > 0
        ? Number((totalObtained / gradedSubjectCount).toFixed(1))
        : 0;
    const overallBand = computeGradeBand(average, gradingScale);

    return {
      studentId: stu.id,
      studentName: stu.name,
      admissionNo: stu.admissionNo,
      subjectTotals,
      totalObtained,
      totalPossible,
      average,
      overallGrade: overallBand.grade,
      overallRemark: overallBand.remark,
      position: 0,
      record: rec,
    };
  });

  const ranked = [...rawRows].sort((a, b) => {
    if (b.average !== a.average) return b.average - a.average;
    return b.totalObtained - a.totalObtained;
  });

  let lastAvg = -1;
  let lastTotal = -1;
  let lastRank = 0;
  ranked.forEach((row, idx) => {
    if (row.totalObtained === 0 && row.average === 0) {
      row.position = 0;
      return;
    }
    if (row.average === lastAvg && row.totalObtained === lastTotal) {
      row.position = lastRank;
    } else {
      row.position = idx + 1;
      lastRank = idx + 1;
      lastAvg = row.average;
      lastTotal = row.totalObtained;
    }
  });

  const subjectStats: ComputedBroadsheetStats["subjectStats"] = {};
  for (const sub of subjects) {
    const vals = rawRows
      .map((r) => {
        const hasScore = Boolean(r.record?.subjectScores?.[sub.id]);
        return hasScore ? r.subjectTotals[sub.id].total : null;
      })
      .filter((v): v is number => v !== null);
    if (vals.length === 0) {
      subjectStats[sub.id] = { highest: 0, lowest: 0, average: 0, count: 0 };
    } else {
      const sum = vals.reduce((a, b) => a + b, 0);
      subjectStats[sub.id] = {
        highest: Math.max(...vals),
        lowest: Math.min(...vals),
        average: Number((sum / vals.length).toFixed(1)),
        count: vals.length,
      };
    }
  }

  const activeAverages = ranked
    .filter((r) => r.average > 0)
    .map((r) => r.average);
  const classAverage =
    activeAverages.length > 0
      ? Number(
          (
            activeAverages.reduce((a, b) => a + b, 0) / activeAverages.length
          ).toFixed(1),
        )
      : 0;

  return {
    rows: ranked,
    subjectStats,
    classAverage,
  };
};

export const computeBasicGrade = computeGradeBand;

export const formatOrdinal = (n: number): string => {
  if (!Number.isFinite(n) || n <= 0) return "—";
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
};

