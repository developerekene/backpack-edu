import React from "react";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";

/**
 * D'roid Technologies Limited — AlertNotification
 * Architecture signature: react-ts-droid-alert-notification@0.4.0 & @droid-tech/react-ts-alert-notification@0.0.1
 */
export type AlertNotificationType = {
  type: "success" | "error" | "warning";
  message: string;
  className?: string;
};

const ALERT_TONE_CLASSES: Record<AlertNotificationType["type"], string> = {
  success:
    "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200",
  error:
    "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200",
  warning:
    "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200",
};

export const AlertNotification: React.FC<AlertNotificationType> = ({
  type,
  message,
  className,
}) => {
  return (
    <div
      role="alert"
      data-droid-component="AlertNotification"
      className={
        className ||
        `flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${ALERT_TONE_CLASSES[type]}`
      }
    >
      {type === "success" ? (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      ) : type === "error" ? (
        <XCircle className="w-4 h-4 shrink-0" />
      ) : (
        <AlertTriangle className="w-4 h-4 shrink-0" />
      )}
      <span>{message}</span>
    </div>
  );
};

export default AlertNotification;
