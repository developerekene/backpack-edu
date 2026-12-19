import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import type {
  BasicEducationConfig,
  HigherCourseCategory,
  HigherEducationConfig,
  Organization,
} from "../../types";
import {
  buildAcademicSetupSettingsUrl,
  canUserCompleteAcademicSetup,
  getAcademicSetupTitle,
  getOrgAdminRecipientIds,
} from "../../lib/academicSetup";
import {
  createBasicEducationConfigFromPreset,
  inferCountryCodeFromLocation,
} from "../../data/basicEducationPresets";
import { createHigherEducationConfigFromPreset } from "../../data/higherEducationPresets";
import { buildBasicCourseTitle } from "../../lib/basicEnrollment";

export interface BasicAcademicSelection {
  sessionId: string;
  classId: string;
  armId: string;
  termId: string;
  subjectName: string;
}

export interface HigherAcademicSelection {
  sessionId: string;
  facultyId: string;
  departmentId: string;
  programId: string;
  level: string;
  periodId: string;
  catalogCourseId: string;
}

function buildRecommendedQuickUnlockPayload(
  organization: Organization | null | undefined,
  effectiveOrgType: "basic" | "higher",
  fallbackName?: string,
  fallbackLocation?: string,
  fallbackCurrency?: string,
) {
  const savedAtIso = new Date().toISOString();
  const countryCode =
    organization?.country ||
    inferCountryCodeFromLocation(
      organization?.location || fallbackLocation || "Nigeria",
    );
  const currency = organization?.baseCurrency || fallbackCurrency || "NGN";
  const orgName = organization?.name || fallbackName || "My Institution";
  const phase =
    organization?.institutionPhase ||
    (effectiveOrgType === "higher" ? "university" : "combined");

  if (effectiveOrgType === "higher") {
    const config: HigherEducationConfig =
      organization?.higherEducationConfig ||
      createHigherEducationConfigFromPreset(countryCode, {
        institutionPhase: phase,
        institutionName: orgName,
        currency,
      });
    return {
      higherEducationConfig: { ...config, updatedAt: savedAtIso },
      academicSetupCompleted: true,
      academicSetupCompletedAt: savedAtIso,
    };
  }

  const config: BasicEducationConfig =
    organization?.basicEducationConfig ||
    createBasicEducationConfigFromPreset(countryCode, {
      institutionPhase: phase,
      schoolName: orgName,
      currency,
    });
  return {
    basicEducationConfig: { ...config, updatedAt: savedAtIso },
    academicSetupCompleted: true,
    academicSetupCompletedAt: savedAtIso,
  };
}

interface AcademicSetupRequiredPromptProps {
  organization?: Organization | null;
  orgTypeFallback?: "basic" | "higher";
  variant?: "inline" | "modal";
  onClose?: () => void;
}

export const AcademicSetupRequiredPrompt: React.FC<
  AcademicSetupRequiredPromptProps
> = ({
  organization,
  orgTypeFallback = "basic",
  variant = "inline",
  onClose,
}) => {
  const { currentUser, updateCurrentUser } = useAuth();
  const {
    organizations,
    orgMembers,
    allUsers,
    addNotification,
    updateOrganization,
  } = useAppContext();
  const [notified, setNotified] = useState(false);
  const [quickUnlocking, setQuickUnlocking] = useState(false);

  const effectiveOrgType =
    organization?.orgType === "higher" || organization?.orgType === "basic"
      ? organization.orgType
      : orgTypeFallback;
  const setupTitle = getAcademicSetupTitle(effectiveOrgType);
  const hasAdminPermission = canUserCompleteAcademicSetup(
    currentUser,
    organization,
    organizations,
    orgMembers,
  );
  const settingsUrl = buildAcademicSetupSettingsUrl(organization?.id);

  const handleQuickUnlockWithPreset = async () => {
    setQuickUnlocking(true);
    try {
      const payload = buildRecommendedQuickUnlockPayload(
        organization,
        effectiveOrgType,
        currentUser?.name,
        currentUser?.location,
        currentUser?.baseCurrency,
      );
      if (organization) {
        await updateOrganization(organization.id, payload);
      }
      if (
        currentUser &&
        currentUser.role === "organization" &&
        (!organization ||
          organization.ownerId === currentUser.id ||
          organization.id === currentUser.id)
      ) {
        await updateCurrentUser(payload);
      }
      onClose?.();
    } catch (err) {
      console.error("Failed to quick-unlock academic setup:", err);
    } finally {
      setQuickUnlocking(false);
    }
  };

  const handleNotifyAdmins = () => {
    if (!currentUser) return;
    const recipientIds = getOrgAdminRecipientIds(
      organization,
      orgMembers,
      allUsers,
    );
    const schoolName = organization?.name || "your institution";
    const message = `${currentUser.name || currentUser.email} tried to add a course for ${schoolName}, but ${setupTitle} has not been completed yet. Please complete Academic Setup in Organisation Settings to unlock course creation.`;

    if (recipientIds.length > 0) {
      recipientIds.forEach((uid) => {
        addNotification({
          userId: uid,
          title: "Action Required: Complete Academic Setup",
          message,
          type: "info",
          notificationCategory: "approval_request",
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderEmail: currentUser.email,
          linkUrl: settingsUrl,
        });
      });
    } else {
      addNotification({
        title: "Academic Setup Reminder Logged",
        message,
        type: "info",
        linkUrl: settingsUrl,
      });
    }
    setNotified(true);
  };

  const cardBody = (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 sm:p-8 shadow-sm max-w-2xl w-full space-y-5 relative">
      {variant === "modal" && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close prompt"
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5 pr-6">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 font-heading">
            Quick Setup Required Before Adding Courses
          </p>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white font-heading leading-snug">
            Activate {setupTitle}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {effectiveOrgType === "higher" ? (
              <>
                <strong>{organization?.name || "This organisation"}</strong>{" "}
                must have at least one{" "}
                <strong>Faculty, Department, Programme, and Catalogue Course</strong>{" "}
                configured in Organisation Settings before opening the Course
                Creator.
              </>
            ) : (
              <>
                <strong>{organization?.name || "This organisation"}</strong>{" "}
                hasn&apos;t confirmed its regional academic preset yet. You can
                unlock immediately using the recommended regional preset and
                customise classes, arms, terms, or subjects anytime later.
              </>
            )}
          </p>
        </div>
      </div>

      {hasAdminPermission ? (
        <div className="p-4 rounded-2xl bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {effectiveOrgType === "higher" ? (
            <>
              You have administrator permissions for{" "}
              <strong>{organization?.name || "this organisation"}</strong>. Open
              Organisation Settings to add at least one catalogue course under a
              programme, then return here to open the Course Creator.
            </>
          ) : (
            <>
              You have administrator permissions for{" "}
              <strong>{organization?.name || "this organisation"}</strong>. Use
              the setup below to start adding courses right away, or customise
              details in Organisation Settings first.
            </>
          )}
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          Only an Organisation Administrator can configure{" "}
          <strong>{setupTitle}</strong>. Notify your organisation admin below so
          they can add at least one catalogue course and unlock course creation.
        </div>
      )}

      {notified && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Notification sent to {organization?.name || "your organisation"}
            &apos;s administrator(s) requesting Academic Setup completion.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {hasAdminPermission ? (
          <>
            {effectiveOrgType !== "higher" && (
              <button
                type="button"
                disabled={quickUnlocking}
                onClick={handleQuickUnlockWithPreset}
                className="px-5 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white rounded-xl text-xs sm:text-sm font-bold font-heading transition inline-flex items-center gap-2 shadow-xs cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {quickUnlocking
                    ? "Activating Preset..."
                    : "Use Recommended Preset & Unlock Now"}
                </span>
              </button>
            )}
            <Link
              to={settingsUrl}
              onClick={onClose}
              className={
                effectiveOrgType === "higher"
                  ? "px-5 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs sm:text-sm font-bold font-heading transition inline-flex items-center gap-2 shadow-xs"
                  : "px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] text-slate-700 dark:text-slate-200 rounded-xl text-xs sm:text-sm font-bold font-heading transition inline-flex items-center gap-1.5"
              }
            >
              <Settings2 className="w-4 h-4" />
              <span>
                {effectiveOrgType === "higher"
                  ? "Add Catalogue Courses in Settings"
                  : "Customise in Settings"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </>
        ) : (
          <button
            type="button"
            disabled={notified}
            onClick={handleNotifyAdmins}
            className="px-5 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white rounded-xl text-xs sm:text-sm font-bold font-heading transition inline-flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            <span>
              {notified ? "School Admin Notified" : "Notify School Admin"}
            </span>
          </button>
        )}

        {variant === "modal" && onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-xs sm:text-sm font-bold font-heading transition cursor-pointer"
          >
            Close
          </button>
        ) : (
          <Link
            to="/dashboard"
            className="px-4 py-2.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-xl text-xs sm:text-sm font-bold font-heading transition"
          >
            Back to Dashboard
          </Link>
        )}
      </div>
    </div>
  );

  if (variant === "modal") {
    return (
      <div className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
        {cardBody}
      </div>
    );
  }

  return <div className="w-full flex justify-center py-4">{cardBody}</div>;
};

interface AcademicSetupDashboardReminderProps {
  organization: Organization;
}

export const AcademicSetupDashboardReminder: React.FC<
  AcademicSetupDashboardReminderProps
> = ({ organization }) => {
  const { currentUser, updateCurrentUser } = useAuth();
  const {
    organizations,
    orgMembers,
    allUsers,
    addNotification,
    updateOrganization,
  } = useAppContext();
  const [notified, setNotified] = useState(false);
  const [quickUnlocking, setQuickUnlocking] = useState(false);

  const hasAdminPermission = canUserCompleteAcademicSetup(
    currentUser,
    organization,
    organizations,
    orgMembers,
  );
  const setupTitle = getAcademicSetupTitle(organization.orgType);
  const settingsUrl = buildAcademicSetupSettingsUrl(organization.id);

  const handleQuickUnlock = async () => {
    setQuickUnlocking(true);
    try {
      const effectiveType =
        organization.orgType === "higher" ? "higher" : "basic";
      const payload = buildRecommendedQuickUnlockPayload(
        organization,
        effectiveType,
        currentUser?.name,
        currentUser?.location,
        currentUser?.baseCurrency,
      );
      await updateOrganization(organization.id, payload);
      if (
        currentUser &&
        currentUser.role === "organization" &&
        (organization.ownerId === currentUser.id ||
          organization.id === currentUser.id)
      ) {
        await updateCurrentUser(payload);
      }
    } catch (err) {
      console.error("Failed to quick-unlock academic setup:", err);
    } finally {
      setQuickUnlocking(false);
    }
  };

  const handleNotifyAdmins = () => {
    if (!currentUser) return;
    const recipientIds = getOrgAdminRecipientIds(
      organization,
      orgMembers,
      allUsers,
    );
    recipientIds.forEach((uid) => {
      addNotification({
        userId: uid,
        title: "Reminder: Complete Academic Setup",
        message: `${currentUser.name || currentUser.email} requested completion of ${setupTitle} for ${organization.name} so staff can start adding courses.`,
        type: "info",
        notificationCategory: "approval_request",
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderEmail: currentUser.email,
        linkUrl: settingsUrl,
      });
    });
    setNotified(true);
  };

  return (
    <div className="bg-amber-50/90 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-800/70 rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
      <div className="flex items-start gap-3.5 max-w-3xl">
        <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-heading">
              Activate Academic Setup to Unlock Course Creation
            </h3>
            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
              • {setupTitle}
            </span>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {hasAdminPermission
              ? organization.orgType === "higher"
                ? `Add at least one Faculty, Department, Programme, and Catalogue Course in Organisation Settings for ${organization.name} to unlock the Course Creator.`
                : `Your regional setup for ${organization.name} is ready. Unlock immediately in one click or customise details in Organisation Settings anytime.`
              : `${organization.name} has not finished its ${setupTitle} yet. Courses cannot be added until an organisation administrator finishes setup.`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {hasAdminPermission ? (
          <>
            {organization.orgType !== "higher" && (
              <button
                type="button"
                disabled={quickUnlocking}
                onClick={handleQuickUnlock}
                className="px-4 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white rounded-xl text-xs font-bold font-heading transition inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {quickUnlocking
                    ? "Activating..."
                    : "Use Recommended Preset & Unlock"}
                </span>
              </button>
            )}
            <Link
              to={settingsUrl}
              className={
                organization.orgType === "higher"
                  ? "px-4 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] text-white rounded-xl text-xs font-bold font-heading transition inline-flex items-center gap-1.5 shadow-xs"
                  : "px-3.5 py-2.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-bold font-heading transition inline-flex items-center gap-1.5"
              }
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>
                {organization.orgType === "higher"
                  ? "Configure in Settings"
                  : "Customise in Settings"}
              </span>
            </Link>
          </>
        ) : (
          <button
            type="button"
            disabled={notified}
            onClick={handleNotifyAdmins}
            className="px-4 py-2.5 bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-60 text-white rounded-xl text-xs font-bold font-heading transition inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{notified ? "Admin Notified" : "Notify School Admin"}</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface AcademicContextSelectorBarProps {
  mode: "create" | "filter";
  organization: Organization;
  basicConfig?: BasicEducationConfig;
  higherConfig?: HigherEducationConfig;
  basicSelection?: BasicAcademicSelection;
  onBasicChange?: (next: BasicAcademicSelection) => void;
  higherSelection?: HigherAcademicSelection;
  onHigherChange?: (next: HigherAcademicSelection) => void;
  onApplyToTitle?: (suggestedTitle: string) => void;
  addCourseBaseUrl?: string;
  canCreateCourse?: boolean;
  sticky?: boolean;
}

export const AcademicContextSelectorBar: React.FC<
  AcademicContextSelectorBarProps
> = ({
  mode,
  organization,
  basicConfig,
  higherConfig,
  basicSelection,
  onBasicChange,
  higherSelection,
  onHigherChange,
  onApplyToTitle,
  addCourseBaseUrl = "/upload-course",
  canCreateCourse = true,
  sticky = false,
}) => {
  const { currentUser, updateCurrentUser } = useAuth();
  const { organizations, orgMembers, updateOrganization } = useAppContext();

  const isHigher = organization.orgType === "higher" && Boolean(higherConfig);
  const isBasic = organization.orgType === "basic" && Boolean(basicConfig);

  const canQuickAdd =
    mode === "create" &&
    canUserCompleteAcademicSetup(
      currentUser,
      organization,
      organizations,
      orgMembers,
    );
  const canInlineCreateOption = mode === "create";

  // Inline quick-add drawer state (eliminates ping-ponging back to Settings!)
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickAddSaving, setQuickAddSaving] = useState(false);
  const [quickAddType, setQuickAddType] = useState<string>(
    isHigher ? "faculty" : "subject",
  );
  const [quickAddValue, setQuickAddValue] = useState("");
  const [quickAddSecondary, setQuickAddSecondary] = useState("B.Sc");
  const [quickAddNotice, setQuickAddNotice] = useState<string | null>(null);

  // Basic Ed derived lists
  const basicSessions = useMemo(
    () => basicConfig?.sessions || [],
    [basicConfig],
  );
  const basicClasses = useMemo(
    () => basicConfig?.classes || [],
    [basicConfig],
  );
  const activeBasicSession = useMemo(
    () =>
      basicSessions.find(
        (s) =>
          s.id ===
          (basicSelection?.sessionId ||
            (mode === "create" ? basicConfig?.activeSessionId : "")),
      ) || (mode === "create" ? basicSessions[0] : undefined),
    [
      basicSessions,
      basicSelection?.sessionId,
      basicConfig?.activeSessionId,
      mode,
    ],
  );
  const basicTerms = useMemo(
    () =>
      activeBasicSession?.terms ||
      basicSessions.find((s) => s.id === basicConfig?.activeSessionId)?.terms ||
      basicSessions[0]?.terms ||
      [],
    [activeBasicSession, basicSessions, basicConfig?.activeSessionId],
  );
  const activeBasicClass = useMemo(
    () => basicClasses.find((c) => c.id === basicSelection?.classId),
    [basicClasses, basicSelection?.classId],
  );
  const basicArms = activeBasicClass?.arms || [];
  const basicSubjects = activeBasicClass?.subjects || [];

  // Higher Ed derived lists
  const labels = higherConfig?.labels;
  const higherSessions = useMemo(
    () => higherConfig?.sessions || [],
    [higherConfig],
  );
  const higherFaculties = useMemo(
    () => higherConfig?.faculties || [],
    [higherConfig],
  );
  const activeHigherSession = useMemo(
    () =>
      higherSessions.find(
        (s) =>
          s.id ===
          (higherSelection?.sessionId ||
            (mode === "create" ? higherConfig?.activeSessionId : "")),
      ) || (mode === "create" ? higherSessions[0] : undefined),
    [
      higherSessions,
      higherSelection?.sessionId,
      higherConfig?.activeSessionId,
      mode,
    ],
  );
  const higherPeriods = useMemo(
    () =>
      activeHigherSession?.periods ||
      higherSessions.find((s) => s.id === higherConfig?.activeSessionId)
        ?.periods ||
      higherSessions[0]?.periods ||
      [],
    [activeHigherSession, higherSessions, higherConfig?.activeSessionId],
  );
  const activeFaculty = useMemo(
    () => higherFaculties.find((f) => f.id === higherSelection?.facultyId),
    [higherFaculties, higherSelection?.facultyId],
  );
  const higherDepartments = useMemo(
    () => activeFaculty?.departments || [],
    [activeFaculty],
  );
  const activeDepartment = useMemo(
    () =>
      higherDepartments.find((d) => d.id === higherSelection?.departmentId),
    [higherDepartments, higherSelection?.departmentId],
  );
  const higherPrograms = useMemo(
    () => activeDepartment?.programs || [],
    [activeDepartment],
  );
  const activeProgram = useMemo(
    () => higherPrograms.find((p) => p.id === higherSelection?.programId),
    [higherPrograms, higherSelection?.programId],
  );
  const higherLevels = activeProgram?.levels || [];
  const higherCourses = useMemo(() => {
    if (!activeProgram) return [];
    return (activeProgram.courses || []).filter((c) => {
      const levelMatch =
        !higherSelection?.level || c.level === higherSelection.level;
      const periodMatch =
        !higherSelection?.periodId ||
        !c.periodIndex ||
        higherPeriods.findIndex((p) => p.id === higherSelection.periodId) +
          1 ===
          c.periodIndex;
      return levelMatch && periodMatch;
    });
  }, [
    activeProgram,
    higherSelection?.level,
    higherSelection?.periodId,
    higherPeriods,
  ]);
  const activeCatalogCourse = useMemo(
    () =>
      (activeProgram?.courses || []).find(
        (c) => c.id === higherSelection?.catalogCourseId,
      ),
    [activeProgram, higherSelection?.catalogCourseId],
  );

  if (!isBasic && !isHigher) return null;

  const persistOrgAcademicPatch = async (patch: Record<string, unknown>) => {
    await updateOrganization(organization.id, patch);
    if (
      currentUser &&
      currentUser.role === "organization" &&
      (organization.ownerId === currentUser.id ||
        organization.id === currentUser.id)
    ) {
      await updateCurrentUser(patch);
    }
  };

  const handleQuickAddSubmit = async () => {
    const val = quickAddValue.trim();
    if (!val) return;
    setQuickAddSaving(true);
    setQuickAddNotice(null);
    try {
      const nowIso = new Date().toISOString();
      if (isBasic && basicConfig && basicSelection && onBasicChange) {
        if (quickAddType === "class") {
          const newId = `cls_${Date.now()}`;
          const nextClasses = [
            ...basicConfig.classes,
            {
              id: newId,
              name: val,
              stage: activeBasicClass?.stage || "General",
              order: basicConfig.classes.length + 1,
              arms: [
                { id: `${newId}_a`, name: "A" },
                { id: `${newId}_b`, name: "B" },
              ],
              subjects: [
                { id: `${newId}_math`, name: "Mathematics", isCore: true },
                { id: `${newId}_eng`, name: "English", isCore: true },
              ],
            },
          ];
          await persistOrgAcademicPatch({
            basicEducationConfig: {
              ...basicConfig,
              curriculumMode: "custom",
              classes: nextClasses,
              updatedAt: nowIso,
            },
          });
          onBasicChange({
            ...basicSelection,
            classId: newId,
            armId: `${newId}_a`,
            subjectName: "",
          });
          setQuickAddNotice(`Added class "${val}" and selected it.`);
        } else if (quickAddType === "subject" && activeBasicClass) {
          const newSubId = `sub_${Date.now()}`;
          const nextClasses = basicConfig.classes.map((cls) =>
            cls.id === activeBasicClass.id
              ? {
                  ...cls,
                  subjects: [
                    ...cls.subjects,
                    { id: newSubId, name: val, isCore: true },
                  ],
                }
              : cls,
          );
          await persistOrgAcademicPatch({
            basicEducationConfig: {
              ...basicConfig,
              curriculumMode: "custom",
              classes: nextClasses,
              updatedAt: nowIso,
            },
          });
          onBasicChange({
            ...basicSelection,
            subjectName: val,
          });
          setQuickAddNotice(
            `Added subject "${val}" to ${activeBasicClass.name}.`,
          );
        } else if (quickAddType === "arm" && activeBasicClass) {
          const newArmId = `arm_${Date.now()}`;
          const nextClasses = basicConfig.classes.map((cls) =>
            cls.id === activeBasicClass.id
              ? {
                  ...cls,
                  arms: [...cls.arms, { id: newArmId, name: val }],
                }
              : cls,
          );
          await persistOrgAcademicPatch({
            basicEducationConfig: {
              ...basicConfig,
              curriculumMode: "custom",
              classes: nextClasses,
              updatedAt: nowIso,
            },
          });
          onBasicChange({
            ...basicSelection,
            armId: newArmId,
          });
          setQuickAddNotice(`Added arm "${val}" to ${activeBasicClass.name}.`);
        }
      } else if (isHigher && higherConfig && higherSelection && onHigherChange) {
        if (quickAddType === "faculty") {
          const facId = `fac_${Date.now()}`;
          const nextConfig: HigherEducationConfig = {
            ...higherConfig,
            faculties: [
              ...higherConfig.faculties,
              {
                id: facId,
                name: val,
                unitType: higherConfig.labels.facultyLabel,
                departments: [],
              },
            ],
            updatedAt: nowIso,
          };
          await persistOrgAcademicPatch({ higherEducationConfig: nextConfig });
          onHigherChange({
            ...higherSelection,
            facultyId: facId,
            departmentId: "",
            programId: "",
            level: "",
            catalogCourseId: "",
          });
          setQuickAddNotice(
            `Added ${higherConfig.labels.facultyLabel} "${val}".`,
          );
        } else if (quickAddType === "department" && activeFaculty) {
          const deptId = `dept_${Date.now()}`;
          const nextConfig: HigherEducationConfig = {
            ...higherConfig,
            faculties: higherConfig.faculties.map((f) =>
              f.id === activeFaculty.id
                ? {
                    ...f,
                    departments: [
                      ...f.departments,
                      {
                        id: deptId,
                        name: val,
                        code: val.slice(0, 3).toUpperCase(),
                        programs: [],
                      },
                    ],
                  }
                : f,
            ),
            updatedAt: nowIso,
          };
          await persistOrgAcademicPatch({ higherEducationConfig: nextConfig });
          onHigherChange({
            ...higherSelection,
            departmentId: deptId,
            programId: "",
            level: "",
            catalogCourseId: "",
          });
          setQuickAddNotice(
            `Added ${higherConfig.labels.departmentLabel} "${val}".`,
          );
        } else if (
          quickAddType === "program" &&
          activeFaculty &&
          activeDepartment
        ) {
          const progId = `prog_${Date.now()}`;
          const defaultLevels = ["100L", "200L", "300L", "400L"];
          const award = quickAddSecondary.trim() || "B.Sc";
          const nextConfig: HigherEducationConfig = {
            ...higherConfig,
            faculties: higherConfig.faculties.map((f) =>
              f.id === activeFaculty.id
                ? {
                    ...f,
                    departments: f.departments.map((d) =>
                      d.id === activeDepartment.id
                        ? {
                            ...d,
                            programs: [
                              ...d.programs,
                              {
                                id: progId,
                                name: val,
                                degreeAward: award,
                                durationYears: defaultLevels.length,
                                levels: defaultLevels,
                                minCreditsPerPeriod: 15,
                                maxCreditsPerPeriod: 24,
                                graduationMinCredits: 120,
                                courses: [],
                              },
                            ],
                          }
                        : d,
                    ),
                  }
                : f,
            ),
            updatedAt: nowIso,
          };
          await persistOrgAcademicPatch({ higherEducationConfig: nextConfig });
          onHigherChange({
            ...higherSelection,
            programId: progId,
            level: defaultLevels[0],
            catalogCourseId: "",
          });
          setQuickAddNotice(`Added ${award} ${val}.`);
        } else if (
          quickAddType === "course" &&
          activeFaculty &&
          activeDepartment &&
          activeProgram
        ) {
          const courseId = `hc_${Date.now()}`;
          const code =
            quickAddSecondary.trim().toUpperCase() ||
            `${(activeDepartment.code || "CRS").slice(0, 3)} 101`;
          const level =
            higherSelection.level || activeProgram.levels?.[0] || "100L";
          const periodIdx = Math.max(
            1,
            higherPeriods.findIndex((p) => p.id === higherSelection.periodId) +
              1,
          );
          const nextConfig: HigherEducationConfig = {
            ...higherConfig,
            faculties: higherConfig.faculties.map((f) =>
              f.id === activeFaculty.id
                ? {
                    ...f,
                    departments: f.departments.map((d) =>
                      d.id === activeDepartment.id
                        ? {
                            ...d,
                            programs: d.programs.map((p) =>
                              p.id === activeProgram.id
                                ? {
                                    ...p,
                                    courses: [
                                      ...p.courses,
                                      {
                                        id: courseId,
                                        code,
                                        title: val,
                                        creditUnits: 3,
                                        category:
                                          "core" as HigherCourseCategory,
                                        level,
                                        periodIndex: periodIdx,
                                        prerequisiteCodes: [],
                                      },
                                    ],
                                  }
                                : p,
                            ),
                          }
                        : d,
                    ),
                  }
                : f,
            ),
            updatedAt: nowIso,
          };
          await persistOrgAcademicPatch({ higherEducationConfig: nextConfig });
          onHigherChange({
            ...higherSelection,
            catalogCourseId: courseId,
          });
          if (onApplyToTitle) {
            onApplyToTitle(`${code} — ${val}`);
          }
          setQuickAddNotice(`Added catalogue course ${code} — ${val}.`);
        }
      }
      setQuickAddValue("");
    } catch (err) {
      console.error("Failed to quick-add academic item:", err);
    } finally {
      setQuickAddSaving(false);
    }
  };

  const buildPrefilledAddCourseUrl = () => {
    const params = new URLSearchParams();
    params.set("orgId", organization.id);
    if (isBasic && basicSelection) {
      if (basicSelection.sessionId)
        params.set("sessionId", basicSelection.sessionId);
      if (basicSelection.classId) params.set("classId", basicSelection.classId);
      if (basicSelection.armId) params.set("armId", basicSelection.armId);
      if (basicSelection.termId) params.set("termId", basicSelection.termId);
      if (basicSelection.subjectName)
        params.set("subject", basicSelection.subjectName);
    }
    if (isHigher && higherSelection) {
      if (higherSelection.sessionId)
        params.set("sessionId", higherSelection.sessionId);
      if (higherSelection.facultyId)
        params.set("facultyId", higherSelection.facultyId);
      if (higherSelection.departmentId)
        params.set("deptId", higherSelection.departmentId);
      if (higherSelection.programId)
        params.set("programId", higherSelection.programId);
      if (higherSelection.level) params.set("level", higherSelection.level);
      if (higherSelection.periodId)
        params.set("periodId", higherSelection.periodId);
      if (higherSelection.catalogCourseId) {
        params.set("catalogCourseId", higherSelection.catalogCourseId);
      }
    }
    return `${addCourseBaseUrl}?${params.toString()}`;
  };

  const hasActiveFilter = isBasic
    ? Boolean(
        basicSelection?.sessionId ||
          basicSelection?.classId ||
          basicSelection?.armId ||
          basicSelection?.termId ||
          basicSelection?.subjectName,
      )
    : Boolean(
        higherSelection?.sessionId ||
          higherSelection?.facultyId ||
          higherSelection?.departmentId ||
          higherSelection?.programId ||
          higherSelection?.level ||
          higherSelection?.periodId ||
          higherSelection?.catalogCourseId,
      );

  const handleReset = () => {
    if (isBasic && onBasicChange) {
      onBasicChange({
        sessionId:
          mode === "create"
            ? basicConfig?.activeSessionId || basicSessions[0]?.id || ""
            : "",
        classId: "",
        armId: "",
        termId: "",
        subjectName: "",
      });
    } else if (isHigher && onHigherChange) {
      onHigherChange({
        sessionId:
          mode === "create"
            ? higherConfig?.activeSessionId || higherSessions[0]?.id || ""
            : "",
        facultyId: "",
        departmentId: "",
        programId: "",
        level: "",
        periodId: "",
        catalogCourseId: "",
      });
    }
  };

  const suggestedTitle = isBasic
    ? (() => {
        if (!activeBasicClass) return "";
        const arm = basicArms.find((a) => a.id === basicSelection?.armId);
        const subj = basicSelection?.subjectName;
        return buildBasicCourseTitle(activeBasicClass.name, subj, arm?.name);
      })()
    : activeCatalogCourse
      ? `${activeCatalogCourse.code} — ${activeCatalogCourse.title}`
      : "";

  const selectClass =
    "w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40 focus:border-[#0078d4] transition disabled:opacity-50";

  return (
    <div
      className={`${
        sticky ? "sticky top-[68px] z-30" : ""
      } bg-white/95 dark:bg-slate-800/95 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-2xl p-4 shadow-xs space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isHigher ? (
            <GraduationCap className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
          ) : (
            <BookOpen className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
          )}
          <span className="text-xs font-extrabold text-slate-900 dark:text-white font-heading">
            {mode === "create"
              ? `Academic Placement (${organization.name})`
              : `Academic Context Filter — ${organization.name}`}
          </span>
          <span className="hidden md:inline-flex items-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Layers className="w-3 h-3 mr-1" />
            {isHigher
              ? `Session → ${labels?.facultyLabel || "Faculty"} → ${labels?.departmentLabel || "Department"} → ${labels?.programLabel || "Programme"} → ${labels?.levelLabel || "Level"} → ${labels?.periodLabel || "Semester"}`
              : "Session → Level / Class → Term → Subject"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canQuickAdd && (
            <button
              type="button"
              onClick={() => {
                setShowQuickAdd((v) => !v);
                setQuickAddNotice(null);
                if (!showQuickAdd) {
                  if (isBasic) {
                    setQuickAddType(activeBasicClass ? "subject" : "class");
                  } else if (isHigher) {
                    if (!activeFaculty) setQuickAddType("faculty");
                    else if (!activeDepartment) setQuickAddType("department");
                    else if (!activeProgram) setQuickAddType("program");
                    else setQuickAddType("course");
                  }
                }
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:border-[#0078d4] transition cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>{showQuickAdd ? "Close Quick Add" : "Add Missing..."}</span>
            </button>
          )}
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#0078d4] hover:bg-white/70 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
          {mode === "create" && !isBasic && suggestedTitle && onApplyToTitle && (
            <button
              type="button"
              onClick={() => onApplyToTitle(suggestedTitle)}
              className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 border border-[#0078d4]/30 text-[11px] font-bold text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#0078d4] hover:text-white transition cursor-pointer"
            >
              Use as Course Title
            </button>
          )}
          {mode === "filter" && canCreateCourse && (
            <Link
              to={buildPrefilledAddCourseUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold font-heading transition shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {hasActiveFilter ? "Add Course for Selection" : "Add Course"}
              </span>
            </Link>
          )}
        </div>
      </div>

      {/* Inline Quick-Add Drawer (No more ping-ponging back to Settings!) */}
      {(canQuickAdd || canInlineCreateOption) && showQuickAdd && (
        <div className="rounded-xl bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={quickAddType}
              onChange={(e) => {
                setQuickAddType(e.target.value);
                setQuickAddValue("");
                if (e.target.value === "program") setQuickAddSecondary("B.Sc");
                else if (e.target.value === "course") setQuickAddSecondary("");
              }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              {isBasic ? (
                <>
                  <option value="subject" disabled={!activeBasicClass}>
                    Add Subject{" "}
                    {activeBasicClass
                      ? `to ${activeBasicClass.name}`
                      : "(Select Class First)"}
                  </option>
                  <option value="class">Add New Level / Class</option>
                  <option value="arm" disabled={!activeBasicClass}>
                    Add Arm{" "}
                    {activeBasicClass
                      ? `to ${activeBasicClass.name}`
                      : "(Select Class First)"}
                  </option>
                </>
              ) : (
                <>
                  <option value="faculty">
                    Add {labels?.facultyLabel || "Faculty"}
                  </option>
                  <option value="department" disabled={!activeFaculty}>
                    Add {labels?.departmentLabel || "Department"}{" "}
                    {activeFaculty
                      ? `in ${activeFaculty.name}`
                      : "(Pick Faculty)"}
                  </option>
                  <option value="program" disabled={!activeDepartment}>
                    Add {labels?.programLabel || "Programme"}{" "}
                    {activeDepartment
                      ? `in ${activeDepartment.name}`
                      : "(Pick Dept)"}
                  </option>
                  <option value="course" disabled={!activeProgram}>
                    Add Catalogue Course{" "}
                    {activeProgram
                      ? `in ${activeProgram.name}`
                      : "(Pick Programme)"}
                  </option>
                </>
              )}
            </select>

            {isHigher && quickAddType === "program" && (
              <input
                type="text"
                value={quickAddSecondary}
                onChange={(e) => setQuickAddSecondary(e.target.value)}
                placeholder="B.Sc / HND"
                className="w-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-bold"
              />
            )}

            {isHigher && quickAddType === "course" && (
              <input
                type="text"
                value={quickAddSecondary}
                onChange={(e) => setQuickAddSecondary(e.target.value)}
                placeholder="Code (e.g. CSC 201)"
                className="w-32 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono"
              />
            )}

            <input
              type="text"
              value={quickAddValue}
              onChange={(e) => setQuickAddValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleQuickAddSubmit()}
              placeholder={
                isBasic
                  ? quickAddType === "class"
                    ? "Class name (e.g. Grade 10)"
                    : quickAddType === "arm"
                      ? "Arm name (e.g. Gold)"
                      : "Subject name (e.g. Robotics)"
                  : quickAddType === "faculty"
                    ? `New ${labels?.facultyLabel || "Faculty"} name...`
                    : quickAddType === "department"
                      ? `New ${labels?.departmentLabel || "Department"} name...`
                      : quickAddType === "program"
                        ? `New ${labels?.programLabel || "Programme"} name...`
                        : "Course title..."
              }
              className="flex-1 min-w-[160px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
            />

            <button
              type="button"
              disabled={quickAddSaving || !quickAddValue.trim()}
              onClick={handleQuickAddSubmit}
              className="px-3 py-1.5 rounded-lg bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{quickAddSaving ? "Saving..." : "Save & Select"}</span>
            </button>
          </div>
          {quickAddNotice && (
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              {quickAddNotice}
            </p>
          )}
        </div>
      )}

      {/* BASIC EDUCATION CASCADING BAR */}
      {isBasic && basicSelection && onBasicChange && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
              1. Session{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={
                basicSelection.sessionId ||
                (mode === "create" ? activeBasicSession?.id || "" : "")
              }
              onChange={(e) =>
                onBasicChange({
                  ...basicSelection,
                  sessionId: e.target.value,
                  termId: "",
                })
              }
              className={selectClass}
            >
              {mode === "filter" && <option value="">All Sessions</option>}
              {basicSessions.map((ses) => (
                <option key={ses.id} value={ses.id}>
                  {ses.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
              2. Level / Class{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={basicSelection.classId}
              onChange={(e) => {
                const nextClassId = e.target.value;
                const cls = basicClasses.find((c) => c.id === nextClassId);
                onBasicChange({
                  ...basicSelection,
                  classId: nextClassId,
                  armId: mode === "create" ? cls?.arms?.[0]?.id || "" : "",
                  subjectName: "",
                });
              }}
              className={selectClass}
            >
              <option value="">
                {mode === "create"
                  ? "Select Level / Class"
                  : "All Levels / Classes"}
              </option>
              {basicClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.stage})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
              3. Term
            </label>
            <select
              value={basicSelection.termId}
              onChange={(e) =>
                onBasicChange({
                  ...basicSelection,
                  termId: e.target.value,
                })
              }
              className={selectClass}
            >
              <option value="">
                {mode === "create"
                  ? `All Terms (${basicTerms.length} Per-Term Syllabus)`
                  : "All Terms"}
              </option>
              {basicTerms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
              4. Subject{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={basicSelection.subjectName}
              disabled={!activeBasicClass}
              onChange={(e) => {
                if (e.target.value === "__add_new_subject__") {
                  setQuickAddType("subject");
                  setQuickAddValue("");
                  setQuickAddNotice(null);
                  setShowQuickAdd(true);
                  return;
                }
                onBasicChange({
                  ...basicSelection,
                  subjectName: e.target.value,
                });
              }}
              className={selectClass}
            >
              <option value="">
                {activeBasicClass
                  ? mode === "create"
                    ? "Select Subject"
                    : "All Subjects"
                  : "Select Level First"}
              </option>
              {basicSubjects.map((subj) => (
                <option key={subj.id} value={subj.name}>
                  {subj.name}
                </option>
              ))}
              {activeBasicClass && (canQuickAdd || canInlineCreateOption) && (
                <option value="__add_new_subject__">
                  + Add New Subject...
                </option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading">
              5. Arm / Stream
            </label>
            <select
              value={basicSelection.armId}
              disabled={!activeBasicClass}
              onChange={(e) =>
                onBasicChange({
                  ...basicSelection,
                  armId: e.target.value,
                })
              }
              className={selectClass}
            >
              <option value="">
                {mode === "create" && basicArms.length > 0
                  ? `All Arms (Creates ${basicArms.length} separate ${basicArms.length === 1 ? "course" : "courses"})`
                  : "All Arms"}
              </option>
              {basicArms.map((arm) => (
                <option key={arm.id} value={arm.id}>
                  {arm.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {isBasic &&
        mode === "create" &&
        activeBasicClass &&
        basicSelection &&
        !basicSelection.armId &&
        basicArms.length > 1 && (
          <p className="text-[11px] font-semibold text-[#0078d4] dark:text-[#04a4ec] bg-[#f0f7fd] dark:bg-[#0f2231] border border-[#b8daf4] dark:border-[#254b68] rounded-xl px-3 py-2">
            Creating for <strong>All Arms</strong> will automatically create{" "}
            <strong>{basicArms.length} separate courses</strong> (
            {basicArms.map((a) => `${activeBasicClass.name} (${a.name})`).join(", ")})
            so students only see and access their own assigned class arm.
          </p>
        )}

      {/* HIGHER EDUCATION CASCADING BAR */}
      {isHigher && higherSelection && onHigherChange && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              1. Session{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={
                higherSelection.sessionId ||
                (mode === "create" ? activeHigherSession?.id || "" : "")
              }
              onChange={(e) =>
                onHigherChange({
                  ...higherSelection,
                  sessionId: e.target.value,
                  periodId: "",
                })
              }
              className={selectClass}
            >
              {mode === "filter" && <option value="">All Sessions</option>}
              {higherSessions.map((ses) => (
                <option key={ses.id} value={ses.id}>
                  {ses.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              2. {labels?.facultyLabel || "Faculty"}{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={higherSelection.facultyId}
              onChange={(e) =>
                onHigherChange({
                  ...higherSelection,
                  facultyId: e.target.value,
                  departmentId: "",
                  programId: "",
                  level: "",
                  catalogCourseId: "",
                })
              }
              className={selectClass}
            >
              <option value="">
                {mode === "create"
                  ? `Select ${labels?.facultyLabel || "Faculty"}`
                  : `All ${labels?.facultyLabel || "Faculties"}`}
              </option>
              {higherFaculties.map((fac) => (
                <option key={fac.id} value={fac.id}>
                  {fac.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              3. {labels?.departmentLabel || "Department"}{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={higherSelection.departmentId}
              disabled={!activeFaculty}
              onChange={(e) =>
                onHigherChange({
                  ...higherSelection,
                  departmentId: e.target.value,
                  programId: "",
                  level: "",
                  catalogCourseId: "",
                })
              }
              className={selectClass}
            >
              <option value="">
                {activeFaculty
                  ? mode === "create"
                    ? `Select ${labels?.departmentLabel || "Dept"}`
                    : `All ${labels?.departmentLabel || "Depts"}`
                  : "Pick Faculty"}
              </option>
              {higherDepartments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              4. {labels?.programLabel || "Programme"}{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={higherSelection.programId}
              disabled={!activeDepartment}
              onChange={(e) =>
                onHigherChange({
                  ...higherSelection,
                  programId: e.target.value,
                  level: "",
                  catalogCourseId: "",
                })
              }
              className={selectClass}
            >
              <option value="">
                {activeDepartment
                  ? mode === "create"
                    ? `Select ${labels?.programLabel || "Programme"}`
                    : `All ${labels?.programLabel || "Programmes"}`
                  : "Pick Dept"}
              </option>
              {higherPrograms.map((prog) => (
                <option key={prog.id} value={prog.id}>
                  {prog.degreeAward} {prog.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              5. {labels?.levelLabel || "Level"}
            </label>
            <select
              value={higherSelection.level}
              disabled={!activeProgram}
              onChange={(e) =>
                onHigherChange({
                  ...higherSelection,
                  level: e.target.value,
                  catalogCourseId: "",
                })
              }
              className={selectClass}
            >
              <option value="">
                {activeProgram
                  ? mode === "create"
                    ? `Select ${labels?.levelLabel || "Level"}`
                    : `All ${labels?.levelLabel || "Levels"}`
                  : "Pick Programme"}
              </option>
              {higherLevels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              6. {labels?.periodLabel || "Semester"}
            </label>
            <select
              value={higherSelection.periodId}
              onChange={(e) =>
                onHigherChange({
                  ...higherSelection,
                  periodId: e.target.value,
                  catalogCourseId: "",
                })
              }
              className={selectClass}
            >
              <option value="">
                {mode === "create"
                  ? `Select ${labels?.periodLabel || "Semester"}`
                  : `All ${labels?.periodLabel || "Periods"}`}
              </option>
              {higherPeriods.map((per) => (
                <option key={per.id} value={per.id}>
                  {per.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 font-heading truncate">
              7. Catalogue{" "}
              {mode === "create" && <span className="text-red-500">*</span>}
            </label>
            <select
              value={higherSelection.catalogCourseId}
              disabled={!activeProgram || (activeProgram.courses || []).length === 0}
              onChange={(e) => {
                const nextCatalogId = e.target.value;
                onHigherChange({
                  ...higherSelection,
                  catalogCourseId: nextCatalogId,
                });
                const picked = (activeProgram?.courses || []).find(
                  (c) => c.id === nextCatalogId,
                );
                if (picked && mode === "create" && onApplyToTitle) {
                  onApplyToTitle(`${picked.code} — ${picked.title}`);
                }
              }}
              className={selectClass}
            >
              <option value="">
                {!activeProgram
                  ? "Pick Programme"
                  : (activeProgram.courses || []).length === 0
                    ? "No Preset Courses in Programme"
                    : mode === "create"
                      ? "Select Preset Course"
                      : "All Catalogue Courses"}
              </option>
              {(higherCourses.length > 0
                ? higherCourses
                : activeProgram?.courses || []
              ).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title} ({c.creditUnits}{" "}
                  {labels?.creditUnitLabel || "Units"})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {isHigher &&
        mode === "create" &&
        activeProgram &&
        (activeProgram.courses || []).length === 0 && (
          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl px-3 py-2">
            No preset courses exist yet for{" "}
            <strong>
              {activeProgram.degreeAward} {activeProgram.name}
            </strong>
            . Add at least one catalogue course for this programme in Organisation
            Settings before publishing.
          </p>
        )}

      {/* Selected Catalog Course Summary for Higher Ed */}
      {isHigher && activeCatalogCourse && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 pt-0.5">
          <span>
            Code:{" "}
            <strong className="font-mono text-slate-900 dark:text-white">
              {activeCatalogCourse.code}
            </strong>
          </span>
          <span>
            {labels?.creditUnitLabel || "Credit Units"}:{" "}
            <strong className="tabular-nums text-slate-900 dark:text-white">
              {activeCatalogCourse.creditUnits}
            </strong>
          </span>
          <span>
            Category:{" "}
            <strong className="uppercase text-[#0078d4] dark:text-[#04a4ec]">
              {activeCatalogCourse.category}
            </strong>
          </span>
          {activeProgram && (
            <span>
              Award:{" "}
              <strong className="text-slate-900 dark:text-white">
                {activeProgram.degreeAward} {activeProgram.name}
              </strong>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
