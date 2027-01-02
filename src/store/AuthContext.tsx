/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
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
  signInWithRedirect,
  getRedirectResult,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
} from "firebase/auth";
import {
  doc,
  getDoc,
  updateDoc,
  onSnapshot,
  setDoc,
  collection,
  getDocs,
  query,
  where,
  limit,
} from "firebase/firestore";
import { User, Role, Course, OrgMember, EnrollmentRequest } from "../types";
import {
  GOOGLE_FIRESTORE_TIMEOUT_MS,
  GOOGLE_POPUP_FOCUS_GRACE_MS,
  GOOGLE_POPUP_MAX_WAIT_MS,
  GoogleAuthStalledError,
  canReRegisterDeletedProfile,
  clearPendingGoogleRedirect,
  doesProfileMatchVerifiedEmail,
  formatGoogleAuthError,
  getFirebaseErrorCode,
  isAccountActivelySuspended,
  isStandaloneOrWebViewEnvironment,
  readPendingGoogleRedirect,
  savePendingGoogleRedirect,
  shouldFallbackToRedirect,
  withTimeout,
} from "../lib/googleAuth";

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
  googleRedirectLoading: boolean;
  googleAuthError: string | null;
  clearGoogleAuthError: () => void;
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
    options?: { mode?: "login" | "signup"; redirectTarget?: string },
  ) => Promise<{
    user: FirebaseUser | null;
    role: Role;
    isNewUser: boolean;
    redirected?: boolean;
  }>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState>({
  currentUser: null,
  firebaseUser: null,
  loading: true,
  googleRedirectLoading: false,
  googleAuthError: null,
  clearGoogleAuthError: () => {},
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

const mapPersonalInfoToUser = (
  uid: string,
  personalInfo: Record<string, any>,
  firebaseUser: FirebaseUser,
  fallbackRole: Role = "student",
): User => {
  const userEmail = personalInfo.email || firebaseUser.email || "";
  const isSuperAdminEmail = userEmail.trim().toLowerCase() === "ekenehq@gmail.com";

  return {
    id: uid,
    name:
      personalInfo.fullname ||
      personalInfo.name ||
      firebaseUser.displayName ||
      userEmail.split("@")[0] ||
      "Backpack User",
    email: userEmail,
    role: isSuperAdminEmail ? "super_admin" : (personalInfo.role || fallbackRole),
    createdAt: personalInfo.createdAt || new Date().toISOString(),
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
    ownerId: personalInfo.ownerId || uid,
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
  } as User;
};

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
  const [googleRedirectLoading, setGoogleRedirectLoading] = useState<boolean>(() =>
    Boolean(readPendingGoogleRedirect()),
  );
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const googleAuthInFlightRef = useRef(false);

  const clearGoogleAuthError = useCallback(() => setGoogleAuthError(null), []);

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

    googleAuthInFlightRef.current = true;
    try {
      let user: FirebaseUser;
      try {
        const userCredential = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password,
        );
        user = userCredential.user;
      } catch (createErr: unknown) {
        const code = getFirebaseErrorCode(createErr);
        if (code !== "auth/email-already-in-use") {
          throw createErr;
        }

        // If this email belonged to a previously deleted account and the user proves ownership
        // with their password, let them cleanly recreate a fresh account (while keeping active
        // and suspended accounts protected).
        let signedInExisting: FirebaseUser;
        try {
          const existingCred = await signInWithEmailAndPassword(auth, cleanEmail, password);
          signedInExisting = existingCred.user;
        } catch {
          throw createErr;
        }

        const existingSnap = await getDoc(doc(db, "backpack", signedInExisting.uid));
        if (existingSnap.exists()) {
          const existingData = existingSnap.data();
          const existingUserObj = Array.isArray(existingData.user)
            ? existingData.user[0]
            : existingData.user;
          const existingPersonalInfo = existingUserObj?.personalInformation as
            | Record<string, unknown>
            | undefined;

          if (!canReRegisterDeletedProfile(existingPersonalInfo)) {
            await signOut(auth).catch(() => {});
            throw createErr;
          }
        }

        user = signedInExisting;
      }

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
        email: cleanEmail,
        role: effectiveRole,
        createdAt: new Date().toISOString(),
        ownerId: user.uid,
        kycVerified: false,
        isDeleted: false,
        isSuspended: false,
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

      // Initialize the fresh user document in Firestore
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
        email: cleanEmail,
        role: effectiveRole,
        createdAt: personalInformation.createdAt,
        kycVerified: false,
        ownerId: user.uid,
        isDeleted: false,
        isSuspended: false,
      } as User;

      voidStoredGuestIdentity();
      setCurrentUser(newUserObj);
      setFirebaseUser(user);
      setLoading(false);

      return { user, role: effectiveRole };
    } finally {
      googleAuthInFlightRef.current = false;
    }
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

        if (personalInfo?.isDeleted && !isAccountActivelySuspended(personalInfo)) {
          await signOut(auth);
          throw new Error(
            "Account Deleted: This account was deleted. You can create a fresh account on the Sign Up page or continue with Google.",
          );
        }

        if (cleanEmail === "ekenehq@gmail.com") {
          userRole = "super_admin";
        } else {
          userRole = personalInfo?.role || "student";
        }

        if (personalInfo) {
          setCurrentUser(mapPersonalInfoToUser(user.uid, personalInfo, user, userRole));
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

  const findExistingProfileByVerifiedEmail = async (
    uid: string,
    rawEmail: string,
    emailVerified: boolean,
  ): Promise<{ id: string; userObj: Record<string, any> } | null> => {
    if (!emailVerified || isFirestoreQuotaCooldownActive()) return null;
    const cleanEmail = rawEmail.trim().toLowerCase();
    if (!cleanEmail) return null;

    const candidatesToQuery = [cleanEmail];
    const trimmedOriginal = rawEmail.trim();
    if (trimmedOriginal && trimmedOriginal !== cleanEmail) {
      candidatesToQuery.push(trimmedOriginal);
    }

    for (const emailCandidate of candidatesToQuery) {
      try {
        const snap = await withTimeout(
          getDocs(
            query(
              collection(db, "backpack"),
              where("user.personalInformation.email", "==", emailCandidate),
              limit(5),
            ),
          ),
          GOOGLE_FIRESTORE_TIMEOUT_MS,
          "Email profile lookup timed out",
        );

        for (const docItem of snap.docs) {
          if (docItem.id === uid) continue;
          const data = docItem.data();
          const userObj = Array.isArray(data.user) ? data.user[0] : data.user;
          const pi = userObj?.personalInformation as Record<string, unknown> | undefined;
          // Ignore previously deleted legacy docs so returning users get a fresh account,
          // while still matching active and actively suspended accounts.
          if (
            doesProfileMatchVerifiedEmail(pi, cleanEmail, emailVerified) &&
            !canReRegisterDeletedProfile(pi)
          ) {
            return { id: docItem.id, userObj: userObj as Record<string, any> };
          }
        }
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          triggerFirestoreQuotaCooldown();
          warnFirestoreQuotaOnce("backpack.googleEmailLookup");
          return null;
        }
        console.warn("[GoogleAuth] Email profile lookup skipped:", err);
      }
    }

    return null;
  };

  const completeGoogleAuthForUser = async (
    user: FirebaseUser,
    defaultRole: Role = "student",
  ): Promise<{ user: FirebaseUser; role: Role; isNewUser: boolean }> => {
    googleAuthInFlightRef.current = true;
    try {
      const cleanEmail = (user.email || "").trim().toLowerCase();
      const fallbackName =
        user.displayName?.trim() ||
        (cleanEmail ? cleanEmail.split("@")[0] : "Backpack User");
      const effectiveDefaultRole: Role =
        cleanEmail === "ekenehq@gmail.com" ? "super_admin" : defaultRole;

      const docRef = doc(db, "backpack", user.uid);
      let docSnapExists = false;
      let docSnapData: Record<string, any> | null = null;
      let firestoreLookupSucceeded = false;

      if (!isFirestoreQuotaCooldownActive()) {
        try {
          const snap = await withTimeout(
            getDoc(docRef),
            GOOGLE_FIRESTORE_TIMEOUT_MS,
            "Firestore profile lookup timed out",
          );
          firestoreLookupSucceeded = true;
          if (snap.exists()) {
            docSnapExists = true;
            docSnapData = snap.data() as Record<string, any>;
          }
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            triggerFirestoreQuotaCooldown();
            warnFirestoreQuotaOnce(`backpack/${user.uid}.googleGetDoc`);
          } else {
            console.warn("[GoogleAuth] Direct profile lookup fallback:", err);
          }
        }
      }

      // 1. Existing user matched directly by Firebase Auth UID
      if (docSnapExists && docSnapData) {
        const userObj = Array.isArray(docSnapData.user)
          ? docSnapData.user[0]
          : docSnapData.user;
        const personalInfo = userObj?.personalInformation;

        // If the account was deleted (and NOT actively suspended), let them re-register
        // cleanly by falling through to fresh account initialization below.
        const isReRegisteringDeleted = Boolean(
          personalInfo && canReRegisterDeletedProfile(personalInfo),
        );

        if (personalInfo && !isReRegisteringDeleted) {
          const existingUser = mapPersonalInfoToUser(
            user.uid,
            personalInfo,
            user,
            effectiveDefaultRole,
          );
          voidStoredGuestIdentity();
          setCurrentUser(existingUser);
          setFirebaseUser(user);
          setLoading(false);
          return { user, role: existingUser.role, isNewUser: false };
        }

        if (!isReRegisteringDeleted) {
          // Document existed without personalInformation — hydrate cleanly without clobbering sibling fields
          const nowIso = new Date().toISOString();
          const repairedPersonalInfo = {
            id: user.uid,
            fullname: fallbackName,
            name: fallbackName,
            email: user.email || cleanEmail,
            role: effectiveDefaultRole,
            createdAt: nowIso,
            ownerId: user.uid,
            kycVerified: false,
            isDeleted: false,
            isSuspended: false,
            ...(user.photoURL ? { avatar: user.photoURL } : {}),
          };
          const repairedUser = mapPersonalInfoToUser(
            user.uid,
            repairedPersonalInfo,
            user,
            effectiveDefaultRole,
          );
          voidStoredGuestIdentity();
          setCurrentUser(repairedUser);
          setFirebaseUser(user);
          setLoading(false);

          if (!isFirestoreQuotaCooldownActive()) {
            withTimeout(
              setDoc(
                docRef,
                {
                  user: {
                    ...(userObj && typeof userObj === "object" ? userObj : {}),
                    personalInformation: repairedPersonalInfo,
                  },
                },
                { merge: true },
              ),
              GOOGLE_FIRESTORE_TIMEOUT_MS,
            ).catch((err) => {
              if (isFirestoreQuotaError(err)) {
                triggerFirestoreQuotaCooldown();
                warnFirestoreQuotaOnce(`backpack/${user.uid}.repairPersonalInfo`);
              }
            });
          }
          return { user, role: repairedUser.role, isNewUser: false };
        }
      }

      // 2. If no active doc under this UID, check for an existing active/suspended account with the same verified email
      if (firestoreLookupSucceeded) {
        const matchedProfile = await findExistingProfileByVerifiedEmail(
          user.uid,
          user.email || cleanEmail,
          Boolean(user.emailVerified),
        );

        if (matchedProfile) {
          const legacyPersonalInfo = matchedProfile.userObj?.personalInformation || {};

          const linkedPersonalInfo = {
            ...legacyPersonalInfo,
            id: user.uid,
            email: legacyPersonalInfo.email || user.email || cleanEmail,
            fullname: legacyPersonalInfo.fullname || legacyPersonalInfo.name || fallbackName,
            name: legacyPersonalInfo.name || legacyPersonalInfo.fullname || fallbackName,
            ownerId: legacyPersonalInfo.ownerId || matchedProfile.id,
            linkedAccountId: matchedProfile.id,
            ...(user.photoURL && !legacyPersonalInfo.avatar ? { avatar: user.photoURL } : {}),
          };

          const linkedUser = mapPersonalInfoToUser(
            user.uid,
            linkedPersonalInfo,
            user,
            effectiveDefaultRole,
          );

          voidStoredGuestIdentity();
          setCurrentUser(linkedUser);
          setFirebaseUser(user);
          setLoading(false);

          if (!isFirestoreQuotaCooldownActive()) {
            try {
              await withTimeout(
                setDoc(docRef, {
                  user: {
                    ...matchedProfile.userObj,
                    personalInformation: linkedPersonalInfo,
                    enrollmentRequests: Array.isArray(matchedProfile.userObj?.enrollmentRequests)
                      ? matchedProfile.userObj.enrollmentRequests
                      : [],
                    orgJoinRequests: Array.isArray(matchedProfile.userObj?.orgJoinRequests)
                      ? matchedProfile.userObj.orgJoinRequests
                      : [],
                    course: matchedProfile.userObj?.course || {
                      orgMembers: [],
                      courses: [],
                      userProgress: [],
                      materials: [],
                      attendance: [],
                      assessments: [],
                      submissions: [],
                      scheduleEvents: [],
                      messages: [],
                    },
                  },
                }),
                GOOGLE_FIRESTORE_TIMEOUT_MS,
                "Linking existing account timed out",
              );
            } catch (err) {
              if (isFirestoreQuotaError(err)) {
                triggerFirestoreQuotaCooldown();
                warnFirestoreQuotaOnce(`backpack/${user.uid}.linkGoogleProfile`);
              } else {
                console.warn("[GoogleAuth] Background link write deferred:", err);
              }
            }
          }

          return { user, role: linkedUser.role, isNewUser: false };
        }
      }

      // 3. Brand-new user or re-registered deleted account (never overwrites remote docs if lookup failed)
      const nowIso = new Date().toISOString();
      const personalInformation = {
        id: user.uid,
        fullname: fallbackName,
        name: fallbackName,
        email: user.email || cleanEmail,
        role: effectiveDefaultRole,
        createdAt: nowIso,
        ownerId: user.uid,
        kycVerified: false,
        isDeleted: false,
        isSuspended: false,
        ...(user.photoURL ? { avatar: user.photoURL } : {}),
      };

      const newUserObj = mapPersonalInfoToUser(
        user.uid,
        personalInformation,
        user,
        effectiveDefaultRole,
      );

      if (firestoreLookupSucceeded && !isFirestoreQuotaCooldownActive()) {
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

        try {
          await withTimeout(
            setDoc(docRef, {
              user: {
                personalInformation,
                enrollmentRequests: [],
                orgJoinRequests: [],
                course,
              },
            }),
            GOOGLE_FIRESTORE_TIMEOUT_MS,
            "Creating Google profile timed out",
          );
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            triggerFirestoreQuotaCooldown();
            warnFirestoreQuotaOnce(`backpack/${user.uid}.googleSetDoc`);
          } else {
            console.warn("[GoogleAuth] Initial profile write deferred:", err);
          }
        }
      }

      voidStoredGuestIdentity();
      setCurrentUser(newUserObj);
      setFirebaseUser(user);
      setLoading(false);
      return { user, role: effectiveDefaultRole, isNewUser: firestoreLookupSucceeded };
    } finally {
      googleAuthInFlightRef.current = false;
    }
  };

  const signInWithGooglePopupWatched = (
    provider: GoogleAuthProvider,
  ): Promise<FirebaseUser> => {
    return new Promise<FirebaseUser>((resolve, reject) => {
      let settled = false;
      let popupTookFocus = false;
      let focusGraceTimer: ReturnType<typeof setTimeout> | null = null;
      const initialUid = auth.currentUser?.uid || null;

      const cleanup = () => {
        if (focusGraceTimer) {
          clearTimeout(focusGraceTimer);
          focusGraceTimer = null;
        }
        clearTimeout(maxWaitTimer);
        unsubscribeAuth();
        if (typeof window !== "undefined") {
          window.removeEventListener("blur", handleBlur);
          window.removeEventListener("focus", handleFocusReturn);
        }
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", handleVisibilityChange);
        }
      };

      const finishResolve = (signedInUser: FirebaseUser) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(signedInUser);
      };

      const finishReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const scheduleFocusReturnCheck = () => {
        if (settled || !popupTookFocus) return;
        if (focusGraceTimer) clearTimeout(focusGraceTimer);
        focusGraceTimer = setTimeout(() => {
          if (settled) return;
          if (auth.currentUser && auth.currentUser.uid !== initialUid) {
            finishResolve(auth.currentUser);
            return;
          }
          finishReject(new GoogleAuthStalledError());
        }, GOOGLE_POPUP_FOCUS_GRACE_MS);
      };

      const handleBlur = () => {
        popupTookFocus = true;
        if (focusGraceTimer) {
          clearTimeout(focusGraceTimer);
          focusGraceTimer = null;
        }
      };

      const handleFocusReturn = () => {
        scheduleFocusReturnCheck();
      };

      const handleVisibilityChange = () => {
        if (document.visibilityState === "hidden") {
          handleBlur();
        } else if (document.visibilityState === "visible") {
          scheduleFocusReturnCheck();
        }
      };

      const unsubscribeAuth = onAuthStateChanged(auth, (u) => {
        if (u && u.uid !== initialUid) {
          finishResolve(u);
        }
      });

      const maxWaitTimer = setTimeout(() => {
        if (settled) return;
        if (auth.currentUser && auth.currentUser.uid !== initialUid) {
          finishResolve(auth.currentUser);
          return;
        }
        finishReject(new GoogleAuthStalledError());
      }, GOOGLE_POPUP_MAX_WAIT_MS);

      if (typeof window !== "undefined") {
        window.addEventListener("blur", handleBlur);
        window.addEventListener("focus", handleFocusReturn);
      }
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", handleVisibilityChange);
      }

      signInWithPopup(auth, provider)
        .then((cred) => finishResolve(cred.user))
        .catch((err) => {
          // If Firebase already authenticated the user via shared storage despite popup error, honor it
          if (auth.currentUser && auth.currentUser.uid !== initialUid) {
            finishResolve(auth.currentUser);
            return;
          }
          finishReject(err);
        });
    });
  };

  const loginWithGoogle = async (
    defaultRole: Role = "student",
    options?: { mode?: "login" | "signup"; redirectTarget?: string },
  ) => {
    setGoogleAuthError(null);
    const mode = options?.mode || "login";
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    // Standalone PWAs, Android TWA/WebView, and in-app browsers orphan popups — use redirect directly
    if (isStandaloneOrWebViewEnvironment()) {
      savePendingGoogleRedirect({
        role: defaultRole,
        mode,
        redirectTarget: options?.redirectTarget,
        startedAt: Date.now(),
      });
      await signInWithRedirect(auth, provider);
      return { user: null, role: defaultRole, isNewUser: false, redirected: true };
    }

    let signedInUser: FirebaseUser;
    try {
      signedInUser = await signInWithGooglePopupWatched(provider);
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      console.error("[GoogleAuth] Popup sign-in error:", code || "unknown", err);
      if (shouldFallbackToRedirect(err)) {
        savePendingGoogleRedirect({
          role: defaultRole,
          mode,
          redirectTarget: options?.redirectTarget,
          startedAt: Date.now(),
        });
        await signInWithRedirect(auth, provider);
        return { user: null, role: defaultRole, isNewUser: false, redirected: true };
      }
      throw err;
    }

    return completeGoogleAuthForUser(signedInUser, defaultRole);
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

  // Complete any in-flight Google signInWithRedirect flow on app boot
  useEffect(() => {
    let active = true;
    const pending = readPendingGoogleRedirect();

    const finishRedirect = async () => {
      try {
        const result = await withTimeout(
          getRedirectResult(auth),
          10_000,
          "Google redirect result timed out",
        );

        if (!active) return;

        if (result?.user) {
          clearPendingGoogleRedirect();
          await completeGoogleAuthForUser(result.user, pending?.role || "student");
        } else if (pending) {
          clearPendingGoogleRedirect();
          if (auth.currentUser) {
            await completeGoogleAuthForUser(auth.currentUser, pending.role);
          } else {
            setGoogleAuthError(
              "Google sign-in didn't complete after returning to the app. Please try again or sign in with email.",
            );
          }
        }
      } catch (err) {
        if (!active) return;
        clearPendingGoogleRedirect();
        const code = getFirebaseErrorCode(err);
        if (pending || (code && code !== "auth/no-auth-event")) {
          console.error("[GoogleAuth] Redirect sign-in error:", code || "unknown", err);
          const formatted = formatGoogleAuthError(err, pending?.mode || "login");
          if (formatted) setGoogleAuthError(formatted);
        }
      } finally {
        if (active) {
          setGoogleRedirectLoading(false);
        }
      }
    };

    void finishRedirect();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
                    if (!googleAuthInFlightRef.current) {
                      signOut(auth).catch(() => {});
                      setCurrentUser(null);
                      setLoading(false);
                    }
                    return;
                  }

                  setCurrentUser(mapPersonalInfoToUser(user.uid, personalInfo, user));
                } else if (!googleAuthInFlightRef.current) {
                  const cleanEmail = (user.email || "").trim().toLowerCase();
                  setCurrentUser((prev) =>
                    prev && prev.id === user.uid
                      ? prev
                      : mapPersonalInfoToUser(
                          user.uid,
                          {
                            id: user.uid,
                            fullname:
                              user.displayName?.trim() ||
                              (cleanEmail ? cleanEmail.split("@")[0] : "Backpack User"),
                            email: user.email || cleanEmail,
                            role: cleanEmail === "ekenehq@gmail.com" ? "super_admin" : "student",
                            ownerId: user.uid,
                          },
                          user,
                        ),
                  );
                }
              } else if (!googleAuthInFlightRef.current) {
                const pending = readPendingGoogleRedirect();
                if (!pending) {
                  const cleanEmail = (user.email || "").trim().toLowerCase();
                  setCurrentUser((prev) =>
                    prev && prev.id === user.uid
                      ? prev
                      : mapPersonalInfoToUser(
                          user.uid,
                          {
                            id: user.uid,
                            fullname:
                              user.displayName?.trim() ||
                              (cleanEmail ? cleanEmail.split("@")[0] : "Backpack User"),
                            email: user.email || cleanEmail,
                            role: cleanEmail === "ekenehq@gmail.com" ? "super_admin" : "student",
                            ownerId: user.uid,
                          },
                          user,
                        ),
                  );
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
              // Ensure an already-authenticated user is never stranded with currentUser === null on listener error
              setCurrentUser((prev) => {
                if (prev && prev.id === user.uid) return prev;
                const cleanEmail = (user.email || "").trim().toLowerCase();
                return mapPersonalInfoToUser(
                  user.uid,
                  {
                    id: user.uid,
                    fullname:
                      user.displayName?.trim() ||
                      (cleanEmail ? cleanEmail.split("@")[0] : "Backpack User"),
                    email: user.email || cleanEmail,
                    role: cleanEmail === "ekenehq@gmail.com" ? "super_admin" : "student",
                    ownerId: user.uid,
                  },
                  user,
                );
              });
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
        googleRedirectLoading,
        googleAuthError,
        clearGoogleAuthError,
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
