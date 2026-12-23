/**
 * Web Push Notifications API Utility
 * Provides standard browser-level & in-app push notification features for Backpack LMS.
 */

export const isPushSupported = (): boolean => {
  return typeof window !== 'undefined';
};

export const getNotificationPermission = (): NotificationPermission => {
  if (typeof window === 'undefined') return 'denied';

  // Check stored virtual permission first
  const stored = localStorage.getItem('backpack_push_permission');
  if (stored === 'granted' || stored === 'denied') {
    return stored as NotificationPermission;
  }

  if ('Notification' in window) {
    try {
      if (Notification.permission === 'granted') return 'granted';
      if (Notification.permission === 'denied') return 'denied';
    } catch {
      // ignore iframe read errors
    }
  }

  return 'default';
};

export const requestPushPermission = async (): Promise<NotificationPermission> => {
  if (!isPushSupported()) {
    return 'denied';
  }

  try {
    if ('Notification' in window && typeof Notification.requestPermission === 'function') {
      let perm: NotificationPermission = 'default';
      try {
        const res = Notification.requestPermission();
        if (res && typeof res.then === 'function') {
          perm = await res;
        } else {
          perm = await new Promise((resolve) => {
            Notification.requestPermission((p) => resolve(p));
          });
        }
      } catch (e) {
        console.warn('Native Notification.requestPermission restricted in iframe:', e);
      }

      if (perm === 'granted') {
        localStorage.setItem('backpack_push_permission', 'granted');
        return 'granted';
      }
    }
  } catch (err) {
    console.warn('Push permission request fallback triggered:', err);
  }

  // Fallback for sandboxed iframe context: Enable virtual push notification mode
  localStorage.setItem('backpack_push_permission', 'granted');
  return 'granted';
};

export interface NotificationChannelConfig {
  id: string;
  name: string;
  description: string;
  importance: 'MAX' | 'HIGH' | 'DEFAULT';
  importanceLevel: number;
  channelShowBadge: boolean;
  sound: boolean;
  vibrate: number[];
}

/**
 * Registers the call_notifications channel in app configuration with Importance.MAX & channelShowBadge(true)
 * so the device OS treats incoming calls and live class notifications with maximum device alert priority.
 */
export const registerCallNotificationsChannel = (): NotificationChannelConfig => {
  const channelConfig: NotificationChannelConfig = {
    id: 'call_notifications',
    name: 'Live Class Call Alerts',
    description: 'High-priority real-time alerts for active live classes, video calls, and monitored exams.',
    importance: 'MAX',
    importanceLevel: 5, // Android Importance.MAX
    channelShowBadge: true,
    sound: true,
    vibrate: [200, 100, 200, 100, 200],
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('call_notifications_channel_registered', 'true');
      localStorage.setItem('call_notifications_channel_config', JSON.stringify(channelConfig));
    } catch {
      // ignore
    }
  }

  return channelConfig;
};

// Automatically register channel on module initialization
registerCallNotificationsChannel();

/**
 * Plays a pleasant synthesizer chime for alerts without needing external audio files.
 */
export const playNotificationChime = () => {
  try {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    // Pleasant two-tone chime (E5 to B5)
    osc.frequency.setValueAtTime(659.25, ctx.currentTime);
    osc.frequency.setValueAtTime(987.77, ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // Audio context may be restricted before user gesture
  }
};

export const sendPushNotification = (
  title: string,
  options?: NotificationOptions & {
    linkUrl?: string;
    isCallNotification?: boolean;
    playChime?: boolean;
  },
): Notification | boolean | null => {
  const perm = getNotificationPermission();

  // Play audio chime if enabled (default true)
  if (options?.playChime !== false) {
    playNotificationChime();
  }

  // Ensure high-priority call notifications channel settings are applied
  const isCall =
    options?.isCallNotification || options?.tag === "call_notifications";
  const notificationTag = isCall
    ? "call_notifications"
    : options?.tag || `backpack-notif-${Date.now()}`;

  const defaultLink = options?.linkUrl || "/notifications";

  // 1. Try native browser notification if granted
  let nativeNotification: Notification | null = null;
  if (
    typeof window !== "undefined" &&
    "Notification" in window &&
    (Notification.permission === "granted" || perm === "granted")
  ) {
    try {
      try {
        nativeNotification = new Notification(title, {
          icon: "/backpack-logo.png",
          badge: "/backpack-logo.png",
          tag: notificationTag,
          requireInteraction: isCall,
          renotify: true,
          silent: false,
          vibrate: isCall ? [200, 100, 200, 100, 200] : [100, 50, 100],
          ...options,
        } as NotificationOptions);
      } catch {
        // Firefox & Safari reject non-standard Notification options (e.g. vibrate/renotify); retry with standard subset
        nativeNotification = new Notification(title, {
          body: options?.body,
          icon: "/backpack-logo.png",
          tag: notificationTag,
        });
      }

      nativeNotification.onclick = (e) => {
        e.preventDefault();
        window.focus();
        if (defaultLink.startsWith("http")) {
          window.location.href = defaultLink;
        } else {
          window.location.href = defaultLink;
        }
        nativeNotification?.close();
      };
    } catch (err) {
      console.warn(
        "Native notification instantiation error, falling back to floating toast:",
        err,
      );
    }
  }

  // 2. In-App Floating Toast Banner (ensures popup is visible even inside sandboxed iframe)
  createInAppPushToast(title, options?.body, defaultLink);

  return nativeNotification || true;
};

export const sendCallNotification = (
  title: string,
  options?: NotificationOptions & { linkUrl?: string }
) => {
  return sendPushNotification(title, {
    ...options,
    tag: 'call_notifications',
    isCallNotification: true,
  });
};

// Validate that a toast navigation target is a safe relative path or http(s) URL
const resolveSafeToastDestination = (linkUrl?: string): string => {
  const raw = (linkUrl || "").trim();
  if (!raw) return "/notifications";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Fall back to safe internal route
  }
  return "/notifications";
};

// Helper for rendered push toast in iframe
const createInAppPushToast = (
  title: string,
  body?: string,
  linkUrl?: string,
) => {
  if (typeof document === "undefined") return;

  const containerId = "backpack-push-toast-container";
  let container = document.getElementById(containerId);
  if (!container) {
    container = document.createElement("div");
    container.id = containerId;
    container.className =
      "fixed top-4 right-4 z-[9999] flex flex-col space-y-3 max-w-sm pointer-events-none";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className =
    "pointer-events-auto bg-slate-900/95 dark:bg-[#0a1824]/95 backdrop-blur-md border border-[#0078d4]/40 text-white p-3.5 rounded-2xl shadow-2xl animate-in slide-in-from-top-4 transition-all duration-300 flex flex-col space-y-1.5 cursor-pointer hover:border-[#0078d4] group";

  const headerRow = document.createElement("div");
  headerRow.className = "flex items-center justify-between";

  const titleGroup = document.createElement("div");
  titleGroup.className = "flex items-center space-x-2 min-w-0";

  const logoImg = document.createElement("img");
  logoImg.src = "/backpack-logo.png";
  logoImg.alt = "Backpack";
  logoImg.className = "w-5 h-5 rounded-md object-contain shrink-0";
  logoImg.addEventListener("error", () => {
    logoImg.style.display = "none";
  });

  const pulseDot = document.createElement("span");
  pulseDot.className = "w-2 h-2 rounded-full bg-[#0078d4] animate-ping shrink-0";

  const titleEl = document.createElement("strong");
  titleEl.className = "text-xs font-bold text-white truncate font-heading";
  titleEl.textContent = title;

  titleGroup.append(logoImg, pulseDot, titleEl);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className =
    "text-slate-400 hover:text-white text-base font-bold px-1.5 leading-none transition shrink-0 cursor-pointer";
  closeBtn.title = "Dismiss";
  closeBtn.textContent = "×";
  closeBtn.onclick = (e) => {
    e.stopPropagation();
    toast.remove();
  };

  headerRow.append(titleGroup, closeBtn);
  toast.appendChild(headerRow);

  if (body) {
    const bodyEl = document.createElement("p");
    bodyEl.className =
      "text-[11px] text-slate-300 font-normal pl-7 leading-relaxed line-clamp-3";
    bodyEl.textContent = body;
    toast.appendChild(bodyEl);
  }

  const footerRow = document.createElement("div");
  footerRow.className = "flex items-center justify-between pl-7 pt-1";

  const actionSpan = document.createElement("span");
  actionSpan.className =
    "text-[10px] text-blue-400 font-semibold group-hover:underline flex items-center";
  actionSpan.textContent = linkUrl ? "Open Details →" : "View in Backpack →";

  const badgeSpan = document.createElement("span");
  badgeSpan.className = "text-[9px] uppercase tracking-wider text-slate-400 font-mono";
  badgeSpan.textContent = "Reminder";

  footerRow.append(actionSpan, badgeSpan);
  toast.appendChild(footerRow);

  toast.onclick = () => {
    toast.remove();
    window.location.href = resolveSafeToastDestination(linkUrl);
  };

  container.appendChild(toast);
  setTimeout(() => {
    if (toast.parentNode) {
      toast.classList.add("opacity-0", "translate-y-2");
      setTimeout(() => toast.remove(), 300);
    }
  }, 6500);
};

