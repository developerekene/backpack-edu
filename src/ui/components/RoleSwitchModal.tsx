import React, { useState } from "react";
import { ArrowLeftRight, AlertTriangle, X, ShieldAlert, CheckCircle2 } from "lucide-react";
import {
  useAuth,
  getRoleSwitchCooldown,
  getRoleSwitchEligibility,
  ROLE_SWITCH_COOLDOWN_MONTHS,
} from "../../store/AuthContext";
import { useAppContext } from "../../store/AppContext";
import type { User } from "../../types";

interface RoleSwitchModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode?: "switch" | "restriction";
  restrictionTitle?: string;
  restrictionMessage?: string;
  targetRole?: "student" | "instructor";
  onSwitched?: (newRole: "student" | "instructor") => void;
}

const RoleSwitchModalBody: React.FC<
  Omit<RoleSwitchModalProps, "isOpen"> & { currentUser: User }
> = ({
  onClose,
  mode = "switch",
  restrictionTitle,
  restrictionMessage,
  targetRole,
  onSwitched,
  currentUser,
}) => {
  const { switchRole } = useAuth();
  const { courses, orgMembers, enrollmentRequests, refreshData } = useAppContext();

  const [step, setStep] = useState<1 | 2>(1);
  const [switching, setSwitching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSwitchableAccount =
    currentUser.email?.toLowerCase() !== "ekenehq@gmail.com" &&
    (currentUser.role === "student" || currentUser.role === "instructor");

  const resolvedTargetRole: "student" | "instructor" =
    targetRole || (currentUser.role === "student" ? "instructor" : "student");
  const targetLabel = resolvedTargetRole === "instructor" ? "Instructor" : "Student";

  const cooldown = getRoleSwitchCooldown(currentUser.lastRoleSwitchAt);
  const eligibility = getRoleSwitchEligibility(
    currentUser,
    courses,
    orgMembers,
    enrollmentRequests,
  );
  const canSwitch = isSwitchableAccount && cooldown.canSwitch && eligibility.eligible;
  const disqualificationReason = !isSwitchableAccount
    ? "Only Student and Instructor accounts can switch modes."
    : !cooldown.canSwitch
      ? cooldown.message
      : !eligibility.eligible
        ? eligibility.reason
        : null;

  const handleConfirmSwitch = async () => {
    if (!canSwitch || switching) return;
    setSwitching(true);
    setErrorMsg(null);
    try {
      await switchRole(resolvedTargetRole);
      refreshData().catch(() => {});
      onSwitched?.(resolvedTargetRole);
      onClose();
    } catch (err) {
      setErrorMsg((err as Error)?.message || "Unable to switch account role.");
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !switching) onClose();
      }}
      className="fixed inset-0 z-[80] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
    >
      <div className="bg-white dark:bg-[#0f2231] rounded-2xl max-w-md w-full border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                mode === "restriction" || !canSwitch
                  ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : "bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
              }`}
            >
              {mode === "restriction" || !canSwitch ? (
                <ShieldAlert className="w-4 h-4" />
              ) : (
                <ArrowLeftRight className="w-4 h-4" />
              )}
            </span>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white font-heading truncate">
              {restrictionTitle ||
                (canSwitch
                  ? step === 1
                    ? `Switch to ${targetLabel} Account?`
                    : `Confirm Switch to ${targetLabel}`
                  : "Account Switch Unavailable")}
            </h3>
          </div>
          <button
            type="button"
            disabled={switching}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {restrictionMessage && (
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {restrictionMessage}
            </p>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!canSwitch ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                {disqualificationReason}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : step === 1 ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200 space-y-1.5 leading-relaxed">
                <p className="font-bold">Step 1 of 2 — Review Switch Terms</p>
                <p>
                  Switching your account to <strong>{targetLabel}</strong> takes
                  effect immediately and locks role switching for{" "}
                  <strong>{ROLE_SWITCH_COOLDOWN_MONTHS} months</strong>.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] text-white text-xs font-bold transition cursor-pointer"
                >
                  Continue
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-xs text-sky-900 dark:text-sky-200 space-y-1.5 leading-relaxed">
                <p className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0078d4]" />
                  <span>Step 2 of 2 — Final Confirmation</span>
                </p>
                <p>
                  Confirm switching from{" "}
                  <strong className="capitalize">{currentUser.role}</strong> to{" "}
                  <strong>{targetLabel}</strong>. You will not be able to switch
                  again for {ROLE_SWITCH_COOLDOWN_MONTHS} months.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={switching}
                  onClick={() => setStep(1)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={switching}
                  onClick={handleConfirmSwitch}
                  className="px-4 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                >
                  {switching ? "Switching..." : `Confirm Switch to ${targetLabel}`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const RoleSwitchModal: React.FC<RoleSwitchModalProps> = ({
  isOpen,
  ...rest
}) => {
  const { currentUser } = useAuth();
  if (!isOpen || !currentUser) return null;
  return <RoleSwitchModalBody {...rest} currentUser={currentUser} />;
};
