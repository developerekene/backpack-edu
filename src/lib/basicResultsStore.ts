import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import type {
  BasicArmWorkflowState,
  BasicEducationConfig,
  BasicStudentTermRecord,
  BasicTermArmResultDoc,
  Organization,
} from "../types";

const sanitizeSegment = (val: string) =>
  String(val || "default")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 64) || "default";

export const buildArmResultDocId = (
  sessionId: string,
  termId: string,
  classId: string,
  armId: string,
): string =>
  `${sanitizeSegment(sessionId)}__${sanitizeSegment(termId)}__${sanitizeSegment(classId)}__${sanitizeSegment(armId)}`;

export const getOrgOwnerStorageId = (
  org?: Partial<Organization> | null,
): string => {
  if (!org) return "";
  if (org.ownerId && String(org.ownerId).trim()) {
    return String(org.ownerId).trim();
  }
  if (org.id && String(org.id).trim()) {
    return String(org.id).replace(/^org_/, "").trim();
  }
  return "";
};

const localCacheKey = (orgOwnerId: string, docId: string) =>
  `bp_basic_arm_results_v1_${sanitizeSegment(orgOwnerId)}_${docId}`;

export const stripUndefinedDeep = <T>(val: T): T => {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    Object.entries(val as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return val;
};

export const createDefaultArmWorkflow = (
  sessionId: string,
  termId: string,
  classId: string,
  armId: string,
  requireFeeClearanceDefault?: boolean,
): BasicArmWorkflowState => ({
  sessionId,
  termId,
  classId,
  armId,
  armStatus: "draft",
  subjectStatuses: {},
  requireFeeClearance: Boolean(requireFeeClearanceDefault),
  feeClearedStudentIds: {},
  verificationSalt: `${sanitizeSegment(sessionId).slice(0, 8)}-${sanitizeSegment(armId).slice(0, 6)}`,
});

const mergeRecordsById = (
  primary: BasicStudentTermRecord[],
  fallback: BasicStudentTermRecord[],
): BasicStudentTermRecord[] => {
  const byKey = new Map<string, BasicStudentTermRecord>();
  fallback.forEach((rec) => {
    const key =
      rec.id ||
      `${rec.sessionId}_${rec.termId}_${rec.classId}_${rec.armId}_${rec.studentId}`;
    byKey.set(key, rec);
  });
  primary.forEach((rec) => {
    const key =
      rec.id ||
      `${rec.sessionId}_${rec.termId}_${rec.classId}_${rec.armId}_${rec.studentId}`;
    byKey.set(key, rec);
  });
  return Array.from(byKey.values());
};

/**
 * Loads one class arm's term result document from the scalable Firestore subcollection:
 * `/backpack/{orgOwnerId}/basicTermResults/{sessionId}__{termId}__{classId}__{armId}`
 * Seamlessly falls back to local cache and merges any legacy `organization.basicEducationConfig.termRecords`.
 */
export const loadArmTermResultDoc = async (params: {
  orgId: string;
  orgOwnerId: string;
  sessionId: string;
  termId: string;
  classId: string;
  armId: string;
  config?: BasicEducationConfig | null;
  schoolName?: string;
  sessionName?: string;
  termName?: string;
  className?: string;
  armName?: string;
}): Promise<BasicTermArmResultDoc> => {
  const {
    orgId,
    orgOwnerId,
    sessionId,
    termId,
    classId,
    armId,
    config,
    schoolName,
    sessionName,
    termName,
    className,
    armName,
  } = params;

  const docId = buildArmResultDocId(sessionId, termId, classId, armId);
  const legacyRecords = (config?.termRecords || []).filter(
    (r) =>
      r.sessionId === sessionId &&
      r.termId === termId &&
      r.classId === classId &&
      r.armId === armId,
  );

  let cachedDoc: BasicTermArmResultDoc | null = null;
  if (typeof window !== "undefined" && orgOwnerId) {
    try {
      const raw = window.localStorage.getItem(localCacheKey(orgOwnerId, docId));
      if (raw) {
        cachedDoc = JSON.parse(raw) as BasicTermArmResultDoc;
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  let remoteDoc: BasicTermArmResultDoc | null = null;
  if (db && orgOwnerId) {
    try {
      const ref = doc(db, "backpack", orgOwnerId, "basicTermResults", docId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        remoteDoc = snap.data() as BasicTermArmResultDoc;
      }
    } catch (err) {
      console.warn("[basicResultsStore] Firestore read fallback:", err);
    }
  }

  const chosen = remoteDoc || cachedDoc;
  const mergedRecords = mergeRecordsById(
    chosen?.records || [],
    legacyRecords,
  );

  const workflow: BasicArmWorkflowState = {
    ...createDefaultArmWorkflow(
      sessionId,
      termId,
      classId,
      armId,
      config?.requireFeeClearanceDefault,
    ),
    ...(chosen?.workflow || {}),
    subjectStatuses: {
      ...(chosen?.workflow?.subjectStatuses || {}),
    },
    feeClearedStudentIds: {
      ...(chosen?.workflow?.feeClearedStudentIds || {}),
    },
  };

  return {
    id: docId,
    orgId,
    orgOwnerId,
    sessionId,
    termId,
    classId,
    armId,
    schoolName: schoolName || chosen?.schoolName || "",
    sessionName: sessionName || chosen?.sessionName || "",
    termName: termName || chosen?.termName || "",
    className: className || chosen?.className || "",
    armName: armName || chosen?.armName || "",
    gradingMode:
      config?.gradingMode || chosen?.gradingMode || "numeric_components",
    records: mergedRecords,
    workflow,
    updatedAt: chosen?.updatedAt || new Date().toISOString(),
  };
};

/**
 * Saves one class arm's term result document directly to `/backpack/{orgOwnerId}/basicTermResults/{docId}`
 * and mirrors to local cache so large schools never bloat `organization.basicEducationConfig`.
 */
export const saveArmTermResultDoc = async (
  resultDoc: BasicTermArmResultDoc,
): Promise<BasicTermArmResultDoc> => {
  const cleaned = stripUndefinedDeep({
    ...resultDoc,
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== "undefined" && cleaned.orgOwnerId) {
    try {
      window.localStorage.setItem(
        localCacheKey(cleaned.orgOwnerId, cleaned.id),
        JSON.stringify(cleaned),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  if (db && cleaned.orgOwnerId) {
    const ref = doc(
      db,
      "backpack",
      cleaned.orgOwnerId,
      "basicTermResults",
      cleaned.id,
    );
    await setDoc(ref, cleaned, { merge: true });
  }

  return cleaned;
};

/**
 * Loads all term records across all terms and arms for an academic session from
 * `/backpack/{orgOwnerId}/basicTermResults` so End-of-Year Class Promotion calculates
 * true cumulative multi-term averages at full school scale.
 */
export const loadSessionTermRecords = async (
  orgOwnerId: string,
  sessionId: string,
  legacyTermRecords: BasicStudentTermRecord[] = [],
): Promise<BasicStudentTermRecord[]> => {
  const remoteRecords: BasicStudentTermRecord[] = [];

  if (db && orgOwnerId && sessionId) {
    try {
      const colRef = collection(db, "backpack", orgOwnerId, "basicTermResults");
      const q = query(
        colRef,
        where("sessionId", "==", sessionId),
        limit(250),
      );
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const data = docSnap.data() as BasicTermArmResultDoc;
        if (Array.isArray(data?.records)) {
          remoteRecords.push(...data.records);
        }
      });
    } catch (err) {
      console.warn("[basicResultsStore] Session records query fallback:", err);
    }
  }

  // Also check localStorage cache for offline/optimistic saves in this session
  if (typeof window !== "undefined" && orgOwnerId && sessionId) {
    const prefix = `bp_basic_arm_results_v1_${sanitizeSegment(orgOwnerId)}_${sanitizeSegment(sessionId)}__`;
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as BasicTermArmResultDoc;
            if (Array.isArray(parsed?.records)) {
              remoteRecords.push(...parsed.records);
            }
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  const sessionLegacy = legacyTermRecords.filter(
    (r) => r.sessionId === sessionId,
  );
  return mergeRecordsById(remoteRecords, sessionLegacy);
};

/**
 * Public read helper for `/verify-report` QR verification page.
 */
export const loadVerificationReportDoc = async (
  orgOwnerId: string,
  docId: string,
): Promise<BasicTermArmResultDoc | null> => {
  if (!orgOwnerId || !docId) return null;

  if (db) {
    try {
      const ref = doc(db, "backpack", orgOwnerId, "basicTermResults", docId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return snap.data() as BasicTermArmResultDoc;
      }
    } catch (err) {
      console.warn("[basicResultsStore] Verify fetch fallback:", err);
    }
  }

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(localCacheKey(orgOwnerId, docId));
      if (raw) return JSON.parse(raw) as BasicTermArmResultDoc;
    } catch {
      // Ignore
    }
  }

  return null;
};

/**
 * Loads all arm result documents for a school (used for Student/Parent Session -> Term
 * published Report Cards view and cross-arm Class-wide ranking / Annual Broadsheets).
 */
export const loadAllOrgArmResultDocs = async (
  orgOwnerId: string,
): Promise<BasicTermArmResultDoc[]> => {
  if (!orgOwnerId) return [];
  const byId = new Map<string, BasicTermArmResultDoc>();

  if (typeof window !== "undefined") {
    const prefix = `bp_basic_arm_results_v1_${sanitizeSegment(orgOwnerId)}_`;
    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          const raw = window.localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw) as BasicTermArmResultDoc;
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
      const colRef = collection(db, "backpack", orgOwnerId, "basicTermResults");
      const snap = await getDocs(query(colRef, limit(300)));
      snap.forEach((d) => {
        const data = d.data() as BasicTermArmResultDoc;
        if (data?.id) byId.set(data.id, data);
      });
    } catch (err) {
      console.warn("[basicResultsStore] Org arm docs query fallback:", err);
    }
  }

  return Array.from(byId.values());
};

