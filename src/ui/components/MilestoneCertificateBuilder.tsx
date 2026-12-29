import React, { useEffect, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  Download,
  Layout,
  Lock,
  Palette,
  Settings,
  ShieldCheck,
  Type,
} from "lucide-react";
import * as htmlToImage from "html-to-image";
import jsPDF from "jspdf";
import { MilestoneCertificateConfig } from "../../types";
import {
  deriveCertificateHeaderText,
  deriveCertificateQualificationTitle,
} from "../../lib/qualifications";
import { FileUpload } from "./FileUpload";

interface MilestoneCertificateBuilderProps {
  mode: "basic" | "higher";
  organizationName: string;
  config?: MilestoneCertificateConfig;
  canEdit: boolean;
  onSaveConfig: (next: MilestoneCertificateConfig) => Promise<void>;
  recipientName?: string;
  milestoneEligible: boolean;
  milestoneSummary: string;
  programOrClassLabel?: string;
  defaultQualificationTitle: string;
  resolvedQualificationType?: string;
  resolvedQualificationTitle?: string;
  linkedMilestoneLabel?: string;
  targetKey?: string;
  certificateIdSeed: string;
}

const PRESET_COLORS = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#0f172a",
];

const LAYOUT_STYLES = [
  "classic",
  "modern",
  "minimal",
  "elegant",
  "creative",
] as const;

type CertLayout = (typeof LAYOUT_STYLES)[number];

const CertificateCanvasScaler: React.FC<{
  children: React.ReactNode;
  innerRef?: React.RefObject<HTMLDivElement | null>;
}> = ({ children, innerRef }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const availableWidth = Math.max(240, entry.contentRect.width - 32);
        setScale(Math.min(availableWidth / 800, 1));
      }
    });
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      className="w-full bg-slate-100 dark:bg-slate-900/50 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex justify-center overflow-hidden"
    >
      <div
        style={{ width: `${800 * scale}px`, height: `${565 * scale}px` }}
        className="relative transition-all duration-200"
      >
        <div
          style={{
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            width: "800px",
            height: "565px",
          }}
          className="absolute top-0 left-0"
        >
          <div
            ref={innerRef}
            className="w-full h-full"
            style={{ backgroundColor: "#ffffff" }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MilestoneCertificateBuilder: React.FC<
  MilestoneCertificateBuilderProps
> = (props) => (
  <MilestoneCertificateBuilderInner
    key={`${props.targetKey || "default"}::${props.config?.updatedAt || ""}`}
    {...props}
  />
);

const MilestoneCertificateBuilderInner: React.FC<
  MilestoneCertificateBuilderProps
> = ({
  mode,
  organizationName,
  config,
  canEdit,
  onSaveConfig,
  recipientName,
  milestoneEligible,
  milestoneSummary,
  programOrClassLabel,
  defaultQualificationTitle,
  resolvedQualificationType,
  resolvedQualificationTitle,
  linkedMilestoneLabel,
  certificateIdSeed,
}) => {
  const certRef = useRef<HTMLDivElement>(null);

  const resolvedOrgName = (organizationName || "").trim() || "Organisation Name";
  const hasLinkedQualification = Boolean(
    resolvedQualificationType || (resolvedQualificationTitle || "").trim(),
  );
  const autoHeaderText = deriveCertificateHeaderText(
    resolvedQualificationType,
    mode === "basic"
      ? "Certificate of Completion"
      : "Official Degree & Qualification Certificate",
  );
  const autoQualificationTitle = deriveCertificateQualificationTitle(
    resolvedQualificationTitle,
    resolvedQualificationType,
    defaultQualificationTitle,
  );

  const [isEditing, setIsEditing] = useState(false);
  const [enabled, setEnabled] = useState<boolean>(config?.enabled ?? true);
  const [customText, setCustomText] = useState<string>(
    config?.customText || autoHeaderText,
  );
  const [gradeLevel, setGradeLevel] = useState<string>(
    config?.gradeLevel || "",
  );
  const [qualificationTitle, setQualificationTitle] = useState<string>(
    config?.qualificationTitle || autoQualificationTitle,
  );
  const [layout, setLayout] = useState<CertLayout>(
    (config?.layout as CertLayout) || "classic",
  );
  const [themeColor, setThemeColor] = useState<string>(
    config?.themeColor || "#4f46e5",
  );
  const [textColor] = useState<string>(config?.textColor || "#0f172a");
  const [signatureUrl, setSignatureUrl] = useState<string>(
    config?.signatureUrl || "",
  );
  const [authorizedSealUrl, setAuthorizedSealUrl] = useState<string>(
    config?.authorizedSealUrl || "",
  );
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<string>("");

  const effectiveCustomText = hasLinkedQualification ? autoHeaderText : customText;
  const effectiveQualificationTitle = hasLinkedQualification
    ? autoQualificationTitle
    : qualificationTitle || defaultQualificationTitle;
  const subtitleLabel = programOrClassLabel || linkedMilestoneLabel || "";

  const handleSave = async () => {
    setSaving(true);
    setFeedback("");
    try {
      await onSaveConfig({
        enabled,
        milestoneLabel: linkedMilestoneLabel,
        orgName: resolvedOrgName,
        gradeLevel: gradeLevel.trim() || undefined,
        customText: effectiveCustomText.trim(),
        qualificationTitle: effectiveQualificationTitle.trim(),
        layout,
        themeColor,
        textColor,
        signatureUrl,
        authorizedSealUrl,
        updatedAt: new Date().toISOString(),
      });
      setIsEditing(false);
      setFeedback("Saved successfully!");
      setTimeout(() => setFeedback(""), 3000);
    } catch (err) {
      console.error(err);
      setFeedback("Could not save certificate template.");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!certRef.current) return;
    setDownloading(true);
    setFeedback("");
    try {
      const imgData = await htmlToImage.toPng(certRef.current, {
        pixelRatio: 2,
        backgroundColor: "#ffffff",
      });
      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "px",
        format: [800, 565],
      });
      pdf.addImage(imgData, "PNG", 0, 0, 800, 565);
      const safeFile = `${(recipientName || "Student").replace(/\s+/g, "_")}_${(effectiveQualificationTitle || "Milestone_Certificate").replace(/\s+/g, "_")}.pdf`;
      pdf.save(safeFile);
      setFeedback("Certificate PDF downloaded.");
      setTimeout(() => setFeedback(""), 3000);
    } catch (err) {
      console.error("Failed to generate milestone certificate PDF:", err);
      setFeedback("Could not generate PDF. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  const studentName = recipientName || "[Student Name]";
  const certId = `CERT-${mode === "basic" ? "BE" : "HE"}-${certificateIdSeed
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 8)
    .toUpperCase()}`;
  const dateIssued = milestoneEligible
    ? new Date().toLocaleDateString()
    : "[Date of Issue]";

  // Exact Vocational Education Certificate Design & Layout renderer
  const renderCertificatePreview = () => {
    const primaryColor = themeColor;
    const fontColor = textColor;

    let containerClasses: string;
    let content: React.ReactNode;

    if (layout === "classic") {
      containerClasses =
        "w-full h-full border-[12px] border-double p-8 flex flex-col relative transition-all duration-300";
      content = (
        <>
          <div
            style={{
              backgroundColor: "#ffffff",
              height: "100%",
              width: "100%",
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: 0,
            }}
          />

          <div
            className="text-center flex-1 flex flex-col justify-center relative z-10"
            style={{ color: fontColor }}
          >
            <div
              className="text-sm uppercase tracking-widest font-bold mb-6"
              style={{ color: primaryColor }}
            >
              {resolvedOrgName}
            </div>

            <div className="text-4xl sm:text-5xl font-serif mb-8">
              {effectiveCustomText}
            </div>

            <div className="text-sm opacity-70 mb-2">This certifies that</div>
            <div
              className="text-2xl font-bold mb-6 italic"
              style={{ color: primaryColor }}
            >
              {studentName}
            </div>

            <div className="text-sm opacity-70 mb-2">
              has successfully completed
            </div>
            <div className="text-xl font-bold mb-2">
              {effectiveQualificationTitle || "Certificate of Excellence"}
            </div>
            {subtitleLabel && (
              <div className="text-md font-semibold opacity-80 mb-2">
                in {subtitleLabel}
              </div>
            )}
            {gradeLevel && (
              <div className="text-md opacity-80 mb-8">
                Grade Level: {gradeLevel}
              </div>
            )}
          </div>

          <div
            className="flex justify-between items-end border-t pt-6 mt-8 relative z-10"
            style={{ borderColor: `${primaryColor}40` }}
          >
            <div className="w-1/3 text-left">
              {authorizedSealUrl ? (
                <div className="inline-block text-center">
                  <img
                    src={authorizedSealUrl}
                    alt="Seal"
                    className="h-16 object-contain mb-2"
                  />
                  <div
                    className="text-[10px] uppercase tracking-wider font-bold"
                    style={{ color: fontColor }}
                  >
                    Official Seal
                  </div>
                </div>
              ) : (
                <div style={{ color: fontColor }}>
                  <div className="text-xs opacity-60 font-mono mb-1">
                    ID: {certId}
                  </div>
                  <div className="text-xs opacity-60 font-mono">
                    Date: {dateIssued}
                  </div>
                </div>
              )}
            </div>

            {authorizedSealUrl && (
              <div className="w-1/3 text-center pb-1" style={{ color: fontColor }}>
                <div className="text-xs opacity-60 font-mono mb-1">
                  ID: {certId}
                </div>
                <div className="text-xs opacity-60 font-mono">
                  Date: {dateIssued}
                </div>
              </div>
            )}

            <div className="w-1/3 text-right flex flex-col items-end">
              {signatureUrl ? (
                <div className="text-center">
                  <img
                    src={signatureUrl}
                    alt="Signature"
                    className="h-12 object-contain mb-2"
                  />
                  <div
                    className="text-xs uppercase tracking-wider font-bold border-t pt-1"
                    style={{ color: fontColor, borderColor: `${primaryColor}40` }}
                  >
                    Authorised Signature
                  </div>
                </div>
              ) : (
                <div className="text-center">
                  <div
                    className="h-12 mb-2 border-b w-32 mx-auto"
                    style={{ borderColor: `${primaryColor}40` }}
                  />
                  <div
                    className="text-xs uppercase tracking-wider font-bold"
                    style={{ color: fontColor }}
                  >
                    Authorised Signature
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      );
    } else if (layout === "modern") {
      containerClasses =
        "w-full h-full p-8 flex flex-col relative overflow-hidden rounded-2xl transition-all duration-300";
      content = (
        <>
          <div
            style={{
              backgroundColor: "#ffffff",
              height: "100%",
              width: "100%",
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: 0,
            }}
          />
          <div
            className="absolute top-0 left-0 w-32 h-full opacity-10 z-0"
            style={{ backgroundColor: primaryColor }}
          />
          <div
            className="absolute -top-24 -right-24 w-64 h-64 rounded-full opacity-10 z-0"
            style={{ backgroundColor: primaryColor }}
          />

          <div
            className="relative z-10 flex flex-col h-full pl-8"
            style={{ color: fontColor }}
          >
            <div className="flex items-center space-x-4 mb-12">
              <div
                className="w-12 h-1 bg-current"
                style={{ color: primaryColor }}
              />
              <div
                className="text-sm uppercase tracking-widest font-bold"
                style={{ color: primaryColor }}
              >
                {resolvedOrgName}
              </div>
            </div>

            <div
              className="text-5xl font-black tracking-tight mb-8"
              style={{ color: primaryColor }}
            >
              {effectiveCustomText}
            </div>

            <div className="flex-1">
              <div className="text-sm uppercase tracking-wider font-bold opacity-60 mb-1">
                Presented to
              </div>
              <div className="text-3xl font-bold mb-8">{studentName}</div>

              <div className="text-sm uppercase tracking-wider font-bold opacity-60 mb-1">
                For successfully completing
              </div>
              <div className="text-xl font-bold mb-1">
                {effectiveQualificationTitle || "Certificate of Excellence"}
              </div>
              {subtitleLabel && (
                <div className="text-lg opacity-80 mb-6">{subtitleLabel}</div>
              )}

              {gradeLevel && (
                <div
                  className="inline-block px-4 py-1 rounded-full text-sm font-semibold mb-8"
                  style={{
                    backgroundColor: `${primaryColor}15`,
                    color: primaryColor,
                  }}
                >
                  Grade: {gradeLevel}
                </div>
              )}
            </div>

            <div className="flex justify-between items-end mt-8 z-10">
              <div className="flex gap-4 items-end">
                {authorizedSealUrl && (
                  <div className="text-center">
                    <img
                      src={authorizedSealUrl}
                      alt="Seal"
                      className="h-16 object-contain mb-2 mx-auto"
                    />
                    <div className="text-[10px] uppercase tracking-wider font-bold opacity-60">
                      Official Seal
                    </div>
                  </div>
                )}
                <div
                  className="text-left p-4 rounded-xl border"
                  style={{
                    color: fontColor,
                    backgroundColor: "#f8fafc",
                    borderColor: "#f1f5f9",
                  }}
                >
                  <div className="text-xs opacity-60 font-mono mb-1">
                    CERT_ID // {certId}
                  </div>
                  <div className="text-xs opacity-60 font-mono">
                    ISSUED // {dateIssued}
                  </div>
                </div>
              </div>

              {signatureUrl ? (
                <div className="text-right">
                  <img
                    src={signatureUrl}
                    alt="Signature"
                    className="h-12 object-contain ml-auto mb-2"
                  />
                  <div className="text-xs uppercase tracking-wider font-bold opacity-60">
                    Authorised Signature
                  </div>
                </div>
              ) : (
                <div className="text-right">
                  <div
                    className="h-12 mb-2 border-b w-32 ml-auto"
                    style={{ borderColor: `${primaryColor}40` }}
                  />
                  <div className="text-xs uppercase tracking-wider font-bold opacity-60">
                    Authorised Signature
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      );
    } else if (layout === "elegant") {
      containerClasses =
        "w-full h-full p-6 flex flex-col relative transition-all duration-300";
      content = (
        <div
          className="w-full h-full border-[6px] p-2 flex flex-col relative"
          style={{ borderColor: primaryColor, backgroundColor: "#fdfbf7" }}
        >
          <div
            className="w-full h-full border border-opacity-50 p-8 flex flex-col relative"
            style={{ borderColor: primaryColor }}
          >
            <div
              className="text-center flex-1 flex flex-col justify-center relative z-10"
              style={{ color: fontColor }}
            >
              <div
                className="text-sm uppercase tracking-[0.3em] font-semibold mb-6"
                style={{ color: primaryColor }}
              >
                {resolvedOrgName}
              </div>

              <div className="text-5xl font-serif mb-8 tracking-wider">
                {effectiveCustomText}
              </div>

              <div className="text-sm opacity-80 mb-4 uppercase tracking-widest">
                Proudly presented to
              </div>
              <div
                className="text-4xl mb-6 italic"
                style={{ color: primaryColor, fontFamily: "serif" }}
              >
                {studentName}
              </div>

              <div className="text-sm opacity-80 mb-4 uppercase tracking-widest">
                In recognition of outstanding achievement in
              </div>
              <div className="text-2xl font-serif mb-2">
                {effectiveQualificationTitle || "Certificate of Excellence"}
              </div>
              {subtitleLabel && (
                <div className="text-lg font-medium opacity-90 mb-2">
                  {subtitleLabel}
                </div>
              )}
              {gradeLevel && (
                <div className="text-md opacity-80 mb-8 italic">
                  Grade Level: {gradeLevel}
                </div>
              )}
            </div>

            <div className="flex justify-between items-end mt-8 relative z-10">
              <div className="w-1/3 text-left">
                {authorizedSealUrl ? (
                  <div className="inline-block text-center">
                    <img
                      src={authorizedSealUrl}
                      alt="Seal"
                      className="h-16 object-contain mb-2"
                    />
                    <div
                      className="text-[10px] uppercase tracking-widest font-bold"
                      style={{ color: fontColor }}
                    >
                      Official Seal
                    </div>
                  </div>
                ) : (
                  <div style={{ color: fontColor }}>
                    <div className="text-xs opacity-60 font-mono mb-1">
                      No: {certId}
                    </div>
                    <div className="text-xs opacity-60 font-mono">
                      Date: {dateIssued}
                    </div>
                  </div>
                )}
              </div>

              {authorizedSealUrl && (
                <div className="w-1/3 text-center pb-2" style={{ color: fontColor }}>
                  <div className="text-xs opacity-60 font-mono mb-1">
                    No: {certId}
                  </div>
                  <div className="text-xs opacity-60 font-mono">
                    Date: {dateIssued}
                  </div>
                </div>
              )}

              <div className="w-1/3 flex flex-col items-end">
                {signatureUrl ? (
                  <div className="text-center">
                    <img
                      src={signatureUrl}
                      alt="Signature"
                      className="h-14 object-contain mb-2"
                    />
                    <div
                      className="text-xs uppercase tracking-widest font-bold border-t pt-2"
                      style={{
                        color: fontColor,
                        borderColor: `${primaryColor}40`,
                      }}
                    >
                      Authorised Signature
                    </div>
                  </div>
                ) : (
                  <div className="text-center">
                    <div
                      className="h-14 mb-2 border-b w-40 mx-auto"
                      style={{ borderColor: `${primaryColor}40` }}
                    />
                    <div
                      className="text-xs uppercase tracking-widest font-bold"
                      style={{ color: fontColor }}
                    >
                      Authorised Signature
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    } else if (layout === "creative") {
      containerClasses =
        "w-full h-full p-0 flex relative overflow-hidden transition-all duration-300";
      content = (
        <>
          <div
            style={{
              backgroundColor: "#0f172a",
              height: "100%",
              width: "100%",
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: 0,
            }}
          />
          <div
            className="w-1/3 h-full p-8 flex flex-col justify-between relative z-10"
            style={{ backgroundColor: primaryColor, color: "#ffffff" }}
          >
            <div>
              <div className="text-xs uppercase tracking-widest font-bold opacity-80 mb-2">
                Issued By
              </div>
              <div className="text-lg font-bold leading-tight">
                {resolvedOrgName}
              </div>
            </div>

            {authorizedSealUrl && (
              <div className="my-auto mx-auto text-center">
                <img
                  src={authorizedSealUrl}
                  alt="Seal"
                  className="w-24 h-24 object-contain mx-auto mb-2"
                />
                <div className="text-xs uppercase tracking-wider font-bold opacity-80">
                  Official Seal
                </div>
              </div>
            )}

            <div>
              <div className="text-xs opacity-80 font-mono mb-1">
                ID: {certId}
              </div>
              <div className="text-xs opacity-80 font-mono">
                Date: {dateIssued}
              </div>
            </div>
          </div>

          <div
            className="w-2/3 h-full p-12 flex flex-col justify-center relative z-10"
            style={{ color: fontColor, backgroundColor: "#ffffff" }}
          >
            <div
              className="text-sm font-bold uppercase tracking-wider mb-2"
              style={{ color: primaryColor }}
            >
              Certificate
            </div>
            <div
              className="text-5xl font-black tracking-tighter mb-8 leading-none"
              style={{ color: fontColor }}
            >
              {effectiveCustomText}
            </div>

            <div className="text-sm opacity-60 mb-1 uppercase tracking-wider font-bold">
              Awarded To
            </div>
            <div className="text-3xl font-bold mb-8">{studentName}</div>

            <div className="text-sm opacity-60 mb-1 uppercase tracking-wider font-bold">
              For Completing
            </div>
            <div className="text-xl font-bold mb-1">
              {effectiveQualificationTitle || "Certificate of Excellence"}
            </div>
            {subtitleLabel && (
              <div className="text-lg opacity-80 mb-6">{subtitleLabel}</div>
            )}

            {gradeLevel && (
              <div className="text-sm font-bold mb-8">
                <span className="opacity-60 uppercase tracking-wider">
                  Grade //
                </span>{" "}
                {gradeLevel}
              </div>
            )}

            {signatureUrl ? (
              <div className="mt-auto">
                <img
                  src={signatureUrl}
                  alt="Signature"
                  className="h-12 object-contain mb-2"
                />
                <div className="text-xs uppercase tracking-wider font-bold opacity-60">
                  Director Signature
                </div>
              </div>
            ) : (
              <div className="mt-auto">
                <div
                  className="h-12 mb-2 border-b w-32"
                  style={{ borderColor: `${primaryColor}40` }}
                />
                <div className="text-xs uppercase tracking-wider font-bold opacity-60">
                  Director Signature
                </div>
              </div>
            )}
          </div>
        </>
      );
    } else {
      containerClasses =
        "w-full h-full border p-12 flex flex-col items-center justify-center relative transition-all duration-300";
      content = (
        <>
          <div
            style={{
              backgroundColor: "#fafafa",
              height: "100%",
              width: "100%",
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: 0,
            }}
          />

          <div className="text-center w-full z-10" style={{ color: fontColor }}>
            <div className="text-xs uppercase tracking-widest font-medium opacity-60 mb-12">
              {resolvedOrgName}
            </div>

            <div className="text-sm opacity-50 mb-4 italic">
              is proud to present this
            </div>
            <div
              className="text-3xl sm:text-4xl font-light tracking-wide mb-12"
              style={{ color: primaryColor }}
            >
              {effectiveCustomText}
            </div>

            <div className="text-sm opacity-50 mb-2">to</div>
            <div
              className="text-3xl font-medium mb-12 border-b pb-4 px-12 inline-block"
              style={{ borderColor: `${primaryColor}30` }}
            >
              {studentName}
            </div>

            <div className="text-sm opacity-50 mb-2">
              in recognition of completing
            </div>
            <div className="text-lg font-medium mb-1">
              {effectiveQualificationTitle || "Certificate of Excellence"}
            </div>
            {subtitleLabel && (
              <div className="text-md opacity-70 mb-2">{subtitleLabel}</div>
            )}
            {gradeLevel && (
              <div
                className="text-sm font-medium mt-4 px-3 py-1 border rounded"
                style={{
                  borderColor: `${primaryColor}20`,
                  color: primaryColor,
                  display: "inline-block",
                }}
              >
                {gradeLevel}
              </div>
            )}
          </div>

          <div className="absolute bottom-12 left-12 right-12 flex justify-between items-end z-10">
            <div className="flex gap-6 items-end">
              {authorizedSealUrl && (
                <div className="text-center">
                  <img
                    src={authorizedSealUrl}
                    alt="Seal"
                    className="h-12 object-contain mb-1 mx-auto"
                  />
                  <div
                    className="text-[10px] uppercase tracking-wider font-bold opacity-60"
                    style={{ color: fontColor }}
                  >
                    Official Seal
                  </div>
                </div>
              )}
              <div
                className="text-left text-xs opacity-40 pb-1"
                style={{ color: fontColor }}
              >
                <div>ID: {certId}</div>
                <div>Date: {dateIssued}</div>
              </div>
            </div>

            {signatureUrl && (
              <div className="text-right">
                <img
                  src={signatureUrl}
                  alt="Signature"
                  className="h-10 object-contain ml-auto opacity-80 mb-1"
                />
                <div
                  className="text-[10px] uppercase tracking-wider font-bold opacity-60"
                  style={{ color: fontColor }}
                >
                  Authorised Signature
                </div>
              </div>
            )}
          </div>
        </>
      );
    }

    return (
      <div
        className={containerClasses}
        style={
          layout === "classic"
            ? { borderColor: `${primaryColor}50` }
            : layout === "minimal"
              ? { borderColor: "#e2e8f0" }
              : {}
        }
      >
        {content}
      </div>
    );
  };

  return (
    <div className="bg-white dark:bg-[#0f2231] border border-slate-200 dark:border-[#1e3a52] rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white font-heading flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-500" />
            <span>
              {mode === "basic"
                ? "Milestone Certificate Builder (Report Cards)"
                : "Degree & Milestone Certificate Builder (Higher Ed Portal)"}
            </span>
          </h3>
          {linkedMilestoneLabel && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Active Milestone: <strong className="text-slate-700 dark:text-slate-200">{linkedMilestoneLabel}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && !isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-lg text-xs sm:text-sm font-medium transition inline-flex items-center shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <Settings className="w-4 h-4 mr-2" /> Edit Design
            </button>
          )}
          {(milestoneEligible || canEdit) && enabled && !isEditing && (
            <button
              type="button"
              disabled={downloading || (!milestoneEligible && !canEdit)}
              onClick={() => void handleDownloadPdf()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? "Generating PDF..." : "Download Certificate PDF"}</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Milestone Eligibility Banner */}
      <div
        className={`p-4 rounded-xl border text-xs flex items-start gap-3 ${
          milestoneEligible
            ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
            : "bg-slate-50 dark:bg-[#0a1824] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
        }`}
      >
        {milestoneEligible ? (
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <Lock className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
        )}
        <div className="space-y-0.5">
          {linkedMilestoneLabel && (
            <p className="font-bold text-slate-900 dark:text-white">
              {linkedMilestoneLabel}
            </p>
          )}
          <p>{milestoneSummary}</p>
        </div>
      </div>

      {/* Builder Editing View (Matches Vocational CourseCertificate Design & Layout exactly) */}
      {canEdit && isEditing ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
          <div className="xl:col-span-5 space-y-6">
            <label className="flex items-center space-x-3 bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer shadow-sm hover:border-indigo-500 transition-colors">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-5 h-5 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 bg-slate-50 dark:bg-slate-900"
              />
              <span className="text-slate-900 dark:text-white font-medium text-sm">
                Enable Milestone Certificate Issuance
              </span>
            </label>

            {enabled && (
              <>
                <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
                  <div className="flex items-center text-sm font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wider">
                    <Type className="w-4 h-4 mr-2 text-slate-400" /> Content
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
                        Organisation Name
                      </label>
                      <span className="text-[10px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold px-2 py-0.5 rounded-full">
                        Auto-populated
                      </span>
                    </div>
                    <input
                      type="text"
                      value={resolvedOrgName}
                      readOnly
                      className="w-full bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white font-semibold cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
                        Certificate Header Text
                      </label>
                      {hasLinkedQualification && (
                        <span className="text-[10px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold px-2 py-0.5 rounded-full">
                          Auto-populated
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={effectiveCustomText}
                      readOnly={hasLinkedQualification}
                      onChange={(e) => setCustomText(e.target.value)}
                      className={`w-full border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 ${
                        hasLinkedQualification
                          ? "bg-slate-100 dark:bg-slate-900/60 font-semibold cursor-not-allowed"
                          : "bg-slate-50 dark:bg-slate-900"
                      }`}
                    />
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
                        Certificate Qualification Title
                      </label>
                      {hasLinkedQualification && (
                        <span className="text-[10px] bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-semibold px-2 py-0.5 rounded-full">
                          Auto-populated
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={effectiveQualificationTitle}
                      readOnly={hasLinkedQualification}
                      onChange={(e) => setQualificationTitle(e.target.value)}
                      placeholder={defaultQualificationTitle}
                      className={`w-full border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 ${
                        hasLinkedQualification
                          ? "bg-slate-100 dark:bg-slate-900/60 font-semibold cursor-not-allowed"
                          : "bg-slate-50 dark:bg-slate-900"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Grade Level (Optional)
                    </label>
                    <input
                      type="text"
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2.5 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {/* Exact Vocational Design & Layout Card */}
                <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
                  <div className="flex items-center text-sm font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wider">
                    <Layout className="w-4 h-4 mr-2 text-slate-400" /> Design &amp; Layout
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">
                      Layout Style
                    </label>
                    <div className="flex flex-wrap gap-3">
                      {LAYOUT_STYLES.map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => setLayout(l)}
                          className={`py-2 px-3 border rounded-lg text-sm font-medium capitalize transition flex-1 min-w-[80px] text-center cursor-pointer ${
                            layout === l
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                              : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700"
                          }`}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">
                      Theme Colour
                    </label>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {PRESET_COLORS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setThemeColor(color)}
                          className={`w-8 h-8 rounded-full border-2 cursor-pointer ${
                            themeColor === color
                              ? "border-slate-900 dark:border-white scale-110"
                              : "border-transparent"
                          } transition`}
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                    <input
                      type="color"
                      value={themeColor}
                      onChange={(e) => setThemeColor(e.target.value)}
                      className="w-full h-10 rounded cursor-pointer"
                    />
                  </div>
                </div>

                {/* Exact Vocational Media Card */}
                <div className="bg-white dark:bg-slate-800 p-5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
                  <div className="flex items-center text-sm font-bold text-slate-900 dark:text-white mb-2 uppercase tracking-wider">
                    <Palette className="w-4 h-4 mr-2 text-slate-400" /> Media
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">
                        Signature
                      </label>
                      <div className="text-[10px] text-amber-600 dark:text-amber-400 mb-2 font-medium bg-amber-50 dark:bg-amber-900/20 p-2 rounded border border-amber-200 dark:border-amber-900/50">
                        * Please upload an image with a transparent background for best results
                      </div>
                      <FileUpload
                        label="Upload Signature"
                        accept="image/*"
                        onUpload={(url) => setSignatureUrl(url)}
                      />
                      {signatureUrl && (
                        <img
                          src={signatureUrl}
                          alt="Signature"
                          className="h-12 mt-2 object-contain bg-white rounded p-1 border border-slate-200"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">
                        Official Seal
                      </label>
                      <div className="text-[10px] text-amber-600 dark:text-amber-400 mb-2 font-medium bg-amber-50 dark:bg-amber-900/20 p-2 rounded border border-amber-200 dark:border-amber-900/50">
                        * Please upload an image with a transparent background for best results
                      </div>
                      <FileUpload
                        label="Upload Seal"
                        accept="image/*"
                        onUpload={(url) => setAuthorizedSealUrl(url)}
                      />
                      {authorizedSealUrl && (
                        <img
                          src={authorizedSealUrl}
                          alt="Seal"
                          className="h-12 mt-2 object-contain bg-white rounded p-1 border border-slate-200"
                        />
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="flex space-x-3 pt-4 sticky bottom-4 z-20">
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold transition shadow-lg shadow-indigo-500/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {saving ? "Saving..." : "Save Design"}
              </button>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={saving}
                className="px-6 py-3 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-xl font-bold transition border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>

          {enabled && (
            <div className="xl:col-span-7">
              <div className="sticky top-6">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Live Preview
                  </h3>
                  <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 px-3 py-1 rounded-full capitalize">
                    {layout} layout
                  </div>
                </div>
                <CertificateCanvasScaler innerRef={certRef}>
                  {renderCertificatePreview()}
                </CertificateCanvasScaler>
              </div>
            </div>
          )}
        </div>
      ) : !enabled && !canEdit ? (
        <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
          Milestone certificates have not been enabled by your organisation yet.
        </div>
      ) : !milestoneEligible && !canEdit ? (
        <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
          <Lock className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Milestone Certificate Locked
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {milestoneSummary}
          </p>
        </div>
      ) : (
        <CertificateCanvasScaler innerRef={certRef}>
          {renderCertificatePreview()}
        </CertificateCanvasScaler>
      )}
    </div>
  );
};
