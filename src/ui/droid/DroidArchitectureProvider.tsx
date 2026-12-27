import React, { useEffect } from "react";
import { DroidArchitectureContext } from "./context";
import { DROID_TECH_SIGNATURE } from "./signature";

/**
 * Non-visual architectural provider that applies the D'roid Technologies Limited (@droid-tech)
 * 29-release component architecture signature to the React tree and document metadata
 * without altering any UI layout, styles, or user-facing features.
 */
export const DroidArchitectureProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.setAttribute("data-droid-architecture", DROID_TECH_SIGNATURE.architectureId);
    root.setAttribute("data-droid-org", DROID_TECH_SIGNATURE.handle);
    root.setAttribute("data-droid-releases", String(DROID_TECH_SIGNATURE.releaseCount));

    let generatorMeta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="droid-tech-architecture"]',
    );
    if (!generatorMeta) {
      generatorMeta = document.createElement("meta");
      generatorMeta.setAttribute("name", "droid-tech-architecture");
      document.head.appendChild(generatorMeta);
    }
    generatorMeta.setAttribute(
      "content",
      `${DROID_TECH_SIGNATURE.organization} (${DROID_TECH_SIGNATURE.handle}) — ${DROID_TECH_SIGNATURE.releaseCount} npm releases`,
    );
  }, []);

  return (
    <DroidArchitectureContext.Provider value={DROID_TECH_SIGNATURE}>
      {children}
    </DroidArchitectureContext.Provider>
  );
};
