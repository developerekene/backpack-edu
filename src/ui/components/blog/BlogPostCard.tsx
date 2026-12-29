import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Heart,
  MessageSquare,
  Share2,
  MoreHorizontal,
  Globe,
  Users,
  Building2,
  UserCheck,
  Lock,
  Pencil,
  Trash2,
  Link2,
  Check,
  Send,
  ExternalLink,
  Clock,
  FileText,
  Download,
  Bookmark,
  ImagePlus,
  ImageOff,
  Loader2,
} from "lucide-react";
import { BlogPost, User } from "../../../types";
import {
  estimateReadingTime,
  formatRelativeTime,
  getBlogVisitorId,
  sanitizeBlogHtml,
} from "../../../lib/blogStore";
import {
  getBlogApprovalStatus,
  isBlogApproved,
  isSuperAdminUser,
} from "../../../lib/approval";
import { uploadToCloudinary } from "../../../lib/upload";
import { BlogMediaViewer } from "./BlogMediaViewer";
import { PlatformPollCard } from "../polls/PlatformPollCard";
import { usePollContext } from "../../../store/PollContext";
import { LoadingImage } from "../LoadingImage";
import { EDITORIAL_AUTHORS } from "../../../data/editorialArticles";
import { normaliseEventBannerSize } from "../../../lib/eventMeta";

const EmbeddedJournalPoll: React.FC<{ pollId: string; isPreview?: boolean }> = ({
  pollId,
  isPreview,
}) => {
  const { polls } = usePollContext();
  const poll = polls.find((p) => p.id === pollId);
  if (!poll) return null;
  return (
    <div className="mt-4">
      <PlatformPollCard poll={poll} mode="embedded" previewOnly={isPreview} />
    </div>
  );
};

interface BlogPostCardProps {
  post: BlogPost;
  currentUser: User | null;
  canManage: boolean;
  isDetailView?: boolean;
  isPreview?: boolean;
  onEdit?: (post: BlogPost) => void;
  onDelete?: (postId: string) => void;
  onUpdatePost?: (postId: string, updates: Partial<BlogPost>) => Promise<void>;
  onToggleLike?: (postId: string) => void;
  onAddComment?: (postId: string, text: string) => Promise<void>;
  onDeleteComment?: (postId: string, commentId: string) => void;
  onShare?: (postId: string) => void;
}

const VISIBILITY_META: Record<
  BlogPost["visibility"],
  { label: string; icon: React.ReactNode }
> = {
  public: { label: "Public", icon: <Globe className="w-3 h-3" /> },
  members: { label: "Members", icon: <Users className="w-3 h-3" /> },
  organization: { label: "Org Only", icon: <Building2 className="w-3 h-3" /> },
  custom: { label: "Selected", icon: <UserCheck className="w-3 h-3" /> },
  private: { label: "Only Me", icon: <Lock className="w-3 h-3" /> },
};

export const BlogPostCard: React.FC<BlogPostCardProps> = ({
  post,
  currentUser,
  canManage,
  isDetailView = false,
  isPreview = false,
  onEdit,
  onDelete,
  onUpdatePost,
  onToggleLike,
  onAddComment,
  onDeleteComment,
  onShare,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(isDetailView);
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isUpdatingImage, setIsUpdatingImage] = useState(false);
  const [imageActionError, setImageActionError] = useState<string | null>(null);
  const adminImageInputRef = React.useRef<HTMLInputElement | null>(null);

  const isSuperAdmin = !isPreview && isSuperAdminUser(currentUser);
  const canSuperAdminEditImages = Boolean(isSuperAdmin && onUpdatePost);
  const hasGalleryImages = (post.media || []).some((m) => m.type === "image");

  const handleAdminImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUpdatePost) return;
    if (file.size > 10 * 1024 * 1024) {
      setImageActionError("Image must be under 10MB.");
      return;
    }
    setImageActionError(null);
    setIsUpdatingImage(true);
    try {
      const uploaded = await uploadToCloudinary(file, "backpack-blog/covers");
      await onUpdatePost(post.id, { coverImage: uploaded.secureUrl });
    } catch {
      setImageActionError("Could not upload image. Please try again.");
    } finally {
      setIsUpdatingImage(false);
    }
  };

  const handleAdminRemoveCoverImage = async () => {
    if (!onUpdatePost || isUpdatingImage) return;
    setImageActionError(null);
    setIsUpdatingImage(true);
    try {
      await onUpdatePost(post.id, { coverImage: "" });
    } finally {
      setIsUpdatingImage(false);
    }
  };

  const handleAdminRemoveAllImages = async () => {
    if (!onUpdatePost || isUpdatingImage) return;
    setImageActionError(null);
    setIsUpdatingImage(true);
    try {
      const remainingMedia = (post.media || []).filter((m) => m.type !== "image");
      await onUpdatePost(post.id, {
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
      setIsUpdatingImage(false);
    }
  };

  const activeVisitorId = currentUser?.id || getBlogVisitorId();
  const isLiked = Boolean(activeVisitorId && post.likes.includes(activeVisitorId));
  const visMeta = VISIBILITY_META[post.visibility] || VISIBILITY_META.public;
  const readingTime = estimateReadingTime(post.content);
  const safeHtml = sanitizeBlogHtml(post.content);
  const editorialAuthor = EDITORIAL_AUTHORS[post.authorName];

  const postShareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/journal/${post.id}`
      : `/journal/${post.id}`;

  const handleCopyShareLink = async () => {
    if (isPreview) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(postShareUrl);
        copied = true;
      }
    } catch {
      /* fallback below */
    }
    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = postShareUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        /* ignore */
      }
    }
    if (copied) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    }
    onShare?.(post.id);
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview || !currentUser || !commentText.trim() || submittingComment || !onAddComment) return;
    setSubmittingComment(true);
    try {
      await onAddComment(post.id, commentText);
      setCommentText("");
      setCommentsOpen(true);
    } finally {
      setSubmittingComment(false);
    }
  };

  return (
    <article className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] shadow-xs overflow-hidden transition-colors">
      {canSuperAdminEditImages && (
        <input
          ref={adminImageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleAdminImageUpload}
        />
      )}

      {/* Optional Featured Cover Image */}
      {post.coverImage &&
        (() => {
          const resolvedCoverSize = normaliseEventBannerSize(post.coverImageSize);
          const isFullPoster = resolvedCoverSize === "full";
          return (
            <div
              className={`relative w-full overflow-hidden border-b border-slate-200 dark:border-slate-800 ${
                isFullPoster
                  ? `bg-slate-900 flex items-center justify-center ${isDetailView ? "max-h-[36rem]" : "max-h-96"}`
                  : "aspect-[1200/630] max-h-[340px] bg-slate-100 dark:bg-slate-950"
              }`}
            >
              <LoadingImage
                src={post.coverImage}
                alt={post.title || "Featured cover"}
                wrapperClassName={isFullPoster ? "w-full flex items-center justify-center" : "w-full h-full"}
                className={
                  isFullPoster
                    ? `w-full ${isDetailView ? "max-h-[36rem]" : "max-h-96"} object-contain`
                    : "w-full h-full object-cover"
                }
              />
              {post.isFeatured && (
                <span className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-xs text-white text-[10px] font-bold uppercase tracking-wider flex items-center space-x-1">
                  <Bookmark className="w-3 h-3 text-[#04a4ec]" />
                  <span>Featured</span>
                </span>
              )}
              {canSuperAdminEditImages && (
                <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isUpdatingImage}
                    onClick={() => adminImageInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-950 text-white text-[11px] font-semibold backdrop-blur-xs inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                    title="Replace cover image"
                  >
                    {isUpdatingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="w-3.5 h-3.5 text-[#04a4ec]" />
                    )}
                    <span>{isUpdatingImage ? "Saving..." : "Change Image"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isUpdatingImage}
                    onClick={handleAdminRemoveCoverImage}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white text-[11px] font-semibold backdrop-blur-xs inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                    title="Remove cover image"
                  >
                    <ImageOff className="w-3.5 h-3.5" />
                    <span>Remove Image</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}

      {/* Author & Meta Header */}
      <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-start space-x-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
              post.postKind === "organization"
                ? "bg-[#0078d4] text-white"
                : post.authorRole === "instructor"
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
            }`}
          >
            {post.postKind === "organization" ? (
              <Building2 className="w-4 h-4" />
            ) : (
              (post.authorName || "B").charAt(0).toUpperCase()
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-sm text-slate-900 dark:text-white font-heading truncate">
                {post.authorName}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${
                  post.postKind === "organization"
                    ? "bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec]"
                    : post.authorRole === "instructor"
                    ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {editorialAuthor
                  ? editorialAuthor.isEditor
                    ? "Editor"
                    : "Editorial Author"
                  : post.postKind === "organization"
                  ? "Organisation"
                  : post.authorRole.replace("_", " ")}
              </span>
              {editorialAuthor && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-body">
                  · {editorialAuthor.role}
                </span>
              )}
              {post.category && (
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                  {post.category}
                </span>
              )}
              {post.isFeatured && !post.coverImage && (
                <span className="px-2 py-0.5 rounded-md bg-[#f0f7fd] dark:bg-[#132838] text-[#0078d4] dark:text-[#04a4ec] text-[10px] font-semibold">
                  Featured
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isPreview ? (
                <span>Just now</span>
              ) : (
                <Link
                  to={`/journal/${post.id}`}
                  className="hover:underline hover:text-[#0078d4] dark:hover:text-[#04a4ec]"
                >
                  {formatRelativeTime(post.createdAt)}
                </Link>
              )}
              <span>·</span>
              <span className="inline-flex items-center space-x-1">
                <Clock className="w-3 h-3" />
                <span>{readingTime}</span>
              </span>
              <span>·</span>
              <span className="inline-flex items-center space-x-1" title="Audience visibility">
                {visMeta.icon}
                <span>{visMeta.label}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Actions Menu */}
        {!isPreview && (
          <div className="flex items-center gap-1.5 shrink-0">
            {canSuperAdminEditImages && !post.coverImage && (
              <button
                type="button"
                disabled={isUpdatingImage}
                onClick={() => adminImageInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] hover:border-[#0078d4] text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                title="Add cover image to journal post"
              >
                {isUpdatingImage ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#0078d4] animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5 text-[#0078d4]" />
                )}
                <span>{isUpdatingImage ? "Uploading..." : "Add Image"}</span>
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                aria-label="Post options"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-1 w-48 bg-white dark:bg-[#132838] border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-20 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      handleCopyShareLink();
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center space-x-2 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-[#0078d4]" />
                    <span>Copy post link</span>
                  </button>

                  {!isDetailView && (
                    <Link
                      to={`/journal/${post.id}`}
                      onClick={() => setMenuOpen(false)}
                      className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center space-x-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      <span>Open full article</span>
                    </Link>
                  )}

                  {canSuperAdminEditImages && (
                    <>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-700/70" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          adminImageInputRef.current?.click();
                        }}
                        className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center space-x-2 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#0078d4]" />
                        <span>{post.coverImage ? "Replace cover image" : "Add cover image"}</span>
                      </button>
                      {(post.coverImage || hasGalleryImages) && (
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            if (hasGalleryImages) {
                              void handleAdminRemoveAllImages();
                            } else {
                              void handleAdminRemoveCoverImage();
                            }
                          }}
                          className="w-full px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center space-x-2 cursor-pointer"
                        >
                          <ImageOff className="w-3.5 h-3.5" />
                          <span>
                            {hasGalleryImages ? "Remove all images" : "Remove cover image"}
                          </span>
                        </button>
                      )}
                    </>
                  )}

                  {canManage && onEdit && onDelete && (
                    <>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-700/70" />
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onEdit(post);
                        }}
                        className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center space-x-2 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-slate-500" />
                        <span>Edit post</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onDelete(post.id);
                        }}
                        className="w-full px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center space-x-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete post</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {imageActionError && (
        <div className="mx-5 mb-3 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300">
          {imageActionError}
        </div>
      )}

      {/* Body */}
      <div className="px-5 pb-4">
        {!isPreview && !isBlogApproved(post) && (
          <div
            className={`mb-3 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
              getBlogApprovalStatus(post) === "rejected"
                ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300"
                : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300"
            }`}
          >
            {getBlogApprovalStatus(post) === "rejected" ? (
              <span>
                Declined by Super Admin
                {post.rejectionReason ? `: ${post.rejectionReason}` : ". Edit and resubmit to request review."}
              </span>
            ) : (
              <span>
                Pending Super Admin Approval: visible only to you until reviewed and published.
              </span>
            )}
          </div>
        )}
        {post.title && (
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white font-heading mb-1 leading-snug">
            {isDetailView || isPreview ? (
              post.title
            ) : (
              <Link
                to={`/journal/${post.id}`}
                className="hover:text-[#0078d4] dark:hover:text-[#04a4ec] transition-colors"
              >
                {post.title}
              </Link>
            )}
          </h3>
        )}

        {post.subtitle && (
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body mb-3 leading-relaxed">
            {post.subtitle}
          </p>
        )}

        {safeHtml && (
          <div
            className="text-sm text-slate-700 dark:text-slate-200 font-body leading-relaxed
              [&_h2]:text-lg [&_h2]:font-bold [&_h2]:font-heading [&_h2]:text-slate-900 dark:[&_h2]:text-white [&_h2]:mt-4 [&_h2]:mb-2
              [&_h3]:text-base [&_h3]:font-bold [&_h3]:font-heading [&_h3]:text-slate-900 dark:[&_h3]:text-white [&_h3]:mt-3 [&_h3]:mb-1.5
              [&_p]:mb-2.5 last:[&_p]:mb-0
              [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2.5 [&_ul]:space-y-1
              [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2.5 [&_ol]:space-y-1
              [&_blockquote]:border-l-4 [&_blockquote]:border-[#0078d4] [&_blockquote]:pl-4 [&_blockquote]:py-1 [&_blockquote]:my-3 [&_blockquote]:italic [&_blockquote]:text-slate-600 dark:[&_blockquote]:text-slate-300
              [&_a]:text-[#0078d4] dark:[&_a]:text-[#04a4ec] [&_a]:underline"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        )}

        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="text-[11px] font-medium text-[#0078d4] dark:text-[#04a4ec] bg-[#f0f7fd] dark:bg-[#132838] px-2 py-0.5 rounded-md"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Media (Image, Video, or Slideshow) */}
        <BlogMediaViewer layout={post.mediaLayout} media={post.media} />

        {/* Downloadable Document Attachments */}
        {post.attachments && post.attachments.length > 0 && (
          <div className="mt-3 space-y-2">
            {post.attachments.map((att) => (
              <a
                key={att.id}
                href={att.url}
                download={att.name}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700/80 hover:border-[#0078d4] transition group"
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#e2f0fb] dark:bg-[#1a384f] text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 block truncate group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec]">
                      {att.name}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Attached document
                      {att.size ? ` · ${Math.max(1, Math.round(att.size / 1024))} KB` : ""}
                    </span>
                  </div>
                </div>
                <Download className="w-4 h-4 text-slate-400 group-hover:text-[#0078d4] shrink-0" />
              </a>
            ))}
          </div>
        )}

        {/* Embedded Interactive Poll */}
        {post.embeddedPollId && <EmbeddedJournalPoll pollId={post.embeddedPollId} isPreview={isPreview} />}

        {isDetailView && (
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-700/70">
            <div className="rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-[#d6e9f8] dark:border-[#1e3a52] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900 dark:text-white font-heading">
                  Written by {post.authorName}
                  {editorialAuthor ? ` · ${editorialAuthor.role}` : ""}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Published{" "}
                  {new Date(post.createdAt).toLocaleDateString(undefined, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                  {post.updatedAt && post.updatedAt !== post.createdAt
                    ? ` · Updated ${new Date(post.updatedAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}`
                    : ""}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-body">
                {editorialAuthor
                  ? editorialAuthor.bio
                  : `Published by ${post.authorName}${post.orgName ? ` (${post.orgName})` : ""} on the Backpack Academic Journal.`}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-semibold">
                <Link
                  to="/about-us#team"
                  className="text-[#0078d4] dark:text-[#04a4ec] hover:underline"
                >
                  Meet our Editorial &amp; Engineering Team →
                </Link>
                <Link
                  to="/contact"
                  className="text-slate-500 dark:text-slate-400 hover:text-[#0078d4] dark:hover:text-[#04a4ec] hover:underline"
                >
                  Report a correction
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Counts Summary */}
      {!isPreview && (post.likes.length > 0 || post.comments.length > 0 || post.sharesCount > 0) && (
        <div className="px-5 py-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            {post.likes.length > 0
              ? `${post.likes.length} ${post.likes.length === 1 ? "like" : "likes"}`
              : ""}
          </span>
          <div className="flex items-center space-x-3">
            {post.comments.length > 0 && (
              <button
                type="button"
                onClick={() => setCommentsOpen((prev) => !prev)}
                className="hover:underline cursor-pointer"
              >
                {post.comments.length}{" "}
                {post.comments.length === 1 ? "comment" : "comments"}
              </button>
            )}
            {post.sharesCount > 0 && (
              <span>
                {post.sharesCount}{" "}
                {post.sharesCount === 1 ? "share" : "shares"}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Action Bar — Like, Comment, Share available to everyone; commenting prompts login for guests */}
      <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => !isPreview && onToggleLike?.(post.id)}
          disabled={isPreview}
          title="Like post"
          className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer disabled:opacity-60 ${
            isLiked
              ? "text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-950/20"
              : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
          }`}
        >
          <Heart className={`w-4 h-4 ${isLiked ? "fill-current" : ""}`} />
          <span>{isLiked ? "Liked" : "Like"}</span>
        </button>

        <button
          type="button"
          onClick={() => !isPreview && setCommentsOpen((prev) => !prev)}
          disabled={isPreview}
          className="py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center justify-center space-x-1.5 transition cursor-pointer disabled:opacity-60"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Comment</span>
        </button>

        <button
          type="button"
          onClick={handleCopyShareLink}
          disabled={isPreview}
          className="py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center justify-center space-x-1.5 transition cursor-pointer disabled:opacity-60"
        >
          {copiedLink ? (
            <>
              <Check className="w-4 h-4 text-emerald-500" />
              <span className="text-emerald-600 dark:text-emerald-400">
                Link Copied
              </span>
            </>
          ) : (
            <>
              <Share2 className="w-4 h-4" />
              <span>Share</span>
            </>
          )}
        </button>
      </div>

      {/* Comments Section */}
      {!isPreview && commentsOpen && (() => {
        const redirectTarget = encodeURIComponent(`/journal/${post.id}`);
        const loginUrl = `/login?redirect=${redirectTarget}`;
        const signupUrl = `/signup?redirect=${redirectTarget}`;

        const renderCommentItem = (cmt: BlogPost["comments"][number], blurred = false) => {
          const canDeleteCmt =
            !blurred &&
            (canManage || (currentUser?.id && cmt.authorId === currentUser.id));
          return (
            <div
              key={cmt.id}
              className={`flex items-start justify-between gap-2 p-3 rounded-xl bg-white dark:bg-[#0f2231] border border-slate-200/80 dark:border-slate-800 ${
                blurred ? "blur-[5px] select-none pointer-events-none opacity-70" : ""
              }`}
              aria-hidden={blurred || undefined}
            >
              <div className="min-w-0">
                <div className="flex items-center space-x-1.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {cmt.authorName}
                  </span>
                  <span className="text-[10px] text-slate-400 capitalize">
                    {cmt.authorRole.replace("_", " ")}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    · {formatRelativeTime(cmt.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">
                  {cmt.text}
                </p>
              </div>
              {canDeleteCmt && onDeleteComment && (
                <button
                  type="button"
                  onClick={() => onDeleteComment(post.id, cmt.id)}
                  className="p-1 text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                  title="Delete comment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        };

        return (
          <div className="px-5 py-4 bg-[#f8fafd] dark:bg-[#0b1926] border-t border-slate-200 dark:border-slate-800 space-y-3">
            {currentUser ? (
              <>
                <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Write a comment..."
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f2231] px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
                  />
                  <button
                    type="submit"
                    disabled={!commentText.trim() || submittingComment}
                    className="px-3.5 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-40 text-white text-xs font-bold flex items-center space-x-1 cursor-pointer transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Post</span>
                  </button>
                </form>

                {post.comments.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No comments yet. Start the conversation.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {post.comments.map((cmt) => renderCommentItem(cmt))}
                  </div>
                )}
              </>
            ) : post.comments.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f2231] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start space-x-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Comments are locked
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Sign in or create an account to comment on this post.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={loginUrl}
                    className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition"
                  >
                    Sign In
                  </Link>
                  <Link
                    to={signupUrl}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-slate-700 dark:text-slate-200 text-xs font-semibold transition"
                  >
                    Create Account
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {renderCommentItem(post.comments[0], false)}

                {post.comments.length > 1 ? (
                  <div className="relative rounded-xl overflow-hidden">
                    <div className="space-y-2.5">
                      {post.comments.slice(1).map((cmt) => renderCommentItem(cmt, true))}
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center p-3 bg-white/60 dark:bg-[#0b1926]/65 backdrop-blur-[1px]">
                      <div className="rounded-xl bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-slate-700 shadow-lg px-4 py-3 text-center max-w-sm space-y-2">
                        <div className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]">
                          <Lock className="w-4 h-4" />
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          Sign in to read {post.comments.length - 1} more{" "}
                          {post.comments.length - 1 === 1 ? "comment" : "comments"} &amp; reply
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          <Link
                            to={loginUrl}
                            className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition"
                          >
                            Sign In
                          </Link>
                          <Link
                            to={signupUrl}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-slate-700 dark:text-slate-200 text-xs font-semibold transition"
                          >
                            Create Account
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0f2231] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center space-x-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#0078d4]" />
                      <span>Sign in or create an account to add a comment.</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <Link
                        to={loginUrl}
                        className="px-2.5 py-1 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] text-white text-[11px] font-bold transition"
                      >
                        Sign In
                      </Link>
                      <Link
                        to={signupUrl}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition"
                      >
                        Create Account
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </article>
  );
};
