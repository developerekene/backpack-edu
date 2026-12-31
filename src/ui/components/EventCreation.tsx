import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Building2,
  Type,
  AlignLeft,
  CalendarDays,
  Clock,
  MapPin,
  BookOpen,
  CalendarPlus,
  Lock,
  AlertCircle,
  ChevronDown,
  Save,
  UserCheck,
  Radio,
  Shield,
  Tag,
  Image as ImageIcon,
  Upload,
  Repeat,
  Infinity as InfinityIcon,
  Trash2,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext, userToCreator } from "../../store/EventContext";
import type { AppEvent } from "../../store/EventContext";
import type {
  EventBannerSize,
  EventFormatCategory,
  EventScheduleType,
  EventVisibilityType,
} from "../../types";
import {
  EVENT_BANNER_SIZE_OPTIONS,
  EVENT_FORMAT_OPTIONS,
  getEventBannerClasses,
  normaliseEventBannerSize,
  normaliseEventFormat,
  normaliseEventType,
} from "../../lib/eventMeta";
import {
  WEEKDAY_OPTIONS,
  computeDurationMinutesFromTimes,
  computeEndTime24FromDuration,
  formatLocalDateYmd,
  normaliseScheduleType,
  parseLocalDateYmd,
  resolveEventDurationMinutes,
  splitDurationHoursMinutes,
} from "../../lib/eventSchedule";
import { compressBannerImage } from "../../lib/upload";
import { matchesOrgIdentifier } from "../../lib/eventEligibility";
import { isSuperAdminUser } from "../../lib/approval";

/* ============================================================= */
/* Props                                                         */
/* ============================================================= */

interface EventCreationProps {
  /** Optional — defaults to true so the parent can render it conditionally. */
  isOpen?: boolean;
  /** Pass an existing event to edit it instead of creating a new one. */
  event?: AppEvent;
  onClose: () => void;
  /** Fired after the event is created or updated. */
  onCreated?: (event: AppEvent) => void;
}

/* ============================================================= */
/* Helpers                                                       */
/* ============================================================= */

const inputBase =
  "w-full rounded-xl border bg-white dark:bg-slate-800/70 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 focus:border-[#0078d4] transition";

const borderFor = (error?: string) =>
  error
    ? "border-red-400 dark:border-red-500/60"
    : "border-slate-200 dark:border-slate-700 focus:border-[#0078d4]";

/** Convert a 24h "14:30" input value into a friendly "2:30 PM" label. */
const to12Hour = (value: string): string => {
  const [hoursRaw, minutesRaw] = value.split(":");
  const hours = Number(hoursRaw);
  if (Number.isNaN(hours)) return value;
  const suffix = hours >= 12 ? "PM" : "AM";
  const normalised = hours % 12 === 0 ? 12 : hours % 12;
  return `${normalised}:${minutesRaw ?? "00"} ${suffix}`;
};

/** Convert a stored "2:30 PM" label back into a 24h "14:30" input value. */
const to24Hour = (value: string): string => {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return "";
  let hours = Number(match[1]);
  const minutes = match[2];
  const suffix = match[3]?.toUpperCase();
  if (suffix === "PM" && hours < 12) hours += 12;
  if (suffix === "AM" && hours === 12) hours = 0;
  return `${String(hours).padStart(2, "0")}:${minutes}`;
};

/* ============================================================= */
/* Field wrapper                                                 */
/* ============================================================= */

interface FieldProps {
  label: string;
  htmlFor: string;
  icon: React.ComponentType<{ className?: string }>;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

const Field: React.FC<FieldProps> = ({
  label,
  htmlFor,
  icon: Icon,
  required,
  error,
  hint,
  children,
}) => (
  <div>
    <label
      htmlFor={htmlFor}
      className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
    >
      {label} {required && <span className="text-red-500">*</span>}
    </label>

    <div className="relative">
      <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
      {children}
    </div>

    {hint && !error && (
      <p className="mt-1 text-[11px] text-slate-400">{hint}</p>
    )}
    {error && (
      <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-red-500">
        <AlertCircle className="w-3 h-3" /> {error}
      </p>
    )}
  </div>
);

/* ============================================================= */
/* Modal                                                         */
/* ============================================================= */

export const EventCreation: React.FC<EventCreationProps> = ({
  isOpen = true,
  event: existingEvent,
  onClose,
  onCreated,
}) => {
  const { currentUser } = useAuth();
  const { courses, organizations, allUsers, orgMembers } = useAppContext();
  const { addEvent, updateEvent } = useEventContext();

  const isEditMode = Boolean(existingEvent);
  const EVENT_DRAFT_KEY = "bp_draft_event_creation";

  const isOrganizationOrSuperAdmin =
    currentUser?.role === "organization" ||
    currentUser?.role === "super_admin" ||
    currentUser?.email?.toLowerCase() === "ekenehq@gmail.com";

  const isInstructor = currentUser?.role === "instructor" && !isOrganizationOrSuperAdmin;
  const canCreateEvent = isOrganizationOrSuperAdmin || isInstructor;

  const getEventDraft = () => {
    try {
      const raw = localStorage.getItem(EVENT_DRAFT_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (data && typeof data === "object") return data;
      }
    } catch (e) {
      console.error("Error loading event draft", e);
    }
    return null;
  };

  const initialDraft = !isEditMode ? getEventDraft() : null;

  const initialDurationSplit = (() => {
    if (existingEvent) {
      const mins = resolveEventDurationMinutes(existingEvent);
      return splitDurationHoursMinutes(mins ?? 60);
    }
    if (initialDraft && (typeof initialDraft.durationHours === "number" || typeof initialDraft.durationMinutes === "number")) {
      return {
        hours: Math.max(0, Math.floor(Number(initialDraft.durationHours) || 0)),
        minutes: Math.max(0, Math.min(59, Math.floor(Number(initialDraft.durationMinutes) || 0))),
      };
    }
    return { hours: 1, minutes: 0 };
  })();

  const [form, setForm] = useState(() => ({
    title: existingEvent?.title ?? initialDraft?.title ?? "",
    subject: existingEvent?.subject ?? initialDraft?.subject ?? "",
    description: existingEvent?.description ?? initialDraft?.description ?? "",
    scheduleType: (existingEvent
      ? normaliseScheduleType(existingEvent)
      : (initialDraft?.scheduleType ?? "fixed")) as EventScheduleType,
    date: existingEvent?.date ?? initialDraft?.date ?? "",
    endDate: existingEvent?.endDate ?? initialDraft?.endDate ?? "",
    time: existingEvent
      ? to24Hour(existingEvent.startTime || existingEvent.time || "")
      : (initialDraft?.time ?? ""),
    endTime: existingEvent
      ? to24Hour(existingEvent.endTime || "")
      : (initialDraft?.endTime ?? ""),
    durationHours: initialDurationSplit.hours,
    durationMinutes: initialDurationSplit.minutes,
    recurringDays: (Array.isArray(existingEvent?.recurringDays)
      ? existingEvent.recurringDays
      : Array.isArray(initialDraft?.recurringDays)
        ? initialDraft.recurringDays
        : []) as number[],
    bannerUrl: existingEvent?.bannerUrl ?? initialDraft?.bannerUrl ?? "",
    bannerSize: normaliseEventBannerSize(
      existingEvent?.bannerSize ?? initialDraft?.bannerSize,
    ) as EventBannerSize,
    location: existingEvent?.location ?? initialDraft?.location ?? "Backpack Live Room",
    eventType: (existingEvent
      ? normaliseEventType(existingEvent)
      : (initialDraft?.eventType ?? "go_live")) as EventVisibilityType,
    category: (existingEvent
      ? normaliseEventFormat(existingEvent.category)
      : (initialDraft?.category ?? "webinar")) as EventFormatCategory,
    facilitatorName:
      existingEvent?.facilitatorName ??
      initialDraft?.facilitatorName ??
      (isInstructor && currentUser?.name ? currentUser.name : ""),
    facilitatorEmail:
      existingEvent?.facilitatorEmail ??
      initialDraft?.facilitatorEmail ??
      (isInstructor && currentUser?.email ? currentUser.email : ""),
    courseId: existingEvent?.courseId
      ? existingEvent.courseId
      : existingEvent?.privateAudience === "org_affiliates"
        ? "org_affiliates"
        : initialDraft?.courseId && !initialDraft.courseId.startsWith("type:")
          ? initialDraft.courseId
          : "",
  }));

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerError, setBannerError] = useState("");
  const [isDraftRestored, setIsDraftRestored] = useState(() => Boolean(initialDraft));

  // Instructor suggestions from backend instructor accounts (never super_admin), org members, and courses
  const instructorsList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email?: string }>();
    allUsers.forEach((u) => {
      const emailLower = (u.email || "").trim().toLowerCase();
      if (
        u.role !== "instructor" ||
        u.isDeleted ||
        u.isSuspended ||
        emailLower === "ekenehq@gmail.com"
      ) {
        return;
      }
      const key = u.name.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, { id: u.id, name: u.name.trim(), email: u.email });
      }
    });
    orgMembers.forEach((m) => {
      if (m.role !== "instructor") return;
      const emailLower = (m.email || "").trim().toLowerCase();
      if (emailLower === "ekenehq@gmail.com") return;
      const key = m.name.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, {
          id: m.userId || m.id,
          name: m.name.trim(),
          email: m.email,
        });
      }
    });
    courses.forEach((c) => {
      if (c.instructorName && c.instructorName.trim()) {
        const key = c.instructorName.trim().toLowerCase();
        if (!map.has(key)) {
          const instructorEmail =
            (c as typeof c & { instructorEmail?: string }).instructorEmail || "";
          map.set(key, {
            id: c.instructorId || `inst_${key}`,
            name: c.instructorName.trim(),
            email: instructorEmail,
          });
        }
      }
    });
    return Array.from(map.values());
  }, [allUsers, orgMembers, courses]);

  // Auto-save event draft when user changes fields
  useEffect(() => {
    if (!isOpen || isEditMode) return;
    const isAnyFieldFilled =
      Boolean(form.title.trim()) ||
      Boolean(form.subject.trim()) ||
      Boolean(form.description.trim()) ||
      Boolean(form.location.trim()) ||
      Boolean(form.bannerUrl.trim());

    if (isAnyFieldFilled) {
      try {
        localStorage.setItem(EVENT_DRAFT_KEY, JSON.stringify(form));
      } catch {
        // Ignore quota errors on large embedded drafts
      }
    }
  }, [isOpen, isEditMode, form]);

  const clearEventDraft = () => {
    localStorage.removeItem(EVENT_DRAFT_KEY);
    setForm({
      title: "",
      subject: "",
      description: "",
      scheduleType: "fixed",
      date: "",
      endDate: "",
      time: "",
      endTime: "",
      durationHours: 1,
      durationMinutes: 0,
      recurringDays: [],
      bannerUrl: "",
      bannerSize: "standard" as EventBannerSize,
      location: "Backpack Live Room",
      eventType: "go_live",
      category: "webinar",
      facilitatorName: isInstructor && currentUser?.name ? currentUser.name : "",
      facilitatorEmail: isInstructor && currentUser?.email ? currentUser.email : "",
      courseId: "",
    });
    setIsDraftRestored(false);
  };

  /* Close on Escape + lock background scroll while open. */
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  /* ---- Organization / Instructor gate (block students & unauthenticated) ---- */
  if (!currentUser || !canCreateEvent) {
    return (
      <div
        className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        onClick={onClose}
      >
        <div
          className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-6 sm:p-8 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <Lock className="w-7 h-7" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">
              Authorised Organisers Only
            </h3>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Organisations and authorised hosts can create both Go Live and Private webinars, conferences, meetings, summits, and workshops.
            </p>
            <button
              onClick={onClose}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-sm font-semibold transition cursor-pointer"
            >
              Understood
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---- Resolve host organization for storageUid & Private event scoping ---- */
  const matchedOrg =
    organizations.find(
      (org) => org.ownerId === currentUser.id || org.id === currentUser.id,
    ) ||
    organizations.find(
      (org) =>
        currentUser.orgId &&
        matchesOrgIdentifier(currentUser.orgId, org.id, organizations),
    ) ||
    (() => {
      const member = orgMembers.find(
        (m) =>
          m.status === "active" &&
          ((m.userId && m.userId === currentUser.id) ||
            (currentUser.email &&
              m.email?.toLowerCase() === currentUser.email.toLowerCase())),
      );
      return member
        ? organizations.find((o) =>
            matchesOrgIdentifier(member.orgId, o.id, organizations),
          )
        : undefined;
    })();

  const organizationCourses = courses.filter(
    (course) =>
      matchesOrgIdentifier(
        course.orgId,
        matchedOrg?.id || currentUser.orgId || currentUser.id,
        organizations,
      ) ||
      course.instructorId === currentUser.id ||
      course.createdBy === currentUser.id,
  );

  const effectiveEventType: EventVisibilityType = form.eventType;

  const selectedCourse =
    effectiveEventType === "private"
      ? organizationCourses.find((c) => c.id === form.courseId)
      : undefined;
  const selectedPrivateAudience: AppEvent["privateAudience"] =
    effectiveEventType === "private"
      ? selectedCourse
        ? "course"
        : form.courseId === "org_affiliates"
          ? "org_affiliates"
          : "anyone_invited"
      : undefined;

  /* ---- Form handling ---- */
  const setField = (key: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const applyDurationToEndTime = (
    startTime24: string,
    hours: number,
    minutes: number,
    startDateYmd: string,
    scheduleType: EventScheduleType,
    currentEndDate: string,
  ): { endTime: string; endDate?: string } | null => {
    const totalMins = Math.max(0, hours) * 60 + Math.max(0, minutes);
    if (!startTime24 || totalMins <= 0) return null;
    const computed = computeEndTime24FromDuration(startTime24, totalMins);
    if (!computed) return null;
    let nextEndDate: string | undefined;
    if (scheduleType === "fixed" && startDateYmd) {
      const baseDate = parseLocalDateYmd(startDateYmd);
      if (baseDate) {
        if (computed.dayOffset > 0) {
          const shifted = new Date(
            baseDate.getFullYear(),
            baseDate.getMonth(),
            baseDate.getDate() + computed.dayOffset,
          );
          nextEndDate = formatLocalDateYmd(shifted);
        } else if (currentEndDate && currentEndDate === startDateYmd) {
          nextEndDate = startDateYmd;
        }
      }
    }
    return { endTime: computed.endTime24, endDate: nextEndDate };
  };

  const handleStartTimeChange = (nextStart: string) => {
    setForm((prev) => {
      const synced = applyDurationToEndTime(
        nextStart,
        prev.durationHours,
        prev.durationMinutes,
        prev.date,
        prev.scheduleType,
        prev.endDate,
      );
      return {
        ...prev,
        time: nextStart,
        ...(synced ? { endTime: synced.endTime } : {}),
        ...(synced?.endDate ? { endDate: synced.endDate } : {}),
      };
    });
    setErrors((prev) => {
      if (!prev.time && !prev.endTime) return prev;
      const next = { ...prev };
      delete next.time;
      delete next.endTime;
      return next;
    });
  };

  const handleEndTimeChange = (nextEnd: string) => {
    setForm((prev) => {
      let nextHours = prev.durationHours;
      let nextMinutes = prev.durationMinutes;
      if (prev.time && nextEnd) {
        const startDay = prev.scheduleType === "fixed" ? parseLocalDateYmd(prev.date) : null;
        const endDay = prev.scheduleType === "fixed" ? parseLocalDateYmd(prev.endDate || prev.date) : null;
        const dayOffset =
          startDay && endDay
            ? Math.max(0, Math.round((endDay.getTime() - startDay.getTime()) / (24 * 60 * 60 * 1000)))
            : 0;
        const diff = computeDurationMinutesFromTimes(prev.time, nextEnd, dayOffset);
        if (diff && diff > 0) {
          const split = splitDurationHoursMinutes(diff);
          nextHours = split.hours;
          nextMinutes = split.minutes;
        }
      }
      return {
        ...prev,
        endTime: nextEnd,
        durationHours: nextHours,
        durationMinutes: nextMinutes,
      };
    });
    setErrors((prev) => {
      if (!prev.endTime && !prev.duration) return prev;
      const next = { ...prev };
      delete next.endTime;
      delete next.duration;
      return next;
    });
  };

  const handleDurationChange = (nextHoursRaw: number, nextMinutesRaw: number) => {
    const clampedHours = Math.max(0, Math.min(72, Math.floor(Number.isFinite(nextHoursRaw) ? nextHoursRaw : 0)));
    const clampedMins = Math.max(0, Math.min(59, Math.floor(Number.isFinite(nextMinutesRaw) ? nextMinutesRaw : 0)));
    setForm((prev) => {
      const synced = applyDurationToEndTime(
        prev.time,
        clampedHours,
        clampedMins,
        prev.date,
        prev.scheduleType,
        prev.endDate,
      );
      return {
        ...prev,
        durationHours: clampedHours,
        durationMinutes: clampedMins,
        ...(synced ? { endTime: synced.endTime } : {}),
        ...(synced?.endDate ? { endDate: synced.endDate } : {}),
      };
    });
    setErrors((prev) => {
      if (!prev.duration && !prev.endTime) return prev;
      const next = { ...prev };
      delete next.duration;
      delete next.endTime;
      return next;
    });
  };

  const toggleRecurringDay = (day: number) => {
    setForm((prev) => {
      const exists = prev.recurringDays.includes(day);
      const nextDays = exists
        ? prev.recurringDays.filter((d) => d !== day)
        : [...prev.recurringDays, day].sort((a, b) => a - b);
      return { ...prev, recurringDays: nextDays };
    });
    setErrors((prev) => {
      if (!prev.recurringDays) return prev;
      const next = { ...prev };
      delete next.recurringDays;
      return next;
    });
  };

  const handleBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setBannerError("Please choose an image file (PNG, JPG, WEBP).");
      return;
    }
    setBannerError("");
    setBannerUploading(true);
    try {
      const sizeSpec =
        EVENT_BANNER_SIZE_OPTIONS.find((opt) => opt.value === form.bannerSize) ??
        EVENT_BANNER_SIZE_OPTIONS[0];
      const compressed = await compressBannerImage(
        file,
        sizeSpec.maxWidth,
        sizeSpec.maxHeight,
        0.82,
      );
      setField("bannerUrl", compressed);
    } catch {
      setBannerError("Could not process that banner image. Please try another.");
    } finally {
      setBannerUploading(false);
    }
  };

  const validate = () => {
    const next: Record<string, string> = {};
    const totalDurationMins =
      Math.max(0, Number(form.durationHours) || 0) * 60 +
      Math.max(0, Number(form.durationMinutes) || 0);
    if (!form.title.trim()) next.title = "Event title is required";
    if (!form.subject.trim()) next.subject = "Subject is required";
    if (form.scheduleType === "fixed") {
      if (!form.date) next.date = "Start date is required";
      if (form.date && form.endDate && form.endDate < form.date) {
        next.endDate = "End date cannot be earlier than start date";
      }
      if (!form.time) next.time = "Start time is required";
      if (
        form.time &&
        form.endTime &&
        (!form.endDate || form.endDate === form.date) &&
        form.endTime <= form.time &&
        totalDurationMins === 0
      ) {
        next.endTime = "End time must be after start time";
      }
    } else if (form.scheduleType === "continuous_weekly") {
      if (!form.recurringDays || form.recurringDays.length === 0) {
        next.recurringDays = "Select at least one day of the week";
      }
      if (form.time && form.endTime && form.endTime <= form.time && totalDurationMins === 0) {
        next.endTime = "End time must be after start time";
      }
    }
    if (!form.location.trim()) next.location = "Virtual room or label is required";
    return next;
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);

    const assignedFacilitator = instructorsList.find(
      (inst) =>
        inst.name.toLowerCase() === form.facilitatorName.trim().toLowerCase(),
    );

    const resolvedStorageUid =
      existingEvent?.storageUid ||
      matchedOrg?.ownerId ||
      currentUser.id;
    const resolvedOrgId =
      existingEvent?.orgId ||
      matchedOrg?.id ||
      currentUser.orgId ||
      currentUser.id;
    const resolvedOrgName =
      existingEvent?.orgName ||
      matchedOrg?.name ||
      (currentUser.role === "organization" ? currentUser.name : undefined);

    const resolvedDate =
      form.scheduleType === "fixed"
        ? form.date
        : form.date || formatLocalDateYmd(new Date());
    const rawDurationMins =
      Math.max(0, Number(form.durationHours) || 0) * 60 +
      Math.max(0, Number(form.durationMinutes) || 0);
    const derivedEndInfo =
      form.scheduleType !== "continuous_anytime" && form.time && rawDurationMins > 0
        ? computeEndTime24FromDuration(form.time, rawDurationMins)
        : null;
    const effectiveEndTime24 =
      form.scheduleType === "continuous_anytime"
        ? ""
        : form.endTime || derivedEndInfo?.endTime24 || "";
    const resolvedEndDate =
      form.scheduleType === "fixed"
        ? form.endDate ||
          (derivedEndInfo && derivedEndInfo.dayOffset > 0 && form.date
            ? (() => {
                const base = parseLocalDateYmd(form.date);
                return base
                  ? formatLocalDateYmd(
                      new Date(base.getFullYear(), base.getMonth(), base.getDate() + derivedEndInfo.dayOffset),
                    )
                  : form.date;
              })()
            : form.date)
        : undefined;
    const resolvedStartTime =
      form.scheduleType === "continuous_anytime"
        ? undefined
        : form.time
          ? to12Hour(form.time)
          : undefined;
    const resolvedEndTime =
      form.scheduleType === "continuous_anytime"
        ? undefined
        : effectiveEndTime24
          ? to12Hour(effectiveEndTime24)
          : undefined;
    const computedDurationFromTimes =
      form.scheduleType !== "continuous_anytime" && form.time && effectiveEndTime24
        ? (() => {
            const sDay = form.scheduleType === "fixed" ? parseLocalDateYmd(resolvedDate) : null;
            const eDay = form.scheduleType === "fixed" ? parseLocalDateYmd(resolvedEndDate || resolvedDate) : null;
            const dOff =
              sDay && eDay
                ? Math.max(0, Math.round((eDay.getTime() - sDay.getTime()) / (24 * 60 * 60 * 1000)))
                : 0;
            return computeDurationMinutesFromTimes(form.time, effectiveEndTime24, dOff);
          })()
        : null;
    const resolvedDurationMinutes =
      rawDurationMins > 0
        ? rawDurationMins
        : computedDurationFromTimes && computedDurationFromTimes > 0
          ? computedDurationFromTimes
          : undefined;
    const resolvedTime =
      form.scheduleType === "continuous_anytime"
        ? "Anytime"
        : form.scheduleType === "continuous_weekly"
          ? resolvedStartTime || "Scheduled Days"
          : to12Hour(form.time);

    const payload = {
      title: form.title.trim(),
      subject: form.subject.trim(),
      description: form.description.trim() || undefined,
      date: resolvedDate,
      endDate: resolvedEndDate,
      time: resolvedTime,
      startTime: resolvedStartTime,
      endTime: resolvedEndTime,
      durationMinutes: resolvedDurationMinutes,
      scheduleType: form.scheduleType,
      recurringDays:
        form.scheduleType === "continuous_weekly"
          ? form.recurringDays.slice().sort((a, b) => a - b)
          : undefined,
      bannerUrl: form.bannerUrl.trim() || undefined,
      bannerSize: form.bannerSize,
      location: form.location.trim(),
      link: undefined,
      mode: "online" as const,
      eventType: effectiveEventType,
      category: form.category || "webinar",
      orgId: resolvedOrgId,
      orgName: resolvedOrgName,
      storageUid: resolvedStorageUid,
      facilitatorName: form.facilitatorName.trim() || undefined,
      facilitatorEmail:
        form.facilitatorEmail.trim() || assignedFacilitator?.email || undefined,
      facilitatorId:
        assignedFacilitator?.id ||
        (isInstructor
          ? currentUser.id
          : form.facilitatorName.trim()
            ? "inst_assigned"
            : undefined),
      courseId: selectedCourse?.id,
      courseTitle: selectedCourse?.title,
      courseType: undefined,
      privateAudience: selectedPrivateAudience,
    };

    if (existingEvent) {
      updateEvent(existingEvent.id, payload);
      onCreated?.({
        ...existingEvent,
        ...payload,
        updatedAt: new Date().toISOString(),
      });
    } else {
      const created = addEvent({
        ...payload,
        createdBy: userToCreator({
          id: currentUser.id,
          name: currentUser.name,
          email: currentUser.email,
          role: currentUser.role,
        }),
      });
      onCreated?.(created);
    }

    localStorage.removeItem(EVENT_DRAFT_KEY);
    setIsSubmitting(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl sm:rounded-3xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[94dvh] shadow-2xl animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ---------------- Header ---------------- */}
        <div className="flex flex-wrap justify-between items-start gap-3 p-4 sm:p-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div>
            <div className="flex items-center space-x-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] border border-[#0078d4]/20 text-[10px] font-bold uppercase tracking-wider">
                {effectiveEventType === "go_live" ? (
                  <Radio className="w-3 h-3 mr-1" />
                ) : (
                  <Building2 className="w-3 h-3 mr-1" />
                )}
                {effectiveEventType === "go_live"
                  ? "Go Live Event"
                  : "Private Organisation Event"}
              </span>
              {!isEditMode && (
                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  Draft auto-saved
                </span>
              )}
            </div>
            <h3 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              {isEditMode ? "Edit Event" : "Create Event"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEditMode ? "Editing as " : "Publishing as "}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {matchedOrg?.name || currentUser.name}
              </span>
            </p>
          </div>
          <div className="flex items-center space-x-2">
            {isDraftRestored && !isEditMode && (
              <button
                type="button"
                onClick={clearEventDraft}
                className="px-2.5 py-1 text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 rounded-lg transition cursor-pointer"
                title="Discard draft and reset fields"
              >
                Clear Draft
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ---------------- Body ---------------- */}
        <form
          id="event-creation-form"
          onSubmit={handleSubmit}
          className="p-6 overflow-y-auto flex-1 space-y-5"
        >
          {/* Event Type: Go Live vs Private */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Event Access Type <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setField("eventType", "go_live");
                  setField("courseId", "");
                }}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  effectiveEventType === "go_live"
                    ? "border-[#0078d4] bg-[#0078d4]/10 dark:bg-[#0078d4]/15 ring-1 ring-[#0078d4]/30"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-[#0078d4]/50"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Radio className="w-4 h-4 text-[#0078d4] dark:text-[#04a4ec]" />
                  <span>Go Live Event</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Open to anyone — guests join the Waiting Room until you accept them or accept everyone.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setField("eventType", "private")}
                title="Create a private event for anyone you invite, organisation affiliates, or a specific course"
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  effectiveEventType === "private"
                    ? "border-emerald-600 bg-emerald-500/10 ring-1 ring-emerald-500/30"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-emerald-500/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <span className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Private Event</span>
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Host with anyone you invite, organisation affiliates, or a specific course — never shown on the public Home page.
                </p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Field
              label="Event Title"
              htmlFor="event-title"
              icon={Type}
              required
              error={errors.title}
            >
              <input
                id="event-title"
                type="text"
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="e.g. Cloud Engineering Webinar"
                className={`${inputBase} ${borderFor(errors.title)}`}
              />
            </Field>

            <div>
              <label
                htmlFor="event-category"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Event Format
              </label>
              <div className="relative">
                <Tag className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <select
                  id="event-category"
                  value={form.category}
                  onChange={(e) => setField("category", e.target.value)}
                  className="w-full appearance-none rounded-xl border border-slate-200 dark:border-slate-700 focus:border-[#0078d4] bg-white dark:bg-slate-800/70 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 transition"
                >
                  {EVENT_FORMAT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <Field
            label="Subject"
            htmlFor="event-subject"
            icon={AlignLeft}
            required
            error={errors.subject}
          >
            <input
              id="event-subject"
              type="text"
              value={form.subject}
              onChange={(e) => setField("subject", e.target.value)}
              placeholder="Short summary shown on the event card"
              className={`${inputBase} ${borderFor(errors.subject)}`}
            />
          </Field>

          {/* Description */}
          <div>
            <label
              htmlFor="event-description"
              className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Description
            </label>
            <textarea
              id="event-description"
              rows={3}
              value={form.description}
              onChange={(e) => setField("description", e.target.value)}
              placeholder="Optional details about the event, agenda, or what attendees should expect…"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 focus:border-[#0078d4] bg-white dark:bg-slate-800/70 px-4 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 transition resize-none"
            />
          </div>

          {/* Schedule Type + Dates & Times */}
          <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Schedule Mode <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] text-slate-400">
                Time-locked events open 30 mins before start
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setField("scheduleType", "fixed")}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  form.scheduleType === "fixed"
                    ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] ring-1 ring-[#0078d4]/30"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:border-[#0078d4]/40"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Specific Dates</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Start &amp; end date/time
                </p>
              </button>

              <button
                type="button"
                onClick={() => setField("scheduleType", "continuous_anytime")}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  form.scheduleType === "continuous_anytime"
                    ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] ring-1 ring-[#0078d4]/30"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:border-[#0078d4]/40"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <InfinityIcon className="w-3.5 h-3.5" />
                  <span>Continuous · Anytime</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Open any day &amp; time
                </p>
              </button>

              <button
                type="button"
                onClick={() => setField("scheduleType", "continuous_weekly")}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  form.scheduleType === "continuous_weekly"
                    ? "border-[#0078d4] bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] ring-1 ring-[#0078d4]/30"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:border-[#0078d4]/40"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Weekly Days</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Specific days every week
                </p>
              </button>
            </div>

            {form.scheduleType === "fixed" && (
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field
                    label="Start Date"
                    htmlFor="event-date"
                    icon={CalendarDays}
                    required
                    error={errors.date}
                  >
                    <input
                      id="event-date"
                      type="date"
                      value={form.date}
                      onChange={(e) => setField("date", e.target.value)}
                      className={`${inputBase} ${borderFor(errors.date)}`}
                    />
                  </Field>

                  <Field
                    label="End Date (Optional)"
                    htmlFor="event-end-date"
                    icon={CalendarDays}
                    error={errors.endDate}
                    hint="Defaults to start date; live access expires once end time is reached."
                  >
                    <input
                      id="event-end-date"
                      type="date"
                      min={form.date || undefined}
                      value={form.endDate}
                      onChange={(e) => setField("endDate", e.target.value)}
                      className={`${inputBase} ${borderFor(errors.endDate)}`}
                    />
                  </Field>

                  <Field
                    label="Start Time"
                    htmlFor="event-time"
                    icon={Clock}
                    required
                    error={errors.time}
                  >
                    <input
                      id="event-time"
                      type="time"
                      value={form.time}
                      onChange={(e) => handleStartTimeChange(e.target.value)}
                      className={`${inputBase} ${borderFor(errors.time)}`}
                    />
                  </Field>

                  <Field
                    label="End Time"
                    htmlFor="event-end-time"
                    icon={Clock}
                    error={errors.endTime}
                  >
                    <input
                      id="event-end-time"
                      type="time"
                      value={form.endTime}
                      onChange={(e) => handleEndTimeChange(e.target.value)}
                      className={`${inputBase} ${borderFor(errors.endTime)}`}
                    />
                  </Field>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Event Duration (Hours &amp; Minutes)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="event-duration-hours"
                        type="number"
                        min={0}
                        max={72}
                        value={form.durationHours}
                        onChange={(e) => handleDurationChange(Number(e.target.value), form.durationMinutes)}
                        className={`${inputBase} pr-12 ${borderFor(errors.duration)}`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                        hrs
                      </span>
                    </div>
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="event-duration-minutes"
                        type="number"
                        min={0}
                        max={59}
                        value={form.durationMinutes}
                        onChange={(e) => handleDurationChange(form.durationHours, Number(e.target.value))}
                        className={`${inputBase} pr-12 ${borderFor(errors.duration)}`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                        mins
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Synced with start &amp; end time. Live calls automatically end when duration is reached (with a 1-minute warning).
                  </p>
                </div>
              </div>
            )}

            {form.scheduleType === "continuous_anytime" && (
              <div className="space-y-3">
                <div className="rounded-xl border border-sky-200 dark:border-sky-500/20 bg-sky-50/70 dark:bg-sky-500/10 p-3 text-xs text-sky-800 dark:text-sky-200">
                  This continuous event stays available on any day and time — hosts can start sessions whenever needed without date expiration.
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Session Duration (Optional · Hours &amp; Minutes)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="event-anytime-duration-hours"
                        type="number"
                        min={0}
                        max={72}
                        value={form.durationHours}
                        onChange={(e) => handleDurationChange(Number(e.target.value), form.durationMinutes)}
                        className={`${inputBase} pr-12 border-slate-200 dark:border-slate-700`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                        hrs
                      </span>
                    </div>
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="event-anytime-duration-minutes"
                        type="number"
                        min={0}
                        max={59}
                        value={form.durationMinutes}
                        onChange={(e) => handleDurationChange(form.durationHours, Number(e.target.value))}
                        className={`${inputBase} pr-12 border-slate-200 dark:border-slate-700`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                        mins
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Set 0 hrs 0 mins for unlimited session length, or specify a per-session duration.
                  </p>
                </div>
              </div>
            )}

            {form.scheduleType === "continuous_weekly" && (
              <div className="space-y-4 pt-1">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                    Recurring Days of Week <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAY_OPTIONS.map((wd) => {
                      const active = form.recurringDays.includes(wd.day);
                      return (
                        <button
                          key={wd.day}
                          type="button"
                          onClick={() => toggleRecurringDay(wd.day)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            active
                              ? "bg-[#0078d4] border-[#0078d4] text-white shadow-xs"
                              : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0078d4]/50"
                          }`}
                        >
                          {wd.short}
                        </button>
                      );
                    })}
                  </div>
                  {errors.recurringDays && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-red-500">
                      <AlertCircle className="w-3 h-3" /> {errors.recurringDays}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field
                    label="Session Start Time (Optional)"
                    htmlFor="event-weekly-time"
                    icon={Clock}
                    error={errors.time}
                    hint="Leave blank for any time on selected days."
                  >
                    <input
                      id="event-weekly-time"
                      type="time"
                      value={form.time}
                      onChange={(e) => handleStartTimeChange(e.target.value)}
                      className={`${inputBase} ${borderFor(errors.time)}`}
                    />
                  </Field>

                  <Field
                    label="Session End Time (Optional)"
                    htmlFor="event-weekly-end-time"
                    icon={Clock}
                    error={errors.endTime}
                    hint="Access expires after end time and reopens next week."
                  >
                    <input
                      id="event-weekly-end-time"
                      type="time"
                      value={form.endTime}
                      onChange={(e) => handleEndTimeChange(e.target.value)}
                      className={`${inputBase} ${borderFor(errors.endTime)}`}
                    />
                  </Field>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Event Duration (Hours &amp; Minutes)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="event-weekly-duration-hours"
                        type="number"
                        min={0}
                        max={23}
                        value={form.durationHours}
                        onChange={(e) => handleDurationChange(Number(e.target.value), form.durationMinutes)}
                        className={`${inputBase} pr-12 ${borderFor(errors.duration)}`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                        hrs
                      </span>
                    </div>
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        id="event-weekly-duration-minutes"
                        type="number"
                        min={0}
                        max={59}
                        value={form.durationMinutes}
                        onChange={(e) => handleDurationChange(form.durationHours, Number(e.target.value))}
                        className={`${inputBase} pr-12 ${borderFor(errors.duration)}`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                        mins
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Event Banner Image */}
          <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <ImageIcon className="w-3.5 h-3.5 text-[#0078d4]" />
                Event Banner (Optional)
              </label>
              {form.bannerUrl && (
                <button
                  type="button"
                  onClick={() => setField("bannerUrl", "")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 text-[11px] font-bold hover:bg-red-100 dark:hover:bg-red-500/20 transition cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove Banner
                </button>
              )}
            </div>

            {form.bannerUrl &&
              (() => {
                const previewBanner = getEventBannerClasses(
                  form.bannerSize,
                  "preview",
                );
                return (
                  <div
                    className={`relative w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 ${previewBanner.container}`}
                  >
                    <img
                      src={form.bannerUrl}
                      alt="Event banner preview"
                      referrerPolicy="no-referrer"
                      className={previewBanner.image}
                    />
                  </div>
                );
              })()}

            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Banner Size
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {EVENT_BANNER_SIZE_OPTIONS.map((opt) => {
                  const selected = form.bannerSize === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setField("bannerSize", opt.value)}
                      className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer ${
                        selected
                          ? "border-[#0078d4] bg-[#0078d4]/10 dark:bg-[#0078d4]/15"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600"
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

            <div className="flex flex-col sm:flex-row gap-3">
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-[#0078d4]/50 bg-[#0078d4]/5 hover:bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] text-xs font-bold transition cursor-pointer shrink-0">
                <Upload className="w-4 h-4" />
                <span>{bannerUploading ? "Optimising Banner…" : "Upload Banner Image"}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={bannerUploading}
                  onChange={handleBannerFileChange}
                  className="hidden"
                />
              </label>

              <input
                type="url"
                value={form.bannerUrl.startsWith("data:") ? "" : form.bannerUrl}
                onChange={(e) => setField("bannerUrl", e.target.value)}
                placeholder={
                  form.bannerUrl.startsWith("data:")
                    ? "Uploaded banner image attached"
                    : "Or paste an image URL (https://...)"
                }
                className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30"
              />
            </div>

            {bannerError && (
              <p className="text-[11px] font-semibold text-red-500 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> {bannerError}
              </p>
            )}
          </div>

          {/* Location + Audience / Course */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Field
              label="Room / Location Label"
              htmlFor="event-location"
              icon={MapPin}
              required
              error={errors.location}
            >
              <input
                id="event-location"
                type="text"
                value={form.location}
                onChange={(e) => setField("location", e.target.value)}
                placeholder="e.g. Backpack Live Room"
                className={`${inputBase} ${borderFor(errors.location)}`}
              />
            </Field>

            {effectiveEventType === "private" ? (
              <div>
                <label
                  htmlFor="event-course"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  Organisation Audience
                </label>
                <div className="relative">
                  <BookOpen className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <select
                    id="event-course"
                    value={form.courseId}
                    onChange={(e) => setField("courseId", e.target.value)}
                    className="w-full appearance-none rounded-xl border border-slate-200 dark:border-slate-700 focus:border-[#0078d4] bg-white dark:bg-slate-800/70 pl-10 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 transition"
                  >
                    <option value="">
                      Anyone Invited (Direct Invite or Invite Link)
                    </option>
                    <option value="org_affiliates">
                      All Accepted Organisation Members &amp; Students
                    </option>
                    {organizationCourses.length > 0 && (
                      <optgroup label="Specific course">
                        {organizationCourses.map((course) => (
                          <option key={course.id} value={course.id}>
                            {course.title}
                          </option>
                        ))}
                      </optgroup>
                    )}

                    {existingEvent?.courseId &&
                      !organizationCourses.some(
                        (course) => course.id === existingEvent.courseId,
                      ) && (
                        <option value={existingEvent.courseId}>
                          {existingEvent.courseTitle || "Current course"}
                        </option>
                      )}
                  </select>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Host with anyone you invite via link or direct invite, all organisation affiliates, or a specific course.
                </p>
              </div>
            ) : (
              <div className="flex flex-col justify-center rounded-2xl border border-[#0078d4]/20 bg-[#0078d4]/5 dark:bg-[#0078d4]/10 p-3.5">
                <p className="text-xs font-bold text-[#0078d4] dark:text-[#04a4ec] flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" />
                  Open Access + Waiting Room
                </p>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Anyone can join without belonging to your organisation. All participants enter the Waiting Room until you accept them.
                </p>
              </div>
            )}
          </div>

          {/* Assigned Facilitator */}
          <div>
            <label
              htmlFor="event-facilitator"
              className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Session Facilitator
            </label>
            <div className="relative">
              <UserCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                id="event-facilitator"
                type="text"
                list="facilitators-datalist"
                value={form.facilitatorName}
                onChange={(e) => setField("facilitatorName", e.target.value)}
                placeholder="e.g. Dr. Adaora Eze (or select facilitator)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 focus:border-[#0078d4] bg-white dark:bg-slate-800/70 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 transition"
              />
              <datalist id="facilitators-datalist">
                {instructorsList.map((inst) => (
                  <option key={inst.id} value={inst.name}>
                    {inst.name} {inst.email ? `(${inst.email})` : ""}
                  </option>
                ))}
              </datalist>
            </div>
          </div>
        </form>

        {/* ---------------- Footer ---------------- */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
          {!isSuperAdminUser(currentUser) ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Note: Events require Super Admin approval before publishing.
            </p>
          ) : (
            <span />
          )}
          <div className="flex items-center justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Cancel
            </button>
          <button
            type="submit"
            form="event-creation-form"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-sm font-bold transition shadow-sm cursor-pointer"
          >
            {isEditMode ? (
              <Save className="w-4 h-4" />
            ) : (
              <CalendarPlus className="w-4 h-4" />
            )}
            {isSubmitting
              ? isEditMode
                ? "Saving…"
                : "Creating…"
              : isEditMode
                ? "Save Changes"
                : effectiveEventType === "go_live"
                  ? "Publish Go Live Event"
                  : "Create Private Event"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EventCreation;

