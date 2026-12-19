import React, { useState, useMemo } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";
import {
  PenSquare,
  Image as ImageIcon,
  Video as VideoIcon,
  Layers,
  Search,
  ArrowLeft,
  Lock,
  Building2,
  BookOpen,
  Tag,
  Bookmark,
  FolderKanban,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useBlogContext } from "../../store/BlogContext";
import {
  BLOG_CATEGORIES,
  canUserManagePost,
  canUserViewPost,
  getUserAffiliatedOrgIds,
} from "../../lib/blogStore";
import { isBlogApproved, isSuperAdminUser } from "../../lib/approval";
import { BlogMediaLayout, BlogPost } from "../../types";
import { BlogPostCard } from "../components/blog/BlogPostCard";
import Footer from "../components/Footer";

export const Blog: React.FC = () => {
  const { postId } = useParams<{ postId?: string }>();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    organizations,
    courses,
    orgMembers,
    enrollmentRequests,
  } = useAppContext();
  const {
    posts,
    updatePost,
    deletePost,
    toggleLike,
    addComment,
    deleteComment,
    recordShare,
  } = useBlogContext();

  const [feedTab, setFeedTab] = useState<
    "all" | "organization" | "personal" | "mine"
  >("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const { memberOrgIds, manageableOrgIds, manageableOrgs } = useMemo(
    () =>
      getUserAffiliatedOrgIds(
        currentUser,
        organizations,
        courses,
        orgMembers,
        enrollmentRequests,
      ),
    [currentUser, organizations, courses, orgMembers, enrollmentRequests],
  );

  const isSuperAdmin = isSuperAdminUser(currentUser);

  const visiblePosts = useMemo(
    () =>
      posts.filter((p) => {
        const canManage = canUserManagePost(p, currentUser, manageableOrgIds);
        if (!isBlogApproved(p) && !isSuperAdmin && !canManage) {
          return false;
        }
        return canUserViewPost(p, currentUser, memberOrgIds, manageableOrgIds);
      }),
    [posts, currentUser, memberOrgIds, manageableOrgIds, isSuperAdmin],
  );

  const featuredPost = useMemo(
    () => visiblePosts.find((p) => p.isFeatured) || null,
    [visiblePosts],
  );

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visiblePosts.filter((p) => {
      if (feedTab === "organization" && p.postKind !== "organization") {
        return false;
      }
      if (feedTab === "personal" && p.postKind !== "personal") {
        return false;
      }
      if (
        feedTab === "mine" &&
        !canUserManagePost(p, currentUser, manageableOrgIds)
      ) {
        return false;
      }
      if (selectedCategory !== "All" && p.category !== selectedCategory) {
        return false;
      }
      if (q) {
        const hay = `${p.title || ""} ${p.subtitle || ""} ${p.content} ${p.authorName} ${p.category || ""} ${(p.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    visiblePosts,
    feedTab,
    selectedCategory,
    searchQuery,
    currentUser,
    manageableOrgIds,
  ]);

  const topTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of visiblePosts) {
      for (const t of p.tags || []) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag]) => tag);
  }, [visiblePosts]);

  const openCreatePage = (layout: BlogMediaLayout = "none") => {
    const dest = layout === "none" ? "/journal/create" : `/journal/create?media=${layout}`;
    if (!currentUser) {
      navigate(buildLoginRedirectUrl(dest));
      return;
    }
    navigate(dest);
  };

  const handleEditPost = (post: BlogPost) => {
    navigate(`/journal/edit/${post.id}`);
  };

  const handleDeletePost = async (id: string) => {
    await deletePost(id);
    if (postId === id) {
      navigate("/journal");
    }
  };

  // Single Post Shareable Viewer (/journal/:postId)
  if (postId) {
    const rawPost = posts.find((p) => p.id === postId);
    const canManageSingle = rawPost
      ? canUserManagePost(rawPost, currentUser, manageableOrgIds)
      : false;
    const canView =
      rawPost &&
      (isBlogApproved(rawPost) || isSuperAdmin || canManageSingle) &&
      canUserViewPost(rawPost, currentUser, memberOrgIds, manageableOrgIds);

    return (
      <div className="max-w-3xl mx-auto py-4 space-y-5">
        <div className="flex items-center justify-between">
          <Link
            to="/journal"
            className="inline-flex items-center space-x-2 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Backpack Journal</span>
          </Link>
        </div>

        {!rawPost ? (
          <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-10 text-center space-y-3">
            <BookOpen className="w-9 h-9 text-slate-400 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-heading">
              Post Not Found
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              This post may have been removed by its author or organisation.
            </p>
            <Link
              to="/journal"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-[#0078d4] text-white text-xs font-bold hover:bg-[#006cbd] transition"
            >
              Browse All Posts
            </Link>
          </div>
        ) : !canView ? (
          <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white font-heading">
              Restricted Post
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              The author has limited who can view this post.
              {!currentUser && " Sign in with your Backpack account to check if you have access."}
            </p>
            {!currentUser && (
              <Link
                to={buildLoginRedirectUrl()}
                className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] text-white text-xs font-bold hover:bg-[#006cbd] transition"
              >
                Sign In
              </Link>
            )}
          </div>
        ) : (
          <BlogPostCard
            post={rawPost}
            currentUser={currentUser}
            canManage={canUserManagePost(rawPost, currentUser, manageableOrgIds)}
            isDetailView={true}
            onEdit={handleEditPost}
            onDelete={handleDeletePost}
            onUpdatePost={updatePost}
            onToggleLike={(id) => toggleLike(id, currentUser?.id)}
            onAddComment={addComment}
            onDeleteComment={deleteComment}
            onShare={recordShare}
          />
        )}
        <div className="pt-8">
          <Footer />
        </div>
      </div>
    );
  }

  // Main Journal & Community Feed (/journal)
  return (
    <div className="space-y-6 pb-12">
      {/* Editorial Header */}
      <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div className="min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
            Backpack Journal
          </span>
          <h1 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-white font-heading tracking-tight mt-0.5">
            Campus &amp; Community Journal
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-body mt-1 max-w-2xl leading-relaxed">
            Read and publish formatted articles, study notes, slideshows, videos, and official organisation updates.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto shrink-0">
          {currentUser && (
            <Link
              to="/journal/manage"
              className="w-full sm:w-auto px-4 py-3 sm:py-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold transition flex items-center justify-center space-x-2 cursor-pointer font-heading"
            >
              <FolderKanban className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
              <span>Manage All Journal Posts</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => openCreatePage("none")}
            className="w-full sm:w-auto px-4 py-3 sm:py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-bold transition shadow-xs flex items-center justify-center space-x-2 shrink-0 cursor-pointer font-heading"
          >
            <PenSquare className="w-4 h-4" />
            <span>{currentUser ? "Write a Post" : "Sign In to Post"}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 min-w-0 space-y-4 sm:space-y-5">
          {/* Quick Post Composer Trigger (Authenticated Users Only) */}
          {currentUser && (
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center font-bold text-sm shrink-0">
                  {currentUser.name.charAt(0).toUpperCase()}
                </div>
                <button
                  type="button"
                  onClick={() => openCreatePage("none")}
                  className="flex-1 min-w-0 text-left px-4 py-3 sm:py-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700/80 hover:border-[#0078d4] text-xs sm:text-sm text-slate-500 dark:text-slate-400 transition cursor-pointer truncate"
                >
                  Write a journal post or share study notes, {currentUser.name.split(" ")[0]}...
                </button>
              </div>

              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="grid grid-cols-3 sm:flex sm:items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => openCreatePage("image")}
                    className="px-2.5 py-2 sm:py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreatePage("video")}
                    className="px-2.5 py-2 sm:py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    <VideoIcon className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Video</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreatePage("slideshow")}
                    className="px-2.5 py-2 sm:py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
                    <span>Slideshow</span>
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Full-page editor with live preview
                </span>
              </div>
            </div>
          )}

          {/* Filter & Search Bar (Responsive 2x2 grid on mobile, inline flex on desktop) */}
          <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-3.5 sm:p-4 space-y-3">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
              {[
                { id: "all", label: "All Posts" },
                { id: "organization", label: "Organisations" },
                { id: "personal", label: "Students & Peers" },
                ...(currentUser ? [{ id: "mine", label: "Manage Mine" }] : []),
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setFeedTab(
                      tab.id as "all" | "organization" | "personal" | "mine",
                    )
                  }
                  className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold text-center whitespace-nowrap transition cursor-pointer ${
                    feedTab === tab.id
                      ? "bg-[#0078d4] text-white"
                      : "bg-[#f8fafd] dark:bg-[#0a1824] sm:bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search articles, authors, or #tags..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] pl-8 pr-3 py-2 sm:py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-[#0078d4]"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2 sm:py-1.5 text-xs text-slate-700 dark:text-slate-200 outline-none focus:border-[#0078d4]"
              >
                <option value="All">All Topics</option>
                {BLOG_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Feed Stream */}
          {filteredPosts.length === 0 ? (
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-10 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-heading">
                No matching posts yet
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Try clearing your filters or write the first article in this topic.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredPosts.map((post) => (
                <BlogPostCard
                  key={post.id}
                  post={post}
                  currentUser={currentUser}
                  canManage={canUserManagePost(
                    post,
                    currentUser,
                    manageableOrgIds,
                  )}
                  onEdit={handleEditPost}
                  onDelete={handleDeletePost}
                  onUpdatePost={updatePost}
                  onToggleLike={(id) => toggleLike(id, currentUser?.id)}
                  onAddComment={addComment}
                  onDeleteComment={deleteComment}
                  onShare={recordShare}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right Editorial Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          {featuredPost && (
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-2.5 shadow-xs">
              <div className="flex items-center space-x-2 text-[#0078d4] dark:text-[#04a4ec]">
                <Bookmark className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wider font-heading">
                  Featured Story
                </span>
              </div>
              <Link
                to={`/journal/${featuredPost.id}`}
                className="block font-bold text-sm text-slate-900 dark:text-white hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition font-heading leading-snug"
              >
                {featuredPost.title || "Featured Campus Post"}
              </Link>
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                By {featuredPost.authorName}
              </p>
            </div>
          )}

          <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-3 shadow-xs">
            <div className="flex items-center space-x-2">
              <Building2 className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading">
                Publishing Access
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-body">
              {!currentUser
                ? "Sign in as a student, instructor, or organisation to publish formatted posts, attach documents, and manage audience visibility."
                : currentUser.role === "organization"
                ? "As an Organisation, you can publish official institution journal posts and manage posts created by your instructors."
                : manageableOrgs.length > 0
                ? `You can publish personal posts and also create or manage official Organisation posts for ${manageableOrgs
                    .map((o) => o.name)
                    .join(", ")}.`
                : "You can publish personal journal posts with rich formatting, text documents, images, videos, or slideshows and choose who can see them."}
            </p>
          </div>

          {topTags.length > 0 && (
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-3 shadow-xs">
              <div className="flex items-center space-x-2">
                <Tag className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading">
                  Popular Topics
                </h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {topTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSearchQuery(tag)}
                    className="px-2.5 py-1 rounded-lg bg-[#f0f7fd] dark:bg-[#132838] hover:bg-[#e2f0fb] dark:hover:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] text-xs font-medium transition cursor-pointer"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-2.5 shadow-xs">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading">
                Editorial Standards
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-body">
              Backpack Journal articles are authored by named educators and platform engineers and reviewed for academic accuracy before publication.
            </p>
            <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-semibold">
              <Link to="/about-us#corporate-identity" className="text-[#0078d4] dark:text-[#04a4ec] hover:underline">
                Editorial Policy
              </Link>
              <Link to="/contact" className="text-[#0078d4] dark:text-[#04a4ec] hover:underline">
                Contact Desk
              </Link>
            </div>
          </div>
        </aside>
      </div>

      <Footer />
    </div>
  );
};

export default Blog;
