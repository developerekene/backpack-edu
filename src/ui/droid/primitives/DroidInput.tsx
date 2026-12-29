import React, { useState } from "react";

/**
 * D'roid Technologies Limited — DroidInput
 * Architecture signature: @droid-tech/react-droidinput@0.1.1 & react-droidinput@0.0.5
 */
export type OptionType = {
  label: string;
  value: string;
  data?: unknown;
};

export type DroidInputProps = {
  label?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
  fullWidth?: boolean;
  multiline?: boolean;
  rows?: number;
  error?: boolean;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement | HTMLTextAreaElement>;
  errorColor?: string;
  helperTextColor?: string;
  isDropdown?: boolean;
  options?: OptionType[];
  onSelect?: (value: string, data?: unknown) => void;
  fontSize?: string;
  borderRadius?: string;
  haveBorderRadius?: boolean;
  backgroundColor?: string;
  haveBackgroundColor?: boolean;
  className?: string;
  inputClassName?: string;
};

const DroidInput: React.FC<DroidInputProps> = ({
  label,
  placeholder,
  value,
  defaultValue,
  onChange,
  startAdornment,
  endAdornment,
  fullWidth = true,
  multiline = false,
  rows = 3,
  error = false,
  helperText,
  required = false,
  disabled = false,
  inputProps,
  isDropdown = false,
  options = [],
  onSelect,
  className,
  inputClassName,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  return (
    <div
      data-droid-component="DroidInput"
      className={`${fullWidth ? "w-full" : "inline-block"} relative ${className || ""}`.trim()}
    >
      {label && (
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
          {label}
          {required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <div
        className={`flex items-center gap-2 rounded-lg border px-3 py-2 bg-white dark:bg-slate-900 transition-colors ${
          error
            ? "border-red-500 focus-within:ring-2 focus-within:ring-red-500/20"
            : "border-slate-300 dark:border-slate-700 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20"
        } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
      >
        {startAdornment && <span className="shrink-0 flex items-center">{startAdornment}</span>}
        {multiline ? (
          <textarea
            rows={rows}
            value={value}
            defaultValue={defaultValue}
            placeholder={placeholder}
            required={required}
            disabled={disabled}
            onChange={onChange}
            className={
              inputClassName ||
              "w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-y"
            }
            {...(inputProps as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
          />
        ) : (
          <input
            value={value}
            defaultValue={defaultValue}
            placeholder={placeholder}
            required={required}
            disabled={disabled}
            onFocus={() => {
              if (isDropdown) setDropdownOpen(true);
            }}
            onChange={onChange}
            className={
              inputClassName ||
              "w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            }
            {...(inputProps as React.InputHTMLAttributes<HTMLInputElement>)}
          />
        )}
        {endAdornment && <span className="shrink-0 flex items-center">{endAdornment}</span>}
      </div>

      {isDropdown && dropdownOpen && options.length > 0 && (
        <ul className="absolute z-40 mt-1 w-full max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1">
          {options.map((opt) => (
            <li key={opt.value}>
              <button
                type="button"
                onClick={() => {
                  onSelect?.(opt.value, opt.data);
                  setDropdownOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-sm text-slate-800 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {opt.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      {helperText && (
        <p
          className={`mt-1 text-xs ${
            error ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {helperText}
        </p>
      )}
    </div>
  );
};

export default DroidInput;
