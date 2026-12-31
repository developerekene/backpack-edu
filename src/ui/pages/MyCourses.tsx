import React, { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Search,
  X,
  Building2,
  CheckCircle,
  Clock,
  GraduationCap,
  Briefcase,
  ArrowRight,
  CreditCard,
  Plus,
  DoorOpen,
  DoorClosed,
  Settings2,
  Award,
  PlayCircle,
  Ban,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { Course, EnrollmentRequest, OrgMember } from "../../types";
import { getCourseApprovalStatus, isCourseApproved, isSuperAdminUser } from "../../lib/approval";
import {
  doesOrgMatchId,
  getUserAdminOrgIds,
  getUserAdminOrgs,
  isUserOrgAdmin,
} from "../../lib/orgPermissions";
import {
  isAcademicSetupComplete,
  requiresAcademicSetup,
} from "../../lib/academicSetup";
import {
  doesCourseMatchArm,
  doesCourseMatchClass,
  evaluateStudentBasicCourseAccess,
} from "../../lib/basicEnrollment";
import { evaluateStudentHigherProgramAccess } from "../../lib/higherEnrollment";
import {
  AcademicContextSelectorBar,
  AcademicSetupRequiredPrompt,
  type BasicAcademicSelection,
  type HigherAcademicSelection,
} from "../components/AcademicSetupGateAndBar";
import { CoursePaymentModal } from "../components/CoursePaymentModal";
import { CourseJoinModal } from "../components/CourseJoinModal";
import { AdmissionSessionManagerModal } from "../components/AdmissionSessionManagerModal";
import { CustomAlert } from "../components/CustomAlert";
import Footer from "../components/Footer";

type CourseFilter = "all" | "active" | "pending" | "teaching" | "managing";

interface AssociatedCourseItem {
  course: Course;
  relationship: "enrolled" | "teaching" | "managing" | "pending_approval" | "payment_due" | "invited";
  enrollment?: EnrollmentRequest;
  invite?: OrgMember;
}

const MyCourses: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    courses,
    organizations,
    enrollmentRequests,
    orgMembers,
    userProgress,
    updateEnrollmentRequest,
    cancelEnrollmentRequest,
    deleteOrgMember,
    deleteCourse,
    openCourseAdmission,
    closeCourseAdmission,
  } = useAppContext();

  const [filter, setFilter] = useState<CourseFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [basicClassFilter, setBasicClassFilter] = useState("");
  const [basicTermFilter, setBasicTermFilter] = useState("");
  const [showSetupGateModal, setShowSetupGateModal] = useState(false);
  const [academicBasicFilter, setAcademicBasicFilter] =
    useState<BasicAcademicSelection>({
      sessionId: "",
      classId: "",
      armId: "",
      termId: "",
      subjectName: "",
    });
  const [academicHigherFilter, setAcademicHigherFilter] =
    useState<HigherAcademicSelection>({
      sessionId: "",
      facultyId: "",
      departmentId: "",
      programId: "",
      level: "",
      periodId: "",
      catalogCourseId: "",
    });
  const [paymentModalItem, setPaymentModalItem] = useState<{
    course: Course;
    request: EnrollmentRequest;
  } | null>(null);
  const [joinModalItem, setJoinModalItem] = useState<{
    course: Course;
    invite: OrgMember;
  } | null>(null);
  const [selectedCourseForSessions, setSelectedCourseForSessions] = useState<Course | null>(null);
  const [confirmAlert, setConfirmAlert] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText: string;
    type: "danger" | "warning" | "info" | "error" | "success";
    onConfirm: () => Promise<void>;
  } | null>(null);

  const isSuperAdmin = isSuperAdminUser(currentUser);
  const adminOrgs = useMemo(
    () => getUserAdminOrgs(currentUser, organizations, orgMembers),
    [currentUser, organizations, orgMembers],
  );
  const adminOrgIds = useMemo(
    () => getUserAdminOrgIds(currentUser, organizations, orgMembers),
    [currentUser, organizations, orgMembers],
  );
  const isInstructorAdmin =
    currentUser?.role === "instructor" && adminOrgs.length > 0;
  const roleCategory: "student" | "instructor" | "managing" =
    isSuperAdmin ||
    currentUser?.role === "organization" ||
    currentUser?.role === "org_admin" ||
    isInstructorAdmin
      ? "managing"
      : currentUser?.role === "instructor"
        ? "instructor"
        : "student";

  const myOrg = useMemo(() => {
    if (!currentUser) return null;
    return (
      adminOrgs[0] ||
      organizations.find(
        (o) =>
          o.id === currentUser.id ||
          o.ownerId === currentUser.id ||
          o.id === `org_${currentUser.id}` ||
          (currentUser.orgId && (o.id === currentUser.orgId || o.ownerId === currentUser.orgId)),
      ) ||
      null
    );
  }, [organizations, currentUser, adminOrgs]);

  const myOrgMemberRecords = useMemo(() => {
    if (!currentUser) return [];
    const emailLower = currentUser.email?.toLowerCase().trim();
    return orgMembers.filter(
      (m) =>
        (emailLower && m.email?.toLowerCase().trim() === emailLower) ||
        (currentUser.id && m.userId === currentUser.id) ||
        (currentUser.id && m.id === currentUser.id),
    );
  }, [orgMembers, currentUser]);

  const isCourseOwner = (c: Course) =>
    Boolean(
      currentUser &&
        (isSuperAdmin ||
          isUserOrgAdmin(currentUser, organizations, orgMembers, c.orgId) ||
          (currentUser.role === "organization" &&
            (c.orgId === currentUser.id ||
              c.orgId === `org_${currentUser.id}` ||
              c.createdBy === currentUser.id ||
              (currentUser.id && c.orgId?.includes(currentUser.id)) ||
              (myOrg &&
                (c.orgId === myOrg.id ||
                  c.orgId === myOrg.ownerId ||
                  c.orgId === `org_${myOrg.id}`))))),
    );

  const isStudentMemberWaived = useCallback(
    (courseId: string) =>
      myOrgMemberRecords.some(
        (m) =>
          m.role === "student" &&
          m.status === "active" &&
          m.requiresPayment === false &&
          m.courseIds?.includes(courseId),
      ),
    [myOrgMemberRecords],
  );

  const associatedItems = useMemo<AssociatedCourseItem[]>(() => {
    if (!currentUser) return [];
    const itemsMap = new Map<string, AssociatedCourseItem>();

    if (roleCategory === "managing") {
      const assignedCourseIds =
        currentUser.role === "instructor"
          ? myOrgMemberRecords
              .filter((m) => m.role === "instructor" && m.status !== "graduated")
              .flatMap((m) => m.courseIds || [])
          : [];
      for (const course of courses) {
        const ownsCourse =
          isSuperAdmin ||
          adminOrgIds.has(course.orgId) ||
          course.orgId === currentUser.id ||
          course.orgId === `org_${currentUser.id}` ||
          course.createdBy === currentUser.id ||
          (myOrg && (course.orgId === myOrg.id || course.orgId === myOrg.ownerId));
        if (ownsCourse) {
          itemsMap.set(course.id, { course, relationship: "managing" });
        } else if (
          currentUser.role === "instructor" &&
          (assignedCourseIds.includes(course.id) ||
            course.instructorId === currentUser.id ||
            course.instructors?.includes(currentUser.id))
        ) {
          itemsMap.set(course.id, { course, relationship: "teaching" });
        }
      }
      return Array.from(itemsMap.values());
    }

    if (roleCategory === "instructor") {
      const assignedCourseIds = myOrgMemberRecords
        .filter((m) => m.role === "instructor" && m.status !== "graduated")
        .flatMap((m) => m.courseIds || []);

      for (const course of courses) {
        const isInstructorForCourse =
          assignedCourseIds.includes(course.id) ||
          course.instructorId === currentUser.id ||
          course.instructors?.includes(currentUser.id) ||
          course.createdBy === currentUser.id ||
          (course.instructorName &&
            currentUser.name &&
            course.instructorName.toLowerCase().trim() ===
              currentUser.name.toLowerCase().trim()) ||
          myOrgMemberRecords.some(
            (m) =>
              m.role === "instructor" &&
              m.status === "active" &&
              (m.courseIds?.includes(course.id) ||
                m.orgId === course.orgId ||
                `org_${m.orgId}` === course.orgId),
          );
        if (isInstructorForCourse) {
          itemsMap.set(course.id, { course, relationship: "teaching" });
        }
      }
      return Array.from(itemsMap.values());
    }

    // Student role
    for (const course of courses) {
      if (!isCourseApproved(course)) continue;

      const courseOrgObj = organizations.find((o) =>
        doesOrgMatchId(o, course.orgId),
      );
      const isBasicOrgCourse = Boolean(
        courseOrgObj && !courseOrgObj.isDeleted && courseOrgObj.orgType === "basic",
      );

      if (isBasicOrgCourse && courseOrgObj) {
        const access = evaluateStudentBasicCourseAccess(
          currentUser,
          course,
          courseOrgObj,
          orgMembers,
          enrollmentRequests,
          courses,
        );

        if (access.allowed) {
          itemsMap.set(course.id, {
            course,
            relationship: "enrolled",
            enrollment: access.approvedClassRequest,
          });
          continue;
        }
        if (access.reason === "payment_due") {
          itemsMap.set(course.id, {
            course,
            relationship: "payment_due",
            enrollment: access.approvedClassRequest,
          });
          continue;
        }
        if (
          access.reason === "pending_class" &&
          access.pendingClassRequest?.courseId === course.id
        ) {
          itemsMap.set(course.id, {
            course,
            relationship: "pending_approval",
            enrollment: access.pendingClassRequest,
          });
          continue;
        }
        if (access.reason === "wrong_arm" || access.reason === "wrong_class") {
          // Strictly hide subjects from other arms or classes
          continue;
        }

        const basicInvite = myOrgMemberRecords.find((m) => {
          if (m.role !== "student" || m.status !== "invited") return false;
          if (!doesOrgMatchId(courseOrgObj, m.orgId)) return false;
          if (m.basicClassId || m.basicClassName) {
            if (!doesCourseMatchClass(course, m.basicClassId, m.basicClassName)) {
              return false;
            }
            if (course.basicArmId || course.basicArmName) {
              return doesCourseMatchArm(course, m.basicArmId, m.basicArmName);
            }
            return true;
          }
          return Boolean(m.courseIds?.includes(course.id));
        });
        if (basicInvite) {
          itemsMap.set(course.id, { course, relationship: "invited", invite: basicInvite });
        }
        continue;
      }

      const isHigherOrgCourse = Boolean(
        courseOrgObj && !courseOrgObj.isDeleted && courseOrgObj.orgType === "higher",
      );
      if (isHigherOrgCourse && courseOrgObj) {
        const higherAccess = evaluateStudentHigherProgramAccess(
          currentUser,
          course,
          courseOrgObj,
          enrollmentRequests,
        );
        if (higherAccess.allowed) {
          itemsMap.set(course.id, {
            course,
            relationship: "enrolled",
            enrollment: higherAccess.approvedProgramRequest,
          });
          continue;
        }
        if (
          higherAccess.reason === "pending_program" &&
          higherAccess.pendingProgramRequest?.courseId === course.id
        ) {
          itemsMap.set(course.id, {
            course,
            relationship: "pending_approval",
            enrollment: higherAccess.pendingProgramRequest,
          });
          continue;
        }
      }

      const req = enrollmentRequests.find(
        (r) =>
          r.userId === currentUser.id &&
          r.courseId === course.id &&
          r.status !== "cancelled" &&
          r.status !== "rejected",
      );

      if (req) {
        if (req.status === "approved") {
          const isWaived =
            Boolean(req.feeWaived) ||
            (isStudentMemberWaived(course.id) && req.paidViaBackpack !== true);
          const isFreeOrPaid =
            course.price === 0 ||
            req.paymentStatus === "paid" ||
            Boolean(req.isSponsored) ||
            isWaived;
          itemsMap.set(course.id, {
            course,
            relationship: isFreeOrPaid ? "enrolled" : "payment_due",
            enrollment: req,
          });
          continue;
        }
        if (req.status === "pending") {
          itemsMap.set(course.id, {
            course,
            relationship: "pending_approval",
            enrollment: req,
          });
          continue;
        }
      }

      const activeMember = myOrgMemberRecords.find(
        (m) => m.role === "student" && m.status === "active" && m.courseIds?.includes(course.id),
      );
      if (activeMember) {
        itemsMap.set(course.id, { course, relationship: "enrolled" });
        continue;
      }

      const invite = myOrgMemberRecords.find(
        (m) =>
          m.role === "student" &&
          m.status === "invited" &&
          (m.courseIds?.includes(course.id) || m.orgId === course.orgId),
      );
      if (invite) {
        itemsMap.set(course.id, { course, relationship: "invited", invite });
      }
    }

    return Array.from(itemsMap.values());
  }, [currentUser, roleCategory, courses, organizations, orgMembers, myOrg, isSuperAdmin, adminOrgIds, myOrgMemberRecords, enrollmentRequests, isStudentMemberWaived]);

  const counts = useMemo(() => {
    let active = 0;
    let pending = 0;
    let teaching = 0;
    let managing = 0;
    for (const item of associatedItems) {
      if (item.relationship === "enrolled") active++;
      else if (item.relationship === "teaching") teaching++;
      else if (item.relationship === "managing") managing++;
      else pending++;
    }
    return {
      all: associatedItems.length,
      active,
      pending,
      teaching,
      managing,
    };
  }, [associatedItems]);

  const roleFilterTabs: { id: CourseFilter; label: string; icon?: React.ReactNode; activeClass: string }[] =
    roleCategory === "student"
      ? [
          { id: "all", label: `All (${counts.all})`, activeClass: "bg-[#0078d4] text-white shadow-xs" },
          {
            id: "active",
            label: `Enrolled (${counts.active})`,
            icon: <GraduationCap className="w-3.5 h-3.5" />,
            activeClass: "bg-emerald-600 text-white shadow-xs",
          },
          {
            id: "pending",
            label: `Pending & Invites (${counts.pending})`,
            icon: <Clock className="w-3.5 h-3.5" />,
            activeClass: "bg-amber-600 text-white shadow-xs",
          },
        ]
      : roleCategory === "instructor"
        ? [
            { id: "all", label: `All (${counts.all})`, activeClass: "bg-[#0078d4] text-white shadow-xs" },
            {
              id: "teaching",
              label: `Teaching (${counts.teaching})`,
              icon: <Briefcase className="w-3.5 h-3.5" />,
              activeClass: "bg-[#0078d4] text-white shadow-xs",
            },
          ]
        : [
            { id: "all", label: `All (${counts.all})`, activeClass: "bg-[#0078d4] text-white shadow-xs" },
            {
              id: "managing",
              label: `Managed (${counts.managing})`,
              icon: <Briefcase className="w-3.5 h-3.5" />,
              activeClass: "bg-[#0078d4] text-white shadow-xs",
            },
          ];

  const basicClassOptions = useMemo(
    () =>
      Array.from(
        new Set(
          associatedItems
            .map((i) => i.course.basicClassName?.trim())
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [associatedItems],
  );

  const basicTermOptions = useMemo(
    () =>
      Array.from(
        new Set(
          associatedItems
            .map((i) => i.course.basicTermName?.trim())
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [associatedItems],
  );

  const visibleItems = useMemo(() => {
    let list = associatedItems;
    if (filter === "active") {
      list = list.filter((i) => i.relationship === "enrolled");
    } else if (filter === "teaching") {
      list = list.filter((i) => i.relationship === "teaching");
    } else if (filter === "managing") {
      list = list.filter((i) => i.relationship === "managing");
    } else if (filter === "pending") {
      list = list.filter(
        (i) =>
          i.relationship === "pending_approval" ||
          i.relationship === "payment_due" ||
          i.relationship === "invited",
      );
    }

    if (basicClassFilter) {
      list = list.filter((i) => i.course.basicClassName === basicClassFilter);
    }
    if (basicTermFilter) {
      list = list.filter((i) => i.course.basicTermName === basicTermFilter);
    }
    if (academicBasicFilter.sessionId) {
      list = list.filter(
        (i) =>
          !i.course.basicSessionId ||
          i.course.basicSessionId === academicBasicFilter.sessionId,
      );
    }
    if (academicBasicFilter.classId) {
      list = list.filter((i) => i.course.basicClassId === academicBasicFilter.classId);
    }
    if (academicBasicFilter.armId) {
      list = list.filter((i) => i.course.basicArmId === academicBasicFilter.armId);
    }
    if (academicBasicFilter.termId) {
      list = list.filter(
        (i) =>
          !i.course.basicTermId ||
          i.course.basicTermId === academicBasicFilter.termId,
      );
    }
    if (academicBasicFilter.subjectName) {
      list = list.filter(
        (i) => i.course.basicSubjectName === academicBasicFilter.subjectName,
      );
    }
    if (academicHigherFilter.sessionId) {
      list = list.filter(
        (i) =>
          !i.course.higherSessionId ||
          i.course.higherSessionId === academicHigherFilter.sessionId,
      );
    }
    if (academicHigherFilter.facultyId) {
      list = list.filter(
        (i) => i.course.higherFacultyId === academicHigherFilter.facultyId,
      );
    }
    if (academicHigherFilter.departmentId) {
      list = list.filter(
        (i) => i.course.higherDepartmentId === academicHigherFilter.departmentId,
      );
    }
    if (academicHigherFilter.programId) {
      list = list.filter(
        (i) => i.course.higherProgramId === academicHigherFilter.programId,
      );
    }
    if (academicHigherFilter.level) {
      list = list.filter((i) => i.course.higherLevel === academicHigherFilter.level);
    }
    if (academicHigherFilter.periodId) {
      list = list.filter(
        (i) => i.course.higherPeriodId === academicHigherFilter.periodId,
      );
    }
    if (academicHigherFilter.catalogCourseId) {
      list = list.filter(
        (i) => i.course.higherCatalogCourseId === academicHigherFilter.catalogCourseId,
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((item) => {
        const org = organizations.find(
          (o) => o.id === item.course.orgId || o.ownerId === item.course.orgId,
        );
        return (
          item.course.title.toLowerCase().includes(q) ||
          (item.course.description && item.course.description.toLowerCase().includes(q)) ||
          (item.course.category && item.course.category.toLowerCase().includes(q)) ||
          (item.course.basicClassName && item.course.basicClassName.toLowerCase().includes(q)) ||
          (item.course.basicArmName && item.course.basicArmName.toLowerCase().includes(q)) ||
          (item.course.basicTermName && item.course.basicTermName.toLowerCase().includes(q)) ||
          (item.course.basicSubjectName && item.course.basicSubjectName.toLowerCase().includes(q)) ||
          (item.course.higherCourseCode && item.course.higherCourseCode.toLowerCase().includes(q)) ||
          (item.course.higherProgramName && item.course.higherProgramName.toLowerCase().includes(q)) ||
          (org?.name && org.name.toLowerCase().includes(q))
        );
      });
    }
    return list;
  }, [
    associatedItems,
    filter,
    basicClassFilter,
    basicTermFilter,
    academicBasicFilter,
    academicHigherFilter,
    searchQuery,
    organizations,
  ]);

  const canCreateCourse =
    currentUser?.role === "organization" ||
    currentUser?.role === "instructor" ||
    currentUser?.role === "super_admin" ||
    currentUser?.email?.toLowerCase() === "ekenehq@gmail.com";

  const staffAcademicOrg = useMemo(() => {
    if (myOrg && requiresAcademicSetup(myOrg.orgType)) return myOrg;
    return (
      organizations.find(
        (o) =>
          requiresAcademicSetup(o.orgType) &&
          myOrgMemberRecords.some(
            (m) =>
              doesOrgMatchId(o, m.orgId) &&
              m.role === "instructor" &&
              m.status !== "removed" &&
              m.status !== "ended",
          ),
      ) || null
    );
  }, [myOrg, organizations, myOrgMemberRecords]);

  const isStaffAcademicSetupIncomplete = Boolean(
    canCreateCourse &&
      staffAcademicOrg &&
      requiresAcademicSetup(staffAcademicOrg.orgType) &&
      !isAcademicSetupComplete(staffAcademicOrg, currentUser),
  );

  return (
    <div className="w-full text-slate-900 dark:text-slate-100 flex flex-col pb-16">
      <div className="pt-2 pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            My Courses
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body">
            {roleCategory === "managing"
              ? "Manage your organisation's courses, admissions, and classrooms."
              : roleCategory === "instructor"
                ? "Access and manage the courses you are assigned to teach."
                : "Courses you are enrolled in, invited to, or have applied for."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/explore"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#0078d4] text-xs sm:text-sm font-semibold font-heading text-slate-700 dark:text-slate-200 transition"
          >
            Browse Catalogue
          </Link>
          {canCreateCourse &&
            (isStaffAcademicSetupIncomplete ? (
              <button
                type="button"
                onClick={() => setShowSetupGateModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Course</span>
              </button>
            ) : (
              <Link
                to="/upload-course"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Add Course</span>
              </Link>
            ))}
        </div>
      </div>

      {/* Persistent Top Pre-Configured Academic Context Filter Bar (Basic & Higher Ed Staff) */}
      {canCreateCourse &&
        staffAcademicOrg &&
        !isStaffAcademicSetupIncomplete && (
          <div className="mt-5">
            <AcademicContextSelectorBar
              mode="filter"
              sticky
              organization={staffAcademicOrg}
              basicConfig={
                staffAcademicOrg.orgType === "basic"
                  ? staffAcademicOrg.basicEducationConfig
                  : undefined
              }
              higherConfig={
                staffAcademicOrg.orgType === "higher"
                  ? staffAcademicOrg.higherEducationConfig
                  : undefined
              }
              basicSelection={academicBasicFilter}
              onBasicChange={setAcademicBasicFilter}
              higherSelection={academicHigherFilter}
              onHigherChange={setAcademicHigherFilter}
              canCreateCourse={canCreateCourse}
            />
          </div>
        )}

      {/* Toolbar: Search + Role-Based Filter Tabs */}
      <div className="mt-8 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your courses by title, topic, or organisation..."
            className="w-full rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 pl-10 pr-9 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 focus:border-[#0078d4] transition shadow-2xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white transition p-0.5 cursor-pointer"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 shadow-2xs">
          {roleFilterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-heading transition-all cursor-pointer ${
                filter === tab.id
                  ? tab.activeClass
                  : "text-slate-600 dark:text-slate-300 hover:text-[#0078d4] hover:bg-slate-100 dark:hover:bg-slate-700/50"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {(basicClassOptions.length > 0 || basicTermOptions.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {basicClassOptions.length > 0 && (
            <select
              value={basicClassFilter}
              onChange={(e) => setBasicClassFilter(e.target.value)}
              className="rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="">All Classes</option>
              {basicClassOptions.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          )}
          {basicTermOptions.length > 0 && (
            <select
              value={basicTermFilter}
              onChange={(e) => setBasicTermFilter(e.target.value)}
              className="rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="">All Terms</option>
              {basicTermOptions.map((term) => (
                <option key={term} value={term}>
                  {term}
                </option>
              ))}
            </select>
          )}
          {(basicClassFilter || basicTermFilter) && (
            <button
              type="button"
              onClick={() => {
                setBasicClassFilter("");
                setBasicTermFilter("");
              }}
              className="text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec] hover:underline px-2 py-1 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      )}

      {/* Course Grid */}
      {visibleItems.length === 0 ? (
        <div className="mt-8 text-center rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/40 py-16 px-6">
          <div className="w-16 h-16 rounded-2xl bg-[#d6e9f8]/60 dark:bg-[#0f2231] border border-[#0078d4]/20 flex items-center justify-center mx-auto text-[#0078d4] dark:text-[#04a4ec]">
            <BookOpen className="w-8 h-8" />
          </div>
          <h3 className="mt-4 text-xl font-bold font-heading text-slate-900 dark:text-white">
            {searchQuery ? `No courses matched "${searchQuery}"` : "No associated courses yet"}
          </h3>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto font-body">
            {searchQuery
              ? "Try clearing your search filter or switching tabs."
              : roleCategory === "managing"
                ? "Create your first course to manage cohorts, admissions, and sessions."
                : roleCategory === "instructor"
                  ? "Assigned or created courses will appear here."
                  : "Enrol in a course from the catalogue or accept an invitation to see your courses here."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Clear Search
              </button>
            )}
            {canCreateCourse && isStaffAcademicSetupIncomplete ? (
              <button
                type="button"
                onClick={() => setShowSetupGateModal(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs cursor-pointer"
              >
                Add Course
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <Link
                to={canCreateCourse ? "/upload-course" : "/explore"}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs"
              >
                {canCreateCourse ? "Add Course" : "Browse Courses"}
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {visibleItems.map(({ course, relationship, enrollment, invite }) => {
            const org = organizations.find(
              (o) => o.id === course.orgId || o.ownerId === course.orgId,
            );
            const isOpen = course.admissionStatus !== "closed";
            const approval = getCourseApprovalStatus(course);

            // Management / Instructor Card (Matches Dashboard Org & Instructor Cards)
            if (relationship === "managing" || relationship === "teaching") {
              return (
                <div
                  key={course.id}
                  className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 p-4 sm:p-6 rounded-2xl sm:rounded-3xl flex flex-col justify-between space-y-4 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <Link
                        to={`/course/${course.id}`}
                        className="font-bold text-slate-900 dark:text-white text-base sm:text-lg truncate hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition-colors"
                      >
                        {course.title}
                      </Link>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isCourseApproved(course) && (
                          <span
                            className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                              approval === "rejected"
                                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                            }`}
                          >
                            {approval === "rejected" ? "Declined" : "Pending Approval"}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                            isOpen
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                              : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"
                          }`}
                        >
                          {isOpen ? (
                            <>
                              <DoorOpen className="w-3 h-3 mr-1" /> Open
                            </>
                          ) : (
                            <>
                              <DoorClosed className="w-3 h-3 mr-1" /> Closed
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 flex flex-wrap items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#0078d4]" />
                      <span>{org?.name || "Institution"}</span>
                      <span>•</span>
                      <span>{course.modules.length} Modules</span>
                      <span>•</span>
                      <span className="tabular-nums">
                        {course.currency || "NGN"} {course.price.toLocaleString()}
                        {org?.orgType === "basic" && course.basicTuitionBilling
                          ? course.basicTuitionBilling === "per_session"
                            ? " / session"
                            : " / term"
                          : ""}
                      </span>
                    </p>

                    <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/80 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-2">
                      <span className="font-medium truncate">
                        {org?.orgType === "basic" &&
                        (course.basicClassName || course.basicTermName) ? (
                          <>
                            <strong className="text-indigo-600 dark:text-indigo-400">
                              {[
                                course.basicClassName,
                                course.basicArmName,
                                course.basicTermName,
                              ]
                                .filter(Boolean)
                                .join(" • ")}
                            </strong>
                            {course.activeSessionName
                              ? ` (${course.activeSessionName})`
                              : ""}
                          </>
                        ) : (
                          <>
                            Active Intake:{" "}
                            <strong className="text-indigo-600 dark:text-indigo-400">
                              {course.activeSessionName || "Current Session"}
                            </strong>
                          </>
                        )}
                      </span>
                      {relationship === "managing" &&
                        (currentUser?.role === "organization" || isSuperAdmin) && (
                          <button
                            type="button"
                            onClick={() => setSelectedCourseForSessions(course)}
                            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center shrink-0 ml-2 cursor-pointer"
                          >
                            <Settings2 className="w-3.5 h-3.5 mr-1" /> Sessions
                          </button>
                        )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-700/70 text-xs">
                    {relationship === "managing" &&
                    (currentUser?.role === "organization" || isSuperAdmin) ? (
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={async () => {
                            if (isOpen) {
                              await closeCourseAdmission(course.id);
                            } else {
                              await openCourseAdmission(course.id, course.activeSessionId);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg font-bold text-xs transition border cursor-pointer ${
                            isOpen
                              ? "bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800 hover:bg-red-100"
                              : "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                          }`}
                        >
                          {isOpen ? "Close Admission" : "Open Admission"}
                        </button>
                        {isCourseOwner(course) && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAlert({
                                isOpen: true,
                                title: "Delete Course?",
                                message: `Delete "${course.title}" permanently? This cannot be undone.`,
                                confirmText: "Yes, Delete Course",
                                type: "danger",
                                onConfirm: async () => {
                                  await deleteCourse(course.id);
                                },
                              })
                            }
                            className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-lg font-bold text-xs transition cursor-pointer"
                            title="Delete course permanently"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-medium italic">
                        {course.orgId ? "Managed by Organisation" : "Independent Course"}
                      </span>
                    )}

                    <Link
                      to={`/course/${course.id}`}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
                    >
                      View Classroom &rarr;
                    </Link>
                  </div>
                </div>
              );
            }

            // Student Card (Matches Dashboard Student Cards)
            const prog = userProgress.find(
              (p) => p.courseId === course.id && p.userId === currentUser?.id,
            );
            let totalTrackables = course.modules.length;
            let completedTrackables = (prog?.completedModuleIds || []).filter((id) =>
              course.modules.some((m) => m.id === id),
            ).length;

            course.modules.forEach((mod) => {
              const sectionItems = (mod.sections || []).flatMap(
                (sec) => sec.items || sec.lectures || [],
              );
              const allItems = sectionItems.length > 0 ? sectionItems : mod.items || [];
              if (allItems.length > 0) {
                totalTrackables += allItems.length;
                completedTrackables += (prog?.completedItemIds || []).filter((id) =>
                  allItems.some((i) => i.id === id),
                ).length;
              }
            });

            const percent = totalTrackables > 0 ? (completedTrackables / totalTrackables) * 100 : 0;
            const isWaived =
              Boolean(enrollment?.feeWaived) ||
              (isStudentMemberWaived(course.id) && enrollment?.paidViaBackpack !== true);

            return (
              <div
                key={course.id}
                className="bg-white dark:bg-slate-800/90 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-700 p-6 hover:border-indigo-400 transition flex flex-col justify-between space-y-4 shadow-xs"
              >
                <div className="space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <h3 className="font-bold text-lg text-slate-900 dark:text-white leading-snug">
                        <Link to={`/course/${course.id}`} className="hover:text-indigo-500 transition-colors">
                          {course.title}
                        </Link>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#0078d4]" />
                        <span>{org?.name || "Institution"}</span>
                        <span>•</span>
                        <span>{course.modules.length} Modules</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isWaived && (
                        <span className="px-2.5 py-1 bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-bold rounded-full border border-sky-500/20">
                          Waiver
                        </span>
                      )}
                      {relationship === "enrolled" && percent >= 100 && (
                        <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold rounded-full flex items-center border border-emerald-500/20">
                          <Award className="w-3.5 h-3.5 mr-1" /> Mastered
                        </span>
                      )}
                      {relationship === "pending_approval" && (
                        <span className="px-2.5 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold rounded-full flex items-center border border-amber-500/20">
                          <Clock className="w-3.5 h-3.5 mr-1" /> Under Review
                        </span>
                      )}
                      {relationship === "payment_due" && (
                        <span className="px-2.5 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold rounded-full border border-amber-500/20">
                          Tuition Due
                        </span>
                      )}
                      {relationship === "invited" && (
                        <span className="px-2.5 py-1 bg-purple-500/10 text-purple-600 dark:text-purple-400 text-xs font-bold rounded-full border border-purple-500/20">
                          Invited
                        </span>
                      )}
                    </div>
                  </div>

                  {relationship === "enrolled" && (
                    <div className="w-full bg-slate-100 dark:bg-slate-900 rounded-full h-2.5 border border-slate-200 dark:border-slate-700/50 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2.5 rounded-full transition-all duration-1000"
                        style={{ width: `${Math.min(percent, 100)}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
                  {relationship === "enrolled" ? (
                    <>
                      <span className="text-xs text-slate-600 dark:text-slate-300 font-bold">
                        {Math.min(percent, 100).toFixed(0)}% Complete
                      </span>
                      {percent < 100 ? (
                        <Link
                          to={`/course/${course.id}`}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center shadow-sm"
                        >
                          <PlayCircle className="w-4 h-4 mr-1.5" /> Resume Course
                        </Link>
                      ) : (
                        <Link
                          to={`/course/${course.id}`}
                          className="text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center hover:underline"
                        >
                          Review Materials <CheckCircle className="w-3.5 h-3.5 ml-1" />
                        </Link>
                      )}
                    </>
                  ) : relationship === "payment_due" && enrollment ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAlert({
                            isOpen: true,
                            title: "Cancel Course Application?",
                            message:
                              "Are you sure you want to cancel this application? Your submission will be withdrawn.",
                            confirmText: "Yes, Cancel Application",
                            type: "danger",
                            onConfirm: async () => {
                              await cancelEnrollmentRequest(enrollment.id);
                            },
                          })
                        }
                        className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-600 dark:text-slate-300 hover:text-red-600 rounded-xl text-xs font-bold transition flex items-center cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5 mr-1" /> Cancel Application
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentModalItem({ course, request: enrollment })}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center shadow-sm cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5 mr-1.5" /> Pay Tuition
                      </button>
                    </>
                  ) : relationship === "pending_approval" && enrollment ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAlert({
                            isOpen: true,
                            title: "Cancel Course Application?",
                            message:
                              "Are you sure you want to cancel this application? Your submission will be withdrawn.",
                            confirmText: "Yes, Cancel Application",
                            type: "danger",
                            onConfirm: async () => {
                              await cancelEnrollmentRequest(enrollment.id);
                            },
                          })
                        }
                        className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-slate-600 dark:text-slate-300 hover:text-red-600 rounded-xl text-xs font-bold transition flex items-center cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5 mr-1" /> Cancel Application
                      </button>
                      <Link
                        to={`/course/${course.id}`}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition"
                      >
                        View Course &rarr;
                      </Link>
                    </>
                  ) : relationship === "invited" && invite ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAlert({
                            isOpen: true,
                            title: "Decline Course Invitation?",
                            message: "Are you sure you want to decline this course invitation?",
                            confirmText: "Yes, Decline",
                            type: "danger",
                            onConfirm: async () => {
                              await deleteOrgMember(invite.id);
                            },
                          })
                        }
                        className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-600 dark:text-slate-300 hover:text-red-600 rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => setJoinModalItem({ course, invite })}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        Accept &amp; Join Course
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {paymentModalItem && (
        <CoursePaymentModal
          course={paymentModalItem.course}
          request={paymentModalItem.request}
          onClose={() => setPaymentModalItem(null)}
          onPaymentSuccess={async (paymentDetails) => {
            await updateEnrollmentRequest(
              paymentModalItem.request.id,
              undefined,
              "paid",
              undefined,
              {
                feeWaived: false,
                paidViaBackpack: true,
                paidAmount: paymentDetails?.paidAmount,
                paymentMethod:
                  paymentDetails?.paymentMethod || paymentModalItem.request.paymentMethod,
                paymentReference: paymentDetails?.paymentReference,
                paidAt: new Date().toISOString(),
              },
            );
            setPaymentModalItem(null);
          }}
        />
      )}

      {joinModalItem && (
        <CourseJoinModal
          course={joinModalItem.course}
          invite={joinModalItem.invite}
          onClose={() => setJoinModalItem(null)}
          onJoinSuccess={() => setJoinModalItem(null)}
        />
      )}

      {showSetupGateModal && (
        <AcademicSetupRequiredPrompt
          organization={staffAcademicOrg}
          orgTypeFallback={
            staffAcademicOrg?.orgType === "higher" ? "higher" : "basic"
          }
          variant="modal"
          onClose={() => setShowSetupGateModal(false)}
        />
      )}

      {selectedCourseForSessions && (
        <AdmissionSessionManagerModal
          course={selectedCourseForSessions}
          onClose={() => setSelectedCourseForSessions(null)}
        />
      )}

      {confirmAlert && (
        <CustomAlert
          isOpen={confirmAlert.isOpen}
          title={confirmAlert.title}
          message={confirmAlert.message}
          confirmText={confirmAlert.confirmText}
          type={confirmAlert.type}
          onConfirm={async () => {
            await confirmAlert.onConfirm();
            setConfirmAlert(null);
          }}
          onCancel={() => setConfirmAlert(null)}
        />
      )}

      <div className="mt-16">
        <Footer />
      </div>
    </div>
  );
};

export default MyCourses;
