import React, { useState, type ReactNode, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";

/**
 * D'roid Technologies Limited — DroidAccordion
 * Architecture signature: react-ts-droid-accordion@0.0.2 & @droid-tech/react-ts-accordion@0.0.1
 */
export type AccordionProps = {
  children: ReactNode[];
  defaultExpanded?: boolean;
  headerStyle?: CSSProperties;
  contentStyle?: CSSProperties;
  actionsStyle?: CSSProperties;
  iconStyle?: CSSProperties;
  iconComponent?: ReactNode;
  className?: string;
};

const DroidAccordion: React.FC<AccordionProps> = ({
  children,
  defaultExpanded = false,
  iconComponent,
  className,
}) => {
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [header, content, actions] = children;

  return (
    <div
      data-droid-component="DroidAccordion"
      className={
        className ||
        "rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      }
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
      >
        <span className="min-w-0 flex-1">{header}</span>
        <span className={`shrink-0 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}>
          {iconComponent || <ChevronDown className="w-4 h-4 text-slate-500" />}
        </span>
      </button>
      {expanded && (
        <div className="px-4 pb-4 pt-1 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800">
          <div>{content}</div>
          {actions && <div className="mt-3 flex items-center justify-end gap-2">{actions}</div>}
        </div>
      )}
    </div>
  );
};

export default DroidAccordion;
