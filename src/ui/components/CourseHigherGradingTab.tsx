import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Award,
  BookOpen,
  FileSpreadsheet,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import type { Course, Organization } from "../../types";

interface CourseHigherGradingTabProps {
  course: Course;
  organization?: Organization;
  isStudent: boolean;
}

/**
 * Clean Higher Education Course Gateway embedded inside Higher-Ed CourseDetails:
 * - Students: quick links to Semester Course Registration, Exam Clearance Docket, and Senate-Approved Transcript / CGPA.
 * - Lecturers / HODs / Senate: quick launch into Lecturer CA+Exam Score Entry, Two-Stage Governance, and Departmental Senate Broadsheet.
 */
export const CourseHigherGradingTab: React.FC<CourseHigherGradingTabProps> = ({
  course,
  organization,
  isStudent,
}) => {
  const config = organization?.higherEducationConfig;
  const orgQuery = organization?.id
    ? `orgId=${encodeURIComponent(organization.id)}`
    : "";

  const matchedCatalog = useMemo(() => {
    if (!config) return null;
    for (const fac of config.faculties || []) {
      for (const dept of fac.departments || []) {
        for (const prog of dept.programs || []) {
          const found = (prog.courses || []).find(
            (c) =>
              c.linkedCourseId === course.id ||
              course.title.toLowerCase().includes(c.code.toLowerCase()) ||
              course.title.toLowerCase().includes(c.title.toLowerCase()),
          );
          if (found) {
            return { fac, dept, prog, catalogCourse: found };
          }
        }
      }
    }
    return null;
  }, [config, course]);

  return (
    <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl p-6 space-y-5 shadow-xs">
      <div className="flex items-start gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
          <GraduationCap className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-heading">
            {isStudent
              ? "Course Registration, Exam Docket & Official Transcripts"
              : "Lecturer CA/Exam Grading & Senate Broadsheet"}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            {matchedCatalog ? (
              <>
                Linked to{" "}
                <strong>
                  {matchedCatalog.catalogCourse.code} —{" "}
                  {matchedCatalog.catalogCourse.title}
                </strong>{" "}
                ({matchedCatalog.catalogCourse.creditUnits}{" "}
                {config?.labels.creditUnitLabel || "Credit Units"} ·{" "}
                {matchedCatalog.prog.degreeAward} {matchedCatalog.prog.name} ·{" "}
                {matchedCatalog.catalogCourse.level}).
              </>
            ) : isStudent ? (
              <>
                Manage your semester course registration, check automatic
                carryover &amp; credit-load caps, print your Exam Clearance
                Docket, and download Senate-approved Transcripts with QR
                verification.
              </>
            ) : (
              <>
                Enter CA &amp; Exam scores, auto-sync graded Backpack
                assessments, submit results for HOD / Faculty Board / Senate
                approval, and compile Departmental Senate Broadsheets.
              </>
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        {isStudent ? (
          <>
            <Link
              to={`/higher-ed?${orgQuery}&tab=registration`}
              className="px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-2 transition"
            >
              <BookOpen className="w-4 h-4" />
              <span>Course Registration Form</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to={`/higher-ed?${orgQuery}&tab=bursary`}
              className="px-4 py-2.5 rounded-xl border border-[#b8daf4] dark:border-[#254b68] bg-[#f0f7fd] dark:bg-[#132838] text-[#0078d4] dark:text-[#04a4ec] text-xs font-bold inline-flex items-center gap-2 transition"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Fees &amp; Exam Clearance Docket</span>
            </Link>
            <Link
              to={`/higher-ed?${orgQuery}&tab=transcripts`}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-2 transition"
            >
              <Award className="w-4 h-4" />
              <span>Result Slips &amp; Official Transcript</span>
            </Link>
          </>
        ) : (
          <>
            <Link
              to={`/higher-ed?${orgQuery}&tab=scores`}
              className="px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold inline-flex items-center gap-2 transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Open Lecturer Score Sheet</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to={`/higher-ed?${orgQuery}&tab=broadsheet`}
              className="px-4 py-2.5 rounded-xl border border-[#b8daf4] dark:border-[#254b68] bg-[#f0f7fd] dark:bg-[#132838] text-[#0078d4] dark:text-[#04a4ec] text-xs font-bold inline-flex items-center gap-2 transition"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Senate Broadsheet &amp; Governance</span>
            </Link>
          </>
        )}
      </div>
    </div>
  );
};
