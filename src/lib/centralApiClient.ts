/**
 * @file centralApiClient.ts
 * Production-Grade Multi-Service Gateway Client
 * Seamlessly connects Firebase Hosting (*.web.app, *.firebaseapp.com, custom domains)
 * and local dev environments to the Render production backend (https://keysafe-ntia.onrender.com).
 * Includes cold-start wake-up handling (60s timeout), automatic retry, and payload normalization.
 */

import { getFirebaseAuthHeaders } from "./authFetch";

const PROD_BACKEND_URL = "https://keysafe-ntia.onrender.com";

const isStrictKeySafeEndpoint = (endpoint: string): boolean => {
  const normalized = (endpoint.startsWith("/") ? endpoint : `/${endpoint}`).toLowerCase();
  if (normalized.startsWith("/api/livekit/short-link")) {
    return false;
  }
  return (
    normalized.startsWith("/api/livekit/") ||
    normalized.includes("/livekit/") ||
    normalized.startsWith("/api/gemini") ||
    normalized.includes("/gemini") ||
    normalized.startsWith("/api/ai/") ||
    normalized === "/api/ai"
  );
};

export async function centralApiClient(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const strictKeySafeOnly = isStrictKeySafeEndpoint(endpoint);

  // 1. Full-Stack Local Server First (SKIPPED for LiveKit & Gemini AI, which strictly call keysafe-ntia.onrender.com only):
  if (!strictKeySafeOnly) {
    try {
      const authHeaders = await getFirebaseAuthHeaders(false);
      const mergedHeaders = new Headers(options.headers || {});
      if (authHeaders.Authorization && !mergedHeaders.has("Authorization")) {
        mergedHeaders.set("Authorization", authHeaders.Authorization);
      }
      const localRes = await fetch(endpoint, { ...options, headers: mergedHeaders });
      const contentType = (localRes.headers.get("content-type") || "").toLowerCase();
      // Never accept Firebase Hosting's index.html SPA rewrite as a valid API response
      if (
        !contentType.includes("text/html") &&
        (localRes.ok || (localRes.status < 500 && localRes.status !== 404))
      ) {
        return localRes;
      }
    } catch {
      // Fall through to Render backend if local server is unreachable
    }
  }

  // 2. Normalize path: Ensure leading slash and preserve /api/ prefix
  let cleanPath = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

  // Route bank directory requests directly through KeySafe
  if (cleanPath.startsWith("/api/paystack/banks") || cleanPath.startsWith("/api/banks") || cleanPath.startsWith("/banks")) {
    const urlObj = new URL(`http://dummy${cleanPath}`);
    const countryParam = urlObj.searchParams.get("country") || "all";
    cleanPath = `/api/banks?country=${encodeURIComponent(countryParam)}`;
  }

  // Route bank account verification directly through KeySafe without hardcoded fallbacks
  if (cleanPath.startsWith("/api/paystack/resolve-account") || cleanPath.startsWith("/api/resolve-account") || cleanPath.startsWith("/api/bank/resolve")) {
    const urlObj = new URL(`http://dummy${cleanPath}`);
    const accNum = (urlObj.searchParams.get("account_number") || "").trim();
    const bankCode = (urlObj.searchParams.get("bank_code") || "").trim();
    const country = (urlObj.searchParams.get("country") || "").trim();
    const currency = (urlObj.searchParams.get("currency") || "").trim();
    const params = new URLSearchParams();
    if (accNum) params.set("account_number", accNum);
    if (bankCode) params.set("bank_code", bankCode);
    if (country) params.set("country", country);
    if (currency) params.set("currency", currency);
    cleanPath = `/api/bank/resolve?${params.toString()}`;
  }

  // Handle paystack path normalization
  if (cleanPath.startsWith("/api/paystack/")) {
    cleanPath = cleanPath.replace("/api/paystack/", "/api/");
  }

  const targetUrl = `${PROD_BACKEND_URL}${cleanPath}`;

  // Strip restricted browser headers (W3C/WHATWG) to avoid preflight issues
  const userHeaders = (options.headers || {}) as Record<string, string>;
  const safeHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  };

  for (const [key, value] of Object.entries(userHeaders)) {
    if (key.toLowerCase() !== "user-agent") {
      safeHeaders[key] = value;
    }
  }

  // Normalize payloads for endpoints that require specific keys on the backend
  let requestBody = options.body;
  if (cleanPath.includes("/livekit/token") && typeof options.body === "string") {
    try {
      const parsed = JSON.parse(options.body);
      const effectiveRoom = parsed.room || parsed.roomName || "backpack-live-class";
      const effectiveName = parsed.participantName || parsed.name || parsed.identity || "Participant";
      const adapted = {
        ...parsed,
        room: effectiveRoom,
        roomName: effectiveRoom,
        identity: parsed.identity || effectiveName,
        participantName: effectiveName,
        name: effectiveName,
        canPublish: parsed.canPublish ?? true,
        canPublishData: parsed.canPublishData ?? true,
        canSubscribe: parsed.canSubscribe ?? true,
      };
      requestBody = JSON.stringify(adapted);
    } catch {
      // Keep original body
    }
  }

  // 3. Execute request with cold-start tolerance and automatic 1-retry on wake-up 502/503
  const maxRetries = 1;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 60000) : null;
    try {
      const res = await fetch(targetUrl, {
        ...options,
        body: requestBody,
        headers: safeHeaders,
        signal: options.signal || controller?.signal, // 60s timeout for Render free-tier cold start (cross-browser safe)
      });
      if (timeoutId !== null) clearTimeout(timeoutId);

      // If backend is returning 502/503/504 while waking up, wait 3s and retry once
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
        console.warn(`[Central API Client] Render backend waking up (${res.status}), retrying in 3s...`);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        continue;
      }

      // LiveKit token normalization: ensure both wsUrl and livekitUrl exist
      if (cleanPath.includes("/livekit/token") && res.ok) {
        try {
          const cloned = res.clone();
          const data = await cloned.json();
          if (data && data.token) {
            const normalized = {
              ...data,
              wsUrl: data.wsUrl || data.livekitUrl,
              livekitUrl: data.livekitUrl || data.wsUrl,
            };
            return new Response(JSON.stringify(normalized), {
              status: res.status,
              statusText: res.statusText,
              headers: res.headers,
            });
          }
        } catch {
          // Fall back to original response
        }
      }

      if (!res.ok) {
        console.warn(`[Central API Client] Backend returned ${res.status} for ${targetUrl}`);
      }

      return res;
    } catch (error) {
      if (timeoutId !== null) clearTimeout(timeoutId);
      lastError = error;
      if (attempt < maxRetries) {
        console.warn(`[Central API Client] Connection retry on Render backend...`);
        await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }
    }
  }

  console.error(`[Central API Client] Network error connecting to ${targetUrl}:`, lastError);
  return new Response(
    JSON.stringify({ error: "Network error connecting to backend gateway", details: String(lastError) }),
    { status: 503, headers: { "Content-Type": "application/json" } }
  );
}

/**
 * Convenience helper: Generate LiveKit Video Token for classes
 */
export async function fetchLiveKitToken(roomName: string, participantName: string): Promise<{ token: string; livekitUrl: string; wsUrl: string }> {
  const res = await centralApiClient("/api/livekit/token", {
    method: "POST",
    body: JSON.stringify({ room: roomName, identity: participantName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || err.error || "Failed to generate LiveKit token");
  }
  const data = await res.json();
  return {
    token: data.token,
    livekitUrl: data.livekitUrl || data.wsUrl,
    wsUrl: data.wsUrl || data.livekitUrl,
  };
}
