import React, { useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import {
  CheckCircle2,
  Loader2,
  Search,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { db } from "../../lib/firebase";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import { useEventContext } from "../../store/EventContext";
import type { AppEvent, Role, User as AppUser } from "../../types";

interface PrivateEventInvitePanelProps {
  event: AppEvent;
}

export const PrivateEventInvitePanel: React.FC<PrivateEventInvitePanelProps> = ({
  event,
}) => {
  const { currentUser } = useAuth();
  const { allUsers } = useAppContext();
  const { inviteUserToPrivateEvent } = useEventContext();

  const [fallbackUsers, setFallbackUsers] = useState<AppUser[]>([]);
  const [loadingFallbackUsers, setLoadingFallbackUsers] = useState(false);
  const [emailSearchQuery, setEmailSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    status: boolean;
    user?: AppUser;
    email: string;
  } | null>(null);

  const [isInviting, setIsInviting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Reuse AppContext directory cache first to avoid duplicate full-collection Firestore scans
  const cachedEligibleUsers = useMemo<AppUser[]>(() => {
    if (allUsers.length === 0) return [];
    return allUsers.filter((u) => {
      const uEmail = String(u.email || "").trim().toLowerCase();
      const rawRole = String(u.role || "student").toLowerCase();
      const isSuperAdminAccount =
        rawRole === "super_admin" || uEmail === "ekenehq@gmail.com";
      const isOrgAccount =
        rawRole === "organization" || rawRole === "org_admin";
      return u.id !== currentUser?.id && !isSuperAdminAccount && !isOrgAccount;
    });
  }, [allUsers, currentUser?.id]);

  useEffect(() => {
    if (allUsers.length > 0) return;

    let active = true;
    const fetchRegisteredUsers = async () => {
      setLoadingFallbackUsers(true);
      try {
        const snap = await getDocs(collection(db, "backpack"));
        const usersList: AppUser[] = [];
        snap.forEach((doc) => {
          const data = doc.data();
          const userObj = Array.isArray(data.user) ? data.user[0] : data.user;
          const personalInfo = userObj?.personalInformation;
          const uEmail = String(personalInfo?.email || "").trim();
          const rawRole = String(personalInfo?.role || "student").toLowerCase();
          const isSuperAdminAccount =
            rawRole === "super_admin" ||
            uEmail.toLowerCase() === "ekenehq@gmail.com";
          const isOrgAccount =
            rawRole === "organization" || rawRole === "org_admin";

          if (
            personalInfo &&
            doc.id !== currentUser?.id &&
            !isSuperAdminAccount &&
            !isOrgAccount
          ) {
            usersList.push({
              id: doc.id,
              name: personalInfo.fullname || personalInfo.name || "User",
              email: uEmail,
              role: (rawRole === "instructor" ? "instructor" : "student") as Role,
              createdAt: personalInfo.createdAt || "",
            });
          }
        });
        if (active) {
          setFallbackUsers(usersList);
        }
      } catch (err) {
        console.error("Error fetching registered users:", err);
      } finally {
        if (active) {
          setLoadingFallbackUsers(false);
        }
      }
    };

    void fetchRegisteredUsers();
    return () => {
      active = false;
    };
  }, [currentUser?.id, allUsers.length]);

  const registeredUsers = allUsers.length > 0 ? cachedEligibleUsers : fallbackUsers;
  const loadingRegisteredUsers = allUsers.length > 0 ? false : loadingFallbackUsers;

  const handleSearchEmail = (queryToUse?: string) => {
    const raw = (queryToUse !== undefined ? queryToUse : emailSearchQuery)
      .trim()
      .toLowerCase();
    if (!raw) return;
    setFeedback(null);
    setIsSearching(true);

    window.setTimeout(() => {
      if (raw === "ekenehq@gmail.com") {
        setSearchResult({ status: false, email: raw });
        setIsSearching(false);
        return;
      }

      const matched = registeredUsers.find(
        (u) =>
          u.email?.toLowerCase() === raw &&
          u.role !== "super_admin" &&
          u.role !== "organization" &&
          u.email?.toLowerCase() !== "ekenehq@gmail.com",
      );

      if (matched) {
        setSearchResult({
          status: true,
          user: matched,
          email: raw,
        });
      } else {
        const partialMatched = registeredUsers.find(
          (u) =>
            u.email?.toLowerCase().includes(raw) &&
            u.role !== "super_admin" &&
            u.role !== "organization" &&
            u.email?.toLowerCase() !== "ekenehq@gmail.com",
        );
        if (partialMatched) {
          setSearchResult({
            status: true,
            user: partialMatched,
            email: raw,
          });
        } else {
          setSearchResult({
            status: false,
            email: raw,
          });
        }
      }
      setIsSearching(false);
    }, 150);
  };

  const isAlreadyInvited = (user?: AppUser): boolean => {
    if (!user) return false;
    const normEmail = user.email?.trim().toLowerCase();
    return (event.attendees ?? []).some(
      (a) =>
        a.status === "going" &&
        (a.userId === user.id ||
          (Boolean(normEmail) && a.email?.trim().toLowerCase() === normEmail)),
    );
  };

  const handleInviteFoundUser = async (user: AppUser) => {
    setFeedback(null);
    setIsInviting(true);
    try {
      const result = await inviteUserToPrivateEvent(event.id, {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      });
      if (result.ok) {
        setFeedback({
          type: "success",
          text: `${user.name} (${user.email}) has been invited and admitted to this private event.`,
        });
        setEmailSearchQuery("");
        setSearchResult(null);
      } else {
        setFeedback({
          type: "error",
          text: result.reason || "Unable to invite user.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Failed to invite user. Please try again.",
      });
    } finally {
      setIsInviting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 sm:p-5 space-y-3.5">
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 font-heading">
          <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <span>Invite Registered Backpack User</span>
          {loadingRegisteredUsers && (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
          )}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Verify &amp; search a registered platform user by email to directly invite and admit them to this private event (Returns TRUE or FALSE).
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
            feedback.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="p-3.5 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center">
            <Search className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
            Verify &amp; Search Platform User by Email
          </label>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Only accounts already registered on Backpack can be directly invited
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              type="email"
              value={emailSearchQuery}
              onChange={(e) => {
                setEmailSearchQuery(e.target.value);
                if (searchResult) {
                  setSearchResult(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSearchEmail();
                }
              }}
              placeholder="Enter user email to check platform status (e.g. user@gmail.com)..."
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-9 pr-8 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            {emailSearchQuery && (
              <button
                type="button"
                onClick={() => {
                  setEmailSearchQuery("");
                  setSearchResult(null);
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSearchEmail()}
            disabled={!emailSearchQuery.trim() || isSearching}
            className="px-4 sm:px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center shrink-0 cursor-pointer shadow-sm"
          >
            {isSearching ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5 mr-1.5" />
                <span>Search</span>
              </>
            )}
          </button>
        </div>

        {searchResult && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-700">
            {searchResult.status && searchResult.user ? (
              <div className="p-3.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 space-y-2.5 animate-in fade-in">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Result: TRUE
                    </span>
                    <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      Account Registered on Platform
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 text-[10px] uppercase font-extrabold rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100">
                    Platform Role: {searchResult.user.role}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1.5 border-t border-emerald-200/60 dark:border-emerald-800/60">
                  <div className="text-xs min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white text-sm truncate">
                      {searchResult.user.name}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400 font-mono text-[11px] truncate">
                      {searchResult.user.email}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isAlreadyInvited(searchResult.user) ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Already Admitted
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isInviting}
                        onClick={() => void handleInviteFoundUser(searchResult.user!)}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        {isInviting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{isInviting ? "Inviting..." : "Invite to Event"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 space-y-2 animate-in fade-in">
                <div className="flex items-center space-x-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider bg-amber-600 text-white shadow-xs">
                    <XCircle className="w-3.5 h-3.5 mr-1" /> Result: FALSE
                  </span>
                  <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    Account Not Found on Backpack
                  </span>
                </div>
                <p className="text-xs text-amber-950 dark:text-amber-300 pt-1 border-t border-amber-200/60 dark:border-amber-800/60">
                  No registered platform account found with email{" "}
                  <strong className="font-mono">{searchResult.email}</strong>. Only users already registered on Backpack can be directly invited here.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
