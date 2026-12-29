import React, { useState, useMemo } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";
import {
  ArrowLeft,
  Image as ImageIcon,
  Video as VideoIcon,
  Layers,
  FileText,
  Globe,
  Users,
  Building2,
  UserCheck,
  Lock,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Search,
  EyeOff,
  Check,
  Eye,
  PenLine,
  Columns2,
  Paperclip,
  Bookmark,
  Loader2,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useBlogContext } from "../../store/BlogContext";
import { usePollContext } from "../../store/PollContext";
import {
  BLOG_CATEGORIES,
  canUserManagePost,
  getUserAffiliatedOrgIds,
  plainTextFromHtml,
} from "../../lib/blogStore";
import { getBlogApprovalStatus, isSuperAdminUser } from "../../lib/approval";
import { isCloudinaryUrl, uploadToCloudinary } from "../../lib/upload";
import {
  EVENT_BANNER_SIZE_OPTIONS,
  getEventBannerClasses,
  normaliseEventBannerSize,
} from "../../lib/eventMeta";
import {
  BlogAttachmentItem,
  BlogMediaItem,
  BlogMediaLayout,
  BlogPost,
  BlogVisibility,
  EventBannerSize,
} from "../../types";
import { RichTextEditor } from "../components/blog/RichTextEditor";
import { BlogPostCard } from "../components/blog/BlogPostCard";

const VISIBILITY_OPTIONS: Array<{
  value: BlogVisibility;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    value: "public",
    label: "Public",
    description: "Anyone on Backpack or with the shared link can view",
    icon: <Globe className="w-4 h-4" />,
  },
  {
    value: "members",
    label: "Platform Members",
    description: "All signed-in students, instructors & organisations",
    icon: <Users className="w-4 h-4" />,
  },
  {
    value: "organization",
    label: "Organisation Only",
    description: "Only members & enrolled students of your organisation",
    icon: <Building2 className="w-4 h-4" />,
  },
  {
    value: "custom",
    label: "Selected People",
    description: "Choose specific people who can see this post",
    icon: <UserCheck className="w-4 h-4" />,
  },
  {
    value: "private",
    label: "Only Me",
    description: "Private draft visible only to you",
    icon: <Lock className="w-4 h-4" />,
  },
];

export const BlogEditorPage: React.FC = () => {
  const { postId } = useParams<{ postId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    organizations,
    courses,
    orgMembers,
    enrollmentRequests,
    allUsers,
  } = useAppContext();
  const { posts, createPost, updatePost } = useBlogContext();

  const { manageableOrgIds, manageableOrgs } = useMemo(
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

  const editingPost = useMemo(
    () => (postId ? posts.find((p) => p.id === postId) || null : null),
    [postId, posts],
  );

  const initialMediaParam = searchParams.get("media") as BlogMediaLayout | null;

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
          Sign in required
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Please sign in to create or edit a journal post.
        </p>
        <Link
          to={buildLoginRedirectUrl()}
          className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] text-white text-xs font-bold hover:bg-[#006cbd] transition"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (postId && editingPost && !canUserManagePost(editingPost, currentUser, manageableOrgIds)) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
          Permission Denied
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          You can only edit your own posts or organisation posts you manage.
        </p>
        <Link
          to="/journal"
          className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#0078d4] text-white text-xs font-bold hover:bg-[#006cbd] transition"
        >
          Back to Journal
        </Link>
      </div>
    );
  }

  return (
    <BlogEditorForm
      key={editingPost?.id || "new"}
      editingPost={editingPost}
      initialMediaParam={initialMediaParam}
      currentUser={currentUser}
      manageableOrgs={manageableOrgs}
      allUsers={allUsers}
      createPost={createPost}
      updatePost={updatePost}
      navigate={navigate}
    />
  );
};

interface BlogEditorFormProps {
  editingPost: BlogPost | null;
  initialMediaParam: BlogMediaLayout | null;
  currentUser: NonNullable<ReturnType<typeof useAuth>["currentUser"]>;
  manageableOrgs: ReturnType<typeof getUserAffiliatedOrgIds>["manageableOrgs"];
  allUsers: ReturnType<typeof useAppContext>["allUsers"];
  createPost: ReturnType<typeof useBlogContext>["createPost"];
  updatePost: ReturnType<typeof useBlogContext>["updatePost"];
  navigate: ReturnType<typeof useNavigate>;
}

const BlogEditorForm: React.FC<BlogEditorFormProps> = ({
  editingPost,
  initialMediaParam,
  currentUser,
  manageableOrgs,
  allUsers,
  createPost,
  updatePost,
  navigate,
}) => {
  const isSuperAdmin = isSuperAdminUser(currentUser);
  const canPostAsOrg =
    currentUser.role === "organization" || manageableOrgs.length > 0;
  const defaultOrg = manageableOrgs[0];

  const [viewMode, setViewMode] = useState<"write" | "split" | "preview">("split");
  const [postKind, setPostKind] = useState<"personal" | "organization">(
    editingPost?.postKind ||
      (currentUser.role === "organization" ? "organization" : "personal"),
  );
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    editingPost?.orgId || defaultOrg?.id || currentUser.orgId || currentUser.id || "",
  );
  const [title, setTitle] = useState(editingPost?.title || "");
  const [subtitle, setSubtitle] = useState(editingPost?.subtitle || "");
  const [coverImage, setCoverImage] = useState(editingPost?.coverImage || "");
  const [coverImageSize, setCoverImageSize] = useState<EventBannerSize>(
    normaliseEventBannerSize(editingPost?.coverImageSize),
  );
  const [isFeatured, setIsFeatured] = useState(Boolean(editingPost?.isFeatured));
  const [content, setContent] = useState(editingPost?.content || "");
  const [category, setCategory] = useState(editingPost?.category || "General");
  const [tagsInput, setTagsInput] = useState((editingPost?.tags || []).join(", "));
  const [mediaLayout, setMediaLayout] = useState<BlogMediaLayout>(
    editingPost?.mediaLayout || initialMediaParam || "none",
  );
  const [media, setMedia] = useState<BlogMediaItem[]>(editingPost?.media || []);
  const [mediaImageSize, setMediaImageSize] = useState<EventBannerSize>(
    normaliseEventBannerSize(editingPost?.media?.[0]?.displaySize),
  );
  const [mediaUrlInput, setMediaUrlInput] = useState("");
  const [mediaCaptionInput, setMediaCaptionInput] = useState("");
  const [attachments, setAttachments] = useState<BlogAttachmentItem[]>(
    editingPost?.attachments || [],
  );
  const { polls: platformPolls } = usePollContext();
  const [embeddedPollId, setEmbeddedPollId] = useState<string>(
    editingPost?.embeddedPollId || "",
  );
  const selectablePolls = useMemo(
    () =>
      platformPolls.filter(
        (p) =>
          p.authorId === currentUser.id ||
          (p.visibility === "public" && p.approvalStatus === "approved"),
      ),
    [platformPolls, currentUser.id],
  );

  const [visibility, setVisibility] = useState<BlogVisibility>(
    editingPost?.visibility || "public",
  );
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>(
    editingPost?.allowedUserIds || [],
  );
  const [excludedUserIds, setExcludedUserIds] = useState<string[]>(
    editingPost?.excludedUserIds || [],
  );
  const [showAudiencePicker, setShowAudiencePicker] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCoverUploading, setIsCoverUploading] = useState(false);
  const [uploadingItemIds, setUploadingItemIds] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasActiveUpload =
    isCoverUploading || Object.keys(uploadingItemIds).length > 0;
  const isManagedCoverUrl =
    coverImage.startsWith("blob:") ||
    coverImage.startsWith("data:") ||
    isCloudinaryUrl(coverImage);

  const otherUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers
      .filter((u) => u.id !== currentUser.id && !u.isDeleted)
      .filter(
        (u) =>
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [allUsers, currentUser, userSearch]);

  const activeOrg =
    manageableOrgs.find((o) => o.id === selectedOrgId) || defaultOrg;

  const parsedTags = tagsInput
    .split(",")
    .map((t) => t.trim().replace(/^#/, ""))
    .filter(Boolean);

  const resolvedLayout: BlogMediaLayout =
    media.length === 0
      ? "none"
      : mediaLayout === "none"
      ? media[0].type === "video"
        ? "video"
        : media.length > 1
        ? "slideshow"
        : "image"
      : mediaLayout;

  const previewPost: BlogPost = {
    id: editingPost?.id || "preview_draft",
    postKind,
    title: title.trim() || undefined,
    subtitle: subtitle.trim() || undefined,
    coverImage: coverImage.trim() || undefined,
    coverImageSize,
    isFeatured,
    content: content || "<p>Your post preview will appear here as you write...</p>",
    category,
    tags: parsedTags,
    authorId: currentUser.id,
    authorName:
      postKind === "organization" && activeOrg
        ? activeOrg.name
        : currentUser.name || currentUser.email || "Backpack Member",
    authorRole: currentUser.role,
    orgId:
      postKind === "organization" || visibility === "organization"
        ? activeOrg?.id || currentUser.orgId || currentUser.id
        : undefined,
    orgName:
      postKind === "organization" || visibility === "organization"
        ? activeOrg?.name
        : undefined,
    mediaLayout: resolvedLayout,
    media,
    attachments,
    embeddedPollId: embeddedPollId || undefined,
    visibility,
    allowedUserIds: visibility === "custom" ? allowedUserIds : [],
    excludedUserIds,
    likes: editingPost?.likes || [],
    comments: editingPost?.comments || [],
    sharesCount: editingPost?.sharesCount || 0,
    createdAt: editingPost?.createdAt || new Date().toISOString(),
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg("Cover image must be under 10MB.");
      return;
    }
    setErrorMsg(null);
    const localPreviewUrl = URL.createObjectURL(file);
    setCoverImage(localPreviewUrl);
    setIsCoverUploading(true);
    try {
      const uploaded = await uploadToCloudinary(file, "backpack-blog/covers");
      setCoverImage(uploaded.secureUrl);
    } catch {
      setCoverImage("");
      setErrorMsg("Could not upload cover image to Cloudinary. Please try again.");
    } finally {
      URL.revokeObjectURL(localPreviewUrl);
      setIsCoverUploading(false);
    }
  };

  const handleMediaFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    targetType: "image" | "video",
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setErrorMsg(null);

    if (files.length > 1 || media.length >= 1) {
      setMediaLayout("slideshow");
    }

    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) {
        setErrorMsg(
          `"${file.name}" exceeds 25MB. For larger videos, paste a YouTube, Vimeo, or MP4 URL.`,
        );
        continue;
      }
      const detectedType: "image" | "video" = file.type.startsWith("video/")
        ? "video"
        : targetType;
      const itemId = `med_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const localPreviewUrl = URL.createObjectURL(file);
      const optimisticItem: BlogMediaItem = {
        id: itemId,
        type: detectedType,
        url: localPreviewUrl,
        name: file.name,
        caption: "",
        displaySize: detectedType === "image" ? mediaImageSize : undefined,
      };

      setMedia((prev) =>
        mediaLayout === "slideshow" || files.length > 1 || prev.length > 0
          ? [...prev, optimisticItem]
          : [optimisticItem],
      );
      setUploadingItemIds((prev) => ({ ...prev, [itemId]: true }));

      void (async () => {
        try {
          const uploaded = await uploadToCloudinary(file, "backpack-blog/media");
          setMedia((prev) =>
            prev.map((m) =>
              m.id === itemId ? { ...m, url: uploaded.secureUrl } : m,
            ),
          );
        } catch {
          setMedia((prev) => prev.filter((m) => m.id !== itemId));
          setErrorMsg(`Failed to upload "${file.name}" to Cloudinary.`);
        } finally {
          URL.revokeObjectURL(localPreviewUrl);
          setUploadingItemIds((prev) => {
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
        }
      })();
    }
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;
    setErrorMsg(null);

    for (const file of files) {
      if (file.size > 15 * 1024 * 1024) {
        setErrorMsg(`"${file.name}" exceeds the 15MB attachment limit.`);
        continue;
      }
      const attId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const localPreviewUrl = URL.createObjectURL(file);
      setAttachments((prev) => [
        ...prev,
        {
          id: attId,
          name: file.name,
          url: localPreviewUrl,
          size: file.size,
          mimeType: file.type,
        },
      ]);
      setUploadingItemIds((prev) => ({ ...prev, [attId]: true }));

      void (async () => {
        try {
          const uploaded = await uploadToCloudinary(file, "backpack-blog/docs");
          setAttachments((prev) =>
            prev.map((a) =>
              a.id === attId ? { ...a, url: uploaded.secureUrl } : a,
            ),
          );
        } catch {
          setAttachments((prev) => prev.filter((a) => a.id !== attId));
          setErrorMsg(`Failed to upload "${file.name}" to Cloudinary.`);
        } finally {
          URL.revokeObjectURL(localPreviewUrl);
          setUploadingItemIds((prev) => {
            const next = { ...prev };
            delete next[attId];
            return next;
          });
        }
      })();
    }
  };

  const handleAddMediaUrl = () => {
    const cleanUrl = mediaUrlInput.trim();
    if (!cleanUrl) return;
    const itemType: "image" | "video" =
      mediaLayout === "video" ? "video" : "image";
    const item: BlogMediaItem = {
      id: `med_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: itemType,
      url: cleanUrl,
      caption: mediaCaptionInput.trim(),
      displaySize: itemType === "image" ? mediaImageSize : undefined,
    };
    setMedia((prev) =>
      mediaLayout === "slideshow" ? [...prev, item] : [item],
    );
    setMediaUrlInput("");
    setMediaCaptionInput("");
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= media.length) return;
    setMedia((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const toggleAllowedUser = (uid: string) => {
    setExcludedUserIds((prev) => prev.filter((id) => id !== uid));
    setAllowedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const toggleExcludedUser = (uid: string) => {
    setAllowedUserIds((prev) => prev.filter((id) => id !== uid));
    setExcludedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasActiveUpload) {
      setErrorMsg("Please wait for file uploads to finish before saving.");
      return;
    }
    const hasText = plainTextFromHtml(content).length > 0;
    if (!hasText && media.length === 0 && attachments.length === 0) {
      setErrorMsg("Please write your post content or attach media/documents.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const payload = {
        postKind,
        title: title.trim() || undefined,
        subtitle: subtitle.trim() || undefined,
        coverImage: coverImage.trim() || undefined,
        coverImageSize,
        isFeatured,
        content,
        category,
        tags: parsedTags,
        authorId: currentUser.id,
        authorName: previewPost.authorName,
        authorRole: currentUser.role,
        orgId: previewPost.orgId,
        orgName: previewPost.orgName,
        mediaLayout: resolvedLayout,
        media,
        attachments,
        embeddedPollId: embeddedPollId || undefined,
        visibility,
        allowedUserIds: visibility === "custom" ? allowedUserIds : [],
        excludedUserIds,
      };

      if (editingPost) {
        await updatePost(editingPost.id, payload);
        navigate(`/journal/${editingPost.id}`);
      } else {
        const created = await createPost(payload);
        navigate(`/journal/${created.id}`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save post.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handlePublish} className="space-y-6 pb-14">
      {/* Top Bar */}
      <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start sm:items-center space-x-3 min-w-0">
          <Link
            to="/journal"
            className="p-2 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#0078d4] transition shrink-0"
            title="Back to Journal"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white font-heading truncate">
              {editingPost ? "Edit Journal Post" : "Write a New Journal Post"}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Format your article, attach media or documents, and preview before publishing
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
          {/* Write / Split / Preview Switcher */}
          <div className="grid grid-cols-2 lg:inline-flex rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 p-1">
            {[
              { id: "write", label: "Write", icon: <PenLine className="w-3.5 h-3.5" /> },
              { id: "split", label: "Split", icon: <Columns2 className="w-3.5 h-3.5" />, desktopOnly: true },
              { id: "preview", label: "Preview", icon: <Eye className="w-3.5 h-3.5" /> },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id as "write" | "split" | "preview")}
                className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer ${
                  m.desktopOnly ? "hidden lg:flex" : "flex"
                } ${
                  viewMode === m.id
                    ? "bg-[#0078d4] text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || hasActiveUpload}
            className="px-5 py-2.5 sm:py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold transition shadow-xs cursor-pointer font-heading inline-flex items-center justify-center gap-2"
          >
            {(isSubmitting || hasActiveUpload) && (
              <Loader2 className="w-4 h-4 animate-spin" />
            )}
            <span>
              {hasActiveUpload
                ? "Uploading media..."
                : isSubmitting
                ? "Saving..."
                : editingPost
                ? isSuperAdmin
                  ? "Save Changes"
                  : "Resubmit for Approval"
                : isSuperAdmin
                ? "Publish Post"
                : "Submit for Approval"}
            </span>
          </button>
        </div>
      </div>

      {!isSuperAdmin && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 font-medium">
          {editingPost && getBlogApprovalStatus(editingPost) === "rejected"
            ? `This post was declined by Super Admin${editingPost.rejectionReason ? ` (${editingPost.rejectionReason})` : ""}. Saving your updates will submit it back for approval.`
            : "All journal posts are reviewed by a Super Admin before appearing in the public Backpack Journal."}
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-medium">
          {errorMsg}
        </div>
      )}

      {/* Main Editor + Live Preview Grid */}
      <div
        className={`grid grid-cols-1 gap-6 items-start ${
          viewMode === "split" ? "lg:grid-cols-12" : ""
        }`}
      >
        {/* Editor Column */}
        {viewMode !== "preview" && (
          <div
            className={`space-y-5 min-w-0 ${
              viewMode === "split" ? "lg:col-span-7" : "max-w-4xl mx-auto w-full"
            }`}
          >
            {/* Author / Organization Kind */}
            {canPostAsOrg && (
              <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-4 space-y-3">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading block">
                  Publishing Identity
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPostKind("personal")}
                    className={`px-3.5 py-2.5 rounded-xl text-left border text-xs transition cursor-pointer ${
                      postKind === "personal"
                        ? "bg-[#f0f7fd] dark:bg-[#132838] border-[#0078d4] text-slate-900 dark:text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <span className="font-bold block">Personal Journal Post</span>
                    <span className="text-[11px] opacity-80">
                      Publish as {currentUser.name}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPostKind("organization")}
                    className={`px-3.5 py-2.5 rounded-xl text-left border text-xs transition cursor-pointer ${
                      postKind === "organization"
                        ? "bg-[#f0f7fd] dark:bg-[#132838] border-[#0078d4] text-slate-900 dark:text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <span className="font-bold block">Organisation Journal Post</span>
                    <span className="text-[11px] opacity-80">
                      {activeOrg?.name || "Institution Journal"}
                    </span>
                  </button>
                </div>

                {postKind === "organization" && manageableOrgs.length > 1 && (
                  <select
                    value={selectedOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-[#0078d4]"
                  >
                    {manageableOrgs.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                )}

                <label className="flex items-center space-x-2 pt-1 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                    className="rounded border-slate-300 text-[#0078d4] focus:ring-[#0078d4]"
                  />
                  <Bookmark className="w-3.5 h-3.5 text-[#0078d4]" />
                  <span>Mark as Featured Article on Backpack Journal</span>
                </label>
              </div>
            )}

            {/* Headline, Subtitle, Cover Image & Rich Text */}
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Article Headline
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Write a compelling headline..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Topic / Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
                  >
                    {BLOG_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Subtitle / Summary (Optional)
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="A brief one-line summary for readers..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
                />
              </div>

              {/* Cover Banner Image */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Featured Cover Banner (Optional)
                </label>

                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Image Size
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {EVENT_BANNER_SIZE_OPTIONS.map((opt) => {
                      const selected = coverImageSize === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCoverImageSize(opt.value)}
                          className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
                            selected
                              ? "border-[#0078d4] bg-[#0078d4]/10 dark:bg-[#0078d4]/15"
                              : "border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] hover:border-slate-300 dark:hover:border-slate-600"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-xs font-bold ${
                                selected
                                  ? "text-[#0078d4] dark:text-[#04a4ec]"
                                  : "text-slate-800 dark:text-slate-100"
                              }`}
                            >
                              {opt.label}
                            </p>
                            <span
                              className={`text-[11px] font-semibold tabular-nums ${
                                selected
                                  ? "text-[#0078d4] dark:text-[#04a4ec]"
                                  : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {opt.dimensions}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {opt.hint}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className={`px-3 py-2 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5 transition ${
                      isCoverUploading ? "opacity-60 pointer-events-none" : "cursor-pointer"
                    }`}
                  >
                    {isCoverUploading ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#0078d4] animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#0078d4]" />
                    )}
                    <span>{isCoverUploading ? "Uploading..." : "Upload Cover Image"}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*"
                      disabled={isCoverUploading}
                      onChange={handleCoverUpload}
                    />
                  </label>
                  <input
                    type="url"
                    value={isManagedCoverUrl ? "" : coverImage}
                    onChange={(e) => setCoverImage(e.target.value)}
                    placeholder={
                      isManagedCoverUrl
                        ? "Cover image uploaded (paste external URL to replace)"
                        : "Or paste cover image URL..."
                    }
                    className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
                  />
                  {coverImage && !isCoverUploading && (
                    <button
                      type="button"
                      onClick={() => setCoverImage("")}
                      className="px-2.5 py-2 rounded-xl text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {coverImage &&
                  (() => {
                    const previewBanner = getEventBannerClasses(coverImageSize, "preview");
                    return (
                      <div
                        className={`relative w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 ${previewBanner.container}`}
                      >
                        <img
                          src={coverImage}
                          alt="Cover preview"
                          className={previewBanner.image}
                        />
                        {isCoverUploading && (
                          <div className="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5">
                            <Loader2 className="w-6 h-6 text-[#0078d4] animate-spin" />
                            <span className="text-[11px] font-semibold text-slate-700">
                              Uploading cover image...
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
              </div>

              {/* Rich Text Editor */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Article Body
                </label>
                <RichTextEditor value={content} onChange={setContent} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="e.g. Research, Computer Science, Study Guide"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#0078d4]"
                />
              </div>
            </div>

            {/* Media Studio + Document Attachments */}
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading">
                  Media Gallery (Image, Video, or Slideshow)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "none", label: "None", icon: <FileText className="w-3.5 h-3.5" /> },
                    { id: "image", label: "Image", icon: <ImageIcon className="w-3.5 h-3.5" /> },
                    { id: "video", label: "Video", icon: <VideoIcon className="w-3.5 h-3.5" /> },
                    { id: "slideshow", label: "Slideshow", icon: <Layers className="w-3.5 h-3.5" /> },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const nextLayout = opt.id as BlogMediaLayout;
                        setMediaLayout(nextLayout);
                        if (nextLayout === "none") setMedia([]);
                        else if (nextLayout === "image")
                          setMedia((prev) => prev.filter((m) => m.type === "image").slice(0, 1));
                        else if (nextLayout === "video")
                          setMedia((prev) => prev.filter((m) => m.type === "video").slice(0, 1));
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 border transition cursor-pointer ${
                        mediaLayout === opt.id
                          ? "bg-[#0078d4] text-white border-[#0078d4]"
                          : "bg-[#f8fafd] dark:bg-[#0a1824] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {mediaLayout !== "none" && (
                <div className="space-y-3">
                  {mediaLayout === "image" && (
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Image Size
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {EVENT_BANNER_SIZE_OPTIONS.map((opt) => {
                          const selected = mediaImageSize === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setMediaImageSize(opt.value);
                                setMedia((prev) =>
                                  prev.map((m) =>
                                    m.type === "image"
                                      ? { ...m, displaySize: opt.value }
                                      : m,
                                  ),
                                );
                              }}
                              className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
                                selected
                                  ? "border-[#0078d4] bg-[#0078d4]/10 dark:bg-[#0078d4]/15"
                                  : "border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] hover:border-slate-300 dark:hover:border-slate-600"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p
                                  className={`text-xs font-bold ${
                                    selected
                                      ? "text-[#0078d4] dark:text-[#04a4ec]"
                                      : "text-slate-800 dark:text-slate-100"
                                  }`}
                                >
                                  {opt.label}
                                </p>
                                <span
                                  className={`text-[11px] font-semibold tabular-nums ${
                                    selected
                                      ? "text-[#0078d4] dark:text-[#04a4ec]"
                                      : "text-slate-500 dark:text-slate-400"
                                  }`}
                                >
                                  {opt.dimensions}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {opt.hint}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-2 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5 cursor-pointer transition">
                      <Upload className="w-3.5 h-3.5 text-[#0078d4]" />
                      <span>
                        {mediaLayout === "slideshow"
                          ? "Upload Images / Videos (Multiple)"
                          : mediaLayout === "video"
                          ? "Upload Video(s)"
                          : "Upload Image(s)"}
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        accept={
                          mediaLayout === "slideshow"
                            ? "image/*,video/*"
                            : mediaLayout === "video"
                            ? "video/*,image/*"
                            : "image/*,video/*"
                        }
                        multiple
                        onChange={(e) =>
                          handleMediaFileUpload(
                            e,
                            mediaLayout === "video" ? "video" : "image",
                          )
                        }
                      />
                    </label>
                    <span className="text-[11px] text-slate-400">or paste a URL</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <input
                      type="url"
                      value={mediaUrlInput}
                      onChange={(e) => setMediaUrlInput(e.target.value)}
                      placeholder={
                        mediaLayout === "video"
                          ? "YouTube, Vimeo, or MP4 URL..."
                          : "Paste image URL..."
                      }
                      className="sm:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-[#0078d4]"
                    />
                    <input
                      type="text"
                      value={mediaCaptionInput}
                      onChange={(e) => setMediaCaptionInput(e.target.value)}
                      placeholder="Caption (optional)"
                      className="sm:col-span-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] px-2.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-[#0078d4]"
                    />
                    <button
                      type="button"
                      onClick={handleAddMediaUrl}
                      disabled={!mediaUrlInput.trim()}
                      className="px-3 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center space-x-1 cursor-pointer transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  {media.length > 0 && (
                    <div className="space-y-2">
                      {media.map((item, idx) => {
                        const isItemUploading = Boolean(uploadingItemIds[item.id]);
                        return (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 p-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700"
                        >
                          <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0">
                            {item.type === "image" ? (
                              <img
                                src={item.url}
                                alt={item.caption || "Preview"}
                                className="w-12 h-12 object-cover"
                              />
                            ) : (
                              <div className="w-12 h-12 bg-slate-900 text-white flex items-center justify-center">
                                <VideoIcon className="w-5 h-5" />
                              </div>
                            )}
                            {isItemUploading && (
                              <div className="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex items-center justify-center">
                                <Loader2 className="w-4 h-4 text-[#0078d4] animate-spin" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                              {mediaLayout === "slideshow" ? `Slide ${idx + 1}` : item.type.toUpperCase()}
                              {item.name ? ` · ${item.name}` : ""}
                            </span>
                            <input
                              type="text"
                              value={item.caption || ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMedia((prev) =>
                                  prev.map((m) =>
                                    m.id === item.id ? { ...m, caption: val } : m,
                                  ),
                                );
                              }}
                              placeholder="Add caption..."
                              className="w-full mt-0.5 text-xs bg-transparent border-b border-transparent focus:border-[#0078d4] text-slate-800 dark:text-slate-200 outline-none"
                            />
                          </div>
                          <div className="flex items-center space-x-1 shrink-0">
                            {mediaLayout === "slideshow" && media.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => moveSlide(idx, -1)}
                                  disabled={idx === 0}
                                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveSlide(idx, 1)}
                                  disabled={idx === media.length - 1}
                                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              disabled={isItemUploading}
                              onClick={() =>
                                setMedia((prev) => prev.filter((m) => m.id !== item.id))
                              }
                              className="p-1 text-slate-400 hover:text-rose-500 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Attach Downloadable Documents (PDF, DOCX, TXT, etc.) */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading">
                    Document Attachments
                  </span>
                  <label className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center space-x-1.5 cursor-pointer transition">
                    <Paperclip className="w-3.5 h-3.5 text-[#0078d4]" />
                    <span>Attach Document (PDF / DOCX / TXT)</span>
                    <input
                      type="file"
                      className="hidden"
                      multiple
                      accept=".pdf,.doc,.docx,.txt,.md,.ppt,.pptx,.csv"
                      onChange={handleAttachmentUpload}
                    />
                  </label>
                </div>

                {attachments.length > 0 && (
                  <div className="space-y-1.5">
                    {attachments.map((att) => {
                      const isAttUploading = Boolean(uploadingItemIds[att.id]);
                      return (
                      <div
                        key={att.id}
                        className="relative overflow-hidden flex items-center justify-between px-3 py-2 rounded-lg bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700 text-xs"
                      >
                        <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                          {att.name}
                        </span>
                        {isAttUploading ? (
                          <div className="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex items-center justify-center gap-1.5">
                            <Loader2 className="w-3.5 h-3.5 text-[#0078d4] animate-spin" />
                            <span className="text-[11px] font-semibold text-slate-700">
                              Uploading...
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                            }
                            className="text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Optional Embedded Interactive Poll */}
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading block">
                    Attach Interactive Poll (Optional)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Embed a live Backpack poll inside your journal article so readers can vote directly.
                  </span>
                </div>
                <Link
                  to="/polls/create"
                  className="text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec] hover:underline whitespace-nowrap shrink-0"
                >
                  + Create Poll
                </Link>
              </div>
              <select
                value={embeddedPollId}
                onChange={(e) => setEmbeddedPollId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="">No poll attached</option>
                {selectablePolls.map((poll) => (
                  <option key={poll.id} value={poll.id}>
                    {poll.question} ({poll.visibility})
                  </option>
                ))}
              </select>
            </div>

            {/* Audience & Visibility */}
            <div className="bg-white dark:bg-[#0f2231] rounded-2xl border border-[#d6e9f8] dark:border-[#1e3a52] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading block">
                    Who Can See This Post?
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Choose who sees it and who is excluded
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAudiencePicker((prev) => !prev)}
                  className="text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer"
                >
                  {showAudiencePicker
                    ? "Hide People Picker"
                    : `Manage People (${allowedUserIds.length + excludedUserIds.length})`}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                {VISIBILITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setVisibility(opt.value);
                      if (opt.value === "custom") setShowAudiencePicker(true);
                    }}
                    title={opt.description}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col space-y-1 ${
                      visibility === opt.value
                        ? "bg-[#f0f7fd] dark:bg-[#132838] border-[#0078d4] text-[#0078d4] dark:text-[#04a4ec]"
                        : "bg-[#f8fafd] dark:bg-[#0a1824] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {opt.icon}
                    <span className="text-[11px] font-bold leading-tight">
                      {opt.label}
                    </span>
                  </button>
                ))}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {VISIBILITY_OPTIONS.find((v) => v.value === visibility)?.description}
                {excludedUserIds.length > 0 && (
                  <span className="ml-1 text-rose-600 dark:text-rose-400 font-semibold">
                    · Hidden from {excludedUserIds.length}{" "}
                    {excludedUserIds.length === 1 ? "person" : "people"}
                  </span>
                )}
              </p>

              {showAudiencePicker && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search users by name, email, or role..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f8fafd] dark:bg-[#0a1824] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-[#0078d4]"
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                    {otherUsers.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3 text-center">
                        No matching users found.
                      </p>
                    ) : (
                      otherUsers.map((u) => {
                        const isAllowed = allowedUserIds.includes(u.id);
                        const isExcluded = excludedUserIds.includes(u.id);
                        return (
                          <div
                            key={u.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#0a1824] border border-slate-200 dark:border-slate-700/80 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-800 dark:text-slate-100 block truncate">
                                {u.name}
                              </span>
                              <span className="text-[10px] text-slate-400 capitalize">
                                {u.role.replace("_", " ")} · {u.email}
                              </span>
                            </div>
                            <div className="flex items-center space-x-1.5 shrink-0">
                              {visibility === "custom" && (
                                <button
                                  type="button"
                                  onClick={() => toggleAllowedUser(u.id)}
                                  className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center space-x-1 border cursor-pointer transition ${
                                    isAllowed
                                      ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
                                      : "border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white"
                                  }`}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{isAllowed ? "Allowed" : "Allow"}</span>
                                </button>
                              )}
                              {visibility !== "private" && (
                                <button
                                  type="button"
                                  onClick={() => toggleExcludedUser(u.id)}
                                  className={`px-2 py-1 rounded-md text-[11px] font-semibold flex items-center space-x-1 border cursor-pointer transition ${
                                    isExcluded
                                      ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700"
                                      : "border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600"
                                  }`}
                                >
                                  <EyeOff className="w-3 h-3" />
                                  <span>{isExcluded ? "Hidden" : "Hide"}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live Preview Column */}
        {viewMode !== "write" && (
          <div
            className={`space-y-3 min-w-0 ${
              viewMode === "split"
                ? "lg:col-span-5 lg:sticky lg:top-20"
                : "max-w-3xl mx-auto w-full"
            }`}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading flex items-center space-x-1.5">
                <Eye className="w-3.5 h-3.5 text-[#0078d4]" />
                <span>Live Post Preview</span>
              </span>
              <span className="text-[11px] text-slate-400">
                Updates as you write
              </span>
            </div>

            <BlogPostCard
              post={previewPost}
              currentUser={currentUser}
              canManage={false}
              isDetailView={true}
              isPreview={true}
            />
          </div>
        )}
      </div>
    </form>
  );
};

export default BlogEditorPage;
