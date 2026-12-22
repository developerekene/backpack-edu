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
  updateDoc,
} from "firebase/firestore";
import emailjs from "@emailjs/browser";
import { BlogComment, BlogPost } from "../types";
import { BLOG_STORAGE_KEY, INITIAL_SAMPLE_POSTS, getBlogVisitorId } from "../lib/blogStore";
import { INITIAL_EDITORIAL_BLOG_POSTS } from "../data/editorialArticles";
import { isSuperAdminUser } from "../lib/approval";
import { SERVICE_ID, TEMPLATE_ID, PUBLIC_KEY } from "../lib/paystack";
import {
  deleteCloudinaryAssets,
  extractCloudinaryUrlsFromPost,
} from "../lib/upload";
import {
  db,
  isFirestoreQuotaCooldownActive,
  isFirestoreQuotaError,
  triggerFirestoreQuotaCooldown,
  warnFirestoreQuotaOnce,
} from "../lib/firebase";
import { useAuth } from "./AuthContext";
import { authFetch } from "../lib/authFetch";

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
  toggleLike: (postId: string, userId?: string) => Promise<void>;
  addComment: (postId: string, text: string) => Promise<void>;
  deleteComment: (postId: string, commentId: string) => Promise<void>;
  recordShare: (postId: string) => Promise<void>;
  refreshPosts: () => Promise<void>;
}

const BlogContext = createContext<BlogContextValue | undefined>(undefined);

const SUPER_ADMIN_EMAIL = "ekenehq@gmail.com";

async function notifySuperAdminPendingBlog(
  post: BlogPost,
  authorEmail?: string,
): Promise<void> {
  if (post.approvalStatus !== "pending") return;
  try {
    const postTitle = post.title?.trim() || "Untitled Journal Post";
    const reviewUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/super-admin`
        : "/super-admin";

    await emailjs.send(
      SERVICE_ID,
      TEMPLATE_ID,
      {
        name: "Super Admin",
        email: SUPER_ADMIN_EMAIL,
        course_title: postTitle,
        title: `A new journal post is pending your approval on Backpack.\n\n• Title: ${postTitle}\n• Category: ${post.category || "General"}\n• Author: ${post.authorName}${authorEmail ? ` (${authorEmail})` : ""}\n• Post Type: ${post.postKind === "organization" ? `Organisation (${post.orgName || "Org"})` : "Personal"}\n• Submitted: ${new Date(post.submittedAt || post.createdAt).toLocaleString()}\n\nReview and approve this post in the Super Admin dashboard:\n${reviewUrl}`,
      },
      PUBLIC_KEY,
    );
  } catch (err) {
    console.warn("EmailJS pending blog notification error:", err);
  }
}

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

const EDITORIAL_POST_IDS = new Set(INITIAL_EDITORIAL_BLOG_POSTS.map((p) => p.id));

function normalizeBlogPost(raw: Record<string, unknown>, fallbackId: string): BlogPost {
  const id = String(raw.id || fallbackId);
  const approvalStatus =
    raw.approvalStatus === "approved" ||
    raw.approvalStatus === "rejected" ||
    raw.approvalStatus === "pending"
      ? raw.approvalStatus
      : id === "post_welcome_journal" || EDITORIAL_POST_IDS.has(id)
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

const EDITORIAL_POST_BY_ID = new Map(
  INITIAL_EDITORIAL_BLOG_POSTS.map((p) => [p.id, p]),
);
const WELCOME_POST_CANONICAL = INITIAL_SAMPLE_POSTS.find(
  (p) => p.id === "post_welcome_journal",
);

const LEGACY_REMOVED_EDITORIAL_AUTHORS = new Set([
  "Stella Eneh",
  "Ilonuba Chukwudi",
]);

function mergeWithEditorialPosts(incoming: BlogPost[]): BlogPost[] {
  const byId = new Map<string, BlogPost>();
  for (const ed of INITIAL_EDITORIAL_BLOG_POSTS) {
    byId.set(ed.id, ed);
  }
  for (const post of incoming) {
    const canonicalEditorial = EDITORIAL_POST_BY_ID.get(post.id);
    const hasAdminTextEdit = Boolean(post.adminEditedAt);
    const hasCustomCoverFlag = Boolean(post.coverImageCustomized);
    if (canonicalEditorial) {
      // Strictly preserve any cover image, gallery media, or attachments uploaded in Firestore
      const preservedCoverImage = hasCustomCoverFlag
        ? post.coverImage || undefined
        : post.coverImage || canonicalEditorial.coverImage || undefined;
      const preservedCoverImageSize = post.coverImageSize || canonicalEditorial.coverImageSize;
      const preservedMedia =
        Array.isArray(post.media) && post.media.length > 0
          ? post.media
          : canonicalEditorial.media;
      const preservedMediaLayout =
        post.mediaLayout && post.mediaLayout !== "none"
          ? post.mediaLayout
          : canonicalEditorial.mediaLayout;
      const preservedAttachments =
        Array.isArray(post.attachments) && post.attachments.length > 0
          ? post.attachments
          : canonicalEditorial.attachments;

      if (hasAdminTextEdit) {
        byId.set(post.id, {
          ...canonicalEditorial,
          ...post,
          coverImage: preservedCoverImage,
          coverImageSize: preservedCoverImageSize,
          media: preservedMedia,
          mediaLayout: preservedMediaLayout,
          attachments: preservedAttachments,
          likes: Array.isArray(post.likes) ? post.likes : canonicalEditorial.likes,
          comments: Array.isArray(post.comments) ? post.comments : canonicalEditorial.comments,
          sharesCount: Number(post.sharesCount ?? canonicalEditorial.sharesCount ?? 0),
        });
      } else {
        byId.set(post.id, {
          ...post,
          ...canonicalEditorial,
          coverImage: preservedCoverImage,
          coverImageSize: preservedCoverImageSize,
          coverImageCustomized: post.coverImageCustomized || Boolean(post.coverImage),
          media: preservedMedia,
          mediaLayout: preservedMediaLayout,
          attachments: preservedAttachments,
          likes: Array.isArray(post.likes) ? post.likes : canonicalEditorial.likes,
          comments: Array.isArray(post.comments) ? post.comments : canonicalEditorial.comments,
          sharesCount: Number(post.sharesCount ?? canonicalEditorial.sharesCount ?? 0),
        });
      }
    } else if (post.id === "post_welcome_journal" && WELCOME_POST_CANONICAL) {
      const preservedCoverImage = hasCustomCoverFlag
        ? post.coverImage || undefined
        : post.coverImage || WELCOME_POST_CANONICAL.coverImage || undefined;
      if (hasAdminTextEdit) {
        byId.set(post.id, {
          ...WELCOME_POST_CANONICAL,
          ...post,
          coverImage: preservedCoverImage,
        });
      } else {
        byId.set(post.id, {
          ...post,
          content: WELCOME_POST_CANONICAL.content,
          coverImage: preservedCoverImage,
          isFeatured: Boolean(post.isFeatured),
        });
      }
    } else if (
      post.orgId === "backpack_editorial" &&
      LEGACY_REMOVED_EDITORIAL_AUTHORS.has(post.authorName)
    ) {
      continue;
    } else {
      byId.set(post.id, post);
    }
  }
  return sortBlogPostsDesc(Array.from(byId.values()));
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
      const upgraded = mergeWithEditorialPosts(
        cached.map((p) => ({
          ...p,
          approvalStatus:
            p.approvalStatus ||
            (p.id === "post_welcome_journal" || EDITORIAL_POST_IDS.has(p.id)
              ? "approved"
              : "pending"),
        })),
      );
      writeLocalBlogPosts(upgraded);
      return upgraded;
    }
    writeLocalBlogPosts(INITIAL_SAMPLE_POSTS);
    return INITIAL_SAMPLE_POSTS;
  });
  const [isLoadingBlog, setIsLoadingBlog] = useState<boolean>(false);
  const hasSeededFirestoreRef = useRef<boolean>(false);
  const hasSyncedCanonicalEditorialRef = useRef<boolean>(false);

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
            const firestorePosts = mergeWithEditorialPosts(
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

      const res = await authFetch("/api/blog/posts");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts) && data.posts.length > 0) {
          const localPosts = readLocalBlogPosts() || [];
          const merged = mergeWithEditorialPosts([
            ...localPosts,
            ...(data.posts as BlogPost[]),
          ]);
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
              const rawDocs = snap.docs.map((d) => normalizeBlogPost(d.data(), d.id));
              const firestorePosts = mergeWithEditorialPosts(rawDocs);
              setPosts(firestorePosts);
              writeLocalBlogPosts(firestorePosts);

              if (!hasSyncedCanonicalEditorialRef.current) {
                hasSyncedCanonicalEditorialRef.current = true;
                const rawById = new Map(rawDocs.map((p) => [p.id, p]));
                for (const canonical of INITIAL_EDITORIAL_BLOG_POSTS) {
                  const existing = rawById.get(canonical.id);
                  if (!existing) {
                    const mergedDoc = firestorePosts.find((p) => p.id === canonical.id) || canonical;
                    void syncPostToFirestore(mergedDoc);
                    continue;
                  }
                  if (existing.adminEditedAt) {
                    continue;
                  }
                  // Only patch editorial text fields via merge — NEVER overwrite coverImage, media, or attachments
                  if (
                    existing.authorName !== canonical.authorName ||
                    existing.title !== canonical.title ||
                    existing.subtitle !== canonical.subtitle ||
                    existing.content !== canonical.content ||
                    existing.updatedAt !== canonical.updatedAt
                  ) {
                    void setDoc(
                      getBlogPostDoc(canonical.id),
                      sanitizeForFirestore({
                        title: canonical.title,
                        subtitle: canonical.subtitle,
                        content: canonical.content,
                        category: canonical.category,
                        tags: canonical.tags,
                        authorName: canonical.authorName,
                        updatedAt: canonical.updatedAt,
                      }),
                      { merge: true },
                    ).catch((err) => handleFirestoreError(err, `mergeEditorial(${canonical.id})`));
                  }
                }
                for (const rawPost of rawDocs) {
                  if (
                    rawPost.orgId === "backpack_editorial" &&
                    !EDITORIAL_POST_BY_ID.has(rawPost.id) &&
                    LEGACY_REMOVED_EDITORIAL_AUTHORS.has(rawPost.authorName)
                  ) {
                    void deleteDoc(getBlogPostDoc(rawPost.id)).catch(() => {});
                  }
                }
              }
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
      throw new Error("Sign in required to create a journal post.");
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

    if (newPost.approvalStatus === "pending") {
      void notifySuperAdminPendingBlog(newPost, currentUser?.email);
    }

    try {
      const res = await authFetch("/api/blog/posts", {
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
    const hasCoverImageUpdate = Object.prototype.hasOwnProperty.call(
      updates,
      "coverImage",
    );
    const normalizedCoverImage = hasCoverImageUpdate
      ? updates.coverImage?.trim() || undefined
      : undefined;

    const normalizedUpdates: Partial<BlogPost> = {
      ...updates,
      ...(hasCoverImageUpdate
        ? {
            coverImage: normalizedCoverImage,
            coverImageCustomized: true,
          }
        : {}),
      ...(isAdminActor ? { adminEditedAt: updatedAt } : {}),
    };

    const forcedUpdates: Partial<BlogPost> = isAdminActor
      ? normalizedUpdates
      : {
          ...normalizedUpdates,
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
      if (updatedPost.approvalStatus === "pending") {
        void notifySuperAdminPendingBlog(updatedPost, currentUser?.email);
      }
    }

    try {
      await authFetch(`/api/blog/posts/${encodeURIComponent(postId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(updatedPost || forcedUpdates),
          ...(hasCoverImageUpdate
            ? { coverImage: normalizedCoverImage ?? "" }
            : {}),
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
      if (updatedPost.approvalStatus === "pending") {
        void notifySuperAdminPendingBlog(updatedPost, currentUser?.email);
      }
    }

    try {
      await authFetch(`/api/blog/posts/${encodeURIComponent(postId)}/approve`, {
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
      if (updatedPost.approvalStatus === "pending") {
        void notifySuperAdminPendingBlog(updatedPost, currentUser?.email);
      }
    }

    try {
      await authFetch(`/api/blog/posts/${encodeURIComponent(postId)}/reject`, {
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
    const existing = posts.find((p) => p.id === postId);
    const cloudinaryUrls = extractCloudinaryUrlsFromPost(existing);

    setPosts((prev) => {
      const next = prev.filter((p) => p.id !== postId);
      writeLocalBlogPosts(next);
      return next;
    });

    if (cloudinaryUrls.length > 0) {
      void deleteCloudinaryAssets(cloudinaryUrls);
    }

    if (!isFirestoreQuotaCooldownActive()) {
      try {
        await deleteDoc(getBlogPostDoc(postId));
      } catch (err) {
        handleFirestoreError(err, `deleteDoc(${postId})`);
      }
    }

    try {
      await authFetch(`/api/blog/posts/${encodeURIComponent(postId)}`, {
        method: "DELETE",
      });
    } catch {
      /* localStorage and Firestore already persisted */
    }
  };

  const pushEngagementToFirestore = useCallback(
    async (
      postId: string,
      fieldUpdate: Record<string, unknown>,
      fallbackPost: BlogPost | null,
      context: string,
    ) => {
      if (isFirestoreQuotaCooldownActive()) return;
      try {
        await updateDoc(getBlogPostDoc(postId), fieldUpdate);
      } catch (err) {
        const code =
          err && typeof err === "object" && "code" in err
            ? String((err as { code?: unknown }).code || "").toLowerCase()
            : "";
        if (code.includes("not-found") && fallbackPost) {
          await syncPostToFirestore(fallbackPost);
          return;
        }
        handleFirestoreError(err, context);
      }
    },
    [handleFirestoreError, syncPostToFirestore],
  );

  const toggleLike = async (postId: string, userId?: string) => {
    const actorId = userId || currentUser?.id || getBlogVisitorId();
    if (!postId || !actorId) return;
    const existing = posts.find((p) => p.id === postId);
    const hasLiked = existing ? existing.likes.includes(actorId) : false;
    const fallbackPost: BlogPost | null = existing
      ? {
          ...existing,
          likes: hasLiked
            ? existing.likes.filter((id) => id !== actorId)
            : [...existing.likes, actorId],
        }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) => {
        if (p.id !== postId) return p;
        const currentlyLiked = p.likes.includes(actorId);
        return {
          ...p,
          likes: currentlyLiked
            ? p.likes.filter((id) => id !== actorId)
            : [...p.likes, actorId],
        };
      });
      writeLocalBlogPosts(next);
      return next;
    });

    void pushEngagementToFirestore(
      postId,
      { likes: hasLiked ? arrayRemove(actorId) : arrayUnion(actorId) },
      fallbackPost,
      `toggleLike(${postId})`,
    );

    void authFetch(`/api/blog/posts/${encodeURIComponent(postId)}/like`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: actorId }),
    }).catch(() => {
      /* localStorage and Firestore already persisted */
    });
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

    const existing = posts.find((p) => p.id === postId);
    const fallbackPost: BlogPost | null = existing
      ? { ...existing, comments: [...existing.comments, newComment] }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    void pushEngagementToFirestore(
      postId,
      { comments: arrayUnion(sanitizeForFirestore(newComment)) },
      fallbackPost,
      `addComment(${postId})`,
    );

    void authFetch(`/api/blog/posts/${encodeURIComponent(postId)}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newComment),
    }).catch(() => {
      /* localStorage and Firestore already persisted */
    });
  };

  const deleteComment = async (postId: string, commentId: string) => {
    if (!currentUser) return;
    const existing = posts.find((p) => p.id === postId);
    const nextComments = existing
      ? existing.comments.filter((c) => c.id !== commentId)
      : [];
    const fallbackPost: BlogPost | null = existing
      ? { ...existing, comments: nextComments }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId
          ? { ...p, comments: p.comments.filter((c) => c.id !== commentId) }
          : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    if (existing) {
      void pushEngagementToFirestore(
        postId,
        { comments: sanitizeForFirestore(nextComments) },
        fallbackPost,
        `deleteComment(${postId})`,
      );
    }

    void authFetch(
      `/api/blog/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" },
    ).catch(() => {
      /* localStorage and Firestore already persisted */
    });
  };

  const recordShare = async (postId: string) => {
    if (!postId) return;
    const existing = posts.find((p) => p.id === postId);
    const fallbackPost: BlogPost | null = existing
      ? { ...existing, sharesCount: (existing.sharesCount || 0) + 1 }
      : null;

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    void pushEngagementToFirestore(
      postId,
      { sharesCount: increment(1) },
      fallbackPost,
      `recordShare(${postId})`,
    );

    void fetch(`/api/blog/posts/${encodeURIComponent(postId)}/share`, {
      method: "POST",
    }).catch(() => {
      /* localStorage and Firestore already persisted */
    });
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
