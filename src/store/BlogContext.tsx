import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react";
import { BlogComment, BlogPost } from "../types";
import { BLOG_STORAGE_KEY, INITIAL_SAMPLE_POSTS } from "../lib/blogStore";
import { isSuperAdminUser } from "../lib/approval";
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

  const refreshPosts = useCallback(async () => {
    setIsLoadingBlog(true);
    try {
      const res = await fetch("/api/blog/posts");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts) && data.posts.length > 0) {
          // Merge backend posts with any local-only posts created offline
          const localPosts = readLocalBlogPosts() || [];
          const mergedMap = new Map<string, BlogPost>();
          for (const lp of localPosts) mergedMap.set(lp.id, lp);
          for (const sp of data.posts as BlogPost[]) mergedMap.set(sp.id, sp);
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
          setPosts(merged);
          writeLocalBlogPosts(merged);
        }
      }
    } catch {
      // Static/offline mode: localStorage remains source of truth
    } finally {
      setIsLoadingBlog(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/blog/posts")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data || !Array.isArray(data.posts) || data.posts.length === 0) return;
        const localPosts = readLocalBlogPosts() || [];
        const mergedMap = new Map<string, BlogPost>();
        for (const lp of localPosts) mergedMap.set(lp.id, lp);
        for (const sp of data.posts as BlogPost[]) mergedMap.set(sp.id, sp);
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
        setPosts(merged);
        writeLocalBlogPosts(merged);
      })
      .catch(() => {
        /* Static/offline mode: localStorage remains source of truth */
      });
    return () => {
      active = false;
    };
  }, []);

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
      /* localStorage already persisted */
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

    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId ? { ...p, ...forcedUpdates, updatedAt } : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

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
      /* localStorage already persisted */
    }
  };

  const approvePost = async (postId: string) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) return;
    const now = new Date().toISOString();
    const approvedBy = currentUser?.name || currentUser?.email || "Super Admin";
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
      /* localStorage persisted */
    }
  };

  const rejectPost = async (postId: string, reason?: string) => {
    if (!currentUser || !isSuperAdminUser(currentUser)) return;
    const now = new Date().toISOString();
    const cleanReason =
      reason?.trim() || "Post did not meet platform editorial guidelines.";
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
      /* localStorage persisted */
    }
  };

  const deletePost = async (postId: string) => {
    if (!currentUser) return;
    setPosts((prev) => {
      const next = prev.filter((p) => p.id !== postId);
      writeLocalBlogPosts(next);
      return next;
    });

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}`, {
        method: "DELETE",
      });
    } catch {
      /* localStorage already persisted */
    }
  };

  const toggleLike = async (postId: string, userId: string) => {
    if (!currentUser || !userId) return;
    setPosts((prev) => {
      const next = prev.map((p) => {
        if (p.id !== postId) return p;
        const hasLiked = p.likes.includes(userId);
        return {
          ...p,
          likes: hasLiked
            ? p.likes.filter((id) => id !== userId)
            : [...p.likes, userId],
        };
      });
      writeLocalBlogPosts(next);
      return next;
    });

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
    } catch {
      /* localStorage already persisted */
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

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newComment),
      });
    } catch {
      /* localStorage already persisted */
    }
  };

  const deleteComment = async (postId: string, commentId: string) => {
    if (!currentUser) return;
    setPosts((prev) => {
      const next = prev.map((p) =>
        p.id === postId
          ? { ...p, comments: p.comments.filter((c) => c.id !== commentId) }
          : p,
      );
      writeLocalBlogPosts(next);
      return next;
    });

    try {
      await fetch(
        `/api/blog/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
        { method: "DELETE" },
      );
    } catch {
      /* localStorage already persisted */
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

    try {
      await fetch(`/api/blog/posts/${encodeURIComponent(postId)}/share`, {
        method: "POST",
      });
    } catch {
      /* localStorage already persisted */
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
