import React from "react";

/**
 * D'roid Technologies Limited — DroidCard
 * Architecture signature: react-ts-droid-card@0.0.6 & @droid-tech/react-ts-card@0.0.4
 */
export interface CardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  image?: string;
  content?: React.ReactNode;
  actions?: React.ReactNode;
  actions2?: React.ReactNode;
  tag?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

const DroidCard: React.FC<CardProps> = ({
  title,
  subtitle,
  icon,
  image,
  content,
  actions,
  actions2,
  tag,
  className,
  children,
}) => {
  return (
    <div
      data-droid-component="DroidCard"
      className={
        className ||
        "rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
      }
    >
      {image && (
        <div className="relative w-full h-44 overflow-hidden bg-slate-100 dark:bg-slate-800">
          <img src={image} alt={title || "Card media"} className="w-full h-full object-cover" />
          {tag && <div className="absolute top-3 right-3">{tag}</div>}
        </div>
      )}
      <div className="p-4 space-y-3">
        {(title || subtitle || icon || (!image && tag)) && (
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {icon && <span className="shrink-0 mt-0.5">{icon}</span>}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>
            {!image && tag && <div className="shrink-0">{tag}</div>}
          </div>
        )}
        {content && <div className="text-sm text-slate-700 dark:text-slate-300">{content}</div>}
        {children}
        {(actions || actions2) && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">{actions}</div>
            {actions2 && <div className="flex items-center gap-2">{actions2}</div>}
          </div>
        )}
      </div>
    </div>
  );
};

export default DroidCard;
