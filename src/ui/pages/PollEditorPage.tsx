import React, { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import {
  PlatformPoll,
  PollFormat,
  PollOption,
  PollResultVisibility,
  PollVisibility,
} from "../../types";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import { usePollContext } from "../../store/PollContext";
import { getUserAffiliatedOrgIds } from "../../lib/blogStore";
import { isSuperAdminUser } from "../../lib/approval";
import { isEventOrganizer } from "../../lib/eventEligibility";
import {
  POLL_CATEGORIES,
  POLL_FORMAT_META,
  canUserManagePoll,
  getDefaultOptionsForFormat,
} from "../../lib/pollStore";
import { uploadFile } from "../../lib/upload";
import { PlatformPollCard } from "../components/polls/PlatformPollCard";

const DURATION_PRESETS = [
  { id: "none", label: "No automatic close", hours: 0 },
  { id: "4h", label: "4 hours", hours: 4 },
  { id: "24h", label: "24 hours", hours: 24 },
  { id: "3d", label: "3 days", hours: 72 },
  { id: "7d", label: "7 days", hours: 168 },
  { id: "custom", label: "Custom date & time", hours: -1 },
] as const;

const PollEditorPage: React.FC = () => {
  const { pollId } = useParams<{ pollId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { organizations, courses, orgMembers, enrollmentRequests } =
    useAppContext();
  const { events } = useEventContext();
  const { polls, createPoll, updatePoll } = usePollContext();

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

  const editingPoll = useMemo(
    () => (pollId ? polls.find((p) => p.id === pollId) || null : null),
    [pollId, polls],
  );

  const canEditExisting = editingPoll
    ? canUserManagePoll(editingPoll, currentUser, manageableOrgIds)
    : true;

  const manageableCourses = useMemo(() => {
    if (!currentUser) return [];
    return courses.filter(
      (c) =>
        isSuperAdminUser(currentUser) ||
        c.instructorId === currentUser.id ||
        c.createdBy === currentUser.id ||
        c.instructors?.includes(currentUser.id) ||
        (c.orgId && manageableOrgIds.has(c.orgId)),
    );
  }, [courses, currentUser, manageableOrgIds]);

  const manageableEvents = useMemo(() => {
    if (!currentUser) return [];
    return events.filter(
      (ev) =>
        isSuperAdminUser(currentUser) ||
        isEventOrganizer(ev, currentUser, organizations) ||
        (ev.orgId && manageableOrgIds.has(ev.orgId)),
    );
  }, [events, currentUser, organizations, manageableOrgIds]);

  const initialCourseId =
    editingPoll?.courseId || searchParams.get("courseId") || "";
  const initialEventId =
    editingPoll?.eventId || searchParams.get("eventId") || "";

  const defaultVisibility: PollVisibility =
    editingPoll?.visibility ||
    (initialCourseId ? "course" : initialEventId ? "event" : "public");

  const [postKind, setPostKind] = useState<"personal" | "organization">(
    editingPoll?.postKind ||
      (currentUser?.role === "organization" && manageableOrgs.length > 0
        ? "organization"
        : "personal"),
  );
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    editingPoll?.orgId || manageableOrgs[0]?.id || "",
  );
  const [question, setQuestion] = useState(editingPoll?.question || "");
  const [description, setDescription] = useState(editingPoll?.description || "");
  const [format, setFormat] = useState<PollFormat>(
    editingPoll?.format || "single_choice",
  );
  const [options, setOptions] = useState<PollOption[]>(
    editingPoll?.options || getDefaultOptionsForFormat("single_choice"),
  );
  const [maxSelections, setMaxSelections] = useState<number>(
    editingPoll?.maxSelections || 2,
  );
  const [category, setCategory] = useState<string>(
    editingPoll?.category || "General",
  );
  const [visibility, setVisibility] =
    useState<PollVisibility>(defaultVisibility);
  const [courseId, setCourseId] = useState<string>(initialCourseId);
  const [eventId, setEventId] = useState<string>(initialEventId);
  const [resultVisibility, setResultVisibility] =
    useState<PollResultVisibility>(
      editingPoll?.resultVisibility || "after_vote",
    );
  const [requireSignIn, setRequireSignIn] = useState<boolean>(
    editingPoll?.requireSignIn ?? defaultVisibility !== "public",
  );
  const [isAnonymous, setIsAnonymous] = useState<boolean>(
    editingPoll?.isAnonymous ?? true,
  );
  const [allowVoteChange, setAllowVoteChange] = useState<boolean>(
    editingPoll?.allowVoteChange ?? true,
  );
  const [durationPreset, setDurationPreset] = useState<string>(
    editingPoll?.closesAt ? "custom" : "7d",
  );
  const [customCloseAt, setCustomCloseAt] = useState<string>(
    editingPoll?.closesAt
      ? new Date(editingPoll.closesAt).toISOString().slice(0, 16)
      : "",
  );
  const [uploadingOptionIdx, setUploadingOptionIdx] = useState<number | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewBaseMs] = useState<number>(() => Date.now());

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
          Please sign in to create or edit a poll.
        </p>
        <Link
          to="/login"
          className="px-4 py-2 rounded-lg bg-[#0078d4] text-white text-xs font-semibold"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (pollId && (!editingPoll || !canEditExisting)) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center">
        <h1 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
          Cannot edit this poll
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
          The poll was not found or you do not have permission to edit it.
        </p>
        <Link
          to="/polls"
          className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          Back to Polls
        </Link>
      </div>
    );
  }

  const votesLocked = Boolean(editingPoll && editingPoll.totalVotes > 0);

  const handleFormatChange = (nextFormat: PollFormat) => {
    if (votesLocked) return;
    setFormat(nextFormat);
    if (nextFormat === "yes_no" || nextFormat === "rating") {
      setOptions(getDefaultOptionsForFormat(nextFormat));
    } else if (format === "yes_no" || format === "rating") {
      setOptions(getDefaultOptionsForFormat(nextFormat));
    }
  };

  const handleAddOption = () => {
    if (options.length >= 10 || votesLocked) return;
    setOptions((prev) => [
      ...prev,
      {
        id: `opt_${Date.now().toString(36)}_${prev.length + 1}`,
        label: "",
        voteCount: 0,
      },
    ]);
  };

  const handleOptionChange = (index: number, label: string) => {
    setOptions((prev) =>
      prev.map((opt, idx) => (idx === index ? { ...opt, label } : opt)),
    );
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2 || votesLocked) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleOptionImageUpload = async (
    index: number,
    file: File | undefined,
  ) => {
    if (!file) return;
    setUploadingOptionIdx(index);
    setErrorMsg(null);
    try {
      const url = await uploadFile(file);
      setOptions((prev) =>
        prev.map((opt, idx) =>
          idx === index ? { ...opt, imageUrl: url } : opt,
        ),
      );
    } catch {
      setErrorMsg("Could not upload option image. Please try another file.");
    } finally {
      setUploadingOptionIdx(null);
    }
  };

  const computeClosesAt = (baseMs: number): string | undefined => {
    if (durationPreset === "none") return undefined;
    if (durationPreset === "custom") {
      if (!customCloseAt) return undefined;
      const d = new Date(customCloseAt);
      return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
    }
    const preset = DURATION_PRESETS.find((p) => p.id === durationPreset);
    if (!preset || preset.hours <= 0) return undefined;
    return new Date(baseMs + preset.hours * 3_600_000).toISOString();
  };

  const selectedOrg = manageableOrgs.find((o) => o.id === selectedOrgId);
  const selectedCourse = manageableCourses.find((c) => c.id === courseId);
  const selectedEvent = manageableEvents.find((ev) => ev.id === eventId);

  const previewPoll: PlatformPoll = {
    id: editingPoll?.id || "preview_poll",
    postKind,
    question: question.trim() || "Your poll question will appear here",
    description: description.trim() || undefined,
    format,
    options: options.map((o, idx) => ({
      ...o,
      label: o.label.trim() || `Option ${idx + 1}`,
    })),
    maxSelections:
      format === "multiple_choice"
        ? Math.min(options.length, Math.max(2, maxSelections))
        : undefined,
    category,
    authorId: currentUser.id,
    authorName: currentUser.name,
    authorRole: currentUser.role,
    orgId: postKind === "organization" ? selectedOrg?.id : undefined,
    orgName: postKind === "organization" ? selectedOrg?.name : undefined,
    courseId: visibility === "course" ? selectedCourse?.id : undefined,
    courseTitle: visibility === "course" ? selectedCourse?.title : undefined,
    eventId: visibility === "event" ? selectedEvent?.id : undefined,
    eventTitle: visibility === "event" ? selectedEvent?.title : undefined,
    visibility,
    resultVisibility,
    requireSignIn,
    isAnonymous,
    allowVoteChange,
    closesAt: computeClosesAt(previewBaseMs),
    totalVotes: editingPoll?.totalVotes || 0,
    sharesCount: editingPoll?.sharesCount || 0,
    approvalStatus:
      visibility === "public" && !isSuperAdminUser(currentUser)
        ? "pending"
        : "approved",
    createdAt: editingPoll?.createdAt || new Date(previewBaseMs).toISOString(),
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!question.trim()) {
      setErrorMsg("Please enter your poll question.");
      return;
    }

    const cleanedOptions = options
      .map((o) => ({ ...o, label: o.label.trim() }))
      .filter((o) => o.label.length > 0);

    if (cleanedOptions.length < 2) {
      setErrorMsg("Please provide at least two non-empty options.");
      return;
    }

    if (visibility === "organization" && !selectedOrg) {
      setErrorMsg("Select an organisation for an organisation-only poll.");
      return;
    }
    if (visibility === "course" && !selectedCourse) {
      setErrorMsg("Select a course/classroom for a classroom poll.");
      return;
    }
    if (visibility === "event" && !selectedEvent) {
      setErrorMsg("Select an event for an event poll.");
      return;
    }

    const closesAt = computeClosesAt(Date.now());
    setSubmitting(true);
    try {
      if (editingPoll) {
        await updatePoll(editingPoll.id, {
          postKind,
          question: question.trim(),
          description: description.trim() || undefined,
          format: votesLocked ? editingPoll.format : format,
          options: votesLocked ? editingPoll.options : cleanedOptions,
          maxSelections:
            format === "multiple_choice"
              ? Math.min(cleanedOptions.length, Math.max(2, maxSelections))
              : undefined,
          category,
          orgId: postKind === "organization" ? selectedOrg?.id : undefined,
          orgName: postKind === "organization" ? selectedOrg?.name : undefined,
          courseId: visibility === "course" ? selectedCourse?.id : undefined,
          courseTitle:
            visibility === "course" ? selectedCourse?.title : undefined,
          eventId: visibility === "event" ? selectedEvent?.id : undefined,
          eventTitle:
            visibility === "event" ? selectedEvent?.title : undefined,
          visibility,
          resultVisibility,
          requireSignIn,
          isAnonymous,
          allowVoteChange,
          closesAt,
        });
        navigate(`/polls/${editingPoll.id}`);
      } else {
        const created = await createPoll({
          postKind,
          question: question.trim(),
          description: description.trim() || undefined,
          format,
          options: cleanedOptions,
          maxSelections:
            format === "multiple_choice"
              ? Math.min(cleanedOptions.length, Math.max(2, maxSelections))
              : undefined,
          category,
          authorId: currentUser.id,
          authorName: currentUser.name,
          authorRole: currentUser.role,
          orgId: postKind === "organization" ? selectedOrg?.id : undefined,
          orgName: postKind === "organization" ? selectedOrg?.name : undefined,
          courseId: visibility === "course" ? selectedCourse?.id : undefined,
          courseTitle:
            visibility === "course" ? selectedCourse?.title : undefined,
          eventId: visibility === "event" ? selectedEvent?.id : undefined,
          eventTitle:
            visibility === "event" ? selectedEvent?.title : undefined,
          visibility,
          resultVisibility,
          requireSignIn,
          isAnonymous,
          allowVoteChange,
          closesAt,
        });
        navigate(`/polls/${created.id}`);
      }
    } catch {
      setErrorMsg("Unable to save poll right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto pb-16">
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link
          to="/polls"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Polls</span>
        </Link>
        <Link
          to="/polls/manage"
          className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0078d4]"
        >
          Manage My Polls
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Form Column */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f2232] p-5 sm:p-7 space-y-6"
        >
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h1 className="text-xl sm:text-2xl font-bold font-heading text-slate-900 dark:text-white">
              {editingPoll ? "Edit Poll" : "Create a Poll"}
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {visibility === "public" && !isSuperAdminUser(currentUser)
                ? "Public polls are reviewed by a Super Admin before appearing in the public Backpack Polls feed."
                : "Unlisted, organisation, classroom, and event polls go live immediately for their intended audience."}
            </p>
          </div>

          {votesLocked && (
            <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200">
              Votes have already been cast on this poll. Poll format and options are locked to preserve voting integrity, while settings and closing time can still be updated.
            </div>
          )}

          {/* Author Identity (Personal vs Organisation) */}
          {manageableOrgs.length > 0 && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Publish As
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPostKind("personal")}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    postKind === "personal"
                      ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Personal ({currentUser.name})
                </button>
                <button
                  type="button"
                  onClick={() => setPostKind("organization")}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    postKind === "organization"
                      ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Organisation
                </button>
              </div>
              {postKind === "organization" && (
                <select
                  value={selectedOrgId}
                  onChange={(e) => setSelectedOrgId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
                >
                  {manageableOrgs.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Question & Context */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Poll Question
              </label>
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={220}
                placeholder="Ask a clear question..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Additional Context (optional)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Add background notes, election instructions, or criteria..."
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4]"
              />
            </div>
          </div>

          {/* Format Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Poll Format
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(POLL_FORMAT_META) as PollFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={votesLocked}
                  onClick={() => handleFormatChange(fmt)}
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                    format === fmt
                      ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {POLL_FORMAT_META[fmt].label}
                </button>
              ))}
            </div>
          </div>

          {/* Options List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Options ({options.length})
              </label>
              {format === "multiple_choice" && (
                <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Max picks:</span>
                  <input
                    type="number"
                    min={2}
                    max={Math.max(2, options.length)}
                    value={maxSelections}
                    onChange={(e) =>
                      setMaxSelections(Math.max(2, Number(e.target.value) || 2))
                    }
                    className="w-14 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-center font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </label>
              )}
            </div>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    disabled={votesLocked || format === "rating"}
                    value={opt.label}
                    onChange={(e) => handleOptionChange(idx, e.target.value)}
                    placeholder={`Option ${idx + 1}`}
                    maxLength={140}
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#0078d4] disabled:opacity-60"
                  />

                  {format !== "rating" && !votesLocked && (
                    <label
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0078d4] cursor-pointer shrink-0"
                      title="Attach option image (optional)"
                    >
                      {uploadingOptionIdx === idx ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ImagePlus className="w-4 h-4" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          void handleOptionImageUpload(idx, e.target.files?.[0])
                        }
                      />
                    </label>
                  )}

                  {opt.imageUrl && (
                    <img
                      src={opt.imageUrl}
                      alt={opt.label || `Option ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  )}

                  {format !== "yes_no" &&
                    format !== "rating" &&
                    options.length > 2 &&
                    !votesLocked && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(idx)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        aria-label={`Remove option ${idx + 1}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                </div>
              ))}
            </div>

            {(format === "single_choice" || format === "multiple_choice") &&
              options.length < 10 &&
              !votesLocked && (
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0078d4] dark:text-[#04a4ec] hover:underline cursor-pointer pt-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Option</span>
                </button>
              )}
          </div>

          {/* Audience, Category & Closing Deadline */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Audience &amp; Visibility
              </label>
              <select
                value={visibility}
                onChange={(e) => {
                  const next = e.target.value as PollVisibility;
                  setVisibility(next);
                  if (next !== "public" && next !== "unlisted") {
                    setRequireSignIn(true);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="public">Public Directory (Super Admin Review)</option>
                <option value="unlisted">Unlisted (Anyone with Link)</option>
                <option value="members">All Signed-in Backpack Members</option>
                {manageableOrgs.length > 0 && (
                  <option value="organization">Organisation Members Only</option>
                )}
                {manageableCourses.length > 0 && (
                  <option value="course">Specific Classroom / Course</option>
                )}
                {manageableEvents.length > 0 && (
                  <option value="event">Specific Event</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
              >
                {POLL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {visibility === "course" && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Classroom / Course
                </label>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
                >
                  <option value="">Select a course...</option>
                  {manageableCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {visibility === "event" && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Event
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
                >
                  <option value="">Select an event...</option>
                  {manageableEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Result Visibility
              </label>
              <select
                value={resultVisibility}
                onChange={(e) =>
                  setResultVisibility(e.target.value as PollResultVisibility)
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="always">Always visible live</option>
                <option value="after_vote">Reveal after voting</option>
                <option value="after_close">Hide until poll closes</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Closing Schedule
              </label>
              <select
                value={durationPreset}
                onChange={(e) => setDurationPreset(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
              >
                {DURATION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              {durationPreset === "custom" && (
                <input
                  type="datetime-local"
                  value={customCloseAt}
                  onChange={(e) => setCustomCloseAt(e.target.value)}
                  className="mt-2 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-800 dark:text-slate-100"
                />
              )}
            </div>
          </div>

          {/* Voting Integrity Switches */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                  Anonymous voting
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Keep individual voter names hidden (only totals are shown).
                </span>
              </div>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="w-4 h-4 accent-[#0078d4]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                  Require Backpack sign-in
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Enforce verified 1-vote-per-account participation.
                </span>
              </div>
              <input
                type="checkbox"
                checked={requireSignIn}
                onChange={(e) => setRequireSignIn(e.target.checked)}
                className="w-4 h-4 accent-[#0078d4]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-100 block">
                  Allow changing vote before close
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Voters can update their choice until the poll closes.
                </span>
              </div>
              <input
                type="checkbox"
                checked={allowVoteChange}
                onChange={(e) => setAllowVoteChange(e.target.checked)}
                className="w-4 h-4 accent-[#0078d4]"
              />
            </label>
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Link
              to="/polls"
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {submitting
                ? "Saving..."
                : editingPoll
                  ? "Save Changes"
                  : visibility === "public" && !isSuperAdminUser(currentUser)
                    ? "Submit for Super Admin Review"
                    : "Publish Poll"}
            </button>
          </div>
        </form>

        {/* Live Preview Column */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Live Preview
          </div>
          <PlatformPollCard poll={previewPoll} mode="embedded" previewOnly />
        </div>
      </div>
    </div>
  );
};

export default PollEditorPage;
