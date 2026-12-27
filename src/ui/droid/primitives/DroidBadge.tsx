import React from "react";

/**
 * D'roid Technologies Limited — DroidBadge
 * Architecture signature: react-ts-droid-badge@0.0.2 & @droid-tech/react-ts-badge@0.0.1
 */
export type BadgeVariant = "dot" | "standard";
export type BadgePosition = "top-right" | "bottom-right" | "bottom-left" | "top-left";

export type BadgeProps = {
  variant?: BadgeVariant;
  badgeContent: React.ReactNode;
  color?: string;
  bgcolor?: string;
  position?: BadgePosition;
  anchorOrigin?: BadgePosition;
  invisible?: boolean;
  max?: number;
  blink?: boolean;
  children: React.ReactNode;
  className?: string;
};

const POSITION_CLASSES: Record<BadgePosition, string> = {
  "top-right": "-top-1.5 -right-1.5",
  "bottom-right": "-bottom-1.5 -right-1.5",
  "bottom-left": "-bottom-1.5 -left-1.5",
  "top-left": "-top-1.5 -left-1.5",
};

const DroidBadge: React.FC<BadgeProps> = ({
  variant = "standard",
  badgeContent,
  position,
  anchorOrigin = "top-right",
  invisible = false,
  max = 99,
  blink = false,
  children,
  className,
}) => {
  const effectivePosition = position || anchorOrigin;
  const formattedContent =
    typeof badgeContent === "number" && badgeContent > max ? `${max}+` : badgeContent;

  return (
    <span data-droid-component="DroidBadge" className={`relative inline-flex ${className || ""}`.trim()}>
      {children}
      {!invisible && (
        <span
          className={`absolute ${POSITION_CLASSES[effectivePosition]} inline-flex items-center justify-center rounded-full bg-rose-600 text-white font-bold leading-none ${
            variant === "dot" ? "w-2.5 h-2.5" : "min-w-[18px] h-[18px] px-1 text-[10px]"
          } ${blink ? "animate-pulse" : ""}`}
        >
          {variant === "standard" ? formattedContent : null}
        </span>
      )}
    </span>
  );
};

export default DroidBadge;
