export const LEGACY_COURSE_UPLOAD_DRAFT_KEY = "bp_draft_course_upload";
const SCOPED_DRAFTS_PREFIX = "bp_course_drafts_v2";
const TAB_ID_SESSION_KEY = "bp_course_upload_tab_id";
const TAB_ACTIVE_DRAFT_PREFIX = "bp_course_upload_tab_draft";
const DRAFT_LOCKS_KEY = "bp_course_draft_locks_v1";
const LOCK_STALE_MS = 25_000;
const MAX_DRAFTS_PER_SCOPE = 15;

export interface CourseDraftPayload {
  title?: string;
  description?: string;
  selectedOrgId?: string;
  category?: string;
  isFree?: boolean;
  price?: string | number;
  [key: string]: unknown;
}

export interface StoredCourseDraft<T extends CourseDraftPayload = CourseDraftPayload> {
  draftId: string;
  orgScopeId: string;
  title: string;
  updatedAt: number;
  data: T;
}

interface DraftLockEntry {
  tabId: string;
  updatedAt: number;
}

function getStorageKey(userId: string, orgScopeId: string): string {
  const safeUser = (userId || "anon").trim() || "anon";
  const safeOrg = (orgScopeId || "default").trim() || "default";
  return `${SCOPED_DRAFTS_PREFIX}::${safeUser}::${safeOrg}`;
}

function getTabDraftSessionKey(userId: string, orgScopeId: string): string {
  const safeUser = (userId || "anon").trim() || "anon";
  const safeOrg = (orgScopeId || "default").trim() || "default";
  return `${TAB_ACTIVE_DRAFT_PREFIX}::${safeUser}::${safeOrg}`;
}

function getLockKey(userId: string, orgScopeId: string, draftId: string): string {
  const safeUser = (userId || "anon").trim() || "anon";
  const safeOrg = (orgScopeId || "default").trim() || "default";
  return `${safeUser}::${safeOrg}::${draftId}`;
}

export function getOrCreateTabId(): string {
  if (typeof window === "undefined") return "ssr-tab";
  try {
    const existing = window.sessionStorage.getItem(TAB_ID_SESSION_KEY);
    if (existing) return existing;
    const generated = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(TAB_ID_SESSION_KEY, generated);
    return generated;
  } catch {
    return `tab_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function generateDraftId(): string {
  return `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function readDraftMap<T extends CourseDraftPayload>(
  userId: string,
  orgScopeId: string
): Record<string, StoredCourseDraft<T>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId, orgScopeId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, StoredCourseDraft<T>>;
  } catch {
    return {};
  }
}

function writeDraftMap<T extends CourseDraftPayload>(
  userId: string,
  orgScopeId: string,
  map: Record<string, StoredCourseDraft<T>>
): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.values(map).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const trimmed = entries.slice(0, MAX_DRAFTS_PER_SCOPE);
    const nextMap: Record<string, StoredCourseDraft<T>> = {};
    for (const item of trimmed) {
      nextMap[item.draftId] = item;
    }
    if (Object.keys(nextMap).length === 0) {
      window.localStorage.removeItem(getStorageKey(userId, orgScopeId));
    } else {
      window.localStorage.setItem(getStorageKey(userId, orgScopeId), JSON.stringify(nextMap));
    }
  } catch {
    // Ignore storage quota errors safely
  }
}

function readLocks(): Record<string, DraftLockEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DRAFT_LOCKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, DraftLockEntry>;
  } catch {
    return {};
  }
}

function writeLocks(locks: Record<string, DraftLockEntry>): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const cleaned: Record<string, DraftLockEntry> = {};
    for (const [k, v] of Object.entries(locks)) {
      if (v && typeof v.updatedAt === "number" && now - v.updatedAt < LOCK_STALE_MS * 2) {
        cleaned[k] = v;
      }
    }
    window.localStorage.setItem(DRAFT_LOCKS_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore lock write failures
  }
}

export function isDraftLockedByAnotherTab(
  userId: string,
  orgScopeId: string,
  draftId: string
): boolean {
  const tabId = getOrCreateTabId();
  const locks = readLocks();
  const entry = locks[getLockKey(userId, orgScopeId, draftId)];
  if (!entry) return false;
  if (entry.tabId === tabId) return false;
  return Date.now() - entry.updatedAt < LOCK_STALE_MS;
}

export function touchDraftLock(userId: string, orgScopeId: string, draftId: string): void {
  if (!draftId) return;
  const tabId = getOrCreateTabId();
  const locks = readLocks();
  locks[getLockKey(userId, orgScopeId, draftId)] = {
    tabId,
    updatedAt: Date.now(),
  };
  writeLocks(locks);
}

export function releaseDraftLock(userId: string, orgScopeId: string, draftId: string): void {
  if (!draftId) return;
  const tabId = getOrCreateTabId();
  const locks = readLocks();
  const key = getLockKey(userId, orgScopeId, draftId);
  if (locks[key]?.tabId === tabId) {
    delete locks[key];
    writeLocks(locks);
  }
}

export function setTabActiveDraftId(userId: string, orgScopeId: string, draftId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(getTabDraftSessionKey(userId, orgScopeId), draftId);
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function getTabActiveDraftId(userId: string, orgScopeId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(getTabDraftSessionKey(userId, orgScopeId));
  } catch {
    return null;
  }
}

export function migrateLegacyCourseDraft(userId: string, fallbackOrgScopeId: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(LEGACY_COURSE_UPLOAD_DRAFT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as CourseDraftPayload;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const targetOrg =
        (typeof parsed.selectedOrgId === "string" && parsed.selectedOrgId.trim()) ||
        fallbackOrgScopeId ||
        "default";
      const existing = readDraftMap(userId, targetOrg);
      const draftId = "legacy_migrated";
      if (!existing[draftId]) {
        const title =
          (typeof parsed.title === "string" && parsed.title.trim()) || "Untitled Draft";
        existing[draftId] = {
          draftId,
          orgScopeId: targetOrg,
          title,
          updatedAt: Date.now(),
          data: parsed,
        };
        writeDraftMap(userId, targetOrg, existing);
      }
    }
    window.localStorage.removeItem(LEGACY_COURSE_UPLOAD_DRAFT_KEY);
  } catch {
    try {
      window.localStorage.removeItem(LEGACY_COURSE_UPLOAD_DRAFT_KEY);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function listScopedCourseDrafts<T extends CourseDraftPayload = CourseDraftPayload>(
  userId: string,
  orgScopeId: string
): StoredCourseDraft<T>[] {
  const map = readDraftMap<T>(userId, orgScopeId);
  return Object.values(map).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getScopedCourseDraft<T extends CourseDraftPayload = CourseDraftPayload>(
  userId: string,
  orgScopeId: string,
  draftId: string
): StoredCourseDraft<T> | null {
  const map = readDraftMap<T>(userId, orgScopeId);
  return map[draftId] || null;
}

export function saveScopedCourseDraft<T extends CourseDraftPayload>(
  userId: string,
  orgScopeId: string,
  draftId: string,
  data: T
): StoredCourseDraft<T> {
  const map = readDraftMap<T>(userId, orgScopeId);
  const title =
    (typeof data.title === "string" && data.title.trim()) || "Untitled Draft";
  const record: StoredCourseDraft<T> = {
    draftId,
    orgScopeId,
    title,
    updatedAt: Date.now(),
    data,
  };
  map[draftId] = record;
  writeDraftMap(userId, orgScopeId, map);
  touchDraftLock(userId, orgScopeId, draftId);
  return record;
}

export function deleteScopedCourseDraft(
  userId: string,
  orgScopeId: string,
  draftId: string
): void {
  const map = readDraftMap(userId, orgScopeId);
  if (map[draftId]) {
    delete map[draftId];
    writeDraftMap(userId, orgScopeId, map);
  }
  releaseDraftLock(userId, orgScopeId, draftId);
}

/**
 * Resolves the initial draft ID for the current tab + user + organisation scope.
 * - If this tab already owns a draft for this org (e.g. page reload), restore it.
 * - Otherwise, pick the most recently edited unlocked draft for this org.
 * - If all existing drafts are currently locked by other open tabs (or none exist),
 *   create a fresh isolated draft ID so tabs never overwrite each other.
 */
export function resolveInitialTabDraftId(userId: string, orgScopeId: string): string {
  const existingSessionDraft = getTabActiveDraftId(userId, orgScopeId);
  if (existingSessionDraft) {
    touchDraftLock(userId, orgScopeId, existingSessionDraft);
    return existingSessionDraft;
  }

  const drafts = listScopedCourseDrafts(userId, orgScopeId);
  const unlockedDraft = drafts.find(
    (d) => !isDraftLockedByAnotherTab(userId, orgScopeId, d.draftId)
  );
  if (unlockedDraft) {
    setTabActiveDraftId(userId, orgScopeId, unlockedDraft.draftId);
    touchDraftLock(userId, orgScopeId, unlockedDraft.draftId);
    return unlockedDraft.draftId;
  }

  const freshId = generateDraftId();
  setTabActiveDraftId(userId, orgScopeId, freshId);
  touchDraftLock(userId, orgScopeId, freshId);
  return freshId;
}

export function createFreshTabDraftId(userId: string, orgScopeId: string): string {
  const freshId = generateDraftId();
  setTabActiveDraftId(userId, orgScopeId, freshId);
  touchDraftLock(userId, orgScopeId, freshId);
  return freshId;
}
