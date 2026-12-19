import React, { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  X,
  Keyboard,
  RefreshCw,
} from "lucide-react";
import {
  parseMemberIdQrPayload,
  type ParsedMemberScan,
} from "../../lib/memberIdQr";

export interface QrScanOutcome {
  success: boolean;
  personName?: string;
  actionLabel?: string;
  message: string;
}

interface QrIdScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  onScanPerson: (parsed: ParsedMemberScan) => Promise<QrScanOutcome> | QrScanOutcome;
}

export const QrIdScannerModal: React.FC<QrIdScannerModalProps> = ({
  isOpen,
  onClose,
  title = "QR ID Card Scanner",
  subtitle = "Point the camera at a student or instructor's Backpack QR ID card for automatic clock-in / check-in.",
  onScanPerson,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ raw: string; at: number }>({ raw: "", at: 0 });
  const processingRef = useRef<boolean>(false);

  const [cameraState, setCameraState] = useState<
    "starting" | "active" | "unavailable"
  >("starting");
  const [cameraError, setCameraError] = useState<string>("");
  const [manualInput, setManualInput] = useState("");
  const [latestOutcome, setLatestOutcome] = useState<QrScanOutcome | null>(null);
  const [recentScans, setRecentScans] = useState<
    Array<QrScanOutcome & { id: string; time: string }>
  >([]);
  const [cameraRestartNonce, setCameraRestartNonce] = useState(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const handleDecodedRaw = useCallback(
    async (raw: string) => {
      const now = Date.now();
      // Debounce identical QR code scans within 2.5s to prevent rapid double-toggles
      if (
        raw === lastScanRef.current.raw &&
        now - lastScanRef.current.at < 2500
      ) {
        return;
      }
      if (processingRef.current) return;
      const parsed = parseMemberIdQrPayload(raw);
      if (!parsed) {
        setLatestOutcome({
          success: false,
          message: "Unrecognized QR code. Please scan a Backpack ID card.",
        });
        return;
      }
      lastScanRef.current = { raw, at: now };
      processingRef.current = true;
      try {
        const outcome = await onScanPerson(parsed);
        setLatestOutcome(outcome);
        setRecentScans((prev) => [
          {
            ...outcome,
            id: `${Date.now()}_${Math.random()}`,
            time: new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
          },
          ...prev.slice(0, 7),
        ]);
      } catch (err) {
        setLatestOutcome({
          success: false,
          message:
            err instanceof Error
              ? err.message
              : "Could not process scanned ID card.",
        });
      } finally {
        processingRef.current = false;
      }
    },
    [onScanPerson],
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setCameraState("starting");
      setCameraError("");

      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraState("unavailable");
          setCameraError(
            "Camera access is unavailable in this browser. Use a device with a live camera or enter the Member ID code below.",
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute("playsinline", "true");
          await videoRef.current.play();
        }
        setCameraState("active");

        const scanFrame = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (
            video &&
            canvas &&
            video.readyState === video.HAVE_ENOUGH_DATA &&
            video.videoWidth > 0 &&
            video.videoHeight > 0
          ) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: "dontInvert",
              });
              if (decoded?.data) {
                void handleDecodedRaw(decoded.data);
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraState("unavailable");
          setCameraError(
            "Camera permission was blocked or no camera was detected. Allow live camera access to scan physical/live QR ID cards, or type the Member ID below.",
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, cameraRestartNonce, handleDecodedRaw, stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    lastScanRef.current = { raw: "", at: 0 };
    await handleDecodedRaw(manualInput.trim());
    setManualInput("");
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-xl w-full shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0078d4]/10 text-[#0078d4] dark:text-[#04a4ec] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-heading truncate">
                {title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Live Camera Viewport */}
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[16/10] flex items-center justify-center">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`w-full h-full object-cover ${
                cameraState === "active" ? "block" : "hidden"
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraState === "active" && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-48 rounded-2xl border-2 border-[#04a4ec] shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]" />
                <span className="absolute bottom-3 px-3 py-1 rounded-full bg-slate-900/80 text-white text-[11px] font-bold flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#04a4ec]" />
                  <span>Align Backpack QR ID Card inside frame</span>
                </span>
              </div>
            )}

            {cameraState === "starting" && (
              <div className="text-center text-slate-300 space-y-2 p-6">
                <Camera className="w-8 h-8 mx-auto text-[#04a4ec] animate-pulse" />
                <p className="text-xs font-semibold">Starting camera scanner...</p>
              </div>
            )}

            {cameraState === "unavailable" && (
              <div className="text-center text-slate-300 space-y-3 p-6 max-w-sm">
                <Camera className="w-8 h-8 mx-auto text-slate-500" />
                <p className="text-xs leading-relaxed text-slate-300">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => setCameraRestartNonce((n) => n + 1)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Camera</span>
                </button>
              </div>
            )}
          </div>

          {/* Latest Scan Feedback */}
          {latestOutcome && (
            <div
              className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                latestOutcome.success
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200"
                  : "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200"
              }`}
            >
              {latestOutcome.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                {latestOutcome.personName && (
                  <p className="font-extrabold">
                    {latestOutcome.personName}
                    {latestOutcome.actionLabel
                      ? ` · ${latestOutcome.actionLabel}`
                      : ""}
                  </p>
                )}
                <p>{latestOutcome.message}</p>
              </div>
            </div>
          )}

          {/* Live Scanner Note + Manual ID Fallback */}
          <form
            onSubmit={handleManualSubmit}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Keyboard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Or enter verified Member ID code (BP-STU-...)"
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0078d4]/40"
              />
            </div>
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="px-3.5 py-2 rounded-xl bg-[#0078d4] hover:bg-[#006cbd] disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              Check In
            </button>
          </form>

          {/* Recent Scans Feed */}
          {recentScans.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Recent Automatic Scans
              </p>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {recentScans.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70"
                  >
                    <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                      {item.personName || item.message}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.actionLabel && (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.success
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {item.actionLabel}
                        </span>
                      )}
                      <span className="text-[10px] font-mono text-slate-400">
                        {item.time}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
