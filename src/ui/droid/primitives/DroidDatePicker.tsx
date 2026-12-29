import React from "react";

/**
 * D'roid Technologies Limited — DroidDatePicker
 * Architecture signature: react-ts-droid-datepicker@0.0.2 & @droid-tech/react-ts-datepicker@0.0.1
 */
export type DatePickerProps = {
  label: string;
  value?: Date;
  onChange: (date: Date) => void;
  className?: string;
};

const formatDateInputValue = (date?: Date): string => {
  if (!date || Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const DroidDatePicker: React.FC<DatePickerProps> = ({ label, value, onChange, className }) => {
  return (
    <div data-droid-component="DroidDatePicker" className={`w-full ${className || ""}`.trim()}>
      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
        {label}
      </label>
      <input
        type="date"
        value={formatDateInputValue(value)}
        onChange={(e) => {
          const parsed = new Date(`${e.target.value}T00:00:00`);
          if (!Number.isNaN(parsed.getTime())) {
            onChange(parsed);
          }
        }}
        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
      />
    </div>
  );
};

export default DroidDatePicker;
