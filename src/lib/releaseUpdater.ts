declare const __APP_BUILD_ID__: string | undefined;

const RUNNING_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : '';

const RELOADED_FOR_KEY = 'bp_release_reloaded_for';
const LAST_CHECK_KEY = 'bp_release_last_check_ms';
const CHECK_INTERVAL_MS = 60_000;
const MIN_GAP_MS = 10_000;

let isReloading = false;

const clearBrowserCachesAndReload = async (nextBuildId?: string) => {
  if (typeof window === 'undefined' || isReloading || isLiveCallCurrentlyActive()) return;

  try {
    if (nextBuildId) {
      const alreadyReloadedFor = window.sessionStorage.getItem(RELOADED_FOR_KEY);
      if (alreadyReloadedFor === nextBuildId) {
        return;
      }
      window.sessionStorage.setItem(RELOADED_FOR_KEY, nextBuildId);
    }
  } catch {
    /* ignore storage limits */
  }

  isReloading = true;

  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    /* ignore cache deletion error */
  }

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }
  } catch {
    /* ignore service worker error */
  }

  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_v', nextBuildId || Date.now().toString(36));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
};

const isLiveCallCurrentlyActive = (): boolean => {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { __BP_ACTIVE_LIVE_CALL__?: boolean };
  if (win.__BP_ACTIVE_LIVE_CALL__) return true;
  try {
    if (window.location.pathname.startsWith('/live')) return true;
  } catch {
    /* ignore */
  }
  return false;
};

export const checkForNewRelease = async (force = false): Promise<void> => {
  if (typeof window === 'undefined' || !RUNNING_BUILD_ID || isReloading || isLiveCallCurrentlyActive()) return;

  try {
    const now = Date.now();
    if (!force) {
      const last = Number(window.sessionStorage.getItem(LAST_CHECK_KEY) || 0);
      if (now - last < MIN_GAP_MS) return;
    }
    window.sessionStorage.setItem(LAST_CHECK_KEY, String(now));
  } catch {
    /* ignore */
  }

  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (!res.ok) return;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return;
    const data = (await res.json()) as { buildId?: string };
    const remoteId = data?.buildId?.trim();
    if (remoteId && remoteId !== RUNNING_BUILD_ID) {
      await clearBrowserCachesAndReload(remoteId);
    }
  } catch {
    /* ignore transient offline/network error */
  }
};

export const initReleaseAutoReload = (): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  // Clean up transient cache-bust query param once new bundle boots cleanly
  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('_v')) {
      currentUrl.searchParams.delete('_v');
      const cleanedPath =
        currentUrl.pathname +
        (currentUrl.search ? currentUrl.search : '') +
        currentUrl.hash;
      window.history.replaceState(null, '', cleanedPath);
    }
  } catch {
    /* ignore */
  }

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      void checkForNewRelease();
    }
  };

  const handleFocus = () => {
    void checkForNewRelease();
  };

  const handlePreloadError = () => {
    if (isLiveCallCurrentlyActive()) return;
    void clearBrowserCachesAndReload(`chunk_${Date.now().toString(36)}`);
  };

  const initialTimer = window.setTimeout(() => {
    void checkForNewRelease(true);
  }, 1500);

  const pollTimer = window.setInterval(() => {
    void checkForNewRelease();
  }, CHECK_INTERVAL_MS);

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('focus', handleFocus);
  window.addEventListener('vite:preloadError', handlePreloadError);

  return () => {
    window.clearTimeout(initialTimer);
    window.clearInterval(pollTimer);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('vite:preloadError', handlePreloadError);
  };
};
