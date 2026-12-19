/**
 * Builds a safe `/login?redirect=...` URL so users always return to their
 * original destination (including query params and hash) after signing in.
 */
export function buildLoginRedirectUrl(targetPath?: string): string {
  const fallback =
    typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : "/";
  const raw = (targetPath ?? fallback).trim();

  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw === "/" ||
    raw.startsWith("/login") ||
    raw.startsWith("/signup")
  ) {
    return "/login";
  }

  return `/login?redirect=${encodeURIComponent(raw)}`;
}

export function getSafeRedirectTarget(
  rawRedirect: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (
    rawRedirect &&
    rawRedirect.startsWith("/") &&
    !rawRedirect.startsWith("//") &&
    !rawRedirect.startsWith("/login") &&
    !rawRedirect.startsWith("/signup")
  ) {
    return rawRedirect;
  }
  return fallback;
}
