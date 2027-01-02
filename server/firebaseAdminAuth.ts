import crypto from "crypto";
import fs from "fs";

export interface FirebaseServiceAccountCredentials {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}

export interface DeleteFirebaseAuthResult {
  configured: boolean;
  deletedUids: string[];
  alreadyMissing: boolean;
  warnings: string[];
}

const IDENTITY_TOOLKIT_SCOPE = "https://www.googleapis.com/auth/identitytoolkit";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const PROJECT_ID_REGEX = /^[a-z0-9-]{4,64}$/i;
const SAFE_UID_REGEX = /^[a-zA-Z0-9._:-]{1,128}$/;

let cachedAccessToken: { token: string; expiresAtMs: number; cacheKey: string } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function resolveFirebaseProjectIdFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (
    env.FIREBASE_PROJECT_ID ||
    env.VITE_FIREBASE_PROJECT_ID ||
    "backpack-9e1e0"
  ).trim();
  return PROJECT_ID_REGEX.test(raw) ? raw : "backpack-9e1e0";
}

export function parseServiceAccountCredentials(
  env: NodeJS.ProcessEnv = process.env,
): FirebaseServiceAccountCredentials | null {
  const fallbackProjectId = resolveFirebaseProjectIdFromEnv(env);

  const normalizePrivateKey = (raw: string): string =>
    raw.trim().replace(/\\n/g, "\n");

  const tryParseJsonString = (rawJson: string): FirebaseServiceAccountCredentials | null => {
    try {
      const parsed = JSON.parse(rawJson) as {
        project_id?: unknown;
        client_email?: unknown;
        private_key?: unknown;
        token_uri?: unknown;
      };
      const clientEmail =
        typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
      const privateKey =
        typeof parsed.private_key === "string" ? normalizePrivateKey(parsed.private_key) : "";
      const projectIdRaw =
        typeof parsed.project_id === "string" && parsed.project_id.trim()
          ? parsed.project_id.trim()
          : fallbackProjectId;
      const projectId = PROJECT_ID_REGEX.test(projectIdRaw) ? projectIdRaw : fallbackProjectId;
      const tokenUri =
        typeof parsed.token_uri === "string" &&
        parsed.token_uri.startsWith("https://oauth2.googleapis.com/")
          ? parsed.token_uri.trim()
          : DEFAULT_TOKEN_URI;

      if (!clientEmail || !privateKey) return null;
      return { projectId, clientEmail, privateKey, tokenUri };
    } catch {
      return null;
    }
  };

  // 1. Explicit JSON string (raw or base64-encoded) in FIREBASE_SERVICE_ACCOUNT_JSON
  const rawJsonEnv = (env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (rawJsonEnv) {
    const direct = tryParseJsonString(rawJsonEnv);
    if (direct) return direct;
    try {
      const decoded = Buffer.from(rawJsonEnv, "base64").toString("utf8");
      const fromBase64 = tryParseJsonString(decoded);
      if (fromBase64) return fromBase64;
    } catch {
      /* ignore invalid base64 */
    }
  }

  // 2. Individual FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY env vars
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKeyRaw = (env.FIREBASE_PRIVATE_KEY || "").trim();
  if (clientEmail && privateKeyRaw) {
    return {
      projectId: fallbackProjectId,
      clientEmail,
      privateKey: normalizePrivateKey(privateKeyRaw),
      tokenUri: DEFAULT_TOKEN_URI,
    };
  }

  // 3. GOOGLE_APPLICATION_CREDENTIALS file path (if set in server environment)
  const credPath = (env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();
  if (credPath) {
    try {
      const fileContent = fs.readFileSync(credPath, "utf8");
      const fromFile = tryParseJsonString(fileContent);
      if (fromFile) return fromFile;
    } catch {
      /* ignore unreadable path */
    }
  }

  return null;
}

export function createServiceAccountJwtAssertion(
  creds: FirebaseServiceAccountCredentials,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: creds.clientEmail,
      sub: creds.clientEmail,
      aud: creds.tokenUri,
      scope: IDENTITY_TOOLKIT_SCOPE,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(creds.privateKey);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function fetchGoogleAdminAccessToken(): Promise<{
  token: string;
  projectId: string;
} | null> {
  const creds = parseServiceAccountCredentials();
  const nowMs = Date.now();

  if (creds) {
    const cacheKey = `${creds.projectId}:${creds.clientEmail}`;
    if (
      cachedAccessToken &&
      cachedAccessToken.cacheKey === cacheKey &&
      nowMs < cachedAccessToken.expiresAtMs
    ) {
      return { token: cachedAccessToken.token, projectId: creds.projectId };
    }

    const assertion = createServiceAccountJwtAssertion(creds);
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    });

    const res = await fetch(creds.tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      throw new Error(`Google OAuth token exchange failed (${res.status})`);
    }

    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) {
      throw new Error("Google OAuth token response missing access_token");
    }

    const expiresInSec = Math.max(60, Number(json.expires_in || 3600) - 120);
    cachedAccessToken = {
      token: json.access_token,
      expiresAtMs: Date.now() + expiresInSec * 1000,
      cacheKey,
    };
    return { token: json.access_token, projectId: creds.projectId };
  }

  // Fallback: Google Cloud Run / GCE Application Default Credentials metadata server
  const projectId = resolveFirebaseProjectIdFromEnv();
  const adcKey = `adc:${projectId}`;
  if (
    cachedAccessToken &&
    cachedAccessToken.cacheKey === adcKey &&
    nowMs < cachedAccessToken.expiresAtMs
  ) {
    return { token: cachedAccessToken.token, projectId };
  }

  try {
    const metaRes = await fetch(
      `http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=${encodeURIComponent(IDENTITY_TOOLKIT_SCOPE)}`,
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(1_500),
      },
    );
    if (!metaRes.ok) return null;
    const metaJson = (await metaRes.json()) as { access_token?: string; expires_in?: number };
    if (!metaJson.access_token) return null;

    const expiresInSec = Math.max(60, Number(metaJson.expires_in || 1800) - 120);
    cachedAccessToken = {
      token: metaJson.access_token,
      expiresAtMs: Date.now() + expiresInSec * 1000,
      cacheKey: adcKey,
    };
    return { token: metaJson.access_token, projectId };
  } catch {
    return null;
  }
}

export function sanitizeAuthUid(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  return SAFE_UID_REGEX.test(value) ? value : "";
}

export function sanitizeAuthEmail(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!value || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return "";
  }
  return value;
}

/**
 * Permanently deletes a user's Firebase Auth record(s) (by UID and/or email) using
 * Google Identity Toolkit Admin REST API so the deleted email is immediately freed.
 */
export async function deleteFirebaseAuthUsers(params: {
  uids?: string[];
  email?: string;
  protectedUid?: string;
  protectedEmail?: string;
}): Promise<DeleteFirebaseAuthResult> {
  const warnings: string[] = [];
  const protectedUid = sanitizeAuthUid(params.protectedUid);
  const protectedEmail = sanitizeAuthEmail(params.protectedEmail);
  const targetEmail = sanitizeAuthEmail(params.email);

  const candidateUids = new Set<string>();
  for (const rawUid of params.uids || []) {
    const cleanUid = sanitizeAuthUid(rawUid);
    if (cleanUid && cleanUid !== protectedUid) {
      candidateUids.add(cleanUid);
    }
  }

  let authTokenInfo: { token: string; projectId: string } | null;
  try {
    authTokenInfo = await fetchGoogleAdminAccessToken();
  } catch (err) {
    warnings.push(
      err instanceof Error ? err.message : "Could not acquire Firebase Admin access token.",
    );
    return {
      configured: false,
      deletedUids: [],
      alreadyMissing: false,
      warnings,
    };
  }

  if (!authTokenInfo) {
    return {
      configured: false,
      deletedUids: [],
      alreadyMissing: false,
      warnings: [
        "Firebase Admin credentials (FIREBASE_SERVICE_ACCOUNT_JSON) are not configured on the server.",
      ],
    };
  }

  const { token, projectId } = authTokenInfo;
  const baseUrl = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}`;

  // Look up any Firebase Auth account(s) matching the deleted user's email
  if (targetEmail && targetEmail !== protectedEmail) {
    try {
      const lookupRes = await fetch(`${baseUrl}/accounts:lookup`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: [targetEmail] }),
        signal: AbortSignal.timeout(8_000),
      });

      if (lookupRes.ok) {
        const lookupJson = (await lookupRes.json()) as {
          users?: Array<{ localId?: string; email?: string }>;
        };
        for (const u of lookupJson.users || []) {
          const foundUid = sanitizeAuthUid(u.localId);
          const foundEmail = sanitizeAuthEmail(u.email);
          if (
            foundUid &&
            foundUid !== protectedUid &&
            (!protectedEmail || foundEmail !== protectedEmail)
          ) {
            candidateUids.add(foundUid);
          }
        }
      } else {
        warnings.push(`Auth email lookup returned HTTP ${lookupRes.status}`);
      }
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : "Auth email lookup failed");
    }
  }

  const deletedUids: string[] = [];
  let sawNotFound = false;

  for (const uid of candidateUids) {
    try {
      const deleteRes = await fetch(`${baseUrl}/accounts:delete`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ localId: uid }),
        signal: AbortSignal.timeout(8_000),
      });

      if (deleteRes.ok) {
        deletedUids.push(uid);
        continue;
      }

      const errText = await deleteRes.text().catch(() => "");
      if (errText.includes("USER_NOT_FOUND")) {
        sawNotFound = true;
      } else {
        warnings.push(`Failed to delete Firebase Auth user (${deleteRes.status})`);
      }
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : "Failed to delete Firebase Auth user");
    }
  }

  return {
    configured: true,
    deletedUids,
    alreadyMissing: deletedUids.length === 0 && (sawNotFound || candidateUids.size === 0),
    warnings,
  };
}
