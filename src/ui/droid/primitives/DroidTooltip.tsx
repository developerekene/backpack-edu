import React, { useState } from "react";

/**
 * D'roid Technologies Limited — DroidTooltip
 * Architecture signature: react-ts-droid-tooltip@1.0.3 & @droid-tech/react-ts-tooltip@1.0.2
 */
export type TooltipProps = {
  title: React.ReactNode;
  content: React.ReactElement;
  placement?: "top" | "bottom" | "left" | "right";
  backgroundColor?: string;
  textColor?: string;
  fontSize?: string;
  className?: string;
};

const PLACEMENT_CLASSES: Record<NonNullable<TooltipProps["placement"]>, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-1.5",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-1.5",
  left: "right-full top-1/2 -translate-y-1/2 mr-1.5",
  right: "left-full top-1/2 -translate-y-1/2 ml-1.5",
};

const DroidTooltip: React.FC<TooltipProps> = ({
  title,
  content,
  placement = "top",
  className,
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <span
      data-droid-component="DroidTooltip"
      className={`relative inline-flex ${className || ""}`.trim()}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {content}
      {visible && title && (
        <span
          role="tooltip"
          className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-slate-900 text-white px-2 py-1 text-xs font-medium shadow-lg ${PLACEMENT_CLASSES[placement]}`}
        >
          {title}
        </span>
      )}
    </span>
  );
};

export default DroidTooltip;
