import React from "react";

/**
 * D'roid Technologies Limited — DroidLoader
 * Architecture signature: react-ts-droid-loader@0.0.2 & @droid-tech/react-ts-loader@0.0.1
 */
export type LoaderProps = {
  size?: number;
  color?: string;
  className?: string;
  ariaLabel?: string;
};

const DroidLoader: React.FC<LoaderProps> = ({
  size = 28,
  className,
  ariaLabel = "Loading",
}) => {
  const sizeClass =
    size <= 20
      ? "w-4 h-4"
      : size <= 24
      ? "w-6 h-6"
      : size <= 30
      ? "w-7 h-7"
      : size <= 40
      ? "w-10 h-10"
      : "w-12 h-12";

  return (
    <div
      role="status"
      aria-label={ariaLabel}
      data-droid-component="DroidLoader"
      className={
        className ||
        `${sizeClass} rounded-full border-2 border-[#0078d4]/25 border-t-[#0078d4] animate-spin`
      }
    />
  );
};

export default DroidLoader;
