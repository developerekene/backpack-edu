import React from "react";

/**
 * D'roid Technologies Limited — DroidAvatar
 * Architecture signature: react-ts-droid-avatar@0.0.2 & @droid-tech/react-ts-avatar@0.0.1
 */
export type AvatarVariant = "circular" | "rounded" | "square";
export type AvatarType = "image" | "text";

export type AvatarProps = {
  variant?: AvatarVariant;
  type?: AvatarType;
  src?: string;
  alt?: string;
  children?: React.ReactNode;
  size?: number;
  fontSize?: number;
  color?: string;
  bgcolor?: string;
  badgeContent?: React.ReactNode;
  badgeColor?: string;
  badgeBgColor?: string;
  badgeSize?: number;
  group?: boolean;
  className?: string;
};

const VARIANT_CLASSES: Record<AvatarVariant, string> = {
  circular: "rounded-full",
  rounded: "rounded-xl",
  square: "rounded-none",
};

const DroidAvatar: React.FC<AvatarProps> = ({
  variant = "circular",
  type = "image",
  src,
  alt = "Avatar",
  children,
  size = 40,
  badgeContent,
  className,
}) => {
  const sizeClass =
    size <= 28
      ? "w-7 h-7 text-xs"
      : size <= 36
      ? "w-9 h-9 text-xs"
      : size <= 44
      ? "w-10 h-10 text-sm"
      : "w-12 h-12 text-base";

  return (
    <span data-droid-component="DroidAvatar" className="relative inline-flex shrink-0">
      <span
        className={
          className ||
          `${sizeClass} ${VARIANT_CLASSES[variant]} inline-flex items-center justify-center overflow-hidden bg-indigo-600 text-white font-bold select-none`
        }
      >
        {type === "image" && src ? (
          <img src={src} alt={alt} className="w-full h-full object-cover" />
        ) : (
          children || alt.slice(0, 2).toUpperCase()
        )}
      </span>
      {badgeContent !== undefined && badgeContent !== null && (
        <span className="absolute -bottom-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
          {badgeContent}
        </span>
      )}
    </span>
  );
};

export default DroidAvatar;
