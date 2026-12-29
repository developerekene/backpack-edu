import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

/**
 * D'roid Technologies Limited — DroidDropdownSelect
 * Architecture signature: react-ts-droid-dropdown-select@0.0.2 & @droid-tech/react-ts-dropdown-select@0.0.1
 */
export type DropdownSelectProps = {
  label: string;
  options: {
    value: string | number;
    label: string;
  }[];
  value?: string | number;
  onChange: (value: string | number) => void;
  icon?: React.ReactNode;
  className?: string;
};

const DroidDropdownSelect: React.FC<DropdownSelectProps> = ({
  label,
  options,
  value,
  onChange,
  icon,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <div
      data-droid-component="DroidDropdownSelect"
      className={`relative w-full ${className || ""}`.trim()}
    >
      {label && (
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          {label}
        </span>
      )}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 hover:border-indigo-400 transition-colors cursor-pointer"
      >
        <span className="truncate">{selectedOption?.label || "Select an option"}</span>
        <span className="shrink-0">
          {icon || (
            <ChevronDown
              className={`w-4 h-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
            />
          )}
        </span>
      </button>
      {open && (
        <ul className="absolute z-40 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1">
          {options.map((opt) => (
            <li key={String(opt.value)}>
              <button
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-sm transition-colors cursor-pointer ${
                  opt.value === value
                    ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold"
                    : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {opt.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default DroidDropdownSelect;
