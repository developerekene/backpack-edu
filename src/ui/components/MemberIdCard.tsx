import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Printer,
  QrCode,
  ShieldCheck,
  Building2,
  GraduationCap,
  Briefcase,
} from "lucide-react";
import type {
  Course,
  EnrollmentRequest,
  Organization,
  OrgMember,
  User,
} from "../../types";
import {
  buildMemberIdCode,
  encodeMemberIdQrPayload,
  generateMemberQrDataUrl,
} from "../../lib/memberIdQr";
import { doesOrgMatchId } from "../../lib/orgPermissions";

interface MemberIdCardProps {
  user: User;
  organizations?: Organization[];
  orgMembers?: OrgMember[];
  courses?: Course[];
  enrollmentRequests?: EnrollmentRequest[];
  compact?: boolean;
}

export const MemberIdCard: React.FC<MemberIdCardProps> = ({
  user,
  organizations = [],
  orgMembers = [],
  courses = [],
  enrollmentRequests = [],
  compact = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);

  const isInstructor =
    user.role === "instructor" || user.role === "org_admin";
  const userAvatarUrl =
    (user as User & { avatar?: string }).avatar || user.logoUrl || "";
  const isUserVerified = Boolean(
    user.kycVerified || user.registrationVerified || user.accreditationVerified,
  );

  // Resolve primary affiliated organisation & class/arm or department metadata
  const affiliation = useMemo(() => {
    const uid = user.id || "";
    const emailLower = (user.email || "").trim().toLowerCase();

    const matchedMember = orgMembers.find(
      (m) =>
        m.status !== "removed" &&
        m.status !== "ended" &&
        ((uid && (m.userId === uid || m.id === uid)) ||
          (emailLower && (m.email || "").trim().toLowerCase() === emailLower)),
    );

    let org: Organization | undefined;
    if (user.orgId) {
      org = organizations.find(
        (o) => !o.isDeleted && doesOrgMatchId(o, user.orgId),
      );
    }
    if (!org && matchedMember?.orgId) {
      org = organizations.find(
        (o) => !o.isDeleted && doesOrgMatchId(o, matchedMember.orgId),
      );
    }
    if (!org) {
      const approvedReq = enrollmentRequests.find(
        (r) =>
          r.status === "approved" &&
          ((uid && r.userId === uid) ||
            (emailLower &&
              (r.userEmail || "").trim().toLowerCase() === emailLower)),
      );
      if (approvedReq) {
        const enrolledCourse = courses.find((c) => c.id === approvedReq.courseId);
        if (enrolledCourse?.orgId) {
          org = organizations.find(
            (o) => !o.isDeleted && doesOrgMatchId(o, enrolledCourse.orgId),
          );
        }
      }
    }

    // Check Basic Education class/arm or Higher Education program/matric
    let subLabel = isInstructor ? "Faculty / Teaching Staff" : "Verified Learner";
    let customIdCode: string | undefined;

    if (org?.orgType === "basic" && org.basicEducationConfig) {
      for (const cls of org.basicEducationConfig.classes || []) {
        for (const arm of cls.arms || []) {
          const found = (arm.students || []).find(
            (s) =>
              (uid && s.id === uid) ||
              (emailLower && (s.email || "").trim().toLowerCase() === emailLower),
          );
          if (found) {
            subLabel = `${cls.name} · Arm ${arm.name}`;
            if (found.admissionNo) customIdCode = found.admissionNo;
            break;
          }
        }
      }
    } else if (org?.orgType === "higher" && org.higherEducationConfig) {
      const hStudent = (org.higherEducationConfig.students || []).find(
        (s) =>
          (uid && (s.userId === uid || s.id === uid)) ||
          (emailLower && (s.email || "").trim().toLowerCase() === emailLower),
      );
      if (hStudent) {
        if (hStudent.matricNo) customIdCode = hStudent.matricNo;
        const fac = (org.higherEducationConfig.faculties || []).find(
          (f) => f.id === hStudent.facultyId,
        );
        const dept = (fac?.departments || []).find(
          (d) => d.id === hStudent.departmentId,
        );
        subLabel = [dept?.name, hStudent.currentLevel]
          .filter(Boolean)
          .join(" · ") || subLabel;
      }
    }

    if (matchedMember?.adminTitle) {
      subLabel = matchedMember.adminTitle;
    }

    return {
      orgName: org?.name || "Backpack Academic Network",
      subLabel,
      customIdCode,
    };
  }, [user, organizations, orgMembers, courses, enrollmentRequests, isInstructor]);

  const memberCode = useMemo(
    () => buildMemberIdCode(user.id, user.role, affiliation.customIdCode),
    [user.id, user.role, affiliation.customIdCode],
  );

  const qrPayload = useMemo(
    () =>
      encodeMemberIdQrPayload({
        userId: user.id,
        role: user.role,
        email: user.email,
        name: user.name,
        memberCode,
      }),
    [user.id, user.role, user.email, user.name, memberCode],
  );

  useEffect(() => {
    let active = true;
    void generateMemberQrDataUrl(qrPayload).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  const roleBadgeLabel = isInstructor ? "INSTRUCTOR ID" : "STUDENT ID";
  const accentHex = isInstructor ? "#0078d4" : "#059669";
  const initials = (user.name || "U")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const handleCopyCode = () => {
    void navigator.clipboard?.writeText(memberCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handlePrintIdCard = () => {
    const iframe = printIframeRef.current;
    if (!iframe || !iframe.contentWindow) return;
    const doc = iframe.contentWindow.document;
    const esc = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    doc.open();
    doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(user.name)} — Backpack ID Card</title>
  <style>
    @page { size: auto; margin: 12mm; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; padding: 24px; background: #ffffff; display: flex; flex-direction: column; align-items: center; }
    .card {
      width: 360px;
      border-radius: 16px;
      border: 1.5px solid #cbd5e1;
      overflow: hidden;
      background: #ffffff;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      background: ${accentHex};
      color: #ffffff;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .org { font-size: 13px; font-weight: 800; letter-spacing: 0.02em; }
    .badge {
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.08em;
      background: rgba(255,255,255,0.2);
      padding: 3px 8px;
      border-radius: 999px;
    }
    .body {
      padding: 16px;
      display: flex;
      gap: 14px;
      align-items: center;
      justify-content: space-between;
    }
    .info { flex: 1; min-width: 0; }
    .avatar-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
    .avatar {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      object-fit: cover;
      border: 2px solid #e2e8f0;
      background: #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      color: ${accentHex};
      font-size: 16px;
      flex-shrink: 0;
    }
    .name { font-size: 15px; font-weight: 800; color: #0f172a; margin: 0 0 2px; word-break: break-word; }
    .sub { font-size: 11px; font-weight: 600; color: #475569; margin: 0; }
    .meta { font-size: 10px; color: #64748b; margin-top: 6px; line-height: 1.5; }
    .code {
      display: inline-block;
      margin-top: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 800;
      color: #0f172a;
      background: #f1f5f9;
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
    }
    .qr-box {
      width: 112px;
      flex-shrink: 0;
      text-align: center;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 6px;
    }
    .qr-box img { width: 98px; height: 98px; display: block; margin: 0 auto; }
    .qr-caption { font-size: 8px; font-weight: 700; color: #64748b; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.04em; }
    .footer {
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      padding: 8px 16px;
      font-size: 9px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="org">${esc(affiliation.orgName)}</div>
      <div class="badge">${esc(roleBadgeLabel)}</div>
    </div>
    <div class="body">
      <div class="info">
        <div class="avatar-row">
          ${
            userAvatarUrl
              ? `<img src="${esc(userAvatarUrl)}" class="avatar" alt="${esc(user.name)}" />`
              : `<div class="avatar">${esc(initials)}</div>`
          }
          <div>
            <p class="name">${esc(user.name)}</p>
            <p class="sub">${esc(affiliation.subLabel)}</p>
          </div>
        </div>
        <div class="meta">
          <div>${esc(user.email)}</div>
          <span class="code">${esc(memberCode)}</span>
        </div>
      </div>
      <div class="qr-box">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR Code" />` : ""}
        <div class="qr-caption">Gate &amp; Class Scan</div>
      </div>
    </div>
    <div class="footer">
      <span>Backpack Digital ID</span>
      <span>Present for Automatic Check-In</span>
    </div>
  </div>
</body>
</html>`);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    }, 150);
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    setDownloading(true);
    try {
      const width = 900;
      const height = 520;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // White card background
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);

      // Header band
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, width, 110);

      // Border
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, width - 4, height - 4);

      // Organisation name
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px system-ui, -apple-system, sans-serif";
      ctx.fillText(affiliation.orgName.slice(0, 34), 36, 66);

      // Role pill
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(width - 240, 34, 204, 42);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 18px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(roleBadgeLabel, width - 138, 61);
      ctx.textAlign = "left";

      // Avatar circle / initials
      ctx.fillStyle = "#f1f5f9";
      ctx.beginPath();
      ctx.arc(92, 208, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accentHex;
      ctx.font = "bold 36px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(initials, 92, 221);
      ctx.textAlign = "left";

      // User details
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 34px system-ui, -apple-system, sans-serif";
      ctx.fillText(user.name.slice(0, 26), 166, 202);

      ctx.fillStyle = "#475569";
      ctx.font = "600 22px system-ui, -apple-system, sans-serif";
      ctx.fillText(affiliation.subLabel.slice(0, 34), 166, 238);

      ctx.fillStyle = "#64748b";
      ctx.font = "500 20px system-ui, -apple-system, sans-serif";
      ctx.fillText(user.email.slice(0, 38), 40, 315);

      // Member ID chip
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(40, 345, 320, 56);
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.strokeRect(40, 345, 320, 56);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 26px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(memberCode, 60, 382);

      // Footer strip
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(4, height - 66, width - 8, 62);
      ctx.fillStyle = "#64748b";
      ctx.font = "600 17px system-ui, -apple-system, sans-serif";
      ctx.fillText("Backpack Verified Digital ID Card", 40, height - 28);
      ctx.textAlign = "right";
      ctx.fillText(
        "Scan QR at Campus Gate, Class Roll Call & Duty Terminal",
        width - 40,
        height - 28,
      );
      ctx.textAlign = "left";

      // Draw QR image
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(width - 294, 144, 254, 276);
          ctx.strokeStyle = "#e2e8f0";
          ctx.lineWidth = 2;
          ctx.strokeRect(width - 294, 144, 254, 276);
          ctx.drawImage(img, width - 278, 158, 222, 222);
          ctx.fillStyle = "#64748b";
          ctx.font = "bold 14px system-ui, -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("SCAN FOR AUTO CHECK-IN", width - 167, 404);
          ctx.textAlign = "left";
          resolve();
        };
        img.onerror = () => resolve();
        img.src = qrDataUrl;
      });

      const link = document.createElement("a");
      const slug = (user.name || "member")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      link.download = `${slug || "member"}-backpack-id-card.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 sm:p-6 shadow-xs space-y-4">
      {/* Hidden iframe used for clean in-page printing without window.open */}
      <iframe
        ref={printIframeRef}
        title="Printable ID Card"
        className="hidden"
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div
            className={`p-2.5 rounded-xl ${
              isInstructor
                ? "bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec]"
                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-heading">
              Personal Printable ID Card &amp; QR Pass
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Print or save your QR ID card for automatic campus gate clock-ins,
              classroom check-ins, and staff duty shifts.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrintIdCard}
            disabled={!qrDataUrl}
            className="px-3.5 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print ID Card</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={!qrDataUrl || downloading}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloading ? "Saving..." : "Download PNG"}</span>
          </button>
        </div>
      </div>

      {/* Visual Printable ID Card Preview */}
      <div
        className={`mx-auto ${compact ? "max-w-lg" : "max-w-xl"} rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900 shadow-sm`}
      >
        {/* Top Brand Band */}
        <div
          className={`px-5 py-3 flex items-center justify-between gap-2 text-white ${
            isInstructor ? "bg-[#0078d4]" : "bg-emerald-600"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="w-4 h-4 shrink-0 opacity-90" />
            <span className="text-xs sm:text-sm font-extrabold truncate font-heading">
              {affiliation.orgName}
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold uppercase tracking-wider shrink-0 inline-flex items-center gap-1">
            {isInstructor ? (
              <Briefcase className="w-3 h-3" />
            ) : (
              <GraduationCap className="w-3 h-3" />
            )}
            <span>{roleBadgeLabel}</span>
          </span>
        </div>

        {/* Main Card Body */}
        <div className="p-5 flex flex-col sm:flex-row items-center sm:items-stretch justify-between gap-5">
          <div className="flex-1 min-w-0 flex flex-col justify-between space-y-3 w-full">
            <div className="flex items-center gap-3.5">
              {userAvatarUrl ? (
                <img
                  src={userAvatarUrl}
                  alt={user.name}
                  className="w-14 h-14 rounded-2xl object-cover border-2 border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-lg font-extrabold shrink-0 border ${
                    isInstructor
                      ? "bg-[#0078d4]/10 text-[#0078d4] border-[#0078d4]/20"
                      : "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                  }`}
                >
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate font-heading">
                    {user.name}
                  </h3>
                  {isUserVerified && (
                    <ShieldCheck className="w-4 h-4 text-[#0078d4] shrink-0" />
                  )}
                </div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                  {affiliation.subLabel}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  ID No.
                </span>
                <span className="text-xs font-mono font-extrabold text-slate-900 dark:text-white tracking-wide">
                  {memberCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Copy ID code"
                  className="text-slate-400 hover:text-[#0078d4] cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* QR Code Box */}
          <div className="shrink-0 flex flex-col items-center justify-center p-2.5 rounded-2xl bg-white border border-slate-200 shadow-2xs">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code for ${user.name}`}
                className="w-28 h-28 sm:w-32 sm:h-32 object-contain"
              />
            ) : (
              <div className="w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center text-xs text-slate-400">
                Generating...
              </div>
            )}
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 mt-1">
              Scan for Auto Check-In
            </span>
          </div>
        </div>

        {/* Card Footer */}
        <div className="px-5 py-2 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-medium">
          <span>Backpack Digital Member Pass</span>
          <span>Automatic Gate &amp; Class Attendance</span>
        </div>
      </div>
    </div>
  );
};
