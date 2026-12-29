import React, { useEffect, useMemo, useState } from "react";
import {
  Users,
  UserPlus,
  Mail,
  Trash2,
  CheckCircle2,
  X,
  Loader2,
  Plus,
  AlertCircle,
  ShieldCheck,
  Search,
  Briefcase,
  ArrowRight,
  XCircle,
} from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../../lib/firebase";
import {
  Organization,
  OrganizationAdmin,
  OrgMember,
  Role,
  User as AppUser,
} from "../../types";
import { useAppContext } from "../../store/AppContext";
import { useAuth } from "../../store/AuthContext";
import { generateId } from "../../lib/id";
import {
  doesOrgMatchId,
  FULL_INSTITUTION_ADMIN_PERMISSIONS,
  isOrgMemberAdmin,
} from "../../lib/orgPermissions";

interface StaffManagementProps {
  organization: Organization;
}

const ADMIN_PERMISSION_OPTIONS = [
  { id: "profile_edit", label: "School Profile & Settings" },
  { id: "admissions_manage", label: "Admissions & Applications" },
  { id: "course_create", label: "Course Creation & Editing" },
  { id: "attendance_edit", label: "Attendance & Gate Check-ins" },
  { id: "member_manage", label: "Staff & Student Management" },
  { id: "payroll_manage", label: "Instructor Payroll" },
  { id: "events_manage", label: "Institutional Events & Journal" },
  { id: "domain_manage", label: "Domain & Branding" },
];

interface UnifiedAdminEntry {
  key: string;
  adminId?: string;
  memberId?: string;
  userId?: string;
  name: string;
  email: string;
  adminTitle?: string;
  isInvited?: boolean;
  permissions: string[];
}

export const StaffManagement: React.FC<StaffManagementProps> = ({
  organization,
}) => {
  const { currentUser } = useAuth();
  const {
    updateOrganization,
    orgMembers,
    addOrgMember,
    updateOrgMember,
    allUsers,
  } = useAppContext();

  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const [removingKey, setRemovingKey] = useState<string | null>(null);

  // Registered platform users (Firestore + AppContext merged, same email-search flow as inviting instructors)
  const [fetchedUsers, setFetchedUsers] = useState<AppUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [emailSearchQuery, setEmailSearchQuery] = useState("");
  const [isSearchingEmail, setIsSearchingEmail] = useState(false);
  const [emailSearchResult, setEmailSearchResult] = useState<{
    found: boolean;
    user?: AppUser;
    email: string;
  } | null>(null);

  // Admin form state
  const [selectedUserId, setSelectedUserId] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminTitle, setAdminTitle] = useState("");
  const [inviteNote, setInviteNote] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(
    () => [...FULL_INSTITUTION_ADMIN_PERMISSIONS],
  );

  // Reuse AppContext allUsers cache first; only fall back to Firestore if empty
  useEffect(() => {
    if (!showAddModal || allUsers.length > 0) return;
    let active = true;
    const loadRegisteredUsers = async () => {
      setLoadingUsers(true);
      try {
        const snap = await getDocs(collection(db, "backpack"));
        const list: AppUser[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const userObj = Array.isArray(data.user) ? data.user[0] : data.user;
          const personalInfo = userObj?.personalInformation;
          const uEmail = String(personalInfo?.email || "").trim();
          const rawRole = String(personalInfo?.role || "student").toLowerCase();
          if (personalInfo && docSnap.id !== currentUser?.id && uEmail) {
            list.push({
              id: docSnap.id,
              name: personalInfo.fullname || personalInfo.name || "User",
              email: uEmail,
              role: rawRole as Role,
              createdAt: personalInfo.createdAt || "",
            });
          }
        });
        if (active) setFetchedUsers(list);
      } catch (err) {
        console.error("Error loading registered users for admin invite:", err);
      } finally {
        if (active) setLoadingUsers(false);
      }
    };
    void loadRegisteredUsers();
    return () => {
      active = false;
    };
  }, [showAddModal, currentUser?.id, allUsers.length]);

  // Combined directory of registered platform users
  const platformUsers = useMemo(() => {
    const byKey = new Map<string, AppUser>();
    for (const u of allUsers) {
      const k = u.email?.trim().toLowerCase() || u.id;
      if (k) byKey.set(k, u);
    }
    for (const u of fetchedUsers) {
      const k = u.email?.trim().toLowerCase() || u.id;
      if (k) byKey.set(k, u);
    }
    return Array.from(byKey.values());
  }, [allUsers, fetchedUsers]);

  // Unified list of current Institution Admins (merging organization.admins + admin orgMembers)
  const adminList = useMemo<UnifiedAdminEntry[]>(() => {
    const byKey = new Map<string, UnifiedAdminEntry>();

    for (const staff of organization.admins || []) {
      const emailKey = (staff.email || "").trim().toLowerCase();
      const matchedUser = platformUsers.find(
        (u) =>
          (staff.userId && u.id === staff.userId) ||
          (emailKey && u.email?.trim().toLowerCase() === emailKey),
      );
      const key = matchedUser?.id || staff.userId || emailKey || staff.id;
      if (!key) continue;
      byKey.set(key, {
        key,
        adminId: staff.id,
        userId: matchedUser?.id || staff.userId,
        name: matchedUser?.name || staff.name || staff.email || "Institution Admin",
        email: staff.email || matchedUser?.email || "",
        adminTitle: staff.adminTitle,
        isInvited: !matchedUser && !staff.userId,
        permissions:
          staff.permissions && staff.permissions.length > 0
            ? staff.permissions
            : FULL_INSTITUTION_ADMIN_PERMISSIONS,
      });
    }

    for (const member of orgMembers) {
      if (!doesOrgMatchId(organization, member.orgId)) continue;
      if (!isOrgMemberAdmin(member)) continue;
      const emailKey = (member.email || "").trim().toLowerCase();
      const matchedUser = platformUsers.find(
        (u) =>
          (member.userId && u.id === member.userId) ||
          (emailKey && u.email?.trim().toLowerCase() === emailKey),
      );
      const existing = Array.from(byKey.values()).find(
        (entry) =>
          (member.userId && entry.userId === member.userId) ||
          (matchedUser && entry.userId === matchedUser.id) ||
          (emailKey && entry.email.toLowerCase() === emailKey),
      );
      if (existing) {
        existing.memberId = member.id;
        if (!existing.userId && (matchedUser?.id || member.userId)) {
          existing.userId = matchedUser?.id || member.userId;
        }
        if (!existing.adminTitle && member.adminTitle) {
          existing.adminTitle = member.adminTitle;
        }
        if (!existing.userId && member.status === "invited") {
          existing.isInvited = true;
        }
      } else {
        const resolvedUid = matchedUser?.id || member.userId;
        const key = resolvedUid || emailKey || member.id;
        byKey.set(key, {
          key,
          memberId: member.id,
          userId: resolvedUid,
          name: matchedUser?.name || member.name || member.email || "Institution Admin",
          email: member.email || matchedUser?.email || "",
          adminTitle: member.adminTitle,
          isInvited: !resolvedUid || member.status === "invited",
          permissions: FULL_INSTITUTION_ADMIN_PERMISSIONS,
        });
      }
    }

    return Array.from(byKey.values());
  }, [organization, orgMembers, platformUsers]);

  const existingAdminKeys = useMemo(() => {
    const keys = new Set<string>();
    adminList.forEach((a) => {
      if (a.userId) keys.add(a.userId);
      if (a.email) keys.add(a.email.toLowerCase());
    });
    return keys;
  }, [adminList]);

  // Existing org instructors who are not yet admins
  const eligibleOrgInstructors = useMemo(() => {
    return orgMembers.filter((m) => {
      if (!doesOrgMatchId(organization, m.orgId)) return false;
      if (m.role !== "instructor") return false;
      if (m.status === "removed" || m.status === "ended") return false;
      const emailLower = (m.email || "").trim().toLowerCase();
      return !(
        (m.userId && existingAdminKeys.has(m.userId)) ||
        (emailLower && existingAdminKeys.has(emailLower))
      );
    });
  }, [orgMembers, organization, existingAdminKeys]);

  const resetModalForm = () => {
    setEmailSearchQuery("");
    setEmailSearchResult(null);
    setSelectedUserId("");
    setAdminName("");
    setAdminEmail("");
    setAdminTitle("");
    setInviteNote("");
    setSelectedPermissions([...FULL_INSTITUTION_ADMIN_PERMISSIONS]);
    setError("");
  };

  const handleSelectCandidate = (candidate: {
    userId?: string;
    name: string;
    email: string;
  }) => {
    setSelectedUserId(candidate.userId || "");
    setAdminName(candidate.name);
    setAdminEmail(candidate.email);
    setEmailSearchQuery(candidate.email);
    setError("");
  };

  const handleSearchEmail = (queryOverride?: string) => {
    const raw = (queryOverride !== undefined ? queryOverride : emailSearchQuery)
      .trim()
      .toLowerCase();
    if (!raw) return;
    setError("");
    setIsSearchingEmail(true);

    setTimeout(() => {
      if (raw === "ekenehq@gmail.com") {
        setEmailSearchResult({ found: false, email: raw });
        setIsSearchingEmail(false);
        return;
      }

      const exact = platformUsers.find(
        (u) =>
          u.email?.trim().toLowerCase() === raw &&
          u.role !== "super_admin" &&
          u.email?.trim().toLowerCase() !== "ekenehq@gmail.com",
      );

      if (exact) {
        setEmailSearchResult({ found: true, user: exact, email: raw });
      } else {
        const partial = platformUsers.find(
          (u) =>
            u.email?.trim().toLowerCase().includes(raw) &&
            u.role !== "super_admin" &&
            u.email?.trim().toLowerCase() !== "ekenehq@gmail.com",
        );
        if (partial) {
          setEmailSearchResult({ found: true, user: partial, email: raw });
        } else {
          setEmailSearchResult({ found: false, email: raw });
        }
      }
      setIsSearchingEmail(false);
    }, 120);
  };

  const matchedUserForEmail = useMemo(() => {
    const cleanEmail = adminEmail.trim().toLowerCase();
    if (!cleanEmail && !selectedUserId) return undefined;
    return platformUsers.find(
      (u) =>
        (selectedUserId && u.id === selectedUserId) ||
        (cleanEmail && u.email?.trim().toLowerCase() === cleanEmail),
    );
  }, [platformUsers, selectedUserId, adminEmail]);

  const isInvitingUnregistered = Boolean(
    adminEmail.trim() && !selectedUserId && !matchedUserForEmail,
  );

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = adminEmail.trim().toLowerCase();
    const cleanName = adminName.trim();
    if (!cleanEmail || !cleanName) {
      setError("Please enter both full name and email address.");
      return;
    }

    if (cleanEmail === "ekenehq@gmail.com") {
      setError("This account cannot be invited as an Institution Admin.");
      return;
    }

    if (matchedUserForEmail && matchedUserForEmail.role !== "instructor") {
      setError(
        matchedUserForEmail.role === "student"
          ? "Student accounts cannot be added as Institution Admins. Only instructor accounts or unregistered emails can be invited."
          : "Organisation or system accounts cannot be added as Institution Admins.",
      );
      return;
    }

    if (
      existingAdminKeys.has(cleanEmail) ||
      (matchedUserForEmail && existingAdminKeys.has(matchedUserForEmail.id))
    ) {
      setError("This person is already an Institution Admin or has a pending admin invite.");
      return;
    }

    const resolvedUserId = selectedUserId || matchedUserForEmail?.id || undefined;
    const isUnregisteredInvite = !resolvedUserId;
    const resolvedName =
      cleanName || matchedUserForEmail?.name || cleanEmail.split("@")[0];
    const resolvedTitle = adminTitle.trim() || "Institution Admin";
    const resolvedPerms =
      selectedPermissions.length > 0
        ? selectedPermissions
        : [...FULL_INSTITUTION_ADMIN_PERMISSIONS];

    setIsSubmitting(true);
    setError("");

    try {
      const newAdmin: OrganizationAdmin = {
        id: generateId("admin"),
        orgId: organization.id,
        userId: resolvedUserId,
        email: cleanEmail,
        name: resolvedName,
        role: "admin",
        adminTitle: resolvedTitle,
        permissions: resolvedPerms,
        addedAt: new Date().toISOString(),
      };

      const prevAdmins = (organization.admins || []).filter(
        (a) =>
          a.email?.toLowerCase() !== cleanEmail &&
          (!resolvedUserId || a.userId !== resolvedUserId),
      );
      const nextAdmins = [...prevAdmins, newAdmin];

      const nextAdminUserIds = Array.from(
        new Set([
          ...(organization.adminUserIds || []),
          ...(resolvedUserId ? [resolvedUserId] : []),
        ]),
      );

      await updateOrganization(organization.id, {
        admins: nextAdmins,
        adminUserIds: nextAdminUserIds,
      });

      // Sync OrgMember record so admins also participate in payroll, gate check-ins, duty clock-ins, and registration invites
      const existingMember = orgMembers.find(
        (m) =>
          doesOrgMatchId(organization, m.orgId) &&
          ((resolvedUserId && m.userId === resolvedUserId) ||
            m.email?.trim().toLowerCase() === cleanEmail),
      );

      if (existingMember) {
        await updateOrgMember(existingMember.id, {
          userId: resolvedUserId || existingMember.userId,
          isOrgAdmin: true,
          adminTitle: resolvedTitle,
          inviteNote: inviteNote.trim() || existingMember.inviteNote,
          status: isUnregisteredInvite
            ? "invited"
            : existingMember.status === "removed" ||
                existingMember.status === "ended" ||
                existingMember.status === "invited"
              ? "active"
              : existingMember.status,
        });
      } else {
        const newMember: OrgMember = {
          id: generateId("member"),
          orgId: organization.id,
          userId: resolvedUserId,
          name: resolvedName,
          email: cleanEmail,
          role: "instructor",
          isOrgAdmin: true,
          adminTitle: resolvedTitle,
          department: "Administration",
          courseIds: [],
          joinedAt: new Date().toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          }),
          status: isUnregisteredInvite ? "invited" : "active",
          requiresPayment: false,
          requiresDocuments: false,
          inviteNote: inviteNote.trim() || undefined,
        };
        await addOrgMember(newMember);
      }

      setStatusNotice(
        isUnregisteredInvite
          ? `Sent Institution Admin registration invitation to ${resolvedName} (${cleanEmail}).`
          : `${resolvedName} now has Institution Admin access for ${organization.name}.`,
      );
      setTimeout(() => setStatusNotice(""), 4500);
      resetModalForm();
      setShowAddModal(false);
    } catch {
      setError("Failed to add Institution Admin. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveAdmin = async (entry: UnifiedAdminEntry) => {
    setRemovingKey(entry.key);
    try {
      const emailLower = entry.email.trim().toLowerCase();
      const updatedAdmins = (organization.admins || []).filter(
        (a) =>
          a.id !== entry.adminId &&
          (!entry.userId || a.userId !== entry.userId) &&
          (!emailLower || a.email?.trim().toLowerCase() !== emailLower),
      );
      const updatedAdminUserIds = (organization.adminUserIds || []).filter(
        (uid) => uid !== entry.userId,
      );

      await updateOrganization(organization.id, {
        admins: updatedAdmins,
        adminUserIds: updatedAdminUserIds,
      });

      const matchingMembers = orgMembers.filter(
        (m) =>
          doesOrgMatchId(organization, m.orgId) &&
          (m.id === entry.memberId ||
            (entry.userId && m.userId === entry.userId) ||
            (emailLower && m.email?.trim().toLowerCase() === emailLower)),
      );
      for (const m of matchingMembers) {
        if (m.isOrgAdmin || m.role === "org_admin" || m.role === "admin") {
          await updateOrgMember(m.id, {
            isOrgAdmin: false,
            adminTitle: undefined,
            ...(m.role === "org_admin" || m.role === "admin"
              ? { role: "instructor" }
              : {}),
          });
        }
      }

      setStatusNotice(`Removed Institution Admin access for ${entry.name}.`);
      setTimeout(() => setStatusNotice(""), 4000);
    } catch {
      setError("Failed to remove Institution Admin access.");
    } finally {
      setRemovingKey(null);
      setConfirmRemoveKey(null);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 sm:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-700 pb-5">
        <div className="flex items-center space-x-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white font-heading">
              Organisation Admins &amp; Staff
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-body mt-0.5">
              Appoint registered instructors or invite new admins by email to manage school profile, admissions, courses, attendance, check-ins, and payroll.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            resetModalForm();
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold rounded-xl transition shadow-md shadow-indigo-600/20 shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add / Invite Admin</span>
        </button>
      </div>

      {statusNotice && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      <div className="space-y-3">
        {adminList.length === 0 ? (
          <div className="py-10 text-center bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 px-4">
            <Users className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              No Organisation Admins appointed yet.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Add existing instructors or invite unregistered admin staff by email. All added admins can be paid via payroll and clock in and out just like every other instructor.
            </p>
            <button
              type="button"
              onClick={() => {
                resetModalForm();
                setShowAddModal(true);
              }}
              className="mt-4 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              + Add or Invite your first Organisation Admin
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {adminList.map((staff) => {
              const isSelf =
                Boolean(currentUser?.id && staff.userId === currentUser.id) ||
                Boolean(
                  currentUser?.email &&
                    staff.email.toLowerCase() === currentUser.email.toLowerCase(),
                );
              const isConfirming = confirmRemoveKey === staff.key;
              return (
                <div
                  key={staff.key}
                  className="p-4 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-sm shrink-0">
                      {(staff.name || staff.email).charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {staff.name}
                        </h4>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          {staff.adminTitle || "Organisation Admin"}
                        </span>
                        {staff.isInvited && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                            Invited (Pending Signup)
                          </span>
                        )}
                        {isSelf && (
                          <span className="text-[10px] font-semibold text-slate-400">
                            (You)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {staff.email}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Access: Profile, Admissions, Courses, Attendance &amp; Check-ins, Payroll &amp; Events
                      </p>
                    </div>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={removingKey === staff.key}
                            onClick={() => handleRemoveAdmin(staff)}
                            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                          >
                            {removingKey === staff.key ? "Removing..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveKey(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveKey(staff.key)}
                          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition cursor-pointer"
                          title="Revoke Institution Admin access"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#0f2231] rounded-3xl max-w-xl w-full border border-[#d6e9f8] dark:border-[#1e3a52] shadow-2xl p-6 sm:p-8 space-y-5 animate-in zoom-in-95 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white font-heading">
                    Add or Invite Organisation Admin
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-body">
                    Appoint a registered instructor or invite an unregistered admin by email
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 rounded-xl text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleAddAdmin} className="space-y-4 font-body">
              {/* Quick pick from existing org instructors */}
              {eligibleOrgInstructors.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                    Select from Your Organisation&apos;s Instructors
                  </label>
                  <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                    {eligibleOrgInstructors.map((inst) => {
                      const isPicked =
                        adminEmail.toLowerCase() === inst.email.toLowerCase();
                      return (
                        <button
                          key={inst.id}
                          type="button"
                          onClick={() =>
                            handleSelectCandidate({
                              userId: inst.userId,
                              name: inst.name,
                              email: inst.email,
                            })
                          }
                          className={`w-full text-left p-2.5 rounded-xl border text-xs flex items-center justify-between transition cursor-pointer ${
                            isPicked
                              ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:border-indigo-400 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Briefcase className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <div className="min-w-0">
                              <p className="font-bold truncate">{inst.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {inst.email}
                              </p>
                            </div>
                          </div>
                          {isPicked && (
                            <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Verify & Search Platform User by Email (same flow as inviting instructors) */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center">
                    <Search className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
                    Verify &amp; Search Platform User by Email
                    {loadingUsers && (
                      <Loader2 className="w-3 h-3 ml-1.5 animate-spin text-indigo-500" />
                    )}
                  </label>
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="email"
                      value={emailSearchQuery}
                      onChange={(e) => {
                        setEmailSearchQuery(e.target.value);
                        if (emailSearchResult) setEmailSearchResult(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSearchEmail();
                        }
                      }}
                      placeholder="Enter email to check if registered on Backpack..."
                      className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                    {emailSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmailSearchQuery("");
                          setEmailSearchResult(null);
                        }}
                        className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSearchEmail()}
                    disabled={!emailSearchQuery.trim() || isSearchingEmail}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center shrink-0 cursor-pointer"
                  >
                    {isSearchingEmail ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Search className="w-3.5 h-3.5 mr-1.5" />
                        <span>Search</span>
                      </>
                    )}
                  </button>
                </div>

                {emailSearchResult && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700">
                    {emailSearchResult.found && emailSearchResult.user ? (
                      <div className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-black uppercase bg-emerald-600 text-white">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Result: TRUE
                          </span>
                          <span className="px-2 py-0.5 text-[10px] uppercase font-bold rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100">
                            Role: {emailSearchResult.user.role}
                          </span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="text-xs">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {emailSearchResult.user.name}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                              {emailSearchResult.user.email}
                            </p>
                            {emailSearchResult.user.role !== "instructor" && (
                              <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 font-medium">
                                Only registered instructor accounts or unregistered emails can be appointed as Institution Admins.
                              </p>
                            )}
                          </div>
                          {emailSearchResult.user.role === "instructor" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectCandidate({
                                  userId: emailSearchResult.user!.id,
                                  name: emailSearchResult.user!.name,
                                  email: emailSearchResult.user!.email,
                                })
                              }
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition flex items-center shrink-0 cursor-pointer"
                            >
                              Select &amp; Auto-fill <ArrowRight className="w-3.5 h-3.5 ml-1" />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 space-y-2">
                        <div className="flex items-center space-x-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-black uppercase bg-amber-600 text-white">
                            <XCircle className="w-3 h-3 mr-1" /> Result: FALSE
                          </span>
                          <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                            Account Not Found on Backpack
                          </span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <p className="text-xs text-amber-950 dark:text-amber-300">
                            No platform account found for{" "}
                            <strong className="font-mono">{emailSearchResult.email}</strong>. Enter their details below to send an admin registration invite.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setAdminEmail(emailSearchResult.email);
                              setSelectedUserId("");
                            }}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-bold transition shrink-0 cursor-pointer"
                          >
                            Use Email Below
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="e.g. Amaka Okafor"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => {
                        setAdminEmail(e.target.value);
                        if (selectedUserId) setSelectedUserId("");
                      }}
                      placeholder="admin@school.edu"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                  Admin Role / Title (Optional)
                </label>
                <input
                  type="text"
                  value={adminTitle}
                  onChange={(e) => setAdminTitle(e.target.value)}
                  placeholder="e.g. Vice Principal, Registrar, Admissions Officer, Bursar"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 text-slate-900 dark:text-white"
                />
              </div>

              {isInvitingUnregistered && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                    Invitation Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={inviteNote}
                    onChange={(e) => setInviteNote(e.target.value)}
                    placeholder="Welcome note or onboarding instructions for the invited admin..."
                    className="w-full px-3.5 py-2 rounded-xl border border-[#d6e9f8] dark:border-[#1e3a52] bg-[#f8fafd] dark:bg-[#132838] text-xs outline-none focus:ring-2 focus:ring-indigo-500/30 text-slate-900 dark:text-white"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 font-heading">
                  Administrative Responsibilities
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ADMIN_PERMISSION_OPTIONS.map((p) => (
                    <label
                      key={p.id}
                      className="flex items-center space-x-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 cursor-pointer hover:border-indigo-500/30 transition"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPermissions.includes(p.id)}
                        onChange={(e) => {
                          const perms = e.target.checked
                            ? [...selectedPermissions, p.id]
                            : selectedPermissions.filter((x) => x !== p.id);
                          setSelectedPermissions(perms);
                        }}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {p.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 bg-[#e2f0fb] dark:bg-[#1a384f] hover:bg-[#d6e9f8] text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition font-heading cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !adminEmail.trim() || !adminName.trim()}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 font-heading shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isInvitingUnregistered ? "Send Admin Invite" : "Grant Admin Access"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
