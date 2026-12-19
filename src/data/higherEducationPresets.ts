import type {
  HigherAcademicSession,
  HigherEducationConfig,
  HigherFaculty,
  HigherFeeItem,
  HigherGradeBand,
  HigherGradingScaleConfig,
  HigherGradingScaleId,
  HigherHierarchyLabels,
  HigherHonoursBand,
  HigherInstitutionPhase,
  HigherPeriodCadence,
} from "../types";
import { getCountryEntry } from "./basicEducationPresets";

export interface HigherPresetMeta {
  id: string;
  name: string;
  regionLabel: string;
  countryCodes: string[];
  description: string;
  periodCadence: HigherPeriodCadence;
  defaultScaleId: HigherGradingScaleId;
  labels: HigherHierarchyLabels;
  defaultLevelsByPhase: Record<HigherInstitutionPhase, string[]>;
  defaultDegreesByPhase: Record<HigherInstitutionPhase, string[]>;
  minCreditsPerPeriod: number;
  maxCreditsPerPeriod: number;
  graduationMinCredits: number;
  vcTitleByPhase: Record<HigherInstitutionPhase, string>;
}

// =========================================================================
// GLOBAL GRADING SCALES
// =========================================================================

export const GPA_5_BANDS: HigherGradeBand[] = [
  { grade: "A", minScore: 70, maxScore: 100, gradePoint: 5.0, remark: "Excellent", isPassing: true },
  { grade: "B", minScore: 60, maxScore: 69, gradePoint: 4.0, remark: "Very Good", isPassing: true },
  { grade: "C", minScore: 50, maxScore: 59, gradePoint: 3.0, remark: "Good", isPassing: true },
  { grade: "D", minScore: 45, maxScore: 49, gradePoint: 2.0, remark: "Fair", isPassing: true },
  { grade: "E", minScore: 40, maxScore: 44, gradePoint: 1.0, remark: "Pass", isPassing: true },
  { grade: "F", minScore: 0, maxScore: 39, gradePoint: 0.0, remark: "Fail", isPassing: false },
];

export const GPA_5_HONOURS: HigherHonoursBand[] = [
  { label: "First Class Honours", minGpaOrPercent: 4.5, maxGpaOrPercent: 5.0 },
  { label: "Second Class Honours (Upper Division)", minGpaOrPercent: 3.5, maxGpaOrPercent: 4.49 },
  { label: "Second Class Honours (Lower Division)", minGpaOrPercent: 2.4, maxGpaOrPercent: 3.49 },
  { label: "Third Class Honours", minGpaOrPercent: 1.5, maxGpaOrPercent: 2.39 },
  { label: "Pass Degree", minGpaOrPercent: 1.0, maxGpaOrPercent: 1.49 },
  { label: "Fail / No Award", minGpaOrPercent: 0, maxGpaOrPercent: 0.99 },
];

export const GPA_4_US_BANDS: HigherGradeBand[] = [
  { grade: "A", minScore: 93, maxScore: 100, gradePoint: 4.0, remark: "Excellent", isPassing: true },
  { grade: "A-", minScore: 90, maxScore: 92, gradePoint: 3.7, remark: "Excellent", isPassing: true },
  { grade: "B+", minScore: 87, maxScore: 89, gradePoint: 3.3, remark: "Very Good", isPassing: true },
  { grade: "B", minScore: 83, maxScore: 86, gradePoint: 3.0, remark: "Good", isPassing: true },
  { grade: "B-", minScore: 80, maxScore: 82, gradePoint: 2.7, remark: "Good", isPassing: true },
  { grade: "C+", minScore: 77, maxScore: 79, gradePoint: 2.3, remark: "Satisfactory", isPassing: true },
  { grade: "C", minScore: 73, maxScore: 76, gradePoint: 2.0, remark: "Satisfactory", isPassing: true },
  { grade: "C-", minScore: 70, maxScore: 72, gradePoint: 1.7, remark: "Marginal Pass", isPassing: true },
  { grade: "D", minScore: 60, maxScore: 69, gradePoint: 1.0, remark: "Pass", isPassing: true },
  { grade: "F", minScore: 0, maxScore: 59, gradePoint: 0.0, remark: "Fail", isPassing: false },
];

export const GPA_4_US_HONOURS: HigherHonoursBand[] = [
  { label: "Summa Cum Laude", minGpaOrPercent: 3.9, maxGpaOrPercent: 4.0 },
  { label: "Magna Cum Laude", minGpaOrPercent: 3.7, maxGpaOrPercent: 3.89 },
  { label: "Cum Laude", minGpaOrPercent: 3.5, maxGpaOrPercent: 3.69 },
  { label: "Good Academic Standing", minGpaOrPercent: 2.0, maxGpaOrPercent: 3.49 },
  { label: "Below Degree Requirement", minGpaOrPercent: 0, maxGpaOrPercent: 1.99 },
];

export const GPA_4_GHANA_NBTE_BANDS: HigherGradeBand[] = [
  { grade: "A", minScore: 75, maxScore: 100, gradePoint: 4.0, remark: "Distinction / Excellent", isPassing: true },
  { grade: "AB", minScore: 70, maxScore: 74, gradePoint: 3.5, remark: "Very Good", isPassing: true },
  { grade: "B", minScore: 65, maxScore: 69, gradePoint: 3.25, remark: "Upper Credit", isPassing: true },
  { grade: "BC", minScore: 60, maxScore: 64, gradePoint: 3.0, remark: "Good", isPassing: true },
  { grade: "C", minScore: 55, maxScore: 59, gradePoint: 2.75, remark: "Lower Credit", isPassing: true },
  { grade: "CD", minScore: 50, maxScore: 54, gradePoint: 2.5, remark: "Credit", isPassing: true },
  { grade: "D", minScore: 45, maxScore: 49, gradePoint: 2.25, remark: "Pass", isPassing: true },
  { grade: "E", minScore: 40, maxScore: 44, gradePoint: 2.0, remark: "Pass", isPassing: true },
  { grade: "F", minScore: 0, maxScore: 39, gradePoint: 0.0, remark: "Fail", isPassing: false },
];

export const GPA_4_POLYTECHNIC_HONOURS: HigherHonoursBand[] = [
  { label: "Distinction", minGpaOrPercent: 3.5, maxGpaOrPercent: 4.0 },
  { label: "Upper Credit", minGpaOrPercent: 3.0, maxGpaOrPercent: 3.49 },
  { label: "Lower Credit", minGpaOrPercent: 2.5, maxGpaOrPercent: 2.99 },
  { label: "Pass", minGpaOrPercent: 2.0, maxGpaOrPercent: 2.49 },
  { label: "Fail", minGpaOrPercent: 0, maxGpaOrPercent: 1.99 },
];

export const UK_HONOURS_BANDS: HigherGradeBand[] = [
  { grade: "1st", minScore: 70, maxScore: 100, gradePoint: 4.0, remark: "First Class Honours", isPassing: true },
  { grade: "2:1", minScore: 60, maxScore: 69, gradePoint: 3.3, remark: "Upper Second-Class", isPassing: true },
  { grade: "2:2", minScore: 50, maxScore: 59, gradePoint: 2.7, remark: "Lower Second-Class", isPassing: true },
  { grade: "3rd", minScore: 40, maxScore: 49, gradePoint: 2.0, remark: "Third-Class Honours", isPassing: true },
  { grade: "Fail", minScore: 0, maxScore: 39, gradePoint: 0.0, remark: "Fail", isPassing: false },
];

export const UK_HONOURS_CLASSES: HigherHonoursBand[] = [
  { label: "First-Class Honours (1st)", minGpaOrPercent: 70, maxGpaOrPercent: 100 },
  { label: "Upper Second-Class Honours (2:1)", minGpaOrPercent: 60, maxGpaOrPercent: 69.99 },
  { label: "Lower Second-Class Honours (2:2)", minGpaOrPercent: 50, maxGpaOrPercent: 59.99 },
  { label: "Third-Class Honours (3rd)", minGpaOrPercent: 40, maxGpaOrPercent: 49.99 },
  { label: "Unclassified / Fail", minGpaOrPercent: 0, maxGpaOrPercent: 39.99 },
];

export const ECTS_BANDS: HigherGradeBand[] = [
  { grade: "A", minScore: 90, maxScore: 100, gradePoint: 4.0, remark: "Excellent (Top 10%)", isPassing: true },
  { grade: "B", minScore: 80, maxScore: 89, gradePoint: 3.5, remark: "Very Good (Next 25%)", isPassing: true },
  { grade: "C", minScore: 70, maxScore: 79, gradePoint: 3.0, remark: "Good (Next 30%)", isPassing: true },
  { grade: "D", minScore: 60, maxScore: 69, gradePoint: 2.0, remark: "Satisfactory (Next 25%)", isPassing: true },
  { grade: "E", minScore: 50, maxScore: 59, gradePoint: 1.0, remark: "Sufficient (Lowest 10%)", isPassing: true },
  { grade: "FX", minScore: 40, maxScore: 49, gradePoint: 0.0, remark: "Fail — Minor Resit Required", isPassing: false },
  { grade: "F", minScore: 0, maxScore: 39, gradePoint: 0.0, remark: "Fail — Considerable Work Needed", isPassing: false },
];

export const ECTS_HONOURS: HigherHonoursBand[] = [
  { label: "With Distinction (Summa / Excellent)", minGpaOrPercent: 3.6, maxGpaOrPercent: 4.0 },
  { label: "Very Good (Magna)", minGpaOrPercent: 3.0, maxGpaOrPercent: 3.59 },
  { label: "Good / Merit", minGpaOrPercent: 2.3, maxGpaOrPercent: 2.99 },
  { label: "Satisfactory / Pass", minGpaOrPercent: 1.5, maxGpaOrPercent: 2.29 },
  { label: "Insufficient / Fail", minGpaOrPercent: 0, maxGpaOrPercent: 1.49 },
];

export const createHigherGradingScale = (
  scaleId: HigherGradingScaleId,
  options?: { isPolytechnic?: boolean },
): HigherGradingScaleConfig => {
  if (scaleId === "gpa_5") {
    return {
      scaleId: "gpa_5",
      name: "5.0 GPA Scale (NUC / West Africa Standard)",
      maxGpa: 5.0,
      usePercentageHonours: false,
      passMark: 40,
      probationThreshold: 1.5,
      withdrawalThreshold: 1.0,
      caWeight: 30,
      examWeight: 70,
      bands: GPA_5_BANDS.map((b) => ({ ...b })),
      honoursBands: GPA_5_HONOURS.map((h) => ({ ...h })),
    };
  }
  if (scaleId === "gpa_4") {
    if (options?.isPolytechnic) {
      return {
        scaleId: "gpa_4",
        name: "4.0 GPA Scale (Polytechnic / NBTE Distinction)",
        maxGpa: 4.0,
        usePercentageHonours: false,
        passMark: 40,
        probationThreshold: 2.0,
        withdrawalThreshold: 1.5,
        caWeight: 40,
        examWeight: 60,
        bands: GPA_4_GHANA_NBTE_BANDS.map((b) => ({ ...b })),
        honoursBands: GPA_4_POLYTECHNIC_HONOURS.map((h) => ({ ...h })),
      };
    }
    return {
      scaleId: "gpa_4",
      name: "4.0 GPA Scale (US / Canada / Ghana / Kenya)",
      maxGpa: 4.0,
      usePercentageHonours: false,
      passMark: 60,
      probationThreshold: 2.0,
      withdrawalThreshold: 1.5,
      caWeight: 40,
      examWeight: 60,
      bands: GPA_4_US_BANDS.map((b) => ({ ...b })),
      honoursBands: GPA_4_US_HONOURS.map((h) => ({ ...h })),
    };
  }
  if (scaleId === "uk_honours") {
    return {
      scaleId: "uk_honours",
      name: "UK Honours / Percentage Classification",
      maxGpa: 100,
      usePercentageHonours: true,
      passMark: 40,
      probationThreshold: 40,
      withdrawalThreshold: 35,
      caWeight: 40,
      examWeight: 60,
      bands: UK_HONOURS_BANDS.map((b) => ({ ...b })),
      honoursBands: UK_HONOURS_CLASSES.map((h) => ({ ...h })),
    };
  }
  if (scaleId === "ects") {
    return {
      scaleId: "ects",
      name: "European Bologna / ECTS (A–F)",
      maxGpa: 4.0,
      usePercentageHonours: false,
      passMark: 50,
      probationThreshold: 1.5,
      withdrawalThreshold: 1.0,
      caWeight: 40,
      examWeight: 60,
      bands: ECTS_BANDS.map((b) => ({ ...b })),
      honoursBands: ECTS_HONOURS.map((h) => ({ ...h })),
    };
  }
  return {
    scaleId: "custom",
    name: "Custom Institutional Scale",
    maxGpa: 5.0,
    usePercentageHonours: false,
    passMark: 45,
    probationThreshold: 1.5,
    withdrawalThreshold: 1.0,
    caWeight: 30,
    examWeight: 70,
    bands: GPA_5_BANDS.map((b) => ({ ...b })),
    honoursBands: GPA_5_HONOURS.map((h) => ({ ...h })),
  };
};

// =========================================================================
// COUNTRY & REGIONAL HIGHER EDUCATION PRESETS
// =========================================================================

export const HIGHER_EDUCATION_PRESETS: HigherPresetMeta[] = [
  {
    id: "NG_NUC",
    name: "Nigeria — NUC / NBTE / NCCE",
    regionLabel: "Nigeria",
    countryCodes: ["NG"],
    description:
      "5.0 GPA (Universities) or 4.0 GPA (Polytechnics), 100L–600L / ND–HND / NCE, First & Second Semester, 15–24 Credit Units.",
    periodCadence: "semester",
    defaultScaleId: "gpa_5",
    labels: {
      facultyLabel: "Faculty",
      departmentLabel: "Department",
      programLabel: "Degree / Programme",
      levelLabel: "Level",
      periodLabel: "Semester",
      creditUnitLabel: "Credit Units",
      matricLabel: "Matric No.",
    },
    defaultLevelsByPhase: {
      university: ["100L", "200L", "300L", "400L", "500L"],
      polytechnic: ["ND 1", "ND 2", "HND 1", "HND 2"],
      college_of_education: ["NCE 1", "NCE 2", "NCE 3"],
      graduate_research: ["PGD", "M.Sc Year 1", "M.Sc Year 2", "PhD"],
      medical_law: ["100L", "200L", "300L", "400L", "500L", "600L"],
      professional_college: ["Year 1", "Year 2", "Year 3"],
    },
    defaultDegreesByPhase: {
      university: ["B.Sc", "B.Eng", "B.A", "M.Sc", "PhD"],
      polytechnic: ["ND", "HND", "B.Tech"],
      college_of_education: ["NCE", "B.Ed", "PGDE"],
      graduate_research: ["PGD", "M.Sc", "MBA", "M.Phil", "PhD"],
      medical_law: ["MBBS", "BDS", "Pharm.D", "LL.B"],
      professional_college: ["Diploma", "Higher Diploma", "B.Sc"],
    },
    minCreditsPerPeriod: 15,
    maxCreditsPerPeriod: 24,
    graduationMinCredits: 120,
    vcTitleByPhase: {
      university: "Vice-Chancellor",
      polytechnic: "Rector",
      college_of_education: "Provost",
      graduate_research: "Dean of Postgraduate School",
      medical_law: "Provost / Vice-Chancellor",
      professional_college: "Rector / Provost",
    },
  },
  {
    id: "UK_QAA",
    name: "United Kingdom — QAA / Honours",
    regionLabel: "United Kingdom",
    countryCodes: ["GB"],
    description:
      "UK Honours Percentage Classification (1st ≥ 70%, 2:1 ≥ 60%), Year 1–4, Autumn & Spring Semesters, CATS Credits.",
    periodCadence: "semester",
    defaultScaleId: "uk_honours",
    labels: {
      facultyLabel: "Faculty / School",
      departmentLabel: "Department",
      programLabel: "Degree Programme",
      levelLabel: "Year",
      periodLabel: "Semester",
      creditUnitLabel: "CATS Credits",
      matricLabel: "Student ID",
    },
    defaultLevelsByPhase: {
      university: ["Year 1", "Year 2", "Year 3", "Year 4"],
      polytechnic: ["HNC Year 1", "HND Year 2", "Top-Up Year 3"],
      college_of_education: ["Year 1", "Year 2", "Year 3", "PGCE"],
      graduate_research: ["MSc / MA", "MRes", "PhD Year 1", "PhD Year 2"],
      medical_law: ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5"],
      professional_college: ["Level 4", "Level 5", "Level 6"],
    },
    defaultDegreesByPhase: {
      university: ["BSc (Hons)", "BEng (Hons)", "BA (Hons)", "MSc", "PhD"],
      polytechnic: ["HNC", "HND", "BEng (Hons)"],
      college_of_education: ["BEd (Hons)", "PGCE", "MEd"],
      graduate_research: ["MSc", "MBA", "MPhil", "PhD"],
      medical_law: ["MBChB", "MBBS", "LLB (Hons)"],
      professional_college: ["DipHE", "BSc (Hons)"],
    },
    minCreditsPerPeriod: 40,
    maxCreditsPerPeriod: 60,
    graduationMinCredits: 360,
    vcTitleByPhase: {
      university: "Vice-Chancellor",
      polytechnic: "Principal",
      college_of_education: "Principal",
      graduate_research: "Dean of Graduate Studies",
      medical_law: "Dean / Vice-Chancellor",
      professional_college: "Principal",
    },
  },
  {
    id: "US_SEM",
    name: "United States & Canada — 4.0 GPA Semester",
    regionLabel: "US / Canada",
    countryCodes: ["US", "CA"],
    description:
      "4.0 GPA Scale (Summa/Magna/Cum Laude), Freshman–Senior, Fall & Spring Semesters (or Quarters), 12–18 Credit Hours.",
    periodCadence: "semester",
    defaultScaleId: "gpa_4",
    labels: {
      facultyLabel: "College / School",
      departmentLabel: "Department",
      programLabel: "Major / Degree",
      levelLabel: "Standing",
      periodLabel: "Semester",
      creditUnitLabel: "Credit Hours",
      matricLabel: "Student ID",
    },
    defaultLevelsByPhase: {
      university: ["Freshman", "Sophomore", "Junior", "Senior"],
      polytechnic: ["Year 1 (Associate)", "Year 2 (Associate)", "Year 3", "Year 4"],
      college_of_education: ["Freshman", "Sophomore", "Junior", "Senior"],
      graduate_research: ["Master's Year 1", "Master's Year 2", "Doctoral"],
      medical_law: ["Year 1 (1L/M1)", "Year 2 (2L/M2)", "Year 3 (3L/M3)", "Year 4 (M4)"],
      professional_college: ["Year 1", "Year 2"],
    },
    defaultDegreesByPhase: {
      university: ["B.S.", "B.A.", "B.Eng.", "M.S.", "Ph.D."],
      polytechnic: ["A.A.S.", "A.S.", "B.Tech."],
      college_of_education: ["B.Ed.", "M.Ed.", "Ed.D."],
      graduate_research: ["M.S.", "MBA", "MPA", "Ph.D."],
      medical_law: ["M.D.", "J.D.", "Pharm.D."],
      professional_college: ["A.A.", "A.S.", "B.S."],
    },
    minCreditsPerPeriod: 12,
    maxCreditsPerPeriod: 18,
    graduationMinCredits: 120,
    vcTitleByPhase: {
      university: "University President",
      polytechnic: "College President",
      college_of_education: "Dean / President",
      graduate_research: "Dean of Graduate School",
      medical_law: "Dean / President",
      professional_college: "President",
    },
  },
  {
    id: "EU_ECTS",
    name: "Europe — Bologna Process / ECTS",
    regionLabel: "European Union",
    countryCodes: ["DE", "FR", "NL", "ES", "IT", "SE", "BE", "PT", "IE", "PL", "AT", "CH"],
    description:
      "ECTS A–F Scale, 30 ECTS per Semester (180 ECTS Bachelor / 120 ECTS Master), Year 1–3 Bachelor & Master.",
    periodCadence: "semester",
    defaultScaleId: "ects",
    labels: {
      facultyLabel: "Faculty",
      departmentLabel: "Institute / Department",
      programLabel: "Degree Programme",
      levelLabel: "Study Year",
      periodLabel: "Semester",
      creditUnitLabel: "ECTS",
      matricLabel: "Matriculation No.",
    },
    defaultLevelsByPhase: {
      university: ["Year 1", "Year 2", "Year 3", "Master Year 1", "Master Year 2"],
      polytechnic: ["Year 1", "Year 2", "Year 3", "Year 4"],
      college_of_education: ["Year 1", "Year 2", "Year 3", "Master"],
      graduate_research: ["Master Year 1", "Master Year 2", "Doctoral"],
      medical_law: ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Year 6"],
      professional_college: ["Year 1", "Year 2", "Year 3"],
    },
    defaultDegreesByPhase: {
      university: ["B.Sc.", "B.A.", "B.Eng.", "M.Sc.", "Ph.D."],
      polytechnic: ["B.Eng.", "B.Sc. Applied"],
      college_of_education: ["B.Ed.", "M.Ed."],
      graduate_research: ["M.Sc.", "MBA", "M.A.", "Dr. / Ph.D."],
      medical_law: ["M.D.", "LL.B.", "LL.M."],
      professional_college: ["Higher Diploma", "B.Sc."],
    },
    minCreditsPerPeriod: 20,
    maxCreditsPerPeriod: 35,
    graduationMinCredits: 180,
    vcTitleByPhase: {
      university: "Rector / President",
      polytechnic: "President",
      college_of_education: "Rector",
      graduate_research: "Dean",
      medical_law: "Rector",
      professional_college: "Director",
    },
  },
  {
    id: "GH_GTEC",
    name: "Ghana — GTEC 4.0 GPA",
    regionLabel: "Ghana",
    countryCodes: ["GH"],
    description:
      "4.0 GPA Scale (First Class ≥ 3.60), Level 100–400, First & Second Semester, 15–21 Credits.",
    periodCadence: "semester",
    defaultScaleId: "gpa_4",
    labels: {
      facultyLabel: "College / Faculty",
      departmentLabel: "Department",
      programLabel: "Programme",
      levelLabel: "Level",
      periodLabel: "Semester",
      creditUnitLabel: "Credits",
      matricLabel: "Index No.",
    },
    defaultLevelsByPhase: {
      university: ["Level 100", "Level 200", "Level 300", "Level 400"],
      polytechnic: ["HND 1", "HND 2", "HND 3", "B.Tech Top-Up"],
      college_of_education: ["Level 100", "Level 200", "Level 300", "Level 400"],
      graduate_research: ["M.Phil Year 1", "M.Phil Year 2", "PhD"],
      medical_law: ["Level 100", "Level 200", "Level 300", "Level 400", "Level 500", "Level 600"],
      professional_college: ["Level 100", "Level 200", "Level 300"],
    },
    defaultDegreesByPhase: {
      university: ["B.Sc", "B.A", "B.Eng", "M.Phil", "PhD"],
      polytechnic: ["HND", "B.Tech"],
      college_of_education: ["B.Ed", "Diploma in Education"],
      graduate_research: ["M.Sc", "MBA", "M.Phil", "PhD"],
      medical_law: ["MBChB", "LL.B"],
      professional_college: ["Diploma", "B.Sc"],
    },
    minCreditsPerPeriod: 15,
    maxCreditsPerPeriod: 21,
    graduationMinCredits: 120,
    vcTitleByPhase: {
      university: "Vice-Chancellor",
      polytechnic: "Vice-Chancellor / Rector",
      college_of_education: "Principal",
      graduate_research: "Dean of Graduate Studies",
      medical_law: "Provost / Vice-Chancellor",
      professional_college: "Principal",
    },
  },
  {
    id: "KE_CUE",
    name: "Kenya — CUE Semester / Trimester",
    regionLabel: "Kenya",
    countryCodes: ["KE"],
    description:
      "Kenya CUE Grading (A=70%+, First Class Honours), Year 1–4, Semester 1 & 2 (or Trimesters).",
    periodCadence: "semester",
    defaultScaleId: "uk_honours",
    labels: {
      facultyLabel: "School / Faculty",
      departmentLabel: "Department",
      programLabel: "Degree Programme",
      levelLabel: "Year of Study",
      periodLabel: "Semester",
      creditUnitLabel: "Credit Hours",
      matricLabel: "Reg. No.",
    },
    defaultLevelsByPhase: {
      university: ["Year 1", "Year 2", "Year 3", "Year 4"],
      polytechnic: ["Module 1", "Module 2", "Module 3"],
      college_of_education: ["Year 1", "Year 2", "Year 3", "Year 4"],
      graduate_research: ["Master's Year 1", "Master's Year 2", "PhD"],
      medical_law: ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Year 6"],
      professional_college: ["Certificate", "Diploma", "Higher Diploma"],
    },
    defaultDegreesByPhase: {
      university: ["B.Sc", "B.A", "B.Com", "M.Sc", "PhD"],
      polytechnic: ["Diploma", "Higher Diploma", "B.Tech"],
      college_of_education: ["B.Ed", "PGDE"],
      graduate_research: ["M.Sc", "MBA", "PhD"],
      medical_law: ["MBChB", "LL.B"],
      professional_college: ["Diploma", "B.Sc"],
    },
    minCreditsPerPeriod: 15,
    maxCreditsPerPeriod: 24,
    graduationMinCredits: 126,
    vcTitleByPhase: {
      university: "Vice-Chancellor",
      polytechnic: "Principal",
      college_of_education: "Principal",
      graduate_research: "Dean",
      medical_law: "Vice-Chancellor",
      professional_college: "Principal",
    },
  },
  {
    id: "ZA_CHE",
    name: "South Africa — CHE / NQF",
    regionLabel: "South Africa",
    countryCodes: ["ZA"],
    description:
      "NQF Percentage & Distinction Scale (75%+ Distinction, 50% Pass), Year 1–4 (NQF 5–8), Semester 1 & 2.",
    periodCadence: "semester",
    defaultScaleId: "uk_honours",
    labels: {
      facultyLabel: "Faculty",
      departmentLabel: "Department / School",
      programLabel: "Qualification / Degree",
      levelLabel: "Year",
      periodLabel: "Semester",
      creditUnitLabel: "NQF Credits",
      matricLabel: "Student No.",
    },
    defaultLevelsByPhase: {
      university: ["Year 1", "Year 2", "Year 3", "Honours (Year 4)"],
      polytechnic: ["Year 1", "Year 2", "Year 3", "Adv. Diploma"],
      college_of_education: ["Year 1", "Year 2", "Year 3", "Year 4"],
      graduate_research: ["Honours", "Master's", "Doctoral (PhD)"],
      medical_law: ["Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Year 6"],
      professional_college: ["NQF 5", "NQF 6", "NQF 7"],
    },
    defaultDegreesByPhase: {
      university: ["BSc", "BCom", "BA", "BEng", "Honours", "MSc", "PhD"],
      polytechnic: ["National Diploma", "Advanced Diploma", "BTech"],
      college_of_education: ["BEd", "PGCE"],
      graduate_research: ["MSc", "MBA", "PhD"],
      medical_law: ["MBChB", "LLB"],
      professional_college: ["Higher Certificate", "Diploma"],
    },
    minCreditsPerPeriod: 45,
    maxCreditsPerPeriod: 72,
    graduationMinCredits: 360,
    vcTitleByPhase: {
      university: "Vice-Chancellor",
      polytechnic: "Vice-Chancellor",
      college_of_education: "Principal",
      graduate_research: "Dean",
      medical_law: "Vice-Chancellor",
      professional_college: "Principal",
    },
  },
];

export const getHigherPresetForCountry = (
  countryCode: string,
  presetIdOverride?: string,
): HigherPresetMeta => {
  if (presetIdOverride) {
    const found = HIGHER_EDUCATION_PRESETS.find((p) => p.id === presetIdOverride);
    if (found) return found;
  }
  const upper = (countryCode || "NG").toUpperCase();
  const matched = HIGHER_EDUCATION_PRESETS.find((p) =>
    p.countryCodes.includes(upper),
  );
  return matched || HIGHER_EDUCATION_PRESETS[2]; // default to international 4.0 US/Global semester
};

export const buildPeriodsForCadence = (
  cadence: HigherPeriodCadence,
  sessionStartYear: number,
) => {
  if (cadence === "trimester") {
    return [
      {
        id: "tri_1",
        name: "First Trimester",
        index: 1,
        startDate: `${sessionStartYear}-09-15`,
        endDate: `${sessionStartYear}-12-18`,
        registrationDeadline: `${sessionStartYear}-10-05`,
        lateRegistrationEndDate: `${sessionStartYear}-10-19`,
      },
      {
        id: "tri_2",
        name: "Second Trimester",
        index: 2,
        startDate: `${sessionStartYear + 1}-01-12`,
        endDate: `${sessionStartYear + 1}-04-17`,
        registrationDeadline: `${sessionStartYear + 1}-02-02`,
        lateRegistrationEndDate: `${sessionStartYear + 1}-02-16`,
      },
      {
        id: "tri_3",
        name: "Third Trimester",
        index: 3,
        startDate: `${sessionStartYear + 1}-05-04`,
        endDate: `${sessionStartYear + 1}-08-07`,
        registrationDeadline: `${sessionStartYear + 1}-05-25`,
        lateRegistrationEndDate: `${sessionStartYear + 1}-06-08`,
      },
    ];
  }
  if (cadence === "quarter") {
    return [
      {
        id: "qtr_1",
        name: "Fall Quarter",
        index: 1,
        startDate: `${sessionStartYear}-09-21`,
        endDate: `${sessionStartYear}-12-11`,
        registrationDeadline: `${sessionStartYear}-10-09`,
        lateRegistrationEndDate: `${sessionStartYear}-10-20`,
      },
      {
        id: "qtr_2",
        name: "Winter Quarter",
        index: 2,
        startDate: `${sessionStartYear + 1}-01-06`,
        endDate: `${sessionStartYear + 1}-03-20`,
        registrationDeadline: `${sessionStartYear + 1}-01-22`,
        lateRegistrationEndDate: `${sessionStartYear + 1}-02-02`,
      },
      {
        id: "qtr_3",
        name: "Spring Quarter",
        index: 3,
        startDate: `${sessionStartYear + 1}-03-30`,
        endDate: `${sessionStartYear + 1}-06-12`,
        registrationDeadline: `${sessionStartYear + 1}-04-15`,
        lateRegistrationEndDate: `${sessionStartYear + 1}-04-26`,
      },
      {
        id: "qtr_4",
        name: "Summer Quarter",
        index: 4,
        startDate: `${sessionStartYear + 1}-06-22`,
        endDate: `${sessionStartYear + 1}-08-28`,
        registrationDeadline: `${sessionStartYear + 1}-07-06`,
        lateRegistrationEndDate: `${sessionStartYear + 1}-07-17`,
      },
    ];
  }
  return [
    {
      id: "sem_1",
      name: "First Semester",
      index: 1,
      startDate: `${sessionStartYear}-09-15`,
      endDate: `${sessionStartYear + 1}-01-30`,
      registrationDeadline: `${sessionStartYear}-10-15`,
      lateRegistrationEndDate: `${sessionStartYear}-10-31`,
    },
    {
      id: "sem_2",
      name: "Second Semester",
      index: 2,
      startDate: `${sessionStartYear + 1}-02-16`,
      endDate: `${sessionStartYear + 1}-07-10`,
      registrationDeadline: `${sessionStartYear + 1}-03-13`,
      lateRegistrationEndDate: `${sessionStartYear + 1}-03-27`,
    },
  ];
};

export const createDefaultFeeItems = (currency: string): HigherFeeItem[] => {
  const mult =
    currency === "NGN"
      ? 1000
      : currency === "KES"
        ? 100
        : currency === "ZAR"
          ? 20
          : currency === "GHS"
            ? 15
            : 1;
  return [
    {
      id: "fee_acceptance",
      name: "Acceptance Fee",
      category: "acceptance",
      amount: Math.round(50 * mult),
      cadence: "one_time",
      requiredForRegistration: true,
      requiredForExamClearance: true,
      paystackAccountLabel: "University Bursary",
    },
    {
      id: "fee_tuition",
      name: "Tuition Fee",
      category: "tuition",
      amount: Math.round(250 * mult),
      cadence: "per_session",
      requiredForRegistration: true,
      requiredForExamClearance: true,
      paystackAccountLabel: "University Bursary",
    },
    {
      id: "fee_faculty_dept",
      name: "Faculty / Departmental Dues",
      category: "faculty_dept_dues",
      amount: Math.round(15 * mult),
      cadence: "per_session",
      requiredForRegistration: false,
      requiredForExamClearance: true,
      paystackAccountLabel: "Faculty & Dept Subaccount",
    },
    {
      id: "fee_lab_studio",
      name: "Laboratory / Studio Fee",
      category: "lab_studio",
      amount: Math.round(25 * mult),
      cadence: "per_session",
      requiredForRegistration: false,
      requiredForExamClearance: true,
      paystackAccountLabel: "Faculty Lab & Studio Account",
    },
    {
      id: "fee_ict_library",
      name: "ICT & Digital Library Levy",
      category: "ict_library",
      amount: Math.round(20 * mult),
      cadence: "per_session",
      requiredForRegistration: true,
      requiredForExamClearance: true,
      paystackAccountLabel: "ICT / Library Subaccount",
    },
    {
      id: "fee_hostel",
      name: "Accommodation / Hostel Fee",
      category: "hostel",
      amount: Math.round(120 * mult),
      cadence: "per_session",
      requiredForRegistration: false,
      requiredForExamClearance: false,
      optional: true,
      paystackAccountLabel: "Student Affairs / Hostel Account",
    },
    {
      id: "fee_transcript",
      name: "Transcript & Convocation Fee",
      category: "transcript_convocation",
      amount: Math.round(35 * mult),
      cadence: "one_time",
      requiredForRegistration: false,
      requiredForExamClearance: false,
      optional: true,
      paystackAccountLabel: "Registrar / Examinations Account",
    },
  ];
};

export const createStarterFaculties = (
  preset: HigherPresetMeta,
  phase: HigherInstitutionPhase,
): HigherFaculty[] => {
  const levels =
    preset.defaultLevelsByPhase[phase] || preset.defaultLevelsByPhase.university;
  const degrees =
    preset.defaultDegreesByPhase[phase] || preset.defaultDegreesByPhase.university;
  const primaryDegree = degrees[0] || "B.Sc";
  const secondDegree = degrees[1] || primaryDegree;
  const level1 = levels[0] || "100L";
  const level2 = levels[1] || level1;
  const unitBase = preset.id === "UK_QAA" ? 20 : preset.id === "EU_ECTS" ? 6 : 3;

  if (phase === "medical_law") {
    return [
      {
        id: "fac_med_law",
        name: "College of Medicine & Health Sciences",
        unitType: "College",
        departments: [
          {
            id: "dept_clinical",
            name: "Medicine & Surgery",
            code: "MED",
            programs: [
              {
                id: "prog_mbbs",
                name: "Medicine & Surgery",
                degreeAward: degrees[0] || "MBBS",
                durationYears: levels.length,
                levels,
                minCreditsPerPeriod: preset.minCreditsPerPeriod,
                maxCreditsPerPeriod: preset.maxCreditsPerPeriod,
                graduationMinCredits: preset.graduationMinCredits,
                courses: [
                  {
                    id: "c_med_101",
                    code: "ANA 101",
                    title: "Human Anatomy I",
                    creditUnits: unitBase + 1,
                    category: "core",
                    level: level1,
                    periodIndex: 1,
                    prerequisiteCodes: [],
                  },
                  {
                    id: "c_med_102",
                    code: "PHS 101",
                    title: "Medical Physiology I",
                    creditUnits: unitBase,
                    category: "core",
                    level: level1,
                    periodIndex: 1,
                    prerequisiteCodes: [],
                  },
                  {
                    id: "c_med_gst1",
                    code: "GST 101",
                    title: "Communication & Medical Ethics",
                    creditUnits: Math.max(2, unitBase - 1),
                    category: "gst",
                    level: level1,
                    periodIndex: 1,
                    prerequisiteCodes: [],
                  },
                  {
                    id: "c_med_201",
                    code: "BCH 201",
                    title: "Clinical Biochemistry",
                    creditUnits: unitBase,
                    category: "core",
                    level: level2,
                    periodIndex: 1,
                    prerequisiteCodes: ["PHS 101"],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "fac_law",
        name: "Faculty of Law",
        unitType: "Faculty",
        departments: [
          {
            id: "dept_law",
            name: "Jurisprudence & Public Law",
            code: "LAW",
            programs: [
              {
                id: "prog_llb",
                name: "Law",
                degreeAward: "LL.B",
                durationYears: Math.min(5, levels.length),
                levels: levels.slice(0, 5),
                minCreditsPerPeriod: preset.minCreditsPerPeriod,
                maxCreditsPerPeriod: preset.maxCreditsPerPeriod,
                graduationMinCredits: preset.graduationMinCredits,
                courses: [
                  {
                    id: "c_law_101",
                    code: "LAW 101",
                    title: "Legal Methods & Systems",
                    creditUnits: unitBase,
                    category: "core",
                    level: level1,
                    periodIndex: 1,
                    prerequisiteCodes: [],
                  },
                  {
                    id: "c_law_102",
                    code: "LAW 103",
                    title: "Constitutional Law I",
                    creditUnits: unitBase,
                    category: "core",
                    level: level1,
                    periodIndex: 1,
                    prerequisiteCodes: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];
  }

  return [
    {
      id: "fac_sci_eng",
      name:
        phase === "graduate_research"
          ? "Graduate School of Computing & Business"
          : phase === "college_of_education"
            ? "School of Science Education"
            : `${preset.labels.facultyLabel} of Computing & Sciences`,
      unitType: preset.labels.facultyLabel,
      departments: [
        {
          id: "dept_csc",
          name:
            phase === "graduate_research"
              ? "Data Science & Business Analytics"
              : "Computer Science",
          code: "CSC",
          programs: [
            {
              id: "prog_csc",
              name:
                phase === "college_of_education"
                  ? "Computer Science Education"
                  : phase === "graduate_research"
                    ? "Master of Science in Computer Science"
                    : "Computer Science",
              degreeAward: primaryDegree,
              durationYears: levels.length,
              levels,
              minCreditsPerPeriod: preset.minCreditsPerPeriod,
              maxCreditsPerPeriod: preset.maxCreditsPerPeriod,
              graduationMinCredits: preset.graduationMinCredits,
              courses: [
                {
                  id: "c_csc_101",
                  code: "CSC 101",
                  title: "Introduction to Computer Science & Programming",
                  creditUnits: unitBase,
                  category: "core",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_mth_101",
                  code: "MTH 101",
                  title: "Elementary Mathematics & Calculus I",
                  creditUnits: unitBase,
                  category: "core",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_gst_101",
                  code: "GST 101",
                  title: "Use of English & Academic Writing",
                  creditUnits: Math.max(2, unitBase - 1),
                  category: "gst",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_sta_111",
                  code: "STA 111",
                  title: "Probability & Descriptive Statistics",
                  creditUnits: Math.max(2, unitBase - 1),
                  category: "elective",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_csc_102",
                  code: "CSC 102",
                  title: "Problem Solving & Structured Algorithms",
                  creditUnits: unitBase,
                  category: "core",
                  level: level1,
                  periodIndex: 2,
                  prerequisiteCodes: ["CSC 101"],
                },
                {
                  id: "c_gst_102",
                  code: "GST 102",
                  title: "Logic, Philosophy & Entrepreneurship",
                  creditUnits: Math.max(2, unitBase - 1),
                  category: "gst",
                  level: level1,
                  periodIndex: 2,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_csc_201",
                  code: "CSC 201",
                  title: "Data Structures & Algorithms",
                  creditUnits: unitBase,
                  category: "core",
                  level: level2,
                  periodIndex: 1,
                  prerequisiteCodes: ["CSC 101"],
                },
                {
                  id: "c_csc_205",
                  code: "CSC 205",
                  title: "Computer Architecture & Operating Systems",
                  creditUnits: unitBase,
                  category: "core",
                  level: level2,
                  periodIndex: 1,
                  prerequisiteCodes: ["CSC 101"],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "fac_mgt_soc",
      name: `${preset.labels.facultyLabel} of Management & Social Sciences`,
      unitType: preset.labels.facultyLabel,
      departments: [
        {
          id: "dept_bus",
          name: "Business Administration",
          code: "BUS",
          programs: [
            {
              id: "prog_bus",
              name:
                phase === "graduate_research"
                  ? "Master of Business Administration"
                  : "Business Administration",
              degreeAward: phase === "graduate_research" ? "MBA" : secondDegree,
              durationYears: levels.length,
              levels,
              minCreditsPerPeriod: preset.minCreditsPerPeriod,
              maxCreditsPerPeriod: preset.maxCreditsPerPeriod,
              graduationMinCredits: preset.graduationMinCredits,
              courses: [
                {
                  id: "c_bus_101",
                  code: "BUS 101",
                  title: "Principles of Management & Organisation",
                  creditUnits: unitBase,
                  category: "core",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_acc_101",
                  code: "ACC 101",
                  title: "Introduction to Financial Accounting",
                  creditUnits: unitBase,
                  category: "core",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_ecn_101",
                  code: "ECN 101",
                  title: "Principles of Microeconomics",
                  creditUnits: Math.max(2, unitBase - 1),
                  category: "elective",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
                {
                  id: "c_bus_gst1",
                  code: "GST 101",
                  title: "Use of English & Academic Writing",
                  creditUnits: Math.max(2, unitBase - 1),
                  category: "gst",
                  level: level1,
                  periodIndex: 1,
                  prerequisiteCodes: [],
                },
              ],
            },
          ],
        },
      ],
    },
  ];
};

export const createHigherEducationConfigFromPreset = (
  countryCode: string,
  options?: {
    presetId?: string;
    institutionPhase?: string;
    institutionName?: string;
    currency?: string;
    periodCadence?: HigherPeriodCadence;
    scaleId?: HigherGradingScaleId;
  },
): HigherEducationConfig => {
  const country = getCountryEntry(countryCode);
  const preset = getHigherPresetForCountry(countryCode, options?.presetId);
  const normalizedPhase: HigherInstitutionPhase = (
    [
      "university",
      "polytechnic",
      "college_of_education",
      "graduate_research",
      "medical_law",
      "professional_college",
    ].includes(options?.institutionPhase || "")
      ? options?.institutionPhase
      : "university"
  ) as HigherInstitutionPhase;

  const isPolytechnic =
    normalizedPhase === "polytechnic" && preset.id === "NG_NUC";
  const resolvedScaleId: HigherGradingScaleId =
    options?.scaleId || (isPolytechnic ? "gpa_4" : preset.defaultScaleId);
  const cadence = options?.periodCadence || preset.periodCadence;
  const currency = options?.currency || country.currency || "USD";

  const nowYear = new Date().getFullYear();
  const periods = buildPeriodsForCadence(cadence, nowYear);
  const session: HigherAcademicSession = {
    id: `ses_${nowYear}_${nowYear + 1}`,
    name: `${nowYear}/${nowYear + 1} Academic Session`,
    startDate: periods[0].startDate,
    endDate: periods[periods.length - 1].endDate,
    periods,
  };

  return {
    countryCode: country.code,
    countryName: country.name,
    presetId: preset.id,
    systemName: preset.name,
    institutionPhase: normalizedPhase,
    periodCadence: cadence,
    labels: {
      ...preset.labels,
      periodLabel:
        cadence === "trimester"
          ? "Trimester"
          : cadence === "quarter"
            ? "Quarter"
            : preset.labels.periodLabel,
    },
    activeSessionId: session.id,
    activePeriodId: periods[0].id,
    sessions: [session],
    faculties: [],
    gradingScale: createHigherGradingScale(resolvedScaleId, { isPolytechnic }),
    examAttendanceGateEnabled: false,
    minAttendanceForExamPercent: 75,
    tuitionConfig: {
      billingCadence: "per_session",
      currency,
      allowInstallments: true,
      maxInstallments: 2,
      minPercentForExamClearance: 100,
      holdExamDocketUntilCleared: true,
      holdResultsUntilCleared: true,
      lateRegistrationEnabled: true,
      lateRegistrationPenaltyAmount: currency === "NGN" ? 10000 : 50,
      feeItems: [],
    },
    students: [],
    branding: {
      institutionName: options?.institutionName || "",
      vcOrRectorTitle: preset.vcTitleByPhase[normalizedPhase] || "Vice-Chancellor",
      themeColor: "#0078d4",
    },
    updatedAt: new Date().toISOString(),
  };
};
