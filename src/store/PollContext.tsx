import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import emailjs from "@emailjs/browser";
import { PlatformPoll, PollVoteRecord } from "../types";
import {
  INITIAL_SAMPLE_POLLS,
  POLL_MY_VOTES_STORAGE_KEY,
  POLL_STORAGE_KEY,
  getEffectiveVoterId,
  isPollClosed,
} from "../lib/pollStore";
import { isSuperAdminUser } from "../lib/approval";
import { SERVICE_ID, TEMPLATE_ID, PUBLIC_KEY } from "../lib/paystack";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../lib/firebase";
import { useAuth } from "./AuthContext";

const SUPER_ADMIN_EMAIL = "ekenehq@gmail.com";

// Mirrors Journal's exact Firestore layout:
//   backpack/platform_polls/polls/{pollId}
//   backpack/platform_polls/polls/{pollId}/votes/{voterId}
const POLL_COLLECTION_PARENT = "backpack";
const POLL_COLLECTION_DOC = "platform_polls";
const POLL_COLLECTION_SUB = "polls";
const POLL_VOTES_SUB = "votes";

function getPollsCollection() {
  return collection(
    db,
    POLL_COLLECTION_PARENT,
    POLL_COLLECTION_DOC,
    POLL_COLLECTION_SUB,
  );
}

function getPollDoc(pollId: string) {
  return doc(
    db,
    POLL_COLLECTION_PARENT,
    POLL_COLLECTION_DOC,
    POLL_COLLECTION_SUB,
    pollId,
  );
}

function getPollVotesCollection(pollId: string) {
  return collection(
    db,
    POLL_COLLECTION_PARENT,
    POLL_COLLECTION_DOC,
    POLL_COLLECTION_SUB,
    pollId,
    POLL_VOTES_SUB,
  );
}

function getPollVoteDoc(pollId: string, voterId: string) {
  return doc(
    db,
    POLL_COLLECTION_PARENT,
    POLL_COLLECTION_DOC,
    POLL_COLLECTION_SUB,
    pollId,
    POLL_VOTES_SUB,
    voterId,
  );
}

function sanitizeForFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

function normalizePoll(raw: Record<string, unknown>, fallbackId: string): PlatformPoll {
  const id = String(raw.id || fallbackId);
  const visibility = (raw.visibility as PlatformPoll["visibility"]) || "public";
  const approvalStatus =
    raw.approvalStatus === "approved" ||
    raw.approvalStatus === "rejected" ||
    raw.approvalStatus === "pending"
      ? raw.approvalStatus
      : visibility === "public" && id !== "poll_welcome_backpack_community"
        ? "pending"
        : "approved";

  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const options = rawOptions.map((opt, idx) => {
    const o = (opt && typeof opt === "object" ? opt : {}) as Record<string, unknown>;
    return {
      id: String(o.id || `opt_${idx + 1}`),
      label: String(o.label || `Option ${idx + 1}`),
      imageUrl: typeof o.imageUrl === "string" && o.imageUrl.trim() ? o.imageUrl : undefined,
      voteCount: Math.max(0, Number(o.voteCount || 0)),
    };
  });

  return {
    ...(raw as unknown as PlatformPoll),
    id,
    visibility,
    format: (raw.format as PlatformPoll["format"]) || "single_choice",
    resultVisibility:
      (raw.resultVisibility as PlatformPoll["resultVisibility"]) || "after_vote",
    options,
    totalVotes: Math.max(0, Number(raw.totalVotes || 0)),
    totalSelections: Math.max(
      0,
      Number(
        raw.totalSelections ??
          options.reduce((sum, o) => sum + o.voteCount, 0),
      ),
    ),
    sharesCount: Math.max(0, Number(raw.sharesCount || 0)),
    requireSignIn: Boolean(raw.requireSignIn),
    isAnonymous: raw.isAnonymous === undefined ? true : Boolean(raw.isAnonymous),
    allowVoteChange:
      raw.allowVoteChange === undefined ? true : Boolean(raw.allowVoteChange),
    approvalStatus,
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

function sortPollsDesc(list: PlatformPoll[]): PlatformPoll[] {
  return [...list].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function readLocalPolls(): PlatformPoll[] | null {
  try {
    const raw = localStorage.getItem(POLL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalPolls(list: PlatformPoll[]): void {
  try {
    localStorage.setItem(POLL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* ignore storage quota errors */
  }
}

function readLocalMyVotes(): Record<string, PollVoteRecord> {
  try {
    const raw = localStorage.getItem(POLL_MY_VOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalMyVotes(map: Record<string, PollVoteRecord>): void {
  try {
    localStorage.setItem(POLL_MY_VOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota errors */
  }
}

async function notifySuperAdminPendingPoll(
  poll: PlatformPoll,
  authorEmail?: string,
): Promise<void> {
  if (poll.approvalStatus !== "pending") return;
  try {
    const reviewUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/super-admin?tab=polls`
        : "/super-admin?tab=polls";
    await emailjs.send(
      SERVICE_ID,
      TEMPLATE_ID,
      {
        name: "Super Admin",
        email: SUPER_ADMIN_EMAIL,
        course_title: poll.question,
        title: `A new public poll is pending your approval on Backpack.\n\n• Question: ${poll.question}\n• Category: ${poll.category || "General"}\n• Author: ${poll.authorName}${authorEmail ? ` (${authorEmail})` : ""}\n• Scope: ${poll.postKind === "organization" ? `Organisation (${poll.orgName || "Org"})` : "Personal"}\n• Options: ${poll.options.map((o) => o.label).join(", ")}\n• Submitted: ${new Date(poll.submittedAt || poll.createdAt).toLocaleString()}\n\nReview and approve this poll in the Super Admin dashboard:\n${reviewUrl}`,
      },
      PUBLIC_KEY,
    );
  } catch (err) {
    console.warn("EmailJS pending poll notification error:", err);
  }
}

export type CreatePollDraft = Omit<
  PlatformPoll,
  | "id"
  | "totalVotes"
  | "totalSelections"
  | "sharesCount"
  | "approvalStatus"
  | "createdAt"
  | "updatedAt"
>;

interface PollContextValue {
  polls: PlatformPoll[];
  myVotes: Record<string, PollVoteRecord>;
  isLoadingPolls: boolean;
  createPoll: (draft: CreatePollDraft) => Promise<PlatformPoll>;
  updatePoll: (pollId: string, updates: Partial<PlatformPoll>) => Promise<void>;
  deletePoll: (pollId: string) => Promise<void>;
  approvePoll: (pollId: string) => Promise<void>;
  rejectPoll: (pollId: string, reason?: string) => Promise<void>;
  togglePollClosed: (pollId: string, closed: boolean) => Promise<void>;
  castVote: (
    pollId: string,
    optionIds: string[],
    ratingValue?: number,
  ) => Promise<{ ok: boolean; error?: string }>;
  fetchMyVoteForPoll: (pollId: string) => Promise<PollVoteRecord | null>;
  fetchVotesForPoll: (pollId: string) => Promise<PollVoteRecord[]>;
  recordPollShare: (pollId: string) => Promise<void>;
  refreshPolls: () => Promise<void>;
}

const PollContext = createContext<PollContextValue | undefined>(undefined);

export const PollProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const [polls, setPolls] = useState<PlatformPoll[]>(() => {
    const cached = readLocalPolls();
    if (cached && cached.length > 0) {
      return sortPollsDesc(cached);
    }
    return INITIAL_SAMPLE_POLLS;
  });
  const [myVotes, setMyVotes] = useState<Record<string, PollVoteRecord>>(() =>
    readLocalMyVotes(),
  );
  const [isLoadingPolls, setIsLoadingPolls] = useState<boolean>(false);
  const hasSeededFirestoreRef = useRef<boolean>(false);

  const handleFirestoreError = useCallback((err: unknown, context: string) => {
    if (isFirestoreQuotaError(err)) {
      triggerFirestoreQuotaCooldown();
      warnFirestoreQuotaOnce(context);
      return;
    }
    console.warn(`Firestore poll sync error (${context}):`, err);
  }, []);

  const syncPollToFirestore = useCallback(
    async (poll: PlatformPoll) => {
      if (isFirestoreQuotaCooldownActive()) return;
      try {
        await setDoc(getPollDoc(poll.id), sanitizeForFirestore(poll));
      } catch (err) {
        handleFirestoreError(err, `setDoc(${poll.id})`);
      }
    },
    [handleFirestoreError],
  );

  const refreshPolls = useCallback(async () => {
    setIsLoadingPolls(true);
    try {
      if (!isFirestoreQuotaCooldownActive()) {
        const snap = await getDocs(getPollsCollection());
        if (!snap.empty) {
          const list = sortPollsDesc(
            snap.docs.map((d) => normalizePoll(d.data(), d.id)),
          );
          setPolls(list);
          writeLocalPolls(list);
        }
      }
    } catch (err) {
      handleFirestoreError(err, "refreshPolls.getDocs");
    } finally {
      setIsLoadingPolls(false);
    }
  }, [handleFirestoreError]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        unsubscribe = onSnapshot(
          getPollsCollection(),
          (snap) => {
            if (!active) return;
            if (!snap.empty) {
              const list = sortPollsDesc(
                snap.docs.map((d) => normalizePoll(d.data(), d.id)),
              );
              setPolls(list);
              writeLocalPolls(list);
            } else if (!hasSeededFirestoreRef.current) {
              hasSeededFirestoreRef.current = true;
              const starter = INITIAL_SAMPLE_POLLS[0];
              if (starter) {
                void syncPollToFirestore(starter);
              }
            }
          },
          (err) => {
            handleFirestoreError(err, "onSnapshot(polls)");
          },
        );
      } catch (err) {
        handleFirestoreError(err, "onSnapshot.init");
      }
    }

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [handleFirestoreError, syncPollToFirestore]);

  const fetchMyVoteForPoll = useCallback(
    async (pollId: string): Promise<PollVoteRecord | null> => {
      const voterId = getEffectiveVoterId(currentUser);
      const localKey = `${pollId}::${voterId}`;
      const cached = myVotes[localKey] || myVotes[pollId];
      if (isFirestoreQuotaCooldownActive()) return cached || null;
      try {
        const snap = await getDoc(getPollVoteDoc(pollId, voterId));
        if (snap.exists()) {
          const data = snap.data() as PollVoteRecord;
          const record: PollVoteRecord = { ...data, id: snap.id, pollId };
          setMyVotes((prev) => {
            const next = { ...prev, [pollId]: record, [localKey]: record };
            writeLocalMyVotes(next);
            return next;
          });
          return record;
        }
      } catch (err) {
        handleFirestoreError(err, `fetchMyVote(${pollId})`);
      }
      return cached || null;
    },
    [currentUser, myVotes, handleFirestoreError],
  );

  const fetchVotesForPoll = useCallback(
    async (pollId: string): Promise<PollVoteRecord[]> => {
      if (isFirestoreQuotaCooldownActive()) return [];
      try {
        const snap = await getDocs(getPollVotesCollection(pollId));
        return snap.docs
          .map((d) => ({ ...(d.data() as PollVoteRecord), id: d.id, pollId }))
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt).getTime() -
              new Date(a.updatedAt || a.createdAt).getTime(),
          );
      } catch (err) {
        handleFirestoreError(err, `fetchVotesForPoll(${pollId})`);
        return [];
      }
    },
    [handleFirestoreError],
  );

  const createPoll = useCallback(
    async (draft: CreatePollDraft): Promise<PlatformPoll> => {
      const now = new Date().toISOString();
      const superAdmin = isSuperAdminUser(currentUser);
      // Mirror Journal's exact Super Admin approval rule:
      // Public polls require Super Admin approval; scoped/unlisted/org/course/event/live polls publish immediately.
      const needsApproval = draft.visibility === "public" && !superAdmin;
      const approvalStatus: PlatformPoll["approvalStatus"] = needsApproval
        ? "pending"
        : "approved";

      const newPoll: PlatformPoll = {
        ...draft,
        id: `poll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        options: draft.options.map((o, idx) => ({
          id: o.id || `opt_${idx + 1}_${Math.random().toString(36).slice(2, 5)}`,
          label: o.label.trim(),
          imageUrl: o.imageUrl?.trim() || undefined,
          voteCount: 0,
        })),
        totalVotes: 0,
        totalSelections: 0,
        sharesCount: 0,
        approvalStatus,
        submittedAt: now,
        approvedAt: approvalStatus === "approved" ? now : undefined,
        approvedBy:
          approvalStatus === "approved" && superAdmin
            ? currentUser?.id
            : undefined,
        createdAt: now,
        updatedAt: now,
      };

      setPolls((prev) => {
        const next = sortPollsDesc([newPoll, ...prev.filter((p) => p.id !== newPoll.id)]);
        writeLocalPolls(next);
        return next;
      });

      await syncPollToFirestore(newPoll);

      if (needsApproval) {
        void notifySuperAdminPendingPoll(newPoll, currentUser?.email);
      }

      return newPoll;
    },
    [currentUser, syncPollToFirestore],
  );

  const updatePoll = useCallback(
    async (pollId: string, updates: Partial<PlatformPoll>): Promise<void> => {
      const now = new Date().toISOString();
      let updatedDoc: PlatformPoll | null = null;
      setPolls((prev) => {
        const next = prev.map((p) => {
          if (p.id !== pollId) return p;
          const nextVisibility = updates.visibility ?? p.visibility;
          const superAdmin = isSuperAdminUser(currentUser);
          let nextApproval = updates.approvalStatus ?? p.approvalStatus;
          // If a non-super-admin switches a poll to public or resubmits a rejected public poll, route to Super Admin queue
          if (
            !superAdmin &&
            nextVisibility === "public" &&
            (p.visibility !== "public" || p.approvalStatus === "rejected")
          ) {
            nextApproval = "pending";
          }
          updatedDoc = {
            ...p,
            ...updates,
            approvalStatus: nextApproval,
            updatedAt: now,
          };
          return updatedDoc;
        });
        writeLocalPolls(next);
        return next;
      });

      if (updatedDoc) {
        await syncPollToFirestore(updatedDoc);
        if (
          (updatedDoc as PlatformPoll).approvalStatus === "pending" &&
          (updatedDoc as PlatformPoll).visibility === "public" &&
          !isSuperAdminUser(currentUser)
        ) {
          void notifySuperAdminPendingPoll(updatedDoc, currentUser?.email);
        }
      }
    },
    [currentUser, syncPollToFirestore],
  );

  const deletePoll = useCallback(
    async (pollId: string): Promise<void> => {
      setPolls((prev) => {
        const next = prev.filter((p) => p.id !== pollId);
        writeLocalPolls(next);
        return next;
      });

      if (!isFirestoreQuotaCooldownActive()) {
        try {
          // Clean up votes subcollection first (best-effort)
          const votesSnap = await getDocs(getPollVotesCollection(pollId));
          await Promise.all(votesSnap.docs.map((d) => deleteDoc(d.ref)));
          await deleteDoc(getPollDoc(pollId));
        } catch (err) {
          handleFirestoreError(err, `deletePoll(${pollId})`);
        }
      }
    },
    [handleFirestoreError],
  );

  const approvePoll = useCallback(
    async (pollId: string): Promise<void> => {
      const now = new Date().toISOString();
      const patch: Partial<PlatformPoll> = {
        approvalStatus: "approved",
        approvedAt: now,
        approvedBy: currentUser?.id || "super_admin",
        rejectedAt: undefined,
        rejectionReason: undefined,
        updatedAt: now,
      };
      setPolls((prev) => {
        const next = prev.map((p) => (p.id === pollId ? { ...p, ...patch } : p));
        writeLocalPolls(next);
        return next;
      });
      if (!isFirestoreQuotaCooldownActive()) {
        try {
          await updateDoc(getPollDoc(pollId), {
            approvalStatus: "approved",
            approvedAt: now,
            approvedBy: currentUser?.id || "super_admin",
            rejectionReason: "",
            updatedAt: now,
          });
        } catch (err) {
          handleFirestoreError(err, `approvePoll(${pollId})`);
        }
      }
    },
    [currentUser?.id, handleFirestoreError],
  );

  const rejectPoll = useCallback(
    async (pollId: string, reason?: string): Promise<void> => {
      const now = new Date().toISOString();
      const cleanReason =
        reason?.trim() || "Does not meet Backpack community guidelines.";
      setPolls((prev) => {
        const next = prev.map((p) =>
          p.id === pollId
            ? {
                ...p,
                approvalStatus: "rejected" as const,
                rejectedAt: now,
                rejectionReason: cleanReason,
                updatedAt: now,
              }
            : p,
        );
        writeLocalPolls(next);
        return next;
      });
      if (!isFirestoreQuotaCooldownActive()) {
        try {
          await updateDoc(getPollDoc(pollId), {
            approvalStatus: "rejected",
            rejectedAt: now,
            rejectionReason: cleanReason,
            updatedAt: now,
          });
        } catch (err) {
          handleFirestoreError(err, `rejectPoll(${pollId})`);
        }
      }
    },
    [handleFirestoreError],
  );

  const togglePollClosed = useCallback(
    async (pollId: string, closed: boolean): Promise<void> => {
      const now = new Date().toISOString();
      setPolls((prev) => {
        const next = prev.map((p) =>
          p.id === pollId ? { ...p, isClosed: closed, updatedAt: now } : p,
        );
        writeLocalPolls(next);
        return next;
      });
      if (!isFirestoreQuotaCooldownActive()) {
        try {
          await updateDoc(getPollDoc(pollId), {
            isClosed: closed,
            updatedAt: now,
          });
        } catch (err) {
          handleFirestoreError(err, `togglePollClosed(${pollId})`);
        }
      }
    },
    [handleFirestoreError],
  );

  const castVote = useCallback(
    async (
      pollId: string,
      rawOptionIds: string[],
      ratingValue?: number,
    ): Promise<{ ok: boolean; error?: string }> => {
      const targetPoll = polls.find((p) => p.id === pollId);
      if (!targetPoll) {
        return { ok: false, error: "Poll not found." };
      }
      if (isPollClosed(targetPoll)) {
        return { ok: false, error: "This poll is closed." };
      }
      if (targetPoll.requireSignIn && !currentUser) {
        return { ok: false, error: "Please sign in to vote on this poll." };
      }

      const validOptionIds = new Set(targetPoll.options.map((o) => o.id));
      const deduped = Array.from(
        new Set(rawOptionIds.filter((id) => validOptionIds.has(id))),
      );
      if (deduped.length === 0) {
        return { ok: false, error: "Please select at least one option." };
      }
      if (
        targetPoll.format !== "multiple_choice" &&
        deduped.length > 1
      ) {
        return { ok: false, error: "Only one choice is allowed for this poll." };
      }
      if (
        targetPoll.format === "multiple_choice" &&
        targetPoll.maxSelections &&
        deduped.length > targetPoll.maxSelections
      ) {
        return {
          ok: false,
          error: `You can select up to ${targetPoll.maxSelections} options.`,
        };
      }

      const voterId = getEffectiveVoterId(currentUser);
      const localKey = `${pollId}::${voterId}`;
      const existingLocalVote = myVotes[localKey] || myVotes[pollId];
      if (existingLocalVote && !targetPoll.allowVoteChange) {
        return {
          ok: false,
          error: "You have already voted and vote changes are disabled for this poll.",
        };
      }

      const now = new Date().toISOString();
      const nextVoteRecord: PollVoteRecord = {
        id: voterId,
        pollId,
        voterId,
        voterName: targetPoll.isAnonymous
          ? undefined
          : currentUser?.name || "Guest Voter",
        voterRole: targetPoll.isAnonymous
          ? undefined
          : currentUser?.role || "guest",
        optionIds: deduped,
        ratingValue,
        createdAt: existingLocalVote?.createdAt || now,
        updatedAt: now,
      };

      // Optimistic local update
      const applyVoteDelta = (
        poll: PlatformPoll,
        prevIds: string[],
        nextIds: string[],
        isNewVoter: boolean,
      ): PlatformPoll => {
        const prevSet = new Set(prevIds);
        const nextSet = new Set(nextIds);
        const updatedOptions = poll.options.map((opt) => {
          let delta = 0;
          if (prevSet.has(opt.id) && !nextSet.has(opt.id)) delta -= 1;
          if (!prevSet.has(opt.id) && nextSet.has(opt.id)) delta += 1;
          return {
            ...opt,
            voteCount: Math.max(0, Number(opt.voteCount || 0) + delta),
          };
        });
        const totalSelections = updatedOptions.reduce(
          (sum, o) => sum + o.voteCount,
          0,
        );
        return {
          ...poll,
          options: updatedOptions,
          totalVotes: Math.max(0, Number(poll.totalVotes || 0) + (isNewVoter ? 1 : 0)),
          totalSelections,
          updatedAt: now,
        };
      };

      if (!isFirestoreQuotaCooldownActive()) {
        try {
          const pollRef = getPollDoc(pollId);
          const voteRef = getPollVoteDoc(pollId, voterId);
          let committedPoll: PlatformPoll | null = null;
          let committedVote: PollVoteRecord = nextVoteRecord;

          await runTransaction(db, async (tx) => {
            const [pollSnap, voteSnap] = await Promise.all([
              tx.get(pollRef),
              tx.get(voteRef),
            ]);

            const serverPoll = pollSnap.exists()
              ? normalizePoll(pollSnap.data(), pollId)
              : targetPoll;

            if (isPollClosed(serverPoll)) {
              throw new Error("POLL_CLOSED");
            }

            const prevVote = voteSnap.exists()
              ? (voteSnap.data() as PollVoteRecord)
              : null;

            if (prevVote && !serverPoll.allowVoteChange) {
              throw new Error("VOTE_LOCKED");
            }

            const prevIds = prevVote?.optionIds || [];
            committedPoll = applyVoteDelta(
              serverPoll,
              prevIds,
              deduped,
              !prevVote,
            );
            committedVote = {
              ...nextVoteRecord,
              createdAt: prevVote?.createdAt || now,
            };

            tx.set(pollRef, sanitizeForFirestore(committedPoll));
            tx.set(voteRef, sanitizeForFirestore(committedVote));
          });

          if (committedPoll) {
            const finalPoll = committedPoll;
            setPolls((prev) => {
              const next = prev.map((p) => (p.id === pollId ? finalPoll : p));
              writeLocalPolls(next);
              return next;
            });
          }
          setMyVotes((prev) => {
            const next = {
              ...prev,
              [pollId]: committedVote,
              [localKey]: committedVote,
            };
            writeLocalMyVotes(next);
            return next;
          });

          return { ok: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : "";
          if (msg === "POLL_CLOSED") {
            return { ok: false, error: "This poll is closed." };
          }
          if (msg === "VOTE_LOCKED") {
            return {
              ok: false,
              error: "You have already voted and vote changes are disabled for this poll.",
            };
          }
          handleFirestoreError(err, `castVote(${pollId})`);
        }
      }

      // Fallback local update (e.g. offline or Firestore quota cooldown)
      const prevIds = existingLocalVote?.optionIds || [];
      setPolls((prev) => {
        const next = prev.map((p) =>
          p.id === pollId
            ? applyVoteDelta(p, prevIds, deduped, !existingLocalVote)
            : p,
        );
        writeLocalPolls(next);
        return next;
      });
      setMyVotes((prev) => {
        const next = {
          ...prev,
          [pollId]: nextVoteRecord,
          [localKey]: nextVoteRecord,
        };
        writeLocalMyVotes(next);
        return next;
      });

      return { ok: true };
    },
    [polls, currentUser, myVotes, handleFirestoreError],
  );

  const recordPollShare = useCallback(
    async (pollId: string): Promise<void> => {
      setPolls((prev) => {
        const next = prev.map((p) =>
          p.id === pollId
            ? { ...p, sharesCount: Number(p.sharesCount || 0) + 1 }
            : p,
        );
        writeLocalPolls(next);
        return next;
      });
      if (!isFirestoreQuotaCooldownActive()) {
        try {
          await updateDoc(getPollDoc(pollId), {
            sharesCount: increment(1),
          });
        } catch (err) {
          handleFirestoreError(err, `recordPollShare(${pollId})`);
        }
      }
    },
    [handleFirestoreError],
  );

  return (
    <PollContext.Provider
      value={{
        polls,
        myVotes,
        isLoadingPolls,
        createPoll,
        updatePoll,
        deletePoll,
        approvePoll,
        rejectPoll,
        togglePollClosed,
        castVote,
        fetchMyVoteForPoll,
        fetchVotesForPoll,
        recordPollShare,
        refreshPolls,
      }}
    >
      {children}
    </PollContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const usePollContext = (): PollContextValue => {
  const ctx = useContext(PollContext);
  if (!ctx) {
    throw new Error("usePollContext must be used within a PollProvider");
  }
  return ctx;
};
