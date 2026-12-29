import React, { useState } from "react";

/**
 * D'roid Technologies Limited — DroidTabs
 * Architecture signature: react-ts-droidtabs@0.4.0 & @droid-tech/react-ts-tabs@0.0.1
 */
export interface DroidTabItem {
  id: string;
  label: React.ReactNode;
  content: React.ReactNode;
}

export interface DroidTabsProps {
  tabs: DroidTabItem[];
  defaultTabId?: string;
  activeTabId?: string;
  onTabChange?: (tabId: string) => void;
  className?: string;
}

const DroidTabs: React.FC<DroidTabsProps> = ({
  tabs,
  defaultTabId,
  activeTabId,
  onTabChange,
  className,
}) => {
  const [internalActive, setInternalActive] = useState<string>(
    defaultTabId || tabs[0]?.id || "",
  );
  const currentId = activeTabId ?? internalActive;
  const activeTab = tabs.find((t) => t.id === currentId) || tabs[0];

  if (!tabs || tabs.length === 0) return null;

  return (
    <div data-droid-component="DroidTabs" className={className || "w-full"}>
      <div
        role="tablist"
        className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab?.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setInternalActive(tab.id);
                onTabChange?.(tab.id);
              }}
              className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                  : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {activeTab && (
        <div role="tabpanel" className="pt-3">
          {activeTab.content}
        </div>
      )}
    </div>
  );
};

export default DroidTabs;
