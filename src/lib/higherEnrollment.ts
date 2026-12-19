import {
  Course,
  EnrollmentRequest,
  HigherDepartment,
  HigherEducationConfig,
  HigherFaculty,
  HigherProgram,
  HigherStudentRecord,
  Organization,
  User,
} from "../types";
import { doesOrgMatchId } from "./orgPermissions";

export interface HigherProgramContext {
  faculty: HigherFaculty;
  department: HigherDepartment;
  program: HigherProgram;
  displayTitle: string;
}

export function listAllHigherPrograms(
  config?: HigherEducationConfig | null,
): HigherProgramContext[] {
  if (!config?.faculties?.length) return [];
  const results: HigherProgramContext[] = [];
  for (const faculty of config.faculties) {
    for (const department of faculty.departments || []) {
      for (const program of department.programs || []) {
        const award = (program.degreeAward || "").trim();
        const name = (program.name || "").trim();
        const displayTitle = award ? `${award} ${name}`.trim() : name;
        results.push({
          faculty,
          department,
          program,
          displayTitle,
        });
      }
    }
  }
  return results;
}

export function findHigherProgramContext(
  config: HigherEducationConfig | null | undefined,
  programId?: string,
  programName?: string,
): HigherProgramContext | undefined {
  const all = listAllHigherPrograms(config);
  if (programId) {
    const byId = all.find((item) => item.program.id === programId);
    if (byId) return byId;
  }
  if (programName) {
    const target = programName.trim().toLowerCase();
    const byName = all.find(
      (item) =>
        item.displayTitle.toLowerCase() === target ||
        item.program.name.trim().toLowerCase() === target,
    );
    if (byName) return byName;
  }
  return undefined;
}

export function assignStudentToHigherProgramInConfig(
  config: HigherEducationConfig,
  params: {
    facultyId: string;
    departmentId: string;
    programId: string;
    entryLevel?: string;
    student: {
      id: string;
      name: string;
      email?: string;
    };
  },
): HigherEducationConfig {
  const ctx = findHigherProgramContext(config, params.programId);
  const resolvedLevel =
    params.entryLevel || ctx?.program.levels?.[0] || "100L";
  const existingStudents = config.students || [];
  const emailLower = (params.student.email || "").trim().toLowerCase();

  const existingIdx = existingStudents.findIndex(
    (s) =>
      s.id === params.student.id ||
      s.userId === params.student.id ||
      (emailLower && (s.email || "").trim().toLowerCase() === emailLower),
  );

  const nowIso = new Date().toISOString();
  const activeSessionName =
    config.sessions?.find((s) => s.id === config.activeSessionId)?.name ||
    config.activeSessionId ||
    config.sessions?.[0]?.name ||
    "";
  const nextRecord: HigherStudentRecord =
    existingIdx >= 0
      ? {
          ...existingStudents[existingIdx],
          userId: existingStudents[existingIdx].userId || params.student.id,
          name: params.student.name || existingStudents[existingIdx].name,
          email: params.student.email || existingStudents[existingIdx].email,
          facultyId: params.facultyId || ctx?.faculty.id || existingStudents[existingIdx].facultyId,
          departmentId: params.departmentId || ctx?.department.id || existingStudents[existingIdx].departmentId,
          programId: params.programId,
          currentLevel: existingStudents[existingIdx].currentLevel || resolvedLevel,
          status: "active",
        }
      : {
          id: params.student.id,
          userId: params.student.id,
          matricNo: `MAT/${new Date().getFullYear()}/${String(existingStudents.length + 1).padStart(4, "0")}`,
          name: params.student.name || params.student.email || "Student",
          email: params.student.email,
          facultyId: params.facultyId || ctx?.faculty.id || "",
          departmentId: params.departmentId || ctx?.department.id || "",
          programId: params.programId,
          admissionSession: activeSessionName,
          currentLevel: resolvedLevel,
          status: "active",
        };

  const nextStudents =
    existingIdx >= 0
      ? existingStudents.map((s, idx) => (idx === existingIdx ? nextRecord : s))
      : [...existingStudents, nextRecord];

  return {
    ...config,
    students: nextStudents,
    updatedAt: nowIso,
  };
}

export interface StudentHigherCourseAccess {
  allowed: boolean;
  reason:
    | "program_enrolled"
    | "course_enrolled"
    | "pending_program"
    | "different_program"
    | "not_enrolled";
  approvedProgramRequest?: EnrollmentRequest;
  pendingProgramRequest?: EnrollmentRequest;
  enrolledProgramId?: string;
}

export function evaluateStudentHigherProgramAccess(
  user: User | null | undefined,
  course: Course,
  org: Organization | undefined,
  enrollmentRequests: EnrollmentRequest[],
): StudentHigherCourseAccess {
  if (!user || !org || org.orgType !== "higher") {
    return { allowed: false, reason: "not_enrolled" };
  }

  const emailLower = (user.email || "").trim().toLowerCase();
  const courseProgramId = course.higherProgramId;

  // 1. Check direct roster entry in higherEducationConfig.students
  const rosterStudent = (org.higherEducationConfig?.students || []).find(
    (s) =>
      s.status !== "withdrawn" &&
      (s.id === user.id ||
        s.userId === user.id ||
        (emailLower && (s.email || "").trim().toLowerCase() === emailLower)),
  );

  // 2. Check enrollmentRequests for this organization
  const orgRequests = enrollmentRequests.filter(
    (r) =>
      r.userId === user.id &&
      doesOrgMatchId(org, r.orgId) &&
      r.status !== "cancelled",
  );

  const approvedProgramRequest = orgRequests.find(
    (r) =>
      r.status === "approved" &&
      ((courseProgramId && r.higherProgramId === courseProgramId) ||
        r.courseId === course.id),
  );

  if (rosterStudent && courseProgramId && rosterStudent.programId === courseProgramId) {
    return {
      allowed: true,
      reason: "program_enrolled",
      approvedProgramRequest,
      enrolledProgramId: rosterStudent.programId,
    };
  }

  if (approvedProgramRequest) {
    return {
      allowed: true,
      reason:
        courseProgramId && approvedProgramRequest.higherProgramId === courseProgramId
          ? "program_enrolled"
          : "course_enrolled",
      approvedProgramRequest,
      enrolledProgramId: approvedProgramRequest.higherProgramId || courseProgramId,
    };
  }

  const pendingProgramRequest = orgRequests.find(
    (r) =>
      r.status === "pending" &&
      ((courseProgramId && r.higherProgramId === courseProgramId) ||
        r.courseId === course.id),
  );

  if (pendingProgramRequest) {
    return {
      allowed: false,
      reason: "pending_program",
      pendingProgramRequest,
    };
  }

  if (rosterStudent && courseProgramId && rosterStudent.programId !== courseProgramId) {
    return {
      allowed: false,
      reason: "different_program",
      enrolledProgramId: rosterStudent.programId,
    };
  }

  return { allowed: false, reason: "not_enrolled" };
}
