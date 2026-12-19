import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";
import { getOrgOwnerStorageId, stripUndefinedDeep } from "./basicResultsStore";
import type {
  HigherCourseRegistrationDoc,
  HigherSemesterResultDoc,
} from "../types";

export { getOrgOwnerStorageId };

const sanitize = (val: string) =>
  String(val || "default")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 64) || "default";

export const buildHigherSemesterDocId = (
  sessionId: string,
  periodId: string,
  programId: string,
  level: string,
): string =>
  `${sanitize(sessionId)}__${sanitize(periodId)}__${sanitize(programId)}__${sanitize(level)}`;

export const buildHigherRegistrationDocId = (
  sessionId: string,
  periodId: string,
  studentId: string,
): string =>
  `${sanitize(sessionId)}__${sanitize(periodId)}__${sanitize(studentId)}`;

const semCacheKey = (orgOwnerId: string, docId: string) =>
  `bp_higher_sem_res_v1_${sanitize(orgOwnerId)}_${docId}`;

const regCacheKey = (orgOwnerId: string, docId: string) =>
  `bp_higher_course_reg_v1_${sanitize(orgOwnerId)}_${docId}`;

export const loadHigherSemesterResultDoc = async (params: {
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
}): Promise<HigherSemesterResultDoc> => {
  const docId = buildHigherSemesterDocId(
    params.sessionId,
    params.periodId,
    params.programId,
    params.level,
  );

  let cached: HigherSemesterResultDoc | null = null;
  if (typeof window !== "undefined" && params.orgOwnerId) {
    try {
      const raw = window.localStorage.getItem(
        semCacheKey(params.orgOwnerId, docId),
      );
      if (raw) cached = JSON.parse(raw) as HigherSemesterResultDoc;
    } catch {
      // Ignore corrupt cache
    }
  }

  let remote: HigherSemesterResultDoc | null = null;
  if (db && params.orgOwnerId) {
    try {
      const ref = doc(
        db,
        "backpack",
        params.orgOwnerId,
        "higherSemesterResults",
        docId,
      );
      const snap = await getDoc(ref);
      if (snap.exists()) {
        remote = snap.data() as HigherSemesterResultDoc;
      }
    } catch (err) {
      console.warn("[higherResultsStore] Firestore read fallback:", err);
    }
  }

  const chosen = remote || cached;
  return {
    id: docId,
    orgId: params.orgId,
    orgOwnerId: params.orgOwnerId,
    sessionId: params.sessionId,
    sessionName: params.sessionName || chosen?.sessionName || "",
    periodId: params.periodId,
    periodName: params.periodName || chosen?.periodName || "",
    facultyId: params.facultyId,
    facultyName: params.facultyName || chosen?.facultyName || "",
    departmentId: params.departmentId,
    departmentName: params.departmentName || chosen?.departmentName || "",
    programId: params.programId,
    programName: params.programName || chosen?.programName || "",
    degreeAward: params.degreeAward || chosen?.degreeAward || "",
    level: params.level,
    institutionName: params.institutionName || chosen?.institutionName || "",
    workflowStatus: chosen?.workflowStatus || "draft",
    courseStatuses: { ...(chosen?.courseStatuses || {}) },
    hodReviewedBy: chosen?.hodReviewedBy,
    hodReviewedAt: chosen?.hodReviewedAt,
    facultyBoardReviewedBy: chosen?.facultyBoardReviewedBy,
    facultyBoardReviewedAt: chosen?.facultyBoardReviewedAt,
    senateApprovedBy: chosen?.senateApprovedBy,
    senateApprovedAt: chosen?.senateApprovedAt,
    verificationSalt:
      chosen?.verificationSalt ||
      `${sanitize(params.sessionId).slice(0, 8)}-${sanitize(params.programId).slice(0, 6)}`,
    scoresByStudent: { ...(chosen?.scoresByStudent || {}) },
    feeLedgersByStudent: { ...(chosen?.feeLedgersByStudent || {}) },
    updatedAt: chosen?.updatedAt || new Date().toISOString(),
  };
};

export const saveHigherSemesterResultDoc = async (
  resultDoc: HigherSemesterResultDoc,
): Promise<HigherSemesterResultDoc> => {
  const cleaned = stripUndefinedDeep({
    ...resultDoc,
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== "undefined" && cleaned.orgOwnerId) {
    try {
      window.localStorage.setItem(
        semCacheKey(cleaned.orgOwnerId, cleaned.id),
        JSON.stringify(cleaned),
      );
    } catch {
      // Ignore quota errors
    }
  }

  if (db && cleaned.orgOwnerId) {
    const ref = doc(
      db,
      "backpack",
      cleaned.orgOwnerId,
      "higherSemesterResults",
      cleaned.id,
    );
    await setDoc(ref, cleaned, { merge: true });
  }

  return cleaned;
};

export const loadAllHigherSemesterResultDocs = async (
  orgOwnerId: string,
): Promise<HigherSemesterResultDoc[]> => {
  if (!orgOwnerId) return [];
  const byId = new Map<string, HigherSemesterResultDoc>();

  if (typeof window !== "undefined") {
    const prefix = `bp_higher_sem_res_v1_${sanitize(orgOwnerId)}_`;
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as HigherSemesterResultDoc;
            if (parsed?.id) byId.set(parsed.id, parsed);
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  if (db) {
    try {
      const colRef = collection(
        db,
        "backpack",
        orgOwnerId,
        "higherSemesterResults",
      );
      const snap = await getDocs(query(colRef, limit(300)));
      snap.forEach((d) => {
        const data = d.data() as HigherSemesterResultDoc;
        if (data?.id) byId.set(data.id, data);
      });
    } catch (err) {
      console.warn("[higherResultsStore] Load all semester docs fallback:", err);
    }
  }

  return Array.from(byId.values());
};

export const saveHigherCourseRegistrationDoc = async (
  regDoc: HigherCourseRegistrationDoc,
): Promise<HigherCourseRegistrationDoc> => {
  const cleaned = stripUndefinedDeep({
    ...regDoc,
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== "undefined" && cleaned.orgOwnerId) {
    try {
      window.localStorage.setItem(
        regCacheKey(cleaned.orgOwnerId, cleaned.id),
        JSON.stringify(cleaned),
      );
    } catch {
      // Ignore
    }
  }

  if (db && cleaned.orgOwnerId) {
    const ref = doc(
      db,
      "backpack",
      cleaned.orgOwnerId,
      "higherRegistrations",
      cleaned.id,
    );
    await setDoc(ref, cleaned, { merge: true });
  }

  return cleaned;
};

export const loadAllHigherCourseRegistrationDocs = async (
  orgOwnerId: string,
): Promise<HigherCourseRegistrationDoc[]> => {
  if (!orgOwnerId) return [];
  const byId = new Map<string, HigherCourseRegistrationDoc>();

  if (typeof window !== "undefined") {
    const prefix = `bp_higher_course_reg_v1_${sanitize(orgOwnerId)}_`;
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as HigherCourseRegistrationDoc;
            if (parsed?.id) byId.set(parsed.id, parsed);
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  if (db) {
    try {
      const colRef = collection(
        db,
        "backpack",
        orgOwnerId,
        "higherRegistrations",
      );
      const snap = await getDocs(query(colRef, limit(400)));
      snap.forEach((d) => {
        const data = d.data() as HigherCourseRegistrationDoc;
        if (data?.id) byId.set(data.id, data);
      });
    } catch (err) {
      console.warn("[higherResultsStore] Load registrations fallback:", err);
    }
  }

  return Array.from(byId.values());
};

export interface HigherVerificationRegistryRecord {
  code: string;
  docType: "transcript" | "certificate" | "result_slip" | "exam_docket" | "course_form";
  orgOwnerId: string;
  institutionName: string;
  studentId: string;
  studentName: string;
  matricNo: string;
  facultyName: string;
  departmentName: string;
  programName: string;
  degreeAward: string;
  sessionLabel: string;
  cgpaLabel: string;
  honoursClass: string;
  standing: string;
  totalUnitsEarned: number;
  approvedBy: string;
  issuedAt: string;
}

const verifyCacheKey = (orgOwnerId: string, code: string) =>
  `bp_higher_verify_v1_${sanitize(orgOwnerId)}_${sanitize(code)}`;

export const saveHigherVerificationRecord = async (
  rec: HigherVerificationRegistryRecord,
): Promise<void> => {
  const cleaned = stripUndefinedDeep(rec);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        verifyCacheKey(cleaned.orgOwnerId, cleaned.code),
        JSON.stringify(cleaned),
      );
    } catch {
      // Ignore
    }
  }
  if (db && cleaned.orgOwnerId && cleaned.code) {
    try {
      const ref = doc(
        db,
        "backpack",
        cleaned.orgOwnerId,
        "higherVerifications",
        cleaned.code,
      );
      await setDoc(ref, cleaned, { merge: true });
    } catch (err) {
      console.warn("[higherResultsStore] Verify record write fallback:", err);
    }
  }
};

export const loadHigherVerificationRecord = async (
  orgOwnerId: string,
  code: string,
): Promise<HigherVerificationRegistryRecord | null> => {
  if (!orgOwnerId || !code) return null;
  if (db) {
    try {
      const ref = doc(
        db,
        "backpack",
        orgOwnerId,
        "higherVerifications",
        code.toUpperCase(),
      );
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return snap.data() as HigherVerificationRegistryRecord;
      }
    } catch (err) {
      console.warn("[higherResultsStore] Verify read fallback:", err);
    }
  }
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(
        verifyCacheKey(orgOwnerId, code.toUpperCase()),
      );
      if (raw) return JSON.parse(raw) as HigherVerificationRegistryRecord;
    } catch {
      // Ignore
    }
  }
  return null;
};
