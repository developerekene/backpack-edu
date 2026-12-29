/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { createContext, useContext, useEffect, useState } from "react";
import {
  auth,
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../lib/firebase";
import {
  onAuthStateChanged,
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
} from "firebase/auth";
import { doc, getDoc, updateDoc, onSnapshot, setDoc, collection, getDocs } from "firebase/firestore";
import { User, Role, Course, OrgMember, EnrollmentRequest } from "../types";

export const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const GUEST_IDENTITY_STORAGE_KEY = "bp_event_guest_identity";

const voidStoredGuestIdentity = (): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(GUEST_IDENTITY_STORAGE_KEY);
  } catch {
    /* ignore */
  }
};

export const ROLE_SWITCH_COOLDOWN_MONTHS = 3;

export interface RoleSwitchCooldownState {
  canSwitch: boolean;
  nextSwitchDate: Date | null;
  remainingDays: number;
  message: string | null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function getRoleSwitchCooldown(lastRoleSwitchAt?: string | null): RoleSwitchCooldownState {
  if (!lastRoleSwitchAt) {
    return { canSwitch: true, nextSwitchDate: null, remainingDays: 0, message: null };
  }
  const lastMs = Date.parse(lastRoleSwitchAt);
  if (!Number.isFinite(lastMs)) {
    return { canSwitch: true, nextSwitchDate: null, remainingDays: 0, message: null };
  }
  const unlockDate = new Date(lastMs);
  unlockDate.setMonth(unlockDate.getMonth() + ROLE_SWITCH_COOLDOWN_MONTHS);
  const nowMs = Date.now();
  if (nowMs >= unlockDate.getTime()) {
    return { canSwitch: true, nextSwitchDate: null, remainingDays: 0, message: null };
  }
  const remainingDays = Math.max(1, Math.ceil((unlockDate.getTime() - nowMs) / (1000 * 60 * 60 * 24)));
  const formattedDate = unlockDate.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return {
    canSwitch: false,
    nextSwitchDate: unlockDate,
    remainingDays,
    message: `Account switching is limited to once every ${ROLE_SWITCH_COOLDOWN_MONTHS} months. Next switch available on ${formattedDate} (${remainingDays} day${remainingDays === 1 ? "" : "s"} remaining).`,
  };
}

export interface RoleSwitchEligibility {
  eligible: boolean;
  reason: string | null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function getRoleSwitchEligibility(
  user: User | null,
  courses: Course[],
  orgMembers: OrgMember[],
  enrollmentRequests: EnrollmentRequest[],
): RoleSwitchEligibility {
  if (!user) {
    return { eligible: false, reason: "Sign in required." };
  }
  const emailLower = (user.email || "").trim().toLowerCase();
  if (emailLower === "ekenehq@gmail.com") {
    return { eligible: false, reason: "Super Admin accounts cannot switch roles." };
  }

  const nameLower = (user.name || "").trim().toLowerCase();
  const existingCourseIds = new Set(courses.map((c) => c.id));
  const matchesMemberUser = (m: OrgMember) =>
    m.userId === user.id ||
    m.id === user.id ||
    (Boolean(emailLower) && m.email?.toLowerCase().trim() === emailLower);

  if (user.role === "student") {
    const graduatedCourseIds = new Set(
      orgMembers
        .filter(
          (m) =>
            m.role === "student" &&
            (m.status === "graduated" || m.status === "completed") &&
            matchesMemberUser(m),
        )
        .flatMap((m) => m.courseIds || []),
    );

    const hasActiveLearningEnrollment = enrollmentRequests.some((r) => {
      if (
        (r.status !== "approved" && r.status !== "pending") ||
        !existingCourseIds.has(r.courseId)
      ) {
        return false;
      }
      if (graduatedCourseIds.has(r.courseId)) return false;
      const matchesUser =
        r.userId === user.id ||
        (Boolean(emailLower) && r.userEmail?.toLowerCase().trim() === emailLower);
      return Boolean(matchesUser);
    });

    const hasActiveStudentMembership = orgMembers.some(
      (m) =>
        m.role === "student" &&
        m.status !== "graduated" &&
        m.status !== "completed" &&
        matchesMemberUser(m) &&
        (m.courseIds || []).some((cid) => existingCourseIds.has(cid)),
    );

    if (hasActiveLearningEnrollment || hasActiveStudentMembership) {
      return {
        eligible: false,
        reason:
          "Student accounts with active courses they are learning cannot switch to an Instructor account until completed or graduated.",
      };
    }

    return { eligible: true, reason: null };
  }

  if (user.role === "instructor") {
    const hasActiveAssignedCourse = courses.some(
      (c) =>
        (c.instructorId === user.id ||
          (Array.isArray(c.instructors) && c.instructors.includes(user.id)) ||
          c.createdBy === user.id ||
          (Boolean(nameLower) &&
            Boolean(c.instructorName) &&
            c.instructorName!.toLowerCase().trim() === nameLower)) &&
        c.status !== "completed" &&
        c.status !== "ended" &&
        c.status !== "archived",
    );

    const hasActiveInstructorMembership = orgMembers.some(
      (m) =>
        m.role === "instructor" &&
        m.status !== "completed" &&
        m.status !== "ended" &&
        m.status !== "removed" &&
        matchesMemberUser(m) &&
        (m.courseIds || []).some((cid) => existingCourseIds.has(cid)),
    );

    if (hasActiveAssignedCourse || hasActiveInstructorMembership) {
      return {
        eligible: false,
        reason:
          "Instructor accounts with active courses they are teaching cannot switch to a Student account until ended, completed, or removed.",
      };
    }

    return { eligible: true, reason: null };
  }

  return {
    eligible: false,
    reason: "Only Student and Instructor accounts can switch modes.",
  };
}

interface AuthState {
  currentUser: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  updateCurrentUser: (updates: Partial<User>) => Promise<void>;
  switchRole: (targetRole: "student" | "instructor") => Promise<void>;
  signup: (
    name: string,
    email: string,
    password: string,
    role: Role,
  ) => Promise<{ user: FirebaseUser; role: Role }>;
  login: (
    email: string,
    password: string,
  ) => Promise<{ user: FirebaseUser; role: Role }>;
  loginWithGoogle: (
    defaultRole?: Role,
  ) => Promise<{ user: FirebaseUser; role: Role; isNewUser: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  currentUser: null,
  firebaseUser: null,
  loading: true,
  updateCurrentUser: async () => {},
  switchRole: async () => {},
  signup: async () => {
    throw new Error("Not implemented");
  },
  login: async () => {
    throw new Error("Not implemented");
  },
  loginWithGoogle: async () => {
    throw new Error("Not implemented");
  },
  logout: async () => {},
  resetPassword: async () => {
    throw new Error("Not implemented");
  },
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const stored = localStorage.getItem("backpack_user");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem("backpack_user", JSON.stringify(currentUser));
    } else {
      localStorage.removeItem("backpack_user");
    }
  }, [currentUser]);

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid actual email address.");
    }
    await sendPasswordResetEmail(auth, cleanEmail);
  };

  const signup = async (
    name: string,
    email: string,
    password: string,
    role: Role,
  ) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error(
        "Please enter a valid actual email address (e.g. name@domain.com).",
      );
    }

    const userCredential = await createUserWithEmailAndPassword(
      auth,
      cleanEmail,
      password,
    );
    const user = userCredential.user;

    if (name) {
      try {
        await updateProfile(user, { displayName: name });
      } catch (e) {
        console.warn("Could not update auth displayName", e);
      }
    }

    const effectiveRole: Role = cleanEmail === "ekenehq@gmail.com" ? "super_admin" : role;

    const personalInformation = {
      id: user.uid,
      fullname: name,
      name: name,
      email: email,
      role: effectiveRole,
      createdAt: new Date().toISOString(),
      ownerId: user.uid,
      kycVerified: false,
    };

    const course = {
      orgMembers: [],
      courses: [],
      userProgress: [],
      materials: [],
      attendance: [],
      assessments: [],
      submissions: [],
      scheduleEvents: [],
      messages: [],
    };

    // Initialize the user document in Firestore
    await setDoc(doc(db, "backpack", user.uid), {
      user: {
        personalInformation,
        enrollmentRequests: [],
        orgJoinRequests: [],
        course,
      },
    });

    const newUserObj = {
      id: user.uid,
      name: name,
      email: email,
      role: effectiveRole,
      createdAt: personalInformation.createdAt,
      kycVerified: false,
      ownerId: user.uid,
    } as User;

    voidStoredGuestIdentity();
    setCurrentUser(newUserObj);
    setFirebaseUser(user);
    setLoading(false);

    return { user, role: effectiveRole };
  };

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error("Please enter a valid actual email address.");
    }
    const userCredential = await signInWithEmailAndPassword(
      auth,
      cleanEmail,
      password,
    );
    const user = userCredential.user;

    let userRole: Role = cleanEmail === "ekenehq@gmail.com" ? "super_admin" : "student";

    try {
      const docSnap = await getDoc(doc(db, "backpack", user.uid));
      if (docSnap.exists()) {
        const data = docSnap.data();
        const userObj = Array.isArray(data.user) ? data.user[0] : data.user;
        const personalInfo = userObj?.personalInformation;

        if (personalInfo?.isDeleted) {
          await signOut(auth);
          throw new Error(
            "Account Deleted: This account has been permanently removed by an administrator.",
          );
        }

        if (cleanEmail === "ekenehq@gmail.com") {
          userRole = "super_admin";
        } else {
          userRole = personalInfo?.role || "student";
        }
      } else {
        // Check if this is an organization staff member (org_admin)
        // Staff members are created in Auth but might not have a full User doc
        // Or we might store their role in a different way.
        // For now, let's assume they have a basic user doc with role 'org_admin'
        // If not found, default to student.
      }
    } catch (e: any) {
      if (e.message?.includes("Account Deleted")) {
        throw e;
      }
      console.warn("Could not pre-fetch role on login", e);
    }

    voidStoredGuestIdentity();
    setFirebaseUser(user);
    return { user, role: userRole };
  };

  const loginWithGoogle = async (defaultRole: Role = "student") => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const userCredential = await signInWithPopup(auth, provider);
    const user = userCredential.user;
    const cleanEmail = (user.email || "").trim().toLowerCase();
    const fallbackName =
      user.displayName?.trim() ||
      (cleanEmail ? cleanEmail.split("@")[0] : "Backpack User");

    let userRole: Role =
      cleanEmail === "ekenehq@gmail.com" ? "super_admin" : defaultRole;
    let isNewUser = false;

    const docRef = doc(db, "backpack", user.uid);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      const data = docSnap.data();
      const userObj = Array.isArray(data.user) ? data.user[0] : data.user;
      const personalInfo = userObj?.personalInformation;

      if (personalInfo?.isDeleted) {
        await signOut(auth);
        throw new Error(
          "Account Deleted: This account has been permanently removed by an administrator.",
        );
      }

      userRole =
        cleanEmail === "ekenehq@gmail.com"
          ? "super_admin"
          : (personalInfo?.role as Role) || defaultRole;
    } else {
      isNewUser = true;
      const nowIso = new Date().toISOString();
      const personalInformation = {
        id: user.uid,
        fullname: fallbackName,
        name: fallbackName,
        email: user.email || cleanEmail,
        role: userRole,
        createdAt: nowIso,
        ownerId: user.uid,
        kycVerified: false,
        ...(user.photoURL ? { avatar: user.photoURL } : {}),
      };

      const course = {
        orgMembers: [],
        courses: [],
        userProgress: [],
        materials: [],
        attendance: [],
        assessments: [],
        submissions: [],
        scheduleEvents: [],
        messages: [],
      };

      await setDoc(docRef, {
        user: {
          personalInformation,
          enrollmentRequests: [],
          orgJoinRequests: [],
          course,
        },
      });

      const newUserObj = {
        id: user.uid,
        name: fallbackName,
        email: user.email || cleanEmail,
        role: userRole,
        createdAt: nowIso,
        kycVerified: false,
        ownerId: user.uid,
      } as User;

      setCurrentUser(newUserObj);
    }

    voidStoredGuestIdentity();
    setFirebaseUser(user);
    setLoading(false);
    return { user, role: userRole, isNewUser };
  };

  const logout = async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setCurrentUser(null);
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith("bp_cache_")) {
        localStorage.removeItem(key);
      }
    });
  };

  const switchRole = async (targetRole: "student" | "instructor") => {
    if (!currentUser) {
      throw new Error("Sign in required to switch account role.");
    }
    const cleanEmail = (currentUser.email || "").trim().toLowerCase();
    if (
      cleanEmail === "ekenehq@gmail.com" ||
      (currentUser.role !== "student" && currentUser.role !== "instructor")
    ) {
      throw new Error("Only Student and Instructor accounts can switch between Student and Instructor modes.");
    }
    if (targetRole !== "student" && targetRole !== "instructor") {
      throw new Error("Invalid target account role.");
    }
    if (currentUser.role === targetRole) return;

    const localCooldown = getRoleSwitchCooldown(currentUser.lastRoleSwitchAt);
    if (!localCooldown.canSwitch) {
      throw new Error(localCooldown.message || "You must wait 3 months before switching account mode again.");
    }

    // Re-verify persisted cooldown and course-based eligibility from Firestore
    const snap = await getDocs(collection(db, "backpack"));
    const dbCourses: Course[] = [];
    const dbMembers: OrgMember[] = [];
    const dbEnrollments: EnrollmentRequest[] = [];

    snap.docs.forEach((docSnap) => {
      const data = docSnap.data();
      const userObj = Array.isArray(data.user) ? data.user[0] : data.user;
      if (!userObj) return;
      if (docSnap.id === currentUser.id) {
        const remoteLastSwitch = userObj?.personalInformation?.lastRoleSwitchAt as string | undefined;
        const remoteCooldown = getRoleSwitchCooldown(remoteLastSwitch);
        if (!remoteCooldown.canSwitch) {
          throw new Error(remoteCooldown.message || "You must wait 3 months before switching account mode again.");
        }
      }
      if (Array.isArray(userObj.enrollmentRequests)) {
        dbEnrollments.push(...(userObj.enrollmentRequests as EnrollmentRequest[]));
      }
      const courseObj = userObj.course as Record<string, unknown> | undefined;
      if (courseObj) {
        if (Array.isArray(courseObj.courses)) {
          dbCourses.push(...(courseObj.courses as Course[]));
        }
        if (Array.isArray(courseObj.orgMembers)) {
          dbMembers.push(...(courseObj.orgMembers as OrgMember[]));
        }
      }
    });

    const dbEligibility = getRoleSwitchEligibility(currentUser, dbCourses, dbMembers, dbEnrollments);
    if (!dbEligibility.eligible) {
      throw new Error(
        dbEligibility.reason ||
          (currentUser.role === "student"
            ? "Students with active courses they are learning cannot switch to an Instructor account."
            : "Instructors with active courses they are teaching cannot switch to a Student account."),
      );
    }

    await updateCurrentUser({
      role: targetRole,
      lastRoleSwitchAt: new Date().toISOString(),
    });
  };

  const updateCurrentUser = async (updates: Partial<User>) => {
    if (!currentUser) return;

    // Optimistic update first so UI stays responsive even if Firestore daily quota is reached
    setCurrentUser((prev) => {
      if (!prev) return null;
      const next = { ...prev, ...updates };
      if (updates.paystackSubaccount === null) {
        delete next.paystackSubaccount;
      }
      return next;
    });

    if (isFirestoreQuotaCooldownActive()) return;
    const docRef = doc(db, "backpack", currentUser.id);

    try {
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        const userObj = Array.isArray(data.user)
          ? data.user[0] || {}
          : data.user || {};
        const personalInfo = userObj.personalInformation || {};

        const updatedPersonalInfo = { ...personalInfo };
        if (updates.name !== undefined)
          updatedPersonalInfo.fullname = updates.name;
        if (updates.role !== undefined) updatedPersonalInfo.role = updates.role;
        if (updates.lastRoleSwitchAt !== undefined)
          updatedPersonalInfo.lastRoleSwitchAt = updates.lastRoleSwitchAt;
        if (updates.email !== undefined)
          updatedPersonalInfo.email = updates.email;
        if (updates.headline !== undefined)
          updatedPersonalInfo.headline = updates.headline;
        if (updates.bio !== undefined) updatedPersonalInfo.bio = updates.bio;
        if (updates.cvUrl !== undefined)
          updatedPersonalInfo.cvUrl = updates.cvUrl;
        if (updates.kycDocumentUrl !== undefined)
          updatedPersonalInfo.kycDocumentUrl = updates.kycDocumentUrl;
        if (updates.kycVerified !== undefined)
          updatedPersonalInfo.kycVerified = updates.kycVerified;
        if (updates.registrationVerified !== undefined)
          updatedPersonalInfo.registrationVerified = updates.registrationVerified;
        if (updates.accreditationVerified !== undefined)
          updatedPersonalInfo.accreditationVerified = updates.accreditationVerified;
        if (updates.userDocuments !== undefined)
          updatedPersonalInfo.userDocuments = updates.userDocuments;
        if (updates.parentGuardian !== undefined)
          updatedPersonalInfo.parentGuardian = updates.parentGuardian;
        if (updates.paystackSubaccount === null) {
          delete updatedPersonalInfo.paystackSubaccount;
        } else if (updates.paystackSubaccount !== undefined) {
          updatedPersonalInfo.paystackSubaccount = updates.paystackSubaccount;
        }

        // Organization data stored directly within personalInformation map
        if (updates.description !== undefined)
          updatedPersonalInfo.description = updates.description;
        if (updates.address !== undefined)
          updatedPersonalInfo.address = updates.address;
        if (updates.location !== undefined)
          updatedPersonalInfo.location = updates.location;
        if (updates.country !== undefined)
          updatedPersonalInfo.country = updates.country;
        if (updates.baseCurrency !== undefined)
          updatedPersonalInfo.baseCurrency = updates.baseCurrency;
        if (updates.orgType !== undefined)
          updatedPersonalInfo.orgType = updates.orgType;
        if (updates.institutionPhase !== undefined)
          updatedPersonalInfo.institutionPhase = updates.institutionPhase;
        if (updates.basicEducationConfig !== undefined)
          updatedPersonalInfo.basicEducationConfig = updates.basicEducationConfig;
        if (updates.higherEducationConfig !== undefined)
          updatedPersonalInfo.higherEducationConfig = updates.higherEducationConfig;
        if (updates.academicSetupCompleted !== undefined)
          updatedPersonalInfo.academicSetupCompleted = updates.academicSetupCompleted;
        if (updates.academicSetupCompletedAt !== undefined)
          updatedPersonalInfo.academicSetupCompletedAt = updates.academicSetupCompletedAt;
        if (updates.academicSetupSkippedAt !== undefined)
          updatedPersonalInfo.academicSetupSkippedAt = updates.academicSetupSkippedAt;
        if (updates.registrationId !== undefined)
          updatedPersonalInfo.registrationId = updates.registrationId;
        if (updates.isAccredited !== undefined)
          updatedPersonalInfo.isAccredited = updates.isAccredited;
        if (updates.accreditingBody !== undefined)
          updatedPersonalInfo.accreditingBody = updates.accreditingBody;
        if (updates.accreditationStatus !== undefined)
          updatedPersonalInfo.accreditationStatus = updates.accreditationStatus;
        if (updates.accreditationDocUrl !== undefined)
          updatedPersonalInfo.accreditationDocUrl = updates.accreditationDocUrl;
        if (updates.ownerId !== undefined)
          updatedPersonalInfo.ownerId = updates.ownerId;
        if (updates.logoUrl !== undefined)
          updatedPersonalInfo.logoUrl = updates.logoUrl;
        if (updates.motto !== undefined)
          updatedPersonalInfo.motto = updates.motto;
        if (updates.phone !== undefined)
          updatedPersonalInfo.phone = updates.phone;
        if (updates.website !== undefined)
          updatedPersonalInfo.website = updates.website;
        if (updates.themeColor !== undefined)
          updatedPersonalInfo.themeColor = updates.themeColor;
        if (updates.academicHighlights !== undefined)
          updatedPersonalInfo.academicHighlights = updates.academicHighlights;
        if (updates.isDeleted !== undefined)
          updatedPersonalInfo.isDeleted = updates.isDeleted;
        if (updates.isSuspended !== undefined)
          updatedPersonalInfo.isSuspended = updates.isSuspended;
        if (updates.suspendedAt !== undefined)
          updatedPersonalInfo.suspendedAt = updates.suspendedAt;
        if (updates.suspendedReason !== undefined)
          updatedPersonalInfo.suspendedReason = updates.suspendedReason;

        // Remove undefined keys so Firestore doesn't fail
        const sanitizedPersonalInfo = Object.fromEntries(
          Object.entries(updatedPersonalInfo).filter(
            ([, v]) => v !== undefined,
          ),
        );

        if (
          JSON.stringify(sanitizedPersonalInfo) !== JSON.stringify(personalInfo)
        ) {
          await updateDoc(docRef, {
            "user.personalInformation": sanitizedPersonalInfo,
          });
        }
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        triggerFirestoreQuotaCooldown();
        warnFirestoreQuotaOnce(`backpack/${currentUser.id}.updateCurrentUser`);
        return;
      }
      console.error("Error updating user", err);
    }
  };

  useEffect(() => {
    let unsubscribeDoc: (() => void) | null = null;
    const unsubscribeAuth = onAuthStateChanged(
      auth,
      (user: FirebaseUser | null) => {
        if (unsubscribeDoc) {
          unsubscribeDoc();
          unsubscribeDoc = null;
        }
        setFirebaseUser(user);
        if (user) {
          voidStoredGuestIdentity();
          // Use onSnapshot to continuously sync the user doc
          unsubscribeDoc = onSnapshot(
            doc(db, "backpack", user.uid),
            (docSnap: { exists: () => any; data: () => any }) => {
              if (docSnap.exists()) {
                const data = docSnap.data();
                const userObj = Array.isArray(data.user)
                  ? data.user[0]
                  : data.user;
                const personalInfo = userObj?.personalInformation;

                if (personalInfo) {
                  if (personalInfo.isDeleted) {
                    signOut(auth).catch(() => {});
                    setCurrentUser(null);
                    setLoading(false);
                    return;
                  }

                  const userEmail = personalInfo.email || user.email || "";
                  const isSuperAdminEmail = userEmail.toLowerCase() === "ekenehq@gmail.com";

                  setCurrentUser({
                    id: user.uid,
                    name:
                      personalInfo.fullname ||
                      personalInfo.name ||
                      user.displayName ||
                      user.email?.split("@")[0],
                    email: userEmail,
                    role: isSuperAdminEmail ? "super_admin" : (personalInfo.role || "student"),
                    createdAt:
                      personalInfo.createdAt || new Date().toISOString(),
                    lastRoleSwitchAt: personalInfo.lastRoleSwitchAt,
                    headline: personalInfo.headline,
                    bio: personalInfo.bio,
                    cvUrl: personalInfo.cvUrl,
                    kycDocumentUrl: personalInfo.kycDocumentUrl,
                    kycVerified: personalInfo.kycVerified,
                    registrationVerified:
                      typeof personalInfo.registrationVerified === "boolean"
                        ? personalInfo.registrationVerified
                        : undefined,
                    accreditationVerified:
                      typeof personalInfo.accreditationVerified === "boolean"
                        ? personalInfo.accreditationVerified
                        : undefined,
                    userDocuments: personalInfo.userDocuments,
                    parentGuardian: personalInfo.parentGuardian,
                    paystackSubaccount: personalInfo.paystackSubaccount,
                    description: personalInfo.description,
                    address: personalInfo.address,
                    location: personalInfo.location,
                    country: personalInfo.country,
                    baseCurrency: personalInfo.baseCurrency,
                    orgType: personalInfo.orgType,
                    institutionPhase: personalInfo.institutionPhase,
                    basicEducationConfig: personalInfo.basicEducationConfig,
                    higherEducationConfig: personalInfo.higherEducationConfig,
                    academicSetupCompleted:
                      typeof personalInfo.academicSetupCompleted === "boolean"
                        ? personalInfo.academicSetupCompleted
                        : undefined,
                    academicSetupCompletedAt: personalInfo.academicSetupCompletedAt,
                    academicSetupSkippedAt: personalInfo.academicSetupSkippedAt,
                    registrationId: personalInfo.registrationId,
                    isAccredited: personalInfo.isAccredited,
                    accreditingBody: personalInfo.accreditingBody,
                    accreditationStatus: personalInfo.accreditationStatus,
                    accreditationDocUrl: personalInfo.accreditationDocUrl,
                    ownerId: personalInfo.ownerId || user.uid,
                    logoUrl: personalInfo.logoUrl,
                    motto: personalInfo.motto,
                    phone: personalInfo.phone,
                    website: personalInfo.website,
                    themeColor: personalInfo.themeColor,
                    academicHighlights: personalInfo.academicHighlights,
                    isDeleted: personalInfo.isDeleted,
                    isSuspended: personalInfo.isSuspended,
                    suspendedAt: personalInfo.suspendedAt,
                    suspendedReason: personalInfo.suspendedReason,
                  } as User);
                }
              }
              setLoading(false);
            },
            (error: any) => {
              if (isFirestoreQuotaError(error)) {
                triggerFirestoreQuotaCooldown();
                warnFirestoreQuotaOnce(`backpack/${user.uid}.onSnapshot`);
              } else {
                console.warn("User data listener notice:", error?.message || error);
              }
              setLoading(false);
            },
          );
        } else {
          setCurrentUser(null);
          setLoading(false);
        }
      },
    );

    return () => {
      unsubscribeAuth();
      if (unsubscribeDoc) unsubscribeDoc();
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        firebaseUser,
        loading,
        updateCurrentUser,
        switchRole,
        signup,
        login,
        loginWithGoogle,
        resetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
