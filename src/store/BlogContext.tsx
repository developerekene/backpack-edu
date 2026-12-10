import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import { BlogComment, BlogPost } from "../types";
import { BLOG_STORAGE_KEY, INITIAL_SAMPLE_POSTS } from "../lib/blogStore";
import { isSuperAdminUser } from "../lib/approval";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../lib/firebase";
import { useAuth } from "./AuthContext";

interface BlogContextValue {
  posts: BlogPost[];
  isLoadingBlog: boolean;
  createPost: (
    draft: Omit<BlogPost, "id" | "likes" | "comments" | "sharesCount" | "createdAt" | "updatedAt">,
  ) => Promise<BlogPost>;
  updatePost: (postId: string, updates: Partial<BlogPost>) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  approvePost: (postId: string) => Promise<void>;
  rejectPost: (postId: string, reason?: string) => Promise<void>;
  toggleLike: (postId: string, userId: string) => Promise<void>;
  addComment: (postId: string, text: string) => Promise<void>;
  deleteComment: (postId: string, commentId: string) => Promise<void>;
  recordShare: (postId: string) => Promise<void>;
  refreshPosts: () => Promise<void>;
}

const BlogContext = createContext<BlogContextValue | undefined>(undefined);

const BLOG_COLLECTION_PARENT = "backpack";
const BLOG_COLLECTION_DOC = "platform_blog";
const BLOG_COLLECTION_SUB = "posts";

function getBlogPostsCollection() {
  return collection(db, BLOG_COLLECTION_PARENT, BLOG_COLLECTION_DOC, BLOG_COLLECTION_SUB);
}

function getBlogPostDoc(postId: string) {
  return doc(db, BLOG_COLLECTION_PARENT, BLOG_COLLECTION_DOC, BLOG_COLLECTION_SUB, postId);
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

function normalizeBlogPost(raw: Record<string, unknown>, fallbackId: string): BlogPost {
  const id = String(raw.id || fallbackId);
  const approvalStatus =
    raw.approvalStatus === "approved" ||
    raw.approvalStatus === "rejected" ||
    raw.approvalStatus === "pending"
      ? raw.approvalStatus
      : id === "post_welcome_journal"
        ? "approved"
        : "pending";
  return {
    ...(raw as unknown as BlogPost),
    id,
    likes: Array.isArray(raw.likes) ? (raw.likes as string[]) : [],
    comments: Array.isArray(raw.comments) ? (raw.comments as BlogComment[]) : [],
    sharesCount: Number(raw.sharesCount || 0),
    approvalStatus,
  };
}

function sortBlogPostsDesc(list: BlogPost[]): BlogPost[] {
  return [...list].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function readLocalBlogPosts(): BlogPost[] | null {
  try {
    const raw = localStorage.getItem(BLOG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalBlogPosts(posts: BlogPost[]): void {
  try {
    localStorage.setItem(BLOG_STORAGE_KEY, JSON.stringify(posts));
  } catch {
    /* ignore quota errors */
  }
}

export const BlogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const [posts, setPosts] = useState<BlogPost[]>(() => {
    const cached = readLocalBlogPosts();
    if (cached && cached.length > 0) {
      const upgraded = cached.map((p) => {
        const base =
          p.id === "post_welcome_journal" && !p.coverImage
            ? { ...p, coverImage: "/images/backpack-home-hero.jpg", isFeatured: true }
            : p;
        return {
          ...base,
          approvalStatus:
            base.approvalStatus ||
            (base.id === "post_welcome_journal" ? "approved" : "pending"),
        };
      });
      writeLocalBlogPosts(upgraded);
      return upgraded;
    }
    writeLocalBlogPosts(INITIAL_SAMPLE_POSTS);
    return INITIAL_SAMPLE_POSTS;
  });
  const [isLoadingBlog, setIsLoadingBlog] = useState<boolean>(false);
  const hasSeededFirestoreRef = useRef<boolean>(false);

  const handleFirestoreError = useCallback((err: unknown, context: string) => {
    if (isFirestoreQuotaError(err)) {
      triggerFirestoreQuotaCooldown();
      warnFirestoreQuotaOnce(context);
      return;
    }
    console.warn(`Firestore blog sync error (${context}):`, err);
  }, []);

  const syncPostToFirestore = useCallback(
    async (post: BlogPost) => {
      if (isFirestoreQuotaCooldownActive()) return;
      try {
        await setDoc(getBlogPostDoc(post.id), sanitizeForFirestore(post));
      } catch (err) {
        handleFirestoreError(err, `setDoc(${post.id})`);
      }
    },
    [handleFirestoreError],
  );

  const refreshPosts = useCallback(async () => {
    setIsLoadingBlog(true);
    try {
      if (!isFirestoreQuotaCooldownActive()) {
        try {
          const snap = await getDocs(getBlogPostsCollection());
          if (!snap.empty) {
            const firestorePosts = sortBlogPostsDesc(
              snap.docs.map((d) => normalizeBlogPost(d.data(), d.id)),
            );
            setPosts(firestorePosts);
            writeLocalBlogPosts(firestorePosts);
            return;
          }
        } catch (err) {
          handleFirestoreError(err, "refreshPosts.getDocs");
        }
      }

      const res = await fetch("/api/blog/posts");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts) && data.posts.length > 0) {
          const localPosts = readLocalBlogPosts() || [];
          const mergedMap = new Map<string, BlogPost>();
          for (const lp of localPosts) mergedMap.set(lp.id, lp);
          for (const sp of data.posts as BlogPost[]) mergedMap.set(sp.id, sp);
          const merged = sortBlogPostsDesc(Array.from(mergedMap.values()));
          setPosts(merged);
          writeLocalBlogPosts(merged);
        }
      }
    } catch {
      // Static/offline mode: localStorage remains source of truth
    } finally {
      setIsLoadingBlog(false);
    }
  }, [handleFirestoreError]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        unsubscribe = onSnapshot(
          getBlogPostsCollection(),
          (snap) => {
            if (!active) return;
            if (!snap.empty) {
              const firestorePosts = sortBlogPostsDesc(
                snap.docs.map((d) => normalizeBlogPost(d.data(), d.id)),
              );
              setPosts(firestorePosts);
              writeLocalBlogPosts(firestorePosts);
            } else if (!hasSeededFirestoreRef.current) {
              hasSeededFirestoreRef.current = true;
              const seedPosts = readLocalBlogPosts() || INITIAL_SAMPLE_POSTS;
              seedPosts.forEach((p) => {
                void syncPostToFirestore(p);
              });
            }
          },
          (err) => {
            handleFirestoreError(err, "blog.posts.onSnapshot");
          },
        );
      } catch (err) {
        handleFirestoreError(err, "blog.posts.subscribe");
      }
    }

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [handleFirestoreError, syncPostToFirestore]);

  const createPost = async (
    draft: Omit<BlogPost, "id" | "likes" | "comments" | "sharesCount" | "createdAt" | "updatedAt">,
  ): Promise<BlogPost> => {
    if (!currentUser) {
      throw new Error("Sign in required to create a blog post.");
    }
    const now = new Date().toISOString();
    const isAdminAuthor = isSuperAdminUser(currentUser);
    const newPost: BlogPost = {
      ...draft,
      id: `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      likes: [],
      comments: [],
      sharesCount: 0,
      isFeatured: isAdminAuthor ? draft.isFeatured : false,
      approvalStatus: isAdminAuthor ? "approved" : "pending",
      submittedAt: now,
      approvedAt: isAdminAuthor ? now : undefined,
      approvedBy: isAdminAuthor ? (currentUser?.name || currentUser?.email || "Super Admin") : undefined,
      createdAt: now,
      updatedAt: now,
    };

    setPosts((prev) => {
      const next = [newPost, ...prev];
      writeLocalBlogPosts(next);
      return next;
    });

    await syncPostToFirestore(newPost);

    try {
      const res = await fetch("/api/blog/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newPost,
          authorEmail: currentUser?.email,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.post) {
          setPosts((prev) => {
            const next = prev.map((p) => (p.id === newPost.id ? data.post : p));
            writeLocalBlogPosts(next);
            return next;
          });
          return data.post;
        }
      }
    } catch {
      /* localStorage and Firestore already persisted */
    }

    return newPost;
  };

  const updatePost = async (postId: string, updates: Partial<BlogPost>) => {
    if (!currentUser) return;
    const updatedAt = new Date().toISOString();
    const isAdminActor = isSuperAdminUser(currentUser);
    const forcedUpdates: Partial<BlogPost> = isAdminActor
      ? updates
      : {
          ...updates,
          approvalStatus: "pending",
          submittedAt: updatedAt,
          rejectedAt: undefined,
          rejectionReason: undefined,
        };

    const existing = posts.find((p) => p.id === postId);
    const updatedPost: BlogPost | null = existing
      ? { ...existing, ...forcedUpdates, updatedAt }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId ? { ...p, ...forcedUpdates, updatedAt } : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (updatedPost) {
      await syncPostToFirestore(updatedPost);
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...forcedUpdates,
          updatedAt,
          actorRole: currentUser?.role,
          actorEmail: currentUser?.email,
        }),
      });
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  const approvePost = async (postId: string) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) return;
    const now = new Date().toISOString();
    const approvedBy = currentUser?.name || currentUser?.email || "Super Admin";
    const existing = posts.find((p) => p.id === postId);
    const updatedPost: BlogPost | null = existing
      ? {
          ...existing,
          approvalStatus: "approved",
          approvedAt: now,
          approvedBy,
          rejectedAt: undefined,
          rejectionReason: undefined,
          updatedAt: now,
        }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              approvalStatus: "approved" as const,
              approvedAt: now,
              approvedBy,
              rejectedAt: undefined,
              rejectionReason: undefined,
              updatedAt: now,
            }
          : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (updatedPost) {
      await syncPostToFirestore(updatedPost);
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: currentUser?.role,
          email: currentUser?.email,
          approvedBy,
        }),
      });
    } catch {
      /* localStorage and Firestore persisted */
    }
  };

  const rejectPost = async (postId: string, reason?: string) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) return;
    const now = new Date().toISOString();
    const cleanReason =
      reason?.trim() || "Post did not meet platform editorial guidelines.";
    const existing = posts.find((p) => p.id === postId);
    const updatedPost: BlogPost | null = existing
      ? {
          ...existing,
          approvalStatus: "rejected",
          rejectedAt: now,
          rejectionReason: cleanReason,
          approvedAt: undefined,
          approvedBy: undefined,
          updatedAt: now,
        }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              approvalStatus: "rejected" as const,
              rejectedAt: now,
              rejectionReason: cleanReason,
              approvedAt: undefined,
              approvedBy: undefined,
              updatedAt: now,
            }
          : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (updatedPost) {
      await syncPostToFirestore(updatedPost);
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: currentUser?.role,
          email: currentUser?.email,
          reason: cleanReason,
        }),
      });
    } catch {
      /* localStorage and Firestore persisted */
    }
  };

  const deletePost = async (postId: string) => {
    if (!currentUser) return;
    setPosts((prev) => {
      const next = prev.filter((p) => p.id !== postId);
      writeLocalBlogPosts(next);
      return next;
    });

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        await deleteDoc(getBlogPostDoc(postId));
      } catch (err) {
        handleFirestoreError(err, `deleteDoc(${postId})`);
      }
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}`, {
        method: "DELETE",
      });
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  const toggleLike = async (postId: string, userId: string) => {
    if (!currentUser || !userId) return;
    const existing = posts.find((p) => p.id === postId);
    const hasLiked = existing ? existing.likes.includes(userId) : false;

    setPosts((prev) => {
      const next = prev.map((p) => {
        if (p.id !== postId) return p;
        const currentlyLiked = p.likes.includes(userId);
        return {
          ...p,
          likes: currentlyLiked
            ? p.likes.filter((id) => id !== userId)
            : [...p.likes, userId],
        };
      });
      writeLocalBlogPosts(next);
      return next;
    });

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        await setDoc(
          getBlogPostDoc(postId),
          { likes: hasLiked ? arrayRemove(userId) : arrayUnion(userId) },
          { merge: true },
        );
      } catch (err) {
        handleFirestoreError(err, `toggleLike(${postId})`);
      }
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  const addComment = async (postId: string, text: string) => {
    const clean = text.trim();
    if (!clean || !currentUser) return;

    const newComment: BlogComment = {
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      postId,
      authorId: currentUser.id,
      authorName: currentUser.name || currentUser.email || "Backpack Member",
      authorRole: currentUser.role,
      text: clean,
      createdAt: new Date().toISOString(),
    };

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        await setDoc(
          getBlogPostDoc(postId),
          { comments: arrayUnion(sanitizeForFirestore(newComment)) },
          { merge: true },
        );
      } catch (err) {
        handleFirestoreError(err, `addComment(${postId})`);
      }
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newComment),
      });
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  const deleteComment = async (postId: string, commentId: string) => {
    if (!currentUser) return;
    const existing = posts.find((p) => p.id === postId);
    const nextComments = existing
      ? existing.comments.filter((c) => c.id !== commentId)
      : [];

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId
          ? { ...p, comments: p.comments.filter((c) => c.id !== commentId) }
          : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (!isFirestoreQuotaCooldownActive() && existing) {
      try {
        await setDoc(
          getBlogPostDoc(postId),
          { comments: sanitizeForFirestore(nextComments) },
          { merge: true },
        );
      } catch (err) {
        handleFirestoreError(err, `deleteComment(${postId})`);
      }
    }

    try {
      await fetch(
        `/api/blog/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
        { method: "DELETE" },
      );
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  const recordShare = async (postId: string) => {
    if (!currentUser) return;
    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        await setDoc(
          getBlogPostDoc(postId),
          { sharesCount: increment(1) },
          { merge: true },
        );
      } catch (err) {
        handleFirestoreError(err, `recordShare(${postId})`);
      }
    }

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/share`, {
        method: "POST",
      });
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  return (
    <BlogContext.Provider
      value={{
        posts,
        isLoadingBlog,
        createPost,
        updatePost,
        deletePost,
        approvePost,
        rejectPost,
        toggleLike,
        addComment,
        deleteComment,
        recordShare,
        refreshPosts,
      }}
    >
      {children}
    </BlogContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useBlogContext(): BlogContextValue {
  const ctx = useContext(BlogContext);
  if (!ctx) {
    throw new Error("useBlogContext must be used inside a BlogProvider");
  }
  return ctx;
}
