import { initializeApp, getApps, getApp } from "firebase/app";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getAnalytics } from "firebase/analytics";

const viteEnv: Record<string, string | undefined> =
  (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

const firebaseConfig = {
  apiKey: viteEnv.VITE_FIREBASE_API_KEY || "AIzaSyBiItj8LGRMwegbzpG1b2hcwZdAhC0uAKQ",
  authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || "backpack-9e1e0.firebaseapp.com",
  projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || "backpack-9e1e0",
  storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || "backpack-9e1e0.firebasestorage.app",
  messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || "722513442785",
  appId: viteEnv.VITE_FIREBASE_APP_ID || "1:722513442785:web:1f1ee7645ad5d7ff3104a0",
  measurementId: viteEnv.VITE_FIREBASE_MEASUREMENT_ID || "G-DP4GDBREJG"
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Enable persistent multi-tab IndexedDB caching + auto-detect long polling
// so repeat loads and multi-tab sessions reuse cached docs and cut Firestore reads drastically.
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  });
} catch {
  try {
    dbInstance = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true,
    });
  } catch {
    dbInstance = getFirestore(app);
  }
}
export const db = dbInstance;

export const auth = getAuth(app);
export const storage = getStorage(app);
export const analytics = typeof window !== "undefined" ? getAnalytics(app) : null;

const QUOTA_COOLDOWN_STORAGE_KEY = "bp_firestore_quota_cooldown_until";

const readPersistedCooldown = (): number => {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.sessionStorage.getItem(QUOTA_COOLDOWN_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
};

let firestoreQuotaCooldownUntil = readPersistedCooldown();
let lastQuotaWarnAt = 0;

export const isFirestoreQuotaError = (err: unknown): boolean => {
  if (!err) return false;
  const code = typeof err === "object" && "code" in err ? String((err as { code?: unknown }).code || "").toLowerCase() : "";
  const msg =
    typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message || "").toLowerCase()
      : String(err).toLowerCase();
  return (
    code.includes("resource-exhausted") ||
    msg.includes("resource-exhausted") ||
    msg.includes("quota exceeded") ||
    msg.includes("exceeded quota")
  );
};

export const isFirestoreQuotaCooldownActive = (): boolean => {
  const persisted = readPersistedCooldown();
  if (persisted > firestoreQuotaCooldownUntil) {
    firestoreQuotaCooldownUntil = persisted;
  }
  return Date.now() < firestoreQuotaCooldownUntil;
};

export const triggerFirestoreQuotaCooldown = (durationMs = 300_000): void => {
  const nextUntil = Date.now() + durationMs;
  if (nextUntil > firestoreQuotaCooldownUntil) {
    firestoreQuotaCooldownUntil = nextUntil;
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(QUOTA_COOLDOWN_STORAGE_KEY, String(nextUntil));
      } catch {
        /* ignore storage errors */
      }
    }
  }
};

export const warnFirestoreQuotaOnce = (context: string): void => {
  const now = Date.now();
  if (now - lastQuotaWarnAt < 60_000) return;
  lastQuotaWarnAt = now;
  console.warn(
    `Firestore daily quota reached (${context}). Pausing cloud writes briefly while keeping local and live session updates active.`,
  );
};


