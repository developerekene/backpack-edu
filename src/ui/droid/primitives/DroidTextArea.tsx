import React from "react";

/**
 * D'roid Technologies Limited — DroidTextArea (DriodTextArea)
 * Architecture signature: react-ts-driod-textarea@0.0.8 & @droid-tech/react-ts-textarea@0.0.6
 */
export type TextAreaType = {
  bColor?: string;
  bWidth?: number;
  bRadius?: number;
  rws?: number;
  col?: number;
  mTop?: number;
  mBottom?: number;
  pHolder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  disabled?: boolean;
  className?: string;
};

const DroidTextArea: React.FC<TextAreaType> = ({
  rws = 4,
  col,
  pHolder,
  value,
  onChange,
  disabled = false,
  className,
}) => {
  return (
    <textarea
      rows={rws}
      cols={col}
      placeholder={pHolder}
      value={value}
      onChange={onChange}
      disabled={disabled}
      data-droid-component="DroidTextArea"
      className={
        className ||
        "w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60"
      }
    />
  );
};

export default DroidTextArea;
