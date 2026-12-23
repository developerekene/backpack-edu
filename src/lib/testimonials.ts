import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  auth,
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
} from "./firebase";
import type { CourseReview } from "../types";

export type TestimonialTriggerContext =
  | "event_ended"
  | "class_ended"
  | "course_setup"
  | "manual";

export interface TestimonialItem {
  id: string;
  userId?: string;
  name: string;
  role: string;
  organizationName?: string;
  rating: number;
  message: string;
  contextType?: TestimonialTriggerContext;
  createdAt?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface TestimonialSummary {
  averageRating: number;
  totalCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export type FeedbackPromptRequest =
  | {
      kind: "platform_testimonial";
      context: Exclude<TestimonialTriggerContext, "manual">;
      sessionTitle?: string;
    }
  | {
      kind: "course_review";
      courseId: string;
      courseTitle: string;
    }
  | {
      kind: "event_review";
      eventId: string;
      eventTitle: string;
    };

export const TESTIMONIALS_CACHE_KEY = "bp_testimonials";
const PLATFORM_RATED_PREFIX = "bp_platform_testimonial_rated_";
const PLATFORM_DONT_SHOW_PREFIX = "bp_platform_testimonial_dont_show_";
const ENTITY_REVIEWED_PREFIX = "bp_entity_reviewed_";
const ENTITY_REVIEW_DONT_SHOW_PREFIX = "bp_entity_review_dont_show_";
const FEEDBACK_PROMPT_EVENT = "bp:feedback-prompt";

export const STARTER_TESTIMONIALS: TestimonialItem[] = [
  {
    id: "starter_t1",
    name: "Amaka Okafor",
    role: "Instructor · Lagos Tech Academy",
    rating: 5,
    message:
      "Backpack makes organising courses and tracking cohorts straightforward. Having attendance records and live rooms in one platform saves our school hours.",
  },
  {
    id: "starter_t2",
    name: "Chinedu Nwosu",
    role: "Computer Science Student",
    rating: 5,
    message:
      "I love having my live classes, assignment submissions, and progress gradebook in one spot. The cloud recordings make exam revision so convenient.",
  },
  {
    id: "starter_t3",
    name: "Esther James",
    role: "School Administrator · Accra",
    rating: 5,
    message:
      "The automatic direct salary and tuition payout system is a gamechanger. Funds settle straight into our accounts with no reconciliation friction.",
  },
];

export const formatTestimonialDate = (iso?: string, fallback?: string): string => {
  if (!iso) return fallback || "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return fallback || "";
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

export const clampRating = (value: number): number =>
  Math.min(5, Math.max(1, Math.round(Number(value) || 5)));

export const computeTestimonialSummary = (
  items: Pick<TestimonialItem, "rating">[],
): TestimonialSummary => {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };
  if (items.length === 0) {
    return { averageRating: 0, totalCount: 0, distribution };
  }
  let sum = 0;
  for (const item of items) {
    const r = clampRating(item.rating) as 1 | 2 | 3 | 4 | 5;
    distribution[r] += 1;
    sum += r;
  }
  return {
    averageRating: Number((sum / items.length).toFixed(1)),
    totalCount: items.length,
    distribution,
  };
};

const safeStorageGet = (key: string): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeStorageSet = (key: string, value: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
};

export const readCachedTestimonials = (): TestimonialItem[] => {
  const raw = safeStorageGet(TESTIMONIALS_CACHE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TestimonialItem[]) : [];
  } catch {
    return [];
  }
};

const writeCachedTestimonials = (items: TestimonialItem[]) => {
  safeStorageSet(TESTIMONIALS_CACHE_KEY, JSON.stringify(items));
};

export const markPlatformTestimonialRated = (userId: string): void => {
  if (!userId) return;
  safeStorageSet(`${PLATFORM_RATED_PREFIX}${userId}`, "1");
};

export const setPlatformTestimonialDontShowAgain = (userId: string): void => {
  if (!userId) return;
  safeStorageSet(`${PLATFORM_DONT_SHOW_PREFIX}${userId}`, "1");
};

export const isPlatformTestimonialDontShowAgain = (userId?: string | null): boolean => {
  if (!userId) return false;
  return safeStorageGet(`${PLATFORM_DONT_SHOW_PREFIX}${userId}`) === "1";
};

export const hasUserSubmittedPlatformTestimonial = (
  userId?: string | null,
  testimonials: Pick<TestimonialItem, "userId">[] = [],
  authUid?: string | null,
): boolean => {
  if (!userId && !authUid) return false;
  if (userId && safeStorageGet(`${PLATFORM_RATED_PREFIX}${userId}`) === "1") return true;
  if (authUid && safeStorageGet(`${PLATFORM_RATED_PREFIX}${authUid}`) === "1") return true;
  return testimonials.some(
    (t) =>
      Boolean(t.userId) &&
      ((userId && t.userId === userId) || (authUid && t.userId === authUid)),
  );
};

export const shouldShowPlatformTestimonialPrompt = (params: {
  userId?: string | null;
  authUid?: string | null;
  testimonials?: Pick<TestimonialItem, "userId">[];
}): boolean => {
  const { userId, authUid, testimonials = [] } = params;
  if (!userId && !authUid) return false;
  if (isPlatformTestimonialDontShowAgain(userId) || isPlatformTestimonialDontShowAgain(authUid)) {
    return false;
  }
  if (hasUserSubmittedPlatformTestimonial(userId, testimonials, authUid)) {
    return false;
  }
  return true;
};

const entityStorageSuffix = (
  userId: string,
  targetType: "course" | "event",
  targetId: string,
) => `${userId}_${targetType}_${targetId}`;

export const markEntityReviewed = (
  userId: string,
  targetType: "course" | "event",
  targetId: string,
): void => {
  if (!userId || !targetId) return;
  safeStorageSet(`${ENTITY_REVIEWED_PREFIX}${entityStorageSuffix(userId, targetType, targetId)}`, "1");
};

export const setEntityReviewDontShowAgain = (
  userId: string,
  targetType: "course" | "event",
  targetId: string,
): void => {
  if (!userId || !targetId) return;
  safeStorageSet(
    `${ENTITY_REVIEW_DONT_SHOW_PREFIX}${entityStorageSuffix(userId, targetType, targetId)}`,
    "1",
  );
};

export const isEntityReviewDontShowAgain = (
  userId: string | null | undefined,
  targetType: "course" | "event",
  targetId: string,
): boolean => {
  if (!userId || !targetId) return false;
  return (
    safeStorageGet(
      `${ENTITY_REVIEW_DONT_SHOW_PREFIX}${entityStorageSuffix(userId, targetType, targetId)}`,
    ) === "1"
  );
};

export const hasUserReviewedEntity = (
  userId: string | null | undefined,
  targetType: "course" | "event",
  targetId: string,
  existingReviews: Pick<CourseReview, "userId">[] = [],
): boolean => {
  if (!userId || !targetId) return false;
  if (
    safeStorageGet(`${ENTITY_REVIEWED_PREFIX}${entityStorageSuffix(userId, targetType, targetId)}`) ===
    "1"
  ) {
    return true;
  }
  return existingReviews.some((r) => Boolean(r.userId) && r.userId === userId);
};

export const shouldShowEntityReviewPrompt = (params: {
  userId?: string | null;
  targetType: "course" | "event";
  targetId: string;
  existingReviews?: Pick<CourseReview, "userId">[];
}): boolean => {
  const { userId, targetType, targetId, existingReviews = [] } = params;
  if (!userId || !targetId) return false;
  if (isEntityReviewDontShowAgain(userId, targetType, targetId)) return false;
  if (hasUserReviewedEntity(userId, targetType, targetId, existingReviews)) return false;
  return true;
};

export const subscribeTestimonials = (
  onUpdate: (items: TestimonialItem[]) => void,
): (() => void) => {
  const cached = readCachedTestimonials();
  if (cached.length > 0) {
    onUpdate(cached);
  }
  if (isFirestoreQuotaCooldownActive()) {
    return () => {};
  }

  const colRef = collection(db, "backpack", "platform_testimonials", "entries");
  return onSnapshot(
    colRef,
    (snapshot) => {
      const fetched: TestimonialItem[] = snapshot.docs
        .map((d) => {
          const data = d.data() as Partial<TestimonialItem>;
          return {
            id: data.id || d.id,
            userId: data.userId,
            name: data.name || "Backpack User",
            role: data.role || "Community Member",
            organizationName: data.organizationName,
            rating: clampRating(typeof data.rating === "number" ? data.rating : 5),
            message: String(data.message || "").trim(),
            contextType: data.contextType,
            createdAtIso: data.createdAtIso,
            updatedAtIso: data.updatedAtIso,
            createdAt: formatTestimonialDate(data.createdAtIso, data.createdAt),
          };
        })
        .filter((item) => item.message.length > 0)
        .sort((a, b) => {
          const ta = a.createdAtIso ? new Date(a.createdAtIso).getTime() : 0;
          const tb = b.createdAtIso ? new Date(b.createdAtIso).getTime() : 0;
          return tb - ta;
        });

      writeCachedTestimonials(fetched);
      onUpdate(fetched);
    },
    (err) => {
      if (isFirestoreQuotaError(err)) {
        triggerFirestoreQuotaCooldown();
      }
    },
  );
};

export const submitPlatformTestimonial = async (params: {
  userId: string;
  name: string;
  role: string;
  organizationName?: string;
  rating: number;
  message: string;
  contextType?: TestimonialTriggerContext;
  existingId?: string;
}): Promise<TestimonialItem> => {
  const effectiveUid = auth.currentUser?.uid || params.userId;
  const nowIso = new Date().toISOString();
  const clamped = clampRating(params.rating);
  const cleanMessage = params.message.trim();
  const cleanRole = params.role.trim() || "Backpack Member";

  if (!cleanMessage) {
    throw new Error("Please write a short testimonial message before submitting.");
  }

  const existingId = params.existingId?.trim();
  const id = existingId || `t_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const payload: TestimonialItem = {
    id,
    userId: effectiveUid,
    name: params.name.trim() || "Backpack User",
    role: cleanRole,
    ...(params.organizationName?.trim()
      ? { organizationName: params.organizationName.trim() }
      : {}),
    rating: clamped,
    message: cleanMessage,
    contextType: params.contextType || "manual",
    createdAtIso: nowIso,
    createdAt: formatTestimonialDate(nowIso, "Just now"),
    ...(existingId ? { updatedAtIso: nowIso } : {}),
  };

  try {
    const ref = doc(db, "backpack", "platform_testimonials", "entries", id);
    if (existingId) {
      await updateDoc(ref, {
        role: payload.role,
        ...(payload.organizationName ? { organizationName: payload.organizationName } : {}),
        rating: payload.rating,
        message: payload.message,
        updatedAtIso: nowIso,
      });
    } else {
      await setDoc(ref, payload);
    }

    const prev = readCachedTestimonials();
    const next = existingId
      ? prev.map((item) =>
          item.id === existingId
            ? { ...item, ...payload, createdAtIso: item.createdAtIso || nowIso, createdAt: item.createdAt || payload.createdAt }
            : item,
        )
      : [payload, ...prev.filter((item) => item.id !== id)];
    writeCachedTestimonials(next);

    markPlatformTestimonialRated(params.userId);
    if (effectiveUid !== params.userId) {
      markPlatformTestimonialRated(effectiveUid);
    }
    return payload;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      triggerFirestoreQuotaCooldown();
    }
    throw err;
  }
};

export const deletePlatformTestimonial = async (testimonialId: string): Promise<void> => {
  if (!testimonialId) return;
  try {
    await deleteDoc(doc(db, "backpack", "platform_testimonials", "entries", testimonialId));
    const next = readCachedTestimonials().filter((item) => item.id !== testimonialId);
    writeCachedTestimonials(next);
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      triggerFirestoreQuotaCooldown();
    }
    throw err;
  }
};

// Lightweight global prompt bus so prompts survive route transitions (e.g., ending a call or publishing a course)
let pendingFeedbackPrompt: FeedbackPromptRequest | null = null;

export const dispatchFeedbackPrompt = (request: FeedbackPromptRequest): void => {
  pendingFeedbackPrompt = request;
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<FeedbackPromptRequest>(FEEDBACK_PROMPT_EVENT, { detail: request }),
    );
  }
};

export const consumePendingFeedbackPrompt = (): FeedbackPromptRequest | null => {
  const current = pendingFeedbackPrompt;
  pendingFeedbackPrompt = null;
  return current;
};

export const subscribeFeedbackPrompts = (
  handler: (request: FeedbackPromptRequest) => void,
): (() => void) => {
  if (typeof window === "undefined") return () => {};
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<FeedbackPromptRequest>;
    if (custom.detail) {
      pendingFeedbackPrompt = null;
      handler(custom.detail);
    }
  };
  window.addEventListener(FEEDBACK_PROMPT_EVENT, listener);
  const queued = consumePendingFeedbackPrompt();
  if (queued) {
    handler(queued);
  }
  return () => {
    window.removeEventListener(FEEDBACK_PROMPT_EVENT, listener);
  };
};
