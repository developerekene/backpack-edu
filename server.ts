import express from "express";
import cors from "cors";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { createServer as createViteServer } from "vite";
import { RoomServiceClient } from "livekit-server-sdk";
import {
  buildRobotsTxt,
  buildRouteHeadInjection,
  buildSitemapXml,
  renderPublicSsrHtml,
} from "./src/lib/publicSeoAndAdsense";
import {
  attachOptionalAuth,
  requireAuth,
  requireSuperAdmin,
  createRateLimiter,
  verifyPaystackWebhookSignature,
  securityHeadersMiddleware,
  isAllowedCorsOrigin,
  type AuthenticatedRequest,
} from "./server/security";
import { ByteBoundedLruCache, AsyncSemaphore } from "./server/resourceGuard";
import {
  deleteFirebaseAuthUsers,
  sanitizeAuthEmail,
  sanitizeAuthUid,
} from "./server/firebaseAdminAuth";

const INSTANCE_ID = `bp_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;

const execFileAsync = promisify(execFile);

const loadLocalEnvFile = (): void => {
  try {
    const envPath = path.join(process.cwd(), ".env");
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    /* ignore .env read errors */
  }
};
loadLocalEnvFile();

const decodeBasicHtmlEntities = (input: string): string =>
  input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(securityHeadersMiddleware);
app.use((_req, res, next) => {
  res.setHeader("X-Architecture-Signature", "Droid-Tech/@droid-tech (29-releases)");
  next();
});
app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedCorsOrigin(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Accept", "X-Requested-With", "X-Paystack-Mode", "X-Environment-Mode", "X-Context-Mode"],
  credentials: true,
}));
app.use(
  express.json({
    limit: "6mb",
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use("/api", attachOptionalAuth);

// Tiered rate limiters
const apiGeneralLimiter = createRateLimiter({ name: "api-gen", limit: 240, authenticatedLimit: 600, windowSec: 60 });
const apiLiveCallLimiter = createRateLimiter({ name: "api-live", limit: 1800, authenticatedLimit: 1800, windowSec: 60 });
const apiFinancialLimiter = createRateLimiter({ name: "api-fin", limit: 30, authenticatedLimit: 60, windowSec: 60 });
const apiHeavyComputeLimiter = createRateLimiter({ name: "api-cpu", limit: 25, authenticatedLimit: 60, windowSec: 60 });
const apiPublicWriteLimiter = createRateLimiter({ name: "api-pub-w", limit: 20, authenticatedLimit: 60, windowSec: 60 });

const LIVE_CALL_HIGH_CONCURRENCY_PATHS = new Set([
  "/livekit/token",
  "/webrtc/room-status",
  "/webrtc/waiting-room",
  "/webrtc/waiting-room/request",
  "/webrtc/waiting-room/admit",
  "/webrtc/waiting-room/reject",
  "/webrtc/heartbeat",
  "/webrtc/moderators",
  "/webrtc/chat",
  "/webrtc/transcript",
]);

app.use("/api", (req, res, next) => {
  // Never rate-limit Paystack webhooks, health probes, or SSE event streams
  if (
    req.path === "/health" ||
    req.path === "/health/ready" ||
    req.path === "/paystack/webhook" ||
    req.path === "/webrtc/events"
  ) {
    return next();
  }
  if (LIVE_CALL_HIGH_CONCURRENCY_PATHS.has(req.path)) {
    return apiLiveCallLimiter(req, res, next);
  }
  return apiGeneralLimiter(req, res, next);
});
app.use(["/api/webrtc/transcribe", "/api/tts", "/api/tts/clone", "/api/translate", "/api/translate/batch"], apiHeavyComputeLimiter);
app.use(["/api/paystack/subaccount", "/api/subaccount", "/api/paystack/payroll", "/api/paystack/create-split-group"], apiFinancialLimiter);
app.use(["/api/contact", "/api/reports", "/api/guardian/send-update"], apiPublicWriteLimiter);

// Google AdSense & AdMob verification ads.txt / app-ads.txt endpoints
app.get("/ads.txt", (_req, res) => {
  res.type("text/plain");
  res.send("google.com, pub-5528750606185925, DIRECT, f08c47fec0942fa0\n");
});

app.get("/app-ads.txt", (_req, res) => {
  res.type("text/plain");
  res.send("google.com, pub-5528750606185925, DIRECT, f08c47fec0942fa0\n");
});

// Android App Links (Digital Asset Links) verification for com.devekene.backpack
const ANDROID_DIGITAL_ASSET_LINKS = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "com.devekene.backpack",
      sha256_cert_fingerprints: [
        "7D:3B:F3:4E:8E:E6:BB:1D:E8:10:44:AD:F0:4D:36:D1:A8:D8:79:59:2C:5F:11:FE:E4:FE:A6:15:84:D1:99:51",
        "1C:86:D1:24:64:1E:B9:F7:42:AC:EF:44:94:92:B3:87:34:76:60:95:03:DD:51:95:0C:EE:E9:C4:35:B3:AF:82",
        "84:F7:4B:CB:67:46:25:A1:EE:80:1A:FB:8E:02:15:76:B4:53:C4:AC:29:D4:62:52:CF:0B:39:D9:06:BE:EE:1C",
      ],
    },
  },
];

app.get("/.well-known/assetlinks.json", (_req, res) => {
  res
    .status(200)
    .set({
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    })
    .send(JSON.stringify(ANDROID_DIGITAL_ASSET_LINKS, null, 2) + "\n");
});

function resolveSiteOrigin(req: express.Request): string {
  const configured = (process.env.APP_URL || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https")
    .split(",")[0]
    .trim();
  const host = String(req.headers["x-forwarded-host"] || req.get("host") || "backpack-edu.com")
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

app.get("/robots.txt", (req, res) => {
  res.type("text/plain");
  res.send(buildRobotsTxt(resolveSiteOrigin(req)));
});

app.get("/sitemap.xml", (req, res) => {
  res.type("application/xml");
  res.send(buildSitemapXml(resolveSiteOrigin(req)));
});

const KEYSAFE_PROXY_BASE = "https://keysafe-ntia.onrender.com";

function getKeySafeHeaders(mode = "live"): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Paystack-Mode": mode,
    "X-Environment-Mode": mode,
    "X-Context-Mode": mode,
  };
}

// Supported Paystack Countries
const PAYSTACK_SUPPORTED_COUNTRIES = [
  { id: "nigeria", name: "Nigeria", code: "NG", currency: "NGN" },
  { id: "ghana", name: "Ghana", code: "GH", currency: "GHS" },
  { id: "kenya", name: "Kenya", code: "KE", currency: "KES" },
  { id: "south africa", name: "South Africa", code: "ZA", currency: "ZAR" },
  { id: "cote d'ivoire", name: "Côte d'Ivoire", code: "CI", currency: "XOF" },
  { id: "egypt", name: "Egypt", code: "EG", currency: "EGP" },
  { id: "rwanda", name: "Rwanda", code: "RW", currency: "RWF" },
];

interface PaystackBankRecord {
  id?: number | string;
  name: string;
  code: string;
  country?: string;
  country_code?: string;
  country_id?: string;
  currency?: string;
  type?: string;
  active?: boolean;
}

let cachedPaystackBanks: PaystackBankRecord[] = [];
let lastBankCacheTimestamp = 0;
const BANK_CACHE_TTL = 3600 * 1000; // 1 hour cache

async function fetchAllPaystackBanks(forceRefresh = false): Promise<PaystackBankRecord[]> {
  const now = Date.now();
  if (!forceRefresh && cachedPaystackBanks.length > 0 && now - lastBankCacheTimestamp < BANK_CACHE_TTL) {
    return cachedPaystackBanks;
  }

  console.log("[Paystack Banks] Fetching all banks across all supported countries directly via KeySafe...");
  const countryFetchTasks = PAYSTACK_SUPPORTED_COUNTRIES.map(async (c) => {
    try {
      const res = await fetch(`${KEYSAFE_PROXY_BASE}/api/banks?country=${encodeURIComponent(c.id)}`, {
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json?.banks) ? json.banks : [];
        if (rows.length > 0) {
          return rows.map((b: PaystackBankRecord) => ({
            ...b,
            country: b.country || c.name,
            country_code: c.code,
            country_id: c.id,
            currency: b.currency || c.currency,
          }));
        }
      }
    } catch (err) {
      console.warn(`[Paystack Banks] Error fetching banks for ${c.name} via KeySafe:`, err);
    }
    return [];
  });

  const results = await Promise.all(countryFetchTasks);
  const combined = results.flat();

  if (combined.length > 0) {
    const seen = new Set<string>();
    const deduped: PaystackBankRecord[] = [];
    for (const b of combined) {
      const key = `${b.country_code || b.country}-${b.code}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(b);
      }
    }
    cachedPaystackBanks = deduped;
    lastBankCacheTimestamp = now;
    console.log(`[Paystack Banks] Successfully cached ${cachedPaystackBanks.length} banks via KeySafe.`);
    return cachedPaystackBanks;
  }

  return [];
}

// Initial async fetch on startup
fetchAllPaystackBanks().catch(() => {});

// --- 1. GET /api/paystack/banks and /api/banks ---
app.get(["/api/paystack/banks", "/api/banks"], async (req, res) => {
  const countryQuery = (req.query.country as string || "").trim().toLowerCase();
  try {
    const allBanks = await fetchAllPaystackBanks();
    if (allBanks.length === 0) {
      return res.status(502).json({
        success: false,
        message: "Unable to load banks from KeySafe gateway.",
        banks: [],
      });
    }
    if (countryQuery && countryQuery !== "all") {
      const filtered = allBanks.filter((b) => {
        const cName = String(b.country || "").toLowerCase();
        const cId = String(b.country_id || "").toLowerCase();
        const cCode = String(b.country_code || "").toLowerCase();
        return cName === countryQuery || cId === countryQuery || cCode === countryQuery;
      });
      return res.json({
        success: true,
        count: filtered.length,
        countries: PAYSTACK_SUPPORTED_COUNTRIES,
        banks: filtered,
      });
    }

    return res.json({
      success: true,
      count: allBanks.length,
      countries: PAYSTACK_SUPPORTED_COUNTRIES,
      banks: allBanks,
    });
  } catch (error) {
    console.warn("KeySafe bank fetch error:", error);
    return res.status(502).json({ success: false, message: "Unable to fetch banks from KeySafe.", banks: [] });
  }
});

// --- Keep-Alive Ping for KeySafe Render Gateway ---
let lastKeySafeWarmPingAt = 0;
async function pingRenderGateway() {
  lastKeySafeWarmPingAt = Date.now();
  fetch(`${KEYSAFE_PROXY_BASE}/subaccount`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(35000),
  }).catch(() => {});
}
function warmKeySafeIfNeeded() {
  const now = Date.now();
  if (now - lastKeySafeWarmPingAt < 60_000) return;
  void pingRenderGateway();
}
void pingRenderGateway();
const keepAliveGatewayTimer = setInterval(() => void pingRenderGateway(), 3 * 60 * 1000);
keepAliveGatewayTimer.unref?.();

// --- 2. GET /api/paystack/resolve-account and variants ---
app.get(["/api/paystack/resolve-account", "/api/resolve-account", "/api/bank/resolve"], async (req, res) => {
  const { account_number, bank_code, country, currency } = req.query;
  if (!account_number || !bank_code) {
    return res.status(400).json({ success: false, message: "account_number and bank_code are required" });
  }

  const cleanAcc = String(account_number).trim();
  const cleanBank = String(bank_code).trim();
  const queryParams = new URLSearchParams({
    account_number: cleanAcc,
    bank_code: cleanBank,
    mode: "live",
  });
  if (country) queryParams.set("country", String(country).trim());
  if (currency) queryParams.set("currency", String(currency).trim());

  // Resolve bank account directly via KeySafe /api/bank/resolve without fallbacks
  try {
    console.log(`[Gateway] Resolving bank account ${cleanAcc} with bank ${cleanBank} via KeySafe`);
    const resolveRes = await fetch(
      `${KEYSAFE_PROXY_BASE}/api/bank/resolve?${queryParams.toString()}`,
      {
        headers: {
          Accept: "application/json",
          "X-Paystack-Mode": "live",
          "X-Environment-Mode": "live",
        },
        signal: AbortSignal.timeout(25000),
      }
    );

    const resolveJson = await resolveRes.json().catch(() => ({}));
    const acctName = resolveJson.data?.account_name || resolveJson.account_name;
    if (resolveRes.ok && acctName) {
      return res.json({
        success: true,
        status: true,
        account_name: acctName,
        account_number: resolveJson.data?.account_number || resolveJson.account_number || cleanAcc,
        bank_id: resolveJson.data?.bank_id,
        verified: true,
      });
    }

    const errMsg = resolveJson.detail?.message || resolveJson.message || "";
    if (errMsg) {
      return res.status(resolveRes.status >= 400 ? resolveRes.status : 400).json({
        success: false,
        status: false,
        message: errMsg,
      });
    }
  } catch (proxyErr: unknown) {
    const errObj = proxyErr as { name?: string; message?: string };
    if (errObj?.name === "TimeoutError" || errObj?.message?.includes("timeout") || errObj?.message?.includes("aborted")) {
      return res.status(408).json({
        success: false,
        isTimeout: true,
        message: "Payment verification gateway took longer than expected to respond. Please try again.",
      });
    }
    console.warn("[Gateway] Error in KeySafe account resolution:", proxyErr);
  }

  return res.status(400).json({
    success: false,
    status: false,
    message: "Unable to verify bank account details. Please check that your account number and settlement bank are valid.",
  });
});

// --- 3. POST /api/paystack/subaccount, /api/subaccount, /subaccount ---
app.post(["/api/paystack/subaccount", "/api/subaccount", "/subaccount"], requireAuth, async (req, res) => {
  const {
    business_name,
    settlement_bank,
    account_number,
    percentage_charge,
  } = req.body;

  if (!business_name || !settlement_bank || !account_number) {
    return res.status(400).json({
      success: false,
      message: "business_name, settlement_bank, and account_number are required.",
    });
  }

  // Active mode is LIVE
  const activeMode = "live";
  // Paystack's percentage_charge is the percentage of transaction allocated to the MAIN (platform) account.
  // 15% platform fee added to base fee. Subaccount receives 85% of total (100% of base tuition).
  // If percentage_charge was sent as 85 (confusing subaccount payout with charge), normalize to 15.
  const rawPercentage = percentage_charge !== undefined ? Number(percentage_charge) : 15;
  const providerPercentage = rawPercentage === 85 ? 15 : rawPercentage;

  let lastErrorMessage = "Failed to create subaccount on Paystack.";

  // 1. Delegate directly to KeySafe Render endpoints
  const renderSubaccountPaths = [
    "https://keysafe-ntia.onrender.com/subaccount?mode=live",
    "https://keysafe-ntia.onrender.com/api/subaccount?mode=live",
    "https://keysafe-ntia.onrender.com/api/payments/subaccount?mode=live"
  ];

  for (const url of renderSubaccountPaths) {
    try {
      console.log(`[Gateway] Attempting subaccount creation delegation via: ${url} (mode=${activeMode})`);
      const response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(30000), // 30s timeout for cold starts
        headers: { 
          "Content-Type": "application/json",
          "X-Paystack-Mode": activeMode,
          "X-Environment-Mode": activeMode,
          "X-Context-Mode": activeMode,
        },
        body: JSON.stringify({
          business_name,
          settlement_bank,
          account_number,
          percentage_charge: providerPercentage,
          mode: activeMode,
        }),
      });

      const json = await response.json();
      if (response.ok) {
        const code = json.subaccount_code || json.data?.subaccount_code;
        if (code) {
          console.log(`[Gateway] Successfully created subaccount via keysafe-ntia: ${code} (mode=${activeMode})`);
          return res.json({
            success: true,
            subaccount_code: code,
            business_name: json.business_name || json.data?.business_name || business_name,
            settlement_bank: json.settlement_bank || json.data?.settlement_bank || settlement_bank,
            account_number: json.account_number || json.data?.account_number || account_number,
            percentage_charge: json.percentage_charge || json.data?.percentage_charge || providerPercentage,
            mode: activeMode,
            data: json.data || json,
            delegated: true,
            gatewayUrl: url,
          });
        }
      }

      if (json.detail?.message) {
        lastErrorMessage = json.detail.message;
      } else if (json.message) {
        lastErrorMessage = json.message;
      }
    } catch (delegationErr: unknown) {
      const errObj = delegationErr as { name?: string; message?: string };
      if (errObj?.name === "TimeoutError" || errObj?.message?.includes("timeout")) {
        lastErrorMessage = "Paystack subaccount creation gateway timed out. Please retry in a few moments.";
      }
      console.warn(`[Gateway] Delegation notice: ${url}`, delegationErr);
    }
  }

  return res.status(400).json({
    success: false,
    message: lastErrorMessage,
  });
});

// --- DELETE /api/paystack/subaccount/:code (and PUT deactivate aliases) ---
async function handleDeactivateSubaccount(req: express.Request, res: express.Response) {
  const { code } = req.params;
  if (!code) {
    return res.status(400).json({ success: false, message: "Subaccount code is required." });
  }

  const splitGroups: Array<{
    paystackSplitId?: string | number;
    splitCode?: string;
    remainingSubaccounts?: Array<{ subaccount: string; share: number }>;
  }> = Array.isArray(req.body?.splitGroups) ? req.body.splitGroups : [];

  let deactivatedRemotely = false;
  let updatedSplitsCount = 0;
  let lastError = "";

  // 1. Deactivate subaccount in Paystack using the Secret Key strictly through keysafe-ntia.onrender.com
  // Paystack deactivates subaccounts via PUT /subaccount/:code with { active: false }.
  const deactivateRequests: Array<{ url: string; method: "PUT" | "POST" | "DELETE"; body?: Record<string, unknown> }> = [
    {
      url: `${KEYSAFE_PROXY_BASE}/subaccount/${encodeURIComponent(code)}?mode=live`,
      method: "PUT",
      body: { active: false, mode: "live" },
    },
    {
      url: `${KEYSAFE_PROXY_BASE}/api/subaccount/${encodeURIComponent(code)}?mode=live`,
      method: "PUT",
      body: { active: false, mode: "live" },
    },
    {
      url: `${KEYSAFE_PROXY_BASE}/api/paystack/subaccount/${encodeURIComponent(code)}?mode=live`,
      method: "PUT",
      body: { active: false, mode: "live" },
    },
    {
      url: `${KEYSAFE_PROXY_BASE}/subaccount/${encodeURIComponent(code)}/deactivate?mode=live`,
      method: "POST",
      body: { active: false, mode: "live" },
    },
    {
      url: `${KEYSAFE_PROXY_BASE}/api/subaccount/${encodeURIComponent(code)}/deactivate?mode=live`,
      method: "POST",
      body: { active: false, mode: "live" },
    },
    {
      url: `${KEYSAFE_PROXY_BASE}/subaccount/${encodeURIComponent(code)}?mode=live`,
      method: "DELETE",
    },
    {
      url: `${KEYSAFE_PROXY_BASE}/api/subaccount/${encodeURIComponent(code)}?mode=live`,
      method: "DELETE",
    },
  ];

  for (const attempt of deactivateRequests) {
    try {
      const proxyRes = await fetch(attempt.url, {
        method: attempt.method,
        signal: AbortSignal.timeout(20000),
        headers: getKeySafeHeaders("live"),
        ...(attempt.body ? { body: JSON.stringify(attempt.body) } : {}),
      });
      const proxyJson = await proxyRes.json().catch(() => ({}));
      if (proxyRes.ok && proxyJson.status !== false && proxyJson.success !== false) {
        deactivatedRemotely = true;
        console.log(`[Gateway] Deactivated subaccount ${code} via KeySafe (${attempt.method} ${attempt.url})`);
        break;
      }
      if (proxyJson.detail?.message || proxyJson.message) {
        lastError = String(proxyJson.detail?.message || proxyJson.message);
      }
    } catch {
      // continue to next KeySafe endpoint
    }
  }

  // 2. Remove the subaccount code from any Paystack Transaction Split groups via KeySafe
  for (const grp of splitGroups) {
    const splitRef = String(grp.paystackSplitId || grp.splitCode || "").trim();
    if (!splitRef) continue;
    const remaining = Array.isArray(grp.remainingSubaccounts) ? grp.remainingSubaccounts : [];

    const splitRequests: Array<{ url: string; method: "POST" | "PUT"; body: Record<string, unknown> }> = [
      {
        url: `${KEYSAFE_PROXY_BASE}/split/${encodeURIComponent(splitRef)}/subaccount/remove?mode=live`,
        method: "POST",
        body: { subaccount: code, mode: "live" },
      },
      {
        url: `${KEYSAFE_PROXY_BASE}/api/split/${encodeURIComponent(splitRef)}/subaccount/remove?mode=live`,
        method: "POST",
        body: { subaccount: code, mode: "live" },
      },
      {
        url: `${KEYSAFE_PROXY_BASE}/split/${encodeURIComponent(splitRef)}?mode=live`,
        method: "PUT",
        body: {
          active: remaining.length >= 2,
          ...(remaining.length > 0 ? { subaccounts: remaining } : {}),
          mode: "live",
        },
      },
      {
        url: `${KEYSAFE_PROXY_BASE}/api/split/${encodeURIComponent(splitRef)}?mode=live`,
        method: "PUT",
        body: {
          active: remaining.length >= 2,
          ...(remaining.length > 0 ? { subaccounts: remaining } : {}),
          mode: "live",
        },
      },
    ];

    for (const reqCfg of splitRequests) {
      try {
        const splitRes = await fetch(reqCfg.url, {
          method: reqCfg.method,
          signal: AbortSignal.timeout(15000),
          headers: getKeySafeHeaders("live"),
          body: JSON.stringify(reqCfg.body),
        });
        const splitJson = await splitRes.json().catch(() => ({}));
        if (splitRes.ok && splitJson.status !== false && splitJson.success !== false) {
          updatedSplitsCount += 1;
          break;
        }
      } catch {
        // continue
      }
    }
  }

  return res.json({
    success: true,
    deactivatedRemotely,
    deletedRemotely: deactivatedRemotely,
    updatedSplitsCount,
    message: deactivatedRemotely
      ? `Payout account ${code} deactivated via payment gateway and removed from active splits & app storage.`
      : `Payout account ${code} removed from app storage and transaction splits.${lastError ? ` (Gateway notice: ${lastError})` : ""}`,
  });
}

app.delete(["/api/paystack/subaccount/:code", "/api/subaccount/:code", "/subaccount/:code"], requireAuth, handleDeactivateSubaccount);
app.put(["/api/paystack/subaccount/:code/deactivate", "/api/subaccount/:code/deactivate"], requireAuth, handleDeactivateSubaccount);

// --- GET /api/paystack/subaccount/:code, /api/subaccount/:code, /subaccount/:code ---
app.get(["/api/paystack/subaccount/:code", "/api/subaccount/:code", "/subaccount/:code"], requireAuth, async (req, res) => {
  const { code } = req.params;

  if (!code || !code.startsWith("ACCT_")) {
    return res.status(400).json({
      success: false,
      message: "Invalid subaccount code format. Code must start with 'ACCT_'.",
    });
  }

  // Verify subaccount directly via KeySafe Render proxy without fallback
  const subaccountCheckUrls = [
    `${KEYSAFE_PROXY_BASE}/api/subaccount/${encodeURIComponent(code)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/subaccount/${encodeURIComponent(code)}?mode=live`,
  ];
  for (const url of subaccountCheckUrls) {
    try {
      const response = await fetch(url, {
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(12000),
      });
      const json = await response.json().catch(() => null);
      const subData = json?.data || json?.subaccount;
      if (response.ok && subData?.subaccount_code) {
        return res.json({
          success: true,
          mode: "live",
          subaccount: {
            subaccount_code: subData.subaccount_code,
            settlement_bank: subData.settlement_bank,
            account_number: subData.account_number,
            business_name: subData.business_name,
            settlement_schedule: subData.settlement_schedule,
            percentage_charge: subData.percentage_charge || 15,
            description: subData.description,
            is_active: subData.active ?? true,
            mode: "live",
          },
          message: `Payout account ${code} is verified and active (LIVE mode).`,
        });
      }
    } catch {
      // try split-probe below
    }
  }

  // 2. Verify subaccount via backend proxy Render URL (keysafe-ntia) split-probe
  try {
    console.log(`[Gateway] Verifying subaccount ${code} via backend proxy split-probe`);
    const probeRes = await fetch("https://keysafe-ntia.onrender.com/split-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Paystack-Mode": "live",
        "X-Environment-Mode": "live",
        "X-Context-Mode": "live",
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        email: "verify@backpack-edu.com",
        amount: 10000,
        subaccount_code: code,
        mode: "live",
      }),
    });

    const probeJson = await probeRes.json();
    if (probeRes.ok && (probeJson.status || probeJson.data?.authorization_url || probeJson.authorization_url)) {
      console.log(`[Gateway] Subaccount ${code} confirmed active on Paystack`);
      return res.json({
        success: true,
        mode: "live",
        subaccount: {
          subaccount_code: code,
          percentage_charge: 15,
          is_active: true,
          mode: "live",
        },
        message: `Payout account ${code} is verified and active (LIVE mode).`,
      });
    }

    if (probeJson.detail?.message) {
      return res.status(404).json({
        success: false,
        status: false,
        message: `Paystack: ${probeJson.detail.message}`,
      });
    }
  } catch (probeErr) {
    console.warn("[Gateway] Subaccount verification probe error:", probeErr);
  }

  // Real Paystack 404
  return res.status(404).json({
    success: false,
    status: false,
    message: `Subaccount ${code} does not exist or is inactive on Paystack.`,
  });
});

// --- 4. POST /api/paystack/initialize-split ---
app.post("/api/paystack/initialize-split", async (req, res) => {
  const {
    email,
    amount,
    base_amount,
    baseAmount,
    platform_fee,
    transaction_charge,
    transactionCharge,
    subaccount_code,
    subaccount,
    currency = "NGN",
    metadata = {}
  } = req.body;
  const targetSubaccount = subaccount_code || subaccount || req.body.subaccountCode;

  if (!email || !amount) {
    return res.status(400).json({ success: false, message: "email and amount are required." });
  }

  const amountInKobo = Math.round(Number(amount) * 100);

  // Subaccount must receive 100% of their base fee.
  // Platform takes the 15% platform fee addition and shoulders all Paystack fees.
  // In Paystack API, `transaction_charge` is the fee paid to the MAIN (platform) account!
  // The subaccount automatically receives: `amount - transaction_charge`.
  let baseAmountKobo: number;
  let platformFeeKobo: number;

  const rawBase = base_amount || baseAmount;
  const rawFee = platform_fee || transaction_charge || transactionCharge;

  if (rawBase && Number(rawBase) > 0) {
    baseAmountKobo = Math.round(Number(rawBase) * 100);
    platformFeeKobo = Math.max(0, amountInKobo - baseAmountKobo);
  } else if (rawFee !== undefined && Number(rawFee) >= 0 && Number(rawFee) < Number(amount)) {
    platformFeeKobo = Math.round(Number(rawFee) * 100);
    baseAmountKobo = Math.max(0, amountInKobo - platformFeeKobo);
  } else {
    // 15% platform addition added to base tuition: Total = Base * 1.15
    baseAmountKobo = Math.round(amountInKobo / 1.15);
    platformFeeKobo = Math.max(0, amountInKobo - baseAmountKobo);
  }

  // The flat transaction_charge allocated to the main account is the platform fee:
  const transactionChargeInKobo = platformFeeKobo;

  // Active mode is LIVE
  const activeMode = "live";
  console.log(`[Paystack Split Init] Initializing payment with subaccount: ${targetSubaccount || 'none'}, base (subaccount receives): ${baseAmountKobo} kobo, platform charge: ${transactionChargeInKobo} kobo (mode=${activeMode})`);

  let lastErrorMessage = "Payment split initialization failed on Paystack.";

  // 1. Delegate directly to KeySafe Render proxy endpoint
  const renderSplitPaths = [
    "https://keysafe-ntia.onrender.com/split-payment?mode=live",
    "https://keysafe-ntia.onrender.com/api/split-payment?mode=live",
    "https://keysafe-ntia.onrender.com/api/payments/split-payment?mode=live",
    "https://keysafe-ntia.onrender.com/api/payments/paystack-split-init?mode=live"
  ];

  for (const url of renderSplitPaths) {
    try {
      console.log(`[Gateway] Attempting split payment delegation via: ${url} (mode=${activeMode})`);
      const response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(30000), // 30s timeout for cold starts
        headers: { 
          "Content-Type": "application/json",
          "X-Paystack-Mode": activeMode,
          "X-Environment-Mode": activeMode,
          "X-Context-Mode": activeMode,
        },
        body: JSON.stringify({
          email,
          amount: amountInKobo,
          subaccount_code: targetSubaccount,
          subaccount: targetSubaccount,
          transaction_charge: transactionChargeInKobo,
          bearer: "account", // Our main account bears 100% of Paystack fees, subaccount gets 100% of base fee
          mode: activeMode,
          currency,
          metadata: {
            ...metadata,
            base_amount_kobo: baseAmountKobo,
            subaccount_receives_kobo: baseAmountKobo,
            platform_fee_kobo: platformFeeKobo,
            subaccount_fee_allocation: "100% base tuition fee",
            platform_fee_allocation: "15% platform addition minus paystack gateway fees",
            bearer: "account",
          },
        }),
      });

      const json = await response.json();
      if (response.ok) {
        const authorization_url = json.authorization_url || json.data?.authorization_url;
        const access_code = json.access_code || json.data?.access_code;
        const reference = json.reference || json.data?.reference;
        if (authorization_url) {
          return res.json({
            success: true,
            authorization_url,
            access_code,
            reference,
            mode: activeMode,
            subaccount_code: targetSubaccount,
            delegated: true,
            gatewayUrl: url,
          });
        }
      }

      if (json.detail?.message) {
        lastErrorMessage = json.detail.message;
      } else if (json.message) {
        lastErrorMessage = json.message;
      }
    } catch (delegationErr) {
      console.warn(`[Gateway] Notice: split payment delegation to ${url}`, delegationErr);
    }
  }

  return res.status(400).json({
    success: false,
    message: lastErrorMessage,
  });
});

function normalizePayrollBearerType(
  raw?: string,
  bearerSubaccount?: string,
): "all-proportional" | "subaccount" {
  if ((raw === "subaccount" || raw === "subaccounts") && bearerSubaccount) {
    return "subaccount";
  }
  return "all-proportional";
}

// --- 5. POST /api/paystack/create-split-group & /api/paystack/payroll/split-group ---
app.post(["/api/paystack/create-split-group", "/api/paystack/payroll/split-group"], requireAuth, async (req, res) => {
  const {
    name,
    type = "percentage",
    currency = "NGN",
    subaccounts,
    bearer_type = "all-proportional",
    bearer_subaccount,
  } = req.body;

  if (!name || !subaccounts || !Array.isArray(subaccounts) || subaccounts.length === 0) {
    return res.status(400).json({ success: false, message: "name and at least one subaccount entry are required" });
  }

  const normalizedSubaccounts = subaccounts.map((s: { subaccount?: string; subaccount_code?: string; share: number }) => ({
    subaccount: s.subaccount || s.subaccount_code,
    share: Math.round(Number(s.share)),
  }));

  const effectiveBearerType = normalizePayrollBearerType(bearer_type, bearer_subaccount);

  const payload: Record<string, unknown> = {
    name: String(name).trim(),
    type,
    currency: String(currency || "NGN").toUpperCase(),
    subaccounts: normalizedSubaccounts,
    bearer_type: effectiveBearerType,
  };
  if (effectiveBearerType === "subaccount" && bearer_subaccount) {
    payload.bearer_subaccount = bearer_subaccount;
  }

  let lastErrorMessage = "Failed to create payroll split group via KeySafe gateway.";

  const keySafeSplitUrls = [
    `${KEYSAFE_PROXY_BASE}/split?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/split?mode=live`,
    `${KEYSAFE_PROXY_BASE}/split-group?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/split-group?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/create-split-group?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/payroll/split-group?mode=live`,
  ];

  for (const url of keySafeSplitUrls) {
    try {
      const proxyRes = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(25000),
        headers: getKeySafeHeaders("live"),
        body: JSON.stringify({ ...payload, mode: "live" }),
      });
      const proxyJson = await proxyRes.json().catch(() => ({}));
      const splitCode = proxyJson.split_code || proxyJson.data?.split_code;
      if (proxyRes.ok && splitCode) {
        return res.json({
          success: true,
          id: proxyJson.id || proxyJson.data?.id,
          split_code: splitCode,
          name: proxyJson.name || proxyJson.data?.name || name,
          type,
          currency,
          bearer_type: effectiveBearerType,
          subaccounts: normalizedSubaccounts,
          mode: "live",
          data: proxyJson.data || proxyJson,
          delegated: true,
        });
      }
      if (proxyJson.detail?.message || proxyJson.message) {
        lastErrorMessage = proxyJson.detail?.message || proxyJson.message;
      }
    } catch {
      // Try next KeySafe proxy path
    }
  }

  return res.status(400).json({ success: false, message: lastErrorMessage });
});

// --- 5b. PUT /api/paystack/payroll/split-group/:splitId ---
app.put("/api/paystack/payroll/split-group/:splitId", requireAuth, async (req, res) => {
  const { splitId } = req.params;
  const { name, active, bearer_type, bearer_subaccount, subaccounts } = req.body;

  if (!splitId) {
    return res.status(400).json({ success: false, message: "splitId is required" });
  }

  const updatePayload: Record<string, unknown> = { mode: "live" };
  if (name !== undefined) updatePayload.name = name;
  if (active !== undefined) updatePayload.active = active;
  if (bearer_type !== undefined) {
    updatePayload.bearer_type = normalizePayrollBearerType(bearer_type, bearer_subaccount);
  }
  if (bearer_subaccount !== undefined) updatePayload.bearer_subaccount = bearer_subaccount;
  if (Array.isArray(subaccounts)) updatePayload.subaccounts = subaccounts;

  const keySafeUpdateUrls = [
    `${KEYSAFE_PROXY_BASE}/split/${encodeURIComponent(splitId)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/split/${encodeURIComponent(splitId)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/payroll/split-group/${encodeURIComponent(splitId)}?mode=live`,
  ];

  let lastError = "Failed to update payroll split group via KeySafe gateway.";
  for (const url of keySafeUpdateUrls) {
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(updatePayload),
      });
      const json = await response.json().catch(() => ({}));
      if (response.ok && (json.status || json.success)) {
        return res.json({ success: true, data: json.data || json });
      }
      if (json.detail?.message || json.message) {
        lastError = json.detail?.message || json.message;
      }
    } catch {
      // try next KeySafe endpoint
    }
  }

  return res.status(400).json({ success: false, message: lastError });
});

// --- 5c. Payroll Split Runs, Dedicated Virtual Accounts & Webhook Payslips ---
interface ServerSalaryLineItem {
  id: string;
  label: string;
  amount: number;
}

interface ServerSalaryBreakdown {
  basicSalary: number;
  allowances: ServerSalaryLineItem[];
  deductions: ServerSalaryLineItem[];
  grossSalary: number;
  totalAllowances: number;
  totalDeductions: number;
  netSalary: number;
}

interface ServerPayrollRecipient {
  instructorId?: string;
  instructorName?: string;
  instructorEmail?: string;
  roleTitle?: string;
  subaccount_code?: string;
  subaccount?: string;
  bankName?: string;
  accountNumber?: string;
  amount: number;
  breakdown?: ServerSalaryBreakdown;
}

interface ServerDigitalPayslip {
  id: string;
  payslipNumber: string;
  disbursementId: string;
  reference: string;
  orgId: string;
  organizationName: string;
  instructorId: string;
  instructorName: string;
  instructorEmail?: string;
  roleTitle?: string;
  subaccountCode: string;
  bankName?: string;
  accountNumberMasked?: string;
  currency: string;
  netSalary: number;
  breakdown?: ServerSalaryBreakdown;
  payPeriod?: string;
  settlementSchedule: string;
  issuedAt: string;
  paidAt: string;
  verifiedVia: "webhook" | "verification" | "checkout";
}

interface ServerPayrollRun {
  reference: string;
  orgId: string;
  organizationName: string;
  payerEmail: string;
  paymentType: "individual" | "group";
  paymentChannel: "checkout" | "bank_transfer";
  currency: string;
  netSalariesTotal: number;
  feePerStaff: number;
  platformFee: number;
  grandTotal: number;
  grandTotalKobo: number;
  splitCode?: string;
  subaccountCode?: string;
  payPeriod?: string;
  recipients: ServerPayrollRecipient[];
  dedicatedAccount?: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    splitCode: string;
    customerCode?: string;
    reference: string;
    currency: string;
    amount: number;
    assignedAt: string;
  };
  status: "initialized" | "success" | "failed";
  webhookConfirmed: boolean;
  paidAt?: string;
  createdAt: string;
  payslips: ServerDigitalPayslip[];
}

const payrollRunLedger = new Map<string, ServerPayrollRun>();
const splitCodeToRunRef = new Map<string, string>();
const dvaAccountToRunRef = new Map<string, string>();

const savePayrollRunShared = (
  reference: string,
  run: ServerPayrollRun,
  extras?: { splitCode?: string; dvaAccount?: string },
) => {
  payrollRunLedger.set(reference, run);
  if (payrollRunLedger.size > 2000) {
    const oldest = payrollRunLedger.keys().next().value;
    if (oldest && oldest !== reference) payrollRunLedger.delete(oldest);
  }
  if (extras?.splitCode) {
    splitCodeToRunRef.set(extras.splitCode, reference);
  }
  if (extras?.dvaAccount) {
    dvaAccountToRunRef.set(extras.dvaAccount, reference);
  }
};

const getPayrollRunShared = async (reference: string): Promise<ServerPayrollRun | undefined> => {
  return payrollRunLedger.get(reference);
};

const getPayrollRefBySplitShared = async (splitCode: string): Promise<string | undefined> => {
  return splitCodeToRunRef.get(splitCode);
};

const getPayrollRefByDvaShared = async (dvaAccount: string): Promise<string | undefined> => {
  return dvaAccountToRunRef.get(dvaAccount);
};

const buildDigitalPayslips = (
  run: ServerPayrollRun,
  verifiedVia: "webhook" | "verification" | "checkout",
  paidAtOverride?: string,
): ServerDigitalPayslip[] => {
  const paidAt = paidAtOverride || run.paidAt || new Date().toISOString();
  const issuedAt = new Date().toISOString();
  const datePart = paidAt.slice(0, 7).replace("-", "");
  const shortRef = run.reference.replace(/[^A-Z0-9]/gi, "").slice(-5).toUpperCase() || "PAY";

  return run.recipients.map((rec, idx) => {
    const subCode = rec.subaccount_code || rec.subaccount || run.subaccountCode || "";
    const accNum = rec.accountNumber || "";
    const maskedAcc = accNum ? `****${accNum.slice(-4)}` : undefined;
    const netSalary = Math.round(Number(rec.amount || 0) * 100) / 100;
    const breakdown: ServerSalaryBreakdown | undefined = rec.breakdown
      ? rec.breakdown
      : {
          basicSalary: netSalary,
          allowances: [],
          deductions: [],
          grossSalary: netSalary,
          totalAllowances: 0,
          totalDeductions: 0,
          netSalary,
        };
    return {
      id: `ps_${run.reference}_${idx + 1}`,
      payslipNumber: `PS-${datePart}-${shortRef}-${String(idx + 1).padStart(2, "0")}`,
      disbursementId: run.reference,
      reference: run.reference,
      orgId: run.orgId,
      organizationName: run.organizationName || "Organisation Payroll",
      instructorId: rec.instructorId || `staff_${idx + 1}`,
      instructorName: rec.instructorName || "Staff Member",
      instructorEmail: rec.instructorEmail,
      roleTitle: rec.roleTitle || "Instructor",
      subaccountCode: subCode,
      bankName: rec.bankName,
      accountNumberMasked: maskedAcc,
      currency: run.currency,
      netSalary,
      breakdown,
      payPeriod: run.payPeriod,
      settlementSchedule: "Next business day direct bank settlement",
      issuedAt,
      paidAt,
      verifiedVia,
    };
  });
};

async function createDynamicFlatSplit(params: {
  name: string;
  currency: string;
  subaccounts: Array<{ subaccount: string; share: number }>;
  bearerType: "all-proportional" | "subaccount";
  bearerSubaccount?: string;
}): Promise<{ split_code?: string; id?: string | number; delegated?: boolean; error?: string }> {
  const effectiveBearer = normalizePayrollBearerType(
    params.bearerType,
    params.bearerSubaccount,
  );
  const payload: Record<string, unknown> = {
    name: params.name.slice(0, 90),
    type: "flat",
    currency: params.currency.toUpperCase(),
    subaccounts: params.subaccounts,
    bearer_type: effectiveBearer,
    mode: "live",
  };
  if (effectiveBearer === "subaccount" && params.bearerSubaccount) {
    payload.bearer_subaccount = params.bearerSubaccount;
  }

  let lastErr = "Unable to generate payroll split via KeySafe gateway.";

  const keySafeSplitUrls = [
    `${KEYSAFE_PROXY_BASE}/split?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/split?mode=live`,
    `${KEYSAFE_PROXY_BASE}/split-group?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/create-split-group?mode=live`,
  ];

  for (const url of keySafeSplitUrls) {
    try {
      const proxyRes = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(25000),
        headers: getKeySafeHeaders("live"),
        body: JSON.stringify(payload),
      });
      const proxyJson = await proxyRes.json().catch(() => ({}));
      const splitCode = proxyJson.split_code || proxyJson.data?.split_code;
      if (proxyRes.ok && splitCode) {
        return {
          split_code: splitCode,
          id: proxyJson.id || proxyJson.data?.id,
          delegated: true,
        };
      }
      if (proxyJson.detail?.message || proxyJson.message) {
        lastErr = proxyJson.detail?.message || proxyJson.message;
      }
    } catch {
      // try next KeySafe endpoint
    }
  }

  return { error: lastErr };
}

async function resolveOrCreatePaystackCustomer(
  email: string,
  organizationName: string,
): Promise<{ customerCode?: string; customerId?: number; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const lookupUrls = [
    `${KEYSAFE_PROXY_BASE}/customer/${encodeURIComponent(cleanEmail)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/customer/${encodeURIComponent(cleanEmail)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/customer/${encodeURIComponent(cleanEmail)}?mode=live`,
  ];

  for (const url of lookupUrls) {
    try {
      const lookupRes = await fetch(url, {
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(15000),
      });
      const lookupJson = await lookupRes.json().catch(() => ({}));
      const code = lookupJson.customer_code || lookupJson.data?.customer_code;
      if (lookupRes.ok && code) {
        return {
          customerCode: code,
          customerId: lookupJson.id || lookupJson.data?.id,
        };
      }
    } catch {
      // try next KeySafe URL
    }
  }

  const nameParts = (organizationName || "School Payroll").trim().split(/\s+/);
  const firstName = nameParts[0] || "School";
  const lastName = nameParts.slice(1).join(" ") || "Payroll";

  const createUrls = [
    `${KEYSAFE_PROXY_BASE}/customer?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/customer?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/customer?mode=live`,
  ];

  let lastErr = "Unable to register payer profile for bank transfer via KeySafe gateway.";
  for (const url of createUrls) {
    try {
      const createRes = await fetch(url, {
        method: "POST",
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          email: cleanEmail,
          first_name: firstName,
          last_name: lastName,
          mode: "live",
        }),
      });
      const createJson = await createRes.json().catch(() => ({}));
      const code = createJson.customer_code || createJson.data?.customer_code;
      if (createRes.ok && code) {
        return {
          customerCode: code,
          customerId: createJson.id || createJson.data?.id,
        };
      }
      if (createJson.detail?.message || createJson.message) {
        lastErr = createJson.detail?.message || createJson.message;
      }
    } catch {
      // try next KeySafe URL
    }
  }

  return { error: lastErr };
}

async function assignSplitToDedicatedAccount(params: {
  customerCode: string;
  customerId?: number;
  splitCode: string;
}): Promise<{
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  error?: string;
}> {
  const preferredBanks = ["wema-bank", "titan-paystack"];
  const createDvaUrls = [
    `${KEYSAFE_PROXY_BASE}/dedicated_account?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/dedicated_account?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/dedicated_account?mode=live`,
  ];
  let lastError = "Corporate bank transfer accounts are not active right now. Please use Online Checkout (which also includes Bank Transfer).";

  // 1. Create Dedicated Virtual Account with split_code via KeySafe
  for (const preferredBank of preferredBanks) {
    for (const url of createDvaUrls) {
      try {
        const dvaRes = await fetch(url, {
          method: "POST",
          headers: getKeySafeHeaders("live"),
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify({
            customer: params.customerCode,
            preferred_bank: preferredBank,
            split_code: params.splitCode,
            mode: "live",
          }),
        });
        const dvaJson = await dvaRes.json().catch(() => ({}));
        const acctNum = dvaJson.account_number || dvaJson.data?.account_number;
        if (dvaRes.ok && acctNum) {
          return {
            bankName: dvaJson.bank?.name || dvaJson.data?.bank?.name || preferredBank,
            accountNumber: acctNum,
            accountName: dvaJson.account_name || dvaJson.data?.account_name,
          };
        }
        if (dvaJson.detail?.message || dvaJson.message) {
          lastError = dvaJson.detail?.message || dvaJson.message;
        }
      } catch {
        // try next endpoint
      }
    }
  }

  // 2. If customer already has a DVA, attach the split_code via KeySafe
  if (params.customerId) {
    const listUrls = [
      `${KEYSAFE_PROXY_BASE}/dedicated_account?customer=${encodeURIComponent(String(params.customerId))}&active=true&mode=live`,
      `${KEYSAFE_PROXY_BASE}/api/dedicated_account?customer=${encodeURIComponent(String(params.customerId))}&active=true&mode=live`,
    ];
    for (const listUrl of listUrls) {
      try {
        const listRes = await fetch(listUrl, {
          headers: getKeySafeHeaders("live"),
          signal: AbortSignal.timeout(15000),
        });
        const listJson = await listRes.json().catch(() => ({}));
        const existingDva = Array.isArray(listJson.data) ? listJson.data[0] : listJson.data;
        if (listRes.ok && existingDva?.account_number) {
          const splitUrls = [
            `${KEYSAFE_PROXY_BASE}/dedicated_account/split?mode=live`,
            `${KEYSAFE_PROXY_BASE}/api/dedicated_account/split?mode=live`,
          ];
          for (const splitUrl of splitUrls) {
            const splitAssignRes = await fetch(splitUrl, {
              method: "POST",
              headers: getKeySafeHeaders("live"),
              signal: AbortSignal.timeout(15000),
              body: JSON.stringify({
                account_number: existingDva.account_number,
                split_code: params.splitCode,
                mode: "live",
              }),
            }).catch(() => null);
            const splitAssignJson = splitAssignRes ? await splitAssignRes.json().catch(() => ({})) : {};
            if (splitAssignRes?.ok && (splitAssignJson.status || splitAssignJson.success)) {
              return {
                bankName: existingDva.bank?.name || "Transfer Bank",
                accountNumber: existingDva.account_number,
                accountName: existingDva.account_name,
              };
            }
          }
        }
      } catch {
        // continue
      }
    }
  }

  return { error: lastError };
}

// Groups payroll recipients by instructor subaccount and calculates each instructor's exact payout in minor units.
function groupPayrollByInstructorSubaccount(
  recipients: ServerPayrollRecipient[],
  explicitSplit?: {
    type?: string;
    bearer_type?: string;
    bearer_subaccount?: string;
    subaccounts?: Array<{ subaccount?: string; subaccount_code?: string; share: number }>;
  },
  maxAmountKobo?: number,
): Array<{ subaccount: string; shareKobo: number; amount: number }> {
  const instructorMap = new Map<string, number>();

  if (
    explicitSplit &&
    Array.isArray(explicitSplit.subaccounts) &&
    explicitSplit.subaccounts.length > 0 &&
    explicitSplit.type !== "percentage"
  ) {
    for (const entry of explicitSplit.subaccounts) {
      const code = String(entry.subaccount || entry.subaccount_code || "").trim();
      const share = Math.round(Number(entry.share || 0));
      if (!code || share <= 0) continue;
      instructorMap.set(code, (instructorMap.get(code) || 0) + share);
    }
  } else {
    for (const r of recipients) {
      const code = String(r.subaccount_code || r.subaccount || "").trim();
      const share = Math.round(Number(r.amount || 0) * 100);
      if (!code || share <= 0) continue;
      instructorMap.set(code, (instructorMap.get(code) || 0) + share);
    }
  }

  const grouped = Array.from(instructorMap.entries()).map(([subaccount, shareKobo]) => ({
    subaccount,
    shareKobo,
    amount: Math.round(shareKobo) / 100,
  }));

  // Guarantee total split share never exceeds transaction amount due to rounding
  if (typeof maxAmountKobo === "number" && maxAmountKobo > 0 && grouped.length > 0) {
    const sumShares = grouped.reduce((acc, item) => acc + item.shareKobo, 0);
    if (sumShares > maxAmountKobo) {
      const overflow = sumShares - maxAmountKobo;
      const last = grouped[grouped.length - 1];
      if (last.shareKobo > overflow) {
        last.shareKobo -= overflow;
        last.amount = last.shareKobo / 100;
      }
    }
  }

  return grouped;
}

// POST /api/paystack/payroll/initialize
// Routes ALL API calls strictly through KeySafe URL Proxy (https://keysafe-ntia.onrender.com).
// Supports:
// - Batch inspection & grouping by instructor subaccount
// - Paystack Dynamic Splits: passes inline `split` object (bearer_type strictly "all-proportional" or "subaccount")
// - Bank transfer DVA: creates flat split_code and attaches to dedicated transfer account
app.post("/api/paystack/payroll/initialize", requireAuth, async (req, res) => {
  const {
    paymentType = "individual",
    paymentChannel = "checkout",
    email,
    organizationName = "School Payroll",
    orgId = "",
    payPeriod = "",
    amount,
    currency = "NGN",
    subaccount_code,
    split_code,
    split,
    recipients = [],
    feePerStaff = 0,
    bearer_type,
    bearer_subaccount,
    reference,
    metadata = {},
  } = req.body;

  if (!email) {
    return res.status(400).json({
      success: false,
      message: "Payer email address is required.",
    });
  }

  const activeCurrency = String(currency || "NGN").toUpperCase();
  const channel: "checkout" | "bank_transfer" =
    paymentChannel === "bank_transfer" ? "bank_transfer" : "checkout";

  const normalizedRecipients: ServerPayrollRecipient[] =
    Array.isArray(recipients) && recipients.length > 0
      ? recipients.map((r: ServerPayrollRecipient & { share?: number }) => ({
          ...r,
          subaccount_code: r.subaccount_code || r.subaccount,
          amount:
            Number(r.amount) > 0
              ? Number(r.amount)
              : Number(r.share || 0) / 100,
        }))
      : paymentType === "individual" && subaccount_code && Number(amount) > 0
        ? [
            {
              instructorId: String(metadata.instructor_id || ""),
              instructorName: String(metadata.instructor_name || "Instructor"),
              instructorEmail: String(metadata.instructor_email || ""),
              roleTitle: String(metadata.role_title || "Instructor"),
              subaccount_code,
              bankName: String(metadata.bank_name || ""),
              accountNumber: String(metadata.account_number || ""),
              amount: Number(amount),
            },
          ]
        : [];

  const staffCount = Math.max(normalizedRecipients.length, Number(metadata.recipient_count || 0), 1);
  const netSalariesTotal =
    normalizedRecipients.length > 0
      ? Math.round(
          normalizedRecipients.reduce((sum, r) => sum + Number(r.amount || 0), 0) * 100,
        ) / 100
      : Math.round(Number(amount || 0) * 100) / 100;

  if (!netSalariesTotal || netSalariesTotal <= 0) {
    return res.status(400).json({
      success: false,
      message: "A positive salary total is required before starting payroll.",
    });
  }

  const cleanFeePerStaff = Math.max(0, Number(feePerStaff || 0));
  const platformFee =
    Math.round(cleanFeePerStaff * staffCount * 100) / 100;
  const grandTotal =
    Math.round((netSalariesTotal + platformFee) * 100) / 100;

  const netSalariesKobo = Math.round(netSalariesTotal * 100);
  const platformFeeKobo = Math.round(platformFee * 100);
  const grandTotalKobo = netSalariesKobo + platformFeeKobo;

  const instructorSplits = groupPayrollByInstructorSubaccount(
    normalizedRecipients,
    split,
    grandTotalKobo,
  );
  const sumInstructorSharesKobo = instructorSplits.reduce((s, v) => s + v.shareKobo, 0);
  const platformCommissionKobo = Math.max(
    platformFeeKobo,
    grandTotalKobo - sumInstructorSharesKobo,
  );

  const txReference =
    reference ||
    `PAY-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

  const requestedSplitCode: string | undefined = split_code || undefined;
  let activeSplitCode: string | undefined = requestedSplitCode;
  let lastErrorMessage = "Failed to initialize salary payment via KeySafe gateway.";

  const effectiveBearerType = normalizePayrollBearerType(
    split?.bearer_type || bearer_type,
    split?.bearer_subaccount || bearer_subaccount,
  );

  // Bank transfers (Dedicated Virtual Accounts) require a persisted split_code created through KeySafe
  const needsPersistedSplitCodeForBankTransfer =
    channel === "bank_transfer" &&
    instructorSplits.length > 0 &&
    (!activeSplitCode || platformCommissionKobo > 0);

  if (needsPersistedSplitCodeForBankTransfer) {
    const splitResult = await createDynamicFlatSplit({
      name: `Payroll ${organizationName} ${txReference}`,
      currency: activeCurrency,
      subaccounts: instructorSplits.map((v) => ({
        subaccount: v.subaccount,
        share: v.shareKobo,
      })),
      bearerType: effectiveBearerType,
      bearerSubaccount: split?.bearer_subaccount || bearer_subaccount,
    });

    if (splitResult.split_code) {
      activeSplitCode = splitResult.split_code;
    } else if (splitResult.error) {
      lastErrorMessage = splitResult.error;
    }
  }

  const baseRun: ServerPayrollRun = {
    reference: txReference,
    orgId: String(orgId || metadata.org_id || ""),
    organizationName: String(organizationName || metadata.org_name || "School Payroll"),
    payerEmail: String(email).trim(),
    paymentType: paymentType === "group" ? "group" : "individual",
    paymentChannel: channel,
    currency: activeCurrency,
    netSalariesTotal,
    feePerStaff: cleanFeePerStaff,
    platformFee,
    grandTotal,
    grandTotalKobo,
    splitCode: activeSplitCode,
    subaccountCode: subaccount_code || instructorSplits[0]?.subaccount || normalizedRecipients[0]?.subaccount_code,
    payPeriod: String(payPeriod || metadata.pay_period || ""),
    recipients: normalizedRecipients,
    status: "initialized",
    webhookConfirmed: false,
    createdAt: new Date().toISOString(),
    payslips: [],
  };

  // Bank Transfer Channel via KeySafe Proxy
  if (channel === "bank_transfer") {
    if (!activeSplitCode) {
      return res.status(400).json({
        success: false,
        message: lastErrorMessage || "Could not prepare bank transfer split routing.",
      });
    }

    const customer = await resolveOrCreatePaystackCustomer(
      String(email),
      String(organizationName),
    );
    if (!customer.customerCode) {
      return res.status(400).json({
        success: false,
        message: customer.error || "Unable to register payer profile for bank transfer.",
      });
    }

    const dva = await assignSplitToDedicatedAccount({
      customerCode: customer.customerCode,
      customerId: customer.customerId,
      splitCode: activeSplitCode,
    });

    if (!dva.accountNumber) {
      return res.status(400).json({
        success: false,
        message:
          dva.error ||
          "Corporate bank transfer account could not be assigned right now. Please use Online Checkout (which also includes Transfer) instead.",
      });
    }

    const dedicatedAccount = {
      bankName: dva.bankName || "Transfer Bank",
      accountNumber: dva.accountNumber,
      accountName: dva.accountName || String(organizationName || "School Payroll"),
      splitCode: activeSplitCode,
      customerCode: customer.customerCode,
      reference: txReference,
      currency: activeCurrency,
      amount: grandTotal,
      assignedAt: new Date().toISOString(),
    };

    baseRun.dedicatedAccount = dedicatedAccount;
    savePayrollRunShared(txReference, baseRun, {
      splitCode: activeSplitCode,
      dvaAccount: dva.accountNumber,
    });

    return res.json({
      success: true,
      paymentChannel: "bank_transfer",
      reference: txReference,
      split_code: activeSplitCode,
      splitMode: "split_group",
      instructorSplits: instructorSplits.map((v) => ({
        subaccount: v.subaccount,
        share: v.shareKobo,
        amount: v.amount,
      })),
      dedicatedAccount,
      netSalariesTotal,
      platformFee,
      grandTotal,
      mode: "live",
    });
  }

  // Online Checkout Channel: Strictly routed through KeySafe URL Proxy
  const useDynamicSplit =
    Boolean(split) ||
    (instructorSplits.length > 1 && !requestedSplitCode) ||
    (instructorSplits.length > 0 && paymentType === "group" && !requestedSplitCode);

  let splitMode: "dynamic_split" | "split_group" | "single_subaccount";

  const proxyPayload: Record<string, unknown> = {
    email: String(email).trim(),
    amount: grandTotalKobo,
    currency: activeCurrency,
    reference: txReference,
    mode: "live",
    metadata: {
      ...metadata,
      payroll_flow: true,
      payment_type: paymentType,
      org_id: baseRun.orgId,
      org_name: baseRun.organizationName,
      pay_period: baseRun.payPeriod,
      net_salaries_kobo: sumInstructorSharesKobo || netSalariesKobo,
      platform_fee_kobo: platformCommissionKobo,
      fee_per_staff: cleanFeePerStaff,
      recipient_count: staffCount,
      instructor_count: instructorSplits.length,
      bearer_type: effectiveBearerType,
      mode: "live",
    },
  };

  if (useDynamicSplit && instructorSplits.length > 0) {
    const dynamicSplitPayload: Record<string, unknown> = {
      type: split?.type === "percentage" ? "percentage" : "flat",
      bearer_type: effectiveBearerType,
      subaccounts:
        split?.type === "percentage" && Array.isArray(split?.subaccounts)
          ? split.subaccounts.map((s: { subaccount?: string; subaccount_code?: string; share: number }) => ({
              subaccount: s.subaccount || s.subaccount_code,
              share: Math.round(Number(s.share)),
            }))
          : instructorSplits.map((v) => ({
              subaccount: v.subaccount,
              share: v.shareKobo,
            })),
    };
    const chosenBearerSub = split?.bearer_subaccount || bearer_subaccount;
    if (effectiveBearerType === "subaccount" && chosenBearerSub) {
      dynamicSplitPayload.bearer_subaccount = chosenBearerSub;
    }

    proxyPayload.split = dynamicSplitPayload;
    splitMode = "dynamic_split";
    (proxyPayload.metadata as Record<string, unknown>).dynamic_split = true;
  } else if (requestedSplitCode && platformCommissionKobo === 0) {
    proxyPayload.split_code = requestedSplitCode;
    splitMode = "split_group";
  } else if (paymentType === "individual" && (subaccount_code || instructorSplits[0]?.subaccount)) {
    const singleSub = subaccount_code || instructorSplits[0].subaccount;
    proxyPayload.subaccount_code = singleSub;
    proxyPayload.subaccount = singleSub;
    proxyPayload.transaction_charge = platformCommissionKobo;
    proxyPayload.bearer = "subaccount";
    splitMode = "single_subaccount";
  } else if (instructorSplits.length > 0) {
    proxyPayload.split = {
      type: "flat",
      bearer_type: effectiveBearerType,
      subaccounts: instructorSplits.map((v) => ({
        subaccount: v.subaccount,
        share: v.shareKobo,
      })),
    };
    splitMode = "dynamic_split";
    (proxyPayload.metadata as Record<string, unknown>).dynamic_split = true;
  } else {
    return res.status(400).json({
      success: false,
      message: "Either a saved pay group or instructor selection is required for payroll.",
    });
  }

  console.log(
    `[KeySafe Payroll] Initializing ${splitMode} checkout via KeySafe proxy (${instructorSplits.length} instructor(s), bearer=${effectiveBearerType}, total=${grandTotalKobo})`,
  );

  const keySafeInitUrls = [
    `${KEYSAFE_PROXY_BASE}/transaction/initialize?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/transaction/initialize?mode=live`,
    `${KEYSAFE_PROXY_BASE}/split-payment?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/split-payment?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/payments/split-payment?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/payments/paystack-split-init?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/initialize-split?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/payroll/initialize?mode=live`,
  ];

  for (const url of keySafeInitUrls) {
    try {
      const proxyRes = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: getKeySafeHeaders("live"),
        body: JSON.stringify(proxyPayload),
      });
      const proxyJson = await proxyRes.json().catch(() => ({}));
      const authUrl = proxyJson.authorization_url || proxyJson.data?.authorization_url;
      const accessCode = proxyJson.access_code || proxyJson.data?.access_code;
      if (proxyRes.ok && (accessCode || authUrl)) {
        const finalRef = proxyJson.reference || proxyJson.data?.reference || txReference;
        baseRun.reference = finalRef;
        savePayrollRunShared(finalRef, baseRun, {
          splitCode: requestedSplitCode && splitMode === "split_group" ? requestedSplitCode : undefined,
        });

        return res.json({
          success: true,
          paymentChannel: "checkout",
          authorization_url: authUrl,
          access_code: accessCode,
          reference: finalRef,
          splitMode,
          instructorSplits: instructorSplits.map((v) => ({
            subaccount: v.subaccount,
            share: v.shareKobo,
            amount: v.amount,
          })),
          subaccount_code: splitMode === "single_subaccount"
            ? subaccount_code || instructorSplits[0]?.subaccount
            : undefined,
          split_code: splitMode === "split_group" ? requestedSplitCode : undefined,
          netSalariesTotal,
          platformFee,
          grandTotal,
          mode: "live",
          delegated: true,
        });
      }
      if (proxyJson.detail?.message || proxyJson.message) {
        lastErrorMessage = proxyJson.detail?.message || proxyJson.message;
      }
    } catch (proxyErr) {
      console.warn(`[KeySafe Payroll] Proxy notice on ${url}:`, proxyErr);
    }
  }

  return res.status(400).json({
    success: false,
    message: lastErrorMessage,
  });
});

// --- 5d. POST /api/paystack/webhook ---
// Listens for charge.success events from Paystack, verifies HMAC-SHA512 signature
// (or independently verifies transaction reference with Paystack/KeySafe if webhook secret is unset),
// marks payroll runs confirmed, and automatically issues digital payslips.
app.post("/api/paystack/webhook", async (req, res) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const sigCheck = verifyPaystackWebhookSignature(
      authReq.rawBody,
      String(req.headers["x-paystack-signature"] || ""),
    );
    if (sigCheck.reason === "hmac_invalid") {
      console.warn("[Paystack Webhook] Rejected request with invalid x-paystack-signature.");
      return res.status(401).json({ received: false, error: "Invalid webhook signature" });
    }

    const event = req.body;
    if (event?.event === "charge.success" && event?.data) {
      const tx = event.data;
      const incomingRef = String(tx.reference || "").trim();

      // If no local Paystack webhook secret is configured, independently confirm the transaction
      // via KeySafe / Paystack verify API so forged webhook payloads cannot mark runs paid.
      if (sigCheck.reason === "secret_unconfigured") {
        if (!incomingRef) {
          return res.status(400).json({ received: false, error: "Missing transaction reference" });
        }
        let remotelyConfirmed = false;
        const verifyUrls = [
          `${KEYSAFE_PROXY_BASE}/api/transaction/verify/${encodeURIComponent(incomingRef)}?mode=live`,
          `${KEYSAFE_PROXY_BASE}/transaction/verify/${encodeURIComponent(incomingRef)}?mode=live`,
        ];
        for (const vUrl of verifyUrls) {
          try {
            const vRes = await fetch(vUrl, {
              headers: getKeySafeHeaders("live"),
              signal: AbortSignal.timeout(10_000),
            });
            const vJson = await vRes.json().catch(() => ({}));
            const vData = vJson.data || vJson;
            if (vRes.ok && vData?.status === "success") {
              remotelyConfirmed = true;
              break;
            }
          } catch {
            /* try next */
          }
        }
        if (!remotelyConfirmed) {
          console.warn(`[Paystack Webhook] Unverified charge.success rejected for ref ${incomingRef}.`);
          return res.status(401).json({ received: false, error: "Webhook could not be verified" });
        }
      }

      const incomingSplitCode = String(tx.split?.split_code || tx.metadata?.split_code || "");
      const receiverBankAcct = String(
        tx.authorization?.receiver_bank_account_number || "",
      );

      let matchedRef = incomingRef;
      let run = incomingRef ? await getPayrollRunShared(incomingRef) : undefined;
      if (!run && incomingSplitCode) {
        const mappedRef = await getPayrollRefBySplitShared(incomingSplitCode);
        if (mappedRef) {
          matchedRef = mappedRef;
          run = await getPayrollRunShared(mappedRef);
        }
      }
      if (!run && receiverBankAcct) {
        const mappedRef = await getPayrollRefByDvaShared(receiverBankAcct);
        if (mappedRef) {
          matchedRef = mappedRef;
          run = await getPayrollRunShared(mappedRef);
        }
      }

      if (run) {
        const paidAt = tx.paid_at || new Date().toISOString();
        run.status = "success";
        run.webhookConfirmed = true;
        run.paidAt = paidAt;
        if (run.payslips.length === 0) {
          run.payslips = buildDigitalPayslips(run, "webhook", paidAt);
        }
        savePayrollRunShared(matchedRef, run);
        console.log(
          `[Paystack Webhook] charge.success confirmed for ${matchedRef}; generated ${run.payslips.length} digital payslips.`,
        );
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error("[Paystack Webhook] Error processing event:", err);
    return res.status(200).json({ received: true });
  }
});

// --- 5e. GET /api/paystack/payroll/status/:reference ---
// Returns webhook-confirmed status + generated digital payslips, or actively verifies via KeySafe URL Proxy.
app.get("/api/paystack/payroll/status/:reference", requireAuth, async (req, res) => {
  const { reference } = req.params;
  const run = await getPayrollRunShared(reference);

  if (run?.status === "success") {
    return res.json({
      success: true,
      status: "success",
      webhookConfirmed: run.webhookConfirmed,
      paidAt: run.paidAt,
      splitCode: run.splitCode,
      settlementSchedule: "Next business day direct bank settlement",
      payslips: run.payslips,
    });
  }

  const keySafeVerifyUrls = [
    `${KEYSAFE_PROXY_BASE}/api/transaction/verify/${encodeURIComponent(reference)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/transaction/verify/${encodeURIComponent(reference)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/verify/${encodeURIComponent(reference)}?mode=live`,
  ];

  for (const url of keySafeVerifyUrls) {
    try {
      const verifyRes = await fetch(url, {
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(15000),
      });
      const verifyJson = await verifyRes.json().catch(() => ({}));
      const txData = verifyJson.data || verifyJson;
      if (verifyRes.ok && txData?.status === "success") {
        const paidAt = txData.paid_at || new Date().toISOString();
        if (run) {
          run.status = "success";
          run.paidAt = paidAt;
          if (run.payslips.length === 0) {
            run.payslips = buildDigitalPayslips(run, "verification", paidAt);
          }
          savePayrollRunShared(reference, run);
        }
        return res.json({
          success: true,
          status: "success",
          webhookConfirmed: Boolean(run?.webhookConfirmed),
          paidAt,
          splitCode: run?.splitCode,
          settlementSchedule: "Next business day direct bank settlement",
          payslips: run?.payslips || [],
        });
      }
    } catch {
      // try next KeySafe endpoint
    }
  }

  // For bank transfer virtual accounts, match incoming verified transaction through KeySafe URL Proxy
  if (run?.paymentChannel === "bank_transfer" && run.dedicatedAccount?.customerCode) {
    const keySafeTxListUrls = [
      `${KEYSAFE_PROXY_BASE}/transaction?status=success&perPage=20&mode=live`,
      `${KEYSAFE_PROXY_BASE}/api/transaction?status=success&perPage=20&mode=live`,
    ];
    for (const txListUrl of keySafeTxListUrls) {
      try {
        const txListRes = await fetch(txListUrl, {
          headers: getKeySafeHeaders("live"),
          signal: AbortSignal.timeout(15000),
        });
        const txListJson = await txListRes.json().catch(() => ({}));
        if (txListRes.ok && Array.isArray(txListJson.data)) {
          const runCreatedMs = new Date(run.createdAt).getTime() - 10000;
          const match = txListJson.data.find((tx: {
            amount?: number;
            paid_at?: string;
            created_at?: string;
            split?: { split_code?: string };
            customer?: { customer_code?: string; email?: string };
          }) => {
            const txTime = new Date(tx.paid_at || tx.created_at || 0).getTime();
            const matchesSplit =
              run.splitCode && tx.split?.split_code === run.splitCode;
            const matchesCustomer =
              tx.customer?.customer_code === run.dedicatedAccount?.customerCode ||
              (tx.customer?.email || "").toLowerCase() === run.payerEmail.toLowerCase();
            const matchesAmount = Number(tx.amount || 0) >= run.grandTotalKobo;
            return (matchesSplit || matchesCustomer) && matchesAmount && txTime >= runCreatedMs;
          });

          if (match) {
            const paidAt = match.paid_at || new Date().toISOString();
            run.status = "success";
            run.paidAt = paidAt;
            if (run.payslips.length === 0) {
              run.payslips = buildDigitalPayslips(run, "verification", paidAt);
            }
            savePayrollRunShared(reference, run);
            return res.json({
              success: true,
              status: "success",
              webhookConfirmed: Boolean(run.webhookConfirmed),
              paidAt,
              splitCode: run.splitCode,
              settlementSchedule: "Next business day direct bank settlement",
              payslips: run.payslips,
            });
          }
        }
      } catch {
        // continue
      }
    }
  }

  return res.json({
    success: true,
    status: run?.status || "initialized",
    webhookConfirmed: false,
    payslips: run?.payslips || [],
  });
});

// --- 5f. POST /api/paystack/payroll/issue-payslips ---
// Generates digital payslips idempotently after a verified payroll transaction.
app.post("/api/paystack/payroll/issue-payslips", requireAuth, async (req, res) => {
  const {
    reference,
    orgId = "",
    organizationName = "School Payroll",
    payerEmail = "",
    currency = "NGN",
    payPeriod = "",
    recipients = [],
    paidAt,
  } = req.body;

  if (!reference || !Array.isArray(recipients) || recipients.length === 0) {
    return res.status(400).json({ success: false, message: "Reference and recipients are required." });
  }

  const existing = await getPayrollRunShared(reference);
  if (existing && existing.payslips.length > 0) {
    return res.json({
      success: true,
      webhookConfirmed: existing.webhookConfirmed,
      payslips: existing.payslips,
    });
  }

  const syntheticRun: ServerPayrollRun = existing || {
    reference,
    orgId,
    organizationName,
    payerEmail,
    paymentType: recipients.length > 1 ? "group" : "individual",
    paymentChannel: "checkout",
    currency,
    netSalariesTotal: recipients.reduce((s: number, r: ServerPayrollRecipient) => s + Number(r.amount || 0), 0),
    feePerStaff: 0,
    platformFee: 0,
    grandTotal: recipients.reduce((s: number, r: ServerPayrollRecipient) => s + Number(r.amount || 0), 0),
    grandTotalKobo: 0,
    payPeriod,
    recipients,
    status: "success",
    webhookConfirmed: false,
    paidAt: paidAt || new Date().toISOString(),
    createdAt: new Date().toISOString(),
    payslips: [],
  };

  syntheticRun.status = "success";
  syntheticRun.payslips = buildDigitalPayslips(syntheticRun, "checkout", paidAt);
  savePayrollRunShared(reference, syntheticRun);

  return res.json({
    success: true,
    webhookConfirmed: syntheticRun.webhookConfirmed,
    payslips: syntheticRun.payslips,
  });
});

// --- 6. GET /api/paystack/verify/:reference ---
app.get("/api/paystack/verify/:reference", async (req, res) => {
  const { reference } = req.params;

  const verifyUrls = [
    `${KEYSAFE_PROXY_BASE}/api/transaction/verify/${encodeURIComponent(reference)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/transaction/verify/${encodeURIComponent(reference)}?mode=live`,
    `${KEYSAFE_PROXY_BASE}/api/paystack/verify/${encodeURIComponent(reference)}?mode=live`,
  ];

  for (const url of verifyUrls) {
    try {
      const proxyRes = await fetch(url, {
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(15000),
      });
      const proxyJson = await proxyRes.json().catch(() => ({}));
      const txData = proxyJson.data || proxyJson;
      if (proxyRes.ok && (proxyJson.status || txData?.status)) {
        return res.json({
          success: true,
          status: txData.status,
          amount: typeof txData.amount === "number" ? txData.amount / 100 : undefined,
          currency: txData.currency,
          subaccount: txData.subaccount,
          split: txData.split,
          metadata: txData.metadata,
          paid_at: txData.paid_at,
          data: txData,
        });
      }
    } catch {
      // continue to next KeySafe verify endpoint
    }
  }

  return res.status(400).json({ success: false, message: "Verification failed." });
});

// --- LiveKit Token helper & endpoints (strictly via keysafe-ntia.onrender.com without fallbacks) ---
const KEYSAFE_LIVEKIT_TOKEN_URL = `${KEYSAFE_PROXY_BASE}/api/livekit/token`;

const FIRESTORE_PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID ||
  process.env.FIREBASE_PROJECT_ID ||
  "backpack-9e1e0";

const getFirestoreRoomDocKey = (roomName: string): string =>
  sanitizeWebRtcRoom(roomName).replace(/[/#?[\]*]+/g, "_").slice(0, 120) || "default_room";

const firestoreRoomStatusCache = new Map<
  string,
  { status: "active" | "ended" | null; startedAt?: number; endedAt?: number; updatedAt: number; fetchedAt: number }
>();
const inFlightFirestoreRoomReads = new Map<
  string,
  Promise<{ status: "active" | "ended" | null; startedAt?: number; endedAt?: number; updatedAt: number } | null>
>();

async function readFirestoreRoomStatus(
  roomName: string,
): Promise<{ status: "active" | "ended" | null; startedAt?: number; endedAt?: number; updatedAt: number } | null> {
  const roomKey = getFirestoreRoomDocKey(roomName);
  const now = Date.now();
  const cached = firestoreRoomStatusCache.get(roomKey);
  if (cached && now - cached.fetchedAt < 5_000) {
    return cached;
  }
  const existingPromise = inFlightFirestoreRoomReads.get(roomKey);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIRESTORE_PROJECT_ID)}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(roomKey)}`;
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(4000),
      });
      if (res.status === 404) {
        const entry = { status: null, updatedAt: now, fetchedAt: now };
        firestoreRoomStatusCache.set(roomKey, entry);
        return entry;
      }
      if (!res.ok) return null;
      const doc = (await res.json().catch(() => null)) as {
        fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number }>;
      } | null;
      const fields = doc?.fields || {};
      const rawStatus = fields.status?.stringValue;
      const status: "active" | "ended" | null =
        rawStatus === "active" || rawStatus === "ended" ? rawStatus : null;
      const parseNum = (f?: { integerValue?: string; doubleValue?: number }): number | undefined => {
        if (!f) return undefined;
        if (typeof f.doubleValue === "number" && Number.isFinite(f.doubleValue)) return f.doubleValue;
        if (typeof f.integerValue === "string") {
          const n = Number(f.integerValue);
          if (Number.isFinite(n)) return n;
        }
        return undefined;
      };
      const entry = {
        status,
        startedAt: parseNum(fields.startedAt),
        endedAt: parseNum(fields.endedAt),
        updatedAt: parseNum(fields.updatedAt) || now,
        fetchedAt: now,
      };
      firestoreRoomStatusCache.set(roomKey, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inFlightFirestoreRoomReads.delete(roomKey);
    }
  })();

  inFlightFirestoreRoomReads.set(roomKey, task);
  return task;
}

async function writeFirestoreRoomStatus(
  roomName: string,
  payload: {
    status: "active" | "ended";
    startedAt?: number;
    endedAt?: number | null;
    updatedAt?: number;
    courseId?: string;
    eventId?: string;
  },
): Promise<void> {
  const roomKey = getFirestoreRoomDocKey(roomName);
  const now = payload.updatedAt ?? Date.now();
  firestoreRoomStatusCache.set(roomKey, {
    status: payload.status,
    startedAt: payload.startedAt,
    endedAt: payload.endedAt ?? undefined,
    updatedAt: now,
    fetchedAt: now,
  });
  try {
    const fields: Record<string, unknown> = {
      roomName: { stringValue: sanitizeWebRtcRoom(roomName) || roomKey },
      status: { stringValue: payload.status },
      updatedAt: { integerValue: String(Math.round(now)) },
      lastActivityAt: { integerValue: String(Math.round(now)) },
    };
    const updateMask = ["roomName", "status", "updatedAt", "lastActivityAt"];
    if (typeof payload.startedAt === "number" && Number.isFinite(payload.startedAt)) {
      fields.startedAt = { integerValue: String(Math.round(payload.startedAt)) };
      updateMask.push("startedAt");
    }
    if (typeof payload.endedAt === "number" && Number.isFinite(payload.endedAt)) {
      fields.endedAt = { integerValue: String(Math.round(payload.endedAt)) };
      updateMask.push("endedAt");
    } else if (payload.endedAt === null) {
      fields.endedAt = { nullValue: null };
      updateMask.push("endedAt");
    }
    if (payload.courseId) {
      fields.courseId = { stringValue: payload.courseId };
      updateMask.push("courseId");
    }
    if (payload.eventId) {
      fields.eventId = { stringValue: payload.eventId };
      updateMask.push("eventId");
    }
    const maskParams = updateMask
      .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
      .join("&");
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIRESTORE_PROJECT_ID)}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(roomKey)}?${maskParams}`;
    await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ fields }),
    });
  } catch {
    /* non-fatal Firestore sync */
  }
}

async function writeFirestoreBreakoutState(
  mainRoom: string,
  snapshot: unknown,
  extraEvent?: Record<string, unknown>,
): Promise<void> {
  const roomKey = getFirestoreRoomDocKey(mainRoom);
  const now = Date.now();
  try {
    const fields: Record<string, unknown> = {
      roomName: { stringValue: sanitizeWebRtcRoom(mainRoom) || roomKey },
      breakoutStateJson: { stringValue: JSON.stringify(snapshot) },
      updatedAt: { integerValue: String(Math.round(now)) },
      lastActivityAt: { integerValue: String(Math.round(now)) },
    };
    const updateMask = ["roomName", "breakoutStateJson", "updatedAt", "lastActivityAt"];

    const eventType = typeof extraEvent?.type === "string" ? extraEvent.type : "";
    if (eventType === "breakout-broadcast" && extraEvent?.broadcast) {
      fields.breakoutBroadcastJson = { stringValue: JSON.stringify(extraEvent.broadcast) };
      updateMask.push("breakoutBroadcastJson");
    }
    if (eventType === "breakout-rooms-deleted") {
      fields.breakoutDeletedAt = { integerValue: String(Math.round(now)) };
      fields.breakoutBroadcastJson = { nullValue: null };
      updateMask.push("breakoutDeletedAt", "breakoutBroadcastJson");
    }

    const maskParams = updateMask
      .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
      .join("&");
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIRESTORE_PROJECT_ID)}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(roomKey)}?${maskParams}`;
    await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({ fields }),
    });
  } catch {
    /* non-fatal Firestore sync */
  }
}

type LiveKitTokenSuccessPayload = {
  success: true;
  token: string;
  wsUrl: string;
  livekitUrl: string;
  roomName: string;
  room: string;
  identity: string;
};

type LiveKitTokenErrorPayload = {
  success: false;
  token: null;
  wsUrl: null;
  livekitUrl: null;
  roomName: string;
  error: string;
};

type LiveKitTokenResult = LiveKitTokenSuccessPayload | LiveKitTokenErrorPayload;

// Bounded per-identity LiveKit token cache so reconnects, page refreshes, and retries hit KeySafe 0 times
const liveKitTokenCache = new ByteBoundedLruCache<LiveKitTokenSuccessPayload>({
  maxEntries: 5000,
  maxBytes: 12 * 1024 * 1024,
  defaultTtlMs: 15 * 60 * 1000,
  sizeOf: (v) => (v.token.length + v.wsUrl.length + v.roomName.length + v.identity.length) * 2 + 128,
});
const inFlightLiveKitTokens = new Map<string, Promise<LiveKitTokenResult>>();
// Concurrency pacing gate to KeySafe (14 parallel lanes, up to 1,000 queued joins) prevents Render burst timeouts
const keySafeTokenSemaphore = new AsyncSemaphore(14, 1000);

function resolveJwtCacheTtlMs(jwt: string): number {
  const MAX_CACHE_TTL_MS = 20 * 60 * 1000;
  const SAFETY_MARGIN_MS = 5 * 60 * 1000;
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3) return 10 * 60 * 1000;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: unknown };
    const expSec = Number(payload?.exp);
    if (!Number.isFinite(expSec) || expSec <= 0) return 10 * 60 * 1000;
    const remainingMs = expSec * 1000 - Date.now() - SAFETY_MARGIN_MS;
    if (remainingMs < 60_000) return 0;
    return Math.min(MAX_CACHE_TTL_MS, remainingMs);
  } catch {
    return 10 * 60 * 1000;
  }
}

async function resolveLiveKitTokenPayload(params: {
  roomName: string;
  participantName: string;
  role: string;
  isGuestSpeaker: boolean;
  isGuest: boolean;
  isHost?: boolean;
  identity?: string;
  cameraOrientation?: "landscape" | "portrait";
}): Promise<LiveKitTokenResult> {
  const effectiveRoom = params.roomName || "backpack-live-class";
  const effectiveName = (params.participantName || "Guest Participant").trim();
  const hasStableIdentity = Boolean((params.identity || "").trim());
  const participantIdentity =
    (params.identity || "").trim() ||
    `${params.isGuest ? "guest_" : ""}${(effectiveName || "user").replace(/[^a-zA-Z0-9_-]/g, "_")}_${Math.random().toString(36).substring(2, 7)}`;

  const effectiveRole = params.isGuestSpeaker ? "guest_speaker" : params.role;
  const orientation: "landscape" | "portrait" =
    params.cameraOrientation === "portrait" ? "portrait" : "landscape";
  const cacheKey = hasStableIdentity
    ? `${effectiveRoom}::${participantIdentity}::${effectiveRole}::${Boolean(params.isHost) ? "1" : "0"}::${orientation}::${effectiveName.slice(0, 80)}`
    : null;

  if (cacheKey) {
    const cached = liveKitTokenCache.get(cacheKey);
    if (cached) {
      return cached;
    }
    const existingInFlight = inFlightLiveKitTokens.get(cacheKey);
    if (existingInFlight) {
      return existingInFlight;
    }
  }

  const participantAttributes: Record<string, string> = {
    bp_name: effectiveName.slice(0, 80),
    bp_role: String(effectiveRole || "student").slice(0, 40),
    bp_speaker: params.isGuestSpeaker ? "1" : "0",
    bp_guest: params.isGuest ? "1" : "0",
    bp_orient: orientation,
  };
  const participantMetadata = JSON.stringify({
    displayName: effectiveName.slice(0, 80),
    role: effectiveRole,
    isGuestSpeaker: Boolean(params.isGuestSpeaker),
    isGuest: Boolean(params.isGuest),
    cameraOrientation: orientation,
  });

  // Mint LiveKit token strictly through keysafe-ntia.onrender.com without changing the API call
  const requestBody = JSON.stringify({
    room: effectiveRoom,
    roomName: effectiveRoom,
    identity: participantIdentity,
    participantName: effectiveName,
    name: effectiveName,
    role: effectiveRole,
    isHost: Boolean(params.isHost),
    metadata: participantMetadata,
    attributes: participantAttributes,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true,
    canUpdateOwnMetadata: true,
  });

  const executeRelay = async (): Promise<LiveKitTokenResult> => {
    let lastError = "Unable to reach KeySafe LiveKit API";
    const maxAttempts = 3;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const acquirePromise = keySafeTokenSemaphore.tryAcquire();
      if (!acquirePromise) {
        return {
          success: false,
          token: null,
          wsUrl: null,
          livekitUrl: null,
          roomName: effectiveRoom,
          error: "Live call join queue is temporarily full. Please retry in a moment.",
        };
      }

      let retryAfterMs: number | null = null;
      let shouldRetry = false;
      const release = await acquirePromise;
      try {
        const timeoutMs = attempt === 0 ? 18000 : 15000;
        const response = await fetch(KEYSAFE_LIVEKIT_TOKEN_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          signal: AbortSignal.timeout(timeoutMs),
          body: requestBody,
        });
        lastKeySafeWarmPingAt = Date.now();
        const json = await response.json().catch(() => null);
        const targetUrl = json?.livekitUrl || json?.wsUrl;
        if (response.ok && json?.token && targetUrl) {
          const result: LiveKitTokenSuccessPayload = {
            success: true,
            token: String(json.token),
            wsUrl: String(targetUrl),
            livekitUrl: String(targetUrl),
            roomName: effectiveRoom,
            room: effectiveRoom,
            identity: String(json.identity || participantIdentity),
          };
          if (cacheKey) {
            const ttlMs = resolveJwtCacheTtlMs(result.token);
            if (ttlMs > 0) {
              liveKitTokenCache.set(cacheKey, result, ttlMs);
            }
          }
          return result;
        }
        lastError = json?.error || json?.detail || `KeySafe LiveKit token request failed (${response.status})`;
        const isRetryableStatus =
          response.status === 429 || response.status === 408 || response.status >= 500;
        if (attempt < maxAttempts - 1 && isRetryableStatus) {
          shouldRetry = true;
          const retryHeader = Number(response.headers.get("retry-after"));
          if (Number.isFinite(retryHeader) && retryHeader > 0) {
            retryAfterMs = Math.min(4000, Math.round(retryHeader * 1000));
          }
        } else {
          return {
            success: false,
            token: null,
            wsUrl: null,
            livekitUrl: null,
            roomName: effectiveRoom,
            error: lastError,
          };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Unable to reach KeySafe LiveKit API";
        console.warn(`[LiveKit Token] KeySafe relay attempt ${attempt + 1} error:`, err);
        if (attempt < maxAttempts - 1) {
          shouldRetry = true;
        }
      } finally {
        release();
      }

      if (shouldRetry) {
        const baseBackoff = attempt === 0 ? 350 : 1100;
        const jitter = Math.floor(Math.random() * (attempt === 0 ? 350 : 700));
        const waitMs = retryAfterMs ?? baseBackoff + jitter;
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }

    return {
      success: false,
      token: null,
      wsUrl: null,
      livekitUrl: null,
      roomName: effectiveRoom,
      error: lastError,
    };
  };

  if (!cacheKey) {
    return executeRelay();
  }

  const task = executeRelay().finally(() => {
    if (inFlightLiveKitTokens.get(cacheKey) === task) {
      inFlightLiveKitTokens.delete(cacheKey);
    }
  });
  inFlightLiveKitTokens.set(cacheKey, task);
  return task;
}

// --- Gemini AI Proxy (strictly via keysafe-ntia.onrender.com without fallbacks) ---
app.use(["/api/gemini", "/api/ai"], requireAuth, async (req, res) => {
  try {
    const targetUrl = `${KEYSAFE_PROXY_BASE}${req.originalUrl}`;
    const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
    const upstreamRes = await fetch(targetUrl, {
      method: req.method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
      signal: AbortSignal.timeout(45000),
    });
    const contentType = upstreamRes.headers.get("content-type") || "application/json";
    const text = await upstreamRes.text();
    res.status(upstreamRes.status).setHeader("Content-Type", contentType).send(text);
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : "Unable to reach KeySafe Gemini AI API",
    });
  }
});

const HOST_CALLER_ROLES = new Set([
  "instructor",
  "teacher",
  "organization",
  "org_admin",
  "admin",
  "host",
  "organizer",
  "super_admin",
]);

const isAuthorizedHostCaller = (
  role: string,
  isGuestSpeaker: boolean,
  explicitHostFlag?: boolean,
  isEventRoom?: boolean,
): boolean => {
  if (isGuestSpeaker) return false;
  const lower = (role || "").trim().toLowerCase();
  if (lower === "student" || lower === "guest" || lower === "attendee") return false;
  if (isEventRoom) {
    if (lower === "instructor" || lower === "teacher") {
      return Boolean(explicitHostFlag);
    }
  }
  if (HOST_CALLER_ROLES.has(lower)) return true;
  return Boolean(explicitHostFlag);
};

app.post("/api/livekit/token", async (req, res) => {
  try {
    const requestedRoom = String(req.body.roomName || req.body.room || "backpack-live-class").trim();
    const effectiveName = String(req.body.participantName || req.body.name || "Guest Participant").trim();
    const role = String(req.body.role || (req.body.isGuestSpeaker ? "guest_speaker" : "student"));
    const isGuestSpeaker = Boolean(req.body.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
    const isGuest = Boolean(req.body.isGuest || !req.body.identity || String(req.body.identity).startsWith("guest_"));
    const identity = req.body.identity ? String(req.body.identity) : undefined;
    const explicitHost = req.body.isHost === true || req.body.isHost === "1";
    const courseId = req.body.courseId ? String(req.body.courseId).trim() : undefined;
    const eventId = req.body.eventId ? String(req.body.eventId).trim() : undefined;
    const cleanRoom = sanitizeWebRtcRoom(requestedRoom) || "backpack-live-class";
    const canonicalEntityRoom = resolveCanonicalEntityRoom(cleanRoom, { courseId, eventId });
    const existingMeta = roomMetaMap.get(canonicalEntityRoom);
    const isEventRoom = Boolean(eventId || canonicalEntityRoom.startsWith("evt-") || existingMeta?.isEventRoom);
    const isHostCaller = isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom);

    const userIdParam = req.body.userId ? String(req.body.userId).trim() : undefined;
    const rawUserIdParam = req.body.rawUserId ? String(req.body.rawUserId).trim() : undefined;
    const rawOrientation = String(req.body.cameraOrientation || "").trim().toLowerCase();
    const cameraOrientation: "landscape" | "portrait" | undefined =
      rawOrientation === "portrait" || rawOrientation === "landscape"
        ? (rawOrientation as "landscape" | "portrait")
        : undefined;

    // Duplicate-join prevention for LiveKit calls is enforced natively across all nodes by
    // LiveKit Cloud's distributed DUPLICATE_IDENTITY handling (using deterministic account identities),
    // eliminating single-instance RAM lockouts (roomActiveEmailsMap 409 races) at scale.

    if (isHostCaller) {
      if (!(req as AuthenticatedRequest).authUser) {
        return res.status(401).json({
          success: false,
          error: "Authentication is required to start or join a live room as host.",
        });
      }
      await activateSingleEntityRoom(canonicalEntityRoom, { courseId, eventId });
    } else {
      const isAdmittedInWaitingRoom =
        isParticipantAdmittedOnServer(canonicalEntityRoom, rawUserIdParam) ||
        isParticipantAdmittedOnServer(canonicalEntityRoom, userIdParam) ||
        isParticipantAdmittedOnServer(canonicalEntityRoom, identity);

      // Hydrate room status from durable Firestore state when local RAM cache is missing or cold
      // (multi-instance autoscaling or server restart).
      let effectiveStatus = existingMeta?.status;
      if (!effectiveStatus) {
        const cloudStatus = await readFirestoreRoomStatus(canonicalEntityRoom);
        if (cloudStatus?.status) {
          effectiveStatus = cloudStatus.status;
          roomMetaMap.set(canonicalEntityRoom, {
            status: cloudStatus.status,
            startedAt: cloudStatus.startedAt || cloudStatus.updatedAt,
            endedAt: cloudStatus.endedAt,
            updatedAt: cloudStatus.updatedAt,
            isEventRoom,
          });
        }
      }

      if (effectiveStatus === "ended") {
        return res.status(403).json({
          token: null,
          wsUrl: null,
          livekitUrl: null,
          roomName: canonicalEntityRoom,
          status: "ENDED",
          error: "This live session has been ended by the host.",
        });
      }
      if (!isAdmittedInWaitingRoom && effectiveStatus !== "active") {
        return res.status(403).json({
          token: null,
          wsUrl: null,
          livekitUrl: null,
          roomName: canonicalEntityRoom,
          status: "INACTIVE_STUDENT_REJECTED",
          error: isEventRoom ? "Waiting for host to enter the event room." : "Session has not been started or restarted by the host yet.",
        });
      }
    }

    const payload = await resolveLiveKitTokenPayload({
      roomName: canonicalEntityRoom,
      participantName: effectiveName,
      role,
      isGuestSpeaker,
      isGuest,
      isHost: isHostCaller,
      identity,
      cameraOrientation,
    });
    if (!payload.token || !payload.livekitUrl) {
      return res.status(502).json(payload);
    }
    const wasAlreadyActive = liveKitActiveRooms.has(canonicalEntityRoom);
    liveKitActiveRooms.add(canonicalEntityRoom);
    if (!wasAlreadyActive) {
      scheduleRoomStateFlush();
    }
    const issuedNow = Date.now();
    let roomIssuances = recentLiveKitTokenIssuances.get(canonicalEntityRoom);
    if (!roomIssuances) {
      roomIssuances = new Map<string, number>();
      recentLiveKitTokenIssuances.set(canonicalEntityRoom, roomIssuances);
    }
    const issuedKey = String(payload.identity || identity || userIdParam || effectiveName);
    roomIssuances.set(issuedKey, issuedNow);
    if (roomIssuances.size > 5000) {
      const oldestKey = roomIssuances.keys().next().value;
      if (oldestKey) roomIssuances.delete(oldestKey);
    }
    return res.status(200).json({
      ...payload,
      participantHintCount: roomIssuances.size,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

app.post("/api/livekit/create-url", async (req, res) => {
  try {
    const effectiveRoom = sanitizeWebRtcRoom(String(req.body?.roomName || req.body?.room || "backpack-live-class")) || "backpack-live-class";
    const effectiveName = String(req.body?.participantName || req.body?.name || "Instructor").trim();
    const role = String(req.body?.role || "instructor");
    const courseId = req.body?.courseId ? String(req.body.courseId) : undefined;

    const tokenPayload = await resolveLiveKitTokenPayload({
      roomName: effectiveRoom,
      participantName: effectiveName,
      role,
      isGuestSpeaker: role === "guest_speaker" || role === "speaker",
      isGuest: false,
    });

    const params = new URLSearchParams();
    if (courseId) params.set("courseId", courseId);
    const joinPath = `/live/${effectiveRoom}${params.toString() ? `?${params.toString()}` : ""}`;

    return res.status(200).json({
      success: true,
      url: joinPath,
      joinUrl: joinPath,
      roomName: effectiveRoom,
      token: tokenPayload.token || undefined,
      wsUrl: tokenPayload.wsUrl || null,
      livekitUrl: tokenPayload.livekitUrl || null,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

// --- In-memory Short Link Registry (zero Firestore quota) ---
interface ShortLiveLinkRecord {
  code: string;
  roomName: string;
  courseId: string | null;
  eventId: string | null;
  fullSpeakerPath: string;
  fullAttendeePath: string;
  updatedAt: number;
}

const shortLiveLinkRegistry = new ByteBoundedLruCache<ShortLiveLinkRecord>({
  maxEntries: 5000,
  maxBytes: 4 * 1024 * 1024,
  defaultTtlMs: 30 * 24 * 3600 * 1000,
  sizeOf: (r) => JSON.stringify(r).length * 2,
});

app.post("/api/livekit/short-link", (req, res) => {
  const { code, roomName, courseId, eventId, fullSpeakerPath, fullAttendeePath } = req.body || {};
  const cleanCode = String(code || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleanCode || !roomName) {
    return res.status(400).json({ success: false, message: "code and roomName are required" });
  }
  const record: ShortLiveLinkRecord = {
    code: cleanCode,
    roomName: String(roomName),
    courseId: courseId ? String(courseId) : null,
    eventId: eventId ? String(eventId) : null,
    fullSpeakerPath: String(fullSpeakerPath || `/live/${roomName}?role=speaker`),
    fullAttendeePath: String(fullAttendeePath || `/live/${roomName}`),
    updatedAt: Date.now(),
  };
  shortLiveLinkRegistry.set(cleanCode, record);
  const fsDocId = `__shortlink_${cleanCode.slice(0, 64)}`;
  void fetch(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIRESTORE_PROJECT_ID)}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(fsDocId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        fields: {
          payloadJson: { stringValue: JSON.stringify(record) },
          updatedAt: { integerValue: String(record.updatedAt) },
        },
      }),
    },
  ).catch(() => {});
  return res.json({ success: true, record });
});

app.get("/api/livekit/short-link/:code", async (req, res) => {
  const cleanCode = String(req.params.code || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  let record = shortLiveLinkRegistry.get(cleanCode);
  if (!record && cleanCode) {
    try {
      const fsDocId = `__shortlink_${cleanCode.slice(0, 64)}`;
      const fsRes = await fetch(
        `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIRESTORE_PROJECT_ID)}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(fsDocId)}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(4000),
        },
      );
      if (fsRes.ok) {
        const doc = (await fsRes.json().catch(() => null)) as {
          fields?: { payloadJson?: { stringValue?: string } };
        } | null;
        const raw = doc?.fields?.payloadJson?.stringValue;
        if (raw) {
          const parsed = JSON.parse(raw) as ShortLiveLinkRecord;
          shortLiveLinkRegistry.set(cleanCode, parsed);
          record = parsed;
        }
      }
    } catch {
      /* ignore Firestore read fallback errors */
    }
  }
  if (!record) {
    return res.status(404).json({ success: false, message: "Short link not found" });
  }
  return res.json({ success: true, record });
});

// --- Backpack Zero-Firebase Real-Time Room State & WebRTC Signaling Engine ---
interface PeerClient {
  id: string;
  displayName: string;
  role: string;
  email?: string;
  sessionId?: string;
  inLiveCall?: boolean;
  isMuted: boolean;
  isVideoOff: boolean;
  isScreenSharing?: boolean;
  handRaised: boolean;
  cameraOrientation?: "landscape" | "portrait";
  joinedAt: number;
  lastSeen: number;
  watcherOnly?: boolean;
  isHost?: boolean;
  res: express.Response;
}

interface ActiveRoomEmailClaim {
  email: string;
  sessionId: string;
  userId: string;
  identity?: string;
  claimedAt: number;
  lastSeen: number;
  sseConnected: boolean;
}

const LIVE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeLiveEmail = (raw?: unknown): string | undefined => {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.trim().toLowerCase().slice(0, 254);
  if (!cleaned || !LIVE_EMAIL_REGEX.test(cleaned)) return undefined;
  return cleaned;
};

const normalizeLiveSessionId = (raw?: unknown): string | undefined => {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned || undefined;
};

const sanitizeWebRtcRoom = (name: string): string => {
  return (name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const webrtcRooms = new Map<string, Map<string, PeerClient>>();
const roomActiveEmailsMap = new Map<string, Map<string, ActiveRoomEmailClaim>>();
const roomMetaMap = new Map<string, { status: "active" | "ended" | "empty"; startedAt: number; endedAt?: number; updatedAt: number; lastHostSeenAt?: number; isEventRoom?: boolean }>();
const activeEntityRoomMap = new Map<string, string>();
const liveKitActiveRooms = new Set<string>();
const recentLiveKitTokenIssuances = new Map<string, Map<string, number>>();

const pruneStaleRoomEmails = (room: string): void => {
  const emailMap = roomActiveEmailsMap.get(room);
  if (!emailMap || emailMap.size === 0) return;
  const now = Date.now();
  const roomPeers = webrtcRooms.get(room);

  for (const [emailKey, claim] of emailMap.entries()) {
    let hasOpenSse = false;
    if (roomPeers) {
      for (const peer of roomPeers.values()) {
        if (
          peer.email === emailKey &&
          (!peer.watcherOnly || peer.inLiveCall) &&
          (!claim.sessionId || peer.sessionId === claim.sessionId || peer.id === claim.userId)
        ) {
          hasOpenSse = true;
          break;
        }
      }
    }
    if (hasOpenSse) {
      claim.sseConnected = true;
      claim.lastSeen = now;
      continue;
    }
    const maxIdleMs = claim.sseConnected ? 3_000 : 12_000;
    if (now - claim.lastSeen > maxIdleMs) {
      emailMap.delete(emailKey);
    }
  }
  if (emailMap.size === 0) {
    roomActiveEmailsMap.delete(room);
  }
};

const hasDuplicateActiveEmailInRoom = (
  room: string,
  email?: string,
  sessionId?: string,
  userId?: string,
  identity?: string,
): boolean => {
  if (!room || !email) return false;
  pruneStaleRoomEmails(room);
  const existing = roomActiveEmailsMap.get(room)?.get(email);
  if (!existing) return false;
  if (sessionId && existing.sessionId === sessionId) return false;
  if (identity && existing.identity && existing.identity === identity) return false;
  if (userId && existing.userId && existing.userId === userId && !existing.sseConnected) return false;
  return true;
};

const claimRoomEmail = (
  room: string,
  email: string | undefined,
  sessionId: string,
  userId: string,
  identity?: string,
  sseConnected = false,
): void => {
  if (!room || !email) return;
  let emailMap = roomActiveEmailsMap.get(room);
  if (!emailMap) {
    emailMap = new Map<string, ActiveRoomEmailClaim>();
    roomActiveEmailsMap.set(room, emailMap);
  }
  const now = Date.now();
  const prev = emailMap.get(email);
  emailMap.set(email, {
    email,
    sessionId,
    userId,
    identity: identity || prev?.identity,
    claimedAt: prev && prev.sessionId === sessionId ? prev.claimedAt : now,
    lastSeen: now,
    sseConnected: sseConnected || Boolean(prev && prev.sessionId === sessionId && prev.sseConnected),
  });
};

const releaseRoomEmail = (
  room: string,
  email?: string,
  sessionId?: string,
  userId?: string,
): void => {
  if (!room) return;
  const emailMap = roomActiveEmailsMap.get(room);
  if (!emailMap || emailMap.size === 0) return;

  if (email) {
    const existing = emailMap.get(email);
    if (
      existing &&
      (!sessionId || existing.sessionId === sessionId || (userId && existing.userId === userId))
    ) {
      emailMap.delete(email);
    }
  } else if (sessionId || userId) {
    for (const [key, claim] of emailMap.entries()) {
      if ((sessionId && claim.sessionId === sessionId) || (userId && claim.userId === userId)) {
        emailMap.delete(key);
      }
    }
  }

  if (emailMap.size === 0) {
    roomActiveEmailsMap.delete(room);
  }
};

interface ServerWaitingParticipant {
  userId: string;
  name: string;
  email?: string;
  role: string;
  isGuestSpeaker?: boolean;
  requestedAt: number;
  status: "waiting" | "admitted" | "rejected";
  admittedAt?: number;
}

const roomWaitingMap = new Map<string, Map<string, ServerWaitingParticipant>>();

const MAX_ROOM_MODERATORS = 5;

interface ServerRoomModerator {
  id: string;
  userId?: string;
  displayName: string;
  grantedAt: number;
  grantedBy?: string;
}

const roomModeratorsMap = new Map<string, Map<string, ServerRoomModerator>>();

const normalizeModeratorMatchKey = (value?: string): string => {
  if (!value) return "";
  return String(value)
    .replace(/\s+-\s+[a-z0-9]{4,9}$/i, "")
    .trim()
    .toLowerCase();
};

const getRoomModerators = (room: string): ServerRoomModerator[] => {
  const mods = roomModeratorsMap.get(room);
  if (!mods) return [];
  return Array.from(mods.values()).sort((a, b) => a.grantedAt - b.grantedAt);
};

const isRoomModerator = (room: string, ...candidateIds: Array<string | undefined>): boolean => {
  const mods = roomModeratorsMap.get(room);
  if (!mods || mods.size === 0) return false;
  const cleanedCandidates = candidateIds
    .filter((v): v is string => Boolean(v && String(v).trim()))
    .map((v) => String(v).trim());
  if (cleanedCandidates.length === 0) return false;

  for (const mod of mods.values()) {
    const modIdLower = mod.id.toLowerCase();
    const modUserLower = (mod.userId || "").toLowerCase();
    const modClean = normalizeModeratorMatchKey(mod.id);
    for (const rawCand of cleanedCandidates) {
      const candLower = rawCand.toLowerCase();
      const candClean = normalizeModeratorMatchKey(rawCand);
      if (
        candLower === modIdLower ||
        (modUserLower && candLower === modUserLower) ||
        (modClean && candClean && modClean === candClean)
      ) {
        return true;
      }
    }
  }
  return false;
};

const hasOriginalHostPresentInRoom = (room: string, isEventRoom?: boolean): boolean => {
  const roomMap = webrtcRooms.get(room);
  if (roomMap) {
    for (const client of roomMap.values()) {
      if (client.isHost) return true;
      const r = (client.role || "").toLowerCase();
      if (isEventRoom) {
        if (
          r === "host" ||
          r === "organizer" ||
          r === "super_admin" ||
          r === "org_admin" ||
          r === "admin"
        ) {
          return true;
        }
      } else if (
        r === "instructor" ||
        r === "teacher" ||
        r === "organization" ||
        r === "org_admin" ||
        r === "admin" ||
        r === "host" ||
        r === "organizer" ||
        r === "super_admin"
      ) {
        return true;
      }
    }
  }
  const meta = roomMetaMap.get(room);
  if (meta?.status === "ended") return false;
  if (meta?.lastHostSeenAt && Date.now() - meta.lastHostSeenAt < 45_000) {
    return true;
  }
  return false;
};

const isActingHostModerator = (
  room: string,
  isEventRoom: boolean | undefined,
  ...candidateIds: Array<string | undefined>
): boolean => {
  if (hasOriginalHostPresentInRoom(room, isEventRoom)) return false;
  return isRoomModerator(room, ...candidateIds);
};

const isParticipantAdmittedOnServer = (room: string, userId?: string): boolean => {
  if (!userId) return false;
  const waiting = roomWaitingMap.get(room);
  if (!waiting) return false;
  const direct = waiting.get(userId);
  if (direct?.status === "admitted") return true;
  const lowerId = userId.toLowerCase();
  const cleanId = userId.replace(/\s+-\s+[a-z0-9]{4,9}$/i, "").trim().toLowerCase();
  for (const entry of waiting.values()) {
    if (entry.status !== "admitted") continue;
    const entryLower = entry.userId.toLowerCase();
    if (
      entryLower === lowerId ||
      entryLower === cleanId ||
      lowerId.startsWith(`${entryLower}_`) ||
      lowerId.startsWith(`${entryLower}-`) ||
      (entryLower.length > 20 && lowerId.startsWith(`${entryLower.slice(0, 24)}_`))
    ) {
      return true;
    }
  }
  return false;
};

const getRoomWaitingList = (room: string): ServerWaitingParticipant[] => {
  const waiting = roomWaitingMap.get(room);
  if (!waiting) return [];
  return Array.from(waiting.values())
    .filter((w) => w.status === "waiting")
    .sort((a, b) => a.requestedAt - b.requestedAt);
};

const getAllRoomWaitingEntries = (room: string): ServerWaitingParticipant[] => {
  const waiting = roomWaitingMap.get(room);
  if (!waiting) return [];
  return Array.from(waiting.values()).sort((a, b) => a.requestedAt - b.requestedAt);
};

const broadcastRoomEvent = (
  room: string,
  payload: Record<string, unknown>,
  excludePeerId?: string,
) => {
  const roomMap = webrtcRooms.get(room);
  if (!roomMap) return;
  for (const [peerId, client] of roomMap.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    writeSseEvent(client.res, payload);
  }
};

const hasActiveHostInRoom = (room: string, isEventRoom?: boolean): boolean => {
  const roomMap = webrtcRooms.get(room);
  if (roomMap) {
    for (const client of roomMap.values()) {
      if (client.isHost) return true;
      const r = (client.role || "").toLowerCase();
      if (isEventRoom) {
        if (
          r === "host" ||
          r === "organizer" ||
          r === "super_admin" ||
          r === "org_admin" ||
          r === "admin"
        ) {
          return true;
        }
      } else {
        if (
          r === "instructor" ||
          r === "teacher" ||
          r === "organization" ||
          r === "org_admin" ||
          r === "admin" ||
          r === "host" ||
          r === "organizer" ||
          r === "super_admin"
        ) {
          return true;
        }
      }
    }
  }
  const meta = roomMetaMap.get(room);
  if (meta?.status === "ended") return false;
  if (meta?.status === "active" && liveKitActiveRooms.has(room)) {
    return true;
  }
  if (meta?.lastHostSeenAt && Date.now() - meta.lastHostSeenAt < 30 * 60_000) {
    return true;
  }
  return false;
};

interface PersistedChatMessage {
  id: string;
  sender: string;
  senderId?: string;
  role?: string;
  text: string;
  time: string;
  createdAt: number;
  isSystem?: boolean;
}

interface PersistedTranscriptEntry {
  id: string;
  speaker: string;
  role: string;
  text: string;
  timestamp: string;
  createdAt: number;
  isFinal: boolean;
}

const CHAT_CACHE_FILE = path.join(os.tmpdir(), "backpack-live-chat-cache.json");
const TRANSCRIPT_CACHE_FILE = path.join(os.tmpdir(), "backpack-live-transcript-cache.json");
const ROOM_STATE_CACHE_FILE = path.join(os.tmpdir(), "backpack-live-rooms-cache.json");
const roomChatMessagesMap = new Map<string, PersistedChatMessage[]>();
const roomTranscriptEntriesMap = new Map<string, PersistedTranscriptEntry[]>();

// Restore active room state & admitted waiting-room entries across server restarts
try {
  if (fs.existsSync(ROOM_STATE_CACHE_FILE)) {
    const raw = fs.readFileSync(ROOM_STATE_CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw) as {
      roomMeta?: Record<string, { status: "active" | "ended" | "empty"; startedAt: number; endedAt?: number; updatedAt: number; lastHostSeenAt?: number; isEventRoom?: boolean }>;
      activeEntityRooms?: Record<string, string>;
      liveKitRooms?: string[];
      admittedWaiting?: Record<string, ServerWaitingParticipant[]>;
    };
    const cutoffMs = Date.now() - 12 * 60 * 60 * 1000;
    if (parsed?.roomMeta && typeof parsed.roomMeta === "object") {
      Object.entries(parsed.roomMeta).forEach(([rm, meta]) => {
        if (meta && meta.updatedAt >= cutoffMs) {
          roomMetaMap.set(rm, meta);
        }
      });
    }
    if (parsed?.activeEntityRooms && typeof parsed.activeEntityRooms === "object") {
      Object.entries(parsed.activeEntityRooms).forEach(([k, v]) => {
        if (typeof v === "string" && roomMetaMap.get(v)?.status === "active") {
          activeEntityRoomMap.set(k, v);
        }
      });
    }
    if (Array.isArray(parsed?.liveKitRooms)) {
      parsed.liveKitRooms.forEach((rm) => {
        if (typeof rm === "string" && roomMetaMap.get(rm)?.status === "active") {
          liveKitActiveRooms.add(rm);
        }
      });
    }
    if (parsed?.admittedWaiting && typeof parsed.admittedWaiting === "object") {
      Object.entries(parsed.admittedWaiting).forEach(([rm, list]) => {
        if (Array.isArray(list) && roomMetaMap.get(rm)?.status === "active") {
          const map = new Map<string, ServerWaitingParticipant>();
          list.forEach((entry) => {
            if (entry?.userId) map.set(entry.userId, entry);
          });
          if (map.size > 0) roomWaitingMap.set(rm, map);
        }
      });
    }
  }
} catch {
  /* ignore room state cache load notice */
}

let roomStateFlushTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleRoomStateFlush = () => {
  if (roomStateFlushTimer) return;
  roomStateFlushTimer = setTimeout(() => {
    roomStateFlushTimer = null;
    try {
      const cutoffMs = Date.now() - 12 * 60 * 60 * 1000;
      const roomMeta: Record<string, unknown> = {};
      for (const [k, v] of roomMetaMap.entries()) {
        if (v.updatedAt >= cutoffMs) roomMeta[k] = v;
      }
      const activeEntityRooms: Record<string, string> = {};
      for (const [k, v] of activeEntityRoomMap.entries()) {
        if (roomMetaMap.get(v)?.status === "active") activeEntityRooms[k] = v;
      }
      const admittedWaiting: Record<string, ServerWaitingParticipant[]> = {};
      for (const [rm, map] of roomWaitingMap.entries()) {
        const entries = Array.from(map.values()).filter((e) => e.status === "admitted");
        if (entries.length > 0) admittedWaiting[rm] = entries;
      }
      const snapshot = {
        roomMeta,
        activeEntityRooms,
        liveKitRooms: Array.from(liveKitActiveRooms),
        admittedWaiting,
      };
      fs.writeFile(
        ROOM_STATE_CACHE_FILE,
        JSON.stringify(snapshot),
        () => {},
      );
    } catch {
      /* ignore */
    }
  }, 300);
};

try {
  if (fs.existsSync(CHAT_CACHE_FILE)) {
    const raw = fs.readFileSync(CHAT_CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Record<string, PersistedChatMessage[]>;
    if (parsed && typeof parsed === "object") {
      Object.entries(parsed).forEach(([k, v]) => {
        if (Array.isArray(v)) {
          roomChatMessagesMap.set(k, v.slice(-1000));
        }
      });
    }
  }
} catch {
  /* ignore chat cache load notice */
}

try {
  if (fs.existsSync(TRANSCRIPT_CACHE_FILE)) {
    const raw = fs.readFileSync(TRANSCRIPT_CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Record<string, PersistedTranscriptEntry[]>;
    if (parsed && typeof parsed === "object") {
      Object.entries(parsed).forEach(([k, v]) => {
        if (Array.isArray(v)) {
          roomTranscriptEntriesMap.set(k, v.slice(-2000));
        }
      });
    }
  }
} catch {
  /* ignore transcript cache load notice */
}

let chatFlushTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleChatFlush = () => {
  if (chatFlushTimer) return;
  chatFlushTimer = setTimeout(() => {
    chatFlushTimer = null;
    try {
      const obj: Record<string, PersistedChatMessage[]> = {};
      for (const [k, v] of roomChatMessagesMap.entries()) {
        obj[k] = v.slice(-1000);
      }
      fs.writeFile(CHAT_CACHE_FILE, JSON.stringify(obj), () => {});
    } catch {
      /* ignore */
    }
  }, 400);
};

let transcriptFlushTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleTranscriptFlush = () => {
  if (transcriptFlushTimer) return;
  transcriptFlushTimer = setTimeout(() => {
    transcriptFlushTimer = null;
    try {
      const obj: Record<string, PersistedTranscriptEntry[]> = {};
      for (const [k, v] of roomTranscriptEntriesMap.entries()) {
        obj[k] = v.slice(-2000);
      }
      fs.writeFile(TRANSCRIPT_CACHE_FILE, JSON.stringify(obj), () => {});
    } catch {
      /* ignore */
    }
  }, 400);
};

const resolveCanonicalEntityRoom = (
  requestedRoom: string,
  opts?: { courseId?: string; eventId?: string },
): string => {
  const cleanRequested = sanitizeWebRtcRoom(requestedRoom) || "backpack-live-class";
  if (opts?.eventId) {
    const existingEventRoom = activeEntityRoomMap.get(`event:${opts.eventId}`);
    if (existingEventRoom && roomMetaMap.get(existingEventRoom)?.status === "active") {
      return existingEventRoom;
    }
  }
  if (opts?.courseId && !opts?.eventId) {
    const existingCourseRoom = activeEntityRoomMap.get(`course:${opts.courseId}`);
    if (existingCourseRoom && roomMetaMap.get(existingCourseRoom)?.status === "active") {
      return existingCourseRoom;
    }
  }
  return cleanRequested;
};

async function activateSingleEntityRoom(
  room: string,
  opts?: { courseId?: string; eventId?: string },
) {
  warmKeySafeIfNeeded();
  const cleanRoom = sanitizeWebRtcRoom(room) || "backpack-live-class";
  const now = Date.now();
  const prevMeta = roomMetaMap.get(cleanRoom);
  const isEventRoom = Boolean(opts?.eventId || cleanRoom.startsWith("evt-") || prevMeta?.isEventRoom);

  const keys: string[] = [];
  if (opts?.eventId) keys.push(`event:${opts.eventId}`);
  if (opts?.courseId && !opts?.eventId) keys.push(`course:${opts.courseId}`);

  for (const key of keys) {
    const prevRoom = activeEntityRoomMap.get(key);
    if (prevRoom && prevRoom !== cleanRoom) {
      const prevWaiting = roomWaitingMap.get(prevRoom);
      if (prevWaiting && prevWaiting.size > 0) {
        let targetWaiting = roomWaitingMap.get(cleanRoom);
        if (!targetWaiting) {
          targetWaiting = new Map<string, ServerWaitingParticipant>();
          roomWaitingMap.set(cleanRoom, targetWaiting);
        }
        for (const [uid, entry] of prevWaiting.entries()) {
          if (!targetWaiting.has(uid)) {
            targetWaiting.set(uid, entry);
          }
        }
      }
      // Never auto-close an already active room on host reconnect/rejoin — only explicit End Call for All may close a room.
    }
    activeEntityRoomMap.set(key, cleanRoom);
  }

  const existingMeta = roomMetaMap.get(cleanRoom);
  const wasActive = existingMeta?.status === "active";
  const wasHostAway = wasActive && !existingMeta?.lastHostSeenAt;
  const startedAt = wasActive ? existingMeta.startedAt : now;
  roomMetaMap.set(cleanRoom, {
    status: "active",
    startedAt,
    updatedAt: now,
    lastHostSeenAt: now,
    isEventRoom,
  });
  scheduleRoomStateFlush();
  if (!wasActive) {
    void writeFirestoreRoomStatus(cleanRoom, {
      status: "active",
      startedAt,
      endedAt: null,
      updatedAt: now,
      courseId: opts?.courseId,
      eventId: opts?.eventId,
    });
  }

  if (!wasActive || wasHostAway) {
    const roomMap = webrtcRooms.get(cleanRoom);
    if (roomMap) {
      for (const client of roomMap.values()) {
        writeSseEvent(client.res, {
          type: "room-status",
          status: "active",
          startedAt: wasActive ? existingMeta.startedAt : now,
          hostPresent: true,
        });
      }
    }
  }
}

const getActivePeersList = (roomMap: Map<string, PeerClient> | undefined, excludeId?: string) => {
  if (!roomMap) return [];
  const result: Array<{
    id: string;
    displayName: string;
    role: string;
    isMuted: boolean;
    isVideoOff: boolean;
    isScreenSharing: boolean;
    handRaised: boolean;
    cameraOrientation?: "landscape" | "portrait";
    joinedAt: number;
    lastSeen: number;
  }> = [];
  for (const p of roomMap.values()) {
    if (p.watcherOnly || p.id === excludeId) continue;
    result.push({
      id: p.id,
      displayName: p.displayName,
      role: p.role,
      isMuted: p.isMuted,
      isVideoOff: p.isVideoOff,
      isScreenSharing: Boolean(p.isScreenSharing),
      handRaised: p.handRaised,
      cameraOrientation: p.cameraOrientation,
      joinedAt: p.joinedAt,
      lastSeen: p.lastSeen,
    });
  }
  return result;
};

const MAX_SSE_PEERS_SNAPSHOT = 150;
const selectScaledPeersSnapshot = (
  allPeers: ReturnType<typeof getActivePeersList>,
) => {
  if (allPeers.length <= MAX_SSE_PEERS_SNAPSHOT) return allPeers;
  const prioritized: typeof allPeers = [];
  const rest: typeof allPeers = [];
  for (const p of allPeers) {
    const r = (p.role || "").toLowerCase();
    const isPriority =
      r.includes("host") ||
      r.includes("instructor") ||
      r.includes("admin") ||
      r.includes("speaker") ||
      !p.isMuted ||
      !p.isVideoOff ||
      p.isScreenSharing ||
      p.handRaised;
    if (isPriority) prioritized.push(p);
    else rest.push(p);
  }
  if (prioritized.length >= MAX_SSE_PEERS_SNAPSHOT) {
    return prioritized.slice(0, MAX_SSE_PEERS_SNAPSHOT);
  }
  return [
    ...prioritized,
    ...rest.slice(-(MAX_SSE_PEERS_SNAPSHOT - prioritized.length)),
  ];
};

const writeSseEvent = (res: express.Response, payload: unknown) => {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    /* ignore closed socket */
  }
};

const peerSnapshotTimers = new Map<string, ReturnType<typeof setTimeout>>();

const flushPeersSnapshot = (room: string) => {
  peerSnapshotTimers.delete(room);
  const roomMap = webrtcRooms.get(room);
  if (!roomMap) return;
  const allPeers = getActivePeersList(roomMap);
  const snapshotPeers = selectScaledPeersSnapshot(allPeers);
  const serializedFrame = `data: ${JSON.stringify({
    type: "peers",
    peers: snapshotPeers,
    totalPeerCount: allPeers.length,
  })}\n\n`;
  for (const client of roomMap.values()) {
    if (!client.watcherOnly) {
      try {
        client.res.write(serializedFrame);
      } catch {
        /* ignore closed socket */
      }
    }
  }
};

const broadcastPeersSnapshot = (room: string) => {
  const roomMap = webrtcRooms.get(room);
  if (!roomMap) return;
  if (roomMap.size <= 25) {
    const pending = peerSnapshotTimers.get(room);
    if (pending) {
      clearTimeout(pending);
      peerSnapshotTimers.delete(room);
    }
    flushPeersSnapshot(room);
    return;
  }
  if (peerSnapshotTimers.has(room)) return;
  const delayMs = roomMap.size > 500 ? 600 : 220;
  const timer = setTimeout(() => {
    flushPeersSnapshot(room);
  }, delayMs);
  peerSnapshotTimers.set(room, timer);
};

app.post("/api/webrtc/start-room", requireAuth, async (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const role = String(req.body?.role || "student").trim();
  const isGuestSpeaker = Boolean(
    req.body?.isGuestSpeaker || role === "guest_speaker" || role === "speaker",
  );
  const explicitHost = req.body?.isHost === true || req.body?.isHost === "1";
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);
  const isHostCaller = isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom);

  if (!isHostCaller) {
    return res.status(403).json({
      success: false,
      error: isEventRoom
        ? "Only an authorised host can start this event room."
        : "Only an authorised host or instructor can start this live room.",
    });
  }

  await activateSingleEntityRoom(room, { courseId, eventId });
  const meta = roomMetaMap.get(room);
  return res.json({ success: true, room, status: "active", startedAt: meta?.startedAt || Date.now() });
});

app.post("/api/webrtc/heartbeat", requireAuth, (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const role = String(req.body?.role || "host").trim();
  const isGuestSpeaker = Boolean(req.body?.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
  const isActingHostFlag = req.body?.actingHost === true;
  const explicitHost = req.body?.isHost !== false && !isActingHostFlag;
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);
  const isOriginalHostCaller = isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom);
  const senderId = req.body?.senderId ? String(req.body.senderId).trim() : undefined;
  const senderIdentity = req.body?.identity ? String(req.body.identity).trim() : undefined;
  const authUid = (req as Request & { user?: { uid?: string; id?: string } }).user?.uid ||
    (req as Request & { user?: { uid?: string; id?: string } }).user?.id;
  const isActingHostCaller =
    isActingHostFlag &&
    isActingHostModerator(room, isEventRoom, senderId, senderIdentity, authUid);

  if (!isOriginalHostCaller && !isActingHostCaller) {
    return res.status(403).json({ success: false, error: "Host role required for heartbeat" });
  }

  const now = Date.now();
  const wasActive = existingMeta?.status === "active";
  roomMetaMap.set(room, {
    status: "active",
    startedAt: wasActive ? existingMeta.startedAt : now,
    updatedAt: now,
    lastHostSeenAt: isOriginalHostCaller ? now : existingMeta?.lastHostSeenAt,
    isEventRoom,
  });
  liveKitActiveRooms.add(room);

  if (!wasActive) {
    broadcastRoomEvent(room, {
      type: "room-status",
      status: "active",
      startedAt: now,
      hostPresent: isOriginalHostCaller,
    });
  }
  return res.json({
    success: true,
    room,
    hostPresent: isOriginalHostCaller,
    actingHost: isActingHostCaller,
    updatedAt: now,
  });
});

app.get("/api/webrtc/waiting-room", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const meta = roomMetaMap.get(room);
  const roomStatus: "active" | "ended" | "waiting" =
    meta?.status === "ended"
      ? "ended"
      : meta?.status === "active" || liveKitActiveRooms.has(room)
        ? "active"
        : "waiting";
  return res.json({
    success: true,
    room,
    roomStatus,
    callInSession: roomStatus === "active",
    waiting: getRoomWaitingList(room),
    all: getAllRoomWaitingEntries(room),
  });
});

app.post("/api/webrtc/waiting-room/request", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const userId = String(req.body?.userId || "").trim();
  const name = String(req.body?.name || "Participant").trim() || "Participant";
  if (!rawRoom || !userId) {
    return res.status(400).json({ success: false, error: "room and userId are required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const email = req.body?.email ? String(req.body.email).trim() : undefined;
  const normalizedEmail = normalizeLiveEmail(email);
  const sessionId = normalizeLiveSessionId(req.body?.sessionId);
  if (normalizedEmail && hasDuplicateActiveEmailInRoom(room, normalizedEmail, sessionId)) {
    return res.status(409).json({
      success: false,
      room,
      status: "DUPLICATE_EMAIL_IN_CALL",
      error: "This email address is already active in this live call. You cannot join the same live call twice.",
    });
  }
  const isGuestSpeaker = Boolean(req.body?.isGuestSpeaker || req.body?.role === "guest_speaker");
  const role = isGuestSpeaker ? "guest_speaker" : String(req.body?.role || "attendee").trim();
  const forceRequest = Boolean(req.body?.forceRequest);

  let waitingMap = roomWaitingMap.get(room);
  if (!waitingMap) {
    waitingMap = new Map<string, ServerWaitingParticipant>();
    roomWaitingMap.set(room, waitingMap);
  }
  const existing = waitingMap.get(userId);
  if (existing && existing.status === "admitted" && !forceRequest) {
    return res.json({
      success: true,
      room,
      status: "admitted",
      waiting: getRoomWaitingList(room),
    });
  }

  const entry: ServerWaitingParticipant = {
    userId,
    name,
    email,
    role,
    isGuestSpeaker,
    requestedAt: existing?.status === "waiting" ? existing.requestedAt : Date.now(),
    status: "waiting",
  };
  waitingMap.set(userId, entry);

  const waitingList = getRoomWaitingList(room);
  broadcastRoomEvent(room, {
    type: "waiting-room-updated",
    room,
    waiting: waitingList,
    totalWaiting: waitingList.length,
    updatedAt: Date.now(),
  });

  return res.json({
    success: true,
    room,
    status: "waiting",
    entry,
    waiting: waitingList,
  });
});

app.post("/api/webrtc/waiting-room/admit", requireAuth, (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const targetUserId = req.body?.userId ? String(req.body.userId).trim() : undefined;
  const admitAll = Boolean(req.body?.all);

  const now = Date.now();
  // Refresh host active timestamp when host admits waiting participants
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);
  roomMetaMap.set(room, {
    status: "active",
    startedAt: existingMeta?.status === "active" ? existingMeta.startedAt : now,
    updatedAt: now,
    lastHostSeenAt: now,
    isEventRoom,
  });
  liveKitActiveRooms.add(room);

  let waitingMap = roomWaitingMap.get(room);
  if (!waitingMap) {
    waitingMap = new Map<string, ServerWaitingParticipant>();
    roomWaitingMap.set(room, waitingMap);
  }

  const admittedUserIds: string[] = [];
  if (admitAll) {
    for (const [uid, entry] of waitingMap.entries()) {
      if (entry.status === "waiting") {
        waitingMap.set(uid, { ...entry, status: "admitted", admittedAt: now });
        admittedUserIds.push(uid);
      }
    }
  } else if (targetUserId) {
    const existing = waitingMap.get(targetUserId);
    if (existing) {
      waitingMap.set(targetUserId, { ...existing, status: "admitted", admittedAt: now });
    } else {
      // Admit even if entry originally came only from Firestore so server token gate always unlocks
      waitingMap.set(targetUserId, {
        userId: targetUserId,
        name: "Participant",
        role: "attendee",
        requestedAt: now,
        status: "admitted",
        admittedAt: now,
      });
    }
    admittedUserIds.push(targetUserId);
  }

  scheduleRoomStateFlush();
  const waitingList = getRoomWaitingList(room);
  broadcastRoomEvent(room, {
    type: "room-status",
    status: "active",
    hostPresent: true,
    startedAt: roomMetaMap.get(room)?.startedAt || now,
  });
  broadcastRoomEvent(room, {
    type: "waiting-room-admitted",
    room,
    userId: targetUserId,
    admittedUserIds,
    all: admitAll,
    admittedAt: now,
  });
  broadcastRoomEvent(room, {
    type: "waiting-room-updated",
    room,
    waiting: waitingList,
    totalWaiting: waitingList.length,
    updatedAt: now,
  });

  // Push immediate cross-screen admission alert ONLY while the live call is actively in session
  const isRoomInSession =
    roomMetaMap.get(room)?.status === "active" || liveKitActiveRooms.has(room);
  if (isRoomInSession) {
    for (const admittedUid of admittedUserIds) {
      if (!admittedUid) continue;
      pushCallInSseToUser(admittedUid, {
        type: "waiting-room-admitted",
        room,
        courseId: courseId || roomMetaMap.get(room)?.courseId,
        eventId: eventId || roomMetaMap.get(room)?.eventId,
        admittedAt: now,
      });
    }
  }

  return res.json({
    success: true,
    room,
    admittedUserIds,
    waiting: waitingList,
  });
});

app.post("/api/webrtc/waiting-room/reject", requireAuth, (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const targetUserId = String(req.body?.userId || "").trim();
  if (!rawRoom || !targetUserId) {
    return res.status(400).json({ success: false, error: "room and userId are required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });

  const waitingMap = roomWaitingMap.get(room);
  if (waitingMap && waitingMap.has(targetUserId)) {
    const prev = waitingMap.get(targetUserId)!;
    waitingMap.set(targetUserId, { ...prev, status: "rejected" });
  }

  const waitingList = getRoomWaitingList(room);
  broadcastRoomEvent(room, {
    type: "waiting-room-rejected",
    room,
    userId: targetUserId,
    updatedAt: Date.now(),
  });
  broadcastRoomEvent(room, {
    type: "waiting-room-updated",
    room,
    waiting: waitingList,
    totalWaiting: waitingList.length,
    updatedAt: Date.now(),
  });

  return res.json({
    success: true,
    room,
    rejectedUserId: targetUserId,
    waiting: waitingList,
  });
});

app.get("/api/webrtc/room-status", (req, res) => {
  const requestedRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  if (!requestedRoom) {
    return res.status(400).json({ error: "room is required" });
  }
  const room = resolveCanonicalEntityRoom(requestedRoom, { courseId, eventId });
  warmKeySafeIfNeeded();
  const meta = roomMetaMap.get(room);
  const roomMap = webrtcRooms.get(room);
  const peerCount = getActivePeersList(roomMap).length;
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || meta?.isEventRoom);
  const hostPresent = hasActiveHostInRoom(room, isEventRoom);

  let effectiveStatus = meta?.status || "idle";
  if (meta?.status) {
    effectiveStatus = meta.status;
  } else if (peerCount > 0 || liveKitActiveRooms.has(room)) {
    effectiveStatus = "active";
  } else if (isEventRoom && !hostPresent) {
    effectiveStatus = "empty";
  }

  return res.json({
    room,
    status: effectiveStatus,
    startedAt: meta?.startedAt || null,
    endedAt: meta?.endedAt || null,
    peerCount,
    hostPresent,
    moderators: getRoomModerators(room),
  });
});

app.get("/api/livekit/moderators", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  return res.json({
    success: true,
    room,
    maxModerators: MAX_ROOM_MODERATORS,
    moderators: getRoomModerators(room),
  });
});

app.post("/api/livekit/moderators", requireAuth, (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.roomName || req.body?.room || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "roomName is required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const role = String(req.body?.role || "");
  const isGuestSpeaker = Boolean(req.body?.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
  const explicitHost = req.body?.isHost === true || req.body?.isHost === "1";
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);

  const grantedBy = req.body?.senderId ? String(req.body.senderId).trim().slice(0, 160) : undefined;
  const senderUserId = req.body?.senderUserId ? String(req.body.senderUserId).trim().slice(0, 160) : undefined;
  const senderIdentity = req.body?.senderIdentity ? String(req.body.senderIdentity).trim().slice(0, 160) : undefined;
  const authUid = (req as Request & { user?: { uid?: string; id?: string } }).user?.uid ||
    (req as Request & { user?: { uid?: string; id?: string } }).user?.id;

  const canManageMods =
    isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom) ||
    isActingHostModerator(room, isEventRoom, grantedBy, senderUserId, senderIdentity, authUid);

  if (!canManageMods) {
    return res.status(403).json({ success: false, error: "Only the host or acting host can assign or remove moderators." });
  }

  const targetId = String(req.body?.targetId || req.body?.participantIdentity || "").trim().slice(0, 160);
  const targetUserId = req.body?.targetUserId ? String(req.body.targetUserId).trim().slice(0, 160) : undefined;
  const displayName = String(req.body?.displayName || "Participant").trim().slice(0, 120) || "Participant";
  const action = String(req.body?.action || (req.body?.grant === false ? "revoke" : "grant")).toLowerCase();

  if (!targetId) {
    return res.status(400).json({ success: false, error: "targetId is required" });
  }

  let mods = roomModeratorsMap.get(room);
  if (!mods) {
    mods = new Map<string, ServerRoomModerator>();
    roomModeratorsMap.set(room, mods);
  }

  if (action === "revoke" || action === "remove") {
    const targetLower = targetId.toLowerCase();
    for (const [key, entry] of mods.entries()) {
      if (
        key.toLowerCase() === targetLower ||
        (targetUserId && entry.userId && entry.userId.toLowerCase() === targetUserId.toLowerCase())
      ) {
        mods.delete(key);
      }
    }
  } else {
    const alreadyExists = mods.has(targetId) || (targetUserId ? isRoomModerator(room, targetId, targetUserId) : false);
    if (!alreadyExists && mods.size >= MAX_ROOM_MODERATORS) {
      return res.status(400).json({
        success: false,
        error: `Maximum of ${MAX_ROOM_MODERATORS} moderators allowed in a live call.`,
        maxModerators: MAX_ROOM_MODERATORS,
        moderators: getRoomModerators(room),
      });
    }
    mods.set(targetId, {
      id: targetId,
      userId: targetUserId,
      displayName,
      grantedAt: mods.get(targetId)?.grantedAt || Date.now(),
      grantedBy,
    });
  }

  const moderatorsList = getRoomModerators(room);
  broadcastRoomEvent(room, {
    type: "moderators-updated",
    room,
    moderators: moderatorsList,
    maxModerators: MAX_ROOM_MODERATORS,
    updatedAt: Date.now(),
  });

  return res.json({
    success: true,
    room,
    maxModerators: MAX_ROOM_MODERATORS,
    moderators: moderatorsList,
  });
});

// --- Host & Moderator Live Call-In Engine (Real-Time Ringing + Pre-Admission) ---
const CALL_IN_RING_TTL_MS = 60_000;
const CALL_IN_HISTORY_TTL_MS = 30 * 60_000;

interface ServerLiveCallIn {
  id: string;
  room: string;
  courseId?: string;
  eventId?: string;
  sessionTitle: string;
  isEventCall: boolean;
  joinUrl: string;
  note?: string;
  targetUserId: string;
  targetName: string;
  targetEmail?: string;
  targetRole?: string;
  callerId: string;
  callerName: string;
  callerRole: "host" | "moderator";
  status: "ringing" | "accepted" | "declined" | "cancelled" | "missed";
  createdAt: number;
  expiresAt: number;
  respondedAt?: number;
}

const roomCallInsMap = new Map<string, Map<string, ServerLiveCallIn>>();
const userCallInStreamsMap = new Map<string, Set<express.Response>>();

const pushCallInSseToUser = (userId: string, payload: Record<string, unknown>) => {
  const uid = String(userId || "").trim();
  if (!uid) return;
  const clients = userCallInStreamsMap.get(uid);
  if (!clients || clients.size === 0) return;
  for (const clientRes of clients) {
    try {
      writeSseEvent(clientRes, payload);
    } catch {
      clients.delete(clientRes);
    }
  }
  if (clients.size === 0) {
    userCallInStreamsMap.delete(uid);
  }
};

const expireStaleRoomCallIns = (room: string): ServerLiveCallIn[] => {
  const map = roomCallInsMap.get(room);
  if (!map) return [];
  const now = Date.now();
  const expired: ServerLiveCallIn[] = [];
  for (const [id, entry] of map.entries()) {
    if (entry.status === "ringing" && entry.expiresAt <= now) {
      entry.status = "missed";
      entry.respondedAt = now;
      expired.push(entry);
    } else if (now - entry.createdAt > CALL_IN_HISTORY_TTL_MS && entry.status !== "ringing") {
      map.delete(id);
    }
  }
  if (expired.length > 0) {
    const snapshot = Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
    for (const item of expired) {
      broadcastRoomEvent(room, {
        type: "call-in-updated",
        room,
        callIn: item,
        callIns: snapshot,
        updatedAt: now,
      });
      pushCallInSseToUser(item.targetUserId, {
        type: "call-in-status",
        callIn: item,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
};

const cancelActiveRoomCallIns = (room: string) => {
  const map = roomCallInsMap.get(room);
  if (!map) return;
  const now = Date.now();
  for (const entry of map.values()) {
    if (entry.status === "ringing") {
      entry.status = "cancelled";
      entry.respondedAt = now;
      pushCallInSseToUser(entry.targetUserId, {
        type: "call-in-status",
        callIn: entry,
      });
    }
  }
  roomCallInsMap.delete(room);
};

const getPendingCallInsForUser = (userId: string, email?: string): ServerLiveCallIn[] => {
  const uid = String(userId || "").trim();
  const normalizedEmail = normalizeLiveEmail(email);
  const active: ServerLiveCallIn[] = [];
  for (const room of roomCallInsMap.keys()) {
    const list = expireStaleRoomCallIns(room);
    for (const item of list) {
      if (item.status !== "ringing") continue;
      const matchesUid = Boolean(uid && item.targetUserId === uid);
      const matchesEmail = Boolean(
        normalizedEmail && item.targetEmail && normalizeLiveEmail(item.targetEmail) === normalizedEmail,
      );
      if (matchesUid || matchesEmail) {
        active.push(item);
      }
    }
  }
  return active.sort((a, b) => b.createdAt - a.createdAt);
};

app.post("/api/webrtc/call-in", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  const targetUserId = String(body.targetUserId || "").trim().slice(0, 160);
  if (!rawRoom || !targetUserId) {
    return res.status(400).json({ success: false, error: "room and targetUserId are required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim().slice(0, 160) : undefined;
  const eventId = body.eventId ? String(body.eventId).trim().slice(0, 160) : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const existingMeta = roomMetaMap.get(room);
  const isEventCall = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom || body.isEventCall);

  const role = String(body.role || "");
  const isGuestSpeaker = Boolean(body.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
  const explicitHost = body.isHost === true || body.isHost === "1";
  const callerName = String(body.callerName || authUser.email || "Host").trim().slice(0, 120) || "Host";
  const senderId = String(body.senderId || authUser.uid).trim();

  const isHostCaller = isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventCall);
  const isModeratorCaller =
    !isHostCaller &&
    (body.isModerator === true ||
      isRoomModerator(room, senderId, authUser.uid, callerName));

  if (!isHostCaller && !isModeratorCaller) {
    return res.status(403).json({
      success: false,
      error: "Only hosts or moderators can call users into a live call.",
    });
  }

  if (targetUserId === authUser.uid) {
    return res.status(400).json({
      success: false,
      error: "You cannot call yourself into the live call.",
    });
  }

  const now = Date.now();
  const callInId = String(
    body.id || `callin_${now}_${crypto.randomBytes(4).toString("hex")}`,
  ).slice(0, 100);
  const targetName = String(body.targetName || "Participant").trim().slice(0, 120) || "Participant";
  const targetEmail = body.targetEmail ? String(body.targetEmail).trim().slice(0, 180) : undefined;
  const targetRole = body.targetRole ? String(body.targetRole).trim().slice(0, 60) : undefined;
  const sessionTitle = String(body.sessionTitle || "Live Session").trim().slice(0, 180) || "Live Session";
  const note = body.note ? String(body.note).trim().slice(0, 200) : undefined;

  const rawJoinUrl = String(body.joinUrl || "").trim();
  const safeJoinUrl =
    rawJoinUrl.startsWith("/") && !rawJoinUrl.startsWith("//")
      ? rawJoinUrl
      : eventId
        ? `/live/${encodeURIComponent(room)}?eventId=${encodeURIComponent(eventId)}&callInId=${encodeURIComponent(callInId)}`
        : courseId
          ? `/live/${encodeURIComponent(room)}?courseId=${encodeURIComponent(courseId)}&callInId=${encodeURIComponent(callInId)}`
          : `/live/${encodeURIComponent(room)}?callInId=${encodeURIComponent(callInId)}`;

  let roomMap = roomCallInsMap.get(room);
  if (!roomMap) {
    roomMap = new Map<string, ServerLiveCallIn>();
    roomCallInsMap.set(room, roomMap);
  }

  // Replace any prior ringing entry for the same target user in this room
  for (const prev of roomMap.values()) {
    if (prev.targetUserId === targetUserId && prev.status === "ringing") {
      prev.status = "cancelled";
      prev.respondedAt = now;
    }
  }

  const record: ServerLiveCallIn = {
    id: callInId,
    room,
    courseId,
    eventId,
    sessionTitle,
    isEventCall,
    joinUrl: safeJoinUrl,
    note,
    targetUserId,
    targetName,
    targetEmail,
    targetRole,
    callerId: authUser.uid,
    callerName,
    callerRole: isHostCaller ? "host" : "moderator",
    status: "ringing",
    createdAt: now,
    expiresAt: now + CALL_IN_RING_TTL_MS,
  };
  roomMap.set(callInId, record);

  // Automatically pre-admit the called-in user so they bypass any waiting room on answer
  let waitingMap = roomWaitingMap.get(room);
  if (!waitingMap) {
    waitingMap = new Map<string, ServerWaitingParticipant>();
    roomWaitingMap.set(room, waitingMap);
  }
  const existingWait = waitingMap.get(targetUserId);
  waitingMap.set(targetUserId, {
    userId: targetUserId,
    name: existingWait?.name || targetName,
    email: existingWait?.email || targetEmail,
    role: existingWait?.role || targetRole || "attendee",
    requestedAt: existingWait?.requestedAt || now,
    status: "admitted",
    admittedAt: now,
  });
  scheduleRoomStateFlush();

  const snapshot = expireStaleRoomCallIns(room);
  broadcastRoomEvent(room, {
    type: "call-in-updated",
    room,
    callIn: record,
    callIns: snapshot,
    updatedAt: now,
  });
  pushCallInSseToUser(targetUserId, {
    type: "incoming-call-in",
    callIn: record,
  });

  return res.status(200).json({
    success: true,
    room,
    callIn: record,
    callIns: snapshot,
  });
});

app.get("/api/webrtc/call-in/room", requireAuth, (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const callIns = expireStaleRoomCallIns(room);
  return res.json({ success: true, room, callIns });
});

app.get("/api/webrtc/call-in/pending", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const callIns = getPendingCallInsForUser(authUser.uid, authUser.email);
  return res.json({ success: true, callIns });
});

app.get("/api/webrtc/call-in/verify", (req, res) => {
  const callInId = String(req.query.callInId || "").trim();
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  const userId = String(req.query.userId || "").trim();
  if (!callInId || !rawRoom) {
    return res.status(400).json({ success: false, admitted: false });
  }
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const entry = roomCallInsMap.get(room)?.get(callInId);
  const matches = Boolean(
    entry &&
      (!userId || entry.targetUserId === userId) &&
      (entry.status === "ringing" || entry.status === "accepted"),
  );
  return res.json({ success: true, admitted: matches, callIn: matches ? entry : null });
});

app.get("/api/webrtc/call-in/stream", (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser;
  const userId = String(authUser?.uid || req.query.userId || "").trim().slice(0, 160);
  const email = authUser?.email || (req.query.email ? String(req.query.email).trim() : undefined);
  if (!userId) {
    return res.status(400).json({ success: false, error: "userId is required" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let clients = userCallInStreamsMap.get(userId);
  if (!clients) {
    clients = new Set<express.Response>();
    userCallInStreamsMap.set(userId, clients);
  }
  // Keep at most 4 concurrent tabs per user so memory stays bounded
  if (clients.size >= 4) {
    const oldest = clients.values().next().value;
    if (oldest) {
      clients.delete(oldest);
      try {
        oldest.end();
      } catch {
        /* ignore */
      }
    }
  }
  clients.add(res);

  const pending = getPendingCallInsForUser(userId, email);
  writeSseEvent(res, {
    type: "call-in-init",
    callIns: pending,
  });

  const keepAlive = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(keepAlive);
    }
  }, 25_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    const set = userCallInStreamsMap.get(userId);
    if (set) {
      set.delete(res);
      if (set.size === 0) {
        userCallInStreamsMap.delete(userId);
      }
    }
  });
});

app.post("/api/webrtc/call-in/respond", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const body = (req.body || {}) as Record<string, unknown>;
  const callInId = String(body.callInId || body.id || "").trim();
  const nextStatus = String(body.status || "").trim().toLowerCase();
  if (!callInId || !["accepted", "declined", "cancelled"].includes(nextStatus)) {
    return res.status(400).json({ success: false, error: "callInId and valid status are required" });
  }

  let matchedRoom: string | null = null;
  let matchedEntry: ServerLiveCallIn | null = null;

  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (rawRoom) {
    const courseId = body.courseId ? String(body.courseId).trim() : undefined;
    const eventId = body.eventId ? String(body.eventId).trim() : undefined;
    const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
    const candidate = roomCallInsMap.get(room)?.get(callInId);
    if (candidate) {
      matchedRoom = room;
      matchedEntry = candidate;
    }
  }

  if (!matchedEntry) {
    for (const [roomKey, roomMap] of roomCallInsMap.entries()) {
      const candidate = roomMap.get(callInId);
      if (candidate) {
        matchedRoom = roomKey;
        matchedEntry = candidate;
        break;
      }
    }
  }

  if (!matchedEntry || !matchedRoom) {
    return res.status(404).json({ success: false, error: "Call-in request was not found or already expired." });
  }

  const isTargetUser =
    matchedEntry.targetUserId === authUser.uid ||
    Boolean(
      authUser.email &&
        matchedEntry.targetEmail &&
        normalizeLiveEmail(authUser.email) === normalizeLiveEmail(matchedEntry.targetEmail),
    );
  const isCallerOrMod =
    matchedEntry.callerId === authUser.uid ||
    body.isHost === true ||
    body.isModerator === true ||
    isRoomModerator(matchedRoom, String(body.senderId || authUser.uid), authUser.uid);

  if ((nextStatus === "accepted" || nextStatus === "declined") && !isTargetUser) {
    return res.status(403).json({ success: false, error: "Only the called user can accept or decline." });
  }
  if (nextStatus === "cancelled" && !isCallerOrMod && !isTargetUser) {
    return res.status(403).json({ success: false, error: "Only hosts or moderators can cancel a call-in." });
  }

  const now = Date.now();
  matchedEntry.status = nextStatus as ServerLiveCallIn["status"];
  matchedEntry.respondedAt = now;

  if (nextStatus === "accepted") {
    let waitingMap = roomWaitingMap.get(matchedRoom);
    if (!waitingMap) {
      waitingMap = new Map<string, ServerWaitingParticipant>();
      roomWaitingMap.set(matchedRoom, waitingMap);
    }
    const existingWait = waitingMap.get(matchedEntry.targetUserId);
    waitingMap.set(matchedEntry.targetUserId, {
      userId: matchedEntry.targetUserId,
      name: existingWait?.name || matchedEntry.targetName,
      email: existingWait?.email || matchedEntry.targetEmail,
      role: existingWait?.role || matchedEntry.targetRole || "attendee",
      requestedAt: existingWait?.requestedAt || now,
      status: "admitted",
      admittedAt: now,
    });
  }

  const snapshot = expireStaleRoomCallIns(matchedRoom);
  broadcastRoomEvent(matchedRoom, {
    type: "call-in-updated",
    room: matchedRoom,
    callIn: matchedEntry,
    callIns: snapshot,
    updatedAt: now,
  });
  pushCallInSseToUser(matchedEntry.targetUserId, {
    type: "call-in-status",
    callIn: matchedEntry,
  });

  return res.json({
    success: true,
    room: matchedRoom,
    callIn: matchedEntry,
    callIns: snapshot,
  });
});

app.get("/api/webrtc/chat", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const messages = roomChatMessagesMap.get(room) || [];
  return res.json({ success: true, room, messages });
});

app.post("/api/webrtc/chat", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const text = String(req.body?.text || "").trim();
  if (!rawRoom || !text) {
    return res.status(400).json({ success: false, error: "room and text are required" });
  }
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const msgId = String(
    req.body?.id || `chat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  );
  const createdAt = Number(req.body?.createdAt || Date.now());
  const sender = String(req.body?.sender || "Participant").trim() || "Participant";
  const senderId = req.body?.senderId ? String(req.body.senderId) : undefined;
  const role = req.body?.role ? String(req.body.role) : undefined;
  const time =
    String(req.body?.time || "").trim() ||
    new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const existing = roomChatMessagesMap.get(room) || [];
  if (!existing.some((m) => m.id === msgId)) {
    const entry: PersistedChatMessage = {
      id: msgId,
      sender,
      senderId,
      role,
      text,
      time,
      createdAt,
    };
    const next = [...existing, entry].slice(-1000);
    roomChatMessagesMap.set(room, next);
    scheduleChatFlush();
  }

  return res.json({ success: true, id: msgId, createdAt });
});

app.get("/api/webrtc/transcript", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const entries = roomTranscriptEntriesMap.get(room) || [];
  return res.json({ success: true, room, entries });
});

app.post("/api/webrtc/transcript", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const text = String(req.body?.text || "").trim();
  if (!rawRoom || !text) {
    return res.status(400).json({ success: false, error: "room and text are required" });
  }
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const entryId = String(
    req.body?.id || `tr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  );
  const createdAt = Number(req.body?.createdAt || Date.now());
  const speaker = String(req.body?.speaker || "Participant").trim() || "Participant";
  const role = String(req.body?.role || "Participant").trim() || "Participant";
  const senderId = req.body?.senderId ? String(req.body.senderId) : undefined;
  const timestamp =
    String(req.body?.timestamp || "").trim() ||
    new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  const entry: PersistedTranscriptEntry = {
    id: entryId,
    speaker,
    role,
    text,
    timestamp,
    createdAt,
    isFinal: true,
  };

  const existing = roomTranscriptEntriesMap.get(room) || [];
  const existingIdx = existing.findIndex((e) => e.id === entryId);
  const changed = existingIdx === -1 || existing[existingIdx].text !== text;
  if (changed) {
    const next =
      existingIdx === -1
        ? [...existing, entry].slice(-2000)
        : existing.map((item, idx) => (idx === existingIdx ? entry : item));
    roomTranscriptEntriesMap.set(room, next);
    scheduleTranscriptFlush();

    const roomMap = webrtcRooms.get(room);
    if (roomMap) {
      const payload = {
        type: "transcript-entry",
        room,
        senderId: senderId || null,
        entry,
        createdAt,
      };
      for (const [peerId, client] of roomMap.entries()) {
        if (senderId && peerId === senderId) continue;
        writeSseEvent(client.res, payload);
      }
    }
  }

  return res.json({ success: true, id: entryId, createdAt });
});

app.post("/api/webrtc/caption", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const text = String(req.body?.text || "").trim();
  if (!rawRoom || !text) {
    return res.status(400).json({ success: false, error: "room and text are required" });
  }
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const senderId = req.body?.senderId ? String(req.body.senderId) : undefined;
  const senderName = String(req.body?.senderName || req.body?.speaker || "Participant").trim() || "Participant";
  const role = String(req.body?.role || "Participant").trim() || "Participant";
  const isFinal = Boolean(req.body?.isFinal);
  const createdAt = Number(req.body?.createdAt || Date.now());
  const timestamp =
    String(req.body?.timestamp || "").trim() ||
    new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const id = req.body?.id ? String(req.body.id) : undefined;

  const roomMap = webrtcRooms.get(room);
  let delivered = 0;
  if (roomMap) {
    const boundedText = text.slice(0, 1200);
    const payload = {
      type: "caption",
      room,
      senderId: senderId || "speaker",
      senderName,
      senderRole: role,
      role,
      id,
      text: boundedText,
      isFinal,
      timestamp,
      data: {
        id,
        text: boundedText,
        isFinal,
        time: timestamp,
        timestamp,
        role,
      },
      createdAt,
    };
    for (const [peerId, client] of roomMap.entries()) {
      if (senderId && peerId === senderId) continue;
      writeSseEvent(client.res, payload);
      delivered++;
    }
  }

  return res.json({ success: true, delivered });
});

// --- Dedicated Non-Hallucinating Multilingual Speech-to-Text ---
// Pipeline:
//  1) Optional dedicated Cloud STT if API key is configured (Deepgram Nova-3 or Google Cloud Speech-to-Text)
//  2) Built-in zero-key Acoustic STT via Silero VAD + Sherpa-ONNX (pure Transducer/CTC, non-autoregressive — zero LLM/Whisper hallucinations):
//     - NVIDIA NeMo Parakeet TDT 0.6B v3 (int8): 25 European languages (en, es, fr, de, pt, it, nl, pl, ru, uk, etc.) with native punctuation & capitalization
//     - FunASR SenseVoiceSmall (int8): Chinese, Cantonese, Japanese, Korean with built-in ITN punctuation
//     - Meta Omnilingual ASR 300M CTC (int8): 1,600+ global languages (Arabic, Hindi, Igbo, Yoruba, Hausa, Swahili, Bengali, Turkish, Vietnamese, Thai, Indonesian, etc.)

type SttEngineKey = "parakeet_v3" | "sense_voice" | "omnilingual_ctc";

interface SherpaOfflineStream {
  acceptWaveform(obj: { samples: Float32Array; sampleRate: number }): void;
}

interface SherpaOfflineRecognizer {
  createStream(): SherpaOfflineStream;
  decode(stream: SherpaOfflineStream): void;
  getResult(stream: SherpaOfflineStream): { text?: string };
}

interface SherpaOnnxModule {
  OfflineRecognizer: new (config: Record<string, unknown>) => SherpaOfflineRecognizer;
}

interface OrtTensor {
  data: Float32Array | BigInt64Array;
}

interface OrtSession {
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
}

interface OrtModule {
  InferenceSession: {
    create(path: string, options?: Record<string, unknown>): Promise<OrtSession>;
  };
  Tensor: new (type: string, data: Float32Array | BigInt64Array, dims: number[]) => OrtTensor;
}

const SHERPA_MODELS_DIR = path.join(os.tmpdir(), "bp_sherpa_models");

const PARAKEET_V3_LANGS = new Set([
  "en", "es", "fr", "de", "pt", "it", "nl", "pl", "ru", "uk",
  "sv", "da", "fi", "el", "cs", "ro", "hu", "bg", "hr", "et",
  "lt", "lv", "mt", "sk", "sl",
]);

const SENSEVOICE_LANGS = new Set(["zh", "yue", "ja", "ko"]);

const selectAcousticEngine = (baseLang: string): SttEngineKey => {
  if (!baseLang || baseLang === "auto" || PARAKEET_V3_LANGS.has(baseLang)) {
    return "parakeet_v3";
  }
  if (SENSEVOICE_LANGS.has(baseLang)) {
    return "sense_voice";
  }
  return "omnilingual_ctc";
};

const activeDownloadPromises = new Map<string, Promise<void>>();

const downloadFileAtomic = (url: string, destPath: string): Promise<void> => {
  if (fs.existsSync(destPath)) {
    try {
      if (fs.statSync(destPath).size > 512) return Promise.resolve();
    } catch {
      /* re-download */
    }
  }
  const existing = activeDownloadPromises.get(destPath);
  if (existing) return existing;

  const p = (async () => {
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
    const res = await fetch(url, { redirect: "follow" });
    if (!res.ok || !res.body) {
      throw new Error(`Model download failed (${res.status}) for ${url}`);
    }
    const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
    const ws = fs.createWriteStream(tmpPath);
    const reader = res.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          if (!ws.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => ws.once("drain", resolve));
          }
        }
      }
      await new Promise<void>((resolve, reject) => {
        ws.on("finish", resolve);
        ws.on("error", reject);
        ws.end();
      });
      await fs.promises.rename(tmpPath, destPath);
    } catch (err) {
      ws.destroy();
      await fs.promises.unlink(tmpPath).catch(() => {});
      throw err;
    }
  })().finally(() => {
    activeDownloadPromises.delete(destPath);
  });

  activeDownloadPromises.set(destPath, p);
  return p;
};

let ortModPromise: Promise<OrtModule> | null = null;
let sileroVadSessionPromise: Promise<OrtSession> | null = null;

const getOrtModule = (): Promise<OrtModule> => {
  if (!ortModPromise) {
    ortModPromise = import("onnxruntime-node").then((m) => {
      const mod = (m as unknown as { default?: OrtModule }).default || (m as unknown as OrtModule);
      return mod;
    });
  }
  return ortModPromise;
};

const getSileroVadSession = (): Promise<OrtSession> => {
  if (!sileroVadSessionPromise) {
    sileroVadSessionPromise = (async () => {
      const vadPath = path.join(SHERPA_MODELS_DIR, "silero-vad", "model.onnx");
      await downloadFileAtomic(
        "https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/model.onnx",
        vadPath,
      );
      const ort = await getOrtModule();
      return ort.InferenceSession.create(vadPath, {
        executionProviders: ["cpu"],
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
      });
    })().catch((err) => {
      sileroVadSessionPromise = null;
      throw err;
    });
  }
  return sileroVadSessionPromise;
};

// Runs Silero VAD over 16kHz mono PCM to isolate verified human speech frames and discard silence/background noise.
const extractSpeechWithSileroVad = async (pcm: Float32Array): Promise<Float32Array | null> => {
  const frameSize = 512; // 32ms at 16kHz
  const numFrames = Math.floor(pcm.length / frameSize);
  if (numFrames < 6) return null;

  try {
    const [ort, vad] = await Promise.all([getOrtModule(), getSileroVadSession()]);
    const sr = new ort.Tensor("int64", BigInt64Array.from([16000n]), []);
    let state: OrtTensor = new ort.Tensor("float32", new Float32Array(2 * 1 * 128), [2, 1, 128]);

    const probs = new Float32Array(numFrames);
    let speechFrames = 0;
    let inSpeech = false;

    for (let f = 0; f < numFrames; f++) {
      const start = f * frameSize;
      const frame = pcm.subarray(start, start + frameSize);
      const input = new ort.Tensor("float32", frame, [1, frameSize]);
      const out = await vad.run({ input, sr, state });
      const prob = Number((out.output?.data as Float32Array | undefined)?.[0] ?? 0);
      if (out.stateN) {
        state = out.stateN;
      }
      probs[f] = prob;
      if (prob >= 0.42) {
        inSpeech = true;
        speechFrames++;
      } else if (inSpeech && prob >= 0.28) {
        speechFrames++;
      } else {
        inSpeech = false;
      }
    }

    // Require at least ~192ms of actual human speech so clicks, breathing, and room noise never produce captions
    if (speechFrames < 6) {
      return null;
    }

    // Find speech span with 6-frame (~192ms) lead/trail padding so initial/final consonants stay intact
    const padFrames = 6;
    let firstSpeech = -1;
    let lastSpeech = -1;
    for (let f = 0; f < numFrames; f++) {
      if (probs[f] >= 0.35) {
        if (firstSpeech === -1) firstSpeech = f;
        lastSpeech = f;
      }
    }
    if (firstSpeech === -1 || lastSpeech === -1) return null;

    const startSample = Math.max(0, (firstSpeech - padFrames) * frameSize);
    const endSample = Math.min(pcm.length, (lastSpeech + 1 + padFrames) * frameSize);
    return pcm.subarray(startSample, endSample);
  } catch {
    // If VAD fails transiently, fall back to a strict RMS energy check rather than dropping real speech
    let sumSq = 0;
    for (let i = 0; i < pcm.length; i += 4) {
      sumSq += pcm[i] * pcm[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, Math.floor(pcm.length / 4)));
    return rms >= 0.008 ? pcm : null;
  }
};

let sherpaModPromise: Promise<SherpaOnnxModule> | null = null;
const getSherpaModule = (): Promise<SherpaOnnxModule> => {
  if (!sherpaModPromise) {
    sherpaModPromise = import("sherpa-onnx-node").then((m) => {
      const mod = (m as unknown as { default?: SherpaOnnxModule }).default || (m as unknown as SherpaOnnxModule);
      return mod;
    });
  }
  return sherpaModPromise;
};

let activeSttEngine: { key: SttEngineKey; langHint: string; recognizer: SherpaOfflineRecognizer } | null = null;
let sttIdleReleaseTimer: ReturnType<typeof setTimeout> | null = null;
let sttExecutionQueue: Promise<unknown> = Promise.resolve();

const touchSttIdleTimer = () => {
  if (sttIdleReleaseTimer) {
    clearTimeout(sttIdleReleaseTimer);
  }
  sttIdleReleaseTimer = setTimeout(() => {
    activeSttEngine = null;
    sttIdleReleaseTimer = null;
  }, 10 * 60 * 1000);
};

// Loads lazily on first transcription request so idle server memory stays lean, keeping at most one model resident.
const getAcousticRecognizer = async (
  engineKey: SttEngineKey,
  baseLang: string,
): Promise<SherpaOfflineRecognizer> => {
  touchSttIdleTimer();
  const normalizedHint = engineKey === "sense_voice" ? (SENSEVOICE_LANGS.has(baseLang) ? baseLang : "auto") : "";
  if (activeSttEngine && activeSttEngine.key === engineKey && activeSttEngine.langHint === normalizedHint) {
    return activeSttEngine.recognizer;
  }

  // Release previous recognizer reference first so only one acoustic model stays resident in memory
  activeSttEngine = null;
  const sherpa = await getSherpaModule();

  if (engineKey === "parakeet_v3") {
    const dir = path.join(SHERPA_MODELS_DIR, "parakeet-tdt-0.6b-v3-int8");
    const base = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/main";
    await Promise.all([
      downloadFileAtomic(`${base}/encoder.int8.onnx`, path.join(dir, "encoder.int8.onnx")),
      downloadFileAtomic(`${base}/decoder.int8.onnx`, path.join(dir, "decoder.int8.onnx")),
      downloadFileAtomic(`${base}/joiner.int8.onnx`, path.join(dir, "joiner.int8.onnx")),
      downloadFileAtomic(`${base}/tokens.txt`, path.join(dir, "tokens.txt")),
    ]);
    const recognizer = new sherpa.OfflineRecognizer({
      featConfig: { sampleRate: 16000, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: path.join(dir, "encoder.int8.onnx"),
          decoder: path.join(dir, "decoder.int8.onnx"),
          joiner: path.join(dir, "joiner.int8.onnx"),
        },
        tokens: path.join(dir, "tokens.txt"),
        modelType: "nemo_transducer",
        numThreads: 1,
        provider: "cpu",
        debug: 0,
      },
      decodingMethod: "greedy_search",
    });
    activeSttEngine = { key: engineKey, langHint: "", recognizer };
    return recognizer;
  }

  if (engineKey === "sense_voice") {
    const dir = path.join(SHERPA_MODELS_DIR, "sense-voice-int8");
    const base = "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09/resolve/main";
    await Promise.all([
      downloadFileAtomic(`${base}/model.int8.onnx`, path.join(dir, "model.int8.onnx")),
      downloadFileAtomic(`${base}/tokens.txt`, path.join(dir, "tokens.txt")),
    ]);
    const recognizer = new sherpa.OfflineRecognizer({
      featConfig: { sampleRate: 16000, featureDim: 80 },
      modelConfig: {
        senseVoice: {
          model: path.join(dir, "model.int8.onnx"),
          language: normalizedHint === "auto" ? "" : normalizedHint,
          useInverseTextNormalization: 1,
        },
        tokens: path.join(dir, "tokens.txt"),
        numThreads: 1,
        provider: "cpu",
        debug: 0,
      },
    });
    activeSttEngine = { key: engineKey, langHint: normalizedHint, recognizer };
    return recognizer;
  }

  const dir = path.join(SHERPA_MODELS_DIR, "omnilingual-300m-ctc-int8");
  const base = "https://huggingface.co/csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/resolve/main";
  await Promise.all([
    downloadFileAtomic(`${base}/model.int8.onnx`, path.join(dir, "model.int8.onnx")),
    downloadFileAtomic(`${base}/tokens.txt`, path.join(dir, "tokens.txt")),
  ]);
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      omnilingual: {
        model: path.join(dir, "model.int8.onnx"),
      },
      tokens: path.join(dir, "tokens.txt"),
      numThreads: 1,
      provider: "cpu",
      debug: 0,
    },
  });
  activeSttEngine = { key: engineKey, langHint: "", recognizer };
  return recognizer;
};

const MIME_TO_EXT_MAP: Record<string, string> = {
  "audio/webm": ".webm",
  "audio/ogg": ".ogg",
  "audio/mp4": ".mp4",
  "audio/aac": ".aac",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "video/webm": ".webm",
};

// Unicode-safe sanitizer that preserves ALL multilingual scripts (Latin, Arabic, Hindi/Devanagari, CJK, Cyrillic, African diacritics)
// while removing metadata markers or non-speech tags.
const sanitizeAcousticTranscript = (raw: string): string => {
  const cleaned = raw
    .replace(/<\|[^|]*\|>/g, " ")
    .replace(/^(\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+)$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  // Require at least one real Unicode letter or digit (works across English, Arabic, Chinese, Hindi, Yoruba, Igbo, Russian, etc.)
  if (!/[\p{L}\p{N}]/u.test(cleaned)) return "";
  return cleaned;
};

const sttConcurrencyLimit = Math.max(
  2,
  Math.min(os.cpus().length || 2, Number(process.env.STT_MAX_CONCURRENCY || 4)),
);
const sttSemaphore = new AsyncSemaphore(sttConcurrencyLimit, 24);
const voiceCloneSemaphore = new AsyncSemaphore(
  Math.max(2, Math.min(os.cpus().length || 2, Number(process.env.VOICE_CLONE_MAX_CONCURRENCY || 4))),
  20,
);

app.post("/api/webrtc/transcribe", async (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const rawAudio = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
  const mimeRaw = String(req.body?.mimeType || "audio/webm").split(";")[0].trim().toLowerCase();
  const ext = MIME_TO_EXT_MAP[mimeRaw] || ".webm";

  if (!rawRoom || !rawAudio) {
    return res.status(400).json({ success: false, error: "room and audioBase64 are required" });
  }

  const base64Body = rawAudio.includes(",") ? rawAudio.slice(rawAudio.indexOf(",") + 1) : rawAudio;
  const audioBuffer = Buffer.from(base64Body, "base64");
  if (audioBuffer.length < 400 || audioBuffer.length > 4_500_000) {
    return res.status(400).json({ success: false, error: "Audio chunk size out of bounds" });
  }

  const acquireTask = sttSemaphore.tryAcquire();
  if (!acquireTask) {
    res.setHeader("Retry-After", "2");
    return res.status(503).json({
      success: false,
      error: "Transcription workers are currently at capacity. Please retry shortly.",
    });
  }
  const releaseSttSlot = await acquireTask;

  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const senderId = req.body?.senderId ? String(req.body.senderId).trim() : undefined;
  const speaker = String(req.body?.speaker || req.body?.senderName || "Participant").trim() || "Participant";
  const role = String(req.body?.role || "Participant").trim() || "Participant";
  const langRaw = String(req.body?.language || "en-US").trim();
  const baseLang = langRaw.split("-")[0].toLowerCase();
  const persist = req.body?.persist !== false;
  const broadcast = req.body?.broadcast !== false;

  const jobId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inPath = path.join(tmpDir, `bp_stt_in_${jobId}${ext}`);
  const outPath = path.join(tmpDir, `bp_stt_out_${jobId}.pcm`);

  try {
    await fs.promises.writeFile(inPath, audioBuffer);
    // Decode to clean 16kHz mono float32 PCM with an 80Hz high-pass filter to remove low-frequency mic rumble/hum
    await execFileAsync(
      "/usr/bin/ffmpeg",
      [
        "-y",
        "-i",
        inPath,
        "-af",
        "highpass=f=80",
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "-ac",
        "1",
        "-ar",
        "16000",
        outPath,
      ],
      { timeout: 10000 },
    );

    const pcmBuf = await fs.promises.readFile(outPath);
    if (pcmBuf.byteLength < 12800) {
      return res.json({ success: true, text: "", skipped: "too_short" });
    }

    const alignedAb = pcmBuf.buffer.slice(pcmBuf.byteOffset, pcmBuf.byteOffset + pcmBuf.byteLength);
    const fullPcm = new Float32Array(alignedAb);

    // 1) Neural Silero VAD gate: isolate actual human speech and drop silence/room noise before STT ever runs
    const speechPcm = await extractSpeechWithSileroVad(fullPcm);
    if (!speechPcm || speechPcm.length < 3200) {
      return res.json({ success: true, text: "", skipped: "silence" });
    }

    // Gentle loudness leveling ONLY on verified human speech (capped at 2.5x so background noise is never over-amplified)
    let maxAbs = 0;
    for (let i = 0; i < speechPcm.length; i += 2) {
      const a = Math.abs(speechPcm[i]);
      if (a > maxAbs) maxAbs = a;
    }
    let readyPcm = speechPcm;
    if (maxAbs > 0.015 && maxAbs < 0.25) {
      const gain = Math.min(2.5, 0.45 / maxAbs);
      readyPcm = new Float32Array(speechPcm.length);
      for (let i = 0; i < speechPcm.length; i++) {
        readyPcm[i] = Math.max(-1, Math.min(1, speechPcm[i] * gain));
      }
    }

    // 2) Run built-in local non-hallucinating multilingual acoustic STT (zero external API keys required)
    const engineKey = selectAcousticEngine(baseLang);
    const rawText = (await (sttExecutionQueue = sttExecutionQueue
      .catch(() => {})
      .then(async () => {
        const recognizer = await getAcousticRecognizer(engineKey, baseLang === "auto" ? "en" : baseLang);
        const stream = recognizer.createStream();
        stream.acceptWaveform({ sampleRate: 16000, samples: readyPcm });
        recognizer.decode(stream);
        const result = recognizer.getResult(stream);
        return String(result?.text || "").trim();
      }))) as string;

    const cleanedText = sanitizeAcousticTranscript(rawText);
    if (!cleanedText) {
      return res.json({ success: true, text: "", skipped: "noise" });
    }

    const createdAt = Number(req.body?.createdAt || Date.now());
    const timestamp =
      String(req.body?.timestamp || "").trim() ||
      new Date(createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const entryId = String(req.body?.id || `tr_${createdAt}_${Math.random().toString(36).slice(2, 6)}`);
    const entry: PersistedTranscriptEntry = {
      id: entryId,
      speaker,
      role,
      text: cleanedText.slice(0, 1200),
      timestamp,
      createdAt,
      isFinal: true,
    };

    if (persist) {
      const existing = roomTranscriptEntriesMap.get(room) || [];
      roomTranscriptEntriesMap.set(room, [...existing, entry].slice(-2000));
      scheduleTranscriptFlush();
    }

    if (broadcast) {
      const roomMap = webrtcRooms.get(room);
      if (roomMap) {
        const captionPayload = {
          type: "caption",
          room,
          senderId: senderId || "speaker",
          senderName: speaker,
          senderRole: role,
          role,
          id: entryId,
          text: entry.text,
          isFinal: true,
          timestamp,
          data: {
            id: entryId,
            text: entry.text,
            isFinal: true,
            time: timestamp,
            timestamp,
            role,
          },
          createdAt,
        };
        const transcriptPayload = {
          type: "transcript-entry",
          room,
          senderId: senderId || null,
          entry,
          createdAt,
        };
        for (const [peerId, client] of roomMap.entries()) {
          if (senderId && peerId === senderId) continue;
          writeSseEvent(client.res, captionPayload);
          if (persist) {
            writeSseEvent(client.res, transcriptPayload);
          }
        }
      }
    }

    return res.json({ success: true, text: entry.text, entry });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  } finally {
    releaseSttSlot();
    fs.promises.unlink(inPath).catch(() => {});
    fs.promises.unlink(outPath).catch(() => {});
  }
});

app.post("/api/livekit/mute-participant", requireAuth, async (req, res) => {
  try {
    const rawRoom = String(req.body?.roomName || req.body?.room || "").trim();
    const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
    const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
    const cleanRoom = sanitizeWebRtcRoom(rawRoom);
    const room = resolveCanonicalEntityRoom(cleanRoom, { courseId, eventId });
    const role = String(req.body?.role || "");
    const isGuestSpeaker = Boolean(req.body?.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
    const explicitHost = req.body?.isHost === true || req.body?.isHost === "1";
    const existingMeta = roomMetaMap.get(room);
    const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);

    const isHostCaller = isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom);
    const senderId = String(req.body?.senderId || "host");
    const senderUserId = req.body?.senderUserId ? String(req.body.senderUserId) : undefined;
    const isModeratorCaller = !isHostCaller && isRoomModerator(room, senderId, senderUserId);

    if (!isHostCaller && !isModeratorCaller) {
      return res.status(403).json({ success: false, error: "Only hosts or moderators may mute participants." });
    }
    if (!room) {
      return res.status(400).json({ success: false, error: "roomName is required" });
    }

    const mediaKind = String(req.body?.mediaKind || "audio").toLowerCase();
    const applyToAll = Boolean(req.body?.muteAll || req.body?.videoOffAll || req.body?.applyToAll);
    const muteAudio = mediaKind === "audio" || mediaKind === "all" || Boolean(req.body?.muteAll) || req.body?.muted === true;
    const turnOffVideo = mediaKind === "video" || mediaKind === "all" || Boolean(req.body?.videoOffAll) || req.body?.videoOff === true;
    const participantIdentity = req.body?.participantIdentity ? String(req.body.participantIdentity) : "";
    const targetId = req.body?.targetId ? String(req.body.targetId) : participantIdentity;
    const senderName = String(req.body?.senderName || (isHostCaller ? "Host" : "Moderator"));

    // Forward SFU mute command to KeySafe (best-effort)
    fetch(`${KEYSAFE_PROXY_BASE}/api/livekit/mute-participant`, {
      method: "POST",
      headers: getKeySafeHeaders("live"),
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        roomName: room,
        room,
        participantIdentity,
        targetId,
        applyToAll,
        muteAudio,
        turnOffVideo,
        mediaKind,
        senderId,
        senderName,
        role,
        isHost: true,
      }),
    }).catch(() => {});

    // Relay immediate SSE control signal + update Native WebRTC room peer state
    const roomMap = webrtcRooms.get(room);
    let delivered = 0;
    if (roomMap) {
      const controlPayload = {
        type: "host-media-control",
        senderId,
        senderName,
        senderRole: isHostCaller ? "Host" : "Moderator",
        senderIsHost: isHostCaller,
        targetId: applyToAll ? null : targetId || null,
        data: {
          applyToAll,
          muteAudio,
          turnOffVideo,
          muted: muteAudio,
          videoOff: turnOffVideo,
          senderIsHost: isHostCaller,
          senderRole: isHostCaller ? "Host" : "Moderator",
        },
        createdAt: Date.now(),
      };
      for (const [peerId, client] of roomMap.entries()) {
        if (peerId === senderId) continue;
        // Moderators can never mute or disable video of the Host
        if (!isHostCaller && client.isHost) continue;
        if (!applyToAll && targetId && peerId !== targetId) continue;
        if (!client.watcherOnly) {
          if (muteAudio) client.isMuted = true;
          if (turnOffVideo) client.isVideoOff = true;
        }
        writeSseEvent(client.res, controlPayload);
        delivered++;
      }
      broadcastPeersSnapshot(room);
    }

    return res.json({ success: true, delivered, muteAudio, turnOffVideo, applyToAll });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

app.get("/api/webrtc/events", (req, res) => {
  const requestedRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(requestedRoom, { courseId, eventId });
  const watcherOnly = String(req.query.watcherOnly || "") === "1";
  const inLiveCall = String(req.query.inLiveCall || "") === "1";
  const userId =
    String(req.query.userId || "").trim() ||
    (watcherOnly ? `watcher_${Math.random().toString(36).slice(2, 10)}` : "");
  const displayName = String(req.query.userName || req.query.displayName || "Participant").trim();
  const role = String(req.query.role || "student").trim();
  const email = normalizeLiveEmail(req.query.email);
  const sessionId = normalizeLiveSessionId(req.query.sessionId) || normalizeLiveSessionId(userId);
  const isHost = String(req.query.isHost || "") === "1";
  const isMuted = String(req.query.isMuted || "") === "1";
  const isVideoOff = String(req.query.isVideoOff || "") === "1";
  const isScreenSharing = String(req.query.isScreenSharing || "") === "1";
  const handRaised = String(req.query.handRaised || "") === "1";
  const rawCameraOrientation = String(req.query.cameraOrientation || "").trim().toLowerCase();
  const cameraOrientation: "landscape" | "portrait" | undefined =
    rawCameraOrientation === "portrait" || rawCameraOrientation === "landscape"
      ? rawCameraOrientation
      : undefined;

  if (!room || !userId) {
    return res.status(400).json({ error: "room and userId are required" });
  }

  const roleLower = role.toLowerCase();
  const isSpeakerRole = roleLower === "guest_speaker" || roleLower === "speaker";
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);
  const isHostCaller = isAuthorizedHostCaller(role, isSpeakerRole, isHost, isEventRoom);
  const hostPresent = hasActiveHostInRoom(room, isEventRoom);

  const isCallParticipant = !watcherOnly || inLiveCall;
  if (isCallParticipant && email && hasDuplicateActiveEmailInRoom(room, email, sessionId, userId)) {
    if (isHostCaller) {
      roomActiveEmailsMap.get(room)?.delete(email);
    } else {
      return res.status(409).json({
        error: "DUPLICATE_EMAIL_IN_CALL",
        status: "DUPLICATE_EMAIL_IN_CALL",
        message: "This email address is already active in this live call. You cannot join the same live call twice.",
      });
    }
  }

  if (!watcherOnly && !isHostCaller) {
    if (!existingMeta || existingMeta.status !== "active") {
      return res.status(403).json({
        error: existingMeta?.status === "ended" ? "ENDED" : "INACTIVE_STUDENT_REJECTED",
        message: isEventRoom ? "Waiting for host to enter the event room." : "Session has not been started or restarted by the host yet.",
      });
    }
  }

  req.setTimeout(0);
  res.setTimeout?.(0);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  type FlushableResponse = express.Response & { flushHeaders?: () => void };
  (res as FlushableResponse).flushHeaders?.();

  const now = Date.now();
  if (isHostCaller) {
    void activateSingleEntityRoom(room, { courseId, eventId });
  }

  const keepAliveTimer = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      clearInterval(keepAliveTimer);
      return;
    }
    try {
      res.write(": keep-alive\n\n");
    } catch {
      clearInterval(keepAliveTimer);
    }
  }, 25000);

  if (!webrtcRooms.has(room)) {
    webrtcRooms.set(room, new Map());
  }

  const roomMap = webrtcRooms.get(room)!;
  const client: PeerClient = {
    id: userId,
    displayName,
    role,
    email: isCallParticipant ? email : undefined,
    sessionId: isCallParticipant ? sessionId : undefined,
    inLiveCall,
    isMuted,
    isVideoOff,
    isScreenSharing,
    handRaised,
    cameraOrientation,
    joinedAt: now,
    lastSeen: now,
    watcherOnly,
    isHost: (!watcherOnly || inLiveCall) && isHostCaller,
    res,
  };
  roomMap.set(userId, client);
  if (isCallParticipant && email) {
    claimRoomEmail(room, email, sessionId || userId, userId, undefined, true);
  }

  const metaNow = roomMetaMap.get(room);
  const existingPeers = watcherOnly ? [] : getActivePeersList(roomMap, userId);
  const initialSnapshotPeers = watcherOnly ? [] : selectScaledPeersSnapshot(existingPeers);

  const initialRoomStatus = metaNow?.status || (liveKitActiveRooms.has(room) ? "active" : "empty");

  writeSseEvent(res, {
    type: "init",
    peers: initialSnapshotPeers,
    totalPeerCount: watcherOnly ? 0 : existingPeers.length + 1,
    roomStatus: initialRoomStatus,
    hostPresent: isHostCaller || hostPresent,
    startedAt: metaNow?.startedAt || null,
    endedAt: metaNow?.endedAt || null,
    moderators: getRoomModerators(room),
    ...(isEventRoom ? { breakout: serializeBreakoutState(room) } : {}),
    ...(isHostCaller || isEventRoom || isRoomModerator(room, userId) ? { waiting: getRoomWaitingList(room) } : {}),
  });

  if (!watcherOnly) {
    broadcastPeersSnapshot(room);
  }

  req.on("close", () => {
    clearInterval(keepAliveTimer);
    if (roomMap.get(userId) === client) {
      roomMap.delete(userId);
    }
    if (isCallParticipant && (client.email || client.sessionId)) {
      releaseRoomEmail(room, client.email, client.sessionId, client.id);
    }
    const remaining = getActivePeersList(roomMap).length;
    if (roomMap.size === 0) {
      webrtcRooms.delete(room);
    }
    // NEVER end or flip an active room to "empty" when the host's SSE socket drops (network loss, crash, refresh, or PiP).
    // Only explicit /api/webrtc/end-room or /api/livekit/end-room closes the room for everyone.
    if (client.isHost && roomMap.size > 0) {
      const anyOtherHostSocket = Array.from(roomMap.values()).some((p) => p.isHost);
      const currentMeta = roomMetaMap.get(room);
      if (!anyOtherHostSocket && currentMeta?.status === "active") {
        currentMeta.lastHostSeenAt = undefined;
        currentMeta.updatedAt = Date.now();
        for (const watcher of roomMap.values()) {
          writeSseEvent(watcher.res, {
            type: "room-status",
            status: "active",
            hostPresent: false,
            hostDisconnected: true,
          });
        }
        scheduleRoomStateFlush();
      }
    }
    if (!watcherOnly && remaining > 0) {
      broadcastPeersSnapshot(room);
    }
  });
});

app.post("/api/webrtc/signal", (req, res) => {
  const { room: rawRoom, courseId, eventId, senderId, senderName, senderRole, targetId, type, data } = req.body || {};
  const sanitized = sanitizeWebRtcRoom(String(rawRoom || ""));
  if (!sanitized || !senderId || !type) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  const room = resolveCanonicalEntityRoom(sanitized, {
    courseId: courseId ? String(courseId).trim() : undefined,
    eventId: eventId ? String(eventId).trim() : undefined,
  });

  const roomMap = webrtcRooms.get(room);
  if (!roomMap) {
    return res.json({ success: true, delivered: 0 });
  }

  const signalPayload = {
    type,
    senderId,
    senderName: senderName || "Participant",
    senderRole: senderRole || "Learner",
    targetId: targetId ?? null,
    data,
    createdAt: Date.now(),
  };

  let delivered = 0;
  if (targetId) {
    const targetPeer = roomMap.get(String(targetId));
    if (targetPeer) {
      writeSseEvent(targetPeer.res, signalPayload);
      delivered++;
    }
  } else {
    for (const [peerId, peer] of roomMap.entries()) {
      if (peerId !== senderId) {
        writeSseEvent(peer.res, signalPayload);
        delivered++;
      }
    }
  }

  return res.json({ success: true, delivered });
});

app.post("/api/webrtc/state", (req, res) => {
  const { room: rawRoom, courseId, eventId, userId, displayName, role, isMuted, isVideoOff, isScreenSharing, handRaised, cameraOrientation } = req.body || {};
  const sanitized = sanitizeWebRtcRoom(String(rawRoom || ""));
  if (!sanitized || !userId) {
    return res.status(400).json({ error: "room and userId are required" });
  }
  const room = resolveCanonicalEntityRoom(sanitized, {
    courseId: courseId ? String(courseId).trim() : undefined,
    eventId: eventId ? String(eventId).trim() : undefined,
  });
  const roomMap = webrtcRooms.get(room);
  const client = roomMap?.get(String(userId));
  if (client) {
    if (displayName !== undefined) client.displayName = String(displayName);
    if (role !== undefined) client.role = String(role);
    if (isMuted !== undefined) client.isMuted = Boolean(isMuted);
    if (isVideoOff !== undefined) client.isVideoOff = Boolean(isVideoOff);
    if (isScreenSharing !== undefined) client.isScreenSharing = Boolean(isScreenSharing);
    if (handRaised !== undefined) client.handRaised = Boolean(handRaised);
    if (cameraOrientation === "portrait" || cameraOrientation === "landscape") {
      client.cameraOrientation = cameraOrientation;
    }
    client.lastSeen = Date.now();
    broadcastPeersSnapshot(room);
  }
  return res.json({ success: true });
});

app.post("/api/webrtc/leave", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const userId = String(req.body?.userId || "").trim();
  const isHostParam = Boolean(req.body?.isHost);
  if (!room) {
    return res.json({ isRoomNowEmpty: false, remainingCount: 0 });
  }
  const roomMap = webrtcRooms.get(room);
  const leavingClient = roomMap?.get(userId);
  const leavingEmail = normalizeLiveEmail(req.body?.email) || leavingClient?.email;
  const leavingSessionId = normalizeLiveSessionId(req.body?.sessionId) || leavingClient?.sessionId;
  const isWatcherOnly = Boolean(req.body?.watcherOnly || leavingClient?.watcherOnly);
  const wasHost = Boolean(isHostParam || leavingClient?.isHost);

  if (leavingEmail || leavingSessionId || userId) {
    releaseRoomEmail(room, leavingEmail, leavingSessionId, userId || undefined);
  }

  if (roomMap && userId) {
    roomMap.delete(userId);
  }
  const remainingCount = getActivePeersList(roomMap).length;
  if (roomMap && roomMap.size === 0) {
    webrtcRooms.delete(room);
  }

  if (isWatcherOnly && !wasHost) {
    return res.json({ isRoomNowEmpty: false, remainingCount });
  }

  const meta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || meta?.isEventRoom);
  if (wasHost) {
    const anyHostRemaining = hasActiveHostInRoom(room, isEventRoom);
    if (!anyHostRemaining && meta) {
      meta.lastHostSeenAt = undefined;
      meta.updatedAt = Date.now();
      // NEVER flip an active room to "empty" or "ended" when the host disconnects or leaves —
      // remaining participants must continue uninterrupted until the host explicitly clicks "End Call for All".
      if (meta.status === "active" && roomMap) {
        for (const watcher of roomMap.values()) {
          writeSseEvent(watcher.res, {
            type: "room-status",
            status: "active",
            hostPresent: false,
            hostDisconnected: true,
          });
        }
      }
      scheduleRoomStateFlush();
    }
  }

  // Keep active sessions alive even if peers temporarily drop to 0 (e.g. host reconnecting or alone).
  // Only explicit /api/webrtc/end-room or /api/livekit/end-room should end a live call for everyone.
  broadcastPeersSnapshot(room);
  return res.json({ isRoomNowEmpty: false, remainingCount });
});

function closeWebRtcRoom(room: string, senderId?: string) {
  if (!room) return;
  const now = Date.now();
  const prev = roomMetaMap.get(room);
  const waitingEntriesBeforeClose = roomWaitingMap.get(room);
  if (waitingEntriesBeforeClose) {
    for (const entry of waitingEntriesBeforeClose.values()) {
      if (entry?.userId) {
        pushCallInSseToUser(entry.userId, {
          type: "waiting-room-ended",
          room,
          courseId: prev?.courseId,
          eventId: prev?.eventId,
          endedAt: now,
        });
      }
    }
  }
  liveKitActiveRooms.delete(room);
  recentLiveKitTokenIssuances.delete(room);
  roomWaitingMap.delete(room);
  roomModeratorsMap.delete(room);
  roomActiveEmailsMap.delete(room);
  cancelActiveRoomCallIns(room);
  void cleanupBreakoutStateOnMainRoomClose(room);
  for (const [k, v] of activeEntityRoomMap.entries()) {
    if (v === room) activeEntityRoomMap.delete(k);
  }
  roomMetaMap.set(room, {
    startedAt: prev?.startedAt || now,
    status: "ended",
    endedAt: now,
    updatedAt: now,
    isEventRoom: prev?.isEventRoom,
  });
  scheduleRoomStateFlush();
  void writeFirestoreRoomStatus(room, {
    status: "ended",
    startedAt: prev?.startedAt || now,
    endedAt: now,
    updatedAt: now,
  });

  if (webrtcRooms.has(room)) {
    const roomMap = webrtcRooms.get(room)!;
    for (const peer of roomMap.values()) {
      writeSseEvent(peer.res, {
        type: "room-ended",
        senderId: senderId || "host",
        senderName: "Host",
        targetId: null,
        createdAt: now,
      });
      try {
        peer.res.end();
      } catch {
        /* ignore */
      }
    }
    webrtcRooms.delete(room);
  }
}

app.post("/api/webrtc/end-room", requireAuth, (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const senderId = req.body?.senderId ? String(req.body.senderId) : undefined;
  closeWebRtcRoom(room, senderId);
  return res.json({ success: true });
});

// --- Server-Authoritative LiveKit Breakout Rooms Engine (Up to 20 Separate LiveKit Rooms, Multi-Round) ---
const MAX_BREAKOUT_ROOMS = 20;
const BREAKOUT_CLOSING_COUNTDOWN_MS = 60_000;

type BreakoutAssignmentMode = "pre_assigned" | "manual" | "auto_shuffle" | "self_select";
type BreakoutManagerPersistence = "persistent" | "single_round";

interface ServerBreakoutRoom {
  id: string;
  index: number;
  name: string;
  livekitRoomName: string;
}

interface ServerBreakoutManager {
  participantKey: string;
  identity: string;
  userId?: string;
  email?: string;
  displayName: string;
  persistence: BreakoutManagerPersistence;
  assignedRound: number;
  assignedAt: number;
}

interface ServerBreakoutBroadcast {
  id: string;
  message: string;
  senderName: string;
  sentAt: number;
  expiresAt: number;
}

interface ServerBreakoutParticipantMeta {
  participantKey: string;
  identity: string;
  userId?: string;
  email?: string;
  displayName: string;
}

interface ServerBreakoutState {
  mainRoom: string;
  status: "idle" | "active" | "closing";
  roundNumber: number;
  mode: BreakoutAssignmentMode;
  autoMove: boolean;
  durationMinutes: number | null;
  durationSeconds: number | null;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  closingStartedAt: number | null;
  closingEndsAt: number | null;
  rooms: ServerBreakoutRoom[];
  preAssignedRoomCount: number;
  preAssignedRoomNames: Record<string, string>;
  preAssignments: Record<string, string>;
  assignments: Record<string, string>;
  lockedAssignments: Record<string, string>;
  visitedRoomsByUser: Record<string, string[]>;
  visitedInPriorRoundsByUser: Record<string, string[]>;
  activeRoomByUser: Record<string, string>;
  participantDirectory: Record<string, ServerBreakoutParticipantMeta>;
  managers: Record<string, ServerBreakoutManager>;
  activeBroadcast: ServerBreakoutBroadcast | null;
  roundTimer?: ReturnType<typeof setTimeout>;
  closingTimer?: ReturnType<typeof setTimeout>;
}

const roomBreakoutMap = new Map<string, ServerBreakoutState>();

const normalizeBreakoutParticipantKey = (input: {
  participantKey?: unknown;
  email?: unknown;
  rawUserId?: unknown;
  userId?: unknown;
  identity?: unknown;
}): string => {
  if (typeof input.participantKey === "string" && input.participantKey.trim()) {
    return input.participantKey.trim().toLowerCase().slice(0, 160);
  }
  const normEmail = normalizeLiveEmail(input.email);
  if (normEmail) return `email:${normEmail}`;
  const rawUid = typeof input.rawUserId === "string" ? input.rawUserId.trim() : "";
  if (rawUid) return `uid:${rawUid.toLowerCase().slice(0, 120)}`;
  const rawIdentity = typeof input.identity === "string" ? input.identity.trim() : "";
  if (rawIdentity) {
    const stripped = rawIdentity
      .replace(/^\[Speaker\]\s*/i, "")
      .replace(/\s+-\s+[a-z0-9]{4,12}$/i, "")
      .trim()
      .toLowerCase();
    if (stripped) return `id:${stripped.slice(0, 120)}`;
  }
  const uid = typeof input.userId === "string" ? input.userId.trim() : "";
  if (uid) {
    const stripped = uid.replace(/_[a-z0-9]{6,10}$/i, "").trim().toLowerCase();
    return `uid:${(stripped || uid).slice(0, 120)}`;
  }
  return "";
};

const getBreakoutCandidateKeys = (input: {
  participantKey?: unknown;
  email?: unknown;
  rawUserId?: unknown;
  userId?: unknown;
  identity?: unknown;
}): string[] => {
  const keys = new Set<string>();
  const primary = normalizeBreakoutParticipantKey(input);
  if (primary) keys.add(primary);
  const normEmail = normalizeLiveEmail(input.email);
  if (normEmail) keys.add(`email:${normEmail}`);
  const rawUid = typeof input.rawUserId === "string" ? input.rawUserId.trim().toLowerCase().slice(0, 120) : "";
  if (rawUid) keys.add(`uid:${rawUid}`);
  const rawIdentity = typeof input.identity === "string" ? input.identity.trim() : "";
  if (rawIdentity) {
    const stripped = rawIdentity
      .replace(/^\[Speaker\]\s*/i, "")
      .replace(/\s+-\s+[a-z0-9]{4,12}$/i, "")
      .trim()
      .toLowerCase();
    if (stripped) keys.add(`id:${stripped.slice(0, 120)}`);
  }
  return Array.from(keys);
};

const findFirstMappedRoom = (map: Record<string, string>, keys: string[]): string | null => {
  for (const k of keys) {
    if (map[k]) return map[k];
  }
  return null;
};

const getCombinedVisitedRooms = (map: Record<string, string[]>, keys: string[]): Set<string> => {
  const combined = new Set<string>();
  for (const k of keys) {
    for (const rmId of map[k] || []) {
      combined.add(rmId);
    }
  }
  return combined;
};

const getOrCreateBreakoutState = (mainRoom: string): ServerBreakoutState => {
  let state = roomBreakoutMap.get(mainRoom);
  if (!state) {
    state = {
      mainRoom,
      status: "idle",
      roundNumber: 0,
      mode: "auto_shuffle",
      autoMove: true,
      durationMinutes: null,
      durationSeconds: null,
      roundStartedAt: null,
      roundEndsAt: null,
      closingStartedAt: null,
      closingEndsAt: null,
      rooms: [],
      preAssignedRoomCount: 2,
      preAssignedRoomNames: {},
      preAssignments: {},
      assignments: {},
      lockedAssignments: {},
      visitedRoomsByUser: {},
      visitedInPriorRoundsByUser: {},
      activeRoomByUser: {},
      participantDirectory: {},
      managers: {},
      activeBroadcast: null,
    };
    roomBreakoutMap.set(mainRoom, state);
  }
  return state;
};

const serializeBreakoutState = (mainRoom: string) => {
  const s = roomBreakoutMap.get(mainRoom);
  if (!s) {
    return {
      mainRoom,
      status: "idle" as const,
      roundNumber: 0,
      mode: "auto_shuffle" as BreakoutAssignmentMode,
      autoMove: true,
      durationMinutes: null as number | null,
      durationSeconds: null as number | null,
      roundStartedAt: null as number | null,
      roundEndsAt: null as number | null,
      closingStartedAt: null as number | null,
      closingEndsAt: null as number | null,
      rooms: [] as Array<ServerBreakoutRoom & { occupantCount: number; occupants: ServerBreakoutParticipantMeta[]; assignedCount: number }>,
      preAssignedRoomCount: 2,
      preAssignedRoomNames: {} as Record<string, string>,
      preAssignments: {} as Record<string, string>,
      assignments: {} as Record<string, string>,
      lockedAssignments: {} as Record<string, string>,
      visitedRoomsByUser: {} as Record<string, string[]>,
      visitedInPriorRoundsByUser: {} as Record<string, string[]>,
      activeRoomByUser: {} as Record<string, string>,
      participantDirectory: {} as Record<string, ServerBreakoutParticipantMeta>,
      managers: [] as ServerBreakoutManager[],
      activeBroadcast: null as ServerBreakoutBroadcast | null,
      serverNow: Date.now(),
    };
  }

  const now = Date.now();
  const activeBroadcast =
    s.activeBroadcast && s.activeBroadcast.expiresAt > now ? s.activeBroadcast : null;

  const roomsWithCounts = s.rooms.map((rm) => {
    const occupants: ServerBreakoutParticipantMeta[] = [];
    for (const [pKey, activeRmId] of Object.entries(s.activeRoomByUser)) {
      if (activeRmId === rm.id) {
        const meta = s.participantDirectory[pKey] || {
          participantKey: pKey,
          identity: pKey,
          displayName: "Participant",
        };
        occupants.push(meta);
      }
    }
    let assignedCount = 0;
    for (const assignedRmId of Object.values(s.assignments)) {
      if (assignedRmId === rm.id) assignedCount++;
    }
    return {
      ...rm,
      occupantCount: occupants.length,
      occupants,
      assignedCount,
    };
  });

  return {
    mainRoom: s.mainRoom,
    status: s.status,
    roundNumber: s.roundNumber,
    mode: s.mode,
    autoMove: s.autoMove,
    durationMinutes: s.durationMinutes,
    durationSeconds: s.durationSeconds,
    roundStartedAt: s.roundStartedAt,
    roundEndsAt: s.roundEndsAt,
    closingStartedAt: s.closingStartedAt,
    closingEndsAt: s.closingEndsAt,
    rooms: roomsWithCounts,
    preAssignedRoomCount: s.preAssignedRoomCount,
    preAssignedRoomNames: { ...s.preAssignedRoomNames },
    preAssignments: { ...s.preAssignments },
    assignments: { ...s.assignments },
    lockedAssignments: { ...s.lockedAssignments },
    visitedRoomsByUser: Object.fromEntries(
      Object.entries(s.visitedRoomsByUser).map(([k, v]) => [k, [...v]]),
    ),
    visitedInPriorRoundsByUser: Object.fromEntries(
      Object.entries(s.visitedInPriorRoundsByUser).map(([k, v]) => [k, [...v]]),
    ),
    activeRoomByUser: { ...s.activeRoomByUser },
    participantDirectory: { ...s.participantDirectory },
    managers: Object.values(s.managers),
    activeBroadcast,
    serverNow: now,
  };
};

const broadcastBreakoutState = (mainRoom: string, extraEvent?: Record<string, unknown>) => {
  const snapshot = serializeBreakoutState(mainRoom);
  broadcastRoomEvent(mainRoom, {
    type: "breakout-state",
    room: mainRoom,
    breakout: snapshot,
    updatedAt: Date.now(),
  });
  if (extraEvent) {
    broadcastRoomEvent(mainRoom, {
      ...extraEvent,
      room: mainRoom,
      breakout: snapshot,
      updatedAt: Date.now(),
    });
  }
  void writeFirestoreBreakoutState(mainRoom, snapshot, extraEvent);
  return snapshot;
};

const isBreakoutManagerActive = (
  state: ServerBreakoutState,
  candidateKeys: Array<string | undefined>,
): ServerBreakoutManager | null => {
  const cleaned = candidateKeys
    .filter((k): k is string => Boolean(k && String(k).trim()))
    .map((k) => String(k).trim().toLowerCase());
  if (cleaned.length === 0) return null;

  for (const mgr of Object.values(state.managers)) {
    const mgrKeys = [
      mgr.participantKey,
      mgr.email ? `email:${mgr.email.toLowerCase()}` : "",
      mgr.userId ? `uid:${mgr.userId.toLowerCase()}` : "",
      mgr.identity ? `id:${normalizeModeratorMatchKey(mgr.identity)}` : "",
      mgr.identity?.toLowerCase() || "",
    ].filter(Boolean);
    if (cleaned.some((c) => mgrKeys.includes(c))) {
      return mgr;
    }
  }
  return null;
};

const resolveBreakoutCallerPrivilege = (
  mainRoom: string,
  body: Record<string, unknown>,
): {
  isHost: boolean;
  isModerator: boolean;
  isManager: boolean;
  managerEntry: ServerBreakoutManager | null;
  participantKey: string;
} => {
  const existingMeta = roomMetaMap.get(mainRoom);
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const isEventRoom = Boolean(eventId || mainRoom.startsWith("evt-") || existingMeta?.isEventRoom);
  const role = String(body.role || "student").trim();
  const isGuestSpeaker = Boolean(body.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
  const explicitHost = body.isHost === true || body.isHost === "1";
  const identity = body.identity ? String(body.identity).trim() : undefined;
  const userId = body.userId ? String(body.userId).trim() : undefined;
  const rawUserId = body.rawUserId ? String(body.rawUserId).trim() : undefined;
  const displayName = body.displayName ? String(body.displayName).trim() : undefined;
  const email = normalizeLiveEmail(body.email);

  const isModerator = isRoomModerator(mainRoom, identity, userId, rawUserId, displayName);
  const isHost =
    isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom) ||
    isActingHostModerator(mainRoom, isEventRoom, identity, userId, rawUserId, displayName);
  const participantKey = normalizeBreakoutParticipantKey({
    participantKey: body.participantKey,
    email,
    rawUserId,
    userId,
    identity,
  });

  const state = roomBreakoutMap.get(mainRoom);
  const managerEntry = state
    ? isBreakoutManagerActive(state, [
        participantKey,
        email ? `email:${email}` : undefined,
        rawUserId ? `uid:${rawUserId.toLowerCase()}` : undefined,
        identity ? `id:${normalizeModeratorMatchKey(identity)}` : undefined,
        identity,
      ])
    : null;

  return {
    isHost,
    isModerator,
    isManager: Boolean(managerEntry),
    managerEntry,
    participantKey,
  };
};

async function deleteBreakoutLiveKitRooms(livekitRoomNames: string[]): Promise<void> {
  const uniqueNames = Array.from(new Set(livekitRoomNames.filter(Boolean)));
  if (uniqueNames.length === 0) return;

  const apiKey = (process.env.LIVEKIT_API_KEY || "").trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || "").trim();
  const rawUrl = (process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL || "").trim();

  if (apiKey && apiSecret && rawUrl) {
    try {
      const httpUrl = rawUrl.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://");
      const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
      await Promise.allSettled(
        uniqueNames.map((roomName) => roomService.deleteRoom(roomName)),
      );
      return;
    } catch (err) {
      console.warn("[Breakout] RoomServiceClient.deleteRoom notice:", err);
    }
  }

  await Promise.allSettled(
    uniqueNames.map((roomName) =>
      fetch(`${KEYSAFE_PROXY_BASE}/api/livekit/delete-room`, {
        method: "POST",
        headers: getKeySafeHeaders("live"),
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ room: roomName, roomName }),
      }).catch(() => null),
    ),
  );
}

const clearBreakoutTimers = (state: ServerBreakoutState) => {
  if (state.roundTimer) {
    clearTimeout(state.roundTimer);
    state.roundTimer = undefined;
  }
  if (state.closingTimer) {
    clearTimeout(state.closingTimer);
    state.closingTimer = undefined;
  }
};

async function finalizeBreakoutRound(mainRoom: string): Promise<void> {
  const state = roomBreakoutMap.get(mainRoom);
  if (!state) return;
  clearBreakoutTimers(state);

  const deletedRoomNames = state.rooms.map((r) => r.livekitRoomName);
  const completedRound = state.roundNumber;

  // Delete all active breakout LiveKit rooms simultaneously on the backend
  await deleteBreakoutLiveKitRooms(deletedRoomNames);

  // Revert single-round managers back to regular participants for next round; keep persistent managers
  for (const [mKey, mgr] of Object.entries(state.managers)) {
    if (mgr.persistence === "single_round") {
      delete state.managers[mKey];
    }
  }

  state.status = "idle";
  state.roundStartedAt = null;
  state.roundEndsAt = null;
  state.closingStartedAt = null;
  state.closingEndsAt = null;
  state.rooms = [];
  state.assignments = {};
  state.lockedAssignments = {};
  state.activeRoomByUser = {};
  state.visitedInPriorRoundsByUser = {};
  state.activeBroadcast = null;

  broadcastBreakoutState(mainRoom, {
    type: "breakout-rooms-deleted",
    roundNumber: completedRound,
    deletedRoomNames,
  });
}

function initiateBreakoutClosingCountdown(mainRoom: string): ReturnType<typeof serializeBreakoutState> | null {
  const state = roomBreakoutMap.get(mainRoom);
  if (!state || state.status === "idle") return null;
  if (state.status === "closing" && state.closingEndsAt) {
    return serializeBreakoutState(mainRoom);
  }

  clearBreakoutTimers(state);
  const now = Date.now();
  state.status = "closing";
  state.closingStartedAt = now;
  state.closingEndsAt = now + BREAKOUT_CLOSING_COUNTDOWN_MS;

  state.closingTimer = setTimeout(() => {
    void finalizeBreakoutRound(mainRoom);
  }, BREAKOUT_CLOSING_COUNTDOWN_MS);

  return broadcastBreakoutState(mainRoom, {
    type: "breakout-closing",
    closingStartedAt: state.closingStartedAt,
    closingEndsAt: state.closingEndsAt,
    countdownSeconds: 60,
  });
}

async function cleanupBreakoutStateOnMainRoomClose(mainRoom: string): Promise<void> {
  const state = roomBreakoutMap.get(mainRoom);
  if (!state) return;
  clearBreakoutTimers(state);
  const roomNames = state.rooms.map((r) => r.livekitRoomName);
  roomBreakoutMap.delete(mainRoom);
  if (roomNames.length > 0) {
    await deleteBreakoutLiveKitRooms(roomNames);
  }
}

const getRoomLoadCount = (state: ServerBreakoutState, roomId: string): number => {
  const uniqueUsers = new Set<string>();
  for (const [pKey, assignedId] of Object.entries(state.assignments)) {
    if (assignedId === roomId) uniqueUsers.add(pKey);
  }
  for (const [pKey, activeId] of Object.entries(state.activeRoomByUser)) {
    if (activeId === roomId) uniqueUsers.add(pKey);
  }
  return uniqueUsers.size;
};

const isLiveEventBreakoutRoom = (mainRoom: string, eventId?: string): boolean => {
  const existingMeta = roomMetaMap.get(mainRoom);
  return Boolean(eventId || mainRoom.startsWith("evt-") || existingMeta?.isEventRoom);
};

const BREAKOUT_EVENTS_ONLY_ERROR = "Breakout rooms are only available for Live Events.";

app.get("/api/breakout/state", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.query.room || req.query.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.query.courseId ? String(req.query.courseId).trim() : undefined;
  const eventId = req.query.eventId ? String(req.query.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }
  return res.json({ success: true, breakout: serializeBreakoutState(mainRoom) });
});

app.post("/api/breakout/pre-assign", requireAuth, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (!privilege.isHost && !privilege.isModerator) {
    return res.status(403).json({ success: false, error: "Host or Moderator role required to save pre-assignments." });
  }

  const state = getOrCreateBreakoutState(mainRoom);
  const requestedCount = Math.max(1, Math.min(MAX_BREAKOUT_ROOMS, Math.floor(Number(body.roomCount) || 2)));
  state.preAssignedRoomCount = requestedCount;

  const incomingNames = body.roomNames && typeof body.roomNames === "object" ? (body.roomNames as Record<string, unknown>) : {};
  const sanitizedNames: Record<string, string> = {};
  for (let i = 1; i <= requestedCount; i++) {
    const slotId = `room-${i}`;
    const rawName = typeof incomingNames[slotId] === "string" ? incomingNames[slotId].trim().slice(0, 60) : "";
    sanitizedNames[slotId] = rawName || `Breakout Room ${i}`;
  }
  state.preAssignedRoomNames = sanitizedNames;

  const incomingPre = body.preAssignments && typeof body.preAssignments === "object" ? (body.preAssignments as Record<string, unknown>) : {};
  const validSlots = new Set(Array.from({ length: requestedCount }, (_, idx) => `room-${idx + 1}`));
  const sanitizedPre: Record<string, string> = {};
  for (const [rawKey, rawTarget] of Object.entries(incomingPre)) {
    const key = rawKey.trim().toLowerCase().slice(0, 160);
    const target = typeof rawTarget === "string" ? rawTarget.trim() : "";
    if (key && validSlots.has(target)) {
      sanitizedPre[key] = target;
    }
  }
  state.preAssignments = sanitizedPre;

  const snapshot = broadcastBreakoutState(mainRoom);
  return res.json({ success: true, breakout: snapshot });
});

app.post("/api/breakout/managers", requireAuth, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (!privilege.isHost) {
    return res.status(403).json({ success: false, error: "Only the Host can appoint or revoke Breakout Managers." });
  }

  const state = getOrCreateBreakoutState(mainRoom);
  const action = String(body.action || "grant").trim().toLowerCase();
  const targetKey = normalizeBreakoutParticipantKey({
    participantKey: body.targetParticipantKey,
    email: body.targetEmail,
    rawUserId: body.targetUserId,
    identity: body.targetIdentity,
  });
  if (!targetKey) {
    return res.status(400).json({ success: false, error: "Target participant is required." });
  }

  if (action === "revoke" || action === "remove") {
    delete state.managers[targetKey];
    const snapshot = broadcastBreakoutState(mainRoom);
    return res.json({ success: true, breakout: snapshot });
  }

  const rawPersistence = String(body.persistence || "single_round").trim().toLowerCase();
  const persistence: BreakoutManagerPersistence =
    rawPersistence === "persistent" ? "persistent" : "single_round";
  const targetDisplayName = String(body.targetDisplayName || "Participant").trim().slice(0, 80) || "Participant";
  const targetIdentity = String(body.targetIdentity || targetDisplayName).trim().slice(0, 120);
  const targetEmail = normalizeLiveEmail(body.targetEmail);
  const targetUserId = body.targetUserId ? String(body.targetUserId).trim().slice(0, 120) : undefined;

  state.managers[targetKey] = {
    participantKey: targetKey,
    identity: targetIdentity,
    userId: targetUserId,
    email: targetEmail,
    displayName: targetDisplayName,
    persistence,
    assignedRound: Math.max(1, state.roundNumber || 1),
    assignedAt: Date.now(),
  };

  delete state.lockedAssignments[targetKey];
  delete state.assignments[targetKey];

  const snapshot = broadcastBreakoutState(mainRoom);
  return res.json({ success: true, breakout: snapshot });
});

app.post("/api/breakout/start", requireAuth, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (!privilege.isHost && !privilege.isModerator) {
    return res.status(403).json({ success: false, error: "Host or Moderator role required to start Breakout Rooms." });
  }

  const state = getOrCreateBreakoutState(mainRoom);
  if (state.status !== "idle") {
    return res.status(409).json({ success: false, error: "A breakout round is already active or closing." });
  }

  const rawMode = String(body.mode || "auto_shuffle").trim().toLowerCase();
  const validModes: BreakoutAssignmentMode[] = ["pre_assigned", "manual", "auto_shuffle", "self_select"];
  const mode: BreakoutAssignmentMode = validModes.includes(rawMode as BreakoutAssignmentMode)
    ? (rawMode as BreakoutAssignmentMode)
    : "auto_shuffle";

  const requestedCount = Math.floor(Number(body.roomCount) || 2);
  if (!Number.isFinite(requestedCount) || requestedCount < 1 || requestedCount > MAX_BREAKOUT_ROOMS) {
    return res.status(400).json({ success: false, error: `Room count must be between 1 and ${MAX_BREAKOUT_ROOMS}.` });
  }

  const autoMove = mode === "self_select" ? false : Boolean(body.autoMove);
  const rawDurationSec =
    body.durationSeconds !== undefined && body.durationSeconds !== null && body.durationSeconds !== ""
      ? Math.floor(Number(body.durationSeconds))
      : null;
  const rawDurationMin =
    body.durationMinutes !== undefined && body.durationMinutes !== null && body.durationMinutes !== ""
      ? Math.floor(Number(body.durationMinutes))
      : null;
  const MAX_BREAKOUT_DURATION_SECONDS = 24 * 3600;
  let durationSeconds: number | null = null;
  if (rawDurationSec !== null && Number.isFinite(rawDurationSec) && rawDurationSec >= 1) {
    durationSeconds = Math.min(MAX_BREAKOUT_DURATION_SECONDS, rawDurationSec);
  } else if (rawDurationMin !== null && Number.isFinite(rawDurationMin) && rawDurationMin >= 1) {
    durationSeconds = Math.min(MAX_BREAKOUT_DURATION_SECONDS, rawDurationMin * 60);
  }
  const durationMinutes = durationSeconds !== null ? Math.max(1, Math.round(durationSeconds / 60)) : null;

  clearBreakoutTimers(state);
  const nextRound = state.roundNumber + 1;
  state.roundNumber = nextRound;
  state.mode = mode;
  state.autoMove = autoMove;
  state.durationMinutes = durationMinutes;
  state.durationSeconds = durationSeconds;

  state.visitedInPriorRoundsByUser = Object.fromEntries(
    Object.entries(state.visitedRoomsByUser).map(([k, v]) => [k, [...v]]),
  );

  const incomingNames = body.roomNames && typeof body.roomNames === "object" ? (body.roomNames as Record<string, unknown>) : {};
  const rooms: ServerBreakoutRoom[] = [];
  for (let i = 1; i <= requestedCount; i++) {
    const slotId = `room-${i}`;
    const customName =
      typeof incomingNames[slotId] === "string" && incomingNames[slotId].trim()
        ? incomingNames[slotId].trim().slice(0, 60)
        : state.preAssignedRoomNames[slotId] || `Breakout Room ${i}`;
    rooms.push({
      id: slotId,
      index: i,
      name: customName,
      livekitRoomName: `${mainRoom}-bo-r${nextRound}-${i}`,
    });
  }

  const validSlotIds = new Set(rooms.map((r) => r.id));
  state.rooms = rooms;
  state.assignments = {};
  state.lockedAssignments = {};
  state.activeRoomByUser = {};
  state.activeBroadcast = null;

  const rawParticipants = Array.isArray(body.participants) ? body.participants : [];
  const regularParticipants: ServerBreakoutParticipantMeta[] = [];
  const seenKeys = new Set<string>();

  for (const rawP of rawParticipants) {
    if (!rawP || typeof rawP !== "object") continue;
    const p = rawP as Record<string, unknown>;
    const pKey = normalizeBreakoutParticipantKey({
      participantKey: p.participantKey,
      email: p.email,
      rawUserId: p.userId,
      identity: p.identity,
    });
    if (!pKey || seenKeys.has(pKey)) continue;
    seenKeys.add(pKey);

    const meta: ServerBreakoutParticipantMeta = {
      participantKey: pKey,
      identity: String(p.identity || p.displayName || "Participant").trim().slice(0, 120),
      userId: p.userId ? String(p.userId).trim().slice(0, 120) : undefined,
      email: normalizeLiveEmail(p.email),
      displayName: String(p.displayName || "Participant").trim().slice(0, 80) || "Participant",
    };
    state.participantDirectory[pKey] = meta;

    const pIsHost = Boolean(p.isHost);
    const pIsMod =
      Boolean(p.isModerator) ||
      isRoomModerator(mainRoom, meta.identity, meta.userId, meta.displayName);
    const pIsMgr = Boolean(
      isBreakoutManagerActive(state, [
        pKey,
        meta.email ? `email:${meta.email}` : undefined,
        meta.userId ? `uid:${meta.userId.toLowerCase()}` : undefined,
        meta.identity ? `id:${normalizeModeratorMatchKey(meta.identity)}` : undefined,
      ]),
    );
    if (!pIsHost && !pIsMod && !pIsMgr) {
      regularParticipants.push(meta);
    }
  }

  const manualInput =
    body.manualAssignments && typeof body.manualAssignments === "object"
      ? (body.manualAssignments as Record<string, unknown>)
      : {};

  if (mode === "pre_assigned") {
    const sourceMap = Object.keys(manualInput).length > 0 ? manualInput : state.preAssignments;
    for (const [rawKey, rawSlot] of Object.entries(sourceMap)) {
      const key = rawKey.trim().toLowerCase();
      const slot = typeof rawSlot === "string" ? rawSlot.trim() : "";
      if (!key || !validSlotIds.has(slot)) continue;
      const priorVisited = state.visitedInPriorRoundsByUser[key] || [];
      if (priorVisited.includes(slot)) continue;
      state.assignments[key] = slot;
    }
  } else if (mode === "manual") {
    for (const [rawKey, rawSlot] of Object.entries(manualInput)) {
      const key = rawKey.trim().toLowerCase();
      const slot = typeof rawSlot === "string" ? rawSlot.trim() : "";
      if (!key || !validSlotIds.has(slot)) continue;
      const priorVisited = state.visitedInPriorRoundsByUser[key] || [];
      if (priorVisited.includes(slot)) continue;
      state.assignments[key] = slot;
    }
  } else if (mode === "auto_shuffle") {
    const shuffled = [...regularParticipants];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const counts = new Map<string, number>();
    for (const r of rooms) counts.set(r.id, 0);

    for (const p of shuffled) {
      const priorVisited = new Set(state.visitedInPriorRoundsByUser[p.participantKey] || []);
      const eligibleRooms = rooms.filter((r) => !priorVisited.has(r.id));
      if (eligibleRooms.length === 0) continue;
      eligibleRooms.sort((a, b) => {
        const diff = (counts.get(a.id) || 0) - (counts.get(b.id) || 0);
        if (diff !== 0) return diff;
        return crypto.randomInt(0, 3) - 1;
      });
      const chosen = eligibleRooms[0];
      state.assignments[p.participantKey] = chosen.id;
      counts.set(chosen.id, (counts.get(chosen.id) || 0) + 1);
    }
  }

  const now = Date.now();
  state.status = "active";
  state.roundStartedAt = now;
  state.roundEndsAt = durationSeconds ? now + durationSeconds * 1000 : null;
  state.closingStartedAt = null;
  state.closingEndsAt = null;

  if (durationSeconds && state.roundEndsAt) {
    const msUntilWarning = Math.max(1000, durationSeconds * 1000);
    state.roundTimer = setTimeout(() => {
      initiateBreakoutClosingCountdown(mainRoom);
    }, msUntilWarning);
  }

  const snapshot = broadcastBreakoutState(mainRoom, {
    type: "breakout-started",
    roundNumber: nextRound,
    mode,
    autoMove,
  });
  return res.json({ success: true, breakout: snapshot });
});

app.post("/api/breakout/assign", requireAuth, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (!privilege.isHost && !privilege.isModerator) {
    return res.status(403).json({ success: false, error: "Host or Moderator role required." });
  }

  const state = roomBreakoutMap.get(mainRoom);
  if (!state || state.status !== "active") {
    return res.status(409).json({ success: false, error: "Breakout rooms are not currently active." });
  }

  const targetKey = normalizeBreakoutParticipantKey({
    participantKey: body.targetParticipantKey,
    email: body.targetEmail,
    rawUserId: body.targetUserId,
    identity: body.targetIdentity,
  });
  const targetRoomId = String(body.targetRoomId || "").trim();
  if (!targetKey || !state.rooms.some((r) => r.id === targetRoomId)) {
    return res.status(400).json({ success: false, error: "Valid participant and breakout room are required." });
  }

  if (state.lockedAssignments[targetKey] && state.lockedAssignments[targetKey] !== targetRoomId) {
    return res.status(403).json({
      success: false,
      error: "This participant has already entered a breakout room and is locked for this round.",
    });
  }

  const priorVisited = state.visitedInPriorRoundsByUser[targetKey] || [];
  if (priorVisited.includes(targetRoomId)) {
    return res.status(403).json({
      success: false,
      error: "This participant already visited that room in an earlier round.",
    });
  }

  if (body.targetDisplayName) {
    state.participantDirectory[targetKey] = {
      participantKey: targetKey,
      identity: String(body.targetIdentity || body.targetDisplayName).trim().slice(0, 120),
      userId: body.targetUserId ? String(body.targetUserId).trim().slice(0, 120) : undefined,
      email: normalizeLiveEmail(body.targetEmail),
      displayName: String(body.targetDisplayName).trim().slice(0, 80),
    };
  }

  state.assignments[targetKey] = targetRoomId;
  const snapshot = broadcastBreakoutState(mainRoom);
  return res.json({ success: true, breakout: snapshot });
});

app.post("/api/breakout/late-join", (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const state = roomBreakoutMap.get(mainRoom);
  if (!state || state.status === "idle" || state.rooms.length === 0) {
    return res.json({ success: true, action: "stay_in_main", reason: "idle" });
  }

  if (state.status === "closing") {
    return res.json({
      success: true,
      action: "stay_in_main",
      reason: "closing_countdown",
      closingEndsAt: state.closingEndsAt,
    });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (privilege.isHost || privilege.isModerator || privilege.isManager) {
    return res.json({ success: true, action: "stay_in_main", reason: "privileged" });
  }

  const pKeys = getBreakoutCandidateKeys({
    participantKey: body.participantKey,
    email: body.email,
    rawUserId: body.rawUserId,
    userId: body.userId,
    identity: body.identity,
  });
  const pKey = privilege.participantKey;
  if (!pKey) {
    return res.status(400).json({ success: false, error: "Participant identity is required." });
  }

  state.participantDirectory[pKey] = {
    participantKey: pKey,
    identity: String(body.identity || body.displayName || "Participant").trim().slice(0, 120),
    userId: body.rawUserId ? String(body.rawUserId).trim().slice(0, 120) : undefined,
    email: normalizeLiveEmail(body.email),
    displayName: String(body.displayName || "Participant").trim().slice(0, 80) || "Participant",
  };

  const existingRoomId =
    findFirstMappedRoom(state.lockedAssignments, pKeys) ||
    findFirstMappedRoom(state.assignments, pKeys);
  if (existingRoomId) {
    const existingRoom = state.rooms.find((r) => r.id === existingRoomId);
    if (existingRoom) {
      return res.json({
        success: true,
        action: "route",
        roomId: existingRoom.id,
        room: existingRoom,
        autoMove: true,
      });
    }
  }

  const priorVisited = getCombinedVisitedRooms(
    Object.keys(state.visitedInPriorRoundsByUser).length > 0
      ? state.visitedInPriorRoundsByUser
      : state.visitedRoomsByUser,
    pKeys,
  );
  const eligibleRooms = state.rooms.filter((r) => !priorVisited.has(r.id));
  if (eligibleRooms.length === 0) {
    return res.json({
      success: true,
      action: "stay_in_main",
      reason: "all_rooms_visited",
    });
  }

  eligibleRooms.sort((a, b) => getRoomLoadCount(state, a.id) - getRoomLoadCount(state, b.id));
  const chosen = eligibleRooms[0];
  for (const k of pKeys) {
    state.assignments[k] = chosen.id;
  }
  broadcastBreakoutState(mainRoom);

  return res.json({
    success: true,
    action: "route",
    roomId: chosen.id,
    room: chosen,
    autoMove: true,
  });
});

app.post("/api/breakout/token", async (req, res) => {
  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
    const targetRoomId = String(body.targetRoomId || body.breakoutRoomId || "").trim();
    if (!rawRoom || !targetRoomId) {
      return res.status(400).json({ success: false, error: "room and targetRoomId are required" });
    }
    const courseId = body.courseId ? String(body.courseId).trim() : undefined;
    const eventId = body.eventId ? String(body.eventId).trim() : undefined;
    const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
    if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
      return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
    }

    const state = roomBreakoutMap.get(mainRoom);
    if (!state || state.status === "idle") {
      return res.status(409).json({
        success: false,
        status: "BREAKOUT_NOT_ACTIVE",
        error: "Breakout rooms are not currently open.",
      });
    }

    const targetRoom = state.rooms.find((r) => r.id === targetRoomId);
    if (!targetRoom) {
      return res.status(404).json({ success: false, error: "Selected breakout room was not found." });
    }

    const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
    const isPrivileged = privilege.isHost || privilege.isModerator || privilege.isManager;
    const pKey = privilege.participantKey;
    const pKeys = getBreakoutCandidateKeys({
      participantKey: body.participantKey,
      email: body.email,
      rawUserId: body.rawUserId,
      userId: body.userId,
      identity: body.identity,
    });
    const displayName = String(body.participantName || body.displayName || "Participant").trim().slice(0, 80) || "Participant";
    const identity = body.identity ? String(body.identity).trim().slice(0, 120) : undefined;
    const role = String(body.role || "student").trim();
    const isGuestSpeaker = Boolean(body.isGuestSpeaker || role === "guest_speaker" || role === "speaker");

    if (!isPrivileged) {
      const lockedRoomId = findFirstMappedRoom(state.lockedAssignments, pKeys);
      if (state.status === "closing" && lockedRoomId !== targetRoom.id) {
        return res.status(409).json({
          success: false,
          status: "BREAKOUT_CLOSING",
          error: "Breakout rooms are in the final 60-second closing countdown. Please remain in the Main Call.",
        });
      }

      if (lockedRoomId && lockedRoomId !== targetRoom.id) {
        return res.status(403).json({
          success: false,
          status: "BREAKOUT_ROOM_LOCKED",
          error: "Room hopping is disabled. You are locked to your breakout room for this round.",
        });
      }

      const priorVisited = getCombinedVisitedRooms(state.visitedInPriorRoundsByUser, pKeys);
      if (priorVisited.has(targetRoom.id)) {
        return res.status(403).json({
          success: false,
          status: "BREAKOUT_ROOM_ALREADY_VISITED",
          error: "You already joined this room in an earlier round. Please choose a different room.",
        });
      }

      if (state.mode !== "self_select") {
        const assignedRoomId = findFirstMappedRoom(state.assignments, pKeys);
        if (assignedRoomId && assignedRoomId !== targetRoom.id) {
          return res.status(403).json({
            success: false,
            status: "BREAKOUT_ROOM_NOT_ASSIGNED",
            error: "You can only enter your assigned breakout room for this round.",
          });
        }
      }
    }

    const payload = await resolveLiveKitTokenPayload({
      roomName: targetRoom.livekitRoomName,
      participantName: displayName,
      role: privilege.isHost ? "instructor" : privilege.isManager ? "breakout_manager" : role,
      isGuestSpeaker,
      isGuest: role === "guest",
      isHost: privilege.isHost,
      identity,
      cameraOrientation:
        body.cameraOrientation === "portrait" || body.cameraOrientation === "landscape"
          ? body.cameraOrientation
          : undefined,
    });

    if (!payload.token || !payload.livekitUrl) {
      return res.status(502).json({
        success: false,
        error: payload.error || "Unable to issue LiveKit breakout room token.",
      });
    }

    if (pKey) {
      state.participantDirectory[pKey] = {
        participantKey: pKey,
        identity: identity || displayName,
        userId: body.rawUserId ? String(body.rawUserId).trim().slice(0, 120) : undefined,
        email: normalizeLiveEmail(body.email),
        displayName,
      };
      state.activeRoomByUser[pKey] = targetRoom.id;

      if (!isPrivileged) {
        for (const k of pKeys) {
          state.assignments[k] = targetRoom.id;
          state.lockedAssignments[k] = targetRoom.id;
          const visitedSet = new Set(state.visitedRoomsByUser[k] || []);
          visitedSet.add(targetRoom.id);
          state.visitedRoomsByUser[k] = Array.from(visitedSet);
        }
      }
      broadcastBreakoutState(mainRoom);
    }

    return res.status(200).json({
      success: true,
      token: payload.token,
      wsUrl: payload.livekitUrl,
      livekitUrl: payload.livekitUrl,
      livekitRoomName: targetRoom.livekitRoomName,
      breakoutRoom: targetRoom,
      isPrivileged,
      roundNumber: state.roundNumber,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

app.post("/api/breakout/leave-room", (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const state = roomBreakoutMap.get(mainRoom);
  if (!state) {
    return res.json({ success: true });
  }

  const pKeys = getBreakoutCandidateKeys({
    participantKey: body.participantKey,
    email: body.email,
    rawUserId: body.rawUserId,
    userId: body.userId,
    identity: body.identity,
  });
  let changed = false;
  for (const k of pKeys) {
    if (state.activeRoomByUser[k]) {
      delete state.activeRoomByUser[k];
      changed = true;
    }
  }
  if (changed) {
    broadcastBreakoutState(mainRoom);
  }
  return res.json({ success: true });
});

app.post("/api/breakout/broadcast", requireAuth, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  const message = String(body.message || "").trim().slice(0, 280);
  if (!rawRoom || !message) {
    return res.status(400).json({ success: false, error: "room and message are required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (!privilege.isHost && !privilege.isModerator) {
    return res.status(403).json({ success: false, error: "Only Host or Moderators can broadcast to breakout rooms." });
  }

  const state = roomBreakoutMap.get(mainRoom);
  if (!state || state.status === "idle") {
    return res.status(409).json({ success: false, error: "No active breakout rooms to broadcast to." });
  }

  const now = Date.now();
  const broadcast: ServerBreakoutBroadcast = {
    id: `bc_${now}_${Math.random().toString(36).slice(2, 7)}`,
    message,
    senderName: String(body.senderName || "Host").trim().slice(0, 80) || "Host",
    sentAt: now,
    expiresAt: now + 20_000,
  };
  state.activeBroadcast = broadcast;

  const snapshot = broadcastBreakoutState(mainRoom, {
    type: "breakout-broadcast",
    broadcast,
  });
  return res.json({ success: true, broadcast, breakout: snapshot });
});

app.post("/api/breakout/close", requireAuth, (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rawRoom = sanitizeWebRtcRoom(String(body.room || body.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = body.courseId ? String(body.courseId).trim() : undefined;
  const eventId = body.eventId ? String(body.eventId).trim() : undefined;
  const mainRoom = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  if (!isLiveEventBreakoutRoom(mainRoom, eventId)) {
    return res.status(403).json({ success: false, error: BREAKOUT_EVENTS_ONLY_ERROR });
  }

  const privilege = resolveBreakoutCallerPrivilege(mainRoom, body);
  if (!privilege.isHost && !privilege.isModerator) {
    return res.status(403).json({ success: false, error: "Only Host or Moderators can close breakout rooms." });
  }

  const snapshot = initiateBreakoutClosingCountdown(mainRoom);
  if (!snapshot) {
    return res.status(409).json({ success: false, error: "Breakout rooms are not currently active." });
  }
  return res.json({ success: true, breakout: snapshot });
});

// LiveKit End Room Endpoint
app.post("/api/livekit/end-room", requireAuth, async (req, res) => {
  const { roomName, courseId, eventId, senderId } = req.body || {};
  const rawRoom = String(roomName || req.body?.room || "").trim();
  const cleanRoom = sanitizeWebRtcRoom(rawRoom);
  const room = resolveCanonicalEntityRoom(cleanRoom, {
    courseId: courseId ? String(courseId).trim() : undefined,
    eventId: eventId ? String(eventId).trim() : undefined,
  });
  closeWebRtcRoom(room, senderId ? String(senderId) : undefined);

  if (rawRoom || room) {
    fetch(`${KEYSAFE_PROXY_BASE}/api/livekit/end-room`, {
      method: "POST",
      headers: getKeySafeHeaders("live"),
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ roomName: room || rawRoom, room: room || rawRoom, courseId, eventId, senderId }),
    }).catch(() => {});
  }

  res.status(200).json({
    success: true,
    message: "Live room ended successfully",
    roomName: room || roomName || null,
    courseId: courseId || null,
  });
});

// Live Translation Proxy (Quota-guarded Gemini Flash Lite / Hydrogen + Google Translate GTX / dict-chrome-ex / MyMemory fallback, byte-bounded LRU cached)
const liveTranslationCache = new ByteBoundedLruCache<string>({
  maxEntries: 5000,
  maxBytes: 8 * 1024 * 1024,
  defaultTtlMs: 6 * 3600 * 1000,
  sizeOf: (v) => v.length * 2,
});
const inFlightServerTranslations = new Map<
  string,
  Promise<{ translatedText: string; detectedSourceLang: string }>
>();

const setServerTranslationCache = (key: string, value: string) => {
  if (!value) return;
  liveTranslationCache.set(key, value);
};

const translateViaNmtFallback = async (
  boundedText: string,
  targetLang: string,
  sourceLang: string,
): Promise<{ translatedText: string; detectedSourceLang: string }> => {
  let translatedText = "";
  let detectedSourceLang = sourceLang;

  // Fallback #1: Google Translate GTX endpoint
  try {
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sourceLang,
    )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(boundedText)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const gtxRes = await fetch(gtxUrl, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    clearTimeout(timeoutId);

    if (gtxRes.ok) {
      const gtxJson = (await gtxRes.json()) as unknown[];
      if (Array.isArray(gtxJson?.[0])) {
        translatedText = decodeBasicHtmlEntities(
          (gtxJson[0] as unknown[])
            .map((segment) => (Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : ""))
            .join("")
            .trim(),
        );
      }
      if (typeof gtxJson?.[2] === "string" && gtxJson[2]) {
        detectedSourceLang = gtxJson[2];
      }
    }
  } catch {
    /* fallback below */
  }

  // Fallback #2: Google Translate clients5 dict-chrome-ex endpoint
  if (!translatedText) {
    try {
      const c5Url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
        sourceLang,
      )}&tl=${encodeURIComponent(targetLang)}&q=${encodeURIComponent(boundedText)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const c5Res = await fetch(c5Url, {
        signal: controller.signal,
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
      });
      clearTimeout(timeoutId);
      if (c5Res.ok) {
        const c5Json = (await c5Res.json()) as unknown;
        if (Array.isArray(c5Json)) {
          if (Array.isArray(c5Json[0]) && typeof c5Json[0][0] === "string") {
            translatedText = decodeBasicHtmlEntities(String(c5Json[0][0]).trim());
            if (typeof c5Json[0][1] === "string") detectedSourceLang = c5Json[0][1];
          } else if (typeof c5Json[0] === "string") {
            translatedText = decodeBasicHtmlEntities(String(c5Json[0]).trim());
          }
        }
      }
    } catch {
      /* fallback below */
    }
  }

  // Fallback #3: MyMemory Translation API
  if (!translatedText) {
    try {
      const pairSource = sourceLang === "auto" ? "en" : sourceLang.split("-")[0];
      const pairTarget = targetLang.split("-")[0];
      if (pairSource.toLowerCase() !== pairTarget.toLowerCase()) {
        const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          boundedText.slice(0, 500),
        )}&langpair=${encodeURIComponent(`${pairSource}|${pairTarget}`)}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const mmRes = await fetch(mmUrl, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (mmRes.ok) {
          const mmJson = (await mmRes.json()) as {
            responseStatus?: number;
            responseData?: { translatedText?: string };
          };
          const candidate = decodeBasicHtmlEntities(String(mmJson?.responseData?.translatedText || "").trim());
          if (candidate && mmJson?.responseStatus !== 403 && !candidate.toUpperCase().includes("MYMEMORY WARNING")) {
            translatedText = candidate;
          }
        }
      }
    } catch {
      /* ignore fallback failure */
    }
  }

  return { translatedText, detectedSourceLang };
};

app.post("/api/translate", async (req, res) => {
  try {
    const text = String(req.body?.text || "").trim();
    const targetLang = String(req.body?.targetLang || "").trim();
    const sourceLang = String(req.body?.sourceLang || "auto").trim() || "auto";

    if (!text) {
      return res.status(400).json({ success: false, error: "text is required" });
    }
    if (!targetLang || !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/.test(targetLang)) {
      return res.status(400).json({ success: false, error: "valid targetLang is required" });
    }
    if (sourceLang !== "auto" && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/.test(sourceLang)) {
      return res.status(400).json({ success: false, error: "invalid sourceLang" });
    }

    const boundedText = text.slice(0, 1500);
    if (sourceLang !== "auto" && sourceLang.split("-")[0].toLowerCase() === targetLang.split("-")[0].toLowerCase()) {
      return res.json({ success: true, translatedText: boundedText, detectedSourceLang: sourceLang, cached: false });
    }

    const baseCacheKey = `${sourceLang}::${targetLang}::${boundedText}`;
    const cached = liveTranslationCache.get(baseCacheKey);
    if (cached) {
      return res.json({ success: true, translatedText: cached, cached: true });
    }

    let pendingPromise = inFlightServerTranslations.get(baseCacheKey);
    if (!pendingPromise) {
      pendingPromise = (async () => {
        const nmtResult = await translateViaNmtFallback(boundedText, targetLang, sourceLang);
        if (nmtResult.translatedText) {
          setServerTranslationCache(baseCacheKey, nmtResult.translatedText);
        }
        return nmtResult;
      })();

      inFlightServerTranslations.set(baseCacheKey, pendingPromise);
      pendingPromise.finally(() => {
        inFlightServerTranslations.delete(baseCacheKey);
      });
    }

    const { translatedText, detectedSourceLang } = await pendingPromise;
    if (!translatedText) {
      return res.status(502).json({ success: false, error: "Translation service temporarily unavailable" });
    }

    return res.json({
      success: true,
      translatedText,
      detectedSourceLang,
      cached: false,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

app.post("/api/translate/batch", async (req, res) => {
  try {
    const rawTexts = Array.isArray(req.body?.texts) ? req.body.texts : [];
    const targetLang = String(req.body?.targetLang || "").trim();
    const sourceLang = String(req.body?.sourceLang || "auto").trim() || "auto";

    if (rawTexts.length === 0) {
      return res.json({ success: true, translations: [] });
    }
    if (!targetLang || !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/.test(targetLang)) {
      return res.status(400).json({ success: false, error: "valid targetLang is required" });
    }
    if (sourceLang !== "auto" && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/.test(sourceLang)) {
      return res.status(400).json({ success: false, error: "invalid sourceLang" });
    }

    const boundedTexts = rawTexts.slice(0, 16).map((t: unknown) => String(t || "").trim().slice(0, 1500));
    const results: string[] = new Array(boundedTexts.length).fill("");
    const missingItems: Array<{ resultIdx: number; text: string }> = [];

    const sameBaseLang =
      sourceLang !== "auto" &&
      sourceLang.split("-")[0].toLowerCase() === targetLang.split("-")[0].toLowerCase();

    for (let i = 0; i < boundedTexts.length; i++) {
      const txt = boundedTexts[i];
      if (!txt) {
        results[i] = "";
        continue;
      }
      if (sameBaseLang) {
        results[i] = txt;
        continue;
      }
      const cacheKey = `${sourceLang}::${targetLang}::${txt}`;
      const cached = liveTranslationCache.get(cacheKey);
      if (cached) {
        results[i] = cached;
      } else {
        missingItems.push({ resultIdx: i, text: txt });
      }
    }

    if (missingItems.length > 0) {
      await Promise.all(
        missingItems.map(async ({ resultIdx, text }) => {
          const nmt = await translateViaNmtFallback(text, targetLang, sourceLang);
          if (nmt.translatedText) {
            results[resultIdx] = nmt.translatedText;
            setServerTranslationCache(`${sourceLang}::${targetLang}::${text}`, nmt.translatedText);
          }
        }),
      );
    }

    return res.json({
      success: true,
      translations: results,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

// Free Non-AI Text-to-Speech Audio Proxy (byte-bounded LRU cache prevents OOM under load)
const ttsAudioCache = new ByteBoundedLruCache<Buffer>({
  maxEntries: 300,
  maxBytes: 24 * 1024 * 1024,
  defaultTtlMs: 4 * 3600 * 1000,
  sizeOf: (buf) => buf.byteLength,
});

const splitTtsChunks = (text: string, maxLen = 180): string[] => {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];
  const words = cleaned.split(" ");
  const chunks: string[] = [];
  let current = "";
  for (const w of words) {
    if (current && current.length + 1 + w.length > maxLen) {
      chunks.push(current);
      current = w.slice(0, maxLen);
    } else {
      current = current ? `${current} ${w}` : w.slice(0, maxLen);
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 3);
};

app.get("/api/tts", async (req, res) => {
  try {
    const rawText = String(req.query?.text || "").trim();
    const rawLang = String(req.query?.lang || "en").trim();

    if (!rawText) {
      return res.status(400).json({ success: false, error: "text is required" });
    }
    if (!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/.test(rawLang)) {
      return res.status(400).json({ success: false, error: "valid lang is required" });
    }

    const boundedText = rawText.slice(0, 450);
    const cacheKey = `${rawLang}::${boundedText}`;
    const cachedBuf = ttsAudioCache.get(cacheKey);
    if (cachedBuf) {
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.send(cachedBuf);
    }

    const baseLang = rawLang.split("-")[0].toLowerCase();
    // Google translate_tts directly voices most languages; for ig/yo where tl=ig returns 400, en-NG provides clear West African pronunciation
    const langCandidates = Array.from(
      new Set([
        rawLang,
        baseLang,
        ...(baseLang === "ig" || baseLang === "yo" ? ["en-NG"] : []),
        "en",
      ]),
    );

    const chunks = splitTtsChunks(boundedText, 180);
    const mp3Parts: Buffer[] = [];

    for (const chunk of chunks) {
      let chunkBuf: Buffer | null = null;
      for (const candidateLang of langCandidates) {
        try {
          const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
            chunk,
          )}&tl=${encodeURIComponent(candidateLang)}&client=tw-ob`;
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);
          const ttsRes = await fetch(ttsUrl, {
            signal: controller.signal,
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
              Accept: "audio/mpeg, audio/*;q=0.9, */*;q=0.8",
            },
          });
          clearTimeout(timeoutId);
          if (ttsRes.ok) {
            const arr = await ttsRes.arrayBuffer();
            if (arr.byteLength > 100) {
              chunkBuf = Buffer.from(arr);
              break;
            }
          }
        } catch {
          /* try next lang candidate */
        }
      }
      if (chunkBuf) {
        mp3Parts.push(chunkBuf);
      }
    }

    if (mp3Parts.length === 0) {
      return res.status(502).json({ success: false, error: "TTS service temporarily unavailable" });
    }

    const finalBuffer = mp3Parts.length === 1 ? mp3Parts[0] : Buffer.concat(mp3Parts);
    ttsAudioCache.set(cacheKey, finalBuffer);

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(finalBuffer);
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

// Local Zero-Shot Speaker Voice Cloning TTS: transfers the live speaker's F0 pitch & 3-band formant timbre via ffmpeg
const clonedTtsAudioCache = new ByteBoundedLruCache<Buffer>({
  maxEntries: 200,
  maxBytes: 16 * 1024 * 1024,
  defaultTtlMs: 4 * 3600 * 1000,
  sizeOf: (buf) => buf.byteLength,
});

app.get("/api/tts/clone", async (req, res) => {
  const jobId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inMp3 = path.join(tmpDir, `bp_clone_in_${jobId}.mp3`);
  const outMp3 = path.join(tmpDir, `bp_clone_out_${jobId}.mp3`);
  let releaseCloneSlot: (() => void) | null = null;

  try {
    const rawText = String(req.query?.text || "").trim();
    const rawLang = String(req.query?.lang || "en").trim();
    if (!rawText) {
      return res.status(400).json({ success: false, error: "text is required" });
    }
    if (!/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/.test(rawLang)) {
      return res.status(400).json({ success: false, error: "valid lang is required" });
    }

    const f0 = Math.max(80, Math.min(310, Number(req.query?.f0) || 165));
    const lowDb = Math.max(-5, Math.min(5, Number(req.query?.lowDb) || 0));
    const midDb = Math.max(-5, Math.min(5, Number(req.query?.midDb) || 0));
    const highDb = Math.max(-5, Math.min(5, Number(req.query?.highDb) || 0));

    const boundedText = rawText.slice(0, 450);
    const cloneKey = `${rawLang}::${Math.round(f0 / 5) * 5}::${Math.round(lowDb)}::${Math.round(midDb)}::${Math.round(highDb)}::${boundedText}`;
    const cachedCloned = clonedTtsAudioCache.get(cloneKey);
    if (cachedCloned) {
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.send(cachedCloned);
    }

    // Acquire base TTS audio (from cache or synthesis)
    const baseCacheKey = `${rawLang}::${boundedText}`;
    let baseBuf = ttsAudioCache.get(baseCacheKey) || null;
    if (!baseBuf) {
      const baseLang = rawLang.split("-")[0].toLowerCase();
      const langCandidates = Array.from(
        new Set([rawLang, baseLang, ...(baseLang === "ig" || baseLang === "yo" ? ["en-NG"] : []), "en"]),
      );
      const chunks = splitTtsChunks(boundedText, 180);
      const mp3Parts: Buffer[] = [];
      for (const chunk of chunks) {
        let chunkBuf: Buffer | null = null;
        for (const candidateLang of langCandidates) {
          try {
            const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
              chunk,
            )}&tl=${encodeURIComponent(candidateLang)}&client=tw-ob`;
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);
            const ttsRes = await fetch(ttsUrl, {
              signal: controller.signal,
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                Accept: "audio/mpeg, audio/*;q=0.9, */*;q=0.8",
              },
            });
            clearTimeout(timeoutId);
            if (ttsRes.ok) {
              const arr = await ttsRes.arrayBuffer();
              if (arr.byteLength > 100) {
                chunkBuf = Buffer.from(arr);
                break;
              }
            }
          } catch {
            /* try next candidate */
          }
        }
        if (chunkBuf) mp3Parts.push(chunkBuf);
      }
      if (mp3Parts.length > 0) {
        baseBuf = mp3Parts.length === 1 ? mp3Parts[0] : Buffer.concat(mp3Parts);
        ttsAudioCache.set(baseCacheKey, baseBuf);
      }
    }

    if (!baseBuf) {
      return res.status(502).json({ success: false, error: "TTS service temporarily unavailable" });
    }

    // Apply local zero-shot F0 pitch transfer + 3-band formant EQ matching the speaker's live vocal tract profile
    const referenceVoiceF0 = 185; // Approximate nominal F0 of base TTS voice
    const pitchRatio = Math.max(0.72, Math.min(1.38, f0 / referenceVoiceF0));
    const tempoCompensation = Math.max(0.72, Math.min(1.38, 1 / pitchRatio));
    const targetRate = Math.round(24000 * pitchRatio);
    const filterChain = [
      `aresample=24000`,
      `asetrate=${targetRate}`,
      `aresample=24000`,
      `atempo=${tempoCompensation.toFixed(3)}`,
      `equalizer=f=240:t=q:w=1.2:g=${lowDb.toFixed(1)}`,
      `equalizer=f=1200:t=q:w=1.1:g=${midDb.toFixed(1)}`,
      `equalizer=f=3400:t=q:w=1.2:g=${highDb.toFixed(1)}`,
    ].join(",");

    let clonedBuffer = baseBuf;
    const acquireClone = voiceCloneSemaphore.tryAcquire();
    if (acquireClone) {
      releaseCloneSlot = await acquireClone;
      try {
        await fs.promises.writeFile(inMp3, baseBuf);
        await execFileAsync(
          "/usr/bin/ffmpeg",
          ["-y", "-i", inMp3, "-af", filterChain, "-c:a", "libmp3lame", "-b:a", "96k", outMp3],
          { timeout: 8000 },
        );
        const rendered = await fs.promises.readFile(outMp3);
        if (rendered.byteLength > 200) {
          clonedBuffer = rendered;
        }
      } catch {
        clonedBuffer = baseBuf;
      }
    }

    clonedTtsAudioCache.set(cloneKey, clonedBuffer);

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(clonedBuffer);
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  } finally {
    releaseCloneSlot?.();
    fs.promises.unlink(inMp3).catch(() => {});
    fs.promises.unlink(outMp3).catch(() => {});
  }
});

// --- Persisted Blog Posts with Super Admin Approval Workflow ---
interface ServerBlogComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  text: string;
  createdAt: string;
}

interface ServerBlogPost {
  id: string;
  postKind: "personal" | "organization";
  title?: string;
  subtitle?: string;
  coverImage?: string;
  coverImageSize?: string;
  coverImageCustomized?: boolean;
  adminEditedAt?: string;
  isFeatured?: boolean;
  content: string;
  category?: string;
  tags?: string[];
  authorId: string;
  authorName: string;
  authorRole: string;
  orgId?: string;
  orgName?: string;
  mediaLayout: "none" | "image" | "video" | "slideshow";
  media: Array<{ id: string; type: "image" | "video"; url: string; caption?: string; name?: string }>;
  attachments?: Array<{ id: string; name: string; url: string; size?: number; mimeType?: string }>;
  visibility: "public" | "members" | "organization" | "custom" | "private";
  allowedUserIds?: string[];
  excludedUserIds?: string[];
  likes: string[];
  comments: ServerBlogComment[];
  sharesCount: number;
  approvalStatus: "pending" | "approved" | "rejected";
  submittedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt?: string;
}

interface ServerAbuseReport {
  id: string;
  targetType: "course" | "event" | "organization" | "instructor" | "user";
  targetId: string;
  targetTitle: string;
  orgId?: string;
  orgName?: string;
  reporterId: string;
  reporterName: string;
  reporterEmail?: string;
  reporterRole?: string;
  category: string;
  severity?: "low" | "medium" | "high" | "critical";
  description: string;
  evidenceUrls?: string[];
  status: "open" | "under_review" | "resolved" | "dismissed";
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

const BLOG_STORE_FILE = path.join(os.tmpdir(), "backpack-blog-posts-v1.json");
const REPORTS_STORE_FILE = path.join(os.tmpdir(), "backpack-abuse-reports-v1.json");

const DEFAULT_BLOG_SEED: ServerBlogPost[] = [
  {
    id: "post_welcome_journal",
    postKind: "organization",
    isFeatured: false,
    title: "Welcome to Backpack Journal: Stories, Research & Campus Updates",
    subtitle: "Publish articles, study notes, slideshows, and announcements with custom audience controls.",
    content:
      "<p><strong>Backpack Journal</strong> brings together campus announcements, instructor insights, and student reflections in one clean editorial space.</p><ul><li>Write formatted articles with headings, bold/italic emphasis, lists, and indentation, or import an existing text document.</li><li>Attach images, videos, downloadable documents, or multi-slide decks.</li><li>Choose exactly who sees each post, from public articles to organisation-only updates or selected peers.</li></ul>",
    category: "Announcement",
    tags: ["Backpack", "Community", "Guidelines"],
    authorId: "backpack_editorial",
    authorName: "Backpack Academic Network",
    authorRole: "organization",
    orgId: "backpack_editorial",
    orgName: "Backpack Academic Network",
    mediaLayout: "none",
    media: [],
    visibility: "public",
    allowedUserIds: [],
    excludedUserIds: [],
    likes: [],
    comments: [
      {
        id: "cmt_welcome_1",
        postId: "post_welcome_journal",
        authorId: "backpack_editorial",
        authorName: "Backpack Editorial",
        authorRole: "instructor",
        text: "Instructors can also create and manage posts on behalf of their institutions from the composer.",
        createdAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
      },
    ],
    sharesCount: 2,
    approvalStatus: "approved",
    approvedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    approvedBy: "system",
    createdAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
  },
];

let serverBlogPosts: ServerBlogPost[] = [...DEFAULT_BLOG_SEED];
try {
  if (fs.existsSync(BLOG_STORE_FILE)) {
    const raw = fs.readFileSync(BLOG_STORE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      serverBlogPosts = parsed.map((p: ServerBlogPost) => ({
        ...p,
        approvalStatus:
          p.id === "post_welcome_journal" && !p.approvalStatus
            ? "approved"
            : p.approvalStatus === "approved" || p.approvalStatus === "rejected"
            ? p.approvalStatus
            : "pending",
      }));
    }
  }
} catch {
  /* use seed */
}

let serverAbuseReports: ServerAbuseReport[] = [];
try {
  if (fs.existsSync(REPORTS_STORE_FILE)) {
    const raw = fs.readFileSync(REPORTS_STORE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      serverAbuseReports = parsed;
    }
  }
} catch {
  /* empty initial reports */
}

const flushServerBlogPosts = () => {
  try {
    fs.writeFile(BLOG_STORE_FILE, JSON.stringify(serverBlogPosts), () => {});
  } catch {
    /* ignore */
  }
};

const flushServerAbuseReports = () => {
  try {
    fs.writeFile(REPORTS_STORE_FILE, JSON.stringify(serverAbuseReports), () => {});
  } catch {
    /* ignore */
  }
};

app.get("/api/blog/posts", (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser;
  if (authUser?.isSuperAdmin) {
    return res.json({ success: true, posts: serverBlogPosts });
  }
  const filtered = serverBlogPosts.filter(
    (p) =>
      p.approvalStatus === "approved" ||
      (authUser?.uid && p.authorId === authUser.uid),
  );
  return res.json({ success: true, posts: filtered });
});

app.post("/api/blog/posts", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const body = req.body || {};
  const content = String(body.content || "").trim();
  const authorId = authUser.uid;
  if (!content || !authorId) {
    return res.status(400).json({ success: false, error: "content and authorId are required" });
  }
  const now = new Date().toISOString();
  const autoApproved = authUser.isSuperAdmin;
  const newPost: ServerBlogPost = {
    id: String(body.id || `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    postKind: body.postKind === "organization" ? "organization" : "personal",
    title: body.title ? String(body.title).slice(0, 300) : undefined,
    subtitle: body.subtitle ? String(body.subtitle).slice(0, 500) : undefined,
    coverImage: body.coverImage ? String(body.coverImage) : undefined,
    isFeatured: Boolean(body.isFeatured && autoApproved),
    content,
    category: body.category ? String(body.category) : "General",
    tags: Array.isArray(body.tags) ? body.tags.map((t: unknown) => String(t)).slice(0, 12) : [],
    authorId,
    authorName: String(body.authorName || "Backpack Member"),
    authorRole: String(body.authorRole || "student"),
    orgId: body.orgId ? String(body.orgId) : undefined,
    orgName: body.orgName ? String(body.orgName) : undefined,
    mediaLayout: body.mediaLayout || "none",
    media: Array.isArray(body.media) ? body.media : [],
    attachments: Array.isArray(body.attachments) ? body.attachments : [],
    visibility: body.visibility || "public",
    allowedUserIds: Array.isArray(body.allowedUserIds) ? body.allowedUserIds : [],
    excludedUserIds: Array.isArray(body.excludedUserIds) ? body.excludedUserIds : [],
    likes: Array.isArray(body.likes) ? body.likes : [],
    comments: Array.isArray(body.comments) ? body.comments : [],
    sharesCount: Number(body.sharesCount || 0),
    approvalStatus: autoApproved ? "approved" : "pending",
    submittedAt: now,
    approvedAt: autoApproved ? now : undefined,
    approvedBy: autoApproved ? authorId : undefined,
    createdAt: String(body.createdAt || now),
    updatedAt: now,
  };
  serverBlogPosts = [newPost, ...serverBlogPosts.filter((p) => p.id !== newPost.id)];
  flushServerBlogPosts();
  return res.json({ success: true, post: newPost });
});

app.put("/api/blog/posts/:id", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const postId = String(req.params.id || "");
  const body = req.body || {};
  const existing = serverBlogPosts.find((p) => p.id === postId);
  const now = new Date().toISOString();
  const isAdmin = authUser.isSuperAdmin;

  if (!existing && !isAdmin) {
    return res.status(404).json({ success: false, error: "Post not found" });
  }
  if (existing && !isAdmin && existing.authorId !== authUser.uid) {
    return res.status(403).json({ success: false, error: "Only the author or Super Admin can edit this post." });
  }

  const basePost: ServerBlogPost = existing || {
    id: postId,
    postKind: body.postKind === "organization" ? "organization" : "personal",
    title: body.title ? String(body.title).slice(0, 300) : undefined,
    subtitle: body.subtitle ? String(body.subtitle).slice(0, 500) : undefined,
    coverImage: body.coverImage ? String(body.coverImage) : undefined,
    isFeatured: Boolean(body.isFeatured),
    content: String(body.content || ""),
    category: body.category ? String(body.category) : "General",
    tags: Array.isArray(body.tags) ? body.tags.map((t: unknown) => String(t)).slice(0, 12) : [],
    authorId: String(body.authorId || "super_admin"),
    authorName: String(body.authorName || "Backpack Editorial"),
    authorRole: String(body.authorRole || "super_admin"),
    orgId: body.orgId ? String(body.orgId) : undefined,
    orgName: body.orgName ? String(body.orgName) : undefined,
    mediaLayout: body.mediaLayout || "none",
    media: Array.isArray(body.media) ? body.media : [],
    attachments: Array.isArray(body.attachments) ? body.attachments : [],
    visibility: body.visibility || "public",
    allowedUserIds: Array.isArray(body.allowedUserIds) ? body.allowedUserIds : [],
    excludedUserIds: Array.isArray(body.excludedUserIds) ? body.excludedUserIds : [],
    likes: Array.isArray(body.likes) ? body.likes : [],
    comments: Array.isArray(body.comments) ? body.comments : [],
    sharesCount: Number(body.sharesCount || 0),
    approvalStatus: "approved",
    submittedAt: String(body.submittedAt || now),
    approvedAt: String(body.approvedAt || now),
    approvedBy: body.approvedBy ? String(body.approvedBy) : undefined,
    createdAt: String(body.createdAt || now),
    updatedAt: now,
  };

  const nextApprovalStatus = isAdmin
    ? body.approvalStatus || basePost.approvalStatus
    : "pending";

  const hasCoverImageField = Object.prototype.hasOwnProperty.call(body, "coverImage");
  const resolvedCoverImage = hasCoverImageField
    ? body.coverImage && String(body.coverImage).trim()
      ? String(body.coverImage).trim()
      : undefined
    : basePost.coverImage;

  const updated: ServerBlogPost = {
    ...basePost,
    ...body,
    id: basePost.id,
    coverImage: resolvedCoverImage,
    coverImageCustomized: hasCoverImageField
      ? true
      : Boolean(body.coverImageCustomized ?? basePost.coverImageCustomized),
    adminEditedAt: isAdmin ? now : basePost.adminEditedAt,
    approvalStatus: nextApprovalStatus,
    rejectedAt: nextApprovalStatus === "pending" ? undefined : body.rejectedAt ?? basePost.rejectedAt,
    rejectionReason: nextApprovalStatus === "pending" ? undefined : body.rejectionReason ?? basePost.rejectionReason,
    updatedAt: now,
  };
  if (existing) {
    serverBlogPosts = serverBlogPosts.map((p) => (p.id === postId ? updated : p));
  } else {
    serverBlogPosts = [updated, ...serverBlogPosts];
  }
  flushServerBlogPosts();
  return res.json({ success: true, post: updated });
});

app.post("/api/blog/posts/:id/approve", requireSuperAdmin, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const postId = String(req.params.id || "");
  const body = req.body || {};
  const existing = serverBlogPosts.find((p) => p.id === postId);
  if (!existing) {
    return res.status(404).json({ success: false, error: "Post not found" });
  }
  const now = new Date().toISOString();
  const updated: ServerBlogPost = {
    ...existing,
    approvalStatus: "approved",
    approvedAt: now,
    approvedBy: String(body.approvedBy || authUser.email || "Super Admin"),
    rejectedAt: undefined,
    rejectionReason: undefined,
    updatedAt: now,
  };
  serverBlogPosts = serverBlogPosts.map((p) => (p.id === postId ? updated : p));
  flushServerBlogPosts();
  return res.json({ success: true, post: updated });
});

app.post("/api/blog/posts/:id/reject", requireSuperAdmin, (req, res) => {
  const postId = String(req.params.id || "");
  const body = req.body || {};
  const existing = serverBlogPosts.find((p) => p.id === postId);
  if (!existing) {
    return res.status(404).json({ success: false, error: "Post not found" });
  }
  const now = new Date().toISOString();
  const updated: ServerBlogPost = {
    ...existing,
    approvalStatus: "rejected",
    rejectedAt: now,
    rejectionReason: String(body.reason || "Does not meet editorial or community guidelines.").slice(0, 600),
    approvedAt: undefined,
    approvedBy: undefined,
    updatedAt: now,
  };
  serverBlogPosts = serverBlogPosts.map((p) => (p.id === postId ? updated : p));
  flushServerBlogPosts();
  return res.json({ success: true, post: updated });
});

const parseCloudinaryAssetFromUrl = (
  rawUrl: string,
): { publicId: string; resourceType: "image" | "video" | "raw" } | null => {
  try {
    const parsed = new URL(rawUrl.trim());
    if (!/res\.cloudinary\.com$/i.test(parsed.hostname)) return null;
    const match = parsed.pathname.match(
      /^\/[^/]+\/(image|video|raw)\/upload\/(?:v\d+\/)?(.+)$/i,
    );
    if (!match) return null;
    const resourceType = match[1].toLowerCase() as "image" | "video" | "raw";
    let publicPath = decodeURIComponent(match[2]);
    if (resourceType !== "raw") {
      publicPath = publicPath.replace(/\.[^/.]+$/, "");
    }
    return publicPath ? { publicId: publicPath, resourceType } : null;
  } catch {
    return null;
  }
};

const deleteCloudinaryAssetsOnServer = async (urls: string[]): Promise<void> => {
  const cloudName = String(
    process.env.CLOUDINARY_CLOUD_NAME || process.env.VITE_CLOUDINARY_CLOUD_NAME || "",
  ).trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
  if (!cloudName || !apiKey || !apiSecret) return;

  const uniqueUrls = Array.from(
    new Set(urls.map((u) => String(u || "").trim()).filter(Boolean)),
  );

  for (const url of uniqueUrls) {
    const asset = parseCloudinaryAssetFromUrl(url);
    if (!asset) continue;
    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const signatureBase = `public_id=${asset.publicId}&timestamp=${timestamp}${apiSecret}`;
      const signature = crypto
        .createHash("sha1")
        .update(signatureBase)
        .digest("hex");
      const params = new URLSearchParams({
        public_id: asset.publicId,
        timestamp: String(timestamp),
        api_key: apiKey,
        signature,
      });
      await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${asset.resourceType}/destroy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: params.toString(),
        },
      );
    } catch (err) {
      console.warn("[Cloudinary] Failed to delete asset:", asset.publicId, err);
    }
  }
};

app.post("/api/cloudinary/delete", requireAuth, async (req, res) => {
  const urls = Array.isArray(req.body?.urls)
    ? req.body.urls.map((u: unknown) => String(u || "")).slice(0, 30)
    : [];
  await deleteCloudinaryAssetsOnServer(urls);
  return res.json({ success: true });
});

app.delete("/api/blog/posts/:id", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const postId = String(req.params.id || "");
  const existing = serverBlogPosts.find((p) => p.id === postId);
  if (existing && !authUser.isSuperAdmin && existing.authorId !== authUser.uid) {
    return res.status(403).json({ success: false, error: "Only the author or Super Admin can delete this post." });
  }
  if (existing) {
    const urls: string[] = [];
    if (existing.coverImage) urls.push(existing.coverImage);
    for (const item of existing.media || []) {
      if (item && typeof item === "object" && "url" in item) {
        urls.push(String((item as { url?: unknown }).url || ""));
      }
    }
    for (const att of existing.attachments || []) {
      if (att && typeof att === "object" && "url" in att) {
        urls.push(String((att as { url?: unknown }).url || ""));
      }
    }
    void deleteCloudinaryAssetsOnServer(urls);
  }
  serverBlogPosts = serverBlogPosts.filter((p) => p.id !== postId);
  flushServerBlogPosts();
  return res.json({ success: true });
});

app.post("/api/blog/posts/:id/like", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const postId = String(req.params.id || "");
  const userId = authUser.uid;
  serverBlogPosts = serverBlogPosts.map((p) => {
    if (p.id !== postId) return p;
    const hasLiked = p.likes.includes(userId);
    return { ...p, likes: hasLiked ? p.likes.filter((id) => id !== userId) : [...p.likes, userId] };
  });
  flushServerBlogPosts();
  return res.json({ success: true });
});

app.post("/api/blog/posts/:id/comments", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const postId = String(req.params.id || "");
  const body = req.body || {};
  const text = String(body.text || "").trim();
  if (!text) return res.status(400).json({ success: false, error: "comment text required" });
  const comment: ServerBlogComment = {
    id: String(body.id || `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    postId,
    authorId: authUser.uid,
    authorName: String(body.authorName || "Backpack Member"),
    authorRole: String(body.authorRole || "student"),
    text: text.slice(0, 2000),
    createdAt: String(body.createdAt || new Date().toISOString()),
  };
  serverBlogPosts = serverBlogPosts.map((p) =>
    p.id === postId ? { ...p, comments: [...(p.comments || []), comment] } : p,
  );
  flushServerBlogPosts();
  return res.json({ success: true, comment });
});

app.delete("/api/blog/posts/:id/comments/:commentId", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const postId = String(req.params.id || "");
  const commentId = String(req.params.commentId || "");
  const targetPost = serverBlogPosts.find((p) => p.id === postId);
  const targetComment = targetPost?.comments?.find((c) => c.id === commentId);
  if (
    targetComment &&
    !authUser.isSuperAdmin &&
    targetComment.authorId !== authUser.uid &&
    targetPost?.authorId !== authUser.uid
  ) {
    return res.status(403).json({ success: false, error: "Not authorized to delete this comment." });
  }
  serverBlogPosts = serverBlogPosts.map((p) =>
    p.id === postId ? { ...p, comments: (p.comments || []).filter((c) => c.id !== commentId) } : p,
  );
  flushServerBlogPosts();
  return res.json({ success: true });
});

app.post("/api/blog/posts/:id/share", (req, res) => {
  const postId = String(req.params.id || "");
  serverBlogPosts = serverBlogPosts.map((p) =>
    p.id === postId ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p,
  );
  flushServerBlogPosts();
  return res.json({ success: true });
});

// --- Anti-Fraud, Abuse & Misuse Reports API ---
app.get("/api/reports", (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser;
  if (!authUser) {
    return res.json({ success: true, reports: [] });
  }
  if (authUser.isSuperAdmin) {
    return res.json({ success: true, reports: serverAbuseReports });
  }
  return res.json({
    success: true,
    reports: serverAbuseReports.filter((r) => r.reporterId === authUser.uid),
  });
});

app.post("/api/reports", requireAuth, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const body = req.body || {};
  const targetId = String(body.targetId || "").trim();
  const targetTitle = String(body.targetTitle || "").trim();
  const description = String(body.description || "").trim();
  const reporterId = authUser.uid;
  if (!targetId || !targetTitle || !description || !reporterId) {
    return res.status(400).json({
      success: false,
      error: "targetId, targetTitle, description, and reporterId are required",
    });
  }
  const now = new Date().toISOString();
  const report: ServerAbuseReport = {
    id: String(body.id || `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    targetType: body.targetType || "course",
    targetId,
    targetTitle: targetTitle.slice(0, 240),
    orgId: body.orgId ? String(body.orgId) : undefined,
    orgName: body.orgName ? String(body.orgName) : undefined,
    reporterId,
    reporterName: String(body.reporterName || "Backpack Member"),
    reporterEmail: authUser.email || (body.reporterEmail ? String(body.reporterEmail) : undefined),
    reporterRole: body.reporterRole ? String(body.reporterRole) : undefined,
    category: String(body.category || "misuse"),
    severity: body.severity || (body.category === "fraud" || body.category === "scam_payment" ? "high" : "medium"),
    description: description.slice(0, 3000),
    evidenceUrls: Array.isArray(body.evidenceUrls) ? body.evidenceUrls.slice(0, 5) : [],
    status: "open",
    createdAt: String(body.createdAt || now),
    updatedAt: now,
  };
  serverAbuseReports = [report, ...serverAbuseReports.filter((r) => r.id !== report.id)];
  flushServerAbuseReports();
  return res.json({ success: true, report });
});

app.patch("/api/reports/:id", requireSuperAdmin, (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const reportId = String(req.params.id || "");
  const body = req.body || {};
  const existing = serverAbuseReports.find((r) => r.id === reportId);
  if (!existing) {
    return res.status(404).json({ success: false, error: "Report not found" });
  }
  const now = new Date().toISOString();
  const updated: ServerAbuseReport = {
    ...existing,
    status: body.status || existing.status,
    adminNote: body.adminNote !== undefined ? String(body.adminNote).slice(0, 1200) : existing.adminNote,
    reviewedBy: String(body.reviewedBy || authUser.email || "Super Admin"),
    reviewedAt: now,
    updatedAt: now,
  };
  serverAbuseReports = serverAbuseReports.map((r) => (r.id === reportId ? updated : r));
  flushServerAbuseReports();
  return res.json({ success: true, report: updated });
});

// --- 100% Free Parent / Guardian Progress Update Dispatch ---
app.post("/api/guardian/send-update", requireAuth, (req, res) => {
  const body = req.body || {};
  const studentName = String(body.studentName || "").trim();
  const guardianName = String(body.guardianName || "").trim();
  const guardianEmail = String(body.guardianEmail || "").trim();
  if (!studentName || !guardianName || !guardianEmail) {
    return res.status(400).json({
      success: false,
      error: "studentName, guardianName, and guardianEmail are required",
    });
  }
  const dispatchedAt = new Date().toISOString();
  const subject = `Student Progress Report for ${studentName} (Backpack Free Guardian Update)`;
  const attendanceSummary = String(body.attendanceSummary || "No attendance sessions recorded yet.");
  const gradebookSummary = String(body.gradebookSummary || "No graded assessments recorded yet.");
  const performanceSummary = String(body.performanceSummary || "Active enrolment standing.");
  const summaryText = [
    `Hello ${guardianName},`,
    "",
    `Here is the latest academic summary for ${studentName}:`,
    `• Attendance: ${attendanceSummary}`,
    `• Gradebook: ${gradebookSummary}`,
    `• General Performance: ${performanceSummary}`,
    "",
    "This parent/guardian update service is 100% free for all students and families on Backpack.",
  ].join("\n");

  return res.json({
    success: true,
    freeService: true,
    cost: 0,
    dispatchedAt,
    recipientEmail: guardianEmail,
    subject,
    summaryText,
  });
});

// --- Public Contact Form Submission Endpoint ---
interface ContactInquiryRecord {
  referenceId: string;
  name: string;
  email: string;
  organization?: string;
  department: string;
  subject: string;
  message: string;
  appVersion?: string;
  createdAt: string;
}
const contactInquiriesLog: ContactInquiryRecord[] = [];

app.post("/api/contact", (req, res) => {
  const body = req.body || {};
  const name = String(body.name || "").trim().slice(0, 120);
  const email = String(body.email || "").trim().slice(0, 160);
  const organization = String(body.organization || "").trim().slice(0, 160);
  const department = String(body.department || "general").trim().slice(0, 60);
  const subject = String(body.subject || "").trim().slice(0, 200);
  const message = String(body.message || "").trim().slice(0, 4000);
  const appVersion = String(body.appVersion || "").trim().slice(0, 40);

  if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !subject || !message) {
    return res.status(400).json({
      success: false,
      error: "Please provide a valid name, email address, subject, and message.",
    });
  }

  const referenceId = `BP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  contactInquiriesLog.unshift({
    referenceId,
    name,
    email,
    organization: organization || undefined,
    department,
    subject,
    message,
    appVersion: appVersion || undefined,
    createdAt: new Date().toISOString(),
  });
  if (contactInquiriesLog.length > 500) {
    contactInquiriesLog.length = 500;
  }

  return res.json({
    success: true,
    referenceId,
    receivedAt: new Date().toISOString(),
  });
});

// Periodic stale room & memory sweeper (keeps RAM flat over weeks of uptime)
let isShuttingDown = false;
const sweepMemoryAndStaleRooms = () => {
  const now = Date.now();
  const roomCutoff = now - 12 * 60 * 60 * 1000;
  for (const [rm, meta] of roomMetaMap.entries()) {
    if (meta.updatedAt < roomCutoff && !webrtcRooms.has(rm)) {
      roomMetaMap.delete(rm);
      liveKitActiveRooms.delete(rm);
      recentLiveKitTokenIssuances.delete(rm);
      roomWaitingMap.delete(rm);
      roomModeratorsMap.delete(rm);
      roomActiveEmailsMap.delete(rm);
    }
  }
  const tokenHintCutoff = now - 2 * 60 * 60 * 1000;
  for (const [rm, issuedMap] of recentLiveKitTokenIssuances.entries()) {
    for (const [idKey, ts] of issuedMap.entries()) {
      if (ts < tokenHintCutoff) {
        issuedMap.delete(idKey);
      }
    }
    if (issuedMap.size === 0) {
      recentLiveKitTokenIssuances.delete(rm);
    }
  }
  for (const [rm] of roomActiveEmailsMap.entries()) {
    pruneStaleRoomEmails(rm);
  }
  for (const [rm, msgs] of roomChatMessagesMap.entries()) {
    const lastTs = msgs[msgs.length - 1]?.createdAt || 0;
    if (lastTs < roomCutoff && !webrtcRooms.has(rm)) {
      roomChatMessagesMap.delete(rm);
    }
  }
  for (const [rm, entries] of roomTranscriptEntriesMap.entries()) {
    const lastTs = entries[entries.length - 1]?.createdAt || 0;
    if (lastTs < roomCutoff && !webrtcRooms.has(rm)) {
      roomTranscriptEntriesMap.delete(rm);
    }
  }
  liveTranslationCache.pruneExpired();
  ttsAudioCache.pruneExpired();
  clonedTtsAudioCache.pruneExpired();
  shortLiveLinkRegistry.pruneExpired();
  liveKitTokenCache.pruneExpired();
};
const memorySweeperTimer = setInterval(sweepMemoryAndStaleRooms, 60_000);
memorySweeperTimer.unref?.();

// Super Admin: Permanently delete a removed user's Firebase Auth record(s) so their email is freed immediately
app.post("/api/admin/delete-auth-user", requireSuperAdmin, async (req, res) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const body = (req.body || {}) as {
    uid?: unknown;
    email?: unknown;
    linkedAccountId?: unknown;
  };

  const uid = sanitizeAuthUid(body.uid);
  const linkedAccountId = sanitizeAuthUid(body.linkedAccountId);
  const email = sanitizeAuthEmail(body.email);

  if (!uid && !linkedAccountId && !email) {
    return res.status(400).json({
      success: false,
      error: "A valid uid or email is required.",
    });
  }

  if (
    (uid && uid === authUser.uid) ||
    (linkedAccountId && linkedAccountId === authUser.uid) ||
    (email && authUser.email && email === authUser.email.toLowerCase())
  ) {
    return res.status(400).json({
      success: false,
      error: "Super Admin cannot delete their own authentication account.",
    });
  }

  const uids = [uid, linkedAccountId].filter(Boolean);
  const result = await deleteFirebaseAuthUsers({
    uids,
    email: email || undefined,
    protectedUid: authUser.uid,
    protectedEmail: authUser.email,
  });

  return res.json({
    success: true,
    ...result,
  });
});

// Liveness & readiness health probes for load balancers / Kubernetes / Cloud Run
app.get("/api/health", (_req, res) => {
  let activeSseClients = 0;
  for (const roomMap of webrtcRooms.values()) {
    activeSseClients += roomMap.size;
  }
  res.json({
    status: isShuttingDown ? "draining" : "ok",
    architecture: {
      organization: "D'roid Technologies Limited",
      handle: "@droid-tech",
      registry: "https://www.npmjs.com/~droid-tech",
      releases: 29,
    },
    gateway: KEYSAFE_PROXY_BASE,
    mode: "live",
    instanceId: INSTANCE_ID,
    activeRooms: webrtcRooms.size,
    activeSseClients,
    workers: {
      stt: sttSemaphore.getStats(),
      voiceClone: voiceCloneSemaphore.getStats(),
    },
    memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    uptimeSec: Math.round(process.uptime()),
  });
});

app.get("/api/health/ready", (_req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ ready: false, reason: "shutting_down" });
  }
  return res.json({ ready: true, instanceId: INSTANCE_ID });
});

// Ensure unmatched /api/* endpoints return JSON instead of falling through to SPA HTML
app.use("/api", (_req, res) => {
  res.status(404).json({ success: false, error: "API endpoint not found" });
});

function escapeHtmlAttr(val: string): string {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function injectSeoAndSsrIntoHtml(
  templateHtml: string,
  pathname: string,
  origin: string,
): string {
  const { title, description, headTags } = buildRouteHeadInjection(pathname, origin);
  const ssrHtml = renderPublicSsrHtml(pathname);
  const safeTitle = escapeHtmlAttr(title);
  const safeDesc = escapeHtmlAttr(description);

  return templateHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`,
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}" />`,
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}" />`,
    )
    .replace("<!--__HEAD_SEO_AND_ADSENSE__-->", headTags)
    .replace("<!--__SSR_HTML__-->", ssrHtml);
}

// Vite Middleware for development & static serving for production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: "custom",
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.method !== "GET") return next();
      const pathname = req.path || "/";
      if (/\.[a-zA-Z0-9]{2,8}$/.test(pathname)) return next();

      try {
        const rawTemplate = fs.readFileSync(
          path.resolve(process.cwd(), "index.html"),
          "utf8",
        );
        const transformed = await vite.transformIndexHtml(
          req.originalUrl,
          rawTemplate,
        );
        const html = injectSeoAndSsrIntoHtml(
          transformed,
          pathname,
          resolveSiteOrigin(req),
        );
        res
          .status(200)
          .set({
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store, no-cache, must-revalidate",
          })
          .end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    const prodTemplatePath = path.join(distPath, "index.html");
    const prodTemplate = fs.existsSync(prodTemplatePath)
      ? fs.readFileSync(prodTemplatePath, "utf8")
      : "";

    app.use(express.static(distPath, { index: false, dotfiles: "allow" }));
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      const pathname = req.path || "/";
      if (/\.[a-zA-Z0-9]{2,8}$/.test(pathname)) return next();
      const html = injectSeoAndSsrIntoHtml(
        prodTemplate,
        pathname,
        resolveSiteOrigin(req),
      );
      res
        .status(200)
        .set({
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store, no-cache, must-revalidate",
        })
        .end(html);
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Backpack Server [${INSTANCE_ID}] running on http://0.0.0.0:${PORT}`);
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  const gracefulShutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`[Server] Received ${signal} — draining active connections gracefully...`);
    clearInterval(keepAliveGatewayTimer);
    clearInterval(memorySweeperTimer);

    // Close open SSE streams cleanly so clients reconnect immediately
    for (const roomMap of webrtcRooms.values()) {
      for (const peer of roomMap.values()) {
        try {
          peer.res.end();
        } catch {
          /* ignore */
        }
      }
    }
    webrtcRooms.clear();
    for (const clients of userCallInStreamsMap.values()) {
      for (const clientRes of clients) {
        try {
          clientRes.end();
        } catch {
          /* ignore */
        }
      }
    }
    userCallInStreamsMap.clear();

    const forceExitTimer = setTimeout(() => {
      process.exit(0);
    }, 10_000);
    forceExitTimer.unref?.();

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    process.exit(0);
  };

  process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => void gracefulShutdown("SIGINT"));
}

startServer();
