import crypto from "crypto";
import type express from "express";

export interface VerifiedAuthUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  isSuperAdmin: boolean;
  authTime?: number;
}

export type AuthenticatedRequest = express.Request & {
  authUser?: VerifiedAuthUser;
  rawBody?: Buffer;
};

const SUPER_ADMIN_EMAIL = "ekenehq@gmail.com";

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;
let inFlightCertFetch: Promise<Record<string, string>> | null = null;

function resolveFirebaseProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    "backpack-9e1e0"
  ).trim();
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedCerts).length > 0 && now < certsExpiresAtMs) {
    return cachedCerts;
  }
  if (inFlightCertFetch) return inFlightCertFetch;

  inFlightCertFetch = (async () => {
    try {
      const res = await fetch(FIREBASE_CERTS_URL, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) return cachedCerts;
      const json = (await res.json()) as Record<string, string>;
      if (json && typeof json === "object" && Object.keys(json).length > 0) {
        cachedCerts = json;
        const cc = String(res.headers.get("cache-control") || "");
        const maxAgeMatch = cc.match(/max-age=(\d+)/i);
        const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86_400, Number(maxAgeMatch[1]))) : 3_600;
        certsExpiresAtMs = Date.now() + maxAgeSec * 1000;
      }
      return cachedCerts;
    } catch {
      return cachedCerts;
    } finally {
      inFlightCertFetch = null;
    }
  })();

  return inFlightCertFetch;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, "base64");
}

/**
 * Cryptographically verifies a Firebase Auth RS256 ID token against Google's
 * official X.509 certificates without requiring a private service-account key file.
 */
export async function verifyFirebaseIdToken(token: string): Promise<VerifiedAuthUser | null> {
  const raw = token.trim();
  if (!raw || raw.length > 8192) return null;

  const parts = raw.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    user_id?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  };

  try {
    header = JSON.parse(decodeBase64Url(headerB64).toString("utf8"));
    payload = JSON.parse(decodeBase64Url(payloadB64).toString("utf8"));
  } catch {
    return null;
  }

  if (header.alg !== "RS256" || !header.kid) return null;

  const projectId = resolveFirebaseProjectId();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  const uid = String(payload.sub || payload.user_id || "").trim();
  if (!uid || uid.length > 128) return null;
  if (typeof payload.exp !== "number" || payload.exp <= nowSec - 30) return null;
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) return null;

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  try {
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
    const signature = decodeBase64Url(signatureB64);
    const valid = crypto.verify("RSA-SHA256", signingInput, certPem, signature);
    if (!valid) return null;
  } catch {
    return null;
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : undefined;
  return {
    uid,
    email,
    emailVerified: Boolean(payload.email_verified),
    isSuperAdmin: Boolean(email && email === SUPER_ADMIN_EMAIL),
    authTime: typeof payload.auth_time === "number" ? payload.auth_time : undefined,
  };
}

export function extractBearerToken(req: express.Request): string | null {
  const authHeader = String(req.headers.authorization || "").trim();
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return null;
}

/**
 * Attaches verified `req.authUser` whenever a valid Firebase ID token is supplied.
 */
export const attachOptionalAuth: express.RequestHandler = async (req, _res, next) => {
  const token = extractBearerToken(req);
  if (token) {
    const verified = await verifyFirebaseIdToken(token);
    if (verified) {
      (req as AuthenticatedRequest).authUser = verified;
    }
  }
  next();
};

/**
 * Requires a cryptographically verified Firebase ID token.
 */
export const requireAuth: express.RequestHandler = async (req, res, next) => {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.authUser) {
    const token = extractBearerToken(req);
    if (token) {
      const verified = await verifyFirebaseIdToken(token);
      if (verified) {
        authReq.authUser = verified;
      }
    }
  }
  if (!authReq.authUser) {
    return res.status(401).json({
      success: false,
      error: "Authentication required. Please sign in and retry.",
    });
  }
  return next();
};

/**
 * Requires a verified Super Admin Firebase ID token.
 */
export const requireSuperAdmin: express.RequestHandler = async (req, res, next) => {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.authUser) {
    const token = extractBearerToken(req);
    if (token) {
      const verified = await verifyFirebaseIdToken(token);
      if (verified) {
        authReq.authUser = verified;
      }
    }
  }
  if (!authReq.authUser) {
    return res.status(401).json({
      success: false,
      error: "Authentication required.",
    });
  }
  if (!authReq.authUser.isSuperAdmin) {
    return res.status(403).json({
      success: false,
      error: "Super Admin authorization required.",
    });
  }
  return next();
};

export function getClientIp(req: express.Request): string {
  const forwarded = String(req.headers["x-forwarded-for"] || "")
    .split(",")[0]
    .trim();
  return forwarded || req.ip || req.socket?.remoteAddress || "unknown";
}

const localRateWindows = new Map<string, { count: number; resetAtMs: number }>();
const pruneLocalRateWindows = () => {
  const now = Date.now();
  for (const [key, entry] of localRateWindows.entries()) {
    if (entry.resetAtMs <= now) {
      localRateWindows.delete(key);
    }
  }
};
const rateSweepTimer = setInterval(pruneLocalRateWindows, 60_000);
rateSweepTimer.unref?.();

export function createRateLimiter(options: {
  name: string;
  limit: number;
  authenticatedLimit?: number;
  windowSec: number;
}): express.RequestHandler {
  return (req, res, next) => {
    const authUser = (req as AuthenticatedRequest).authUser;
    const identity = authUser?.uid ? `u:${authUser.uid}` : `ip:${getClientIp(req)}`;
    const effectiveLimit =
      authUser?.uid && options.authenticatedLimit
        ? options.authenticatedLimit
        : options.limit;

    const now = Date.now();
    const bucketKey = `${options.name}:${identity}`;
    let entry = localRateWindows.get(bucketKey);
    if (!entry || entry.resetAtMs <= now) {
      if (localRateWindows.size >= 20_000) {
        pruneLocalRateWindows();
      }
      entry = { count: 0, resetAtMs: now + options.windowSec * 1000 };
      localRateWindows.set(bucketKey, entry);
    }
    entry.count += 1;

    const allowed = entry.count <= effectiveLimit;
    const remaining = Math.max(0, effectiveLimit - entry.count);
    const retryAfterSec = allowed ? 0 : Math.max(1, Math.ceil((entry.resetAtMs - now) / 1000));

    res.setHeader("X-RateLimit-Limit", String(effectiveLimit));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAtMs / 1000)));

    if (!allowed) {
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        success: false,
        error: "Too many requests. Please slow down and try again shortly.",
        retryAfterSec,
      });
    }
    return next();
  };
}

/**
 * Verifies Paystack HMAC-SHA512 webhook signatures using timing-safe comparison.
 * Returns { verified, mode } where mode="unconfigured" signals the caller must
 * independently verify the transaction reference against Paystack/KeySafe before trusting it.
 */
export function verifyPaystackWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
): { verified: boolean; reason: "hmac_valid" | "hmac_invalid" | "secret_unconfigured" } {
  const secrets = [
    process.env.PAYSTACK_LIVE_SECRET_KEY,
    process.env.PAYSTACK_TEST_SECRET_KEY,
  ]
    .map((s) => String(s || "").trim())
    .filter(Boolean);

  if (secrets.length === 0) {
    return { verified: false, reason: "secret_unconfigured" };
  }

  const provided = String(signatureHeader || "").trim().toLowerCase();
  if (!provided || !rawBody || rawBody.length === 0 || !/^[0-9a-f]{128}$/.test(provided)) {
    return { verified: false, reason: "hmac_invalid" };
  }

  const providedBuf = Buffer.from(provided, "hex");
  for (const secret of secrets) {
    const expectedHex = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (
      expectedBuf.length === providedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      return { verified: true, reason: "hmac_valid" };
    }
  }

  return { verified: false, reason: "hmac_invalid" };
}

/**
 * Standard security headers safe for iframe preview and SPA hosting.
 */
export const securityHeadersMiddleware: express.RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  next();
};

/**
 * Builds the CORS origin checker supporting production domains, Firebase Hosting,
 * configured APP_URL, and local development origins without wildcard credentials.
 */
export function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/$/, "").toLowerCase();

  const staticAllowed = new Set([
    "https://backpack-edu.com",
    "https://www.backpack-edu.com",
    "https://backpack-9e1e0.web.app",
    "https://backpack-9e1e0.firebaseapp.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
  ]);

  const configuredAppUrl = (process.env.APP_URL || "").trim().replace(/\/$/, "").toLowerCase();
  if (configuredAppUrl) staticAllowed.add(configuredAppUrl);

  if (staticAllowed.has(normalized)) return true;

  // Allow AI Studio preview origins (*.run.app) safely over HTTPS
  if (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(normalized)) return true;

  return false;
}
