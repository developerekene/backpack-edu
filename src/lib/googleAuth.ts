import type { Role } from "../types";

export const GOOGLE_REDIRECT_PENDING_KEY = "bp_google_auth_pending";
export const GOOGLE_REDIRECT_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes
export const GOOGLE_POPUP_FOCUS_GRACE_MS = 4500;
export const GOOGLE_POPUP_MAX_WAIT_MS = 60_000;
export const GOOGLE_FIRESTORE_TIMEOUT_MS = 8000;

export interface PendingGoogleRedirectState {
  role: Role;
  mode: "login" | "signup";
  redirectTarget?: string;
  startedAt: number;
}

export class GoogleAuthStalledError extends Error {
  readonly code = "auth/popup-stalled";
  constructor(message = "Google sign-in window closed or took too long to respond.") {
    super(message);
    this.name = "GoogleAuthStalledError";
  }
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    // Cross-origin frame access throws SecurityError -> definitely inside an iframe
    return true;
  }
}

export function isStandaloneOrWebViewEnvironment(
  userAgent?: string,
  options?: { isStandaloneDisplay?: boolean; isIframe?: boolean },
): boolean {
  const inIframe =
    typeof options?.isIframe === "boolean" ? options.isIframe : isEmbeddedIframe();
  // Never force redirect inside an iframe because Google blocks accounts.google.com in iframes (X-Frame-Options: DENY)
  if (inIframe) return false;

  const ua =
    userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent || "" : "");

  const isStandalone =
    typeof options?.isStandaloneDisplay === "boolean"
      ? options.isStandaloneDisplay
      : typeof window !== "undefined" &&
        (window.matchMedia?.("(display-mode: standalone)")?.matches ||
          window.matchMedia?.("(display-mode: fullscreen)")?.matches ||
          Boolean((window.navigator as { standalone?: boolean }).standalone));

  if (isStandalone) return true;

  // Android WebView ("; wv)") or known mobile in-app browsers where window.opener popups fail/orphan
  const isAndroidWebView = /; wv\)/i.test(ua) || /\bVersion\/\d+\.\d+\s+Chrome\/\d+/i.test(ua);
  const isInAppBrowser =
    /\b(FBAN|FBAV|Instagram|Line\/|Twitter|WhatsApp|LinkedInApp|Snapchat|TikTok)\b/i.test(ua);

  return isAndroidWebView || isInAppBrowser;
}

export function savePendingGoogleRedirect(state: PendingGoogleRedirectState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(GOOGLE_REDIRECT_PENDING_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage errors */
  }
}

export function readPendingGoogleRedirect(nowMs = Date.now()): PendingGoogleRedirectState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingGoogleRedirectState>;
    if (!parsed || typeof parsed.startedAt !== "number") return null;
    if (nowMs - parsed.startedAt > GOOGLE_REDIRECT_MAX_AGE_MS) {
      window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
      return null;
    }
    const validRoles: Role[] = [
      "student",
      "instructor",
      "organization",
      "org_admin",
      "super_admin",
    ];
    const role: Role = validRoles.includes(parsed.role as Role)
      ? (parsed.role as Role)
      : "student";
    return {
      role,
      mode: parsed.mode === "signup" ? "signup" : "login",
      redirectTarget:
        typeof parsed.redirectTarget === "string" && parsed.redirectTarget.startsWith("/")
          ? parsed.redirectTarget
          : undefined,
      startedAt: parsed.startedAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingGoogleRedirect(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
  } catch {
    /* ignore storage errors */
  }
}

export function getFirebaseErrorCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  if ("code" in err && typeof (err as { code?: unknown }).code === "string") {
    return (err as { code: string }).code;
  }
  const msg = "message" in err ? String((err as { message?: unknown }).message || "") : "";
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : "";
}

export function shouldFallbackToRedirect(err: unknown): boolean {
  if (isEmbeddedIframe()) return false;
  const code = getFirebaseErrorCode(err);
  return (
    code === "auth/popup-blocked" ||
    code === "auth/operation-not-supported-in-this-environment" ||
    code === "auth/web-storage-unsupported"
  );
}

export function formatGoogleAuthError(
  err: unknown,
  mode: "login" | "signup" = "login",
): string {
  const code = getFirebaseErrorCode(err);
  const rawMessage =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";

  if (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request" ||
    rawMessage.includes("popup-closed-by-user") ||
    rawMessage.includes("cancelled-popup-request")
  ) {
    return "";
  }

  if (rawMessage.includes("Account Deleted")) {
    return rawMessage;
  }

  if (code === "auth/popup-blocked" || rawMessage.includes("popup-blocked")) {
    return isEmbeddedIframe()
      ? "Pop-ups are blocked inside this preview. Please allow pop-ups or open Backpack in a new browser tab to continue with Google."
      : "Please allow pop-ups in your browser to continue with Google.";
  }

  if (code === "auth/popup-stalled" || err instanceof GoogleAuthStalledError) {
    return "Google sign-in didn't finish. Please try again and keep the Google window open until it redirects back.";
  }

  if (code === "auth/unauthorized-domain" || rawMessage.includes("unauthorized-domain")) {
    const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
    return `Google sign-in is not yet authorized for ${host}. Please sign in with email or add this domain in Firebase Authentication settings.`;
  }

  if (code === "auth/operation-not-allowed") {
    return "Google sign-in is currently disabled for this project. Please use email and password or enable Google in Firebase Authentication.";
  }

  if (code === "auth/account-exists-with-different-credential") {
    return "An account with this email already exists using another sign-in method. Please sign in with your email and password.";
  }

  if (code === "auth/network-request-failed") {
    return "Network error while contacting Google. Please check your internet connection and try again.";
  }

  if (code === "auth/too-many-requests") {
    return "Too many sign-in attempts. Please wait a moment and try again.";
  }

  return mode === "signup"
    ? "Could not complete Google sign-up. Please try again."
    : "Could not complete Google sign-in. Please try again.";
}

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage = "Operation timed out",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Pure helper to determine whether a Firestore backpack document matches a verified email.
 * Requires emailVerified === true to prevent unverified email account takeover.
 */
export function doesProfileMatchVerifiedEmail(
  personalInfo: Record<string, unknown> | null | undefined,
  verifiedEmail: string,
  emailVerified: boolean,
): boolean {
  if (!emailVerified || !personalInfo) return false;
  const target = verifiedEmail.trim().toLowerCase();
  if (!target) return false;
  const candidate =
    typeof personalInfo.email === "string" ? personalInfo.email.trim().toLowerCase() : "";
  return Boolean(candidate) && candidate === target;
}

/**
 * Returns true when an account is actively suspended (and not merely marked deleted).
 * Actively suspended accounts must never bypass suspension by re-registering.
 */
export function isAccountActivelySuspended(
  personalInfo: Record<string, unknown> | null | undefined,
): boolean {
  if (!personalInfo || personalInfo.isSuspended !== true) return false;
  if (personalInfo.isDeleted !== true) return true;
  // Legacy fallback in AppContext previously set isDeleted: true alongside
  // isSuspended: true with suspendedReason "Account deleted by Super Admin."
  const reason =
    typeof personalInfo.suspendedReason === "string"
      ? personalInfo.suspendedReason.trim().toLowerCase()
      : "";
  return Boolean(reason) && !reason.includes("deleted");
}

/**
 * Returns true when a deleted profile is eligible to create a fresh new account.
 */
export function canReRegisterDeletedProfile(
  personalInfo: Record<string, unknown> | null | undefined,
): boolean {
  if (!personalInfo) return true;
  if (isAccountActivelySuspended(personalInfo)) return false;
  return personalInfo.isDeleted === true;
}

