import React from "react";

/**
 * D'roid Technologies Limited — AppCheckbox
 * Architecture signature: @droid-tech/react-ts-checkbox@0.0.1
 */
export type CheckBoxType = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean, event?: React.ChangeEvent<HTMLInputElement>) => void;
  disabled?: boolean;
  className?: string;
};

const AppCheckbox: React.FC<CheckBoxType> = ({
  label,
  checked,
  onChange,
  disabled = false,
  className,
}) => {
  return (
    <label
      data-droid-component="AppCheckbox"
      className={
        className ||
        `inline-flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200 select-none ${
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
        }`
      }
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked, e)}
        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
      />
      <span>{label}</span>
    </label>
  );
};

export default AppCheckbox;
