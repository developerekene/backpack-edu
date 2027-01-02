/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../lib/firebase";
import { deactivateAndDeleteSubaccount } from "../lib/paystackGateway";
import { authFetch } from "../lib/authFetch";
import {
  collection,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  query,
  onSnapshot,
} from "firebase/firestore";
import { isSuperAdminUser } from "../lib/approval";
import {
  hasOrgAccreditationSubmission,
  hasOrgRegistrationSubmission,
  isOrgAccreditationVerified,
  isOrgRegistrationVerified,
} from "../lib/orgVerification";
import {
  computeEndTime24FromDuration,
  formatDurationHoursMinutes,
  formatTime12OrFallback,
} from "../lib/eventSchedule";
import {
  Assessment,
  Submission,
  ScheduleEvent,
  Organization,
  Course,
  EnrollmentRequest,
  UserProgress,
  AttendanceRecord,
  AttendanceEntry,
  Material,
  ChatMessage,
  OrgJoinRequest,
  OrgMember,
  AppNotification,
  AdmissionSession,
  ReapplicationRecord,
  DiscussionChannel,
  DiscussionMessage,
  DiscussionPoll,
  CoursePresence,
  DiscussionResource,
  CourseDonation,
  TeacherDutyRecord,
  TeacherDutyType,
  GateLogRecord,
  OfflineRosterStudent,
  SchoolOfflineMember,
  InstructorPayrollRecipient,
  PayrollSplitGroup,
  PayrollDisbursement,
  PayrollPayslip,
  AppEvent,
  User,
  Role,
  AbuseReport,
  AbuseReportStatus,
  CourseReview,
  ParentGuardianInfo,
} from "../types";
import { useAuth } from "./AuthContext";
import { sendPushNotification } from "../lib/pushNotifications";
import { generateId } from "../lib/id";
import { getLiveClassRoomName, getJitsiMeetingUrl, endLiveClassSessionApi, isEventLiveActive } from "../lib/liveClass";
import { markEntityReviewed } from "../lib/testimonials";

export interface AdmissionGateStatus {
  isVocational: boolean;
  isDonationFunded: boolean;
  tuitionCostPerStudent: number;
  totalDonations: number;
  maxAdmissibleStudents: number;
  currentlyAdmittedCount: number;
  remainingSpots: number;
  canAdmitMore: boolean;
  currency: string;
  nextSeatNeededAmount: number;
}

interface AppState {
  organizations: Organization[];
  courses: Course[];
  enrollmentRequests: EnrollmentRequest[];
  courseDonations: CourseDonation[];
  orgJoinRequests: OrgJoinRequest[];
  orgMembers: OrgMember[];
  userProgress: UserProgress[];
  materials: Material[];
  attendanceRecords: AttendanceRecord[];
  assessments: Assessment[];
  submissions: Submission[];
  scheduleEvents: ScheduleEvent[];
  setScheduleEvents: React.Dispatch<React.SetStateAction<ScheduleEvent[]>>;
  appEvents: AppEvent[];
  setAppEvents: React.Dispatch<React.SetStateAction<AppEvent[]>>;
  messages: ChatMessage[];
  discussionChannels: DiscussionChannel[];
  discussionMessages: DiscussionMessage[];
  discussionPolls: DiscussionPoll[];
  coursePresence: CoursePresence[];
  notifications: AppNotification[];
  isLoadingApp: boolean;

  addOrganization: (org: Organization) => Promise<void>;
  updateOrganization: (
    id: string,
    updates: Partial<Organization>,
  ) => Promise<void>;
  deleteOrganization: (id: string) => Promise<void>;
  addCourse: (course: Course) => Promise<void>;
  updateCourse: (courseId: string, updates: Partial<Course>) => Promise<void>;
  addCourseReview: (
    courseId: string,
    review: { rating: number; title: string; comment: string; verified?: boolean },
  ) => Promise<void>;
  deleteCourse: (courseId: string) => Promise<void>;
  approveCourse: (courseId: string) => Promise<void>;
  rejectCourse: (courseId: string, reason?: string) => Promise<void>;
  abuseReports: AbuseReport[];
  submitAbuseReport: (
    input: Omit<
      AbuseReport,
      "id" | "status" | "createdAt" | "updatedAt" | "reporterId" | "reporterName" | "reporterEmail" | "reporterRole"
    >,
  ) => Promise<AbuseReport>;
  updateAbuseReportStatus: (
    reportId: string,
    status: AbuseReportStatus,
    adminNote?: string,
  ) => Promise<void>;
  addCourseDonation: (donation: CourseDonation) => Promise<void>;
  getCourseAdmissionGate: (courseId: string) => AdmissionGateStatus;
  addEnrollmentRequest: (req: EnrollmentRequest) => Promise<void>;
  updateEnrollmentRequest: (
    id: string,
    status?: "approved" | "rejected" | "cancelled" | "pending",
    paymentStatus?: "unpaid" | "paid",
    rejectionReason?: string,
    extraUpdates?: Partial<EnrollmentRequest>,
  ) => Promise<void>;
  cancelEnrollmentRequest: (id: string) => Promise<void>;
  openCourseAdmission: (
    courseId: string,
    sessionId?: string,
    options?: {
      applicationDeadline?: string;
      admissionOpenDate?: string;
      startDate?: string;
      admissionPolicy?: "fixed_session" | "rolling";
    },
  ) => Promise<void>;
  closeCourseAdmission: (courseId: string) => Promise<void>;
  createCourseAdmissionSession: (
    courseId: string,
    sessionData: {
      name: string;
      admissionOpenDate?: string;
      startDate?: string;
      endDate?: string;
      applicationDeadline?: string;
      admissionPolicy?: "fixed_session" | "rolling";
      academicYear?: string;
      notes?: string;
      autoOpen?: boolean;
    },
  ) => Promise<void>;
  updateCourseAdmissionSession: (
    courseId: string,
    sessionId: string,
    updates: Partial<AdmissionSession>,
  ) => Promise<void>;
  addOrgJoinRequest: (req: OrgJoinRequest) => Promise<void>;
  updateOrgJoinRequest: (
    id: string,
    status: "approved" | "rejected",
  ) => Promise<void>;
  addOrgMember: (member: OrgMember) => Promise<void>;
  updateOrgMember: (id: string, updates: Partial<OrgMember>) => Promise<void>;
  deleteOrgMember: (id: string) => Promise<void>;
  updateProgress: (progress: UserProgress) => Promise<void>;
  addMaterial: (material: Material) => Promise<void>;
  updateMaterial: (id: string, updates: Partial<Material>) => Promise<void>;
  deleteMaterial: (id: string) => Promise<void>;
  addAttendanceRecord: (record: AttendanceRecord) => Promise<void>;
  updateAttendanceRecord: (
    id: string,
    updates: Partial<AttendanceRecord>,
  ) => Promise<void>;
  deleteAttendanceRecord: (id: string) => Promise<void>;
  recordLiveOnlineEngagement: (params: {
    courseId: string;
    eventId?: string;
    orgId?: string;
    hostUid?: string;
    roomName?: string;
    courseTitle?: string;
    sessionTitle?: string;
    userId: string;
    userName: string;
    userEmail?: string;
    role: "student" | "instructor";
    participantRoleLabel?: string;
    durationMinutes: number;
    checkInTime?: string;
    checkOutTime?: string;
    location?: string;
    isLeaving?: boolean;
    endClass?: boolean;
  }) => Promise<void>;
  gateLogs: GateLogRecord[];
  gateClockIn: (params: {
    orgId: string;
    personId: string;
    personName: string;
    personEmail?: string;
    personRole: "teacher" | "student";
    personType?: "online" | "offline";
    location?: string;
    note?: string;
  }) => Promise<GateLogRecord>;
  gateClockOut: (params: {
    orgId: string;
    personId: string;
    personName?: string;
    location?: string;
    note?: string;
  }) => Promise<GateLogRecord | null>;
  deleteGateLog: (id: string) => Promise<void>;
  offlineRosterStudents: OfflineRosterStudent[];
  addOfflineRosterStudent: (student: Omit<OfflineRosterStudent, "id" | "addedAt" | "studentType">) => Promise<OfflineRosterStudent>;
  addOfflineRosterStudentsBatch: (students: Array<Omit<OfflineRosterStudent, "id" | "addedAt" | "studentType">>) => Promise<OfflineRosterStudent[]>;
  removeOfflineRosterStudent: (id: string) => Promise<void>;
  schoolOfflineMembers: SchoolOfflineMember[];
  addSchoolOfflineMember: (member: Omit<SchoolOfflineMember, "id" | "addedAt">) => Promise<SchoolOfflineMember>;
  addSchoolOfflineMembersBatch: (members: Array<Omit<SchoolOfflineMember, "id" | "addedAt">>) => Promise<SchoolOfflineMember[]>;
  removeSchoolOfflineMember: (id: string) => Promise<void>;
  teacherDutyRecords: TeacherDutyRecord[];
  addTeacherDutyRecord: (record: TeacherDutyRecord) => Promise<void>;
  updateTeacherDutyRecord: (
    id: string,
    updates: Partial<TeacherDutyRecord>,
  ) => Promise<void>;
  checkInTeacherDuty: (params: {
    teacherId: string;
    teacherName: string;
    teacherEmail?: string;
    orgId: string;
    mode: "physical" | "online" | "hybrid";
    location?: string;
    dutyType: TeacherDutyType;
    workNotes?: string;
    courseId?: string;
    courseTitle?: string;
  }) => Promise<TeacherDutyRecord>;
  checkOutTeacherDuty: (dutyId: string, workNotes?: string) => Promise<void>;
  sendMessage: (msg: ChatMessage) => Promise<void>;
  addDiscussionChannel: (channel: DiscussionChannel) => Promise<void>;
  addDiscussionMessage: (message: DiscussionMessage) => Promise<void>;
  toggleMessageReaction: (
    messageId: string,
    emoji: string,
    userId: string,
  ) => Promise<void>;
  setMessageVerified: (messageId: string, verified: boolean) => Promise<void>;
  refreshData: () => Promise<User[] | void>;
  addPoll: (poll: DiscussionPoll) => Promise<void>;
  voteOnPoll: (
    pollId: string,
    optionId: string,
    userId: string,
  ) => Promise<void>;
  pingPresence: (
    courseId: string,
    userId: string,
    userName: string,
    role?: "instructor" | "ta" | "student",
  ) => Promise<void>;
  toggleChannelSubscription: (
    channelId: string,
    userId: string,
  ) => Promise<void>;
  addChannelResource: (
    channelId: string,
    resource: DiscussionResource,
  ) => Promise<void>;
  togglePinMessage: (messageId: string, pinned: boolean) => Promise<void>;

  addAssessment: (assessment: Assessment) => Promise<void>;
  addSubmission: (submission: Submission) => Promise<void>;
  updateSubmissionScore: (
    id: string,
    score: number,
    feedback: string,
  ) => Promise<void>;
  addScheduleEvent: (event: ScheduleEvent) => Promise<void>;
  updateScheduleEvent: (
    id: string,
    updates: Partial<ScheduleEvent>,
  ) => Promise<void>;
  deleteScheduleEvent: (id: string) => Promise<void>;
  endLiveClassSession: (courseId: string, eventId?: string) => Promise<void>;
  addNotification: (
    notification: Omit<AppNotification, "id" | "createdAt" | "read">,
  ) => void;
  markNotificationRead: (id: string) => void | Promise<void>;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  deleteNotification: (id: string) => Promise<void>;

  allUsers: User[];
  allPlatformUsers: User[];
  fetchAllUsersFromBackend: () => Promise<User[]>;
  suspendUser: (userId: string, reason?: string) => Promise<void>;
  reactivateUser: (userId: string) => Promise<void>;
  verifyOrganizationKyc: (
    userId: string,
    verified: boolean,
    kycType?: "registration" | "accreditation",
  ) => Promise<void>;
  deleteUserAccount: (userId: string) => Promise<void>;
  notifySuperAdmins: (
    notif: Omit<AppNotification, "id" | "createdAt" | "read">,
  ) => Promise<void>;
  submitSuspensionQuery: (message: string) => Promise<void>;
  requestAccountUnsuspension: (note?: string) => Promise<void>;
  replyToSuspensionQuery: (
    targetUserId: string,
    replyMessage: string,
    originalNotifId?: string,
  ) => Promise<void>;
  sendDirectNotification: (
    targetUserId: string | "all",
    title: string,
    message: string,
    type?: "live_class" | "enrollment" | "grade" | "material" | "info",
    linkUrl?: string,
    extraMeta?: Partial<AppNotification>,
  ) => Promise<void>;

  payrollRecipients: InstructorPayrollRecipient[];
  payrollSplitGroups: PayrollSplitGroup[];
  payrollDisbursements: PayrollDisbursement[];
  payrollPayslips: PayrollPayslip[];
  savePayrollRecipient: (recipient: InstructorPayrollRecipient) => Promise<void>;
  removePayrollRecipient: (id: string) => Promise<void>;
  savePayrollSplitGroup: (group: PayrollSplitGroup) => Promise<void>;
  deletePayrollSplitGroup: (id: string) => Promise<void>;
  recordPayrollDisbursement: (disbursement: PayrollDisbursement) => Promise<void>;
  savePayrollPayslips: (orgId: string, payslips: PayrollPayslip[]) => Promise<void>;
  deletePaystackSubaccount: (
    subaccountCode: string,
    targetUserId?: string,
  ) => Promise<{
    deactivatedRemotely: boolean;
    updatedSplitsCount: number;
    message: string;
  }>;
}

const AppContext = createContext<AppState | undefined>(undefined);

const sanitizeForFirestore = <T,>(obj: T): T => {
  if (obj === undefined) return obj;
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const cleaned = {} as Record<string, unknown>;
  const record = obj as Record<string, unknown>;
  for (const key in record) {
    if (record[key] !== undefined) {
      cleaned[key] = sanitizeForFirestore(record[key]);
    }
  }
  return cleaned as T;
};

// Helper function to extract user data whether stored as an object or legacy array
const getUserData = (
  data: Record<string, unknown> | undefined,
): Record<string, unknown> => {
  if (!data) return {};
  if (Array.isArray(data.user)) {
    return (data.user[0] as Record<string, unknown>) || {};
  }
  return (data.user as Record<string, unknown>) || {};
};

const loadCache = <T,>(key: string, fallback: T): T => {
  try {
    const cached = localStorage.getItem(`bp_cache_${key}`);
    return cached ? JSON.parse(cached) : fallback;
  } catch {
    return fallback;
  }
};

export const AppProvider = ({ children }: { children: ReactNode }) => {
  const { currentUser } = useAuth();
  const currentUserIdRef = useRef<string | undefined>(currentUser?.id);
  useEffect(() => {
    currentUserIdRef.current = currentUser?.id;
  }, [currentUser?.id]);
  const hasRealtimeCollectionSyncRef = useRef(false);
  const lastCollectionReadAtRef = useRef(0);
  const inFlightCollectionLoadRef = useRef<Promise<User[]> | null>(null);
  const allPlatformUsersRef = useRef<User[]>(loadCache("allPlatformUsers", []));
  const lastPresencePingAtRef = useRef<Map<string, number>>(new Map());

  const [isLoadingApp, setIsLoadingApp] = useState(true);
  const [organizations, setOrganizations] = useState<Organization[]>(() =>
    loadCache("organizations", []),
  );
  const [courses, setCourses] = useState<Course[]>(() =>
    loadCache("courses", []),
  );
  const [appEvents, setAppEvents] = useState<AppEvent[]>(() =>
    loadCache("events", []),
  );
  const [enrollmentRequests, setEnrollmentRequests] = useState<
    EnrollmentRequest[]
  >(() => loadCache("enrollmentRequests", []));
  const [courseDonations, setCourseDonations] = useState<CourseDonation[]>(() =>
    loadCache("courseDonations", []),
  );
  const [orgJoinRequests, setOrgJoinRequests] = useState<OrgJoinRequest[]>(() =>
    loadCache("orgJoinRequests", []),
  );
  const [orgMembers, setOrgMembers] = useState<OrgMember[]>(() =>
    loadCache("course.orgMembers", []),
  );
  const [userProgress, setUserProgress] = useState<UserProgress[]>(() =>
    loadCache("course.userProgress", []),
  );
  const [materials, setMaterials] = useState<Material[]>(() =>
    loadCache("course.materials", []),
  );
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >(() => loadCache("course.attendance", []));
  const attendanceRecordsRef = useRef<AttendanceRecord[]>(attendanceRecords);
  useEffect(() => {
    attendanceRecordsRef.current = attendanceRecords;
  }, [attendanceRecords]);
  const [gateLogs, setGateLogs] = useState<GateLogRecord[]>(() =>
    loadCache("school.gateLogs", []),
  );
  const [offlineRosterStudents, setOfflineRosterStudents] = useState<
    OfflineRosterStudent[]
  >(() => loadCache("course.offlineRosterStudents", []));
  const [schoolOfflineMembers, setSchoolOfflineMembers] = useState<
    SchoolOfflineMember[]
  >(() => loadCache("school.offlineMembers", []));
  const [teacherDutyRecords, setTeacherDutyRecords] = useState<
    TeacherDutyRecord[]
  >(() => loadCache("teacher.duty", []));
  const [assessments, setAssessments] = useState<Assessment[]>(() =>
    loadCache("course.assessments", []),
  );
  const [submissions, setSubmissions] = useState<Submission[]>(() =>
    loadCache("course.submissions", []),
  );
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>(() => {
    const raw = loadCache<ScheduleEvent[]>("course.scheduleEvents", []);
    if (!Array.isArray(raw)) return [];
    return raw.map((e) => {
      if (!e) return e;
      if (!isEventLiveActive(e)) {
        return { ...e, isActive: false };
      }
      return e;
    });
  });
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadCache("course.messages", []),
  );
  const [discussionChannels, setDiscussionChannels] = useState<
    DiscussionChannel[]
  >(() => loadCache("course.discussionChannels", []));
  const [discussionMessages, setDiscussionMessages] = useState<
    DiscussionMessage[]
  >(() => loadCache("course.discussionMessages", []));
  const [discussionPolls, setDiscussionPolls] = useState<DiscussionPoll[]>(() =>
    loadCache("course.discussionPolls", []),
  );
  const [coursePresence, setCoursePresence] = useState<CoursePresence[]>(() =>
    loadCache("course.coursePresence", []),
  );

  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    loadCache("notifications", []),
  );
  const knownNotifIdsRef = useRef<Set<string>>(new Set());
  const hasSeededNotifIdsRef = useRef<boolean>(false);
  const [allUsers, setAllUsers] = useState<User[]>(() =>
    loadCache("allUsers", []),
  );
  const [allPlatformUsers, setAllPlatformUsers] = useState<User[]>(() =>
    loadCache("allPlatformUsers", []),
  );
  const [payrollRecipients, setPayrollRecipients] = useState<
    InstructorPayrollRecipient[]
  >(() => loadCache("school.instructorPayrollRecipients", []));
  const [payrollSplitGroups, setPayrollSplitGroups] = useState<
    PayrollSplitGroup[]
  >(() => loadCache("school.payrollSplitGroups", []));
  const [payrollDisbursements, setPayrollDisbursements] = useState<
    PayrollDisbursement[]
  >(() => loadCache("school.payrollDisbursements", []));
  const [payrollPayslips, setPayrollPayslips] = useState<PayrollPayslip[]>(() =>
    loadCache("school.payrollPayslips", []),
  );
  const [abuseReports, setAbuseReports] = useState<AbuseReport[]>(() =>
    loadCache("abuseReports", []),
  );
  // In-memory document cache kept incrementally warm from onSnapshot docChanges()
  // so helper sweeps avoid redundant full-collection Firestore reads.
  const backpackDocCacheRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const snapshotDebounceRef = useRef<number | null>(null);

  // Helper to update personalInformation within the user object of a backpack document
  const updateBackpackPersonalInfo = async (
    userId: string,
    updates: Record<string, unknown>,
  ) => {
    if (!userId || isFirestoreQuotaCooldownActive()) return;
    const docRef = doc(db, "backpack", userId);
    try {
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        const userObj = getUserData(data);
        const personalInfo =
          (userObj.personalInformation as Record<string, unknown>) || {};

        const updatedPersonalInfo: Record<string, unknown> = {
          ...personalInfo,
          ...sanitizeForFirestore(updates),
        };
        Object.entries(updates).forEach(([k, v]) => {
          if (v === null) {
            delete updatedPersonalInfo[k];
          }
        });

        if (
          JSON.stringify(updatedPersonalInfo) === JSON.stringify(personalInfo)
        ) {
          return;
        }

        await updateDoc(docRef, {
          "user.personalInformation": updatedPersonalInfo,
        });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        triggerFirestoreQuotaCooldown();
        warnFirestoreQuotaOnce(`backpack/${userId}.personalInformation`);
        return;
      }
      console.error(
        `updateBackpackPersonalInfo for user ${userId} failed:`,
        err,
      );
    }
  };

  // Helper to update arrays within the user object of a backpack document
  const updateBackpackUserField = async <T extends { id?: string }>(
    userId: string,
    field: string,
    updateFn: (currentList: T[]) => T[],
  ) => {
    if (!userId || isFirestoreQuotaCooldownActive()) return;
    const docRef = doc(db, "backpack", userId);
    try {
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        const userObj = getUserData(data);

        // Correctly resolve nested fields (e.g. 'course.courses', 'teacher.duty', 'school.gateLogs')
        let currentList: T[] = [];
        const fieldParts = field.split(".");
        if (fieldParts.length === 2) {
          const parentObj = (userObj[fieldParts[0]] as Record<string, any>) || {};
          if (Array.isArray(parentObj[fieldParts[1]])) {
            currentList = parentObj[fieldParts[1]] as T[];
          }
        } else {
          if (Array.isArray(userObj[field])) {
            currentList = userObj[field] as T[];
          }
        }

        const updatedList = updateFn(currentList);
        if (JSON.stringify(updatedList) === JSON.stringify(currentList)) {
          return;
        }

        // Use Firestore dot notation to natively update the nested field without overwriting other map fields
        await updateDoc(docRef, { [`user.${field}`]: updatedList });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        triggerFirestoreQuotaCooldown();
        warnFirestoreQuotaOnce(`backpack/${userId}.${field}`);
        return;
      }
      console.error(`Error updating ${field} in backpack/${userId}:`, err);
    }
  };

  // Sweep & remove an item by ID across current user doc and any other backpack doc containing it
  const removeItemFromAllBackpackField = async <T extends { id?: string }>(
    field: string,
    itemId: string,
  ) => {
    const updatedUids = new Set<string>();
    const targetUid = currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<T>(targetUid, field, (list) =>
        list.filter((item) => item.id !== itemId),
      );
      updatedUids.add(targetUid);
    }
    if (isFirestoreQuotaCooldownActive()) return;
    try {
      const fieldParts = field.split(".");
      const cachedEntries: Array<{ id: string; data: Record<string, unknown> }> =
        backpackDocCacheRef.current.size > 0
          ? Array.from(backpackDocCacheRef.current.entries()).map(([id, data]) => ({ id, data }))
          : (await getDocs(collection(db, "backpack"))).docs.map((d) => ({
              id: d.id,
              data: d.data() as Record<string, unknown>,
            }));
      for (const entry of cachedEntries) {
        if (updatedUids.has(entry.id)) continue;
        const userObj = getUserData(entry.data);
        let list: T[] = [];
        if (fieldParts.length === 2) {
          const parentObj = (userObj[fieldParts[0]] as Record<string, any>) || {};
          if (Array.isArray(parentObj[fieldParts[1]])) {
            list = parentObj[fieldParts[1]] as T[];
          }
        } else if (Array.isArray(userObj[field])) {
          list = userObj[field] as T[];
        }
        if (list.some((item) => item.id === itemId)) {
          await updateBackpackUserField<T>(entry.id, field, (cur) =>
            cur.filter((item) => item.id !== itemId),
          );
        }
      }
    } catch (err) {
      console.warn(`Global delete sweep notice for ${field}/${itemId}:`, err);
    }
  };

  const addNotification = (
    notifData: Omit<AppNotification, "id" | "createdAt" | "read">,
  ) => {
    const newNotif: AppNotification = {
      ...notifData,
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      createdAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      read: false,
    };

    const targetUid = notifData.userId || currentUser?.id;
    if (targetUid) {
      updateBackpackUserField<AppNotification>(
        targetUid,
        "notifications",
        (list) => [newNotif, ...list],
      ).catch(console.error);
    }

    if (!notifData.userId || notifData.userId === currentUser?.id) {
      setNotifications((prev) => [newNotif, ...prev]);
      // Send push notification if granted
      sendPushNotification(newNotif.title, {
        body: newNotif.message,
        linkUrl: newNotif.linkUrl,
      });
    }
  };

  const markNotificationRead = async (id: string) => {
    if (currentUser?.id) {
      await updateBackpackUserField<AppNotification>(
        currentUser.id,
        "notifications",
        (list) => list.map((n) => (n.id === id ? { ...n, read: true } : n)),
      ).catch(console.error);
    }
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
    );
  };

  const deleteNotification = async (id: string) => {
    if (currentUser?.id) {
      await updateBackpackUserField<AppNotification>(
        currentUser.id,
        "notifications",
        (list) => list.filter((n) => n.id !== id),
      ).catch(console.error);
    }
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const markAllNotificationsRead = () => {
    if (currentUser?.id) {
      updateBackpackUserField<AppNotification>(
        currentUser.id,
        "notifications",
        (list) => list.map((n) => ({ ...n, read: true })),
      ).catch(console.error);
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const clearNotifications = () => {
    if (currentUser?.id) {
      updateBackpackUserField<AppNotification>(
        currentUser.id,
        "notifications",
        () => [],
      ).catch(console.error);
    }
    setNotifications([]);
  };

  // Fetch all global data and user-specific data from backpack documents
  const loadAllBackpackData = useCallback(async (providedSnap?: any): Promise<User[]> => {
    if (!providedSnap) {
      if (isFirestoreQuotaCooldownActive()) {
        setIsLoadingApp(false);
        return allPlatformUsersRef.current;
      }
      if (
        hasRealtimeCollectionSyncRef.current &&
        Date.now() - lastCollectionReadAtRef.current < 30_000
      ) {
        setIsLoadingApp(false);
        return allPlatformUsersRef.current;
      }
      if (inFlightCollectionLoadRef.current) {
        return inFlightCollectionLoadRef.current;
      }
    }

    const executeLoad = async (): Promise<User[]> => {
      try {
        const backpackSnap =
          providedSnap || (await getDocs(collection(db, "backpack")));
        lastCollectionReadAtRef.current = Date.now();

      const allUsersList: User[] = [];
      const allPlatformUsersList: User[] = [];
      const allOrganizations: Organization[] = [];
      const allCourses: Course[] = [];
      const allEnrollmentRequests: EnrollmentRequest[] = [];
      const allOrgJoinRequests: OrgJoinRequest[] = [];
      const allOrgMembers: OrgMember[] = [];
      const allUserProgress: UserProgress[] = [];
      const allMaterials: Material[] = [];
      const allAttendance: AttendanceRecord[] = [];
      const allOfflineStudents: OfflineRosterStudent[] = [];
      const allSchoolOfflineMembers: SchoolOfflineMember[] = [];
      const allGateLogs: GateLogRecord[] = [];
      const allTeacherDuties: TeacherDutyRecord[] = [];
      const allAssessments: Assessment[] = [];
      const allSubmissions: Submission[] = [];
      const allEvents: ScheduleEvent[] = [];
      const allAppEvents: AppEvent[] = [];
      const allMessages: ChatMessage[] = [];
      const allDonationsFromBackpack: CourseDonation[] = [];
      const allPayrollRecipients: InstructorPayrollRecipient[] = [];
      const allPayrollSplitGroups: PayrollSplitGroup[] = [];
      const allPayrollDisbursements: PayrollDisbursement[] = [];
      const allPayrollPayslips: PayrollPayslip[] = [];
      const allAbuseReports: AbuseReport[] = [];

      backpackSnap.docs.forEach((docSnap: any) => {
        const data = docSnap.data();
        backpackDocCacheRef.current.set(docSnap.id, data as Record<string, unknown>);
        const userObj = getUserData(data);

        const personalInfo =
          (userObj.personalInformation as Record<string, unknown>) || {};
        const uEmail = (personalInfo.email as string) || "";
        const isSuperAdminEmail = uEmail.toLowerCase() === "ekenehq@gmail.com";

        const rawRole = String(
          personalInfo.role || userObj.role || "student",
        )
          .toLowerCase()
          .trim() as Role;

        const isSuperAdminAccount =
          isSuperAdminEmail || rawRole === "super_admin";

        const hasAccountIdentity = Boolean(
          personalInfo.email ||
            personalInfo.fullname ||
            personalInfo.name ||
            personalInfo.role ||
            userObj.role ||
            personalInfo.orgType,
        );

        const isRecordDeleted = personalInfo.isDeleted === true;

        if (!isRecordDeleted && hasAccountIdentity) {
          const mappedUser: User = {
            id: (personalInfo.id as string) || docSnap.id,
            name:
              (personalInfo.fullname as string) ||
              (personalInfo.name as string) ||
              (uEmail ? uEmail.split("@")[0] : "") ||
              `Account (${docSnap.id.slice(0, 6)})`,
            email: uEmail,
            role: isSuperAdminAccount ? "super_admin" : rawRole || "student",
            orgId: personalInfo.orgId as string | undefined,
            createdAt:
              (personalInfo.createdAt as string) || new Date().toISOString(),
            headline: personalInfo.headline as string | undefined,
            bio: personalInfo.bio as string | undefined,
            cvUrl: personalInfo.cvUrl as string | undefined,
            kycVerified: (personalInfo.kycVerified as boolean) ?? false,
            registrationVerified:
              typeof personalInfo.registrationVerified === "boolean"
                ? personalInfo.registrationVerified
                : undefined,
            accreditationVerified:
              typeof personalInfo.accreditationVerified === "boolean"
                ? personalInfo.accreditationVerified
                : undefined,
            kycDocumentUrl: personalInfo.kycDocumentUrl as string | undefined,
            userDocuments: personalInfo.userDocuments as User["userDocuments"],
            parentGuardian: personalInfo.parentGuardian as ParentGuardianInfo | undefined,
            paystackSubaccount:
              personalInfo.paystackSubaccount as User["paystackSubaccount"],
            isSuspended: (personalInfo.isSuspended as boolean) ?? false,
            suspendedAt: personalInfo.suspendedAt as string | undefined,
            suspendedReason: personalInfo.suspendedReason as string | undefined,
            description: personalInfo.description as string | undefined,
            address: personalInfo.address as string | undefined,
            location: personalInfo.location as string | undefined,
            country: personalInfo.country as string | undefined,
            baseCurrency: personalInfo.baseCurrency as string | undefined,
            orgType: personalInfo.orgType as any,
            institutionPhase: personalInfo.institutionPhase as string | undefined,
            basicEducationConfig: personalInfo.basicEducationConfig as User["basicEducationConfig"],
            higherEducationConfig: personalInfo.higherEducationConfig as User["higherEducationConfig"],
            academicSetupCompleted:
              typeof personalInfo.academicSetupCompleted === "boolean"
                ? personalInfo.academicSetupCompleted
                : undefined,
            academicSetupCompletedAt: personalInfo.academicSetupCompletedAt as string | undefined,
            academicSetupSkippedAt: personalInfo.academicSetupSkippedAt as string | undefined,
            registrationId: personalInfo.registrationId as string | undefined,
            isAccredited: personalInfo.isAccredited as boolean | undefined,
            accreditingBody: personalInfo.accreditingBody as string | undefined,
            accreditationStatus: personalInfo.accreditationStatus as any,
            accreditationDocUrl: personalInfo.accreditationDocUrl as
              | string
              | undefined,
            ownerId: personalInfo.ownerId as string | undefined,
            logoUrl: personalInfo.logoUrl as string | undefined,
            motto: personalInfo.motto as string | undefined,
            phone: personalInfo.phone as string | undefined,
            website: personalInfo.website as string | undefined,
            themeColor: personalInfo.themeColor as string | undefined,
            academicHighlights: personalInfo.academicHighlights as
              | string[]
              | undefined,
            isDeleted: (personalInfo.isDeleted as boolean) ?? false,
          };

          allPlatformUsersList.push(mappedUser);
          // Never expose Super Admin in application directories/pickers
          if (!isSuperAdminAccount) {
            allUsersList.push(mappedUser);
          }
        }
        if (
          !isRecordDeleted &&
          (personalInfo.role === "organization" ||
            personalInfo.orgType ||
            personalInfo.registrationId ||
            personalInfo.accreditationStatus ||
            personalInfo.isAccredited)
        ) {
          allOrganizations.push({
            id: (personalInfo.id as string) || docSnap.id,
            name:
              (personalInfo.fullname as string) ||
              (personalInfo.name as string) ||
              "Unnamed Organization",
            description: (personalInfo.description as string) || "",
            logoUrl: personalInfo.logoUrl as string | undefined,
            ownerId: (personalInfo.ownerId as string) || docSnap.id,
            baseCurrency: (personalInfo.baseCurrency as string) || "USD",
            location: personalInfo.location as string | undefined,
            country: personalInfo.country as string | undefined,
            orgType:
              (personalInfo.orgType as "basic" | "higher" | "vocational") ||
              "basic",
            institutionPhase: personalInfo.institutionPhase as string | undefined,
            basicEducationConfig: personalInfo.basicEducationConfig as Organization["basicEducationConfig"],
            higherEducationConfig: personalInfo.higherEducationConfig as Organization["higherEducationConfig"],
            academicSetupCompleted:
              typeof personalInfo.academicSetupCompleted === "boolean"
                ? personalInfo.academicSetupCompleted
                : undefined,
            academicSetupCompletedAt: personalInfo.academicSetupCompletedAt as string | undefined,
            academicSetupSkippedAt: personalInfo.academicSetupSkippedAt as string | undefined,
            kycVerified: (personalInfo.kycVerified as boolean) ?? false,
            registrationVerified:
              typeof personalInfo.registrationVerified === "boolean"
                ? personalInfo.registrationVerified
                : undefined,
            accreditationVerified:
              typeof personalInfo.accreditationVerified === "boolean"
                ? personalInfo.accreditationVerified
                : undefined,
            kycDocumentUrl: personalInfo.kycDocumentUrl as string | undefined,
            address: personalInfo.address as string | undefined,
            registrationId: personalInfo.registrationId as string | undefined,
            isAccredited: (personalInfo.isAccredited as boolean) ?? false,
            accreditingBody: personalInfo.accreditingBody as string | undefined,
            accreditationStatus:
              (personalInfo.accreditationStatus as
                | "accredited"
                | "pending"
                | "unaccredited") ||
              (personalInfo.isAccredited ? "pending" : "unaccredited"),
            accreditationDocUrl: personalInfo.accreditationDocUrl as
              | string
              | undefined,
            motto: personalInfo.motto as string | undefined,
            phone: personalInfo.phone as string | undefined,
            website: personalInfo.website as string | undefined,
            themeColor: personalInfo.themeColor as string | undefined,
            academicHighlights: personalInfo.academicHighlights as
              | string[]
              | undefined,
            isDeleted: (personalInfo.isDeleted as boolean) ?? false,
            paystackSubaccount:
              personalInfo.paystackSubaccount as Organization["paystackSubaccount"],
            domain: personalInfo.domain as string | undefined,
            isDomainVerified: (personalInfo.isDomainVerified as boolean) ?? false,
            domainVerificationToken: personalInfo.domainVerificationToken as
              | string
              | undefined,
            domainVerificationMethod: personalInfo.domainVerificationMethod as
              | "dns"
              | "html"
              | "meta"
              | undefined,
            admins: Array.isArray(personalInfo.admins)
              ? (personalInfo.admins as Organization["admins"])
              : undefined,
            adminUserIds: Array.isArray(personalInfo.adminUserIds)
              ? (personalInfo.adminUserIds as string[])
              : undefined,
          });
        }

        // Extract nested arrays
        if (Array.isArray(userObj.enrollmentRequests)) {
          allEnrollmentRequests.push(
            ...(userObj.enrollmentRequests as EnrollmentRequest[]),
          );
        }
        if (Array.isArray(userObj.orgJoinRequests)) {
          allOrgJoinRequests.push(
            ...(userObj.orgJoinRequests as OrgJoinRequest[]),
          );
        }
        if (Array.isArray(userObj.courseDonations)) {
          allDonationsFromBackpack.push(
            ...(userObj.courseDonations as CourseDonation[]),
          );
        }
        if (Array.isArray(userObj.abuseReports)) {
          allAbuseReports.push(
            ...(userObj.abuseReports as AbuseReport[]),
          );
        }

        const courseObj = userObj.course as Record<string, unknown> | undefined;
        if (courseObj) {
          if (Array.isArray(courseObj.courses))
            allCourses.push(...(courseObj.courses as Course[]));
          if (Array.isArray(courseObj.orgMembers))
            allOrgMembers.push(...(courseObj.orgMembers as OrgMember[]));
          if (Array.isArray(courseObj.userProgress))
            allUserProgress.push(...(courseObj.userProgress as UserProgress[]));
          if (Array.isArray(courseObj.materials))
            allMaterials.push(...(courseObj.materials as Material[]));
          if (Array.isArray(courseObj.attendance))
            allAttendance.push(
              ...(courseObj.attendance as AttendanceRecord[]).map((rec) => ({
                ...rec,
                storageUid: rec.storageUid || docSnap.id,
              })),
            );
          if (Array.isArray(courseObj.offlineRosterStudents))
            allOfflineStudents.push(
              ...(courseObj.offlineRosterStudents as OfflineRosterStudent[]),
            );
          if (Array.isArray(courseObj.assessments))
            allAssessments.push(...(courseObj.assessments as Assessment[]));
          if (Array.isArray(courseObj.submissions))
            allSubmissions.push(...(courseObj.submissions as Submission[]));
          if (Array.isArray(courseObj.scheduleEvents))
            allEvents.push(...(courseObj.scheduleEvents as ScheduleEvent[]));
          if (Array.isArray(courseObj.events)) {
            allAppEvents.push(
              ...(courseObj.events as AppEvent[])
                .filter((evt) => evt && typeof evt.id === "string" && !evt.id.startsWith("evt_seed_"))
                .map((evt) => ({
                  ...evt,
                  storageUid: evt.storageUid || docSnap.id,
                })),
            );
          }
          if (Array.isArray(courseObj.messages))
            allMessages.push(...(courseObj.messages as ChatMessage[]));
        }

        const schoolObj = userObj.school as Record<string, unknown> | undefined;
        if (schoolObj && Array.isArray(schoolObj.gateLogs)) {
          allGateLogs.push(...(schoolObj.gateLogs as GateLogRecord[]));
        }
        if (schoolObj && Array.isArray(schoolObj.offlineMembers)) {
          allSchoolOfflineMembers.push(...(schoolObj.offlineMembers as SchoolOfflineMember[]));
        }
        if (schoolObj && Array.isArray(schoolObj.instructorPayrollRecipients)) {
          allPayrollRecipients.push(
            ...(schoolObj.instructorPayrollRecipients as InstructorPayrollRecipient[]),
          );
        }
        if (schoolObj && Array.isArray(schoolObj.payrollSplitGroups)) {
          allPayrollSplitGroups.push(
            ...(schoolObj.payrollSplitGroups as PayrollSplitGroup[]),
          );
        }
        if (schoolObj && Array.isArray(schoolObj.payrollDisbursements)) {
          allPayrollDisbursements.push(
            ...(schoolObj.payrollDisbursements as PayrollDisbursement[]),
          );
        }
        if (schoolObj && Array.isArray(schoolObj.payrollPayslips)) {
          allPayrollPayslips.push(
            ...(schoolObj.payrollPayslips as PayrollPayslip[]),
          );
        }

        const teacherObj = userObj.teacher as Record<string, unknown> | undefined;
        if (teacherObj && Array.isArray(teacherObj.duty)) {
          allTeacherDuties.push(...(teacherObj.duty as TeacherDutyRecord[]));
        }

        if (docSnap.id === currentUserIdRef.current) {
          if (Array.isArray(userObj.notifications)) {
            const incomingNotifs = userObj.notifications as AppNotification[];
            if (hasSeededNotifIdsRef.current) {
              for (const notif of incomingNotifs) {
                if (notif?.id && !knownNotifIdsRef.current.has(notif.id)) {
                  knownNotifIdsRef.current.add(notif.id);
                  if (!notif.read) {
                    sendPushNotification(notif.title, {
                      body: notif.message,
                      linkUrl: notif.linkUrl,
                      tag: notif.id,
                    });
                  }
                }
              }
            } else {
              incomingNotifs.forEach((n) => {
                if (n?.id) knownNotifIdsRef.current.add(n.id);
              });
              hasSeededNotifIdsRef.current = true;
            }
            setNotifications(incomingNotifs);
          }
        }
      });

      const dedupeById = <T extends { id?: string }>(arr: T[]): T[] => {
        const map = new Map<string, T>();
        arr.forEach((item) => {
          if (item.id) map.set(item.id, item);
        });
        return Array.from(map.values());
      };

      const dedupeEventsByRecency = (arr: AppEvent[]): AppEvent[] => {
        const map = new Map<string, AppEvent>();
        arr.forEach((item) => {
          if (!item?.id) return;
          const prev = map.get(item.id);
          if (!prev) {
            map.set(item.id, item);
            return;
          }
          const prevTime = Date.parse(String(prev.updatedAt || prev.createdAt || "")) || 0;
          const nextTime = Date.parse(String(item.updatedAt || item.createdAt || "")) || 0;
          if (nextTime >= prevTime) {
            map.set(item.id, item);
          }
        });
        return Array.from(map.values());
      };

      const mergeAttendanceRecords = (records: AttendanceRecord[]): AttendanceRecord[] => {
        const map = new Map<string, AttendanceRecord>();
        records.forEach((rec) => {
          const key = rec.id || `${rec.courseId}_${rec.date}_${rec.sessionTitle || ""}`;
          const existing = map.get(key);
          if (!existing) {
            map.set(key, rec);
            return;
          }
          // Merge entries cleanly by userId (preferring more recent check-in/out or present status)
          const entryMap = new Map<string, AttendanceEntry>();
          (existing.entries || []).forEach((e) => entryMap.set(e.userId, e));
          (rec.entries || []).forEach((e) => {
            const prevE = entryMap.get(e.userId);
            if (!prevE) {
              entryMap.set(e.userId, e);
            } else {
              const prevTime = prevE.checkOutMs || prevE.checkInMs || 0;
              const nextTime = e.checkOutMs || e.checkInMs || 0;
              if (nextTime >= prevTime || (prevE.status === "absent" && e.status !== "absent")) {
                entryMap.set(e.userId, e);
              }
            }
          });
          const mergedEntries = Array.from(entryMap.values());
          const newer =
            (rec.updatedAt || "") >= (existing.updatedAt || "") ? rec : existing;
          map.set(key, {
            ...existing,
            ...newer,
            entries: mergedEntries,
            records: {
              ...(existing.records || {}),
              ...(rec.records || {}),
            },
            totalAttendees: mergedEntries.filter(
              (e) => e.status === "present" || e.status === "late",
            ).length,
          });
        });
        return Array.from(map.values());
      };

      const mergeGateLogs = (logs: GateLogRecord[]): GateLogRecord[] => {
        const map = new Map<string, GateLogRecord>();
        logs.forEach((log) => {
          if (!log.id) return;
          const prev = map.get(log.id);
          if (!prev || (log.updatedAt || "") >= (prev.updatedAt || "")) {
            map.set(log.id, log);
          }
        });
        return Array.from(map.values());
      };

      const updateAndCache = <T,>(
        key: string,
        data: T,
        setter: (val: T) => void,
      ) => {
        setter(data);
        try {
          localStorage.setItem(`bp_cache_${key}`, JSON.stringify(data));
        } catch {
          /* ignore */
        }
      };

      updateAndCache(
        "organizations",
        dedupeById(allOrganizations),
        setOrganizations,
      );
      updateAndCache("courses", dedupeById(allCourses), setCourses);
      updateAndCache("events", dedupeEventsByRecency(allAppEvents), setAppEvents);
      updateAndCache(
        "enrollmentRequests",
        dedupeById(allEnrollmentRequests),
        setEnrollmentRequests,
      );
      updateAndCache(
        "orgJoinRequests",
        dedupeById(allOrgJoinRequests),
        setOrgJoinRequests,
      );
      updateAndCache(
        "courseDonations",
        dedupeById(allDonationsFromBackpack),
        setCourseDonations,
      );
      updateAndCache(
        "course.userProgress",
        dedupeById(allUserProgress),
        setUserProgress,
      );
      updateAndCache(
        "course.materials",
        dedupeById(allMaterials),
        setMaterials,
      );
      updateAndCache(
        "course.attendance",
        mergeAttendanceRecords(allAttendance),
        setAttendanceRecords,
      );
      updateAndCache(
        "course.offlineRosterStudents",
        dedupeById(allOfflineStudents),
        setOfflineRosterStudents,
      );
      updateAndCache(
        "school.gateLogs",
        mergeGateLogs(allGateLogs),
        setGateLogs,
      );
      updateAndCache(
        "school.offlineMembers",
        dedupeById(allSchoolOfflineMembers),
        setSchoolOfflineMembers,
      );
      updateAndCache(
        "school.instructorPayrollRecipients",
        dedupeById(allPayrollRecipients),
        setPayrollRecipients,
      );
      updateAndCache(
        "school.payrollSplitGroups",
        dedupeById(allPayrollSplitGroups),
        setPayrollSplitGroups,
      );
      updateAndCache(
        "school.payrollDisbursements",
        dedupeById(allPayrollDisbursements),
        setPayrollDisbursements,
      );
      updateAndCache(
        "school.payrollPayslips",
        dedupeById(allPayrollPayslips),
        setPayrollPayslips,
      );
      try {
        const repRes = await authFetch("/api/reports");
        if (repRes.ok) {
          const repJson = await repRes.json();
          if (Array.isArray(repJson?.reports)) {
            allAbuseReports.push(...(repJson.reports as AbuseReport[]));
          }
        }
      } catch {
        /* offline fallback */
      }
      updateAndCache(
        "abuseReports",
        dedupeById(allAbuseReports).sort(
          (a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""),
        ),
        setAbuseReports,
      );
      updateAndCache(
        "teacher.duty",
        dedupeById(allTeacherDuties),
        setTeacherDutyRecords,
      );
      updateAndCache(
        "course.assessments",
        dedupeById(allAssessments),
        setAssessments,
      );
      updateAndCache(
        "course.submissions",
        dedupeById(allSubmissions),
        setSubmissions,
      );

      // Intelligent deduplication of schedule events to prevent duplicate live class items
      // When a session is ended, ensure ended status permanently supersedes stale active copies!
      const dedupeScheduleEvents = (
        events: ScheduleEvent[],
      ): ScheduleEvent[] => {
        const eventsById = new Map<string, ScheduleEvent[]>();
        for (const evt of events) {
          if (!evt || !evt.id || !evt.courseId) continue;
          const list = eventsById.get(evt.id) || [];
          list.push(evt);
          eventsById.set(evt.id, list);
        }

        const resolvedEvents: ScheduleEvent[] = [];
        const activeCourseMap = new Set<string>();
        const seenEventSignature = new Set<string>();

        // 1. Gather all ended timestamps per course across all historical events and local storage
        const courseMaxEndedAt = new Map<string, number>();
        if (typeof window !== "undefined") {
          try {
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key && key.startsWith("bp_course_live_ended_")) {
                const cId = key.replace("bp_course_live_ended_", "");
                const t = Number(localStorage.getItem(key) || 0);
                if (t > 0) courseMaxEndedAt.set(cId, t);
              }
            }
          } catch {
            /* ignore */
          }
        }
        for (const evt of events) {
          if (evt && evt.courseId && evt.endedAt) {
            const cur = courseMaxEndedAt.get(evt.courseId) || 0;
            if (Number(evt.endedAt) > cur) {
              courseMaxEndedAt.set(evt.courseId, Number(evt.endedAt));
            }
          }
        }

        for (const [, list] of eventsById.entries()) {
          // Sort by updatedAt descending so the latest write always wins
          const sorted = [...list].sort((a, b) => {
            const aTime = Number(a.updatedAt || a.endedAt || a.createdAt || 0);
            const bTime = Number(b.updatedAt || b.endedAt || b.createdAt || 0);
            return bTime - aTime;
          });

          const definitive = { ...sorted[0] };
          const isAdHocLive = definitive.id.startsWith("live_");
          const hasExplicitEndedAt = list.some((e) => Boolean(e.endedAt));
          const hadActiveCopy = list.some((e) => e.isActive === true);
          const hasInactiveCopyAfterActive =
            hadActiveCopy && list.some((e) => e.isActive === false);

          // Only mark as ended if a copy explicitly has endedAt, OR an active live copy was ended
          // NEVER stamp endedAt onto a brand-new scheduled timetable slot just because isActive === false
          if (hasExplicitEndedAt || hasInactiveCopyAfterActive) {
            const maxEndedAt = list.reduce(
              (max, e) =>
                Math.max(
                  max,
                  Number(
                    e.endedAt || (e.isActive === false ? e.updatedAt || 1 : 0),
                  ),
                ),
              0,
            );
            const newestActiveTime = list.reduce(
              (max, e) =>
                e.isActive ? Math.max(max, Number(e.updatedAt || 0)) : max,
              0,
            );
            if (!definitive.isActive || maxEndedAt >= newestActiveTime) {
              definitive.isActive = false;
              if (maxEndedAt > 0) {
                definitive.endedAt = maxEndedAt;
              }
            }
          }

          // Only apply course-wide endedAt sweep to ad-hoc live_ events or currently active sessions,
          // NEVER to future/preset scheduled timetable slots
          const courseEndedTime = courseMaxEndedAt.get(definitive.courseId) || 0;
          const evtTimestamp = Number(
            definitive.updatedAt ||
            definitive.createdAt ||
            (isAdHocLive ? Number(definitive.id.split("_").pop()) : 0) ||
            0
          );
          if (
            (isAdHocLive || definitive.isActive) &&
            courseEndedTime > 0 &&
            (!evtTimestamp || evtTimestamp <= courseEndedTime)
          ) {
            definitive.isActive = false;
            definitive.endedAt = courseEndedTime;
          }

          // Check validity through isEventLiveActive
          if (definitive.isActive && !isEventLiveActive(definitive)) {
            definitive.isActive = false;
            definitive.endedAt = Date.now();
          }

          resolvedEvents.push(definitive);
        }

        // Sort so active events come first, then date descending
        const finalSorted = resolvedEvents.sort((a, b) => {
          if (a.isActive && !b.isActive) return -1;
          if (!a.isActive && b.isActive) return 1;
          return (b.date || "").localeCompare(a.date || "");
        });

        const result: ScheduleEvent[] = [];
        for (const evt of finalSorted) {
          if (evt.isActive) {
            if (activeCourseMap.has(evt.courseId)) {
              result.push({ ...evt, isActive: false });
              continue;
            }
            activeCourseMap.add(evt.courseId);
          }

          const sig = `${evt.courseId}_${evt.date}_${evt.time}_${(evt.title || "").trim().toLowerCase()}`;
          if (seenEventSignature.has(sig)) continue;
          seenEventSignature.add(sig);
          result.push(evt);
        }

        return result;
      };

      updateAndCache(
        "course.scheduleEvents",
        dedupeScheduleEvents(allEvents),
        setScheduleEvents,
      );
      updateAndCache(
        "course.orgMembers",
        dedupeById(allOrgMembers),
        setOrgMembers,
      );
      updateAndCache("course.messages", dedupeById(allMessages), setMessages);
      updateAndCache("allUsers", dedupeById(allUsersList), setAllUsers);
      const dedupedPlatformUsers = dedupeById(allPlatformUsersList);
      allPlatformUsersRef.current = dedupedPlatformUsers;
      updateAndCache(
        "allPlatformUsers",
        dedupedPlatformUsers,
        setAllPlatformUsers,
      );
      return dedupedPlatformUsers;
      } catch (err: any) {
        if (isFirestoreQuotaError(err)) {
          triggerFirestoreQuotaCooldown();
        }
        console.warn("Backpack data load notice:", err?.message || err);
        return allPlatformUsersRef.current;
      } finally {
        setIsLoadingApp(false);
      }
    };

    if (providedSnap) {
      return executeLoad();
    }

    const pending = executeLoad().finally(() => {
      if (inFlightCollectionLoadRef.current === pending) {
        inFlightCollectionLoadRef.current = null;
      }
    });
    inFlightCollectionLoadRef.current = pending;
    return pending;
  }, []);

  const fetchAllUsersFromBackend = useCallback(async (): Promise<User[]> => {
    if (isFirestoreQuotaCooldownActive()) {
      return allPlatformUsersRef.current;
    }
    try {
      const snap = await getDocs(collection(db, "backpack"));
      const users = await loadAllBackpackData(snap);
      return Array.isArray(users) ? users : [];
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        triggerFirestoreQuotaCooldown();
      }
      return allPlatformUsersRef.current;
    }
  }, [loadAllBackpackData]);

  // Super Admin Management Functions
  const suspendUser = async (userId: string, reason?: string) => {
    const suspendedAt = new Date().toISOString();
    const suspendedReason = reason || "Account suspended by Super Admin.";
    await updateBackpackPersonalInfo(userId, {
      isSuspended: true,
      suspendedAt,
      suspendedReason,
    });
    const applySuspension = (list: User[]) =>
      list.map((u) =>
        u.id === userId
          ? { ...u, isSuspended: true, suspendedAt, suspendedReason }
          : u,
      );
    setAllUsers(applySuspension);
    setAllPlatformUsers(applySuspension);
  };

  const reactivateUser = async (userId: string) => {
    await updateBackpackPersonalInfo(userId, {
      isSuspended: false,
      suspendedAt: null,
      suspendedReason: null,
    });
    const applyReactivate = (list: User[]) =>
      list.map((u) =>
        u.id === userId
          ? {
              ...u,
              isSuspended: false,
              suspendedAt: undefined,
              suspendedReason: undefined,
            }
          : u,
      );
    setAllUsers(applyReactivate);
    setAllPlatformUsers(applyReactivate);
  };

  const verifyOrganizationKyc = async (
    userId: string,
    verified: boolean,
    kycType: "registration" | "accreditation" = "registration",
  ) => {
    const existingOrg = organizations.find(
      (o) => o.id === userId || o.ownerId === userId,
    );
    const existingUser = allPlatformUsers.find(
      (u) => u.id === userId || u.id === existingOrg?.ownerId,
    );
    const subject = { ...(existingUser || {}), ...(existingOrg || {}) };

    if (verified && kycType === "registration" && !hasOrgRegistrationSubmission(subject)) {
      throw new Error(
        "Cannot verify Legal Registration because no registration ID or certificate has been submitted.",
      );
    }
    if (verified && kycType === "accreditation" && !hasOrgAccreditationSubmission(subject)) {
      throw new Error(
        "Cannot verify Accreditation because no accrediting body or accreditation certificate has been submitted.",
      );
    }

    const nextRegVerified =
      kycType === "registration" ? verified : isOrgRegistrationVerified(subject);
    const nextAccVerified =
      kycType === "accreditation" ? verified : isOrgAccreditationVerified(subject);
    const nextKycVerified = nextRegVerified || nextAccVerified;
    const nextAccreditationStatus: "accredited" | "pending" | "unaccredited" | undefined =
      kycType === "accreditation"
        ? verified
          ? "accredited"
          : hasOrgAccreditationSubmission(subject)
            ? "pending"
            : "unaccredited"
        : undefined;

    const targetUid =
      existingOrg?.ownerId ||
      existingOrg?.id ||
      (userId.startsWith("org_") ? userId.replace("org_", "") : userId);

    const kycPatch = {
      registrationVerified: nextRegVerified,
      accreditationVerified: nextAccVerified,
      kycVerified: nextKycVerified,
      ...(nextAccreditationStatus ? { accreditationStatus: nextAccreditationStatus } : {}),
    };

    if (targetUid) {
      await updateBackpackPersonalInfo(targetUid, kycPatch);
    }

    setOrganizations((prev) =>
      prev.map((o) =>
        o.id === userId || o.ownerId === userId || o.id === targetUid
          ? { ...o, ...kycPatch }
          : o,
      ),
    );
    const applyKyc = (list: User[]) =>
      list.map((u) =>
        u.id === userId || u.id === targetUid
          ? { ...u, ...kycPatch }
          : u,
      );
    setAllUsers(applyKyc);
    setAllPlatformUsers(applyKyc);
  };

  const deleteUserAccount = async (userId: string) => {
    if (!userId) return;
    const snap = await getDocs(collection(db, "backpack"));

    // Determine target user's owned organization IDs, Paystack subaccount, email, courses, and events
    const ownedOrgIds = new Set<string>([`org_${userId}`]);
    const deletedCourseIds = new Set<string>();
    const deletedEventIds = new Set<string>();
    let targetSubaccountCode = "";
    let targetEmail = "";
    let targetLinkedAccountId = "";

    snap.docs.forEach((docSnap) => {
      const userObj = getUserData(docSnap.data() as Record<string, unknown>);
      const pi = (userObj.personalInformation as Record<string, unknown>) || {};
      const piRole = String(pi.role || userObj.role || "").toLowerCase();
      const isTargetDoc = docSnap.id === userId || docSnap.id === `org_${userId}`;

      if (isTargetDoc) {
        if (!targetEmail && typeof pi.email === "string" && pi.email.trim()) {
          targetEmail = pi.email.trim().toLowerCase();
        }
        if (
          !targetLinkedAccountId &&
          typeof pi.linkedAccountId === "string" &&
          pi.linkedAccountId.trim()
        ) {
          targetLinkedAccountId = pi.linkedAccountId.trim();
        }
        const sub = pi.paystackSubaccount as { subaccount_code?: string } | undefined;
        if (sub?.subaccount_code) {
          targetSubaccountCode = sub.subaccount_code;
        }
        if (
          piRole === "organization" ||
          Boolean(pi.orgType || pi.registrationId || pi.accreditationStatus)
        ) {
          ownedOrgIds.add(docSnap.id);
          if (typeof pi.id === "string" && pi.id) ownedOrgIds.add(pi.id);
        }
      }

      if (
        pi.ownerId === userId &&
        (piRole === "organization" || pi.orgType || docSnap.id.startsWith("org_"))
      ) {
        ownedOrgIds.add(docSnap.id);
        if (typeof pi.id === "string" && pi.id) ownedOrgIds.add(pi.id);
      }
    });

    // Collect all courses and events belonging to the account
    snap.docs.forEach((docSnap) => {
      const userObj = getUserData(docSnap.data() as Record<string, unknown>);
      const courseObj = (userObj.course as Record<string, unknown>) || {};

      if (Array.isArray(courseObj.courses)) {
        (courseObj.courses as Course[]).forEach((c) => {
          if (
            ownedOrgIds.has(c.orgId) ||
            c.createdBy === userId ||
            c.instructorId === userId
          ) {
            deletedCourseIds.add(c.id);
          }
        });
      }

      if (Array.isArray(courseObj.events)) {
        (courseObj.events as AppEvent[]).forEach((e) => {
          if (
            e.storageUid === userId ||
            e.createdBy?.id === userId ||
            e.facilitatorId === userId ||
            (e.orgId && ownedOrgIds.has(e.orgId)) ||
            (e.courseId && deletedCourseIds.has(e.courseId))
          ) {
            deletedEventIds.add(e.id);
          }
        });
      }
    });

    // Best-effort deactivate Paystack subaccount if one was registered
    if (targetSubaccountCode) {
      try {
        await deactivateAndDeleteSubaccount(targetSubaccountCode);
      } catch (err) {
        console.warn("Paystack subaccount deactivation notice during user deletion:", err);
      }
    }

    // Purge all references across all other backpack documents
    for (const docSnap of snap.docs) {
      if (docSnap.id === userId || docSnap.id === `org_${userId}`) continue;

      const data = docSnap.data() as Record<string, unknown>;
      const userObj = { ...getUserData(data) };
      let changed = false;

      if (Array.isArray(userObj.enrollmentRequests)) {
        const next = (userObj.enrollmentRequests as EnrollmentRequest[]).filter(
          (r) =>
            r.studentId !== userId &&
            r.userId !== userId &&
            !ownedOrgIds.has(r.orgId) &&
            !deletedCourseIds.has(r.courseId),
        );
        if (next.length !== userObj.enrollmentRequests.length) {
          userObj.enrollmentRequests = next;
          changed = true;
        }
      }

      if (Array.isArray(userObj.orgJoinRequests)) {
        const next = (userObj.orgJoinRequests as OrgJoinRequest[]).filter(
          (r) => r.userId !== userId && !ownedOrgIds.has(r.orgId),
        );
        if (next.length !== userObj.orgJoinRequests.length) {
          userObj.orgJoinRequests = next;
          changed = true;
        }
      }

      if (Array.isArray(userObj.courseDonations)) {
        const next = (userObj.courseDonations as CourseDonation[]).filter(
          (d) =>
            d.donorId !== userId &&
            !ownedOrgIds.has(d.orgId) &&
            !deletedCourseIds.has(d.courseId),
        );
        if (next.length !== userObj.courseDonations.length) {
          userObj.courseDonations = next;
          changed = true;
        }
      }

      if (userObj.course && typeof userObj.course === "object") {
        const courseObj = { ...(userObj.course as Record<string, unknown>) };
        let courseChanged = false;

        if (Array.isArray(courseObj.courses)) {
          const orig = courseObj.courses as Course[];
          const next = orig
            .filter((c) => !deletedCourseIds.has(c.id))
            .map((c) => {
              let itemChanged = false;
              let updatedCourse = c;
              if (Array.isArray(c.instructors) && c.instructors.includes(userId)) {
                updatedCourse = {
                  ...updatedCourse,
                  instructors: c.instructors.filter((id) => id !== userId),
                };
                itemChanged = true;
              }
              if (c.instructorId === userId) {
                updatedCourse = {
                  ...updatedCourse,
                  instructorId: undefined,
                };
                itemChanged = true;
              }
              if (itemChanged) courseChanged = true;
              return itemChanged ? sanitizeForFirestore(updatedCourse) : c;
            });
          if (next.length !== orig.length) courseChanged = true;
          if (courseChanged) courseObj.courses = next;
        }

        if (Array.isArray(courseObj.orgMembers)) {
          const next = (courseObj.orgMembers as OrgMember[]).filter(
            (m) =>
              m.userId !== userId &&
              m.orgId !== userId &&
              !ownedOrgIds.has(m.orgId),
          );
          if (next.length !== courseObj.orgMembers.length) {
            courseObj.orgMembers = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.userProgress)) {
          const next = (courseObj.userProgress as UserProgress[]).filter(
            (p) => p.userId !== userId && !deletedCourseIds.has(p.courseId),
          );
          if (next.length !== courseObj.userProgress.length) {
            courseObj.userProgress = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.materials)) {
          const next = (courseObj.materials as Material[]).filter(
            (m) => m.uploadedBy !== userId && !deletedCourseIds.has(m.courseId),
          );
          if (next.length !== courseObj.materials.length) {
            courseObj.materials = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.attendance)) {
          const orig = courseObj.attendance as AttendanceRecord[];
          const next = orig
            .filter(
              (a) =>
                !deletedCourseIds.has(a.courseId) &&
                (!a.orgId || !ownedOrgIds.has(a.orgId)),
            )
            .map((a) => {
              const hasEntry = (a.entries || []).some((e) => e.userId === userId);
              const hasRec = Boolean(a.records && a.records[userId]);
              if (!hasEntry && !hasRec) return a;
              courseChanged = true;
              const nextEntries = (a.entries || []).filter((e) => e.userId !== userId);
              const nextRecords = { ...(a.records || {}) };
              delete nextRecords[userId];
              return {
                ...a,
                entries: nextEntries,
                records: nextRecords,
                totalAttendees: nextEntries.filter(
                  (e) => e.status === "present" || e.status === "late",
                ).length,
              };
            });
          if (next.length !== orig.length) courseChanged = true;
          if (courseChanged) courseObj.attendance = next;
        }

        if (Array.isArray(courseObj.offlineRosterStudents)) {
          const next = (
            courseObj.offlineRosterStudents as OfflineRosterStudent[]
          ).filter(
            (s) =>
              !deletedCourseIds.has(s.courseId) &&
              (!s.orgId || !ownedOrgIds.has(s.orgId)) &&
              s.addedBy !== userId,
          );
          if (next.length !== courseObj.offlineRosterStudents.length) {
            courseObj.offlineRosterStudents = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.assessments)) {
          const next = (courseObj.assessments as Assessment[]).filter(
            (a) => !deletedCourseIds.has(a.courseId),
          );
          if (next.length !== courseObj.assessments.length) {
            courseObj.assessments = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.submissions)) {
          const next = (courseObj.submissions as Submission[]).filter(
            (s) => s.studentId !== userId && !deletedCourseIds.has(s.courseId),
          );
          if (next.length !== courseObj.submissions.length) {
            courseObj.submissions = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.scheduleEvents)) {
          const next = (courseObj.scheduleEvents as ScheduleEvent[]).filter(
            (e) => !deletedCourseIds.has(e.courseId),
          );
          if (next.length !== courseObj.scheduleEvents.length) {
            courseObj.scheduleEvents = next;
            courseChanged = true;
          }
        }

        if (Array.isArray(courseObj.events)) {
          const orig = courseObj.events as AppEvent[];
          const next = orig
            .filter(
              (e) =>
                !deletedEventIds.has(e.id) &&
                e.storageUid !== userId &&
                e.createdBy?.id !== userId &&
                e.facilitatorId !== userId &&
                (!e.orgId || !ownedOrgIds.has(e.orgId)) &&
                (!e.courseId || !deletedCourseIds.has(e.courseId)),
            )
            .map((e) => {
              const hasAtt = (e.attendees || []).some((a) => a.userId === userId);
              const hasWait = (e.waitingRoom || []).some((w) => w.userId === userId);
              const hasFac = (e.facilitators || []).some((f) => f.id === userId);
              if (!hasAtt && !hasWait && !hasFac) return e;
              courseChanged = true;
              return {
                ...e,
                attendees: (e.attendees || []).filter((a) => a.userId !== userId),
                waitingRoom: (e.waitingRoom || []).filter((w) => w.userId !== userId),
                facilitators: (e.facilitators || []).filter((f) => f.id !== userId),
              };
            });
          if (next.length !== orig.length) courseChanged = true;
          if (courseChanged) courseObj.events = next;
        }

        if (Array.isArray(courseObj.messages)) {
          const next = (courseObj.messages as ChatMessage[]).filter(
            (m) => m.senderId !== userId && !deletedCourseIds.has(m.courseId),
          );
          if (next.length !== courseObj.messages.length) {
            courseObj.messages = next;
            courseChanged = true;
          }
        }

        if (courseChanged) {
          userObj.course = courseObj;
          changed = true;
        }
      }

      if (userObj.school && typeof userObj.school === "object") {
        const schoolObj = { ...(userObj.school as Record<string, unknown>) };
        let schoolChanged = false;

        if (Array.isArray(schoolObj.gateLogs)) {
          const next = (schoolObj.gateLogs as GateLogRecord[]).filter(
            (g) => g.personId !== userId && !ownedOrgIds.has(g.orgId),
          );
          if (next.length !== schoolObj.gateLogs.length) {
            schoolObj.gateLogs = next;
            schoolChanged = true;
          }
        }

        if (Array.isArray(schoolObj.offlineMembers)) {
          const next = (schoolObj.offlineMembers as SchoolOfflineMember[]).filter(
            (m) => !ownedOrgIds.has(m.orgId) && m.addedBy !== userId,
          );
          if (next.length !== schoolObj.offlineMembers.length) {
            schoolObj.offlineMembers = next;
            schoolChanged = true;
          }
        }

        if (Array.isArray(schoolObj.instructorPayrollRecipients)) {
          const next = (
            schoolObj.instructorPayrollRecipients as InstructorPayrollRecipient[]
          ).filter((r) => r.instructorId !== userId && !ownedOrgIds.has(r.orgId));
          if (next.length !== schoolObj.instructorPayrollRecipients.length) {
            schoolObj.instructorPayrollRecipients = next;
            schoolChanged = true;
          }
        }

        if (Array.isArray(schoolObj.payrollSplitGroups)) {
          const next = (schoolObj.payrollSplitGroups as PayrollSplitGroup[]).filter(
            (g) => !ownedOrgIds.has(g.orgId),
          );
          if (next.length !== schoolObj.payrollSplitGroups.length) {
            schoolObj.payrollSplitGroups = next;
            schoolChanged = true;
          }
        }

        if (Array.isArray(schoolObj.payrollDisbursements)) {
          const next = (
            schoolObj.payrollDisbursements as PayrollDisbursement[]
          ).filter((d) => !ownedOrgIds.has(d.orgId));
          if (next.length !== schoolObj.payrollDisbursements.length) {
            schoolObj.payrollDisbursements = next;
            schoolChanged = true;
          }
        }

        if (Array.isArray(schoolObj.payrollPayslips)) {
          const next = (schoolObj.payrollPayslips as PayrollPayslip[]).filter(
            (p) => p.instructorId !== userId && !ownedOrgIds.has(p.orgId),
          );
          if (next.length !== schoolObj.payrollPayslips.length) {
            schoolObj.payrollPayslips = next;
            schoolChanged = true;
          }
        }

        if (schoolChanged) {
          userObj.school = schoolObj;
          changed = true;
        }
      }

      if (userObj.teacher && typeof userObj.teacher === "object") {
        const teacherObj = { ...(userObj.teacher as Record<string, unknown>) };
        if (Array.isArray(teacherObj.duty)) {
          const next = (teacherObj.duty as TeacherDutyRecord[]).filter(
            (d) => d.teacherId !== userId && !ownedOrgIds.has(d.orgId),
          );
          if (next.length !== teacherObj.duty.length) {
            teacherObj.duty = next;
            userObj.teacher = teacherObj;
            changed = true;
          }
        }
      }

      if (changed) {
        try {
          await updateDoc(doc(db, "backpack", docSnap.id), {
            user: sanitizeForFirestore(userObj),
          });
        } catch (err) {
          console.warn(`Cascade cleanup notice on backpack/${docSnap.id}:`, err);
        }
      }
    }

    // Delete the user's primary backpack document (and companion org_ doc if any)
    try {
      await deleteDoc(doc(db, "backpack", userId));
    } catch (err) {
      console.error(`Failed deleting backpack/${userId}:`, err);
      // Fallback: mark deleted if deleteDoc fails (distinct from suspension so user can re-register fresh)
      await updateBackpackPersonalInfo(userId, {
        isDeleted: true,
        isSuspended: false,
      });
    }

    const companionOrgDoc = snap.docs.find((d) => d.id === `org_${userId}`);
    if (companionOrgDoc) {
      try {
        await deleteDoc(doc(db, "backpack", `org_${userId}`));
      } catch (err) {
        console.warn(`Could not delete companion org_${userId}:`, err);
      }
    }

    // Also delete the user's Firebase Authentication record(s) so their email is completely freed
    try {
      const authDelRes = await authFetch("/api/admin/delete-auth-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uid: userId,
          email: targetEmail || undefined,
          linkedAccountId: targetLinkedAccountId || undefined,
        }),
      });
      if (authDelRes.ok) {
        const authDelData = (await authDelRes.json().catch(() => null)) as
          | { configured?: boolean; warnings?: string[] }
          | null;
        if (authDelData && authDelData.configured === false && authDelData.warnings?.length) {
          console.warn("[AdminDeleteAuth]", authDelData.warnings[0]);
        }
      } else {
        console.warn(`[AdminDeleteAuth] Server returned HTTP ${authDelRes.status}`);
      }
    } catch (err) {
      console.warn("[AdminDeleteAuth] Could not reach Firebase Auth delete endpoint:", err);
    }

    // Reload fresh backend snapshot so all state & caches mirror the purged DB
    await fetchAllUsersFromBackend();
  };

  const sendDirectNotification = async (
    targetUserId: string | "all",
    title: string,
    message: string,
    type: "live_class" | "enrollment" | "grade" | "material" | "info" = "info",
    linkUrl?: string,
    extraMeta?: Partial<AppNotification>,
  ) => {
    const newNotif: AppNotification = sanitizeForFirestore({
      id: `notif_admin_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title,
      message,
      type,
      read: false,
      createdAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
      linkUrl,
      ...extraMeta,
    });

    if (targetUserId === "all") {
      const targets = allUsers.filter((u) => !u.isDeleted);
      for (const u of targets) {
        updateBackpackUserField<AppNotification>(
          u.id,
          "notifications",
          (list) => [{ ...newNotif, userId: u.id }, ...list],
        ).catch(console.error);
      }
      if (currentUser) {
        setNotifications((prev) => [{ ...newNotif, userId: currentUser.id }, ...prev]);
      }
    } else {
      await updateBackpackUserField<AppNotification>(
        targetUserId,
        "notifications",
        (list) => [{ ...newNotif, userId: targetUserId }, ...list],
      );

      if (targetUserId === currentUser?.id) {
        setNotifications((prev) => [{ ...newNotif, userId: currentUser.id }, ...prev]);
      }
    }
  };

  const notifySuperAdmins = useCallback(
    async (notif: Omit<AppNotification, "id" | "createdAt" | "read">) => {
      try {
        const snap = await getDocs(collection(db, "backpack"));
        const adminIds = new Set<string>();
        snap.docs.forEach((docSnap) => {
          const userObj = getUserData(docSnap.data() as Record<string, unknown>);
          const pi = (userObj.personalInformation as Record<string, unknown>) || {};
          const email = String(pi.email || "").toLowerCase();
          const role = String(pi.role || userObj.role || "").toLowerCase();
          if (email === "ekenehq@gmail.com" || role === "super_admin") {
            adminIds.add(docSnap.id);
          }
        });

        const baseNotif: AppNotification = sanitizeForFirestore({
          ...notif,
          id: `notif_sa_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          read: false,
          createdAt: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        });

        for (const adminId of adminIds) {
          const adminNotif = { ...baseNotif, userId: adminId };
          await updateBackpackUserField<AppNotification>(
            adminId,
            "notifications",
            (list) => [adminNotif, ...list],
          );
          if (adminId === currentUserIdRef.current) {
            setNotifications((prev) => [adminNotif, ...prev]);
          }
        }
      } catch (err) {
        console.error("Failed notifying super admins:", err);
      }
    },
    [],
  );

  const submitSuspensionQuery = async (message: string) => {
    if (!currentUser) return;
    const trimmed = message.trim();
    if (!trimmed) throw new Error("Please enter your message before sending.");

    await notifySuperAdmins({
      title: `Suspension Query from ${currentUser.name}`,
      message: trimmed,
      type: "info",
      notificationCategory: "suspension_query",
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderEmail: currentUser.email,
      linkUrl: "/admin?tab=appeals",
    });
  };

  const requestAccountUnsuspension = async (note?: string) => {
    if (!currentUser) return;
    const trimmed = note?.trim();
    await notifySuperAdmins({
      title: `Unsuspension Request from ${currentUser.name}`,
      message: trimmed
        ? `${currentUser.name} (${currentUser.email}) requested to unsuspend their account: "${trimmed}"`
        : `${currentUser.name} (${currentUser.email}) submitted a request to unsuspend their account.`,
      type: "info",
      notificationCategory: "unsuspend_request",
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderEmail: currentUser.email,
      linkUrl: "/admin?tab=appeals",
    });
  };

  const replyToSuspensionQuery = async (
    targetUserId: string,
    replyMessage: string,
    originalNotifId?: string,
  ) => {
    const trimmed = replyMessage.trim();
    if (!trimmed) throw new Error("Reply message cannot be empty.");

    await sendDirectNotification(
      targetUserId,
      "Response from Super Admin",
      trimmed,
      "info",
      "/notifications",
      {
        notificationCategory: "suspension_reply",
        senderId: currentUser?.id,
        senderName: "Super Admin",
        senderEmail: currentUser?.email,
        replyToNotificationId: originalNotifId,
      },
    );

    if (originalNotifId && currentUser?.id) {
      const repliedAt = new Date().toISOString();
      await updateBackpackUserField<AppNotification>(
        currentUser.id,
        "notifications",
        (list) =>
          list.map((n) =>
            n.id === originalNotifId
              ? { ...n, read: true, replied: true, repliedAt }
              : n,
          ),
      );
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === originalNotifId
            ? { ...n, read: true, replied: true, repliedAt }
            : n,
        ),
      );
    }
  };

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let deliveredInitial = false;
    let disposed = false;

    const scheduleSnapshotApply = (snap: any, immediate: boolean) => {
      try {
        if (typeof snap?.docChanges === "function") {
          for (const change of snap.docChanges()) {
            if (change.type === "removed") {
              backpackDocCacheRef.current.delete(change.doc.id);
            } else {
              backpackDocCacheRef.current.set(
                change.doc.id,
                change.doc.data() as Record<string, unknown>,
              );
            }
          }
        }
      } catch {
        /* ignore docChanges parse notice */
      }
      if (snapshotDebounceRef.current !== null) {
        window.clearTimeout(snapshotDebounceRef.current);
        snapshotDebounceRef.current = null;
      }
      if (immediate) {
        void loadAllBackpackData(snap);
        return;
      }
      snapshotDebounceRef.current = window.setTimeout(() => {
        snapshotDebounceRef.current = null;
        if (!disposed) {
          void loadAllBackpackData(snap);
        }
      }, 200);
    };

    // Defer stream binding by one tick so React StrictMode double-mounts don't open
    // and immediately abort an in-flight Firestore WebChannel Listen connection.
    const startTimer = window.setTimeout(() => {
      if (disposed) return;
      if (isFirestoreQuotaCooldownActive()) {
        setIsLoadingApp(false);
        return;
      }

      // Unauthenticated visitors use a single cached one-shot read (backed by IndexedDB
      // persistent cache) instead of holding open permanent real-time WebChannel streams.
      if (!currentUser?.id) {
        deliveredInitial = true;
        void loadAllBackpackData();
        return;
      }

      try {
        unsubscribe = onSnapshot(
          collection(db, "backpack"),
          (snap) => {
            const isFirst = !deliveredInitial;
            deliveredInitial = true;
            hasRealtimeCollectionSyncRef.current = true;
            lastCollectionReadAtRef.current = Date.now();
            scheduleSnapshotApply(snap, isFirst);
          },
          (err) => {
            hasRealtimeCollectionSyncRef.current = false;
            if (isFirestoreQuotaError(err)) {
              triggerFirestoreQuotaCooldown();
              warnFirestoreQuotaOnce("backpack.collection.onSnapshot");
              setIsLoadingApp(false);
              return;
            }
            console.warn("Backpack realtime listener notice:", err?.message || err);
            if (!deliveredInitial && !isFirestoreQuotaCooldownActive()) {
              loadAllBackpackData();
            }
          },
        );
      } catch (e) {
        console.warn("Could not bind backpack listener:", e);
        if (!isFirestoreQuotaCooldownActive()) {
          loadAllBackpackData();
        }
      }
    }, 50);

    // Fallback one-shot fetch only if realtime stream takes longer than 5s to deliver
    const fallbackTimer = window.setTimeout(() => {
      if (!disposed && !deliveredInitial && !isFirestoreQuotaCooldownActive()) {
        loadAllBackpackData();
      }
    }, 5000);

    const handleOnline = () => {
      if (!disposed && !hasRealtimeCollectionSyncRef.current && !isFirestoreQuotaCooldownActive()) {
        loadAllBackpackData();
      }
    };
    window.addEventListener("online", handleOnline);

    return () => {
      disposed = true;
      hasRealtimeCollectionSyncRef.current = false;
      window.clearTimeout(startTimer);
      window.clearTimeout(fallbackTimer);
      if (snapshotDebounceRef.current !== null) {
        window.clearTimeout(snapshotDebounceRef.current);
        snapshotDebounceRef.current = null;
      }
      window.removeEventListener("online", handleOnline);
      if (unsubscribe) unsubscribe();
    };
  }, [loadAllBackpackData, currentUser?.id]);

  // Organization Operations (stored inside backpack/{userId} -> user -> personalInformation)
  const updateOrganization = async (
    id: string,
    updates: Partial<Organization>,
  ) => {
    const cleaned = sanitizeForFirestore(updates);
    const existingOrg = organizations.find(
      (o) => o.id === id || o.ownerId === id,
    );
    const targetUid =
      existingOrg?.ownerId ||
      existingOrg?.id ||
      (id.startsWith("org_") ? id.replace("org_", "") : id) ||
      currentUser?.id ||
      "";

    if (targetUid) {
      const personalUpdates: Record<string, unknown> = { ...cleaned };
      if (updates.name) personalUpdates.fullname = updates.name;
      await updateBackpackPersonalInfo(targetUid, personalUpdates);
    }

    setOrganizations((prev) =>
      prev.map((o) => {
        if (o.id === id || o.ownerId === id || o.id === targetUid) {
          const next = { ...o, ...cleaned };
          if (updates.paystackSubaccount === null) {
            delete next.paystackSubaccount;
          }
          return next;
        }
        return o;
      }),
    );

    if (updates.paystackSubaccount === null && targetUid) {
      setAllUsers((prev) =>
        prev.map((u) => {
          if (u.id === targetUid || u.id === id || u.orgId === id) {
            const copy = { ...u };
            delete copy.paystackSubaccount;
            return copy;
          }
          return u;
        }),
      );
    }
  };

  const deleteOrganization = async (id: string) => {
    const existingOrg = organizations.find(
      (o) => o.id === id || o.ownerId === id,
    );
    const targetUid =
      existingOrg?.ownerId ||
      existingOrg?.id ||
      (id.startsWith("org_") ? id.replace("org_", "") : id) ||
      currentUser?.id ||
      "";

    if (targetUid) {
      await updateBackpackPersonalInfo(targetUid, { isDeleted: true });
    }

    setOrganizations((prev) =>
      prev.map((o) =>
        o.id === id || o.ownerId === id || o.id === targetUid
          ? { ...o, isDeleted: true }
          : o,
      ),
    );
  };

  const addOrganization = async (org: Organization) => {
    const cleaned = sanitizeForFirestore(org);
    const targetUid = org.ownerId || org.id || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackPersonalInfo(targetUid, {
        id: org.id || targetUid,
        name: org.name,
        fullname: org.name,
        description: org.description,
        logoUrl: org.logoUrl,
        ownerId: targetUid,
        baseCurrency: org.baseCurrency,
        location: org.location,
        country: org.country,
        orgType: org.orgType,
        institutionPhase: org.institutionPhase,
        basicEducationConfig: org.basicEducationConfig,
        higherEducationConfig: org.higherEducationConfig,
        academicSetupCompleted: org.academicSetupCompleted,
        academicSetupCompletedAt: org.academicSetupCompletedAt,
        academicSetupSkippedAt: org.academicSetupSkippedAt,
        kycVerified: org.kycVerified ?? false,
        registrationVerified: org.registrationVerified ?? false,
        accreditationVerified: org.accreditationVerified ?? false,
        kycDocumentUrl: org.kycDocumentUrl,
        address: org.address,
        registrationId: org.registrationId,
        isAccredited: org.isAccredited ?? false,
        accreditingBody: org.accreditingBody,
        accreditationStatus:
          org.accreditationStatus ||
          (org.isAccredited ? "pending" : "unaccredited"),
        accreditationDocUrl: org.accreditationDocUrl,
        motto: org.motto,
        phone: org.phone,
        website: org.website,
        themeColor: org.themeColor,
        academicHighlights: org.academicHighlights,
        isDeleted: false,
        role: "organization",
        paystackSubaccount: org.paystackSubaccount,
      });
    }
    setOrganizations((prev) => [
      ...prev.filter((o) => o.id !== org.id && o.ownerId !== targetUid),
      { ...cleaned, id: org.id || targetUid, ownerId: targetUid },
    ]);
  };

  // Course Operations (stored in backpack/{orgId}.user.courses)
  const addCourse = async (course: Course) => {
    const cleaned = sanitizeForFirestore(course);
    const targetUid = course.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<Course>(
        targetUid,
        "course.courses",
        (list) => [...list.filter((c) => c.id !== course.id), cleaned],
      );
    }
    setCourses((prev) => [...prev.filter((c) => c.id !== course.id), cleaned]);
  };

  const updateCourse = async (courseId: string, updates: Partial<Course>) => {
    const cleaned = sanitizeForFirestore(updates);
    const existingCourse = courses.find((c) => c.id === courseId);
    if (!existingCourse) return;

    const targetUid = existingCourse.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<Course>(
        targetUid,
        "course.courses",
        (list) =>
          list.map((c) => (c.id === courseId ? { ...c, ...cleaned } : c)),
      );
    }
    setCourses((prev) =>
      prev.map((c) => (c.id === courseId ? { ...c, ...cleaned } : c)),
    );
  };

  const addCourseReview = async (
    courseId: string,
    reviewInput: { rating: number; title: string; comment: string; verified?: boolean },
  ) => {
    if (!currentUser) return;
    const existingCourse = courses.find((c) => c.id === courseId);
    if (!existingCourse) return;
    const clampedRating = Math.min(5, Math.max(1, Math.round(reviewInput.rating || 5)));
    const newReview: CourseReview = {
      id: generateId("crev"),
      userId: currentUser.id,
      userName: currentUser.name || currentUser.email || "Learner",
      userAvatar: currentUser.logoUrl,
      rating: clampedRating,
      date: new Date().toISOString(),
      title: reviewInput.title.trim() || "Course Review",
      comment: reviewInput.comment.trim(),
      verified: Boolean(reviewInput.verified ?? true),
      role: currentUser.role,
    };
    const existingReviews = existingCourse.reviews || [];
    const withoutPrev = existingReviews.filter(
      (r) => !(r.userId && r.userId === currentUser.id),
    );
    const nextReviews = [newReview, ...withoutPrev];
    const avg =
      nextReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) /
      nextReviews.length;
    await updateCourse(courseId, {
      reviews: nextReviews,
      reviewCount: nextReviews.length,
      rating: Number(avg.toFixed(1)),
    });
    markEntityReviewed(currentUser.id, "course", courseId);
  };

  const submitAbuseReport = async (
    input: Omit<
      AbuseReport,
      "id" | "status" | "createdAt" | "updatedAt" | "reporterId" | "reporterName" | "reporterEmail" | "reporterRole"
    >,
  ): Promise<AbuseReport> => {
    const nowIso = new Date().toISOString();
    const report: AbuseReport = {
      ...input,
      id: generateId("rep"),
      reporterId: currentUser?.id || "anonymous",
      reporterName: currentUser?.name || currentUser?.email || "Backpack Member",
      reporterEmail: currentUser?.email,
      reporterRole: currentUser?.role,
      status: "open",
      severity:
        input.severity ||
        (input.category === "fraud" || input.category === "scam_payment"
          ? "high"
          : "medium"),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const cleaned = sanitizeForFirestore(report);
    setAbuseReports((prev) => {
      const next = [cleaned, ...prev.filter((r) => r.id !== cleaned.id)];
      try {
        localStorage.setItem("bp_cache_abuseReports", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    if (currentUser?.id) {
      await updateBackpackUserField<AbuseReport>(
        currentUser.id,
        "abuseReports",
        (list) => [cleaned, ...list.filter((r) => r.id !== cleaned.id)],
      );
    }
    try {
      await authFetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleaned),
      });
    } catch {
      /* ignore offline */
    }
    await notifySuperAdmins({
      title: `New ${report.targetType === "course" ? "Course" : report.targetType === "event" ? "Event" : "Safety"} Report: ${report.targetTitle}`,
      message: `${report.reporterName} reported (${report.category.replace(/_/g, " ")}): ${report.description.slice(0, 140)}`,
      type: "info",
      linkUrl: "/admin?tab=reports",
    }).catch(() => {});
    return cleaned;
  };

  const updateAbuseReportStatus = async (
    reportId: string,
    status: AbuseReportStatus,
    adminNote?: string,
  ) => {
    const existing = abuseReports.find((r) => r.id === reportId);
    const nowIso = new Date().toISOString();
    const reviewedBy = currentUser?.name || currentUser?.email || "Super Admin";
    setAbuseReports((prev) => {
      const next = prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status,
              adminNote: adminNote !== undefined ? adminNote : r.adminNote,
              reviewedBy,
              reviewedAt: nowIso,
              updatedAt: nowIso,
            }
          : r,
      );
      try {
        localStorage.setItem("bp_cache_abuseReports", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    const reporterUid = existing?.reporterId;
    if (reporterUid && reporterUid !== "anonymous") {
      await updateBackpackUserField<AbuseReport>(
        reporterUid,
        "abuseReports",
        (list) =>
          list.map((r) =>
            r.id === reportId
              ? {
                  ...r,
                  status,
                  adminNote: adminNote !== undefined ? adminNote : r.adminNote,
                  reviewedBy,
                  reviewedAt: nowIso,
                  updatedAt: nowIso,
                }
              : r,
          ),
      ).catch(() => {});
    }
    try {
      await authFetch(`/api/reports/${encodeURIComponent(reportId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          adminNote,
          role: currentUser?.role,
          email: currentUser?.email,
          reviewedBy,
        }),
      });
    } catch {
      /* ignore offline */
    }
  };

  const approveCourse = async (courseId: string) => {
    const existingCourse = courses.find((c) => c.id === courseId);
    if (!existingCourse) return;
    const approvedAt = new Date().toISOString();
    await updateCourse(courseId, {
      approvalStatus: "approved",
      approvedAt,
      approvedBy: currentUser?.id || "super_admin",
      rejectedAt: undefined,
      rejectionReason: undefined,
    });

    const recipientId =
      existingCourse.createdBy ||
      existingCourse.orgId?.replace(/^org_/, "") ||
      "";
    if (recipientId) {
      await sendDirectNotification(
        recipientId,
        "Course Approved",
        `Your course "${existingCourse.title}" has been approved by Super Admin and is now live across the platform.`,
        "info",
        `/course/${existingCourse.id}`,
        { notificationCategory: "approval_decision" },
      ).catch(console.error);
    }
  };

  const rejectCourse = async (courseId: string, reason?: string) => {
    const existingCourse = courses.find((c) => c.id === courseId);
    if (!existingCourse) return;
    const rejectedAt = new Date().toISOString();
    const cleanReason =
      reason?.trim() || "Course did not meet platform publishing requirements.";
    await updateCourse(courseId, {
      approvalStatus: "rejected",
      rejectedAt,
      rejectionReason: cleanReason,
    });

    const recipientId =
      existingCourse.createdBy ||
      existingCourse.orgId?.replace(/^org_/, "") ||
      "";
    if (recipientId) {
      await sendDirectNotification(
        recipientId,
        "Course Not Approved",
        `Your course "${existingCourse.title}" was declined by Super Admin: ${cleanReason}`,
        "info",
        `/course/${existingCourse.id}`,
        { notificationCategory: "approval_decision" },
      ).catch(console.error);
    }
  };

  const deleteCourse = async (courseId: string) => {
    const existingCourse = courses.find((c) => c.id === courseId);
    if (!existingCourse) {
      console.warn("Course not found for deletion:", courseId);
      return;
    }

    const isSuperAdmin = isSuperAdminUser(currentUser);

    // Ownership validation: Super Admin OR organization that owns this course
    const isOwner =
      isSuperAdmin ||
      (currentUser?.role === "organization" &&
        (existingCourse.orgId === currentUser.id ||
          existingCourse.orgId === `org_${currentUser.id}` ||
          existingCourse.createdBy === currentUser.id ||
          (currentUser.id && existingCourse.orgId?.includes(currentUser.id)) ||
          organizations.some(
            (o) =>
              (o.id === currentUser.id || o.ownerId === currentUser.id) &&
              (existingCourse.orgId === o.id ||
                existingCourse.orgId === o.ownerId ||
                existingCourse.orgId === `org_${o.id}` ||
                existingCourse.orgId === `org_${o.ownerId}`),
          )));

    if (!isOwner) {
      console.error("Unauthorized course deletion attempt:", courseId);
      throw new Error(
        "Unauthorized: Only the owning organization or a Super Admin can delete this course.",
      );
    }

    // Remove the course AND course-linked records across all backpack documents
    try {
      const snap = await getDocs(collection(db, "backpack"));
      for (const docSnap of snap.docs) {
        const userObj = {
          ...getUserData(docSnap.data() as Record<string, unknown>),
        };
        let changed = false;

        if (Array.isArray(userObj.enrollmentRequests)) {
          const next = (userObj.enrollmentRequests as EnrollmentRequest[]).filter(
            (r) => r.courseId !== courseId,
          );
          if (next.length !== userObj.enrollmentRequests.length) {
            userObj.enrollmentRequests = next;
            changed = true;
          }
        }

        if (Array.isArray(userObj.courseDonations)) {
          const next = (userObj.courseDonations as CourseDonation[]).filter(
            (d) => d.courseId !== courseId,
          );
          if (next.length !== userObj.courseDonations.length) {
            userObj.courseDonations = next;
            changed = true;
          }
        }

        if (userObj.course && typeof userObj.course === "object") {
          const courseObj = { ...(userObj.course as Record<string, unknown>) };
          let courseChanged = false;

          const stripByCourseId = (key: string) => {
            if (Array.isArray(courseObj[key])) {
              const orig = courseObj[key] as Array<{ courseId?: string; id?: string }>;
              const next = orig.filter((item) =>
                key === "courses" ? item.id !== courseId : item.courseId !== courseId,
              );
              if (next.length !== orig.length) {
                courseObj[key] = next;
                courseChanged = true;
              }
            }
          };

          stripByCourseId("courses");
          stripByCourseId("userProgress");
          stripByCourseId("materials");
          stripByCourseId("attendance");
          stripByCourseId("offlineRosterStudents");
          stripByCourseId("assessments");
          stripByCourseId("submissions");
          stripByCourseId("scheduleEvents");
          stripByCourseId("events");
          stripByCourseId("messages");

          if (courseChanged) {
            userObj.course = courseObj;
            changed = true;
          }
        }

        if (changed) {
          await updateDoc(doc(db, "backpack", docSnap.id), {
            user: sanitizeForFirestore(userObj),
          });
        }
      }
    } catch (scanErr) {
      console.warn("Backpack doc scan notice during course deletion:", scanErr);
    }

    // Update local state and caches immediately
    setCourses((prev) => {
      const updated = prev.filter((c) => c.id !== courseId);
      try {
        localStorage.setItem("bp_cache_courses", JSON.stringify(updated));
      } catch {
        /* ignore */
      }
      return updated;
    });
    setAppEvents((prev) => prev.filter((e) => e.courseId !== courseId));
    setScheduleEvents((prev) => prev.filter((s) => s.courseId !== courseId));
    setMaterials((prev) => prev.filter((m) => m.courseId !== courseId));
    setAssessments((prev) => prev.filter((a) => a.courseId !== courseId));
    setSubmissions((prev) => prev.filter((s) => s.courseId !== courseId));
    setEnrollmentRequests((prev) => prev.filter((r) => r.courseId !== courseId));
    setAttendanceRecords((prev) => prev.filter((a) => a.courseId !== courseId));
    setUserProgress((prev) => prev.filter((p) => p.courseId !== courseId));
    setMessages((prev) => prev.filter((m) => m.courseId !== courseId));

    if (currentUser?.id) {
      addNotification({
        userId: currentUser.id,
        title: "Course Deleted",
        message: `Course "${existingCourse.title}" was permanently deleted.`,
        type: "info",
      });
    }
  };

  const addCourseDonation = async (donation: CourseDonation) => {
    const cleaned = sanitizeForFirestore(donation);
    const targetUid = donation.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<CourseDonation>(
        targetUid,
        "courseDonations",
        (list) => [...list.filter((d) => d.id !== donation.id), cleaned],
      );
    }
    setCourseDonations((prev) => [
      ...prev.filter((d) => d.id !== donation.id),
      cleaned,
    ]);
  };

  // Enrollment Request Operations (stored in backpack/{userId}.user.enrollmentRequests & org's backpack)
  const addEnrollmentRequest = async (req: EnrollmentRequest) => {
    if (currentUser?.role === "instructor") {
      throw new Error("Instructor accounts cannot apply or enroll in courses to learn. Switch to a Student account if eligible.");
    }
    if (currentUser?.role === "organization") {
      throw new Error("Organization accounts cannot apply for courses as students.");
    }

    const existingReq = enrollmentRequests.find(
      (r) =>
        r.userId === req.userId &&
        (r.courseId === req.courseId ||
          (req.higherProgramId &&
            r.higherProgramId === req.higherProgramId &&
            r.orgId === req.orgId)),
    );
    let reapplicationHistory = req.reapplicationHistory || [];
    if (
      existingReq &&
      (existingReq.status === "rejected" || existingReq.status === "cancelled")
    ) {
      const pastRecord: ReapplicationRecord = {
        id: existingReq.id,
        sessionId: existingReq.sessionId,
        sessionName: existingReq.sessionName,
        appliedAt: existingReq.appliedAt || new Date().toISOString(),
        status: existingReq.status,
        rejectedAt: existingReq.rejectedAt,
        rejectionReason: existingReq.rejectionReason,
      };
      reapplicationHistory = [
        ...(existingReq.reapplicationHistory || []),
        pastRecord,
      ];
    }
    const payload: EnrollmentRequest = { ...req, reapplicationHistory };
    const cleaned = sanitizeForFirestore(payload);

    if (req.userId)
      await updateBackpackUserField<EnrollmentRequest>(
        req.userId,
        "enrollmentRequests",
        (list) => [...list.filter((r) => r.id !== req.id), cleaned],
      );
    if (req.orgId && req.orgId !== req.userId)
      await updateBackpackUserField<EnrollmentRequest>(
        req.orgId,
        "enrollmentRequests",
        (list) => [...list.filter((r) => r.id !== req.id), cleaned],
      );

    setEnrollmentRequests((prev) => [
      ...prev.filter(
        (r) =>
          r.id !== req.id &&
          !(r.courseId === req.courseId && r.userId === req.userId) &&
          !(
            req.higherProgramId &&
            r.higherProgramId === req.higherProgramId &&
            r.userId === req.userId &&
            r.orgId === req.orgId
          ),
      ),
      cleaned,
    ]);

    if (req.orgId) {
      const targetLabel = req.higherProgramName || req.basicClassName || req.courseTitle || "Course";
      addNotification({
        userId: req.orgId,
        title: req.higherProgramName
          ? "New Programme Admission Application"
          : "New Admission Application",
        message: `${req.userName || "A student"} applied for "${targetLabel}"${req.sessionName ? ` (${req.sessionName})` : ""}.`,
        type: "enrollment",
        linkUrl: `/dashboard`,
      });
    }
  };

  const updateEnrollmentRequest = async (
    id: string,
    status?: "approved" | "rejected" | "cancelled" | "pending",
    paymentStatus?: "unpaid" | "paid",
    rejectionReason?: string,
    extraUpdates?: Partial<EnrollmentRequest>,
  ) => {
    const req = enrollmentRequests.find((r) => r.id === id);
    if (!req) return;
    const updates: Partial<EnrollmentRequest> = { ...(extraUpdates || {}) };
    if (status) updates.status = status;
    if (paymentStatus) updates.paymentStatus = paymentStatus;
    if (status === "rejected") {
      updates.rejectedAt = new Date().toISOString();
      if (rejectionReason) updates.rejectionReason = rejectionReason;
      if (req.sessionId) updates.rejectedSessionId = req.sessionId;
    }
    const cleanUpdates = sanitizeForFirestore(updates);
    if (req.userId)
      await updateBackpackUserField<EnrollmentRequest>(
        req.userId,
        "enrollmentRequests",
        (list) =>
          list.map((r) => (r.id === req.id ? { ...r, ...cleanUpdates } : r)),
      );
    if (req.orgId && req.orgId !== req.userId)
      await updateBackpackUserField<EnrollmentRequest>(
        req.orgId,
        "enrollmentRequests",
        (list) =>
          list.map((r) => (r.id === req.id ? { ...r, ...cleanUpdates } : r)),
      );

    if (status && status !== "cancelled") {
      const sessionInfo = req.sessionName ? ` for ${req.sessionName}` : "";
      const targetLabel =
        updates.higherProgramName ||
        req.higherProgramName ||
        req.basicClassName ||
        req.courseTitle ||
        "the course";
      const suggestedName = updates.suggestedProgramName;
      addNotification({
        userId: req.userId,
        title: suggestedName
          ? "Alternate Programme Suggested"
          : `Enrolment Application ${status.toUpperCase()}`,
        message:
          status === "approved"
            ? `Congratulations! Your admission application for "${targetLabel}"${sessionInfo} has been approved.`
            : suggestedName
            ? `You were not admitted to "${targetLabel}"${sessionInfo}, but the admissions office suggested "${suggestedName}". Open your Dashboard to accept or decline this offer.`
            : `Your application for "${targetLabel}"${sessionInfo} was declined.${rejectionReason ? ` Note: ${rejectionReason}` : " You may reapply in the next admission session."}`,
        type: "enrollment",
        linkUrl: suggestedName ? `/dashboard` : `/course/${req.courseId}`,
      });
    }
    setEnrollmentRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...updates } : r)),
    );
  };

  const cancelEnrollmentRequest = async (id: string) => {
    const req = enrollmentRequests.find((r) => r.id === id);
    if (!req) return;
    const updates: Partial<EnrollmentRequest> = {
      status: "cancelled",
      cancelledAt: new Date().toISOString(),
    };
    const cleanUpdates = sanitizeForFirestore(updates);
    if (req.userId)
      await updateBackpackUserField<EnrollmentRequest>(
        req.userId,
        "enrollmentRequests",
        (list) =>
          list.map((r) => (r.id === req.id ? { ...r, ...cleanUpdates } : r)),
      );
    if (req.orgId && req.orgId !== req.userId)
      await updateBackpackUserField<EnrollmentRequest>(
        req.orgId,
        "enrollmentRequests",
        (list) =>
          list.map((r) => (r.id === req.id ? { ...r, ...cleanUpdates } : r)),
      );

    addNotification({
      userId: req.userId,
      title: "Course Application Cancelled",
      message: `Your application for "${req.courseTitle || "Course"}" has been cancelled.`,
      type: "info",
    });
    setEnrollmentRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...updates } : r)),
    );
  };
  const getCourseAdmissionGate = (courseId: string): AdmissionGateStatus => {
    const course = courses.find((c) => c.id === courseId);

    if (!course) {
      return {
        isVocational: false,
        isDonationFunded: false,
        tuitionCostPerStudent: 0,
        totalDonations: 0,
        maxAdmissibleStudents: 0,
        currentlyAdmittedCount: 0,
        remainingSpots: 0,
        canAdmitMore: false,
        currency: "USD",
        nextSeatNeededAmount: 0,
      };
    }

    const org = organizations.find((o) => o.id === course.orgId);
    const isVocational = org?.orgType === "vocational";
    const isDonationFunded = course.fundingModel === "donations_sponsorships";
    const tuitionCostPerStudent =
      course.tuitionCostPerStudent || course.price || 0;
    const currency = course.currency || "USD";

    const totalDonations =
      course.totalDonationsReceived ||
      courseDonations
        .filter((d) => d.courseId === courseId)
        .reduce((sum, d) => sum + d.amount, 0);

    const currentlyAdmittedCount = enrollmentRequests.filter(
      (r) => r.courseId === courseId && r.status === "approved",
    ).length;

    let maxAdmissibleStudents = -1;
    let remainingSpots = 999999;
    let canAdmitMore = true;
    let nextSeatNeededAmount = 0;

    if (isDonationFunded && tuitionCostPerStudent > 0) {
      maxAdmissibleStudents = Math.floor(
        totalDonations / tuitionCostPerStudent,
      );
      remainingSpots = Math.max(
        0,
        maxAdmissibleStudents - currentlyAdmittedCount,
      );
      canAdmitMore = remainingSpots > 0;

      const currentFundsNeeded =
        (currentlyAdmittedCount + 1) * tuitionCostPerStudent;
      nextSeatNeededAmount = Math.max(0, currentFundsNeeded - totalDonations);
    }

    return {
      isVocational,
      isDonationFunded,
      tuitionCostPerStudent,
      totalDonations,
      maxAdmissibleStudents,
      currentlyAdmittedCount,
      remainingSpots,
      canAdmitMore,
      currency,
      nextSeatNeededAmount,
    };
  };

  // Admission Session Management
  const openCourseAdmission = async (
    courseId: string,
    sessionId?: string,
    options?: {
      applicationDeadline?: string;
      admissionOpenDate?: string;
      startDate?: string;
      admissionPolicy?: "fixed_session" | "rolling";
    },
  ) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;

    const sessions = course.admissionSessions
      ? [...course.admissionSessions]
      : [];
    let activeSession = sessionId
      ? sessions.find((s) => s.id === sessionId)
      : sessions.find((s) => s.status === "open");

    const applyOverrides = (s: AdmissionSession): AdmissionSession => ({
      ...s,
      status: "open",
      closedAt: undefined,
      sessionStartedAt: undefined,
      ...(options?.applicationDeadline !== undefined
        ? { applicationDeadline: options.applicationDeadline || undefined }
        : {}),
      ...(options?.admissionOpenDate !== undefined
        ? { admissionOpenDate: options.admissionOpenDate || undefined }
        : {}),
      ...(options?.startDate !== undefined
        ? { startDate: options.startDate || undefined }
        : {}),
      ...(options?.admissionPolicy !== undefined
        ? { admissionPolicy: options.admissionPolicy }
        : {}),
    });

    // If no active session exists or specified session not open, activate/open it
    if (!activeSession) {
      if (sessions.length > 0) {
        sessions[0] = applyOverrides(sessions[0]);
        activeSession = sessions[0];
      } else {
        const currentYear = new Date().getFullYear();
        const initialSession: AdmissionSession = {
          id: generateId("ses"),
          name: `${currentYear}/${currentYear + 1} Academic Session`,
          status: "open",
          admissionPolicy: options?.admissionPolicy,
          admissionOpenDate: options?.admissionOpenDate,
          startDate: options?.startDate || new Date().toISOString().split("T")[0],
          applicationDeadline: options?.applicationDeadline,
          createdAt: new Date().toISOString(),
        };
        sessions.push(initialSession);
        activeSession = initialSession;
      }
    } else {
      const updatedSessions = sessions.map((s) =>
        s.id === activeSession!.id ? applyOverrides(s) : s,
      );
      sessions.splice(0, sessions.length, ...updatedSessions);
      activeSession =
        sessions.find((s) => s.id === activeSession!.id) || activeSession;
    }

    const updates: Partial<Course> = {
      admissionStatus: "open",
      activeSessionId: activeSession.id,
      activeSessionName: activeSession.name,
      admissionSessions: sessions,
    };

    await updateCourse(courseId, updates);
  };

  const closeCourseAdmission = async (courseId: string) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;

    const nowIso = new Date().toISOString();
    const todayYmd = nowIso.split("T")[0];

    const sessions = (course.admissionSessions || []).map((s) =>
      s.id === course.activeSessionId
        ? {
            ...s,
            status: "closed" as const,
            closedAt: nowIso,
            sessionStartedAt: s.sessionStartedAt || nowIso,
            startDate: s.startDate || todayYmd,
          }
        : s,
    );

    const updates: Partial<Course> = {
      admissionStatus: "closed",
      admissionSessions: sessions,
    };

    await updateCourse(courseId, updates);
  };

  const createCourseAdmissionSession = async (
    courseId: string,
    sessionData: {
      name: string;
      admissionOpenDate?: string;
      startDate?: string;
      endDate?: string;
      applicationDeadline?: string;
      admissionPolicy?: "fixed_session" | "rolling";
      academicYear?: string;
      notes?: string;
      autoOpen?: boolean;
    },
  ) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;

    const newSessionId = generateId("ses");
    const autoOpen = sessionData.autoOpen !== false; // default true
    const nowIso = new Date().toISOString();

    const newSession: AdmissionSession = {
      id: newSessionId,
      name: sessionData.name.trim(),
      status: autoOpen ? "open" : "closed",
      admissionPolicy: sessionData.admissionPolicy,
      admissionOpenDate: sessionData.admissionOpenDate,
      startDate: sessionData.startDate,
      endDate: sessionData.endDate,
      applicationDeadline: sessionData.applicationDeadline,
      academicYear: sessionData.academicYear,
      notes: sessionData.notes,
      createdAt: nowIso,
      ...(!autoOpen
        ? {
            closedAt: nowIso,
            sessionStartedAt: nowIso,
          }
        : {}),
    };

    // If opening new session, close old active sessions and mark them started
    let sessions = course.admissionSessions
      ? [...course.admissionSessions]
      : [];
    if (autoOpen) {
      sessions = sessions.map((s) => ({
        ...s,
        status: "closed" as const,
        closedAt: s.closedAt || nowIso,
        sessionStartedAt: s.sessionStartedAt || nowIso,
      }));
    }
    sessions = [newSession, ...sessions];

    const updates: Partial<Course> = {
      admissionSessions: sessions,
      ...(autoOpen
        ? {
            admissionStatus: "open",
            activeSessionId: newSession.id,
            activeSessionName: newSession.name,
          }
        : {}),
    };

    await updateCourse(courseId, updates);
  };

  const updateCourseAdmissionSession = async (
    courseId: string,
    sessionId: string,
    updates: Partial<AdmissionSession>,
  ) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course || !course.admissionSessions) return;

    const sessions = course.admissionSessions.map((s) =>
      s.id === sessionId ? { ...s, ...updates } : s,
    );
    const updatedCourseData: Partial<Course> = { admissionSessions: sessions };

    if (updates.name && course.activeSessionId === sessionId) {
      updatedCourseData.activeSessionName = updates.name;
    }
    if (updates.status && course.activeSessionId === sessionId) {
      updatedCourseData.admissionStatus = updates.status;
    }

    await updateCourse(courseId, updatedCourseData);
  };

  // Org Join Requests (stored in backpack/{userId}.user.orgJoinRequests & org's backpack)
  const addOrgJoinRequest = async (req: OrgJoinRequest) => {
    const cleaned = sanitizeForFirestore(req);
    if (req.userId) {
      await updateBackpackUserField<OrgJoinRequest>(
        req.userId,
        "orgJoinRequests",
        (list) => [...list.filter((r) => r.id !== req.id), cleaned],
      );
    }
    if (req.orgId && req.orgId !== req.userId) {
      await updateBackpackUserField<OrgJoinRequest>(
        req.orgId,
        "orgJoinRequests",
        (list) => [...list.filter((r) => r.id !== req.id), cleaned],
      );
    }
    setOrgJoinRequests((prev) => [
      ...prev.filter((r) => r.id !== req.id),
      cleaned,
    ]);
  };

  const updateOrgJoinRequest = async (
    id: string,
    status: "approved" | "rejected",
  ) => {
    const req = orgJoinRequests.find((r) => r.id === id);
    if (req) {
      if (req.userId) {
        await updateBackpackUserField<OrgJoinRequest>(
          req.userId,
          "orgJoinRequests",
          (list) => list.map((r) => (r.id === id ? { ...r, status } : r)),
        );
      }
      if (req.orgId && req.orgId !== req.userId) {
        await updateBackpackUserField<OrgJoinRequest>(
          req.orgId,
          "orgJoinRequests",
          (list) => list.map((r) => (r.id === id ? { ...r, status } : r)),
        );
      }
      addNotification({
        userId: req.userId,
        title: `Member Join Request ${status.toUpperCase()}`,
        message: `Your request to join ${req.orgName} was ${status}.`,
        type: "info",
        linkUrl: `/dashboard`,
      });
    }
    setOrgJoinRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r)),
    );
  };

  // Org Members (stored in backpack/{orgId}.user.orgMembers and orgMembers collection)
  const addOrgMember = async (member: OrgMember) => {
    if (member.role === "instructor") {
      const isStudentAccount = allPlatformUsers.some(
        (u) =>
          (u.id === member.userId ||
            (member.email && u.email?.toLowerCase().trim() === member.email.toLowerCase().trim())) &&
          u.role === "student"
      );
      if (isStudentAccount) {
        throw new Error("Student accounts cannot be invited as instructors. Only registered instructor accounts can be appointed to teach.");
      }
    }
    if (member.role === "student") {
      const isInstructorAccount = allPlatformUsers.some(
        (u) =>
          (u.id === member.userId ||
            (member.email && u.email?.toLowerCase().trim() === member.email.toLowerCase().trim())) &&
          u.role === "instructor"
      );
      if (isInstructorAccount) {
        throw new Error("Instructor accounts cannot be enrolled as students. Only registered student accounts can apply or enroll in courses.");
      }
    }

    const cleaned = sanitizeForFirestore(member);
    const targetUid = member.orgId?.startsWith("org_")
      ? member.orgId.replace("org_", "")
      : member.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<OrgMember>(
        targetUid,
        "course.orgMembers",
        (list) => [...list.filter((m) => m.id !== member.id), cleaned],
      );
    }
    setOrgMembers((prev) => [
      ...prev.filter((m) => m.id !== member.id),
      cleaned,
    ]);

    if (member.status === "invited") {
      let invitedUserId = member.userId;
      if (!invitedUserId && member.email) {
        try {
          const q = query(collection(db, "backpack"));
          const snap = await getDocs(q);
          for (const docSnap of snap.docs) {
            const data = docSnap.data() as Record<string, any>;
            const userObj = getUserData(data);
            const pi =
              (userObj.personalInformation as Record<string, any>) || {};
            if (pi.email?.toLowerCase() === member.email.toLowerCase()) {
              invitedUserId = docSnap.id;
              break;
            }
          }
        } catch (err) {
          console.error("Error finding user by email:", err);
        }
      }

      if (invitedUserId) {
        addNotification({
          userId: invitedUserId,
          title: `Organisation Invite`,
          message: `You have been invited to join an organisation as a ${member.role}.`,
          type: "enrollment",
        });
      }
    }
  };

  const updateOrgMember = async (id: string, updates: Partial<OrgMember>) => {
    const member = orgMembers.find((m) => m.id === id);
    if (member && member.orgId) {
      const targetUid = member.orgId.startsWith("org_")
        ? member.orgId.replace("org_", "")
        : member.orgId;
      await updateBackpackUserField<OrgMember>(
        targetUid,
        "course.orgMembers",
        (list) => list.map((m) => (m.id === id ? { ...m, ...updates } : m)),
      );
    }
    setOrgMembers((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updates } : m)),
    );
  };

  const deleteOrgMember = async (id: string) => {
    const member = orgMembers.find((m) => m.id === id);
    if (member && member.orgId) {
      const targetUid = member.orgId.startsWith("org_")
        ? member.orgId.replace("org_", "")
        : member.orgId;
      await updateBackpackUserField<OrgMember>(
        targetUid,
        "course.orgMembers",
        (list) => list.filter((m) => m.id !== id),
      );
    }
    setOrgMembers((prev) => prev.filter((m) => m.id !== id));
  };

  // User Progress (stored in backpack/{userId}.user.userProgress)
  const updateProgress = async (progress: UserProgress) => {
    const progressId =
      progress.id || `prog_${progress.userId}_${progress.courseId}`;
    const cleaned = sanitizeForFirestore({ ...progress, id: progressId });

    if (progress.userId) {
      await updateBackpackUserField<UserProgress>(
        progress.userId,
        "course.userProgress",
        (list) => {
          const existingIdx = list.findIndex(
            (p) =>
              p.userId === progress.userId && p.courseId === progress.courseId,
          );
          if (existingIdx >= 0) {
            const updated = [...list];
            updated[existingIdx] = cleaned;
            return updated;
          }
          return [...list, cleaned];
        },
      );
    }

    setUserProgress((prev) => {
      const idx = prev.findIndex(
        (p) => p.userId === progress.userId && p.courseId === progress.courseId,
      );
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = cleaned;
        return updated;
      }
      return [...prev, cleaned];
    });
  };

  // Materials (stored in backpack/{targetId}.user.materials)
  const addMaterial = async (material: Material) => {
    const matId =
      material.id || `mat_${Math.random().toString(36).substring(2, 15)}`;
    const cleaned = sanitizeForFirestore({ ...material, id: matId });
    const targetUid = currentUser?.id || "";

    if (targetUid) {
      await updateBackpackUserField<Material>(
        targetUid,
        "course.materials",
        (list) => [...list, cleaned],
      );
    }
    setMaterials((prev) => [...prev, cleaned]);
  };

  const updateMaterial = async (id: string, updates: Partial<Material>) => {
    const targetUid = currentUser?.id || "";
    const existing = materials.find((m) => m.id === id);
    if (targetUid && existing) {
      await updateBackpackUserField<Material>(
        targetUid,
        "course.materials",
        (list) => list.map((m) => (m.id === id ? { ...m, ...updates } : m)),
      );
    }
    setMaterials((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updates } : m)),
    );
  };

  const deleteMaterial = async (id: string) => {
    const targetUid = currentUser?.id || "";

    // Optimistic update
    setMaterials((prev) => prev.filter((m) => m.id !== id));

    if (targetUid) {
      try {
        await updateBackpackUserField<Material>(
          targetUid,
          "course.materials",
          (list) => list.filter((m) => m.id !== id),
        );
      } catch (err) {
        console.error("Failed to delete material from backend:", err);
      }
    }
  };

  // Attendance Records (stored in backpack/{targetId}.user.course.attendance & cached locally)
  const addAttendanceRecord = async (record: AttendanceRecord) => {
    const attId = record.id || `att_${Date.now()}_${record.courseId}`;
    const targetUid = record.storageUid || currentUser?.id || "";
    const cleaned = sanitizeForFirestore({
      ...record,
      id: attId,
      ...(targetUid ? { storageUid: targetUid } : {}),
    });

    if (targetUid) {
      await updateBackpackUserField<AttendanceRecord>(
        targetUid,
        "course.attendance",
        (list) => [...list.filter((r) => r.id !== attId), cleaned],
      );
    }
    setAttendanceRecords((prev) => {
      const next = [...prev.filter((r) => r.id !== attId), cleaned];
      attendanceRecordsRef.current = next;
      try {
        localStorage.setItem("bp_cache_course.attendance", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const updateAttendanceRecord = async (
    id: string,
    updates: Partial<AttendanceRecord>,
  ) => {
    const existingRec = attendanceRecordsRef.current.find((r) => r.id === id);
    const targetUid =
      updates.storageUid || existingRec?.storageUid || currentUser?.id || "";
    const cleanedUpdates = sanitizeForFirestore(updates);

    if (targetUid) {
      await updateBackpackUserField<AttendanceRecord>(
        targetUid,
        "course.attendance",
        (list) =>
          list.map((r) => (r.id === id ? { ...r, ...cleanedUpdates } : r)),
      );
    }
    setAttendanceRecords((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, ...updates } : r));
      attendanceRecordsRef.current = next;
      try {
        localStorage.setItem("bp_cache_course.attendance", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const deleteAttendanceRecord = async (id: string) => {
    setAttendanceRecords((prev) => {
      const next = prev.filter((r) => r.id !== id);
      attendanceRecordsRef.current = next;
      try {
        localStorage.setItem("bp_cache_course.attendance", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

    try {
      await removeItemFromAllBackpackField<AttendanceRecord>(
        "course.attendance",
        id,
      );
    } catch (err) {
      console.error("Failed to delete attendance record from backend:", err);
    }
  };

  const recordLiveOnlineEngagement = async (params: {
    courseId: string;
    eventId?: string;
    orgId?: string;
    hostUid?: string;
    roomName?: string;
    courseTitle?: string;
    sessionTitle?: string;
    userId: string;
    userName: string;
    userEmail?: string;
    role: "student" | "instructor";
    participantRoleLabel?: string;
    durationMinutes: number;
    checkInTime?: string;
    checkOutTime?: string;
    location?: string;
    isLeaving?: boolean;
    endClass?: boolean;
  }) => {
    const nowMs = Date.now();
    const today = new Date().toISOString().split("T")[0];
    const matchedEvent =
      (params.eventId
        ? appEvents.find((e) => e.id === params.eventId)
        : undefined) ||
      appEvents.find((e) => e.id === params.courseId) ||
      (params.roomName
        ? appEvents.find((e) => e.roomName && e.roomName === params.roomName)
        : undefined);
    const matchedCourse = courses.find((c) => c.id === params.courseId);

    const resolvedEventId = params.eventId || matchedEvent?.id;
    const resolvedOrgId =
      params.orgId ||
      matchedEvent?.orgId ||
      matchedCourse?.orgId ||
      matchedEvent?.createdBy?.id;
    const resolvedTitle =
      params.courseTitle ||
      matchedEvent?.title ||
      matchedCourse?.title ||
      (resolvedEventId ? "Live Event" : "Online Course");
    const sessionTitle =
      params.sessionTitle ||
      (matchedEvent
        ? `Live Event: ${matchedEvent.title}`
        : "Live Online Class Session");
    const duration = Math.max(1, Math.round(params.durationMinutes));
    const nowTime = new Date(nowMs).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const matchesSessionTarget = (r: AttendanceRecord) =>
      (Boolean(resolvedEventId) && r.eventId === resolvedEventId) ||
      r.courseId === params.courseId ||
      (Boolean(params.roomName) && r.roomName === params.roomName);

    const pickMatchingRecord = (
      list: AttendanceRecord[],
    ): AttendanceRecord | undefined => {
      // 1. Always match an active live session for today first
      const liveMatch = list.find(
        (r) =>
          matchesSessionTarget(r) &&
          r.date === today &&
          r.sessionStatus === "live",
      );
      if (liveMatch) return liveMatch;

      // 2. If leaving or ending, also update the latest today session where this user already checked in
      if (params.isLeaving || params.endClass) {
        const candidates = list.filter(
          (r) =>
            matchesSessionTarget(r) &&
            r.date === today &&
            (r.entries || []).some((e) => e.userId === params.userId),
        );
        if (candidates.length > 0) {
          return candidates[candidates.length - 1];
        }
      }
      return undefined;
    };

    const cachedExisting = pickMatchingRecord(attendanceRecordsRef.current);
    const storageTargetUid =
      params.hostUid ||
      cachedExisting?.storageUid ||
      matchedEvent?.storageUid ||
      matchedEvent?.orgId ||
      matchedEvent?.createdBy?.id ||
      matchedCourse?.orgId ||
      matchedCourse?.createdBy ||
      currentUser?.id ||
      "";

    const newEntry: AttendanceEntry = sanitizeForFirestore({
      id: `entry_${params.userId}_${nowMs}`,
      userId: params.userId,
      userName: params.userName,
      userEmail: params.userEmail,
      role: params.role,
      participantType: "online",
      participantRoleLabel: params.participantRoleLabel,
      status: "present",
      activeInClass: !params.isLeaving && !params.endClass,
      checkInTime: params.checkInTime || nowTime,
      checkInMs: nowMs,
      checkOutTime:
        params.isLeaving || params.endClass
          ? params.checkOutTime || nowTime
          : undefined,
      checkOutMs: params.isLeaving || params.endClass ? nowMs : undefined,
      movements: [
        {
          action: "in",
          time: params.checkInTime || nowTime,
          timestampMs: nowMs,
          channel: "online",
        },
        ...(params.isLeaving || params.endClass
          ? [
              {
                action: "out" as const,
                time: params.checkOutTime || nowTime,
                timestampMs: nowMs,
                channel: "online" as const,
              },
            ]
          : []),
      ],
      durationMinutes: duration,
      location: params.location || "Online Live Classroom",
      method: "live_online",
    });

    const mergeIntoList = (
      sourceList: AttendanceRecord[],
    ): { updatedList: AttendanceRecord[]; saved: AttendanceRecord } => {
      const existing = pickMatchingRecord(sourceList);

      if (existing && existing.id) {
        const existingEntries = existing.entries || [];
        const entryIdx = existingEntries.findIndex(
          (e) => e.userId === params.userId,
        );
        let updatedEntries: AttendanceEntry[];

        if (entryIdx >= 0) {
          const cur = existingEntries[entryIdx];
          updatedEntries = [...existingEntries];
          const prevMovements = cur.movements || [];
          const updatedMovements = [...prevMovements];
          if (
            (params.isLeaving || params.endClass) &&
            cur.activeInClass !== false
          ) {
            updatedMovements.push({
              action: "out",
              time: params.checkOutTime || nowTime,
              timestampMs: nowMs,
              channel: "online",
            });
          } else if (
            !params.isLeaving &&
            !params.endClass &&
            cur.activeInClass === false
          ) {
            updatedMovements.push({
              action: "in",
              time: params.checkInTime || nowTime,
              timestampMs: nowMs,
              channel: "online",
            });
          }
          updatedEntries[entryIdx] = sanitizeForFirestore({
            ...cur,
            userName: params.userName || cur.userName,
            userEmail: params.userEmail || cur.userEmail,
            participantType: cur.participantType || "online",
            participantRoleLabel:
              params.participantRoleLabel || cur.participantRoleLabel,
            activeInClass: !params.isLeaving && !params.endClass,
            checkOutTime:
              params.isLeaving || params.endClass
                ? params.checkOutTime || nowTime
                : undefined,
            checkOutMs:
              params.isLeaving || params.endClass ? nowMs : undefined,
            movements: updatedMovements,
            durationMinutes: Math.max(cur.durationMinutes || 0, duration),
            status: "present",
          });
        } else {
          updatedEntries = [...existingEntries, newEntry];
        }

        // If host/instructor ends the live class or event, check out everyone still active
        if (params.endClass) {
          updatedEntries = updatedEntries.map((entry) => {
            if (
              entry.activeInClass ||
              (entry.status === "present" && !entry.checkOutTime)
            ) {
              const elapsed = entry.checkInMs
                ? Math.max(1, Math.round((nowMs - entry.checkInMs) / 60000))
                : entry.durationMinutes || duration;
              return sanitizeForFirestore({
                ...entry,
                activeInClass: false,
                checkOutTime: nowTime,
                checkOutMs: nowMs,
                durationMinutes: Math.max(entry.durationMinutes || 0, elapsed),
                movements: [
                  ...(entry.movements || []),
                  {
                    action: "out" as const,
                    time: nowTime,
                    timestampMs: nowMs,
                    channel: entry.participantType || "online",
                  },
                ],
              });
            }
            return entry;
          });
        }

        const totalMins = updatedEntries.reduce(
          (acc, curr) => acc + (curr.durationMinutes || 0),
          0,
        );
        const avgMins =
          updatedEntries.length > 0
            ? Math.round(totalMins / updatedEntries.length)
            : 0;

        const anyStillActive =
          updatedEntries.some((e) => e.activeInClass === true && !e.checkOutTime) ||
          Boolean(
            params.role !== "instructor" &&
              existing.instructorEngagement?.activeInClass === true &&
              !existing.instructorEngagement?.checkOutTime,
          );

        const shouldEndSession =
          Boolean(params.endClass) ||
          (Boolean(params.isLeaving) && !anyStillActive);

        const nextSessionStatus: "live" | "ended" = shouldEndSession
          ? "ended"
          : existing.sessionStatus === "ended"
          ? "ended"
          : "live";

        const resolvedEndTime =
          nextSessionStatus === "ended"
            ? existing.endTime || params.checkOutTime || nowTime
            : undefined;
        const resolvedEndMs =
          nextSessionStatus === "ended" ? existing.endMs || nowMs : undefined;

        const updatedRecord: AttendanceRecord = sanitizeForFirestore({
          ...existing,
          eventId: existing.eventId || resolvedEventId,
          roomName: existing.roomName || params.roomName,
          hostId: existing.hostId || matchedEvent?.createdBy?.id,
          storageUid: existing.storageUid || storageTargetUid || undefined,
          orgId: existing.orgId || resolvedOrgId,
          courseTitle: existing.courseTitle || resolvedTitle,
          entries: updatedEntries,
          sessionStatus: nextSessionStatus,
          ...(resolvedEndTime ? { endTime: resolvedEndTime } : {}),
          ...(resolvedEndMs ? { endMs: resolvedEndMs } : {}),
          records: {
            ...(existing.records || {}),
            [params.userId]: true,
          },
          totalAttendees: updatedEntries.filter(
            (e) => e.status === "present" || e.status === "late",
          ).length,
          avgEngagementMinutes: avgMins,
          updatedAt: new Date().toISOString(),
          ...(params.role === "instructor"
            ? {
                instructorEngagement: {
                  ...(existing.instructorEngagement || {}),
                  instructorId: params.userId,
                  instructorName: params.userName,
                  participantType:
                    existing.instructorEngagement?.participantType || "online",
                  activeInClass: !params.isLeaving && !params.endClass,
                  checkInTime:
                    existing.instructorEngagement?.checkInTime ||
                    params.checkInTime ||
                    nowTime,
                  checkInMs:
                    existing.instructorEngagement?.checkInMs || nowMs,
                  checkOutTime:
                    params.isLeaving || params.endClass
                      ? params.checkOutTime || nowTime
                      : undefined,
                  checkOutMs:
                    params.isLeaving || params.endClass ? nowMs : undefined,
                  durationMinutes: Math.max(
                    existing.instructorEngagement?.durationMinutes || 0,
                    duration,
                  ),
                  status: "present" as const,
                },
              }
            : {}),
        });

        return {
          updatedList: sourceList.map((r) =>
            r.id === existing.id ? updatedRecord : r,
          ),
          saved: updatedRecord,
        };
      }

      const newRecId = `att_online_${nowMs}_${resolvedEventId || params.courseId}`;
      const newRecord: AttendanceRecord = sanitizeForFirestore({
        id: newRecId,
        courseId: params.courseId,
        courseTitle: resolvedTitle,
        eventId: resolvedEventId,
        roomName: params.roomName,
        hostId: matchedEvent?.createdBy?.id,
        storageUid: storageTargetUid || undefined,
        orgId: resolvedOrgId,
        date: today,
        mode: "online",
        sessionStatus: params.endClass || params.isLeaving ? "ended" : "live",
        sessionTitle,
        location: params.location || "Online Live Classroom",
        startTime: params.checkInTime || nowTime,
        startMs: nowMs,
        endTime:
          params.endClass || params.isLeaving
            ? params.checkOutTime || nowTime
            : undefined,
        endMs: params.endClass || params.isLeaving ? nowMs : undefined,
        expectedDurationMinutes: duration,
        entries: [newEntry],
        records: {
          [params.userId]: true,
        },
        totalAttendees: 1,
        avgEngagementMinutes: duration,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...(params.role === "instructor"
          ? {
              instructorEngagement: {
                instructorId: params.userId,
                instructorName: params.userName,
                participantType: "online",
                activeInClass: !params.isLeaving && !params.endClass,
                checkInTime: params.checkInTime || nowTime,
                checkInMs: nowMs,
                checkOutTime:
                  params.isLeaving || params.endClass
                    ? params.checkOutTime || nowTime
                    : undefined,
                checkOutMs:
                  params.isLeaving || params.endClass ? nowMs : undefined,
                durationMinutes: duration,
                status: "present",
              },
            }
          : {}),
      });

      return {
        updatedList: [...sourceList, newRecord],
        saved: newRecord,
      };
    };

    let savedRecord: AttendanceRecord | null = null;
    if (storageTargetUid) {
      await updateBackpackUserField<AttendanceRecord>(
        storageTargetUid,
        "course.attendance",
        (backendList) => {
          const { updatedList, saved } = mergeIntoList(backendList);
          savedRecord = saved;
          return updatedList;
        },
      );
    }

    if (!savedRecord) {
      const { saved } = mergeIntoList(attendanceRecordsRef.current);
      savedRecord = saved;
    }

    const finalRecord = savedRecord;
    if (finalRecord) {
      setAttendanceRecords((prev) => {
        const next = [
          ...prev.filter((r) => r.id !== finalRecord.id),
          finalRecord,
        ];
        attendanceRecordsRef.current = next;
        try {
          localStorage.setItem(
            "bp_cache_course.attendance",
            JSON.stringify(next),
          );
        } catch {
          /* ignore */
        }
        return next;
      });
    }
  };

  // School Gate Clock-In & Clock-Out (Morning arrival, exits/re-entries during day, departure)
  const computeGateMinutes = (movements: GateLogRecord["movements"]): number => {
    let totalMs = 0;
    let openInMs: number | null = null;
    for (const mv of movements) {
      if (mv.type === "in") {
        if (openInMs === null) openInMs = mv.timestampMs;
      } else if (mv.type === "out") {
        if (openInMs !== null) {
          totalMs += Math.max(0, mv.timestampMs - openInMs);
          openInMs = null;
        }
      }
    }
    return Math.round(totalMs / 60000);
  };

  const persistGateLog = async (record: GateLogRecord) => {
    const cleaned = sanitizeForFirestore(record);
    const targetUid = currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<GateLogRecord>(
        targetUid,
        "school.gateLogs",
        (list) => [...list.filter((g) => g.id !== cleaned.id), cleaned],
      );
    }
    setGateLogs((prev) => {
      const next = [...prev.filter((g) => g.id !== cleaned.id), cleaned];
      try {
        localStorage.setItem("bp_cache_school.gateLogs", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const gateClockIn = async (params: {
    orgId: string;
    personId: string;
    personName: string;
    personEmail?: string;
    personRole: "teacher" | "student";
    personType?: "online" | "offline";
    location?: string;
    note?: string;
  }): Promise<GateLogRecord> => {
    const now = new Date();
    const nowMs = now.getTime();
    const today = now.toISOString().split("T")[0];
    const timeDisplay = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const existing = gateLogs.find(
      (g) => g.personId === params.personId && g.date === today,
    );

    const newMovement = {
      id: `mv_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      type: "in" as const,
      timestampMs: nowMs,
      timeDisplay,
      location: params.location || "Main School Gate",
      note: params.note,
      recordedBy: currentUser?.name || params.personName,
    };

    if (existing) {
      const updatedMovements = [...(existing.movements || []), newMovement];
      const updated: GateLogRecord = {
        ...existing,
        status: "on_campus",
        firstArrivalTime: existing.firstArrivalTime || timeDisplay,
        movements: updatedMovements,
        totalCampusMinutes: computeGateMinutes(updatedMovements),
        location: params.location || existing.location || "Main School Gate",
        updatedAt: now.toISOString(),
      };
      await persistGateLog(updated);
      return updated;
    }

    const created: GateLogRecord = {
      id: `gate_${today}_${params.personId}`,
      orgId: params.orgId,
      date: today,
      personId: params.personId,
      personName: params.personName,
      personEmail: params.personEmail,
      personRole: params.personRole,
      personType: params.personType || "online",
      status: "on_campus",
      firstArrivalTime: timeDisplay,
      movements: [newMovement],
      totalCampusMinutes: 0,
      location: params.location || "Main School Gate",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    await persistGateLog(created);
    return created;
  };

  const gateClockOut = async (params: {
    orgId: string;
    personId: string;
    personName?: string;
    location?: string;
    note?: string;
  }): Promise<GateLogRecord | null> => {
    const now = new Date();
    const nowMs = now.getTime();
    const today = now.toISOString().split("T")[0];
    const timeDisplay = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const existing = gateLogs.find(
      (g) => g.personId === params.personId && g.date === today,
    );

    if (!existing) {
      // If someone clocks out without prior gate-in today, create a closing record safely
      const created: GateLogRecord = {
        id: `gate_${today}_${params.personId}`,
        orgId: params.orgId,
        date: today,
        personId: params.personId,
        personName: params.personName || "Member",
        personRole: "student",
        status: "left_campus",
        lastCheckOutTime: timeDisplay,
        movements: [
          {
            id: `mv_${nowMs}`,
            type: "out",
            timestampMs: nowMs,
            timeDisplay,
            location: params.location || "Main School Gate",
            note: params.note,
            recordedBy: currentUser?.name || params.personName,
          },
        ],
        totalCampusMinutes: 0,
        location: params.location || "Main School Gate",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
      await persistGateLog(created);
      return created;
    }

    const outMovement = {
      id: `mv_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
      type: "out" as const,
      timestampMs: nowMs,
      timeDisplay,
      location: params.location || existing.location || "Main School Gate",
      note: params.note,
      recordedBy: currentUser?.name || existing.personName,
    };

    const updatedMovements = [...(existing.movements || []), outMovement];
    const updated: GateLogRecord = {
      ...existing,
      status: "left_campus",
      lastCheckOutTime: timeDisplay,
      movements: updatedMovements,
      totalCampusMinutes: Math.max(1, computeGateMinutes(updatedMovements)),
      updatedAt: now.toISOString(),
    };

    await persistGateLog(updated);
    return updated;
  };

  const deleteGateLog = async (id: string) => {
    setGateLogs((prev) => {
      const next = prev.filter((g) => g.id !== id);
      try {
        localStorage.setItem("bp_cache_school.gateLogs", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    await removeItemFromAllBackpackField<GateLogRecord>(
      "school.gateLogs",
      id,
    ).catch(console.error);
  };

  // Offline / Physical Campus Student Roster (merged alongside automatic online enrollments)
  const addOfflineRosterStudent = async (
    student: Omit<OfflineRosterStudent, "id" | "addedAt" | "studentType">,
  ): Promise<OfflineRosterStudent> => {
    const record: OfflineRosterStudent = {
      ...student,
      id: `ext_stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      studentType: "offline",
      addedAt: new Date().toISOString(),
    };
    const cleaned = sanitizeForFirestore(record);
    const targetUid = currentUser?.id || "";

    if (targetUid) {
      await updateBackpackUserField<OfflineRosterStudent>(
        targetUid,
        "course.offlineRosterStudents",
        (list) => [...list.filter((s) => s.id !== cleaned.id), cleaned],
      );
    }
    setOfflineRosterStudents((prev) => {
      const next = [...prev.filter((s) => s.id !== cleaned.id), cleaned];
      try {
        localStorage.setItem(
          "bp_cache_course.offlineRosterStudents",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
    return record;
  };

  const addOfflineRosterStudentsBatch = async (
    students: Array<Omit<OfflineRosterStudent, "id" | "addedAt" | "studentType">>,
  ): Promise<OfflineRosterStudent[]> => {
    if (students.length === 0) return [];
    const nowTs = Date.now();
    const nowIso = new Date().toISOString();
    const records: OfflineRosterStudent[] = students.map((student, idx) =>
      sanitizeForFirestore({
        ...student,
        id: `ext_stu_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        studentType: "offline" as const,
        addedAt: nowIso,
      }),
    );

    const targetUid = currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<OfflineRosterStudent>(
        targetUid,
        "course.offlineRosterStudents",
        (list) => {
          const existingKeys = new Set(
            list.map((s) => `${s.courseId}::${(s.code || s.email || s.name).trim().toLowerCase()}`),
          );
          const fresh = records.filter(
            (r) => !existingKeys.has(`${r.courseId}::${(r.code || r.email || r.name).trim().toLowerCase()}`),
          );
          return [...list, ...fresh];
        },
      );
    }

    setOfflineRosterStudents((prev) => {
      const existingKeys = new Set(
        prev.map((s) => `${s.courseId}::${(s.code || s.email || s.name).trim().toLowerCase()}`),
      );
      const fresh = records.filter(
        (r) => !existingKeys.has(`${r.courseId}::${(r.code || r.email || r.name).trim().toLowerCase()}`),
      );
      const next = [...prev, ...fresh];
      try {
        localStorage.setItem(
          "bp_cache_course.offlineRosterStudents",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });

    return records;
  };

  const removeOfflineRosterStudent = async (id: string) => {
    setOfflineRosterStudents((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try {
        localStorage.setItem(
          "bp_cache_course.offlineRosterStudents",
          JSON.stringify(next),
        );
        // Clean legacy per-course offline student keys too
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith("backpack_custom_students_")) {
            const raw = localStorage.getItem(k);
            if (raw) {
              const arr = JSON.parse(raw) as Array<{ id: string }>;
              if (Array.isArray(arr) && arr.some((s) => s.id === id)) {
                localStorage.setItem(
                  k,
                  JSON.stringify(arr.filter((s) => s.id !== id)),
                );
              }
            }
          }
        }
      } catch {
        /* ignore */
      }
      return next;
    });
    await removeItemFromAllBackpackField<OfflineRosterStudent>(
      "course.offlineRosterStudents",
      id,
    ).catch(console.error);
  };

  // School-Wide Offline Members (Offline Teachers & Students for Gate Terminal)
  const addSchoolOfflineMember = async (
    member: Omit<SchoolOfflineMember, "id" | "addedAt">,
  ): Promise<SchoolOfflineMember> => {
    const record: SchoolOfflineMember = {
      ...member,
      id: `sch_off_${member.role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      addedAt: new Date().toISOString(),
    };
    const cleaned = sanitizeForFirestore(record);
    const targetUid = currentUser?.id || "";

    if (targetUid) {
      await updateBackpackUserField<SchoolOfflineMember>(
        targetUid,
        "school.offlineMembers",
        (list) => [...list.filter((m) => m.id !== cleaned.id), cleaned],
      );
    }
    setSchoolOfflineMembers((prev) => {
      const next = [...prev.filter((m) => m.id !== cleaned.id), cleaned];
      try {
        localStorage.setItem("bp_cache_school.offlineMembers", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    return record;
  };

  const addSchoolOfflineMembersBatch = async (
    members: Array<Omit<SchoolOfflineMember, "id" | "addedAt">>,
  ): Promise<SchoolOfflineMember[]> => {
    if (members.length === 0) return [];
    const nowTs = Date.now();
    const nowIso = new Date().toISOString();
    const records: SchoolOfflineMember[] = members.map((member, idx) =>
      sanitizeForFirestore({
        ...member,
        id: `sch_off_${member.role}_${nowTs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        addedAt: nowIso,
      }),
    );

    const targetUid = currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<SchoolOfflineMember>(
        targetUid,
        "school.offlineMembers",
        (list) => {
          const existingKeys = new Set(
            list.map((m) => `${m.role}::${(m.code || m.email || m.name).trim().toLowerCase()}`),
          );
          const fresh = records.filter(
            (r) => !existingKeys.has(`${r.role}::${(r.code || r.email || r.name).trim().toLowerCase()}`),
          );
          return [...list, ...fresh];
        },
      );
    }

    setSchoolOfflineMembers((prev) => {
      const existingKeys = new Set(
        prev.map((m) => `${m.role}::${(m.code || m.email || m.name).trim().toLowerCase()}`),
      );
      const fresh = records.filter(
        (r) => !existingKeys.has(`${r.role}::${(r.code || r.email || r.name).trim().toLowerCase()}`),
      );
      const next = [...prev, ...fresh];
      try {
        localStorage.setItem("bp_cache_school.offlineMembers", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

    return records;
  };

  const removeSchoolOfflineMember = async (id: string) => {
    setSchoolOfflineMembers((prev) => {
      const next = prev.filter((m) => m.id !== id);
      try {
        localStorage.setItem("bp_cache_school.offlineMembers", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    await removeItemFromAllBackpackField<SchoolOfflineMember>(
      "school.offlineMembers",
      id,
    ).catch(console.error);
  };

  // Resolve owning organization document ID in backpack collection
  const resolvePayrollOrgDocUid = (orgId?: string) => {
    const matched = organizations.find(
      (o) =>
        o.id === orgId ||
        o.ownerId === orgId ||
        (currentUser?.orgId &&
          (o.id === currentUser.orgId || o.ownerId === currentUser.orgId)) ||
        (currentUser?.id && (o.ownerId === currentUser.id || o.id === currentUser.id)),
    );
    return (
      matched?.ownerId ||
      matched?.id ||
      orgId ||
      currentUser?.orgId ||
      currentUser?.id ||
      ""
    );
  };

  const savePayrollRecipient = async (recipient: InstructorPayrollRecipient) => {
    const cleaned = sanitizeForFirestore(recipient);
    const targetUid = resolvePayrollOrgDocUid(recipient.orgId);

    if (targetUid) {
      await updateBackpackUserField<InstructorPayrollRecipient>(
        targetUid,
        "school.instructorPayrollRecipients",
        (list) => [...list.filter((r) => r.id !== cleaned.id), cleaned],
      );
    }

    setPayrollRecipients((prev) => {
      const next = [...prev.filter((r) => r.id !== cleaned.id), cleaned];
      try {
        localStorage.setItem(
          "bp_cache_school.instructorPayrollRecipients",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const removePayrollRecipient = async (id: string) => {
    setPayrollRecipients((prev) => {
      const next = prev.filter((r) => r.id !== id);
      try {
        localStorage.setItem(
          "bp_cache_school.instructorPayrollRecipients",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
    await removeItemFromAllBackpackField<InstructorPayrollRecipient>(
      "school.instructorPayrollRecipients",
      id,
    ).catch(console.error);
  };

  const savePayrollSplitGroup = async (group: PayrollSplitGroup) => {
    const cleaned = sanitizeForFirestore(group);
    const targetUid = resolvePayrollOrgDocUid(group.orgId);

    if (targetUid) {
      await updateBackpackUserField<PayrollSplitGroup>(
        targetUid,
        "school.payrollSplitGroups",
        (list) => [...list.filter((g) => g.id !== cleaned.id), cleaned],
      );
    }

    setPayrollSplitGroups((prev) => {
      const next = [...prev.filter((g) => g.id !== cleaned.id), cleaned];
      try {
        localStorage.setItem(
          "bp_cache_school.payrollSplitGroups",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const deletePayrollSplitGroup = async (id: string) => {
    setPayrollSplitGroups((prev) => {
      const next = prev.filter((g) => g.id !== id);
      try {
        localStorage.setItem(
          "bp_cache_school.payrollSplitGroups",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
    await removeItemFromAllBackpackField<PayrollSplitGroup>(
      "school.payrollSplitGroups",
      id,
    ).catch(console.error);
  };

  // Complete Subaccount Removal Pipeline:
  // 1. Deactivate subaccount in Paystack via Secret Key through keysafe-ntia.onrender.com & remove from Paystack split groups
  // 2. Remove the subaccount code from all transaction split configs & payroll recipients in Firestore + state
  // 3. Delete paystackSubaccount from Firestore user/org documents and frontend state
  const deletePaystackSubaccount = async (
    subaccountCode: string,
    targetUserId?: string,
  ): Promise<{
    deactivatedRemotely: boolean;
    updatedSplitsCount: number;
    message: string;
  }> => {
    const cleanCode = String(subaccountCode || "").trim();
    if (!cleanCode) {
      return {
        deactivatedRemotely: false,
        updatedSplitsCount: 0,
        message: "No subaccount code specified.",
      };
    }

    // 1. Inspect all transaction split configurations referencing this subaccount
    const affectedGroups = payrollSplitGroups.filter((g) =>
      g.members?.some((m) => m.subaccountCode === cleanCode),
    );

    const splitGroupsPayload = affectedGroups.map((g) => {
      const remaining = (g.members || []).filter(
        (m) => m.subaccountCode !== cleanCode,
      );
      return {
        paystackSplitId: g.paystackSplitId,
        splitCode: g.splitCode,
        remainingSubaccounts: remaining.map((m) => ({
          subaccount: m.subaccountCode,
          share:
            g.type === "flat"
              ? Math.round((m.amount || 0) * 100)
              : Math.round(m.sharePercentage || 0),
        })),
      };
    });

    // Deactivate on Paystack + remove from Paystack split configs via KeySafe proxy
    let gatewayRes: {
      success: boolean;
      deactivatedRemotely?: boolean;
      updatedSplitsCount?: number;
      message?: string;
    } = { success: false };

    try {
      gatewayRes = await deactivateAndDeleteSubaccount(
        cleanCode,
        splitGroupsPayload,
      );
    } catch (err) {
      console.warn("Gateway subaccount deactivation notice:", err);
    }

    // 2. Remove subaccount code from local & Firestore transaction split configurations
    for (const grp of affectedGroups) {
      const remainingMembers = (grp.members || []).filter(
        (m) => m.subaccountCode !== cleanCode,
      );
      if (remainingMembers.length < 2) {
        await deletePayrollSplitGroup(grp.id);
      } else {
        const updatedTotal =
          grp.type === "flat"
            ? remainingMembers.reduce((sum, m) => sum + (m.amount || 0), 0)
            : grp.totalAmount;
        await savePayrollSplitGroup({
          ...grp,
          members: remainingMembers,
          totalAmount: updatedTotal,
        });
      }
    }

    // Remove any stored payroll recipients referencing this subaccountCode
    const affectedRecipients = payrollRecipients.filter(
      (r) => r.subaccountCode === cleanCode,
    );
    for (const rec of affectedRecipients) {
      await removePayrollRecipient(rec.id);
    }

    // 3. Delete paystackSubaccount from every matching Firestore backpack document
    const candidateDocIds = new Set<string>();
    if (targetUserId) candidateDocIds.add(targetUserId);
    allUsers
      .filter((u) => u.paystackSubaccount?.subaccount_code === cleanCode)
      .forEach((u) => candidateDocIds.add(u.id));
    organizations
      .filter((o) => o.paystackSubaccount?.subaccount_code === cleanCode)
      .forEach((o) => {
        if (o.ownerId) candidateDocIds.add(o.ownerId);
        if (o.id) candidateDocIds.add(o.id);
      });

    for (const uid of candidateDocIds) {
      await updateBackpackPersonalInfo(uid, {
        paystackSubaccount: null,
      });
    }

    // Also scan Firestore backpack docs for any residual reference to this subaccount code
    try {
      const snap = await getDocs(collection(db, "backpack"));
      const cleanupOps: Promise<unknown>[] = [];
      snap.docs.forEach((d) => {
        const userObj = getUserData(d.data());
        const personalInfo = (userObj.personalInformation || {}) as Record<
          string,
          unknown
        >;
        const sub = personalInfo.paystackSubaccount as
          | { subaccount_code?: string }
          | undefined;
        if (sub?.subaccount_code === cleanCode && !candidateDocIds.has(d.id)) {
          cleanupOps.push(
            updateBackpackPersonalInfo(d.id, { paystackSubaccount: null }),
          );
        }
      });
      await Promise.all(cleanupOps);
    } catch (scanErr) {
      console.warn("Firestore residual subaccount scan notice:", scanErr);
    }

    // 4. Clear subaccount from frontend React state (organizations & allUsers)
    setOrganizations((prev) =>
      prev.map((o) => {
        if (
          o.paystackSubaccount?.subaccount_code === cleanCode ||
          (targetUserId && (o.id === targetUserId || o.ownerId === targetUserId))
        ) {
          const copy = { ...o };
          delete copy.paystackSubaccount;
          return copy;
        }
        return o;
      }),
    );
    setAllUsers((prev) =>
      prev.map((u) => {
        if (
          u.paystackSubaccount?.subaccount_code === cleanCode ||
          (targetUserId && u.id === targetUserId)
        ) {
          const copy = { ...u };
          delete copy.paystackSubaccount;
          return copy;
        }
        return u;
      }),
    );

    return {
      deactivatedRemotely: Boolean(gatewayRes.deactivatedRemotely),
      updatedSplitsCount: affectedGroups.length,
      message:
        gatewayRes.message ||
        "Payout bank account deleted from app & Firestore, removed from split configurations, and deactivated.",
    };
  };

  const savePayrollPayslips = async (
    orgId: string,
    payslips: PayrollPayslip[],
  ) => {
    if (!Array.isArray(payslips) || payslips.length === 0) return;
    const cleaned = payslips.map((p) => sanitizeForFirestore(p));
    const targetUid = resolvePayrollOrgDocUid(orgId);
    const incomingIds = new Set(cleaned.map((p) => p.id));

    if (targetUid) {
      await updateBackpackUserField<PayrollPayslip>(
        targetUid,
        "school.payrollPayslips",
        (list) => [...cleaned, ...list.filter((p) => !incomingIds.has(p.id))],
      );
    }

    setPayrollPayslips((prev) => {
      const next = [...cleaned, ...prev.filter((p) => !incomingIds.has(p.id))];
      try {
        localStorage.setItem(
          "bp_cache_school.payrollPayslips",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const recordPayrollDisbursement = async (disbursement: PayrollDisbursement) => {
    const cleaned = sanitizeForFirestore(disbursement);
    const targetUid = resolvePayrollOrgDocUid(disbursement.orgId);

    if (targetUid) {
      await updateBackpackUserField<PayrollDisbursement>(
        targetUid,
        "school.payrollDisbursements",
        (list) => [
          cleaned,
          ...list.filter(
            (d) => d.id !== cleaned.id && d.reference !== cleaned.reference,
          ),
        ],
      );
    }

    setPayrollDisbursements((prev) => {
      const next = [
        cleaned,
        ...prev.filter(
          (d) => d.id !== cleaned.id && d.reference !== cleaned.reference,
        ),
      ];
      try {
        localStorage.setItem(
          "bp_cache_school.payrollDisbursements",
          JSON.stringify(next),
        );
      } catch {
        /* ignore */
      }
      return next;
    });

    if (cleaned.payslips && cleaned.payslips.length > 0) {
      await savePayrollPayslips(cleaned.orgId, cleaned.payslips);
    }

    if (cleaned.status === "success") {
      for (const rec of cleaned.recipients) {
        const matchedUser = allUsers.find(
          (u) =>
            u.id === rec.instructorId ||
            (rec.instructorEmail &&
              u.email?.toLowerCase() === rec.instructorEmail.toLowerCase()),
        );
        if (matchedUser && matchedUser.id !== currentUser?.id) {
          addNotification({
            userId: matchedUser.id,
            title: `Salary Payment & Digital Payslip Ready`,
            message: `${cleaned.currency} ${rec.amount.toLocaleString()} has been confirmed for direct settlement to your bank account${rec.bankName ? ` (${rec.bankName})` : ""} (Ref: ${cleaned.reference}). View your digital payslip on the Payroll page.`,
            type: "info",
            linkUrl: "/payroll",
          });
        }
      }
    }
  };

  // Teacher Work Hours & Duty Records (stored in backpack/{targetId}.user.teacher.duty & cached locally)
  const addTeacherDutyRecord = async (record: TeacherDutyRecord) => {
    const dutyId = record.id || `duty_${Date.now()}_${record.teacherId}`;
    const cleaned = sanitizeForFirestore({ ...record, id: dutyId });
    const targetUid = currentUser?.id || "";

    if (targetUid) {
      await updateBackpackUserField<TeacherDutyRecord>(
        targetUid,
        "teacher.duty",
        (list) => [...list.filter((r) => r.id !== dutyId), cleaned],
      );
    }
    setTeacherDutyRecords((prev) => {
      const next = [...prev.filter((r) => r.id !== dutyId), cleaned];
      try {
        localStorage.setItem("bp_cache_teacher.duty", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const updateTeacherDutyRecord = async (
    id: string,
    updates: Partial<TeacherDutyRecord>,
  ) => {
    const targetUid = currentUser?.id || "";
    const cleanedUpdates = sanitizeForFirestore({
      ...updates,
      updatedAt: new Date().toISOString(),
    });

    if (targetUid) {
      await updateBackpackUserField<TeacherDutyRecord>(
        targetUid,
        "teacher.duty",
        (list) =>
          list.map((r) => (r.id === id ? { ...r, ...cleanedUpdates } : r)),
      );
    }
    setTeacherDutyRecords((prev) => {
      const next = prev.map((r) =>
        r.id === id ? { ...r, ...cleanedUpdates } : r,
      );
      try {
        localStorage.setItem("bp_cache_teacher.duty", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const checkInTeacherDuty = async (params: {
    teacherId: string;
    teacherName: string;
    teacherEmail?: string;
    orgId: string;
    mode: "physical" | "online" | "hybrid";
    location?: string;
    dutyType: TeacherDutyType;
    workNotes?: string;
    courseId?: string;
    courseTitle?: string;
  }): Promise<TeacherDutyRecord> => {
    const now = new Date();
    const today = now.toISOString().split("T")[0];
    const checkInTime = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const newRecord: TeacherDutyRecord = {
      id: `duty_${Date.now()}_${params.teacherId}`,
      orgId: params.orgId,
      teacherId: params.teacherId,
      teacherName: params.teacherName,
      teacherEmail: params.teacherEmail,
      date: today,
      checkInTime,
      mode: params.mode,
      location: params.location || (params.mode === "online" ? "Virtual Academic Station" : "Campus Faculty Station"),
      dutyType: params.dutyType,
      status: "on_duty",
      workNotes: params.workNotes || "",
      courseId: params.courseId,
      courseTitle: params.courseTitle,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    await addTeacherDutyRecord(newRecord);
    return newRecord;
  };

  const checkOutTeacherDuty = async (dutyId: string, workNotes?: string) => {
    const now = new Date();
    const checkOutTime = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const existing = teacherDutyRecords.find((r) => r.id === dutyId);
    let totalMinutes = 0;
    if (existing?.checkInTime) {
      try {
        const [timePart, ampm] = existing.checkInTime.split(" ");
        const [hStr, mStr] = timePart.split(":");
        let hours = parseInt(hStr, 10);
        if (ampm === "PM" && hours < 12) hours += 12;
        if (ampm === "AM" && hours === 12) hours = 0;
        const checkInDate = new Date();
        checkInDate.setHours(hours, parseInt(mStr, 10), 0, 0);
        const diffMs = Math.max(0, now.getTime() - checkInDate.getTime());
        totalMinutes = Math.max(1, Math.round(diffMs / (1000 * 60)));
      } catch {
        totalMinutes = 60;
      }
    }

    await updateTeacherDutyRecord(dutyId, {
      checkOutTime,
      status: "completed",
      totalMinutes: totalMinutes || 60,
      workNotes: workNotes !== undefined ? workNotes : existing?.workNotes,
      updatedAt: now.toISOString(),
    });
  };

  // Assessments (stored in backpack/{targetId}.user.assessments)
  const addAssessment = async (assessment: Assessment) => {
    const cleaned = sanitizeForFirestore(assessment);
    const targetUid = currentUser?.id || "";

    if (targetUid) {
      await updateBackpackUserField<Assessment>(
        targetUid,
        "course.assessments",
        (list) => [...list.filter((a) => a.id !== assessment.id), cleaned],
      );
    }
    setAssessments((prev) => [
      ...prev.filter((a) => a.id !== assessment.id),
      cleaned,
    ]);
  };

  // Submissions (stored in student's backpack & course instructor's backpack)
  const addSubmission = async (submission: Submission) => {
    const cleaned = sanitizeForFirestore(submission);
    if (submission.userId) {
      await updateBackpackUserField<Submission>(
        submission.userId,
        "course.submissions",
        (list) => [...list.filter((s) => s.id !== submission.id), cleaned],
      );
    }
    setSubmissions((prev) => [
      ...prev.filter((s) => s.id !== submission.id),
      cleaned,
    ]);
  };

  const updateSubmissionScore = async (
    id: string,
    score: number,
    feedback: string,
  ) => {
    const sub = submissions.find((s) => s.id === id);
    if (sub && sub.userId) {
      await updateBackpackUserField<Submission>(
        sub.userId,
        "course.submissions",
        (list) =>
          list.map((s) =>
            s.id === id ? { ...s, score, feedback, status: "graded" } : s,
          ),
      );
    }
    setSubmissions((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, score, feedback, status: "graded" } : s,
      ),
    );
  };

  // Resolve all Firestore backpack doc UIDs associated with a course (handling org_ prefixes & org ownerId)
  const resolveCourseStakeholderDocUids = (courseId?: string): string[] => {
    const targetUids = new Set<string>();
    const addUidVariants = (rawUid?: string) => {
      if (!rawUid) return;
      targetUids.add(rawUid);
      if (rawUid.startsWith("org_")) {
        targetUids.add(rawUid.replace(/^org_/, ""));
      }
    };
    addUidVariants(currentUser?.id);
    if (!courseId) return Array.from(targetUids);

    const course = courses.find((c) => c.id === courseId);
    const matchedOrg = organizations.find(
      (o) =>
        o.id === course?.orgId ||
        o.ownerId === course?.orgId ||
        `org_${o.id}` === course?.orgId ||
        `org_${o.ownerId}` === course?.orgId,
    );
    addUidVariants(course?.orgId);
    addUidVariants(course?.createdBy);
    addUidVariants(course?.instructorId);
    if (Array.isArray(course?.instructors)) {
      course.instructors.forEach((uid) => addUidVariants(uid));
    }
    addUidVariants(matchedOrg?.id);
    addUidVariants(matchedOrg?.ownerId);

    orgMembers
      .filter((m) => m.courseIds?.includes(courseId) && m.status !== "invited")
      .forEach((m) => addUidVariants(m.userId || m.id));

    return Array.from(targetUids);
  };

  // Resolve EVERY recipient UID on a course (enrolled students, assigned org members, co-instructors, course owner & org owner)
  const resolveCourseNotificationRecipients = (courseId: string): string[] => {
    const course = courses.find((c) => c.id === courseId);
    const matchedOrg = organizations.find(
      (o) =>
        o.id === course?.orgId ||
        o.ownerId === course?.orgId ||
        `org_${o.id}` === course?.orgId ||
        `org_${o.ownerId}` === course?.orgId,
    );
    const recipientIds = new Set<string>();
    const addRecipient = (rawUid?: string) => {
      if (!rawUid) return;
      const cleanUid = rawUid.startsWith("org_") ? rawUid.replace(/^org_/, "") : rawUid;
      if (cleanUid && cleanUid !== currentUser?.id) {
        recipientIds.add(cleanUid);
      }
    };

    // 1. Approved enrolled students
    enrollmentRequests
      .filter((r) => r.courseId === courseId && r.status === "approved")
      .forEach((r) => {
        addRecipient(r.userId);
        addRecipient((r as unknown as { studentId?: string }).studentId);
      });

    // 2. Active organization members assigned to this course (students & instructors)
    orgMembers
      .filter((m) => m.status !== "invited" && m.courseIds?.includes(courseId))
      .forEach((m) => addRecipient(m.userId || m.id));

    // 3. Course creators, instructors, and organization owner
    addRecipient(course?.createdBy);
    addRecipient(course?.instructorId);
    if (Array.isArray(course?.instructors)) {
      course.instructors.forEach((uid) => addRecipient(uid));
    }
    addRecipient(matchedOrg?.ownerId);
    addRecipient(course?.orgId);

    return Array.from(recipientIds);
  };

  // Schedule Events (stored in backpack/{targetId}.user.course.scheduleEvents)
  const addScheduleEvent = async (event: ScheduleEvent) => {
    const now = Date.now();
    const canonicalRoom = getLiveClassRoomName(event, event.courseId);
    const meetingUrl =
      event.meetingUrl?.trim() || getJitsiMeetingUrl(canonicalRoom);
    const cleaned = sanitizeForFirestore({
      ...event,
      meetingUrl,
      createdAt: event.createdAt || now,
      updatedAt: event.updatedAt || now,
    });

    // 1. Check if an identical event or already active event exists for this course to prevent duplicates
    let eventIdToUse = event.id;
    const existingMatch = scheduleEvents.find((e) => {
      if (e.id === event.id) return true;
      if (event.isActive && e.courseId === event.courseId && e.isActive)
        return true;
      if (
        e.courseId === event.courseId &&
        e.date === event.date &&
        e.time === event.time &&
        (e.title || "").trim().toLowerCase() ===
          (event.title || "").trim().toLowerCase()
      ) {
        return true;
      }
      return false;
    });

    if (existingMatch) {
      eventIdToUse = existingMatch.id;
      cleaned.id = existingMatch.id;
    }

    const course = courses.find((c) => c.id === event.courseId);
    const stakeholderDocUids = resolveCourseStakeholderDocUids(event.courseId);

    await Promise.all(
      stakeholderDocUids.map((uid) =>
        updateBackpackUserField<ScheduleEvent>(
          uid,
          "course.scheduleEvents",
          (list) => [
            ...list.filter(
              (e) =>
                e.id !== eventIdToUse &&
                (!event.isActive || e.courseId !== event.courseId || !e.isActive),
            ),
            cleaned,
          ],
        ).catch(console.error),
      ),
    );

    setScheduleEvents((prev) => {
      const next = [
        ...prev.filter(
          (e) =>
            e.id !== eventIdToUse &&
            (!event.isActive || e.courseId !== event.courseId || !e.isActive),
        ),
        cleaned,
      ];
      try {
        localStorage.setItem("bp_cache_course.scheduleEvents", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

    // 2. Dispatch real-time notifications universally to ALL users on the course (excluding initiator)
    if (event.courseId) {
      const courseTitle = course?.title || "Course";
      const targetRecipientIds = resolveCourseNotificationRecipients(event.courseId);

      if (event.isActive) {
        for (const recipientId of targetRecipientIds) {
          addNotification({
            userId: recipientId,
            courseId: event.courseId,
            title: `📹 Live Class Started: ${event.title}`,
            message: `The live stream for "${courseTitle}" is officially active. Click to join now!`,
            type: "live_class",
            linkUrl: `/course/${event.courseId}?live=true&eventId=${cleaned.id}`,
          });
        }
      } else if (!event.id.startsWith("live_") && !existingMatch) {
        const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec((event.date || "").trim());
        const dateLabel = ymd
          ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])).toLocaleDateString(
              undefined,
              { weekday: "short", month: "short", day: "numeric" },
            )
          : event.date || "Scheduled date";
        const resolvedEnd =
          event.endTime ||
          computeEndTime24FromDuration(event.time, event.durationMins)?.endTime24;
        const startTimeDisplay = formatTime12OrFallback(event.time) || event.time || "scheduled time";
        const endTimeDisplay = resolvedEnd ? formatTime12OrFallback(resolvedEnd) : "";
        const timeRangeLabel = endTimeDisplay
          ? `${startTimeDisplay} – ${endTimeDisplay}`
          : startTimeDisplay;
        const durationLabel =
          formatDurationHoursMinutes(event.durationMins || 60) || `${event.durationMins || 60} mins`;
        for (const recipientId of targetRecipientIds) {
          addNotification({
            userId: recipientId,
            courseId: event.courseId,
            title: `📅 New Class Scheduled: ${event.title}`,
            message: `"${courseTitle}" timetable updated: ${dateLabel}, ${timeRangeLabel} (${durationLabel}).`,
            type: "info",
            linkUrl: `/course/${event.courseId}?tab=schedule`,
          });
        }
      }
    }
  };

  const updateScheduleEvent = async (
    id: string,
    updates: Partial<ScheduleEvent>,
  ) => {
    const existingEvt = scheduleEvents.find((e) => e.id === id);
    const effectiveCourseId = updates.courseId || existingEvt?.courseId;
    const course = courses.find((c) => c.id === effectiveCourseId);

    const now = Date.now();
    updates.updatedAt = now;

    if (updates.isActive === false) {
      updates.endedAt = now;
    } else if (updates.isActive === true) {
      updates.endedAt = undefined;
    }

    const mergedEvt: Partial<ScheduleEvent> = {
      ...existingEvt,
      ...updates,
    };
    if (updates.isActive && !mergedEvt.meetingUrl) {
      const room = getLiveClassRoomName(mergedEvt, effectiveCourseId);
      updates.meetingUrl = getJitsiMeetingUrl(room);
    }

    const shouldDeactivateOtherSlot = (e: ScheduleEvent) =>
      Boolean(
        updates.isActive &&
          effectiveCourseId &&
          e.courseId === effectiveCourseId &&
          (e.isActive || e.id.startsWith("live_")),
      );

    // Immediately and synchronously update in-memory state and persistent cache
    setScheduleEvents((prev) => {
      const next = prev.map((e) =>
        e.id === id
          ? { ...e, ...updates }
          : shouldDeactivateOtherSlot(e)
            ? { ...e, isActive: false, endedAt: now, updatedAt: now }
            : e,
      );
      try {
        localStorage.setItem("bp_cache_course.scheduleEvents", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

    const targetUids = resolveCourseStakeholderDocUids(effectiveCourseId);

    // Update across all associated stakeholder backpack documents
    await Promise.all(
      targetUids.map((uid) =>
        updateBackpackUserField<ScheduleEvent>(
          uid,
          "course.scheduleEvents",
          (list) =>
            list.map((e) =>
              e.id === id
                ? { ...e, ...updates }
                : shouldDeactivateOtherSlot(e)
                  ? { ...e, isActive: false, endedAt: now, updatedAt: now }
                  : e,
            ),
        ).catch(console.error),
      ),
    );

    // Notify only if transition from inactive -> active
    const wasAlreadyActive = existingEvt?.isActive === true;
    if (updates.isActive && !wasAlreadyActive && effectiveCourseId) {
      const evt = existingEvt || scheduleEvents.find((e) => e.id === id);
      const courseTitle = course?.title || "Course";
      const eventTitle = updates.title || evt?.title || "Class Session";
      const targetRecipientIds = resolveCourseNotificationRecipients(effectiveCourseId);

      for (const recipientId of targetRecipientIds) {
        addNotification({
          userId: recipientId,
          courseId: effectiveCourseId,
          title: `📹 Live Class Started: ${eventTitle}`,
          message: `The live stream for "${courseTitle}" is officially active. Click to join now!`,
          type: "live_class",
          linkUrl: `/course/${effectiveCourseId}?live=true&eventId=${id}`,
        });
      }
    }

    // IF SESSION IS BEING ENDED: Resolve & Dismiss lingering live_class notifications across all enrolled users!
    if (updates.isActive === false && effectiveCourseId) {
      const allRecipientIds = Array.from(
        new Set([
          ...resolveCourseNotificationRecipients(effectiveCourseId),
          currentUser?.id || "",
        ]),
      ).filter(Boolean);

      for (const recipientId of allRecipientIds) {
        updateBackpackUserField<AppNotification>(
          recipientId,
          "notifications",
          (notifList) =>
            notifList.map((n) => {
              if (
                n.type === "live_class" &&
                (n.courseId === effectiveCourseId ||
                  (n.linkUrl && n.linkUrl.includes(id)))
              ) {
                return {
                  ...n,
                  read: true,
                  title: `Live Class Ended: ${existingEvt?.title || "Class Session"}`,
                  message: `The live stream for "${course?.title || "Course"}" has ended.`,
                };
              }
              return n;
            }),
        ).catch(console.error);
      }

      // Immediately resolve in current user's local notifications state
      setNotifications((prev) =>
        prev.map((n) => {
          if (
            n.type === "live_class" &&
            (n.courseId === effectiveCourseId ||
              (n.linkUrl && n.linkUrl.includes(id)))
          ) {
            return {
              ...n,
              read: true,
              title: `Live Class Ended: ${existingEvt?.title || "Class Session"}`,
              message: `The live stream for "${course?.title || "Course"}" has ended.`,
            };
          }
          return n;
        }),
      );
    }
  };

  const endLiveClassSession = async (courseId: string, eventId?: string) => {
    const now = Date.now();
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(`bp_course_live_ended_${courseId}`, String(now));
      } catch {
        /* ignore */
      }
    }
    const shouldEndEventOnSweep = (e: ScheduleEvent) =>
      (eventId && e.id === eventId) ||
      (e.courseId === courseId && (e.isActive || e.id.startsWith("live_")));

    // 1. Immediately & synchronously update in-memory React state and persistent cache
    setScheduleEvents((prev) => {
      const next = prev.map((e) =>
        shouldEndEventOnSweep(e)
          ? { ...e, isActive: false, endedAt: now, updatedAt: now }
          : e,
      );
      try {
        localStorage.setItem("bp_cache_course.scheduleEvents", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

    // 2. Terminate server-side room
    const activeEvts = scheduleEvents.filter(
      (e) => e.courseId === courseId && (eventId ? e.id === eventId : e.isActive),
    );
    await Promise.all(
      activeEvts.map((evt) => {
        const room = getLiveClassRoomName(evt, courseId);
        return endLiveClassSessionApi(room, courseId).catch(console.error);
      }),
    );

    // 3. Persist across all stakeholders (including org_ stripped IDs and org ownerId)
    const targetUids = new Set<string>(resolveCourseStakeholderDocUids(courseId));

    await Promise.all(
      Array.from(targetUids).map((uid) =>
        updateBackpackUserField<ScheduleEvent>(
          uid,
          "course.scheduleEvents",
          (list) =>
            list.map((e) =>
              shouldEndEventOnSweep(e)
                ? { ...e, isActive: false, endedAt: now, updatedAt: now }
                : e,
            ),
        ).catch(console.error),
      ),
    );

    // 3b. Also finalize any open "live" attendance records for this course/event with endTime & endMs
    const endTimeStr = new Date(now).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const finalizeLiveAttendanceRecord = (r: AttendanceRecord): AttendanceRecord => {
      const matches =
        r.sessionStatus === "live" &&
        ((eventId && r.eventId === eventId) || r.courseId === courseId);
      if (!matches) return r;
      const closedEntries = (r.entries || []).map((entry) => {
        if (!entry.activeInClass && entry.checkOutTime) return entry;
        const elapsed = entry.checkInMs
          ? Math.max(1, Math.round((now - entry.checkInMs) / 60000))
          : entry.durationMinutes || 1;
        return sanitizeForFirestore({
          ...entry,
          activeInClass: false,
          checkOutTime: entry.checkOutTime || endTimeStr,
          checkOutMs: entry.checkOutMs || now,
          durationMinutes: Math.max(entry.durationMinutes || 0, elapsed),
        });
      });
      return sanitizeForFirestore({
        ...r,
        sessionStatus: "ended" as const,
        endTime: r.endTime || endTimeStr,
        endMs: r.endMs || now,
        entries: closedEntries,
        ...(r.instructorEngagement
          ? {
              instructorEngagement: {
                ...r.instructorEngagement,
                activeInClass: false,
                checkOutTime: r.instructorEngagement.checkOutTime || endTimeStr,
                checkOutMs: r.instructorEngagement.checkOutMs || now,
              },
            }
          : {}),
        updatedAt: new Date(now).toISOString(),
      });
    };

    setAttendanceRecords((prev) => prev.map(finalizeLiveAttendanceRecord));
    await Promise.all(
      Array.from(targetUids).map((uid) =>
        updateBackpackUserField<AttendanceRecord>(
          uid,
          "course.attendance",
          (list) => list.map(finalizeLiveAttendanceRecord),
        ).catch(console.error),
      ),
    );

    // 4. Sweep any other backpack docs that still carry an active scheduleEvent for this course
    try {
      const snap = await getDocs(collection(db, "backpack"));
      for (const docSnap of snap.docs) {
        if (targetUids.has(docSnap.id)) continue;
        const userObj = getUserData(docSnap.data());
        const courseObj = (userObj.course as Record<string, unknown>) || {};
        if (
          Array.isArray(courseObj.scheduleEvents) &&
          courseObj.scheduleEvents.some(
            (e: ScheduleEvent) =>
              (e.courseId === courseId || (eventId && e.id === eventId)) &&
              e.isActive &&
              !e.endedAt,
          )
        ) {
          await updateBackpackUserField<ScheduleEvent>(
            docSnap.id,
            "course.scheduleEvents",
            (list) =>
              list.map((e) =>
                shouldEndEventOnSweep(e)
                  ? { ...e, isActive: false, endedAt: now, updatedAt: now }
                  : e,
              ),
          ).catch(() => {});
        }
      }
    } catch (err) {
      console.warn("Notice sweeping live scheduleEvents:", err);
    }
  };

  const deleteScheduleEvent = async (id: string) => {
    const existingEvt = scheduleEvents.find((e) => e.id === id);
    const stakeholderDocUids = resolveCourseStakeholderDocUids(existingEvt?.courseId);
    await Promise.all(
      stakeholderDocUids.map((uid) =>
        updateBackpackUserField<ScheduleEvent>(
          uid,
          "course.scheduleEvents",
          (list) => list.filter((e) => e.id !== id),
        ).catch(console.error),
      ),
    );
    setScheduleEvents((prev) => {
      const next = prev.filter((e) => e.id !== id);
      try {
        localStorage.setItem("bp_cache_course.scheduleEvents", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Real-time course chat messages
  const sendMessage = async (msg: ChatMessage) => {
    const cleaned = sanitizeForFirestore(msg);
    const course = courses.find((c) => c.id === msg.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    await updateBackpackUserField<ChatMessage>(
      targetUid,
      "course.messages",
      (list) => [...list, cleaned],
    );
    setMessages((prev) => [...prev, msg]);
  };

  const addDiscussionChannel = async (channel: DiscussionChannel) => {
    const cleaned = sanitizeForFirestore(channel);
    const course = courses.find((c) => c.id === channel.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionChannel>(
        targetUid,
        "course.discussionChannels",
        (list) => [...list.filter((c) => c.id !== channel.id), cleaned],
      );
    }
    setDiscussionChannels((prev) => [
      ...prev.filter((c) => c.id !== channel.id),
      cleaned,
    ]);
  };

  const addDiscussionMessage = async (message: DiscussionMessage) => {
    const cleaned = sanitizeForFirestore(message);
    const course = courses.find((c) => c.id === message.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionMessage>(
        targetUid,
        "course.discussionMessages",
        (list) => [...list.filter((m) => m.id !== message.id), cleaned],
      );
    }
    setDiscussionMessages((prev) => [
      ...prev.filter((m) => m.id !== message.id),
      cleaned,
    ]);

    if (message.parentId) {
      const parent = discussionMessages.find((m) => m.id === message.parentId);
      if (parent) {
        const updatedParent = {
          ...parent,
          replyCount: (parent.replyCount || 0) + 1,
        };
        const parentCourse = courses.find((c) => c.id === parent.courseId);
        const parentTargetUid = parentCourse?.orgId || currentUser?.id || "";
        if (parentTargetUid) {
          await updateBackpackUserField<DiscussionMessage>(
            parentTargetUid,
            "course.discussionMessages",
            (list) => list.map((m) => (m.id === parent.id ? updatedParent : m)),
          );
        }
        setDiscussionMessages((prev) =>
          prev.map((m) => (m.id === parent.id ? updatedParent : m)),
        );
      }
    }
  };

  const toggleMessageReaction = async (
    messageId: string,
    emoji: string,
    userId: string,
  ) => {
    const message = discussionMessages.find((m) => m.id === messageId);
    if (!message) return;

    const current = message.reactions?.[emoji] || [];
    const hasReacted = current.includes(userId);
    const updatedEmojiList = hasReacted
      ? current.filter((id) => id !== userId)
      : [...current, userId];
    const updatedMessage: DiscussionMessage = {
      ...message,
      reactions: { ...(message.reactions || {}), [emoji]: updatedEmojiList },
    };

    const course = courses.find((c) => c.id === message.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionMessage>(
        targetUid,
        "course.discussionMessages",
        (list) => list.map((m) => (m.id === messageId ? updatedMessage : m)),
      );
    }
    setDiscussionMessages((prev) =>
      prev.map((m) => (m.id === messageId ? updatedMessage : m)),
    );
  };

  const setMessageVerified = async (messageId: string, verified: boolean) => {
    const message = discussionMessages.find((m) => m.id === messageId);
    if (!message) return;
    const updatedMessage = { ...message, verified };

    const course = courses.find((c) => c.id === message.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionMessage>(
        targetUid,
        "course.discussionMessages",
        (list) => list.map((m) => (m.id === messageId ? updatedMessage : m)),
      );
    }
    setDiscussionMessages((prev) =>
      prev.map((m) => (m.id === messageId ? updatedMessage : m)),
    );
  };

  const addPoll = async (poll: DiscussionPoll) => {
    const cleaned = sanitizeForFirestore(poll);
    const course = courses.find((c) => c.id === poll.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionPoll>(
        targetUid,
        "course.discussionPolls",
        (list) => [...list.filter((p) => p.id !== poll.id), cleaned],
      );
    }
    setDiscussionPolls((prev) => [
      ...prev.filter((p) => p.id !== poll.id),
      cleaned,
    ]);
  };

  const voteOnPoll = async (
    pollId: string,
    optionId: string,
    userId: string,
  ) => {
    const poll = discussionPolls.find((p) => p.id === pollId);
    if (!poll) return;

    const updatedOptions = poll.options.map((o) => ({
      ...o,
      votes: o.votes.filter((id) => id !== userId),
    }));
    const targetOption = updatedOptions.find((o) => o.id === optionId);
    if (targetOption) targetOption.votes.push(userId);
    const updatedPoll = { ...poll, options: updatedOptions };

    const course = courses.find((c) => c.id === poll.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionPoll>(
        targetUid,
        "course.discussionPolls",
        (list) => list.map((p) => (p.id === pollId ? updatedPoll : p)),
      );
    }
    setDiscussionPolls((prev) =>
      prev.map((p) => (p.id === pollId ? updatedPoll : p)),
    );
  };

  const pingPresence = async (
    courseId: string,
    userId: string,
    userName: string,
    role?: "instructor" | "ta" | "student",
  ) => {
    const entry: CoursePresence = {
      id: `${courseId}_${userId}`,
      courseId,
      userId,
      userName,
      role,
      lastActiveAt: Date.now(),
    };
    const cleaned = sanitizeForFirestore(entry);
    setCoursePresence((prev) => [
      ...prev.filter((p) => p.id !== entry.id),
      cleaned,
    ]);
    if (isFirestoreQuotaCooldownActive()) return;
    const nowMs = Date.now();
    const lastPing = lastPresencePingAtRef.current.get(entry.id) || 0;
    if (nowMs - lastPing < 300_000) return;
    lastPresencePingAtRef.current.set(entry.id, nowMs);
    const course = courses.find((c) => c.id === courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<CoursePresence>(
        targetUid,
        "course.coursePresence",
        (list) => [...list.filter((p) => p.id !== entry.id), cleaned],
      );
    }
  };

  const toggleChannelSubscription = async (
    channelId: string,
    userId: string,
  ) => {
    const channel = discussionChannels.find((c) => c.id === channelId);
    if (!channel) return;
    const current = channel.subscriberIds || [];
    const updatedChannel: DiscussionChannel = {
      ...channel,
      subscriberIds: current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId],
    };
    await addDiscussionChannel(updatedChannel); // upsert-by-id, safe to reuse
  };

  const addChannelResource = async (
    channelId: string,
    resource: DiscussionResource,
  ) => {
    const channel = discussionChannels.find((c) => c.id === channelId);
    if (!channel) return;
    const updatedChannel: DiscussionChannel = {
      ...channel,
      resources: [...(channel.resources || []), resource],
    };
    await addDiscussionChannel(updatedChannel);
  };

  const togglePinMessage = async (messageId: string, pinned: boolean) => {
    const message = discussionMessages.find((m) => m.id === messageId);
    if (!message) return;
    const updatedMessage = { ...message, pinned };

    const course = courses.find((c) => c.id === message.courseId);
    const targetUid = course?.orgId || currentUser?.id || "";
    if (targetUid) {
      await updateBackpackUserField<DiscussionMessage>(
        targetUid,
        "course.discussionMessages",
        (list) => list.map((m) => (m.id === messageId ? updatedMessage : m)),
      );
    }
    setDiscussionMessages((prev) =>
      prev.map((m) => (m.id === messageId ? updatedMessage : m)),
    );
  };

  return (
    <AppContext.Provider
      value={{
        isLoadingApp,
        organizations,
        courses,
        enrollmentRequests,
        courseDonations,
        orgJoinRequests,
        orgMembers,
        userProgress,
        materials,
        attendanceRecords,
        assessments,
        submissions,
        scheduleEvents,
        setScheduleEvents,
        appEvents,
        setAppEvents,
        messages,
        discussionChannels,
        discussionMessages,
        discussionPolls,
        coursePresence,
        notifications,
        addOrganization,
        updateOrganization,
        deleteOrganization,
        addCourse,
        updateCourse,
        addCourseReview,
        deleteCourse,
        approveCourse,
        rejectCourse,
        abuseReports,
        submitAbuseReport,
        updateAbuseReportStatus,
        addCourseDonation,
        getCourseAdmissionGate,
        addEnrollmentRequest,
        updateEnrollmentRequest,
        cancelEnrollmentRequest,
        openCourseAdmission,
        closeCourseAdmission,
        createCourseAdmissionSession,
        updateCourseAdmissionSession,
        addOrgJoinRequest,
        updateOrgJoinRequest,
        addOrgMember,
        updateOrgMember,
        deleteOrgMember,
        updateProgress,
        addMaterial,
        updateMaterial,
        deleteMaterial,
        addAttendanceRecord,
        updateAttendanceRecord,
        deleteAttendanceRecord,
        recordLiveOnlineEngagement,
        gateLogs,
        gateClockIn,
        gateClockOut,
        deleteGateLog,
        offlineRosterStudents,
        addOfflineRosterStudent,
        addOfflineRosterStudentsBatch,
        removeOfflineRosterStudent,
        schoolOfflineMembers,
        addSchoolOfflineMember,
        addSchoolOfflineMembersBatch,
        removeSchoolOfflineMember,
        teacherDutyRecords,
        addTeacherDutyRecord,
        updateTeacherDutyRecord,
        checkInTeacherDuty,
        checkOutTeacherDuty,
        sendMessage,
        addDiscussionChannel,
        addDiscussionMessage,
        toggleMessageReaction,
        setMessageVerified,
        togglePinMessage,
        toggleChannelSubscription,
        addChannelResource,
        addPoll,
        voteOnPoll,
        pingPresence,
        refreshData: loadAllBackpackData,
        addAssessment,
        addSubmission,
        updateSubmissionScore,
        addScheduleEvent,
        updateScheduleEvent,
        deleteScheduleEvent,
        endLiveClassSession,
        addNotification,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        deleteNotification,
        allUsers,
        allPlatformUsers,
        fetchAllUsersFromBackend,
        suspendUser,
        reactivateUser,
        verifyOrganizationKyc,
        deleteUserAccount,
        notifySuperAdmins,
        submitSuspensionQuery,
        requestAccountUnsuspension,
        replyToSuspensionQuery,
        sendDirectNotification,
        payrollRecipients,
        payrollSplitGroups,
        payrollDisbursements,
        payrollPayslips,
        savePayrollRecipient,
        removePayrollRecipient,
        savePayrollSplitGroup,
        deletePayrollSplitGroup,
        recordPayrollDisbursement,
        savePayrollPayslips,
        deletePaystackSubaccount,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context)
    throw new Error("useAppContext must be used within AppProvider");
  return context;
};
