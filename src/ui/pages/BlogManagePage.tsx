import React, { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  PenSquare,
  Pencil,
  Trash2,
  ExternalLink,
  Search,
  Globe,
  Users,
  Building2,
  UserCheck,
  Lock,
  Heart,
  MessageSquare,
  Share2,
  Link2,
  Check,
  BookOpen,
  AlertTriangle,
  ImagePlus,
  ImageOff,
  Loader2,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useBlogContext } from "../../store/BlogContext";
import {
  canUserManagePost,
  formatRelativeTime,
  getUserAffiliatedOrgIds,
  plainTextFromHtml,
} from "../../lib/blogStore";
import { isSuperAdminUser } from "../../lib/approval";
import { uploadToCloudinary } from "../../lib/upload";
import { BlogPost, BlogVisibility } from "../../types";
import { LoadingImage } from "../components/LoadingImage";

const VISIBILITY_META: Record<
  BlogVisibility,
  { label: string; icon: React.ReactNode }
> = {
  public: { label: "Public", icon: <Globe className="w-3 h-3" /> },
  members: { label: "Members", icon: <Users className="w-3 h-3" /> },
  organization: { label: "Org Only", icon: <Building2 className="w-3 h-3" /> },
  custom: { label: "Selected", icon: <UserCheck className="w-3 h-3" /> },
  private: { label: "Only Me", icon: <Lock className="w-3 h-3" /> },
};

export const BlogManagePage: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { organizations, courses, orgMembers, enrollmentRequests } =
    useAppContext();
  const { posts, updatePost, deletePost } = useBlogContext();
  const isSuperAdmin = isSuperAdminUser(currentUser);

  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "personal" | "organization">("all");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | BlogVisibility>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeletePost, setConfirmDeletePost] = useState<BlogPost | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingImagePostId, setUpdatingImagePostId] = useState<string | null>(null);

  const handleQuickImageUpload = async (
    postId: string,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUpdatingImagePostId(postId);
    try {
      const uploaded = await uploadToCloudinary(file, "backpack-blog/covers");
      await updatePost(postId, { coverImage: uploaded.secureUrl });
    } finally {
      setUpdatingImagePostId(null);
    }
  };

  const handleQuickRemoveImages = async (post: BlogPost) => {
    setUpdatingImagePostId(post.id);
    try {
      const remainingMedia = (post.media || []).filter((m) => m.type !== "image");
      await updatePost(post.id, {
        coverImage: "",
        media: remainingMedia,
        mediaLayout:
          remainingMedia.length === 0
            ? "none"
            : remainingMedia.length === 1 && remainingMedia[0].type === "video"
              ? "video"
              : "slideshow",
      });
    } finally {
      setUpdatingImagePostId(null);
    }
  };

  const { manageableOrgIds } = useMemo(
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

  const manageablePosts = useMemo(
    () =>
      posts.filter((p) =>
        canUserManagePost(p, currentUser, manageableOrgIds),
      ),
    [posts, currentUser, manageableOrgIds],
  );

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return manageablePosts.filter((p) => {
      if (kindFilter !== "all" && p.postKind !== kindFilter) return false;
      if (visibilityFilter !== "all" && p.visibility !== visibilityFilter) return false;
      if (q) {
        const hay = `${p.title || ""} ${p.subtitle || ""} ${plainTextFromHtml(p.content)} ${p.authorName} ${p.category || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [manageablePosts, kindFilter, visibilityFilter, searchQuery]);

  const stats = useMemo(() => {
    let totalLikes = 0;
    let totalComments = 0;
    let publicCount = 0;
    for (const p of manageablePosts) {
      totalLikes += p.likes.length;
      totalComments += p.comments.length;
      if (p.visibility === "public") publicCount += 1;
    }
    return {
      total: manageablePosts.length,
      publicCount,
      totalLikes,
      totalComments,
    };
  }, [manageablePosts]);

  const handleCopyLink = async (id: string) => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/journal/${id}`
        : `/journal/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      /* ignore */
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeletePost) return;
    setDeletingId(confirmDeletePost.id);
    try {
      await deletePost(confirmDeletePost.id);
      setConfirmDeletePost(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-14">
      {/* Header */}
      <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start sm:items-center space-x-3 min-w-0">
          <Link
            to="/journal"
            className="p-2 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#0078d4] transition shrink-0"
            title="Back to Backpack Journal"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0078d4] dark:text-[#04a4ec] font-heading">
              Backpack Journal
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white font-heading tracking-tight">
              Manage All Journal Posts
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-body mt-0.5">
              Edit your articles in the full editor or remove posts you manage.
            </p>
          </div>
        </div>

        <Link
          to="/journal/create"
          className="w-full md:w-auto px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-bold transition shadow-xs flex items-center justify-center space-x-2 shrink-0 font-heading"
        >
          <PenSquare className="w-4 h-4" />
          <span>Write New Post</span>
        </Link>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: "Total Posts", value: stats.total },
          { label: "Public Posts", value: stats.publicCount },
          { label: "Total Likes", value: stats.totalLikes },
          { label: "Total Comments", value: stats.totalComments },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 shadow-xs"
          >
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
              {item.label}
            </span>
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white font-heading mt-1 block">
              {item.value}
            </span>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-3.5 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your posts by title, content, or category..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-[#0078d4]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <select
            value={kindFilter}
            onChange={(e) =>
              setKindFilter(e.target.value as "all" | "personal" | "organization")
            }
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2 text-xs text-slate-700 dark:text-slate-200 outline-none focus:border-[#0078d4]"
          >
            <option value="all">All Post Types</option>
            <option value="personal">Personal</option>
            <option value="organization">Organisation</option>
          </select>

          <select
            value={visibilityFilter}
            onChange={(e) =>
              setVisibilityFilter(e.target.value as "all" | BlogVisibility)
            }
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2 text-xs text-slate-700 dark:text-slate-200 outline-none focus:border-[#0078d4]"
          >
            <option value="all">All Visibility</option>
            <option value="public">Public</option>
            <option value="members">Platform Members</option>
            <option value="organization">Organisation Only</option>
            <option value="custom">Selected People</option>
            <option value="private">Only Me</option>
          </select>
        </div>
      </div>

      {/* Posts List */}
      {filteredPosts.length === 0 ? (
        <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-10 text-center space-y-3">
          <BookOpen className="w-9 h-9 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white font-heading">
            {manageablePosts.length === 0
              ? "You haven't published any journal posts yet"
              : "No posts match your current filters"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {manageablePosts.length === 0
              ? "Create your first journal post with rich formatting, images, videos, or slideshows."
              : "Try clearing your search or changing your filter selections."}
          </p>
          {manageablePosts.length === 0 && (
            <Link
              to="/journal/create"
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-[#0078d4] text-white text-xs font-bold hover:bg-[#006cbd] transition"
            >
              <PenSquare className="w-3.5 h-3.5" />
              <span>Write Your First Post</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPosts.map((post) => {
            const vis = VISIBILITY_META[post.visibility] || VISIBILITY_META.public;
            const previewThumb =
              post.coverImage ||
              post.media.find((m) => m.type === "image")?.url ||
              null;
            const excerpt = plainTextFromHtml(post.content);

            return (
              <div
                key={post.id}
                className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {previewThumb ? (
                    <LoadingImage
                      src={previewThumb}
                      alt={post.title || "Post thumbnail"}
                      spinnerSize="sm"
                      wrapperClassName="w-16 h-16 sm:w-20 sm:h-20 rounded-xl shrink-0 border border-slate-200 dark:border-slate-700"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#f0f7fd] dark:bg-[#132838] border border-[#d6e9f8] dark:border-[#1e3a52] flex items-center justify-center text-[#0078d4] dark:text-[#04a4ec] shrink-0">
                      <BookOpen className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                          post.postKind === "organization"
                            ? "bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {post.postKind === "organization" ? "Organisation" : "Personal"}
                      </span>
                      {post.category && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                          {post.category}
                        </span>
                      )}
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        {vis.icon}
                        <span>{vis.label}</span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        · {formatRelativeTime(post.createdAt)}
                      </span>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-heading truncate">
                      {post.title || excerpt.slice(0, 72) || "Untitled Post"}
                    </h3>

                    {excerpt && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {excerpt}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                      <span className="inline-flex items-center space-x-1">
                        <Heart className="w-3.5 h-3.5" />
                        <span>{post.likes.length}</span>
                      </span>
                      <span className="inline-flex items-center space-x-1">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{post.comments.length}</span>
                      </span>
                      <span className="inline-flex items-center space-x-1">
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{post.sharesCount || 0}</span>
                      </span>
                      <span className="truncate">By {post.authorName}</span>
                    </div>
                  </div>
                </div>

                {/* Row Actions */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800">
                  <Link
                    to={`/journal/${post.id}`}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] hover:border-[#0078d4] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center space-x-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => handleCopyLink(post.id)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] hover:border-[#0078d4] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    {copiedId === post.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>

                  {isSuperAdmin && (
                    <>
                      <label
                        className={`px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] hover:border-[#0078d4] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center space-x-1.5 transition ${
                          updatingImagePostId === post.id
                            ? "opacity-60 pointer-events-none"
                            : "cursor-pointer"
                        }`}
                      >
                        {updatingImagePostId === post.id ? (
                          <Loader2 className="w-3.5 h-3.5 text-[#0078d4] animate-spin" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5 text-[#0078d4]" />
                        )}
                        <span>{previewThumb ? "Change Image" : "Add Image"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={updatingImagePostId === post.id}
                          onChange={(e) => void handleQuickImageUpload(post.id, e)}
                        />
                      </label>

                      {previewThumb && (
                        <button
                          type="button"
                          disabled={updatingImagePostId === post.id}
                          onClick={() => void handleQuickRemoveImages(post)}
                          className="px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer disabled:opacity-60"
                        >
                          <ImageOff className="w-3.5 h-3.5" />
                          <span>Remove Image</span>
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => navigate(`/journal/edit/${post.id}`)}
                    className="px-3.5 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDeletePost(post)}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center space-x-1.5 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeletePost && (
        <div className="fixed inset-0 z-[10000] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0f2231] border border-[#d6e9f8] dark:border-[#1e3a52] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start space-x-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white font-heading">
                  Delete Journal Post?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Are you sure you want to permanently delete{" "}
                  <strong className="text-slate-800 dark:text-slate-200">
                    &ldquo;{confirmDeletePost.title || "this post"}&rdquo;
                  </strong>
                  ? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePost(null)}
                disabled={Boolean(deletingId)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingId)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
              >
                {deletingId ? "Deleting..." : "Yes, Delete Post"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BlogManagePage;
