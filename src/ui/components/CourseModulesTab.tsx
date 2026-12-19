import { useState } from "react";
import {
  CheckCircle,
  Video,
  FileText,
  Link as LinkIcon,
  Trash2,
  Plus,
  CheckCircle2,
  Save,
  Eye,
  EyeOff,
  BookOpen,
  Layers,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import {
  Course,
  CourseModule,
  CourseModuleItem,
  CourseSection,
  BasicTermSyllabus,
} from "../../types";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import { FileUpload } from "./FileUpload";
import { SpeechToTextButton } from "./SpeechToTextButton";
import { generateId } from "../../lib/id";
import { CustomAlert } from "./CustomAlert";

const getYouTubeEmbedUrl = (url: string) => {
  if (!url) return "";
  if (url.includes("youtube.com/watch?v=")) {
    const videoId = url.split("watch?v=")[1].split("&")[0];
    return `https://www.youtube.com/embed/${videoId}`;
  }
  if (url.includes("youtu.be/")) {
    const videoId = url.split("youtu.be/")[1].split("?")[0];
    return `https://www.youtube.com/embed/${videoId}`;
  }
  return url;
};

const isYouTubeUrl = (url: string) => {
  return Boolean(url && (url.includes("youtube.com") || url.includes("youtu.be")));
};

const createDefaultLecture = (
  type: CourseModuleItem["type"] = "text",
): CourseModuleItem => ({
  id: generateId("lec"),
  title: "",
  description: "",
  learningOutcome: "",
  duration: "",
  type,
  formats: [type],
  content: "",
  url: "",
});

const createDefaultSection = (): CourseSection => ({
  id: generateId("sec"),
  title: "",
  description: "",
  learningObjectives: "",
  items: [createDefaultLecture()],
});

const normalizeModulesForEditor = (modules: CourseModule[]): CourseModule[] =>
  (modules || []).map((mod) => {
    if (mod.sections && mod.sections.length > 0) {
      return mod;
    }
    if (mod.items && mod.items.length > 0) {
      return {
        ...mod,
        sections: [
          {
            id: generateId("sec"),
            title: "Core Lessons",
            description: "",
            learningObjectives: "",
            items: mod.items,
          },
        ],
        items: [],
      };
    }
    return {
      ...mod,
      sections: [createDefaultSection()],
      items: [],
    };
  });

const getAllModuleItems = (mod: CourseModule): CourseModuleItem[] => {
  const fromSections = (mod.sections || []).flatMap(
    (sec) => sec.items || sec.lectures || [],
  );
  const legacyItems = mod.items || [];
  return fromSections.length > 0 ? fromSections : legacyItems;
};

interface CourseModulesTabProps {
  course: Course;
  isStudent: boolean;
  isPreview?: boolean;
  onTogglePreview?: (preview: boolean) => void;
  onModulesChange?: (modules: CourseModule[]) => void;
}

export const CourseModulesTab = ({
  course,
  isStudent,
  isPreview,
  onTogglePreview,
  onModulesChange,
}: CourseModulesTabProps) => {
  const { currentUser } = useAuth();
  const { userProgress, updateProgress, updateCourse, addMaterial, organizations } = useAppContext();

  const [draftModules, setDraftModules] = useState<CourseModule[] | null>(null);
  const [draftTermOverviews, setDraftTermOverviews] = useState<Record<string, string> | null>(null);
  const [selectedTermId, setSelectedTermId] = useState<string>("all");
  const [collapsedModuleIds, setCollapsedModuleIds] = useState<Record<string, boolean>>({});
  const [internalPreviewMode, setInternalPreviewMode] = useState(false);
  const isPreviewMode = isPreview !== undefined ? isPreview : internalPreviewMode;
  const setPreviewMode = (val: boolean) => {
    setInternalPreviewMode(val);
    if (onTogglePreview) {
      onTogglePreview(val);
    }
  };

  const courseOrg = organizations.find(
    (o) =>
      o.id === course.orgId ||
      o.id === `org_${course.orgId}` ||
      o.ownerId === course.orgId,
  );
  const isBasicEduCourse = Boolean(
    courseOrg && !courseOrg.isDeleted && courseOrg.orgType === "basic",
  );
  const basicTerms: BasicTermSyllabus[] = (() => {
    if (course.basicTermSyllabi && course.basicTermSyllabi.length > 0) {
      return course.basicTermSyllabi;
    }
    const cfg = courseOrg?.basicEducationConfig;
    const ses =
      cfg?.sessions?.find((s) => s.id === (course.basicSessionId || cfg.activeSessionId)) ||
      cfg?.sessions?.[0];
    if (ses?.terms && ses.terms.length > 0) {
      return ses.terms.map((t) => ({ termId: t.id, termName: t.name }));
    }
    const fromMods: BasicTermSyllabus[] = [];
    (course.modules || []).forEach((m) => {
      if (m.termId && m.termName && !fromMods.some((t) => t.termId === m.termId)) {
        fromMods.push({ termId: m.termId, termName: m.termName });
      }
    });
    return fromMods;
  })();

  const resolvedTermOverviews: Record<string, string> = (() => {
    if (draftTermOverviews !== null) return draftTermOverviews;
    const map: Record<string, string> = {};
    basicTerms.forEach((t) => {
      if (t.overview) map[t.termId] = t.overview;
    });
    return map;
  })();

  const localModules = draftModules ?? normalizeModulesForEditor(course.modules || []);
  const rawDisplayModules = draftModules ?? (course.modules || []);
  const isDirty = draftModules !== null || draftTermOverviews !== null;
  const [isSaving, setIsSaving] = useState(false);
  const [alertConfig, setAlertConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: "info" | "warning" | "error" | "success" | "danger";
    onConfirm?: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    type: "danger",
  });

  const progress = userProgress.find(
    (p) => p.courseId === course.id && p.userId === currentUser?.id,
  );

  const handleCompleteModule = (moduleId: string) => {
    if (!currentUser || (!isStudent && !isPreviewMode)) return;
    const completed = progress?.completedModuleIds || [];
    if (!completed.includes(moduleId)) {
      updateProgress({
        userId: currentUser.id,
        courseId: course.id,
        completedModuleIds: [...completed, moduleId],
        completedItemIds: progress?.completedItemIds || [],
        performanceScore: progress?.performanceScore || 85,
      });
    }
  };

  const handleCompleteItem = (itemId: string) => {
    if (!currentUser || (!isStudent && !isPreviewMode)) return;
    const completedItems = progress?.completedItemIds || [];
    if (!completedItems.includes(itemId)) {
      updateProgress({
        userId: currentUser.id,
        courseId: course.id,
        completedModuleIds: progress?.completedModuleIds || [],
        completedItemIds: [...completedItems, itemId],
        performanceScore: progress?.performanceScore || 85,
      });
    }
  };

  const updateDraftModules = (newModules: CourseModule[]) => {
    setDraftModules(newModules);
    if (onModulesChange) {
      onModulesChange(newModules);
    }
  };

  const addModule = () => {
    const activeTerm =
      isBasicEduCourse && selectedTermId !== "all"
        ? basicTerms.find((t) => t.termId === selectedTermId)
        : undefined;
    updateDraftModules([
      ...localModules,
      {
        id: generateId("mod"),
        title: "",
        description: "",
        learningGoals: "",
        termId: activeTerm?.termId,
        termName: activeTerm?.termName,
        sections: [createDefaultSection()],
        items: [],
      },
    ]);
  };

  const updateModulePatch = (mIdx: number, patch: Partial<CourseModule>) => {
    updateDraftModules(
      localModules.map((m, idx) => (idx === mIdx ? { ...m, ...patch } : m)),
    );
  };

  const removeModule = (mIdx: number) => {
    setAlertConfig({
      isOpen: true,
      title: "Delete Module",
      message:
        "Are you sure you want to delete this module? This action cannot be undone.",
      confirmText: "Yes, Delete Module",
      type: "danger",
      onConfirm: async () => {
        updateDraftModules(localModules.filter((_, idx) => idx !== mIdx));
      },
    });
  };

  const addSection = (mIdx: number) => {
    updateDraftModules(
      localModules.map((m, idx) =>
        idx === mIdx
          ? {
              ...m,
              sections: [...(m.sections || []), createDefaultSection()],
              items: [],
            }
          : m,
      ),
    );
  };

  const updateSection = (
    mIdx: number,
    sIdx: number,
    patch: Partial<CourseSection>,
  ) => {
    updateDraftModules(
      localModules.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) =>
          si === sIdx ? { ...s, ...patch } : s,
        );
        return { ...m, sections: nextSections, items: [] };
      }),
    );
  };

  const removeSection = (mIdx: number, sIdx: number) => {
    setAlertConfig({
      isOpen: true,
      title: "Remove Section",
      message: "Remove this section and its lectures from the module?",
      confirmText: "Remove Section",
      type: "danger",
      onConfirm: async () => {
        updateDraftModules(
          localModules.map((m, idx) => {
            if (idx !== mIdx) return m;
            return {
              ...m,
              sections: (m.sections || []).filter((_, si) => si !== sIdx),
              items: [],
            };
          }),
        );
      },
    });
  };

  const addLecture = (
    mIdx: number,
    sIdx: number,
    type: CourseModuleItem["type"] = "text",
  ) => {
    updateDraftModules(
      localModules.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          return {
            ...s,
            items: [...(s.items || []), createDefaultLecture(type)],
          };
        });
        return { ...m, sections: nextSections, items: [] };
      }),
    );
  };

  const updateLecture = (
    mIdx: number,
    sIdx: number,
    lIdx: number,
    patch: Partial<CourseModuleItem>,
  ) => {
    updateDraftModules(
      localModules.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          const nextItems = (s.items || []).map((l, li) =>
            li === lIdx ? { ...l, ...patch } : l,
          );
          return { ...s, items: nextItems };
        });
        return { ...m, sections: nextSections, items: [] };
      }),
    );
  };

  const toggleLectureFormat = (
    mIdx: number,
    sIdx: number,
    lIdx: number,
    fmt: NonNullable<CourseModuleItem["formats"]>[number],
  ) => {
    updateDraftModules(
      localModules.map((m, idx) => {
        if (idx !== mIdx) return m;
        const nextSections = (m.sections || []).map((s, si) => {
          if (si !== sIdx) return s;
          const nextItems = (s.items || []).map((l, li) => {
            if (li !== lIdx) return l;
            const currentFormats = l.formats?.length ? l.formats : [l.type];
            const exists = currentFormats.includes(fmt);
            const updatedFormats = exists
              ? currentFormats.length > 1
                ? currentFormats.filter((f) => f !== fmt)
                : currentFormats
              : [...currentFormats, fmt];
            return {
              ...l,
              formats: updatedFormats,
              type: updatedFormats[0] || l.type,
            };
          });
          return { ...s, items: nextItems };
        });
        return { ...m, sections: nextSections, items: [] };
      }),
    );
  };

  const removeLecture = (mIdx: number, sIdx: number, lIdx: number) => {
    setAlertConfig({
      isOpen: true,
      title: "Delete Lecture",
      message: "Are you sure you want to delete this lecture?",
      confirmText: "Yes, Delete Lecture",
      type: "danger",
      onConfirm: async () => {
        updateDraftModules(
          localModules.map((m, idx) => {
            if (idx !== mIdx) return m;
            const nextSections = (m.sections || []).map((s, si) => {
              if (si !== sIdx) return s;
              return {
                ...s,
                items: (s.items || []).filter((_, li) => li !== lIdx),
              };
            });
            return { ...m, sections: nextSections, items: [] };
          }),
        );
      },
    });
  };

  const handleSaveChanges = async () => {
    setIsSaving(true);
    const updatedSyllabi: BasicTermSyllabus[] | undefined =
      isBasicEduCourse && basicTerms.length > 0
        ? basicTerms.map((t) => ({
            termId: t.termId,
            termName: t.termName,
            overview: (resolvedTermOverviews[t.termId] || "").trim() || undefined,
          }))
        : course.basicTermSyllabi;
    await updateCourse(course.id, {
      modules: localModules,
      ...(updatedSyllabi ? { basicTermSyllabi: updatedSyllabi } : {}),
    });
    setDraftModules(null);
    setDraftTermOverviews(null);
    setIsSaving(false);
  };

  const renderLectureCard = (item: CourseModuleItem, itemIndex: number) => {
    const isItemCompleted = progress?.completedItemIds?.includes(item.id);
    const activeFormats = item.formats && item.formats.length > 0 ? item.formats : [item.type];
    const videoSrc = item.videoUrl || (activeFormats.includes("video") ? item.url : "");
    const embedSrc = item.embedUrl || (activeFormats.includes("embed") ? item.url : "");
    const docSrc = item.documentUrl || (activeFormats.includes("document") ? item.url : "");
    const linkSrc = item.url && !activeFormats.includes("video") && !activeFormats.includes("document") && !activeFormats.includes("embed")
      ? item.url
      : activeFormats.includes("link")
        ? item.url
        : "";

    return (
      <div
        key={item.id}
        className={`p-4 sm:p-5 rounded-2xl border space-y-3 shadow-sm transition-colors ${
          isItemCompleted
            ? "bg-[#f0f7fd]/50 dark:bg-[#0078d4]/10 border-[#d6e9f8] dark:border-[#0078d4]/30"
            : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/50 dark:hover:border-[#04a4ec]/50"
        }`}
        onClick={() => handleCompleteItem(item.id)}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 font-bold text-sm text-slate-900 dark:text-white cursor-pointer group">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCompleteItem(item.id);
              }}
              className={`flex-shrink-0 w-5 h-5 rounded-full border flex items-center justify-center transition-colors mt-0.5 ${
                isItemCompleted
                  ? "bg-[#0078d4] border-[#0078d4] text-white"
                  : "bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-600 hover:border-[#0078d4]"
              }`}
            >
              {isItemCompleted && <CheckCircle2 className="w-3.5 h-3.5" />}
            </button>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider font-heading">
                  Lecture {itemIndex + 1}
                </span>
                {activeFormats.includes("video") && (
                  <span className="inline-flex items-center text-[10px] font-bold text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-md border border-purple-200 dark:border-purple-800/60 uppercase tracking-wider font-heading">
                    <Video className="w-3 h-3 mr-1" /> Video
                  </span>
                )}
                {activeFormats.includes("document") && (
                  <span className="inline-flex items-center text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/60 uppercase tracking-wider font-heading">
                    <FileText className="w-3 h-3 mr-1" /> Document
                  </span>
                )}
                {(activeFormats.includes("embed") || activeFormats.includes("link")) && (
                  <span className="inline-flex items-center text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800/60 uppercase tracking-wider font-heading">
                    <LinkIcon className="w-3 h-3 mr-1" /> Link
                  </span>
                )}
                {activeFormats.includes("text") && (
                  <span className="inline-flex items-center text-[10px] font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 uppercase tracking-wider font-heading">
                    <FileText className="w-3 h-3 mr-1" /> Text
                  </span>
                )}
                {item.duration && (
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {item.duration}
                  </span>
                )}
              </div>
              <span className="group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec] transition-colors font-heading text-base">
                {item.title || `Lecture ${itemIndex + 1}`}
              </span>
            </div>
          </div>
          {isItemCompleted && (
            <span className="text-[10px] font-bold text-[#0078d4] dark:text-[#04a4ec] bg-[#d6e9f8]/60 dark:bg-[#0078d4]/15 px-2 py-1 rounded-full uppercase tracking-wider font-heading border border-[#0078d4]/20 shrink-0 mt-1">
              Completed
            </span>
          )}
        </div>

        {item.description && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-body pl-8">
            {item.description}
          </p>
        )}

        {item.learningOutcome && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium pl-8">
            Outcome: {item.learningOutcome}
          </p>
        )}

        {videoSrc && (
          <div className="pl-8 mt-3">
            {isYouTubeUrl(videoSrc) ? (
              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-200 dark:border-slate-700 shadow-sm">
                <iframe
                  src={getYouTubeEmbedUrl(videoSrc)}
                  className="w-full h-full"
                  allowFullScreen
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  onLoad={() => handleCompleteItem(item.id)}
                ></iframe>
              </div>
            ) : (
              <video
                src={videoSrc}
                controls
                className="w-full max-h-96 rounded-xl bg-black border border-slate-200 dark:border-slate-700 shadow-sm"
                onPlay={() => handleCompleteItem(item.id)}
              />
            )}
          </div>
        )}

        {embedSrc && (
          <div className="pl-8 mt-3">
            <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-200 dark:border-slate-700 shadow-sm">
              <iframe
                src={getYouTubeEmbedUrl(embedSrc)}
                className="w-full h-full"
                allowFullScreen
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                onLoad={() => handleCompleteItem(item.id)}
              ></iframe>
            </div>
          </div>
        )}

        {docSrc && (
          <div className="pl-8 mt-3">
            <a
              href={docSrc}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                handleCompleteItem(item.id);
              }}
              className="inline-flex items-center px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[#0078d4] dark:text-[#04a4ec] rounded-xl text-xs font-bold transition border border-slate-200 dark:border-slate-700 shadow-xs font-heading"
            >
              <FileText className="w-4 h-4 mr-2" /> View Document
            </a>
          </div>
        )}

        {linkSrc && (
          <div className="pl-8 mt-3">
            <a
              href={linkSrc}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                handleCompleteItem(item.id);
              }}
              className="inline-flex items-center px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-[#0078d4] dark:text-[#04a4ec] rounded-xl text-xs font-bold transition border border-slate-200 dark:border-slate-700 shadow-xs font-heading"
            >
              <LinkIcon className="w-4 h-4 mr-2" /> Open Resource
            </a>
          </div>
        )}

        {item.content && (
          <div className="pl-8 mt-3">
            <div
              className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 p-5 rounded-xl border border-slate-200 dark:border-slate-700 font-body cursor-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="whitespace-pre-wrap leading-relaxed">{item.content}</p>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (isStudent || isPreviewMode) {
    let totalTrackables = rawDisplayModules.length;
    let completedTrackables = (progress?.completedModuleIds || []).filter((id) =>
      rawDisplayModules.some((m) => m.id === id),
    ).length;

    rawDisplayModules.forEach((mod) => {
      const items = getAllModuleItems(mod);
      if (items.length > 0) {
        totalTrackables += items.length;
        const completedItemsCount = (progress?.completedItemIds || []).filter((id) =>
          items.some((i) => i.id === id),
        ).length;
        completedTrackables += completedItemsCount;
      }
    });

    const progressPercentage =
      totalTrackables > 0 ? (completedTrackables / totalTrackables) * 100 : 0;

    return (
      <div className="space-y-8 animate-in fade-in">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex-1 w-full">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
              Course Content
            </h2>
            <div className="max-w-md w-full mt-4 space-y-2">
              <div className="flex justify-between items-center text-xs font-bold font-heading">
                <span className="text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Course Progress
                </span>
                <span className="text-[#0078d4] dark:text-[#04a4ec]">
                  {progressPercentage.toFixed(0)}%
                </span>
              </div>
              <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-[#0078d4] h-full rounded-full transition-all duration-1000 ease-out"
                  style={{ width: `${Math.min(progressPercentage, 100)}%` }}
                />
              </div>
            </div>
          </div>
          {(!isStudent || isPreviewMode) && (
            <button
              type="button"
              onClick={() => setPreviewMode(false)}
              className="px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-bold transition-colors flex items-center shrink-0 border border-slate-200 dark:border-slate-700 cursor-pointer font-heading shadow-xs"
            >
              <EyeOff className="w-4 h-4 mr-2" /> Exit Preview
            </button>
          )}
        </div>

        {isBasicEduCourse && basicTerms.length > 0 && (
          <div className="p-4 sm:p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
                Per-Term Syllabus{course.basicClassName ? ` · ${course.basicClassName}` : ""}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedTermId("all")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    selectedTermId === "all"
                      ? "bg-[#0078d4] text-white"
                      : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  All Terms ({rawDisplayModules.length})
                </button>
                {basicTerms.map((term) => {
                  const count = rawDisplayModules.filter((m) => m.termId === term.termId).length;
                  return (
                    <button
                      key={term.termId}
                      type="button"
                      onClick={() => setSelectedTermId(term.termId)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        selectedTermId === term.termId
                          ? "bg-[#0078d4] text-white"
                          : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {term.termName} ({count})
                    </button>
                  );
                })}
              </div>
            </div>
            {selectedTermId !== "all" && resolvedTermOverviews[selectedTermId] && (
              <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3 leading-relaxed">
                {resolvedTermOverviews[selectedTermId]}
              </p>
            )}
          </div>
        )}

        {(() => {
          const visibleStudentModules =
            isBasicEduCourse && selectedTermId !== "all"
              ? rawDisplayModules.filter((m) => m.termId === selectedTermId)
              : rawDisplayModules;

          if (visibleStudentModules.length === 0) {
            return (
              <div className="text-center py-16 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50 rounded-3xl border border-slate-200 dark:border-slate-700 border-dashed font-body">
                <BookOpen className="w-10 h-10 mx-auto mb-3 text-slate-400" />
                <p>
                  {isBasicEduCourse && selectedTermId !== "all"
                    ? "No syllabus modules published for this term yet."
                    : "No modules have been published yet."}
                </p>
              </div>
            );
          }

          return (
          <div className="space-y-6">
            {visibleStudentModules.map((mod, index) => {
              const isCompleted = progress?.completedModuleIds.includes(mod.id);
              const hasSections = mod.sections && mod.sections.length > 0;

              return (
                <div
                  key={mod.id}
                  className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-xs transition-shadow hover:shadow-md"
                >
                  <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-700/60 flex flex-col sm:flex-row justify-between items-start gap-4 bg-slate-50 dark:bg-slate-900/40">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white text-lg flex flex-wrap items-center gap-2 font-heading">
                        <span className="text-sm text-[#0078d4] dark:text-[#04a4ec]">
                          Module {index + 1}:
                        </span>
                        <span>{mod.title}</span>
                        {mod.termName && (
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold">
                            {mod.termName}
                          </span>
                        )}
                      </div>
                      {mod.learningGoals && (
                        <p className="text-xs font-medium text-[#0078d4] dark:text-[#04a4ec] mt-1">
                          Learning Goals: {mod.learningGoals}
                        </p>
                      )}
                      {(mod.description || mod.content) && (
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 font-body leading-relaxed">
                          {mod.description || mod.content}
                        </p>
                      )}
                    </div>
                    {isCompleted ? (
                      <span className="flex items-center px-3.5 py-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 rounded-xl text-xs font-bold whitespace-nowrap font-heading shadow-xs">
                        <CheckCircle className="w-4 h-4 mr-2" /> Completed
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleCompleteModule(mod.id)}
                        className="px-4 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shadow-sm cursor-pointer font-heading"
                      >
                        Mark Complete
                      </button>
                    )}
                  </div>

                  {hasSections ? (
                    <div className="p-5 sm:p-6 space-y-6">
                      {mod.sections!.map((sec, sIdx) => {
                        const secItems = sec.items || sec.lectures || [];
                        return (
                          <div
                            key={sec.id || sIdx}
                            className="space-y-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/50 dark:bg-slate-900/30 p-4 sm:p-5"
                          >
                            <div>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white font-heading flex items-center gap-2">
                                <Layers className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                                <span>
                                  Section {index + 1}.{sIdx + 1}
                                  {sec.title ? `: ${sec.title}` : ""}
                                </span>
                              </h4>
                              {sec.learningObjectives && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                                  Objectives: {sec.learningObjectives}
                                </p>
                              )}
                              {sec.description && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                  {sec.description}
                                </p>
                              )}
                            </div>
                            {secItems.length > 0 && (
                              <div className="space-y-3">
                                {secItems.map((item, itemIndex) =>
                                  renderLectureCard(item, itemIndex),
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    mod.items &&
                    mod.items.length > 0 && (
                      <div className="p-5 sm:p-6">
                        <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-4 font-heading">
                          Module Items
                        </h4>
                        <div className="space-y-4">
                          {mod.items.map((item, itemIndex) =>
                            renderLectureCard(item, itemIndex),
                          )}
                        </div>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
          );
        })()}
      </div>
    );
  }

  // Instructor / Org View (Module -> Section -> Lectures)
  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading flex items-center">
            <BookOpen className="w-4 h-4 mr-2 text-[#0078d4] dark:text-[#04a4ec]" />
            Curriculum Builder
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Organise your syllabus sequentially into Modules, Sections, and multi-format Lectures.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className="px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors flex items-center border border-slate-200 dark:border-slate-700 cursor-pointer font-heading shadow-xs"
          >
            <Eye className="w-3.5 h-3.5 mr-1.5" /> Preview as Student
          </button>
          <button
            type="button"
            onClick={addModule}
            className="px-4 py-2 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold transition shadow-2xs flex items-center cursor-pointer font-heading"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Add Module
          </button>
          {isDirty && !onModulesChange && (
            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={isSaving}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-colors shadow-sm flex items-center font-heading cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>Saving...</>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 mr-1.5" /> Save Changes
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {isBasicEduCourse && basicTerms.length > 0 && (
        <div className="p-4 sm:p-5 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedTermId("all")}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                selectedTermId === "all"
                  ? "bg-[#0078d4] text-white shadow-2xs"
                  : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              All Terms ({localModules.length})
            </button>
            {basicTerms.map((term) => {
              const count = localModules.filter((m) => m.termId === term.termId).length;
              return (
                <button
                  key={term.termId}
                  type="button"
                  onClick={() => setSelectedTermId(term.termId)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    selectedTermId === term.termId
                      ? "bg-[#0078d4] text-white shadow-2xs"
                      : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {term.termName} ({count})
                </button>
              );
            })}
          </div>

          {selectedTermId !== "all" && (() => {
            const activeTerm = basicTerms.find((t) => t.termId === selectedTermId);
            if (!activeTerm) return null;
            return (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                  {activeTerm.termName} Syllabus Overview / Scheme of Work
                </label>
                <textarea
                  rows={2}
                  value={resolvedTermOverviews[activeTerm.termId] || ""}
                  onChange={(e) =>
                    setDraftTermOverviews({
                      ...resolvedTermOverviews,
                      [activeTerm.termId]: e.target.value,
                    })
                  }
                  placeholder={`Outline topics, weekly targets, and learning goals for ${activeTerm.termName}...`}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4]"
                />
              </div>
            );
          })()}
        </div>
      )}

      <div className="space-y-6">
        {(() => {
          const visibleEntries = localModules
            .map((mod, mIdx) => ({ mod, mIdx }))
            .filter(
              ({ mod }) =>
                !isBasicEduCourse ||
                selectedTermId === "all" ||
                mod.termId === selectedTermId,
            );

          if (visibleEntries.length === 0) {
            return (
              <div className="p-12 text-center border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl space-y-3 bg-white dark:bg-slate-800">
                <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
                  {isBasicEduCourse && selectedTermId !== "all"
                    ? "No syllabus modules created for this term yet."
                    : 'No modules created yet. Click "Add Module" to start structuring your curriculum.'}
                </p>
                <button
                  type="button"
                  onClick={addModule}
                  className="px-4 py-2 bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold rounded-xl shadow-2xs font-heading cursor-pointer inline-flex items-center"
                >
                  <Plus className="w-4 h-4 mr-1.5" /> Add First Module
                </button>
              </div>
            );
          }

          return visibleEntries.map(({ mod, mIdx }) => {
          const sections = mod.sections || [];
          const isCollapsed = Boolean(collapsedModuleIds[mod.id]);
          const totalLecturesCount = sections.reduce(
            (acc, sec) => acc + (sec.items?.length || 0),
            0,
          );

          return (
            <div
              key={mod.id || mIdx}
              className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs overflow-hidden"
            >
              {/* Module Header Bar */}
              <div className="p-4 sm:p-5 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <span className="px-3 py-1 rounded-lg bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20 text-[11px] font-extrabold uppercase tracking-wider font-heading shrink-0">
                    Module {mIdx + 1}
                  </span>
                  {mod.termName && (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[11px] font-bold shrink-0">
                      {mod.termName}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white font-heading truncate">
                      {mod.title?.trim() || `Untitled Module ${mIdx + 1}`}
                    </h4>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {sections.length} {sections.length === 1 ? "Section" : "Sections"} · {totalLecturesCount}{" "}
                      {totalLecturesCount === 1 ? "Lecture" : "Lectures"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedModuleIds((prev) => ({
                        ...prev,
                        [mod.id]: !prev[mod.id],
                      }))
                    }
                    className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white transition cursor-pointer"
                    title={isCollapsed ? "Expand Module" : "Collapse Module"}
                  >
                    {isCollapsed ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronUp className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeModule(mIdx)}
                    className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-500 hover:border-red-200 transition cursor-pointer"
                    title="Delete Module"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="p-4 sm:p-6 space-y-6">
                  {/* Module Metadata Fields */}
                  <div className={`grid grid-cols-1 ${isBasicEduCourse && basicTerms.length > 0 ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4`}>
                    {isBasicEduCourse && basicTerms.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                          Syllabus Term
                        </label>
                        <select
                          value={mod.termId || ""}
                          onChange={(e) => {
                            const picked = basicTerms.find(
                              (t) => t.termId === e.target.value,
                            );
                            updateModulePatch(mIdx, {
                              termId: picked?.termId || undefined,
                              termName: picked?.termName || undefined,
                            });
                          }}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] text-slate-900 dark:text-white transition shadow-2xs"
                        >
                          <option value="">General / All Terms</option>
                          {basicTerms.map((term) => (
                            <option key={term.termId} value={term.termId}>
                              {term.termName}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                        Module Title <span className="text-red-500">*</span>
                      </label>
                      <div className="relative group">
                        <input
                          type="text"
                          value={mod.title}
                          onChange={(e) =>
                            updateModulePatch(mIdx, { title: e.target.value })
                          }
                          placeholder={`e.g. Module ${mIdx + 1}: Foundations & Architecture`}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-11 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs text-slate-900 dark:text-white"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                          <SpeechToTextButton
                            onTranscript={(text) =>
                              updateModulePatch(mIdx, {
                                title: mod.title ? `${mod.title} ${text}` : text,
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                        Module Learning Goals
                      </label>
                      <div className="relative group">
                        <input
                          type="text"
                          value={mod.learningGoals || ""}
                          onChange={(e) =>
                            updateModulePatch(mIdx, { learningGoals: e.target.value })
                          }
                          placeholder="Key competencies achieved upon finishing this module..."
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-4 pr-11 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs text-slate-900 dark:text-white"
                        />
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                          <SpeechToTextButton
                            onTranscript={(text) =>
                              updateModulePatch(mIdx, {
                                learningGoals: mod.learningGoals
                                  ? `${mod.learningGoals} ${text}`
                                  : text,
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 font-heading">
                      Module Overview
                    </label>
                    <div className="relative group">
                      <textarea
                        value={mod.description || mod.content || ""}
                        onChange={(e) =>
                          updateModulePatch(mIdx, { description: e.target.value })
                        }
                        placeholder="Brief academic overview of this module..."
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 pt-2.5 pb-10 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition shadow-2xs h-20 resize-none text-slate-900 dark:text-white"
                      />
                      <div className="absolute right-3 bottom-2.5 text-slate-400">
                        <SpeechToTextButton
                          onTranscript={(text) =>
                            updateModulePatch(mIdx, {
                              description: mod.description
                                ? `${mod.description} ${text}`
                                : text,
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* Sections inside Module */}
                  <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 font-heading flex items-center">
                        <Layers className="w-3.5 h-3.5 mr-1.5 text-[#0078d4] dark:text-[#04a4ec]" />
                        Sections in Module {mIdx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => addSection(mIdx)}
                        className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[#0078d4] dark:text-[#04a4ec] rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer font-heading"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Section
                      </button>
                    </div>

                    {sections.map((sec, sIdx) => {
                      const lectures = sec.items || [];
                      return (
                        <div
                          key={sec.id || sIdx}
                          className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 space-y-4 shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-700/70">
                            <div className="flex items-center space-x-2.5">
                              <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[10px] font-bold uppercase tracking-wider font-heading border border-slate-200 dark:border-slate-700">
                                Section {mIdx + 1}.{sIdx + 1}
                              </span>
                              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-heading">
                                {sec.title?.trim() || `Section ${mIdx + 1}.${sIdx + 1}`}
                              </span>
                            </div>

                            {sections.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeSection(mIdx, sIdx)}
                                className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg transition cursor-pointer"
                                title="Remove Section"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
                                Section Title
                              </label>
                              <input
                                type="text"
                                value={sec.title}
                                onChange={(e) =>
                                  updateSection(mIdx, sIdx, {
                                    title: e.target.value,
                                  })
                                }
                                placeholder={`e.g. Section ${sIdx + 1}: Core Concepts`}
                                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
                                Section Learning Objectives
                              </label>
                              <input
                                type="text"
                                value={sec.learningObjectives || ""}
                                onChange={(e) =>
                                  updateSection(mIdx, sIdx, {
                                    learningObjectives: e.target.value,
                                  })
                                }
                                placeholder="What students master in this section..."
                                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
                              Section Description (Optional)
                            </label>
                            <input
                              type="text"
                              value={sec.description || ""}
                              onChange={(e) =>
                                updateSection(mIdx, sIdx, {
                                  description: e.target.value,
                                })
                              }
                              placeholder="Summary of topics covered in this section..."
                              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                            />
                          </div>

                          {/* Lectures inside Section */}
                          <div className="space-y-3 pt-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-heading">
                                Lectures ({lectures.length})
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => addLecture(mIdx, sIdx, "text")}
                                  className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                >
                                  <Plus className="w-3 h-3 mr-1" /> Text Lecture
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addLecture(mIdx, sIdx, "video")}
                                  className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                >
                                  <Video className="w-3 h-3 mr-1" /> Video Lecture
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addLecture(mIdx, sIdx, "document")}
                                  className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                >
                                  <FileText className="w-3 h-3 mr-1" /> Document
                                </button>
                                <button
                                  type="button"
                                  onClick={() => addLecture(mIdx, sIdx, "link")}
                                  className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 hover:bg-[#0078d4]/10 hover:text-[#0078d4] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold transition flex items-center cursor-pointer"
                                >
                                  <LinkIcon className="w-3 h-3 mr-1" /> Link
                                </button>
                              </div>
                            </div>

                            {lectures.map((lec, lIdx) => {
                              const activeFormats =
                                lec.formats && lec.formats.length > 0
                                  ? lec.formats
                                  : [lec.type];
                              return (
                                <div
                                  key={lec.id || lIdx}
                                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/80 space-y-3"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] font-heading">
                                      Lecture {mIdx + 1}.{sIdx + 1}.{lIdx + 1}
                                    </span>
                                    {lectures.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => removeLecture(mIdx, sIdx, lIdx)}
                                        className="p-1 text-slate-400 hover:text-red-500 rounded-md transition cursor-pointer"
                                        title="Remove Lecture"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="sm:col-span-2">
                                      <input
                                        type="text"
                                        value={lec.title}
                                        onChange={(e) =>
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            title: e.target.value,
                                          })
                                        }
                                        placeholder="Lecture Title (e.g. Introduction to System Modelling)"
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                                      />
                                    </div>
                                    <div>
                                      <input
                                        type="text"
                                        value={lec.duration || ""}
                                        onChange={(e) =>
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            duration: e.target.value,
                                          })
                                        }
                                        placeholder="Duration (e.g. 20 mins)"
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                                      />
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <input
                                      type="text"
                                      value={lec.description || ""}
                                      onChange={(e) =>
                                        updateLecture(mIdx, sIdx, lIdx, {
                                          description: e.target.value,
                                        })
                                      }
                                      placeholder="Lecture Description (Optional)"
                                      className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                                    />
                                    <input
                                      type="text"
                                      value={lec.learningOutcome || ""}
                                      onChange={(e) =>
                                        updateLecture(mIdx, sIdx, lIdx, {
                                          learningOutcome: e.target.value,
                                        })
                                      }
                                      placeholder="Lecture Learning Outcome (Optional)"
                                      className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] transition text-slate-900 dark:text-white"
                                    />
                                  </div>

                                  {/* Lecture Format Selector */}
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 font-heading">
                                      Formats:
                                    </span>
                                    {(
                                      ["text", "video", "document", "link", "embed"] as const
                                    ).map((fmt) => {
                                      const isSelected = activeFormats.includes(fmt);
                                      return (
                                        <button
                                          key={fmt}
                                          type="button"
                                          onClick={() =>
                                            toggleLectureFormat(mIdx, sIdx, lIdx, fmt)
                                          }
                                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition cursor-pointer border ${
                                            isSelected
                                              ? "bg-[#0078d4] text-white border-[#0078d4]"
                                              : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#0078d4]/50"
                                          }`}
                                        >
                                          {fmt}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {/* Active Format Editors */}
                                  {activeFormats.includes("text") && (
                                    <div className="relative group">
                                      <textarea
                                        value={lec.content || ""}
                                        onChange={(e) =>
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            content: e.target.value,
                                          })
                                        }
                                        placeholder="Write lecture notes, reading material, or assignment prompt..."
                                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 pt-2.5 pb-9 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0078d4] h-24 resize-none text-slate-900 dark:text-white"
                                      />
                                      <div className="absolute right-2.5 bottom-2 text-slate-400">
                                        <SpeechToTextButton
                                          onTranscript={(text) =>
                                            updateLecture(mIdx, sIdx, lIdx, {
                                              content: lec.content
                                                ? `${lec.content} ${text}`
                                                : text,
                                            })
                                          }
                                        />
                                      </div>
                                    </div>
                                  )}

                                  {activeFormats.includes("video") && (
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                      <input
                                        type="url"
                                        value={lec.videoUrl || ""}
                                        onChange={(e) =>
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            videoUrl: e.target.value,
                                          })
                                        }
                                        placeholder="Paste Video / YouTube URL or upload MP4..."
                                        className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] text-slate-900 dark:text-white"
                                      />
                                      <FileUpload
                                        accept="video/*"
                                        label={lec.videoUrl ? "Replace Video" : "Upload Video"}
                                        onUpload={(url) =>
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            videoUrl: url,
                                          })
                                        }
                                      />
                                    </div>
                                  )}

                                  {activeFormats.includes("document") && (
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                      <input
                                        type="url"
                                        value={lec.documentUrl || ""}
                                        onChange={(e) =>
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            documentUrl: e.target.value,
                                          })
                                        }
                                        placeholder="Document / PDF URL or upload handout..."
                                        className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] text-slate-900 dark:text-white"
                                      />
                                      <FileUpload
                                        accept=".pdf,.doc,.docx,.ppt,.pptx,.txt"
                                        label={lec.documentUrl ? "Replace PDF/Doc" : "Upload Document"}
                                        onUpload={(url) => {
                                          updateLecture(mIdx, sIdx, lIdx, {
                                            documentUrl: url,
                                          });
                                          addMaterial({
                                            courseId: course.id,
                                            title: lec.title || "Module Document",
                                            url,
                                            type: "doc",
                                          });
                                        }}
                                      />
                                    </div>
                                  )}

                                  {activeFormats.includes("link") && (
                                    <input
                                      type="url"
                                      value={lec.url || ""}
                                      onChange={(e) =>
                                        updateLecture(mIdx, sIdx, lIdx, {
                                          url: e.target.value,
                                        })
                                      }
                                      placeholder="External resource URL (https://...)"
                                      className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] text-slate-900 dark:text-white"
                                    />
                                  )}

                                  {activeFormats.includes("embed") && (
                                    <input
                                      type="url"
                                      value={lec.embedUrl || ""}
                                      onChange={(e) =>
                                        updateLecture(mIdx, sIdx, lIdx, {
                                          embedUrl: e.target.value,
                                        })
                                      }
                                      placeholder="Interactive Embed / Slide Deck URL (https://...)"
                                      className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0078d4] text-slate-900 dark:text-white"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        });
        })()}

        <button
          type="button"
          onClick={addModule}
          className="w-full py-4 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#0078d4] dark:hover:border-[#04a4ec] text-slate-500 hover:text-[#0078d4] dark:text-slate-400 dark:hover:text-[#04a4ec] hover:bg-[#f0f7fd] dark:hover:bg-[#0078d4]/10 rounded-2xl text-sm font-bold transition flex items-center justify-center cursor-pointer font-heading"
        >
          <Plus className="w-5 h-5 mr-2" /> Add New Module
        </button>
      </div>

      <CustomAlert
        isOpen={alertConfig.isOpen}
        title={alertConfig.title}
        message={alertConfig.message}
        confirmText={alertConfig.confirmText}
        cancelText={alertConfig.cancelText}
        type={alertConfig.type}
        onConfirm={alertConfig.onConfirm}
        onCancel={() => setAlertConfig((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};