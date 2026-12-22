import { auth } from "./firebase";

/**
 * Returns an Authorization Bearer header backed by the signed-in user's
 * cryptographically verified Firebase ID token, or an empty object for guests.
 */
export async function getFirebaseAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  try {
    const user = auth.currentUser;
    if (!user) return {};
    const token = await user.getIdToken(forceRefresh);
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * Drop-in wrapper around `fetch` that automatically attaches the current
 * Firebase Auth ID token as `Authorization: Bearer <token>` on API calls.
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const authHeaders = await getFirebaseAuthHeaders(false);
  const headers = new Headers(init.headers || {});
  if (authHeaders.Authorization && !headers.has("Authorization")) {
    headers.set("Authorization", authHeaders.Authorization);
  }
  return fetch(input, { ...init, headers });
}
