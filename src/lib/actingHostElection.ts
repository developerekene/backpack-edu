export interface ActingHostCandidate {
  id: string;
  userId?: string;
  displayName: string;
  grantedAt: number;
  grantedBy?: string;
}

export interface PresentParticipantRef {
  identity?: string;
  userId?: string;
  displayName?: string;
}

export function normalizeActorMatchKey(value?: string): string {
  if (!value) return "";
  return String(value)
    .replace(/\s+-\s+[a-z0-9]{4,9}$/i, "")
    .trim()
    .toLowerCase();
}

export function doesModeratorMatchParticipant(
  mod: ActingHostCandidate,
  participant: PresentParticipantRef,
): boolean {
  const modIdLower = (mod.id || "").trim().toLowerCase();
  const modUserLower = (mod.userId || "").trim().toLowerCase();
  const modCleanId = normalizeActorMatchKey(mod.id);
  const modCleanName = normalizeActorMatchKey(mod.displayName);

  const candidates = [participant.identity, participant.userId, participant.displayName]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim());

  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    const clean = normalizeActorMatchKey(raw);
    if (modIdLower && lower === modIdLower) return true;
    if (modUserLower && lower === modUserLower) return true;
    if (modCleanId && clean && clean === modCleanId) return true;
    if (modCleanName && clean && clean === modCleanName) return true;
  }

  return false;
}

/**
 * Deterministically elects a single currently-connected moderator to receive
 * full Acting Host rights whenever the original host leaves or disconnects.
 *
 * Returns null immediately when the original host is present, or if no
 * appointed moderator is currently connected in the live call.
 */
export function selectActingHostModerator(params: {
  hostPresent: boolean;
  moderators: ActingHostCandidate[];
  presentParticipants: PresentParticipantRef[];
}): ActingHostCandidate | null {
  if (params.hostPresent) return null;
  if (!Array.isArray(params.moderators) || params.moderators.length === 0) return null;
  if (!Array.isArray(params.presentParticipants) || params.presentParticipants.length === 0) {
    return null;
  }

  const ordered = [...params.moderators].sort((a, b) => {
    const timeDiff = (a.grantedAt || 0) - (b.grantedAt || 0);
    if (timeDiff !== 0) return timeDiff;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });

  for (const mod of ordered) {
    const isPresent = params.presentParticipants.some((participant) =>
      doesModeratorMatchParticipant(mod, participant),
    );
    if (isPresent) {
      return mod;
    }
  }

  return null;
}

export function isLocalUserActingHost(
  actingHost: ActingHostCandidate | null,
  localRef: PresentParticipantRef,
): boolean {
  if (!actingHost) return false;
  return doesModeratorMatchParticipant(actingHost, localRef);
}
