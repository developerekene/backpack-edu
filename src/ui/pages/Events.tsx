import React, { useEffect, useMemo, useState } from "react";
import { buildLoginRedirectUrl } from "../../lib/authRedirect";
import {
  CalendarDays,
  Clock,
  MapPin,
  Users,
  Plus,
  ArrowRight,
  Lock,
  CheckCircle2,
  Pencil,
  Trash2,
  Search,
  X,
  Building2,
  Check,
  Radio,
  Shield,
  Hourglass,
  Share2,
  Link2,
  UserPlus,
} from "lucide-react";
import { useAuth } from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import type { AppEvent } from "../../store/EventContext";
import { EventCreation } from "../components/EventCreation";
import { CustomAlert } from "../components/CustomAlert";
import { Pagination } from "../components/Pagination";
import {
  EVENT_FORMAT_LABELS,
  getEventBannerClasses,
  getEventDetailsPath,
  getEventDetailsUrl,
  normaliseEventFormat,
  normaliseEventType,
  supportsEventRegistration,
} from "../../lib/eventMeta";
import {
  evaluateEventAvailability,
  evaluateEventRegistrationWindow,
  formatEventCalendarBadge,
  formatEventScheduleSummary,
  formatEventTimeRangeLabel,
  getEventSortScore,
  isEventDateToday,
  isEventDateTomorrow,
} from "../../lib/eventSchedule";
import {
  isEventOrganizer,
} from "../../lib/eventEligibility";
import { useNavigate } from "react-router-dom";
import {
  getEventApprovalStatus,
  isEventApproved,
  isSuperAdminUser,
} from "../../lib/approval";
import { normalizeLiveRoomName } from "../../lib/liveClass";
import {
  markWebRtcRoomActive,
  requestServerWaitingRoom,
} from "../../lib/webrtcSignaling";
import Footer from "../components/Footer";

/* ============================================================= */
/* Helpers & Types                                               */
/* ============================================================= */

type EventFilter =
  | "all"
  | "go_live"
  | "private"
  | "attending";

const EVENTS_PER_PAGE = 10;

/* ============================================================= */
/* Component                                                     */
/* ============================================================= */

const Events: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    organizations,
    attendanceRecords,
    refreshData,
  } = useAppContext();
  const {
    events,
    isAttending,
    getAttendanceCount,
    deleteEvent,
    requestJoinEvent,
    getWaitingRoomStatus,
    getWaitingParticipants,
    getRegistrationCount,
    isRegisteredForEvent,
    startEventLiveSession,
  } = useEventContext();

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const [filter, setFilter] = useState<EventFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const eventsFilterKey = `${filter}::${searchQuery}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: eventsFilterKey,
    page: 1,
  });
  const currentPage = pageState.key === eventsFilterKey ? pageState.page : 1;
  const setCurrentPage = (page: number) =>
    setPageState({ key: eventsFilterKey, page });
  const [showCreate, setShowCreate] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AppEvent | null>(null);
  const [eventToDelete, setEventToDelete] = useState<AppEvent | null>(null);
  const [failedBanners, setFailedBanners] = useState<Record<string, boolean>>({});
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const handleCopyCardLink = async (
    evtId: string,
    mode: "event" | "register",
  ) => {
    const url = getEventDetailsUrl(evtId, { register: mode === "register" });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      const key = `${evtId}_${mode}`;
      setCopiedLinkKey(key);
      window.setTimeout(() => {
        setCopiedLinkKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const isOrganization =
    currentUser?.role === "organization" ||
    currentUser?.role === "super_admin" ||
    currentUser?.email?.toLowerCase() === "ekenehq@gmail.com";

  const isInstructor = currentUser?.role === "instructor" && !isOrganization;
  const canCreateEvent = isOrganization || isInstructor;

  const activeParticipantId = currentUser?.id;

  const isSuperAdmin = isSuperAdminUser(currentUser);

  const visiblePlatformEvents = useMemo(
    () =>
      events.filter(
        (evt) =>
          isEventApproved(evt) ||
          isSuperAdmin ||
          isEventOrganizer(evt, currentUser, organizations),
      ),
    [events, isSuperAdmin, currentUser, organizations],
  );

  const sortedEvents = useMemo(() => {
    const now = new Date(nowMs);
    return [...visiblePlatformEvents].sort(
      (a, b) => getEventSortScore(a, now) - getEventSortScore(b, now),
    );
  }, [visiblePlatformEvents, nowMs]);

  /* Statistics calculation */
  const stats = useMemo(() => {
    let goLiveCount = 0;
    let privateCount = 0;
    let myAttendingCount = 0;

    for (const evt of visiblePlatformEvents) {
      const eventType = normaliseEventType(evt);
      if (eventType === "go_live") goLiveCount++;
      else privateCount++;

      if (activeParticipantId && isAttending(evt.id, activeParticipantId)) {
        myAttendingCount++;
      }
    }

    return {
      total: visiblePlatformEvents.length,
      goLive: goLiveCount,
      privateEvents: privateCount,
      attending: myAttendingCount,
    };
  }, [visiblePlatformEvents, activeParticipantId, isAttending]);

  /* Filter and search pipeline */
  const visibleEvents = useMemo(() => {
    let list = sortedEvents;

    if (filter === "go_live") {
      list = list.filter((e) => normaliseEventType(e) === "go_live");
    } else if (filter === "private") {
      list = list.filter((e) => normaliseEventType(e) === "private");
    } else if (filter === "attending" && activeParticipantId) {
      list = list.filter((e) => isAttending(e.id, activeParticipantId));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((e) => {
        return (
          e.title.toLowerCase().includes(q) ||
          e.subject.toLowerCase().includes(q) ||
          (e.description && e.description.toLowerCase().includes(q)) ||
          e.location.toLowerCase().includes(q) ||
          (e.orgName && e.orgName.toLowerCase().includes(q)) ||
          (e.courseTitle && e.courseTitle.toLowerCase().includes(q)) ||
          (e.createdBy?.name && e.createdBy.name.toLowerCase().includes(q))
        );
      });
    }

    return list;
  }, [filter, sortedEvents, searchQuery, activeParticipantId, isAttending]);

  const totalPages = Math.max(1, Math.ceil(visibleEvents.length / EVENTS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEvents = useMemo(
    () =>
      visibleEvents.slice(
        (safePage - 1) * EVENTS_PER_PAGE,
        safePage * EVENTS_PER_PAGE,
      ),
    [visibleEvents, safePage],
  );

  const openEventPage = (event: AppEvent, register = false) => {
    navigate(getEventDetailsPath(event.id, { register }));
  };

  const openLiveRoom = (event: AppEvent) => {
    const roomSlug = normalizeLiveRoomName(event.roomName || `evt-${event.id}`);
    const params = new URLSearchParams();
    params.set("eventId", event.id);
    params.set("name", currentUser?.name || "Participant");
    if (event.courseId) {
      params.set("courseId", event.courseId);
    }
    navigate(`/live/${roomSlug}?${params.toString()}`);
  };

  const handlePrimaryAction = async (event: AppEvent) => {
    const availability = evaluateEventAvailability(event, new Date(nowMs));
    if (!availability.canJoinOrStart) {
      openEventPage(event);
      return;
    }

    const organizer = isEventOrganizer(event, currentUser, organizations);
    if (organizer) {
      const roomSlug = normalizeLiveRoomName(event.roomName || `evt-${event.id}`);
      await startEventLiveSession(event.id).catch(() => {});
      await markWebRtcRoomActive(roomSlug, {
        eventId: event.id,
        courseId: event.courseId,
        isHost: true,
        role: "host",
      }).catch(() => {});
      const params = new URLSearchParams();
      params.set("eventId", event.id);
      params.set("name", currentUser?.name || "Host");
      if (event.courseId) {
        params.set("courseId", event.courseId);
      }
      navigate(`/live/${roomSlug}?${params.toString()}`);
      return;
    }

    const eventType = normaliseEventType(event);
    if (eventType === "go_live") {
      if (!currentUser) {
        navigate(buildLoginRedirectUrl(getEventDetailsPath(event.id)));
        return;
      }
      const status = getWaitingRoomStatus(event.id, activeParticipantId);
      const attending = activeParticipantId
        ? isAttending(event.id, activeParticipantId)
        : false;
      const roomSlug = normalizeLiveRoomName(event.roomName || `evt-${event.id}`);
      if (!attending && status !== "admitted") {
        const shouldForce = status === "rejected";
        const waitingRole =
          currentUser.role === "instructor" ||
          currentUser.role === "org_admin" ||
          currentUser.role === "organization"
            ? "instructor"
            : "student";
        void requestServerWaitingRoom(
          roomSlug,
          {
            userId: currentUser.id,
            name: currentUser.name,
            email: currentUser.email,
            role: waitingRole,
            forceRequest: shouldForce,
          },
          { eventId: event.id, courseId: event.courseId },
        );
        if (status !== "waiting") {
          await requestJoinEvent(
            event.id,
            {
              id: currentUser.id,
              name: currentUser.name,
              email: currentUser.email,
              role: currentUser.role,
            },
            { forceRequest: shouldForce },
          );
        }
      }
      openLiveRoom(event);
      return;
    }

    // Private event flow: admittance is strictly via invite link for non-organizers
    openEventPage(event);
  };

  const handleDeleteEvent = (event: AppEvent) => {
    setEventToDelete(event);
  };

  return (
    <div className="w-full text-slate-900 dark:text-slate-100 flex flex-col pb-16">
      <div className="pt-2 pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 dark:text-white tracking-tight">
            Events
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-body">
            Live webinars, conferences, meetings, summits, and workshops.
          </p>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. TOOLBAR: Search + Filter Tabs + Create Button          */}
      {/* ======================================================== */}
      <div className="mt-8 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search events by title, organisation, or venue..."
            className="w-full rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 pl-10 pr-9 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0078d4]/30 focus:border-[#0078d4] transition shadow-2xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white transition p-0.5 cursor-pointer"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
          <div className="w-full sm:w-auto inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 shadow-2xs">
            <button
              onClick={() => setFilter("all")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold font-heading transition-all cursor-pointer ${
                filter === "all"
                  ? "bg-[#0078d4] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec] hover:bg-slate-100 dark:hover:bg-slate-700/50"
              }`}
            >
              All ({visiblePlatformEvents.length})
            </button>

            <button
              onClick={() => setFilter("go_live")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-heading transition-all cursor-pointer ${
                filter === "go_live"
                  ? "bg-[#0078d4] text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-[#0078d4] dark:hover:text-[#04a4ec] hover:bg-slate-100 dark:hover:bg-slate-700/50"
              }`}
            >
              <Radio className="w-3 h-3" />
              Go Live ({stats.goLive})
            </button>

            <button
              onClick={() => setFilter("private")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-heading transition-all cursor-pointer ${
                filter === "private"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-700/50"
              }`}
            >
              <Shield className="w-3 h-3" />
              Private ({stats.privateEvents})
            </button>

            {currentUser && (
              <button
                onClick={() => setFilter("attending")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold font-heading transition-all cursor-pointer ${
                  filter === "attending"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-700/50"
                }`}
              >
                <Check className="w-3 h-3" />
                My Schedule ({stats.attending})
              </button>
            )}
          </div>

          {canCreateEvent && (
            <button
              onClick={() => setShowCreate(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs hover:shadow-md cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Create Event</span>
            </button>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. EVENTS GRID & CARDS (10 per page)                     */}
      {/* ======================================================== */}
      {visibleEvents.length === 0 ? (
        <div className="mt-8 text-center rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/40 py-16 px-6">
          <div className="w-16 h-16 rounded-2xl bg-[#d6e9f8]/60 dark:bg-[#0f2231] border border-[#0078d4]/20 flex items-center justify-center mx-auto text-[#0078d4] dark:text-[#04a4ec]">
            <CalendarDays className="w-8 h-8" />
          </div>

          <h3 className="mt-4 text-xl font-bold font-heading text-slate-900 dark:text-white">
            {searchQuery
              ? `No events found matching "${searchQuery}"`
              : filter === "attending"
                ? "You haven't joined any events yet"
                : filter === "go_live"
                  ? "No Go Live events scheduled right now"
                  : filter === "private"
                    ? "No Private events scheduled right now"
                    : "No events scheduled right now"}
          </h3>

          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto font-body">
            {searchQuery
              ? "Check your spelling or try clearing the search bar to view all scheduled events."
              : "Check back soon or explore other categories."}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold font-heading text-slate-700 dark:text-slate-200 hover:border-[#0078d4] hover:text-[#0078d4] transition cursor-pointer"
              >
                Clear Search Filter
              </button>
            )}

            {filter !== "all" && (
              <button
                onClick={() => setFilter("all")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs cursor-pointer"
              >
                Show All Events
              </button>
            )}

            {canCreateEvent && (
              <button
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs cursor-pointer"
              >
              <Plus className="w-4 h-4" />
              Schedule New Event
            </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            {paginatedEvents.map((evt) => {
              const eventType = normaliseEventType(evt);
              const formatLabel =
                EVENT_FORMAT_LABELS[normaliseEventFormat(evt.category)];
              const dateBadge = formatEventCalendarBadge(evt);
              const availability = evaluateEventAvailability(evt, new Date(nowMs));
              const isEventToday = isEventDateToday(evt);
              const isEventTomorrow = isEventDateTomorrow(evt);
              const organizer = isEventOrganizer(evt, currentUser, organizations);
              const attending = Boolean(
                activeParticipantId && isAttending(evt.id, activeParticipantId),
              );
              const waitingStatus = getWaitingRoomStatus(
                evt.id,
                activeParticipantId,
              );
              const waitingCount = getWaitingParticipants(evt.id).length;
              const attendanceCount = getAttendanceCount(evt.id);
              const registrationSupported = supportsEventRegistration(evt);
              const registrationWindow = evaluateEventRegistrationWindow(
                evt,
                new Date(nowMs),
              );
              const registrationCount = getRegistrationCount(evt.id);
              const registered = Boolean(
                activeParticipantId &&
                  isRegisteredForEvent(evt.id, activeParticipantId),
              );

              const accentGradient =
                eventType === "go_live"
                  ? "from-[#0078d4] via-[#04a4ec] to-[#0078d4]"
                  : "from-emerald-600 via-teal-500 to-emerald-600";

              const hasBanner = Boolean(evt.bannerUrl && !failedBanners[evt.id]);

              return (
                <article
                  key={evt.id}
                  className={`group relative bg-white dark:bg-slate-800/90 rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-700/70 hover:border-[#0078d4] dark:hover:border-[#04a4ec] shadow-xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between overflow-hidden ${
                    availability.isExpired ? "opacity-80" : ""
                  }`}
                >
                  <div
                    className={`h-1.5 w-full bg-gradient-to-r ${accentGradient} opacity-90`}
                  />

                  {hasBanner &&
                    (() => {
                      const bannerStyle = getEventBannerClasses(
                        evt.bannerSize,
                        "card",
                      );
                      return (
                        <div
                          onClick={() => openEventPage(evt)}
                          className={`relative w-full overflow-hidden bg-slate-900 border-b border-slate-200 dark:border-slate-700/70 cursor-pointer ${bannerStyle.container}`}
                        >
                          <img
                            src={evt.bannerUrl}
                            alt={evt.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedBanners((prev) => ({
                                ...prev,
                                [evt.id]: true,
                              }))
                            }
                            className={bannerStyle.image}
                          />
                        </div>
                      );
                    })()}

                  <div className="p-5 sm:p-6 flex flex-col flex-1 justify-between gap-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap text-[11px] font-semibold">
                          {eventType === "go_live" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#0078d4]/25 bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] text-[10px] font-bold font-heading uppercase tracking-wider">
                              <Radio className="w-3 h-3" />
                              Go Live
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold font-heading uppercase tracking-wider">
                              <Shield className="w-3 h-3" />
                              Private
                            </span>
                          )}

                          <span className="text-slate-500 dark:text-slate-400">
                            {formatLabel}
                          </span>

                          {availability.isExpired ? (
                            <span className="text-rose-600 dark:text-rose-400 font-bold">
                              · Ended
                            </span>
                          ) : availability.isWithinPreStartWindow ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              · Opens Now
                            </span>
                          ) : isEventToday ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              · Today
                            </span>
                          ) : isEventTomorrow ? (
                            <span className="text-[#0078d4] dark:text-[#04a4ec] font-bold">
                              · Tomorrow
                            </span>
                          ) : null}

                          {!isEventApproved(evt) && (
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider ${
                                getEventApprovalStatus(evt) === "rejected"
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-amber-600 dark:text-amber-400"
                              }`}
                            >
                              ·{" "}
                              {getEventApprovalStatus(evt) === "rejected"
                                ? "Rejected"
                                : "Pending Approval"}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {organizer && eventType === "go_live" && waitingCount > 0 && (
                            <button
                              type="button"
                              onClick={() => openEventPage(evt)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-bold cursor-pointer"
                            >
                              <Hourglass className="w-3 h-3" />
                              {waitingCount} waiting
                            </button>
                          )}

                          {registrationSupported && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyCardLink(evt.id, "register")
                              }
                              title="Copy Shareable Registration Link"
                              aria-label="Copy Shareable Registration Link"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#0078d4] dark:text-[#04a4ec] hover:bg-[#0078d4]/10 transition cursor-pointer"
                            >
                              {copiedLinkKey === `${evt.id}_register` ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    Copied
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Link2 className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Reg Link</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleCopyCardLink(evt.id, "event")}
                            title="Copy Shareable Event Link"
                            aria-label="Copy Shareable Event Link"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#0078d4] dark:hover:text-[#04a4ec] hover:bg-slate-100 dark:hover:bg-slate-700/60 transition cursor-pointer"
                          >
                            {copiedLinkKey === `${evt.id}_event` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {organizer && (
                            <div className="flex items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-slate-700">
                              <button
                                onClick={() => setEditingEvent(evt)}
                                title="Edit Event"
                                aria-label="Edit Event"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#0078d4] dark:hover:text-[#04a4ec] hover:bg-slate-100 dark:hover:bg-slate-700/60 transition cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteEvent(evt)}
                                title="Delete Event"
                                aria-label="Delete Event"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 flex items-start gap-4">
                        <div className="shrink-0 w-14 sm:w-16 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-center shadow-2xs group-hover:border-[#0078d4]/40 transition-colors">
                          <div className="bg-[#0078d4] text-white text-[10px] sm:text-[11px] font-heading font-extrabold uppercase tracking-wider py-0.5">
                            {dateBadge.top}
                          </div>
                          <div className="bg-slate-50 dark:bg-slate-900/80 py-1 sm:py-1.5">
                            <p className="text-lg sm:text-xl font-extrabold font-heading text-slate-900 dark:text-white leading-tight tabular-nums">
                              {dateBadge.main}
                            </p>
                            <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                              {dateBadge.bottom}
                            </p>
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <h3
                            onClick={() => openEventPage(evt)}
                            className="text-base sm:text-lg font-bold font-heading text-slate-900 dark:text-white group-hover:text-[#0078d4] dark:group-hover:text-[#04a4ec] transition-colors line-clamp-2 leading-snug cursor-pointer"
                          >
                            {evt.title}
                          </h3>

                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate font-body">
                            {evt.subject}
                          </p>
                        </div>
                      </div>

                      <p className="mt-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-body leading-relaxed line-clamp-2">
                        {evt.description || evt.subject}
                      </p>
                    </div>

                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-900/60 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                        <div className="inline-flex items-center gap-2 truncate" title={formatEventScheduleSummary(evt)}>
                          <Clock className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
                          <span className="truncate font-medium tabular-nums">
                            {formatEventTimeRangeLabel(evt)}
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-2 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
                          <span className="truncate font-medium">{evt.location}</span>
                        </div>

                        <div className="inline-flex items-center gap-2 truncate">
                          <Building2 className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
                          <span className="truncate font-medium">
                            {evt.orgName || evt.createdBy?.name || "Verified Academy"}
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-2 truncate">
                          <Users className="w-3.5 h-3.5 text-[#0078d4] dark:text-[#04a4ec] shrink-0" />
                          <span className="truncate font-medium tabular-nums">
                            {(() => {
                              const liveSessions = organizer
                                ? attendanceRecords.filter(
                                    (r) =>
                                      r.eventId === evt.id ||
                                      r.courseId === evt.id ||
                                      (evt.roomName && r.roomName === evt.roomName),
                                  )
                                : [];
                              const regPrefix = registrationSupported
                                ? `${registrationCount} registered · `
                                : "";
                              if (organizer && liveSessions.length > 0) {
                                const uniqueIds = new Set<string>();
                                liveSessions.forEach((s) =>
                                  (s.entries || []).forEach((e) => {
                                    if (e.userId) uniqueIds.add(e.userId);
                                  }),
                                );
                                return `${regPrefix}${attendanceCount} admitted · ${uniqueIds.size} live (${liveSessions.length} session${liveSessions.length === 1 ? "" : "s"})`;
                              }
                              return `${regPrefix}${attendanceCount} admitted / attending`;
                            })()}
                          </span>
                        </div>
                      </div>

                      {evt.facilitatorName && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          Facilitator:{" "}
                          <strong className="font-semibold text-slate-800 dark:text-slate-200">
                            {evt.facilitatorName}
                          </strong>
                        </p>
                      )}

                      <div className="pt-3 border-t border-slate-100 dark:border-slate-700/60 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                        {!isEventApproved(evt) && !isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={() => openEventPage(evt)}
                            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs sm:text-sm font-semibold font-heading transition cursor-pointer"
                          >
                            <Hourglass className="w-4 h-4" />
                            <span>
                              {getEventApprovalStatus(evt) === "rejected"
                                ? "Declined by Super Admin"
                                : "Awaiting Super Admin Approval"}
                            </span>
                          </button>
                        ) : !availability.canJoinOrStart ? (
                          !availability.isExpired &&
                          registrationSupported &&
                          registrationWindow.isOpen &&
                          !organizer ? (
                            <button
                              type="button"
                              onClick={() => openEventPage(evt, true)}
                              className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold font-heading transition cursor-pointer ${
                                registered
                                  ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                                  : "bg-[#0078d4] hover:bg-[#006cbd] text-white shadow-xs hover:shadow-md"
                              }`}
                            >
                              {registered ? (
                                <>
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>Registered</span>
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-4 h-4" />
                                  <span>Register Now</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              title={availability.lockReason}
                              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 text-xs sm:text-sm font-semibold font-heading cursor-not-allowed border border-slate-200 dark:border-slate-700"
                            >
                              <Lock className="w-4 h-4" />
                              <span>
                                {availability.isExpired
                                  ? "Event Ended"
                                  : availability.statusLabel}
                              </span>
                            </button>
                          )
                        ) : organizer ? (
                          <button
                            onClick={() => handlePrimaryAction(evt)}
                            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition-all shadow-xs cursor-pointer"
                          >
                            <Users className="w-4 h-4" />
                            <span>
                              {eventType === "go_live" && waitingCount > 0
                                ? `Review Waiting Room (${waitingCount})`
                                : "Host / Manage Event"}
                            </span>
                          </button>
                        ) : eventType === "go_live" ? (
                          !currentUser ? (
                            <button
                              onClick={() => handlePrimaryAction(evt)}
                              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition-all shadow-xs cursor-pointer"
                            >
                              <Lock className="w-4 h-4" />
                              <span>Sign in to Join</span>
                            </button>
                          ) : waitingStatus === "admitted" || attending ? (
                            <button
                              onClick={() => openLiveRoom(evt)}
                              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold font-heading transition shadow-xs cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Accepted — Enter Event</span>
                            </button>
                          ) : waitingStatus === "waiting" ? (
                            <button
                              onClick={() => openLiveRoom(evt)}
                              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs sm:text-sm font-semibold font-heading transition cursor-pointer"
                            >
                              <Hourglass className="w-4 h-4" />
                              <span>In Waiting Room</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => handlePrimaryAction(evt)}
                              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs sm:text-sm font-semibold font-heading transition-all shadow-xs hover:shadow-md cursor-pointer"
                            >
                              <Radio className="w-4 h-4" />
                              <span>Join Waiting Room</span>
                            </button>
                          )
                        ) : (
                          <span className="flex-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span>Invite Link Only</span>
                          </span>
                        )}

                        <button
                          onClick={() => openEventPage(evt)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0078d4] dark:hover:border-[#04a4ec] text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold font-heading hover:text-[#0078d4] dark:hover:text-[#04a4ec] bg-white dark:bg-slate-800 transition cursor-pointer shrink-0"
                        >
                          <span>Details</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            currentPage={safePage}
            totalItems={visibleEvents.length}
            pageSize={EVENTS_PER_PAGE}
            onPageChange={setCurrentPage}
            itemLabel="events"
            className="mt-8"
          />
        </>
      )}

      {/* ======================================================== */}
      {/* 5. MODALS & POPUPS                                        */}
      {/* ======================================================== */}
      {showCreate && canCreateEvent && (
        <EventCreation onClose={() => setShowCreate(false)} />
      )}

      {editingEvent && canCreateEvent && (
        <EventCreation
          event={editingEvent}
          onClose={() => setEditingEvent(null)}
        />
      )}

      {eventToDelete && (
        <CustomAlert
          isOpen={Boolean(eventToDelete)}
          title="Delete Event Permanently?"
          message={`Are you sure you want to delete "${eventToDelete.title}"? This cannot be undone.`}
          confirmText="Yes, Delete Event"
          cancelText="Cancel"
          type="danger"
          onConfirm={() => {
            deleteEvent(eventToDelete.id);
            setEventToDelete(null);
          }}
          onCancel={() => setEventToDelete(null)}
        />
      )}
      <Footer />
    </div>
  );
};

export default Events;