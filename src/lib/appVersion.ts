/**
 * Single source of truth for the Backpack release version,
 * injected from package.json at build time by Vite.
 */
export const APP_VERSION: string =
  typeof __APP_VERSION__ !== "undefined" && __APP_VERSION__
    ? __APP_VERSION__
    : "0.3.0";
