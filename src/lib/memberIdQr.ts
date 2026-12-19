import QRCode from "qrcode";
import type { Role } from "../types";

export interface MemberIdQrPayload {
  version: "v1";
  userId: string;
  role: Role | string;
  email: string;
  name: string;
  memberCode: string;
}

export interface ParsedMemberScan {
  userId?: string;
  role?: string;
  email?: string;
  name?: string;
  memberCode?: string;
  raw: string;
}

/**
 * Produces a deterministic, printable Backpack Member ID code for any student or instructor.
 * Format: BP-STU-XXXXXX or BP-INS-XXXXXX
 */
export function buildMemberIdCode(
  userId: string,
  role?: string,
  customCode?: string,
): string {
  if (customCode && customCode.trim()) {
    return customCode.trim().toUpperCase();
  }
  const normalizedRole = (role || "student").toLowerCase();
  const prefix =
    normalizedRole === "instructor" ||
    normalizedRole === "teacher" ||
    normalizedRole === "org_admin"
      ? "INS"
      : "STU";
  const cleaned = (userId || "000000")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  // Deterministic 6-char hash + tail so IDs stay short, stable, and readable on printed badges
  let hash = 0;
  for (let i = 0; i < cleaned.length; i += 1) {
    hash = (hash * 31 + cleaned.charCodeAt(i)) >>> 0;
  }
  const hashPart = hash.toString(36).toUpperCase().padStart(4, "0").slice(-4);
  const tail = cleaned.slice(-2).padStart(2, "0");
  return `BP-${prefix}-${hashPart}${tail}`;
}

/**
 * Encodes a compact, fast-scanning QR payload for Backpack ID cards.
 */
export function encodeMemberIdQrPayload(data: {
  userId: string;
  role: string;
  email?: string;
  name: string;
  memberCode?: string;
}): string {
  const safe = (v?: string) => (v || "").replace(/\|/g, " ").trim();
  const code = buildMemberIdCode(data.userId, data.role, data.memberCode);
  return [
    "BPID",
    "v1",
    safe(data.userId),
    safe(data.role),
    safe(data.email).toLowerCase(),
    safe(data.name),
    safe(code),
  ].join("|");
}

/**
 * Parses a scanned QR string (or manually entered member ID / email) into a lookup object.
 */
export function parseMemberIdQrPayload(rawInput: string): ParsedMemberScan | null {
  const raw = (rawInput || "").trim();
  if (!raw) return null;

  if (raw.startsWith("BPID|")) {
    const parts = raw.split("|");
    return {
      userId: parts[2]?.trim() || undefined,
      role: parts[3]?.trim() || undefined,
      email: parts[4]?.trim().toLowerCase() || undefined,
      name: parts[5]?.trim() || undefined,
      memberCode: parts[6]?.trim().toUpperCase() || undefined,
      raw,
    };
  }

  // Try JSON payload fallback
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      return {
        userId: typeof obj.userId === "string" ? obj.userId : undefined,
        role: typeof obj.role === "string" ? obj.role : undefined,
        email:
          typeof obj.email === "string" ? obj.email.toLowerCase() : undefined,
        name: typeof obj.name === "string" ? obj.name : undefined,
        memberCode:
          typeof obj.memberCode === "string"
            ? obj.memberCode.toUpperCase()
            : undefined,
        raw,
      };
    } catch {
      // fall through
    }
  }

  // Plain email fallback
  if (raw.includes("@")) {
    return {
      email: raw.toLowerCase(),
      raw,
    };
  }

  // Plain member code or ID fallback (e.g. BP-STU-1234AB or user ID)
  return {
    memberCode: raw.toUpperCase(),
    userId: raw,
    raw,
  };
}

/**
 * Generates a high-contrast PNG data URL for a member's QR code.
 */
export async function generateMemberQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
