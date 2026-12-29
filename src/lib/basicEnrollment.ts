import type {
  BasicArmStudent,
  BasicClassArm,
  BasicClassLevel,
  BasicClassSubject,
  BasicEducationConfig,
  Course,
  EnrollmentRequest,
  OrgMember,
  Organization,
  User,
} from "../types";
import { doesOrgMatchId } from "./orgPermissions";

const norm = (val?: string | null) => String(val || "").trim().toLowerCase();

/**
 * Automatically builds the Basic Education course title by combining Class (+ Arm if specified) and Subject.
 */
export function buildBasicCourseTitle(
  className?: string | null,
  subjectName?: string | null,
  armName?: string | null,
): string {
  const cls = String(className || "").trim();
  const subj = String(subjectName || "").trim();
  const arm = String(armName || "").trim();
  const classPart = cls ? (arm ? `${cls} (${arm})` : cls) : arm;
  if (classPart && subj) {
    return `${classPart} — ${subj}`;
  }
  return classPart || subj || "";
}

/**
 * Resolves per-subject assessment weights with graceful fallback to school-level defaults.
 */
export function getResolvedSubjectAssessmentWeights(
  config?: BasicEducationConfig | null,
  subject?: BasicClassSubject | null,
): {
  ca1Label: string;
  ca1Max: number;
  ca2Label: string;
  ca2Max: number;
  examLabel: string;
  examMax: number;
} {
  const fallback = config?.assessmentWeights || {
    ca1Label: "1st CA",
    ca1Max: 20,
    ca2Label: "2nd CA",
    ca2Max: 20,
    examLabel: "Exam",
    examMax: 60,
  };
  const sw = subject?.assessmentWeights;
  if (!sw) {
    return {
      ca1Label: fallback.ca1Label || "1st CA",
      ca1Max: fallback.ca1Max ?? 20,
      ca2Label: fallback.ca2Label || "2nd CA",
      ca2Max: fallback.ca2Max ?? 20,
      examLabel: fallback.examLabel || "Exam",
      examMax: fallback.examMax ?? 60,
    };
  }
  return {
    ca1Label: sw.ca1Label || fallback.ca1Label || "1st CA",
    ca1Max: sw.ca1Max ?? fallback.ca1Max ?? 20,
    ca2Label: sw.ca2Label || fallback.ca2Label || "2nd CA",
    ca2Max: sw.ca2Max ?? fallback.ca2Max ?? 20,
    examLabel: sw.examLabel || fallback.examLabel || "Exam",
    examMax: sw.examMax ?? fallback.examMax ?? 60,
  };
}

/**
 * Resolves per-subject promotion pass mark with graceful fallback to school-level default (50%).
 */
export function getResolvedSubjectPromotionPassMark(
  config?: BasicEducationConfig | null,
  subject?: BasicClassSubject | null,
  fallbackOverride?: number,
): number {
  const raw =
    typeof subject?.promotionPassMark === "number" &&
    Number.isFinite(subject.promotionPassMark)
      ? subject.promotionPassMark
      : typeof fallbackOverride === "number" && Number.isFinite(fallbackOverride)
        ? fallbackOverride
        : typeof config?.promotionPassMark === "number" &&
            Number.isFinite(config.promotionPassMark)
          ? config.promotionPassMark
          : 50;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export interface StudentBasicPlacement {
  orgId: string;
  classId: string;
  className: string;
  armId?: string;
  armName?: string;
  feeCleared?: boolean;
  source: "arm_roster" | "org_member" | "enrollment_request";
  enrollmentRequest?: EnrollmentRequest;
}

export function doesStudentMatchArmStudent(
  user: Pick<User, "id" | "email"> | null | undefined,
  stu: BasicArmStudent,
): boolean {
  if (!user) return false;
  if (user.id && stu.id === user.id) return true;
  const uEmail = norm(user.email);
  const sEmail = norm(stu.email);
  return Boolean(uEmail && sEmail && uEmail === sEmail);
}

/**
 * Finds all class + arm placements for a student inside a Basic Education school.
 * Authoritative order:
 * 1. Explicit class arm roster in `org.basicEducationConfig.classes[].arms[].students`
 * 2. Active `orgMembers` record with `basicClassId` (and `basicArmId`)
 * 3. Approved class-level `enrollmentRequests` with `basicClassId` (or legacy approved request on a course in that org)
 */
export function getStudentBasicPlacementsInOrg(
  user: Pick<User, "id" | "email"> | null | undefined,
  org: Organization | null | undefined,
  orgMembers: OrgMember[],
  enrollmentRequests: EnrollmentRequest[],
  courses: Course[],
): StudentBasicPlacement[] {
  if (!user || !org || org.orgType !== "basic" || org.isDeleted) return [];
  const placements: StudentBasicPlacement[] = [];
  const seenKeys = new Set<string>();
  const config = org.basicEducationConfig;
  const uEmail = norm(user.email);

  const pushPlacement = (p: StudentBasicPlacement) => {
    const key = `${p.classId}::${p.armId || "__none__"}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    placements.push(p);
  };

  // 1. Arm roster in org.basicEducationConfig
  if (config?.classes) {
    for (const cls of config.classes) {
      for (const arm of cls.arms || []) {
        const match = (arm.students || []).find((stu) =>
          doesStudentMatchArmStudent(user, stu),
        );
        if (match) {
          pushPlacement({
            orgId: org.id,
            classId: cls.id,
            className: cls.name,
            armId: arm.id,
            armName: arm.name,
            feeCleared: match.feeCleared,
            source: "arm_roster",
          });
        }
      }
    }
  }

  // 2. Active orgMembers with class/arm placement
  for (const m of orgMembers) {
    if (m.role !== "student" || m.status !== "active") continue;
    if (!doesOrgMatchId(org, m.orgId)) continue;
    const matchesUser =
      (user.id && (m.userId === user.id || m.id === user.id)) ||
      (uEmail && norm(m.email) === uEmail);
    if (!matchesUser) continue;

    if (m.basicClassId || m.basicClassName) {
      const cls = config?.classes.find(
        (c) =>
          (m.basicClassId && c.id === m.basicClassId) ||
          (m.basicClassName && norm(c.name) === norm(m.basicClassName)),
      );
      const arm = cls?.arms.find(
        (a) =>
          (m.basicArmId && a.id === m.basicArmId) ||
          (m.basicArmName && norm(a.name) === norm(m.basicArmName)),
      );
      pushPlacement({
        orgId: org.id,
        classId: cls?.id || m.basicClassId || "",
        className: cls?.name || m.basicClassName || "",
        armId: arm?.id || m.basicArmId,
        armName: arm?.name || m.basicArmName,
        feeCleared: m.requiresPayment === false,
        source: "org_member",
      });
    }
  }

  // 3. Approved enrollment requests for this org (class-level or linked course)
  for (const r of enrollmentRequests) {
    if (r.status !== "approved") continue;
    const matchesUser =
      (user.id && r.userId === user.id) ||
      (uEmail && norm(r.userEmail) === uEmail);
    if (!matchesUser) continue;
    if (!doesOrgMatchId(org, r.orgId)) continue;

    const linkedCourse = courses.find((c) => c.id === r.courseId);
    const resolvedClassId = r.basicClassId || linkedCourse?.basicClassId;
    const resolvedClassName = r.basicClassName || linkedCourse?.basicClassName;
    const resolvedArmId = r.basicArmId || linkedCourse?.basicArmId;
    const resolvedArmName = r.basicArmName || linkedCourse?.basicArmName;

    if (!resolvedClassId && !resolvedClassName) continue;

    const cls = config?.classes.find(
      (c) =>
        (resolvedClassId && c.id === resolvedClassId) ||
        (resolvedClassName && norm(c.name) === norm(resolvedClassName)),
    );
    const arm = cls?.arms.find(
      (a) =>
        (resolvedArmId && a.id === resolvedArmId) ||
        (resolvedArmName && norm(a.name) === norm(resolvedArmName)),
    );

    const feeCleared =
      r.paymentStatus === "paid" ||
      Boolean(r.feeWaived) ||
      Boolean(r.isSponsored) ||
      (linkedCourse ? linkedCourse.price === 0 : false);

    pushPlacement({
      orgId: org.id,
      classId: cls?.id || resolvedClassId || "",
      className: cls?.name || resolvedClassName || "",
      armId: arm?.id || resolvedArmId,
      armName: arm?.name || resolvedArmName,
      feeCleared,
      source: "enrollment_request",
      enrollmentRequest: r,
    });
  }

  return placements;
}

export interface BasicCourseAccessResult {
  isBasicEdu: boolean;
  allowed: boolean;
  reason:
    | "not_basic"
    | "matched_arm"
    | "matched_single_stream"
    | "wrong_arm"
    | "wrong_class"
    | "not_enrolled"
    | "pending_class"
    | "payment_due";
  assignedPlacement?: StudentBasicPlacement;
  matchingClassPlacement?: StudentBasicPlacement;
  pendingClassRequest?: EnrollmentRequest;
  approvedClassRequest?: EnrollmentRequest;
}

export function doesCourseMatchClass(
  course: Course,
  classId?: string,
  className?: string,
): boolean {
  if (classId && course.basicClassId && course.basicClassId === classId) {
    return true;
  }
  if (
    className &&
    course.basicClassName &&
    norm(course.basicClassName) === norm(className)
  ) {
    return true;
  }
  return false;
}

export function doesCourseMatchArm(
  course: Course,
  armId?: string,
  armName?: string,
): boolean {
  if (armId && course.basicArmId && course.basicArmId === armId) {
    return true;
  }
  if (
    armName &&
    course.basicArmName &&
    norm(course.basicArmName) === norm(armName)
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether a student has access to a Basic Education subject course.
 * Rules enforced:
 * - Students enroll by Class (not per subject).
 * - A student assigned to a class arm gets automatic access to all subjects in THAT arm.
 * - A student is STRICTLY blocked from subjects belonging to any OTHER arm of the same class or another class.
 */
export function evaluateStudentBasicCourseAccess(
  user: Pick<User, "id" | "email"> | null | undefined,
  course: Course | null | undefined,
  org: Organization | null | undefined,
  orgMembers: OrgMember[],
  enrollmentRequests: EnrollmentRequest[],
  courses: Course[],
): BasicCourseAccessResult {
  if (!course || !org || org.orgType !== "basic" || org.isDeleted) {
    return { isBasicEdu: false, allowed: false, reason: "not_basic" };
  }

  if (!user) {
    return { isBasicEdu: true, allowed: false, reason: "not_enrolled" };
  }

  const placements = getStudentBasicPlacementsInOrg(
    user,
    org,
    orgMembers,
    enrollmentRequests,
    courses,
  );
  const config = org.basicEducationConfig;
  const courseClassObj: BasicClassLevel | undefined = config?.classes.find(
    (c) =>
      (course.basicClassId && c.id === course.basicClassId) ||
      (course.basicClassName && norm(c.name) === norm(course.basicClassName)),
  );
  const classHasArms = (courseClassObj?.arms || []).length > 0;
  const courseHasArm = Boolean(course.basicArmId || course.basicArmName);

  // Check if any placement matches this course's class
  const sameClassPlacements = placements.filter((p) =>
    doesCourseMatchClass(course, p.classId, p.className),
  );

  // Check if there is a pending class-level enrollment request for this class
  const uEmail = norm(user.email);
  const pendingClassRequest = enrollmentRequests.find((r) => {
    if (r.status !== "pending") return false;
    const matchesUser =
      (user.id && r.userId === user.id) ||
      (uEmail && norm(r.userEmail) === uEmail);
    if (!matchesUser) return false;
    if (!doesOrgMatchId(org, r.orgId)) return false;
    if (r.courseId === course.id) return true;
    const reqCourse = courses.find((c) => c.id === r.courseId);
    const reqClassId = r.basicClassId || reqCourse?.basicClassId;
    const reqClassName = r.basicClassName || reqCourse?.basicClassName;
    return doesCourseMatchClass(course, reqClassId, reqClassName);
  });

  if (sameClassPlacements.length > 0) {
    // Check if any placement strictly matches this course's arm
    if (courseHasArm) {
      const exactArmPlacement = sameClassPlacements.find((p) =>
        doesCourseMatchArm(course, p.armId, p.armName),
      );
      if (exactArmPlacement) {
        const req = exactArmPlacement.enrollmentRequest;
        const needsPayment =
          exactArmPlacement.source === "enrollment_request" &&
          req &&
          !exactArmPlacement.feeCleared &&
          course.price > 0 &&
          req.paymentStatus !== "paid" &&
          !req.feeWaived &&
          !req.isSponsored;
        if (needsPayment) {
          return {
            isBasicEdu: true,
            allowed: false,
            reason: "payment_due",
            assignedPlacement: exactArmPlacement,
            matchingClassPlacement: exactArmPlacement,
            approvedClassRequest: req,
          };
        }
        return {
          isBasicEdu: true,
          allowed: true,
          reason: "matched_arm",
          assignedPlacement: exactArmPlacement,
          matchingClassPlacement: exactArmPlacement,
          approvedClassRequest: req,
        };
      }

      // Student IS in this class, but assigned to a DIFFERENT arm (or unassigned arm) -> STRICTLY BLOCKED
      const assigned = sameClassPlacements[0];
      return {
        isBasicEdu: true,
        allowed: false,
        reason: "wrong_arm",
        assignedPlacement: assigned,
        matchingClassPlacement: assigned,
        approvedClassRequest: assigned.enrollmentRequest,
      };
    }

    // Course has NO specific arm (single-stream class or legacy all-arms course)
    const chosen = sameClassPlacements[0];
    if (classHasArms && !chosen.armId && !chosen.armName) {
      // Class has arms but student has no arm assigned yet — still allow single-stream legacy course
    }
    const req = chosen.enrollmentRequest;
    const needsPayment =
      chosen.source === "enrollment_request" &&
      req &&
      !chosen.feeCleared &&
      course.price > 0 &&
      req.paymentStatus !== "paid" &&
      !req.feeWaived &&
      !req.isSponsored;
    if (needsPayment) {
      return {
        isBasicEdu: true,
        allowed: false,
        reason: "payment_due",
        assignedPlacement: chosen,
        matchingClassPlacement: chosen,
        approvedClassRequest: req,
      };
    }
    return {
      isBasicEdu: true,
      allowed: true,
      reason: "matched_single_stream",
      assignedPlacement: chosen,
      matchingClassPlacement: chosen,
      approvedClassRequest: req,
    };
  }

  if (pendingClassRequest) {
    return {
      isBasicEdu: true,
      allowed: false,
      reason: "pending_class",
      assignedPlacement: placements[0],
      pendingClassRequest,
    };
  }

  if (placements.length > 0) {
    return {
      isBasicEdu: true,
      allowed: false,
      reason: "wrong_class",
      assignedPlacement: placements[0],
    };
  }

  return {
    isBasicEdu: true,
    allowed: false,
    reason: "not_enrolled",
  };
}

/**
 * Returns all courses in a Basic Education org that match a given class (+ optional arm).
 * When an arm is specified, strictly returns courses for that arm (or single-stream courses with no arm).
 */
export function getBasicCoursesForClassArm(
  org: Organization,
  courses: Course[],
  classId: string,
  className?: string,
  armId?: string,
  armName?: string,
): Course[] {
  return courses.filter((c) => {
    if (!doesOrgMatchId(org, c.orgId)) return false;
    if (!doesCourseMatchClass(c, classId, className)) return false;
    if (c.basicArmId || c.basicArmName) {
      if (!armId && !armName) return false;
      return doesCourseMatchArm(c, armId, armName);
    }
    return true;
  });
}

/**
 * Returns an updated BasicEducationConfig with a student added to the specified class + arm
 * (and removed from any other arm of the same class so a student only belongs to ONE arm per class).
 */
export function assignStudentToBasicClassArmInConfig(
  config: BasicEducationConfig,
  params: {
    classId: string;
    armId: string;
    student: {
      id: string;
      name: string;
      email?: string;
      feeCleared?: boolean;
      track?: string;
    };
  },
): BasicEducationConfig {
  const { classId, armId, student } = params;
  const stuEmail = norm(student.email);

  const matchesTargetStudent = (existing: BasicArmStudent) =>
    existing.id === student.id ||
    Boolean(stuEmail && existing.email && norm(existing.email) === stuEmail);

  return {
    ...config,
    classes: config.classes.map((cls) => {
      if (cls.id !== classId) return cls;
      return {
        ...cls,
        arms: cls.arms.map((arm): BasicClassArm => {
          const filtered = (arm.students || []).filter(
            (s) => !matchesTargetStudent(s),
          );
          if (arm.id !== armId) {
            return { ...arm, students: filtered };
          }
          const prevExisting = (arm.students || []).find(matchesTargetStudent);
          const merged: BasicArmStudent = {
            ...(prevExisting || {}),
            id: student.id || prevExisting?.id || `bstu_${Date.now()}`,
            name: student.name || prevExisting?.name || "Student",
            email: student.email || prevExisting?.email,
            track: student.track || prevExisting?.track || arm.track || "General",
            feeCleared:
              student.feeCleared !== undefined
                ? student.feeCleared
                : prevExisting?.feeCleared,
          };
          return {
            ...arm,
            students: [...filtered, merged],
          };
        }),
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}
