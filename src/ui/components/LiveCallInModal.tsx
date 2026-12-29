import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Loader2,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Search,
  Users,
  X,
} from "lucide-react";
import { useAppContext } from "../../store/AppContext";
import { useEventContext } from "../../store/EventContext";
import { useAuth } from "../../store/AuthContext";
import { doesOrgMatchId } from "../../lib/orgPermissions";
import {
  fetchRoomCallIns,
  filterAndRankCallInCandidates,
  initiateLiveCallIn,
  isCallInStillRinging,
  respondToLiveCallIn,
  type CallInCandidate,
  type LiveCallInRecord,
} from "../../lib/liveCallIn";

interface LiveCallInModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomName: string;
  sessionTitle: string;
  courseId?: string;
  eventId?: string;
  isEventCall: boolean;
  callerName: string;
  callerRole: string;
  isHost: boolean;
  isModerator: boolean;
  senderId?: string;
  connectedIdentifiers: string[];
  onPreAdmitUser?: (userId: string) => Promise<void> | void;
}

export const LiveCallInModal: React.FC<LiveCallInModalProps> = ({
  isOpen,
  onClose,
  roomName,
  sessionTitle,
  courseId,
  eventId,
  isEventCall,
  callerName,
  callerRole,
  isHost,
  isModerator,
  senderId,
  connectedIdentifiers,
  onPreAdmitUser,
}) => {
  const { currentUser } = useAuth();
  const {
    allUsers,
    courses,
    organizations,
    enrollmentRequests,
    orgMembers,
    addNotification,
  } = useAppContext();
  const { events } = useEventContext();

  const [scope, setScope] = useState<"primary" | "all">("primary");
  const [searchQuery, setSearchQuery] = useState("");
  const [callNote, setCallNote] = useState("");
  const [callIns, setCallIns] = useState<LiveCallInRecord[]>([]);
  const [busyUserIds, setBusyUserIds] = useState<Record<string, boolean>>({});
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const connectedSet = useMemo(() => new Set(connectedIdentifiers), [connectedIdentifiers]);

  // Sync live call-in statuses while the modal is open
  useEffect(() => {
    if (!isOpen || !roomName) return;
    let active = true;

    const loadCallIns = async () => {
      const list = await fetchRoomCallIns(roomName, { courseId, eventId });
      if (active) setCallIns(list);
    };

    void loadCallIns();
    const pollTimer = window.setInterval(() => {
      void loadCallIns();
    }, 3000);
    const clockTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      window.clearInterval(clockTimer);
    };
  }, [isOpen, roomName, courseId, eventId]);

  // Build smart candidate directory (prioritizing course roster or event/org members, plus all Backpack users)
  const allCandidates = useMemo<CallInCandidate[]>(() => {
    const primaryIds = new Set<string>();
    const primaryEmails = new Set<string>();
    const groupLabelsById = new Map<string, string>();
    const groupLabelsByEmail = new Map<string, string>();

    const course = courseId ? courses.find((c) => c.id === courseId) : undefined;
    const matchedEvent = eventId ? events.find((e) => e.id === eventId) : undefined;
    const targetOrgId = course?.orgId || matchedEvent?.orgId;
    const targetOrg = targetOrgId
      ? organizations.find((o) => !o.isDeleted && doesOrgMatchId(o, targetOrgId))
      : undefined;

    const markPrimary = (uid: string | undefined, email: string | undefined, label: string) => {
      if (uid) {
        primaryIds.add(uid);
        if (!groupLabelsById.has(uid)) groupLabelsById.set(uid, label);
      }
      const cleanEmail = (email || "").trim().toLowerCase();
      if (cleanEmail) {
        primaryEmails.add(cleanEmail);
        if (!groupLabelsByEmail.has(cleanEmail)) groupLabelsByEmail.set(cleanEmail, label);
      }
    };

    if (courseId) {
      for (const req of enrollmentRequests) {
        if (req.courseId === courseId && req.status === "approved") {
          markPrimary(req.userId || req.studentId, req.userEmail, "Enrolled Student");
        }
      }
      for (const m of orgMembers) {
        const inCourse = Array.isArray(m.courseIds) && m.courseIds.includes(courseId);
        const inSameOrg = Boolean(targetOrg && doesOrgMatchId(targetOrg, m.orgId));
        if (inCourse || inSameOrg) {
          markPrimary(
            m.userId || m.id,
            m.email,
            m.role === "instructor" ? "Instructor" : inCourse ? "Course Member" : "Org Member",
          );
        }
      }
    }

    if (matchedEvent) {
      for (const reg of matchedEvent.registrations || []) {
        markPrimary(reg.userId, reg.email, "Registered Attendee");
      }
      for (const att of matchedEvent.attendees || []) {
        markPrimary(att.userId, att.email, "Event Attendee");
      }
      for (const wp of matchedEvent.waitingRoom || []) {
        markPrimary(wp.userId, wp.email, "Waiting Room");
      }
      for (const fac of matchedEvent.facilitators || []) {
        markPrimary(fac.id, fac.email, "Facilitator");
      }
      if (targetOrg) {
        for (const m of orgMembers) {
          if (doesOrgMatchId(targetOrg, m.orgId)) {
            markPrimary(
              m.userId || m.id,
              m.email,
              m.role === "instructor" ? "Org Instructor" : "Org Member",
            );
          }
        }
      }
    }

    const candidates: CallInCandidate[] = [];
    for (const u of allUsers) {
      if (!u?.id) continue;
      const emailLower = (u.email || "").trim().toLowerCase();
      const inPrimary =
        primaryIds.has(u.id) || (Boolean(emailLower) && primaryEmails.has(emailLower));
      candidates.push({
        id: u.id,
        name: u.name || u.email || "Backpack User",
        email: u.email || "",
        role: u.role || "student",
        inPrimaryGroup: inPrimary,
        groupLabel:
          groupLabelsById.get(u.id) ||
          (emailLower ? groupLabelsByEmail.get(emailLower) : undefined),
      });
    }
    return candidates;
  }, [
    allUsers,
    courseId,
    courses,
    enrollmentRequests,
    events,
    eventId,
    orgMembers,
    organizations,
  ]);

  const hasPrimaryCandidates = useMemo(
    () => allCandidates.some((c) => c.inPrimaryGroup && c.id !== currentUser?.id),
    [allCandidates, currentUser?.id],
  );

  const effectiveScope: "primary" | "all" =
    scope === "primary" && !hasPrimaryCandidates ? "all" : scope;

  const rankedCandidates = useMemo(
    () =>
      filterAndRankCallInCandidates({
        candidates: allCandidates,
        query: searchQuery,
        scope: effectiveScope,
        excludeUserId: currentUser?.id,
        connectedIdentifiers: connectedSet,
      }),
    [allCandidates, searchQuery, effectiveScope, currentUser?.id, connectedSet],
  );

  // Latest call-in record per target user
  const latestCallInByUserId = useMemo(() => {
    const map = new Map<string, LiveCallInRecord>();
    for (const item of callIns) {
      const prev = map.get(item.targetUserId);
      if (!prev || item.createdAt > prev.createdAt) {
        map.set(item.targetUserId, item);
      }
    }
    return map;
  }, [callIns]);

  const activeRingingList = useMemo(
    () => callIns.filter((item) => isCallInStillRinging(item, nowMs)),
    [callIns, nowMs],
  );

  if (!isOpen) return null;

  const handleCallUser = async (candidate: CallInCandidate) => {
    setFeedbackError(null);
    setBusyUserIds((prev) => ({ ...prev, [candidate.id]: true }));
    try {
      const res = await initiateLiveCallIn({
        roomName,
        courseId,
        eventId,
        sessionTitle,
        isEventCall,
        targetUserId: candidate.id,
        targetName: candidate.name,
        targetEmail: candidate.email,
        targetRole: candidate.role,
        callerName,
        role: callerRole,
        isHost,
        isModerator,
        senderId,
        note: callNote.trim() || undefined,
      });

      if (!res.success || !res.callIn) {
        setFeedbackError(res.error || "Unable to ring this user right now.");
        return;
      }

      if (res.callIns) {
        setCallIns(res.callIns);
      } else {
        setCallIns((prev) => [res.callIn!, ...prev.filter((c) => c.id !== res.callIn!.id)]);
      }

      // Also pre-admit on Firestore-backed event waiting rooms when available
      if (onPreAdmitUser) {
        Promise.resolve(onPreAdmitUser(candidate.id)).catch(() => {});
      }

      // Send a persistent Backpack notification so offline/mobile users also get a direct join link
      addNotification({
        userId: candidate.id,
        courseId,
        title: `${callerName} is calling you into "${sessionTitle}"`,
        message: callNote.trim()
          ? `${isHost ? "Host" : "Moderator"} called you in: "${callNote.trim()}"`
          : `${isHost ? "Host" : "Moderator"} invited you to join the live call now.`,
        type: "live_class",
        linkUrl: res.callIn.joinUrl,
        senderId: currentUser?.id,
        senderName: callerName,
        senderEmail: currentUser?.email,
      });
    } finally {
      setBusyUserIds((prev) => ({ ...prev, [candidate.id]: false }));
    }
  };

  const handleCancelCallIn = async (record: LiveCallInRecord) => {
    setFeedbackError(null);
    setBusyUserIds((prev) => ({ ...prev, [record.targetUserId]: true }));
    try {
      const res = await respondToLiveCallIn({
        callInId: record.id,
        roomName,
        courseId,
        eventId,
        status: "cancelled",
        isHost,
        isModerator,
        senderId,
      });
      if (res.callIns) {
        setCallIns(res.callIns);
      } else if (res.success) {
        setCallIns((prev) =>
          prev.map((c) => (c.id === record.id ? { ...c, status: "cancelled" } : c)),
        );
      }
    } finally {
      setBusyUserIds((prev) => ({ ...prev, [record.targetUserId]: false }));
    }
  };

  const formatRoleLabel = (role: string) => {
    const clean = (role || "student").replace(/_/g, " ");
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden text-left animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
              <PhoneOutgoing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate">
                Call In Users
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Ring Backpack members directly into &ldquo;{sessionTitle}&rdquo;
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer shrink-0"
            aria-label="Close call-in modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search, Scope Tabs & Optional Note */}
        <div className="px-5 py-3.5 border-b border-slate-800 space-y-2.5 shrink-0 bg-slate-950/40">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name or email..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-indigo-500 text-xs text-white placeholder-slate-500 outline-none transition"
              />
            </div>

            {hasPrimaryCandidates && (
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-xl shrink-0">
                <button
                  type="button"
                  onClick={() => setScope("primary")}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                    effectiveScope === "primary"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {isEventCall ? "Event & Org" : "Course Roster"}
                </button>
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                    effectiveScope === "all"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  All Users
                </button>
              </div>
            )}
          </div>

          <input
            type="text"
            value={callNote}
            onChange={(e) => setCallNote(e.target.value)}
            maxLength={160}
            placeholder="Optional message shown on their incoming call (e.g. Join us for Q&A)"
            className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-slate-600 text-xs text-slate-200 placeholder-slate-500 outline-none transition"
          />

          {feedbackError && (
            <p className="text-xs text-rose-400 font-medium">{feedbackError}</p>
          )}
        </div>

        {/* Active Ringing Summary */}
        {activeRingingList.length > 0 && (
          <div className="px-5 py-2.5 border-b border-slate-800 bg-emerald-950/20 flex items-center justify-between gap-2 text-xs text-emerald-300 shrink-0">
            <span className="font-semibold">
              Ringing {activeRingingList.length}{" "}
              {activeRingingList.length === 1 ? "person" : "people"} now — pre-admitted on answer
            </span>
          </div>
        )}

        {/* Candidate Directory */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {rankedCandidates.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <Users className="w-7 h-7 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">No matching users found</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {searchQuery.trim()
                  ? "Try searching a different name or email, or switch to All Users."
                  : "Switch to All Users to search and ring any signed-up Backpack member."}
              </p>
              {effectiveScope === "primary" && (
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className="mt-2 px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
                >
                  Browse All Users
                </button>
              )}
            </div>
          ) : (
            rankedCandidates.slice(0, 120).map((candidate) => {
              const latest = latestCallInByUserId.get(candidate.id);
              const isRingingNow = isCallInStillRinging(latest, nowMs);
              const secondsLeft = isRingingNow && latest
                ? Math.max(1, Math.ceil((latest.expiresAt - nowMs) / 1000))
                : 0;
              const isBusy = Boolean(busyUserIds[candidate.id]);

              return (
                <div
                  key={candidate.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center shrink-0">
                      {candidate.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {candidate.name}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate">
                        <span>{candidate.groupLabel || formatRoleLabel(candidate.role)}</span>
                        {candidate.email && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{candidate.email}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {candidate.isAlreadyInCall ? (
                      <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1 whitespace-nowrap">
                        <Check className="w-3.5 h-3.5" />
                        In call
                      </span>
                    ) : isRingingNow && latest ? (
                      <>
                        <span className="text-[11px] font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                          Ringing {secondsLeft}s
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleCancelCallIn(latest)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-xs font-semibold transition flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <PhoneOff className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      </>
                    ) : (
                      <>
                        {latest?.status === "accepted" && (
                          <span className="text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
                            Accepted
                          </span>
                        )}
                        {latest?.status === "declined" && (
                          <span className="text-[11px] font-medium text-rose-400 flex items-center gap-1 whitespace-nowrap">
                            <PhoneMissed className="w-3 h-3" />
                            Declined
                          </span>
                        )}
                        {latest?.status === "missed" && (
                          <span className="text-[11px] font-medium text-amber-400 whitespace-nowrap">
                            No answer
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleCallUser(candidate)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <PhoneCall className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {latest && latest.status !== "cancelled" ? "Call Again" : "Call In"}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-950/40 shrink-0">
          <span className="text-[11px] text-slate-400 tabular-nums">
            {rankedCandidates.length.toLocaleString()}{" "}
            {rankedCandidates.length === 1 ? "user" : "users"} shown
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
