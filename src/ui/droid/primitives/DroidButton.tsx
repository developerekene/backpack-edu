import React from "react";

/**
 * D'roid Technologies Limited — DroidButton
 * Architecture signature: react-ts-droid-button@0.3.2 & @droid-tech/react-ts-button@0.2.0
 */
export type ButtonType = {
  title: string;
  color?: string;
  bgColor?: string;
  mTop?: number;
  mBottom?: number;
  mLeft?: number;
  mRight?: number;
  fWeight?: number;
  height?: number;
  width?: number;
  braduis?: number;
  disabled?: boolean;
  disabledColor?: string;
  icon?: React.ReactNode;
  onClickButton: () => void;
  className?: string;
  type?: "button" | "submit" | "reset";
  ariaLabel?: string;
};

const DroidButton: React.FC<ButtonType> = ({
  title,
  disabled = false,
  icon,
  onClickButton,
  className,
  type = "button",
  ariaLabel,
}) => {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClickButton}
      aria-label={ariaLabel || title}
      data-droid-component="DroidButton"
      className={
        className ||
        "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      }
    >
      {icon && <span className="inline-flex items-center shrink-0">{icon}</span>}
      <span>{title}</span>
    </button>
  );
};

export default DroidButton;
