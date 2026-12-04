/* eslint-disable @typescript-eslint/no-explicit-any */
import { doc, updateDoc } from "firebase/firestore";
import { db, isFirestoreQuotaCooldownActive, isFirestoreQuotaError, triggerFirestoreQuotaCooldown } from "../../lib/firebase";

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
    const { runTransaction } = await import("firebase/firestore");
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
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
          tx.update(docRef, { [`user.${parent}.${child}`]: updatedList });
        } else {
          const currentList: T[] = Array.isArray(userObj[field])
            ? (userObj[field] as T[])
            : [];
          const updatedList = updater(currentList);
          tx.update(docRef, { [`user.${field}`]: updatedList });
        }
      } else {
        if (field.includes(".")) {
          const [parent, child] = field.split(".");
          const updatedList = updater([]);
          tx.set(
            docRef,
            { user: { [parent]: { [child]: updatedList } } },
            { merge: true },
          );
        } else {
          const updatedList = updater([]);
          tx.set(docRef, { user: { [field]: updatedList } }, { merge: true });
        }
      }
    });
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      triggerFirestoreQuotaCooldown();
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
    const { getDoc } = await import("firebase/firestore");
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
      const updatedUser = {
        ...userObj,
        personalInformation: updatedPersonalInfo,
      };
      await updateDoc(docRef, { user: updatedUser });
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      triggerFirestoreQuotaCooldown();
    }
    console.error(
      `updateBackpackPersonalInfo for user ${userId} failed:`,
      err,
    );
  }
};
