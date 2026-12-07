/* eslint-disable @typescript-eslint/no-explicit-any */
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../../lib/firebase";

export const sanitizeForFirestore = <T extends Record<string, any>>(
  record: T,
): T => {
  const cleaned: any = {};
  for (const key in record) {
    const val = record[key];
    if (val !== undefined) {
      if (
        typeof val === "object" &&
        val !== null &&
        !Array.isArray(val) &&
        !((val as any) instanceof Date)
      ) {
        cleaned[key] = sanitizeForFirestore(val as any);
      } else {
        cleaned[key] = val;
      }
    }
  }
  return cleaned as T;
};

// Helper function to extract user data whether stored as an object or legacy array
export const getUserData = (
  data: Record<string, unknown> | undefined,
): Record<string, unknown> => {
  if (!data) return {};
  if (Array.isArray(data.user)) {
    return (data.user[0] as Record<string, unknown>) || {};
  }
  return (data.user as Record<string, unknown>) || {};
};

export const loadCache = <T>(key: string, fallback: T): T => {
  try {
    const cached = localStorage.getItem(`bp_cache_${key}`);
    return cached ? JSON.parse(cached) : fallback;
  } catch {
    return fallback;
  }
};

export const updateAndCache = <T>(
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

// Helper to update arrays within the user object of a backpack document
export const updateBackpackUserField = async <T extends { id?: string }>(
  userId: string,
  field: string,
  updater: (currentList: T[]) => T[],
) => {
  if (!userId || isFirestoreQuotaCooldownActive()) return;
  const docRef = doc(db, "backpack", userId);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      const userObj = getUserData(data);

      if (field.includes(".")) {
        const [parent, child] = field.split(".");
        const parentObj = (userObj[parent] as Record<string, any>) || {};
        const currentList: T[] = Array.isArray(parentObj[child])
          ? (parentObj[child] as T[])
          : [];
        const updatedList = updater(currentList);
        if (JSON.stringify(updatedList) === JSON.stringify(currentList)) {
          return;
        }
        await updateDoc(docRef, { [`user.${parent}.${child}`]: updatedList });
      } else {
        const currentList: T[] = Array.isArray(userObj[field])
          ? (userObj[field] as T[])
          : [];
        const updatedList = updater(currentList);
        if (JSON.stringify(updatedList) === JSON.stringify(currentList)) {
          return;
        }
        await updateDoc(docRef, { [`user.${field}`]: updatedList });
      }
    } else {
      const updatedList = updater([]);
      if (updatedList.length === 0) return;
      if (field.includes(".")) {
        const [parent, child] = field.split(".");
        await setDoc(
          docRef,
          { user: { [parent]: { [child]: updatedList } } },
          { merge: true },
        );
      } else {
        await setDoc(docRef, { user: { [field]: updatedList } }, { merge: true });
      }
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

// Helper to update personalInformation within the user object of a backpack document
export const updateBackpackPersonalInfo = async (
  userId: string,
  updates: Record<string, any>,
) => {
  if (!userId || isFirestoreQuotaCooldownActive()) return;
  const docRef = doc(db, "backpack", userId);
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      const userObj = getUserData(data);
      const personalInfo =
        (userObj.personalInformation as Record<string, unknown>) || {};
      const updatedPersonalInfo: Record<string, unknown> = { ...personalInfo };
      Object.entries(updates).forEach(([k, v]) => {
        if (v === null) {
          delete updatedPersonalInfo[k];
        } else if (v !== undefined) {
          updatedPersonalInfo[k] = v;
        }
      });
      if (JSON.stringify(updatedPersonalInfo) === JSON.stringify(personalInfo)) {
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
