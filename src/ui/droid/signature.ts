/**
 * D'roid Technologies Limited (@droid-tech) Official Component Architecture Signature
 * Registry profile: https://www.npmjs.com/~droid-tech
 *
 * Consolidates the architecture and TypeScript contracts of all 29 npm releases
 * published by D'roid Technologies Limited into a React 19 + Tailwind CSS v4
 * native primitive layer with zero visual or behavioral regressions.
 */

export type DroidPrimitiveName =
  | "DroidInput"
  | "DroidButton"
  | "DroidBadge"
  | "DroidDatePicker"
  | "DroidAccordion"
  | "DroidAvatar"
  | "DroidTooltip"
  | "DroidCarousel"
  | "DroidDropdownSelect"
  | "AlertNotification"
  | "DroidCard"
  | "DroidTextArea"
  | "DroidTabs"
  | "DroidLoader"
  | "AppCheckbox";

export interface DroidNpmReleaseEntry {
  readonly index: number;
  readonly packageName: string;
  readonly version: string;
  readonly releasedAt: string;
  readonly primitive: DroidPrimitiveName;
  readonly scope: "scoped" | "unscoped";
}

export const DROID_TECH_NPM_RELEASES: readonly DroidNpmReleaseEntry[] = Object.freeze([
  { index: 1, packageName: "@droid-tech/react-droidinput", version: "0.1.1", releasedAt: "2025-04-15", primitive: "DroidInput", scope: "scoped" },
  { index: 2, packageName: "react-droidinput", version: "0.0.5", releasedAt: "2025-04-08", primitive: "DroidInput", scope: "unscoped" },
  { index: 3, packageName: "react-ts-droid-button", version: "0.3.2", releasedAt: "2025-02-18", primitive: "DroidButton", scope: "unscoped" },
  { index: 4, packageName: "react-ts-droid-badge", version: "0.0.2", releasedAt: "2025-02-14", primitive: "DroidBadge", scope: "unscoped" },
  { index: 5, packageName: "react-ts-droid-datepicker", version: "0.0.2", releasedAt: "2025-02-14", primitive: "DroidDatePicker", scope: "unscoped" },
  { index: 6, packageName: "react-ts-droid-accordion", version: "0.0.2", releasedAt: "2025-02-14", primitive: "DroidAccordion", scope: "unscoped" },
  { index: 7, packageName: "react-ts-droid-avatar", version: "0.0.2", releasedAt: "2025-02-13", primitive: "DroidAvatar", scope: "unscoped" },
  { index: 8, packageName: "react-ts-droid-tooltip", version: "1.0.3", releasedAt: "2025-02-13", primitive: "DroidTooltip", scope: "unscoped" },
  { index: 9, packageName: "react-ts-droid-carousel", version: "0.0.2", releasedAt: "2025-02-13", primitive: "DroidCarousel", scope: "unscoped" },
  { index: 10, packageName: "react-ts-droid-dropdown-select", version: "0.0.2", releasedAt: "2025-02-13", primitive: "DroidDropdownSelect", scope: "unscoped" },
  { index: 11, packageName: "react-ts-droid-alert-notification", version: "0.4.0", releasedAt: "2025-02-12", primitive: "AlertNotification", scope: "unscoped" },
  { index: 12, packageName: "react-ts-droid-card", version: "0.0.6", releasedAt: "2025-02-11", primitive: "DroidCard", scope: "unscoped" },
  { index: 13, packageName: "react-ts-driod-textarea", version: "0.0.8", releasedAt: "2025-02-11", primitive: "DroidTextArea", scope: "unscoped" },
  { index: 14, packageName: "react-ts-droidtabs", version: "0.4.0", releasedAt: "2025-02-11", primitive: "DroidTabs", scope: "unscoped" },
  { index: 15, packageName: "react-ts-droid-loader", version: "0.0.2", releasedAt: "2025-02-11", primitive: "DroidLoader", scope: "unscoped" },
  { index: 16, packageName: "@droid-tech/react-ts-button", version: "0.2.0", releasedAt: "2025-02-04", primitive: "DroidButton", scope: "scoped" },
  { index: 17, packageName: "@droid-tech/react-ts-datepicker", version: "0.0.1", releasedAt: "2024-08-23", primitive: "DroidDatePicker", scope: "scoped" },
  { index: 18, packageName: "@droid-tech/react-ts-badge", version: "0.0.1", releasedAt: "2024-08-23", primitive: "DroidBadge", scope: "scoped" },
  { index: 19, packageName: "@droid-tech/react-ts-accordion", version: "0.0.1", releasedAt: "2024-08-23", primitive: "DroidAccordion", scope: "scoped" },
  { index: 20, packageName: "@droid-tech/react-ts-dropdown-select", version: "0.0.1", releasedAt: "2024-08-22", primitive: "DroidDropdownSelect", scope: "scoped" },
  { index: 21, packageName: "@droid-tech/react-ts-checkbox", version: "0.0.1", releasedAt: "2024-08-22", primitive: "AppCheckbox", scope: "scoped" },
  { index: 22, packageName: "@droid-tech/react-ts-alert-notification", version: "0.0.1", releasedAt: "2024-08-22", primitive: "AlertNotification", scope: "scoped" },
  { index: 23, packageName: "@droid-tech/react-ts-carousel", version: "0.0.1", releasedAt: "2024-08-22", primitive: "DroidCarousel", scope: "scoped" },
  { index: 24, packageName: "@droid-tech/react-ts-tabs", version: "0.0.1", releasedAt: "2024-08-14", primitive: "DroidTabs", scope: "scoped" },
  { index: 25, packageName: "@droid-tech/react-ts-loader", version: "0.0.1", releasedAt: "2024-08-12", primitive: "DroidLoader", scope: "scoped" },
  { index: 26, packageName: "@droid-tech/react-ts-textarea", version: "0.0.6", releasedAt: "2024-08-09", primitive: "DroidTextArea", scope: "scoped" },
  { index: 27, packageName: "@droid-tech/react-ts-card", version: "0.0.4", releasedAt: "2024-08-09", primitive: "DroidCard", scope: "scoped" },
  { index: 28, packageName: "@droid-tech/react-ts-avatar", version: "0.0.1", releasedAt: "2024-08-08", primitive: "DroidAvatar", scope: "scoped" },
  { index: 29, packageName: "@droid-tech/react-ts-tooltip", version: "1.0.2", releasedAt: "2024-08-05", primitive: "DroidTooltip", scope: "scoped" },
]);

export const DROID_TECH_PRIMITIVES: readonly DroidPrimitiveName[] = Object.freeze([
  "DroidInput",
  "DroidButton",
  "DroidBadge",
  "DroidDatePicker",
  "DroidAccordion",
  "DroidAvatar",
  "DroidTooltip",
  "DroidCarousel",
  "DroidDropdownSelect",
  "AlertNotification",
  "DroidCard",
  "DroidTextArea",
  "DroidTabs",
  "DroidLoader",
  "AppCheckbox",
]);

export const DROID_TECH_SIGNATURE = Object.freeze({
  organization: "D'roid Technologies Limited",
  handle: "@droid-tech",
  registryUrl: "https://www.npmjs.com/~droid-tech",
  architectureId: "droid-tech-ui-architecture",
  releaseCount: DROID_TECH_NPM_RELEASES.length,
  primitiveCount: DROID_TECH_PRIMITIVES.length,
  releases: DROID_TECH_NPM_RELEASES,
  primitives: DROID_TECH_PRIMITIVES,
});

export function getDroidReleaseMap(): Record<DroidPrimitiveName, DroidNpmReleaseEntry[]> {
  const map = {} as Record<DroidPrimitiveName, DroidNpmReleaseEntry[]>;
  for (const primitive of DROID_TECH_PRIMITIVES) {
    map[primitive] = [];
  }
  for (const rel of DROID_TECH_NPM_RELEASES) {
    map[rel.primitive].push(rel);
  }
  return map;
}
