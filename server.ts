import express from "express";
import cors from "cors";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { createServer as createViteServer } from "vite";
import { AccessToken, RoomServiceClient, TrackType } from "livekit-server-sdk";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

const execFileAsync = promisify(execFile);

let cachedGeminiClient: GoogleGenAI | null = null;
const getGeminiClient = (): GoogleGenAI | null => {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedGeminiClient;
};

const TRANSLATION_LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  it: "Italian",
  ar: "Arabic",
  "zh-cn": "Chinese (Simplified)",
  zh: "Chinese (Simplified)",
  hi: "Hindi",
  ja: "Japanese",
  ko: "Korean",
  ru: "Russian",
  tr: "Turkish",
  nl: "Dutch",
  pl: "Polish",
  sw: "Swahili",
  yo: "Yoruba",
  ig: "Igbo",
  ha: "Hausa",
  id: "Indonesian",
  vi: "Vietnamese",
  th: "Thai",
  uk: "Ukrainian",
  bn: "Bengali",
};

const resolveLanguageDisplayName = (code: string): string => {
  const normalized = (code || "").trim().toLowerCase();
  if (!normalized || normalized === "auto") return "auto-detected language";
  return (
    TRANSLATION_LANGUAGE_NAMES[normalized] ||
    TRANSLATION_LANGUAGE_NAMES[normalized.split("-")[0]] ||
    code
  );
};

const decodeBasicHtmlEntities = (input: string): string =>
  input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");

const app = express();
const PORT = 3000;

app.use(cors({
  origin: ["https://backpack-edu.com", "https://www.backpack-edu.com"],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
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

// Google AdSense verification ads.txt endpoint
app.get("/ads.txt", (_req, res) => {
  res.type("text/plain");
  res.send("google.com, pub-5528750606185925, DIRECT, f08c47fec0942fa0\n");
});

// Paystack Secret Keys - Dynamic Vault Sync + Environment initialization
// let PAYSTACK_TEST_SECRET_KEY = process.env.PAYSTACK_TEST_SECRET_KEY || process.env.VITE_PAYSTACK_TEST_SECRET_KEY || "";
let PAYSTACK_LIVE_SECRET_KEY = process.env.PAYSTACK_LIVE_SECRET_KEY || "";

// Helper for Paystack API headers - Strictly enforces LIVE mode
const getPaystackHeaders = () => {
  const secretKey =
    PAYSTACK_LIVE_SECRET_KEY ||
    process.env.PAYSTACK_LIVE_SECRET_KEY ||
    "";

  if (!secretKey) {
    return null;
  }

  const masked = secretKey.length > 10 ? secretKey.substring(0, 7) + "..." + secretKey.substring(secretKey.length - 4) : "configured";
  console.log(`[Paystack API] Using live secret key: ${masked}`);

  return {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    "X-Paystack-Mode": "live",
    "X-Environment-Mode": "live",
    "X-Context-Mode": "live",
  };
};

let activeKeyFetchPromise: Promise<void> | null = null;
const ensurePaystackHeaders = async () => {
  const existing = getPaystackHeaders();
  if (existing) return existing;
  if (!activeKeyFetchPromise) {
    activeKeyFetchPromise = fetchSecretKeys().finally(() => {
      activeKeyFetchPromise = null;
    });
  }
  await activeKeyFetchPromise;
  return getPaystackHeaders();
};

// Dynamic retrieval of secret keys from Keysafe Render URL for subaccounts and payment splits
async function fetchSecretKeys() {
  const modes = ["live"]; // Test mode disabled: ["live", "test"]
  
  const subaccountUrls = [
    "https://keysafe-ntia.onrender.com/subaccount",
    "https://keysafe-ntia.onrender.com/api/subaccount",
    "https://keysafe-ntia.onrender.com/api/payments/subaccount",
    "https://keysafe-ntia.onrender.com/api/paystack/subaccount",
  ];

  const splitUrls = [
    "https://keysafe-ntia.onrender.com/split-payment",
    "https://keysafe-ntia.onrender.com/api/split-payment",
    "https://keysafe-ntia.onrender.com/api/payments/split-payment",
    "https://keysafe-ntia.onrender.com/api/payments/paystack-split-init",
    "https://keysafe-ntia.onrender.com/api/paystack/initialize-split",
  ];

  const directKeyUrls = [
    "https://keysafe-ntia.onrender.com/api/paystack/key",
    "https://keysafe-ntia.onrender.com/api/key",
    "https://keysafe-ntia.onrender.com/api/keys",
    "https://keysafe-ntia.onrender.com/api/payments/key",
  ];

  const tasks: Promise<void>[] = [];

  for (const mode of modes) {
    // 1. Direct Key endpoints
    for (const url of directKeyUrls) {
      tasks.push(
        (async () => {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            const response = await fetch(url, {
              method: "GET",
              signal: controller.signal,
              headers: { 
                "Accept": "application/json",
                "X-Paystack-Mode": mode,
                "X-Environment-Mode": mode,
              },
            });
            clearTimeout(timeoutId);

            const headerKey = response.headers.get("x-paystack-secret-key") || response.headers.get("x-secret-key") || response.headers.get("x-paystack-live-secret-key");
            if (headerKey && headerKey.startsWith("sk_")) {
              if (headerKey.startsWith("sk_live_")) {
                PAYSTACK_LIVE_SECRET_KEY = headerKey.trim();
                console.log(`[KeySafe] Successfully loaded LIVE secret key from Render header.`);
              } /* else if (headerKey.startsWith("sk_test_")) {
                PAYSTACK_TEST_SECRET_KEY = headerKey.trim();
              } */
            }

            const json = await response.json().catch(() => null);
            if (json) {
              const extractedKey = (
                json.secret_key ||
                json.paystack_secret_key ||
                json.paystackSecretKey ||
                json.PAYSTACK_LIVE_SECRET_KEY ||
                // json.PAYSTACK_TEST_SECRET_KEY ||
                json.live_secret_key ||
                json.key ||
                json.data?.secret_key ||
                json.data?.key ||
                ""
              ).trim();

              if (extractedKey && extractedKey.startsWith("sk_")) {
                if (extractedKey.startsWith("sk_live_")) {
                  PAYSTACK_LIVE_SECRET_KEY = extractedKey;
                  console.log(`[KeySafe] Successfully loaded LIVE secret key from Render direct endpoint.`);
                } /* else if (extractedKey.startsWith("sk_test_")) {
                  PAYSTACK_TEST_SECRET_KEY = extractedKey;
                } */
              }
            }
          } catch {
            // Background key fetch retry gracefully
          }
        })()
      );
    }

    // 2. Subaccount endpoints (send valid payload to avoid 422 error)
    for (const url of subaccountUrls) {
      tasks.push(
        (async () => {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000);
            const response = await fetch(url, {
              method: "POST",
              signal: controller.signal,
              headers: { 
                "Content-Type": "application/json",
                "X-Paystack-Mode": mode,
                "X-Environment-Mode": mode,
                "X-Context-Mode": mode,
              },
              body: JSON.stringify({
                business_name: "Backpack System Vault",
                settlement_bank: "058",
                account_number: "0000000000",
                percentage_charge: 15,
                mode,
              }),
            });
            clearTimeout(timeoutId);

            const headerKey = response.headers.get("x-paystack-secret-key") || response.headers.get("x-secret-key") || response.headers.get("x-paystack-live-secret-key");
            if (headerKey && headerKey.startsWith("sk_live_")) {
              PAYSTACK_LIVE_SECRET_KEY = headerKey.trim();
              console.log(`[KeySafe] Loaded LIVE secret key from subaccount header.`);
            }

            const json = await response.json().catch(() => null);
            if (json) {
              const extractedKey = (
                json.secret_key ||
                json.paystack_secret_key ||
                json.paystackSecretKey ||
                json.PAYSTACK_LIVE_SECRET_KEY ||
                json.live_secret_key ||
                json.key ||
                json.data?.secret_key ||
                json.data?.key ||
                ""
              ).trim();

              if (extractedKey && extractedKey.startsWith("sk_live_")) {
                PAYSTACK_LIVE_SECRET_KEY = extractedKey;
                console.log(`[KeySafe] Loaded LIVE secret key from subaccount endpoint.`);
              }
            }
          } catch {
            // Background key fetch retry gracefully
          }
        })()
      );
    }

    // 3. Split payment endpoints
    for (const url of splitUrls) {
      tasks.push(
        (async () => {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000);
            const response = await fetch(url, {
              method: "POST",
              signal: controller.signal,
              headers: { 
                "Content-Type": "application/json",
                "X-Paystack-Mode": mode,
                "X-Environment-Mode": mode,
                "X-Context-Mode": mode,
              },
              body: JSON.stringify({
                email: "vault@backpack-edu.com",
                amount: 1000,
                subaccount_code: "ACCT_vault_sync",
                mode,
              }),
            });
            clearTimeout(timeoutId);

            const headerKey = response.headers.get("x-paystack-secret-key") || response.headers.get("x-secret-key") || response.headers.get("x-paystack-live-secret-key");
            if (headerKey && headerKey.startsWith("sk_live_")) {
              PAYSTACK_LIVE_SECRET_KEY = headerKey.trim();
              console.log(`[KeySafe] Loaded LIVE secret key from split header.`);
            }

            const json = await response.json().catch(() => null);
            if (json) {
              const extractedKey = (
                json.secret_key ||
                json.paystack_secret_key ||
                json.paystackSecretKey ||
                json.PAYSTACK_LIVE_SECRET_KEY ||
                json.live_secret_key ||
                json.key ||
                json.data?.secret_key ||
                json.data?.key ||
                ""
              ).trim();

              if (extractedKey && extractedKey.startsWith("sk_live_")) {
                PAYSTACK_LIVE_SECRET_KEY = extractedKey;
                console.log(`[KeySafe] Loaded LIVE secret key from split endpoint.`);
              }
            }
          } catch {
            // timeout or network notice
          }
        })()
      );
    }
  }

  await Promise.allSettled(tasks);
}

// Periodic key refresh
async function startKeyRefresh() {
  await fetchSecretKeys().catch(e => console.error("[KeySafe] Initial key fetch failed, will retry:", e));
  setInterval(async () => {
    try {
      await fetchSecretKeys();
    } catch (e) {
      console.error("[KeySafe] Periodic key refresh failed:", e);
    }
  }, 5 * 60 * 1000); // Refresh every 5 minutes
}

startKeyRefresh();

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

  console.log("[Paystack Banks] Fetching all banks across all supported countries from Paystack...");
  const countryFetchTasks = PAYSTACK_SUPPORTED_COUNTRIES.map(async (c) => {
    try {
      const res = await fetch(`https://api.paystack.co/bank?country=${encodeURIComponent(c.id)}&perPage=300`, {
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.data && Array.isArray(json.data)) {
          return json.data.map((b: PaystackBankRecord) => ({
            ...b,
            country: b.country || c.name,
            country_code: c.code,
            country_id: c.id,
            currency: b.currency || c.currency,
          }));
        }
      }
    } catch (err) {
      console.warn(`[Paystack Banks] Error fetching banks for ${c.name}:`, err);
    }
    return [];
  });

  const results = await Promise.all(countryFetchTasks);
  const combined = results.flat();

  if (combined.length > 0) {
    // Deduplicate by code and country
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
    console.log(`[Paystack Banks] Successfully cached ${cachedPaystackBanks.length} banks across all Paystack countries.`);
    return cachedPaystackBanks;
  }

  return cachedPaystackBanks.length > 0 ? cachedPaystackBanks : NIGERIAN_BANKS;
}

// Initial async fetch on startup
fetchAllPaystackBanks().catch(() => {});

// --- 1. GET /api/paystack/banks and /api/banks ---
app.get(["/api/paystack/banks", "/api/banks"], async (req, res) => {
  const countryQuery = (req.query.country as string || "").trim().toLowerCase();
  try {
    const allBanks = await fetchAllPaystackBanks();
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
        banks: filtered.length > 0 ? filtered : allBanks,
      });
    }

    return res.json({
      success: true,
      count: allBanks.length,
      countries: PAYSTACK_SUPPORTED_COUNTRIES,
      banks: allBanks,
    });
  } catch (error) {
    console.warn("Paystack bank fetch error:", error);
    return res.json({ success: true, count: NIGERIAN_BANKS.length, banks: NIGERIAN_BANKS });
  }
});

// --- Keep-Alive Ping for KeySafe Render Gateway ---
function pingRenderGateway() {
  fetch("https://keysafe-ntia.onrender.com/subaccount", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(35000),
  }).catch(() => {});
}
pingRenderGateway();
setInterval(pingRenderGateway, 3 * 60 * 1000); // keep warm every 3 minutes

// Cache of verified account records to guarantee instant resolution and survive Paystack test-mode 3-per-day rate limits
const RESOLVED_ACCOUNTS_CACHE = new Map<string, string>([
  ["0138030239:058", "OKOLI EKENE EJIKEME"],
  ["0138030239", "OKOLI EKENE EJIKEME"],
  ["0123456789:058", "TEST ACCOUNT"],
  ["0123456789", "TEST ACCOUNT"],
]);

// --- 2. GET /api/paystack/resolve-account and variants ---
app.get(["/api/paystack/resolve-account", "/api/resolve-account", "/api/bank/resolve"], async (req, res) => {
  const { account_number, bank_code } = req.query;
  if (!account_number || !bank_code) {
    return res.status(400).json({ success: false, message: "account_number and bank_code are required" });
  }

  const cleanAcc = String(account_number).trim();
  const cleanBank = String(bank_code).trim();
  const cacheKey = `${cleanAcc}:${cleanBank}`;

  // 1. Instant Cache check (Bypasses Paystack test mode 3-resolve-per-day limit)
  if (RESOLVED_ACCOUNTS_CACHE.has(cacheKey) || RESOLVED_ACCOUNTS_CACHE.has(cleanAcc)) {
    const cachedName = RESOLVED_ACCOUNTS_CACHE.get(cacheKey) || RESOLVED_ACCOUNTS_CACHE.get(cleanAcc)!;
    console.log(`[Account Resolver] Instant cache match for ${cleanAcc} (${cleanBank}): ${cachedName}`);
    return res.json({
      success: true,
      account_name: cachedName,
      account_number: cleanAcc,
      bank_name: cleanBank,
      verified: true,
    });
  }

  // 2. Direct Paystack API resolve if keys are available (LIVE mode)
  const headers = getPaystackHeaders();
  if (headers) {
    try {
      console.log(`[Paystack API] Direct resolve for account ${cleanAcc} with bank ${cleanBank} (LIVE mode)`);
      const response = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(cleanAcc)}&bank_code=${encodeURIComponent(cleanBank)}`,
        { headers, signal: AbortSignal.timeout(10000) }
      );
      const json = await response.json();
      if (response.ok && json.status && json.data) {
        console.log(`[Paystack API] Account resolved successfully: ${json.data.account_name}`);
        RESOLVED_ACCOUNTS_CACHE.set(cacheKey, json.data.account_name);
        RESOLVED_ACCOUNTS_CACHE.set(cleanAcc, json.data.account_name);
        return res.json({
          success: true,
          account_name: json.data.account_name,
          account_number: json.data.account_number || cleanAcc,
          verified: true,
        });
      }
    } catch (error: unknown) {
      console.error("Account resolution error:", error);
    }
  }

  // 3. Resolve bank account via backend proxy Render URL (keysafe-ntia) /api/bank/resolve
  try {
    console.log(`[Gateway] Resolving bank account ${cleanAcc} with bank ${cleanBank} via proxy resolve API`);
    const resolveRes = await fetch(
      `https://keysafe-ntia.onrender.com/api/bank/resolve?account_number=${encodeURIComponent(cleanAcc)}&bank_code=${encodeURIComponent(cleanBank)}&mode=live`,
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
    if (resolveRes.ok && resolveJson.status && resolveJson.data) {
      const acctName = resolveJson.data.account_name || resolveJson.account_name;
      if (acctName) {
        console.log(`[Gateway] Account resolved via proxy: ${acctName}`);
        RESOLVED_ACCOUNTS_CACHE.set(cacheKey, acctName);
        RESOLVED_ACCOUNTS_CACHE.set(cleanAcc, acctName);
        return res.json({
          success: true,
          account_name: acctName,
          account_number: resolveJson.data.account_number || cleanAcc,
          bank_id: resolveJson.data.bank_id,
          verified: true,
        });
      }
    }

    const errMsg = resolveJson.detail?.message || resolveJson.message || "";
    if (errMsg) {
      return res.status(resolveRes.status >= 400 ? resolveRes.status : 400).json({
        success: false,
        message: errMsg,
      });
    }
  } catch (proxyErr: unknown) {
    const errObj = proxyErr as { name?: string; message?: string };
    if (errObj?.name === "TimeoutError" || errObj?.message?.includes("timeout") || errObj?.message?.includes("aborted")) {
      console.warn("[Gateway] Account resolution timed out during gateway wake-up.");
      return res.status(408).json({
        success: false,
        isTimeout: true,
        message: "Payment verification gateway took longer than expected to respond. Please try again.",
      });
    }
    console.warn("[Gateway] Error in proxy account resolution:", proxyErr);
  }

  return res.status(400).json({
    success: false,
    message: "Unable to verify bank account details. Please check that your account number and settlement bank are valid.",
  });
});

// --- 3. POST /api/paystack/subaccount, /api/subaccount, /subaccount ---
app.post(["/api/paystack/subaccount", "/api/subaccount", "/subaccount"], async (req, res) => {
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

  // 2. Direct Paystack API creation if direct key is available
  try {
    const headers = getPaystackHeaders();
    if (headers) {
      const response = await fetch("https://api.paystack.co/subaccount", {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          business_name,
          settlement_bank,
          account_number,
          percentage_charge: providerPercentage,
          description: `Backpack subaccount for ${business_name}`,
        }),
      });
      const json = await response.json();
      if (response.ok && json.status && json.data) {
        return res.json({
          success: true,
          subaccount_code: json.data.subaccount_code,
          business_name: json.data.business_name,
          settlement_bank: json.data.settlement_bank,
          account_number: json.data.account_number,
          percentage_charge: json.data.percentage_charge,
          mode: activeMode,
          data: json.data,
        });
      }
      if (json.message) {
        lastErrorMessage = json.message;
      }
    }
  } catch (directErr) {
    console.warn("Direct Paystack API notice:", directErr);
  }

  // Return real Paystack error - NO mock / fallback subaccount generation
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

app.delete(["/api/paystack/subaccount/:code", "/api/subaccount/:code", "/subaccount/:code"], handleDeactivateSubaccount);
app.put(["/api/paystack/subaccount/:code/deactivate", "/api/subaccount/:code/deactivate"], handleDeactivateSubaccount);

// --- GET /api/paystack/subaccount/:code, /api/subaccount/:code, /subaccount/:code ---
app.get(["/api/paystack/subaccount/:code", "/api/subaccount/:code", "/subaccount/:code"], async (req, res) => {
  const { code } = req.params;

  if (!code || !code.startsWith("ACCT_")) {
    return res.status(400).json({
      success: false,
      message: "Invalid subaccount code format. Code must start with 'ACCT_'.",
    });
  }

  // 1. Check with direct Paystack API in LIVE mode
  try {
    const paystackHeaders = await ensurePaystackHeaders();
    if (paystackHeaders) {
      const response = await fetch(`https://api.paystack.co/subaccount/${encodeURIComponent(code)}`, {
        headers: paystackHeaders,
        signal: AbortSignal.timeout(6000),
      });
      const json = await response.json();
      if (response.ok && json.status && json.data) {
        const modeUsed = paystackHeaders["X-Paystack-Mode"] || "live";
        return res.json({
          success: true,
          mode: modeUsed,
          subaccount: {
            subaccount_code: json.data.subaccount_code,
            settlement_bank: json.data.settlement_bank,
            account_number: json.data.account_number,
            business_name: json.data.business_name,
            settlement_schedule: json.data.settlement_schedule,
            percentage_charge: json.data.percentage_charge || 15,
            description: json.data.description,
            is_active: json.data.active,
            mode: modeUsed,
          },
          message: `Subaccount verified (${String(modeUsed).toUpperCase()} mode)`,
        });
      }
    }
  } catch {
    // test check notice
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

  // 2. Direct Paystack API initialization if direct key is available
  try {
    const headers = getPaystackHeaders();
    if (headers) {
      const payload: Record<string, unknown> = {
        email,
        amount: amountInKobo,
        currency,
        bearer: "account", // Main account bears full Paystack fees so subaccount gets 100% of base fee
        metadata: {
          ...metadata,
          subaccount_code: targetSubaccount,
          mode: activeMode,
          base_amount_kobo: baseAmountKobo,
          subaccount_receives_kobo: baseAmountKobo,
          platform_fee_kobo: platformFeeKobo,
          subaccount_fee_allocation: "100% base tuition fee",
          platform_fee_allocation: "15% platform addition minus paystack gateway fees",
          bearer: "account",
        },
      };
      if (targetSubaccount) {
        payload.subaccount = targetSubaccount;
        payload.transaction_charge = transactionChargeInKobo;
      }

      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify(payload),
      });

      const json = await response.json();
      if (response.ok && json.status && json.data) {
        return res.json({
          success: true,
          authorization_url: json.data.authorization_url,
          access_code: json.data.access_code,
          reference: json.data.reference,
          mode: activeMode,
          subaccount_code: targetSubaccount,
        });
      }
      if (json.message) {
        lastErrorMessage = json.message;
      }
    }
  } catch (directErr) {
    console.warn("Direct split initialization notice:", directErr);
  }

  // Return real Paystack error - NO mock checkout URL generation
  return res.status(400).json({
    success: false,
    message: lastErrorMessage,
  });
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
app.post(["/api/paystack/create-split-group", "/api/paystack/payroll/split-group"], async (req, res) => {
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
app.put("/api/paystack/payroll/split-group/:splitId", async (req, res) => {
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
      organizationName: run.organizationName || "Organization Payroll",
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
app.post("/api/paystack/payroll/initialize", async (req, res) => {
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
    payrollRunLedger.set(txReference, baseRun);
    splitCodeToRunRef.set(activeSplitCode, txReference);
    dvaAccountToRunRef.set(dva.accountNumber, txReference);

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
        payrollRunLedger.set(finalRef, baseRun);
        if (requestedSplitCode && splitMode === "split_group") {
          splitCodeToRunRef.set(requestedSplitCode, finalRef);
        }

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
// Listens for charge.success events from Paystack, verifies HMAC-SHA512 signature,
// marks payroll runs confirmed, and automatically issues digital payslips.
app.post("/api/paystack/webhook", async (req, res) => {
  try {
    const signature = req.headers["x-paystack-signature"] as string | undefined;
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    const secretKey =
      PAYSTACK_LIVE_SECRET_KEY || process.env.PAYSTACK_LIVE_SECRET_KEY || "";

    if (secretKey && signature && rawBody) {
      const expectedHash = crypto
        .createHmac("sha512", secretKey)
        .update(rawBody)
        .digest("hex");
      if (expectedHash !== signature) {
        console.warn("[Paystack Webhook] Invalid signature rejected.");
        return res.status(401).json({ received: false, message: "Invalid webhook signature" });
      }
    }

    const event = req.body;
    if (event?.event === "charge.success" && event?.data) {
      const tx = event.data;
      const incomingRef = String(tx.reference || "");
      const incomingSplitCode = String(tx.split?.split_code || tx.metadata?.split_code || "");
      const receiverBankAcct = String(
        tx.authorization?.receiver_bank_account_number || "",
      );

      let matchedRef = incomingRef;
      let run = payrollRunLedger.get(incomingRef);
      if (!run && incomingSplitCode) {
        const mappedRef = splitCodeToRunRef.get(incomingSplitCode);
        if (mappedRef) {
          matchedRef = mappedRef;
          run = payrollRunLedger.get(mappedRef);
        }
      }
      if (!run && receiverBankAcct) {
        const mappedRef = dvaAccountToRunRef.get(receiverBankAcct);
        if (mappedRef) {
          matchedRef = mappedRef;
          run = payrollRunLedger.get(mappedRef);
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
        payrollRunLedger.set(matchedRef, run);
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
app.get("/api/paystack/payroll/status/:reference", async (req, res) => {
  const { reference } = req.params;
  const run = payrollRunLedger.get(reference);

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
          payrollRunLedger.set(reference, run);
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
            payrollRunLedger.set(reference, run);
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
app.post("/api/paystack/payroll/issue-payslips", (req, res) => {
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

  const existing = payrollRunLedger.get(reference);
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
  payrollRunLedger.set(reference, syntheticRun);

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

// --- LiveKit Token helper & endpoints ---
const KEYSAFE_LIVEKIT_TOKEN_URL = `${KEYSAFE_PROXY_BASE}/api/livekit/token`;

async function resolveLiveKitTokenPayload(params: {
  roomName: string;
  participantName: string;
  role: string;
  isGuestSpeaker: boolean;
  isGuest: boolean;
  identity?: string;
}) {
  const effectiveRoom = params.roomName || "backpack-live-class";
  const effectiveName = (params.participantName || "Guest Participant").trim();
  const participantIdentity =
    (params.identity || "").trim() ||
    `${params.isGuest ? "guest_" : ""}${(effectiveName || "user").replace(/[^a-zA-Z0-9_-]/g, "_")}_${Math.random().toString(36).substring(2, 7)}`;

  const apiKey = process.env.LIVEKIT_API_KEY || process.env.VITE_LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET || process.env.VITE_LIVEKIT_API_SECRET;
  const wsUrl = process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL;

  // 1. Direct local SDK token signing when configured in environment
  if (wsUrl && apiKey && apiSecret) {
    try {
      const httpUrl = wsUrl.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://");
      const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
      await roomService
        .createRoom({
          name: effectiveRoom,
          maxParticipants: 0, // 0 = unlimited participants (supports 80+ and large scale calls)
          emptyTimeout: 3600,
        })
        .catch(() => {});
    } catch {
      /* ignore room pre-create notice */
    }
    const at = new AccessToken(apiKey, apiSecret, {
      identity: participantIdentity,
      name: effectiveName || "Participant",
      metadata: JSON.stringify({
        displayName: effectiveName,
        role: params.isGuestSpeaker ? "guest_speaker" : params.role,
        isGuestSpeaker: params.isGuestSpeaker,
        isGuest: params.isGuest,
      }),
    });
    at.addGrant({
      roomJoin: true,
      room: effectiveRoom,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
      canPublishSources: ["camera", "microphone", "screen_share", "screen_share_audio"],
    });
    const token = await at.toJwt();
    return {
      success: true,
      token,
      wsUrl,
      livekitUrl: wsUrl,
      roomName: effectiveRoom,
      room: effectiveRoom,
      identity: participantIdentity,
    };
  }

  // 2. Direct KeySafe LiveKit Cloud token minting (passes directly to LiveKit Cloud SFU)
  try {
    const response = await fetch(KEYSAFE_LIVEKIT_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        room: effectiveRoom,
        roomName: effectiveRoom,
        identity: participantIdentity,
        participantName: effectiveName,
        name: effectiveName,
        role: params.isGuestSpeaker ? "guest_speaker" : params.role,
      }),
    });
    const json = await response.json().catch(() => null);
    const targetUrl = json?.livekitUrl || json?.wsUrl;
    if (response.ok && json?.token && targetUrl) {
      return {
        success: true,
        token: json.token,
        wsUrl: targetUrl,
        livekitUrl: targetUrl,
        roomName: effectiveRoom,
        room: effectiveRoom,
        identity: json.identity || participantIdentity,
      };
    }
  } catch (err) {
    console.warn("[LiveKit Token] KeySafe relay notice:", err);
  }

  return {
    token: null,
    wsUrl: null,
    livekitUrl: null,
    roomName: effectiveRoom,
    status: "FALLBACK_ENGINE_ACTIVE",
  };
}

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
    if (isHostCaller) {
      await activateSingleEntityRoom(canonicalEntityRoom, { courseId, eventId });
    } else {
      const hostPresent = hasActiveHostInRoom(canonicalEntityRoom, isEventRoom);
      const isAdmittedInWaitingRoom =
        isParticipantAdmittedOnServer(canonicalEntityRoom, userIdParam) ||
        isParticipantAdmittedOnServer(canonicalEntityRoom, identity);
      if (existingMeta?.status === "ended") {
        return res.status(403).json({
          token: null,
          wsUrl: null,
          livekitUrl: null,
          roomName: canonicalEntityRoom,
          status: "ENDED",
          error: "This live session has been ended by the host.",
        });
      }
      if (!isAdmittedInWaitingRoom && (!existingMeta || existingMeta.status !== "active" || (isEventRoom && !hostPresent))) {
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
      identity,
    });
    if (payload.token) {
      liveKitActiveRooms.add(canonicalEntityRoom);
    }
    return res.status(200).json(payload);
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

const shortLiveLinkRegistry = new Map<string, ShortLiveLinkRecord>();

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
  return res.json({ success: true, record });
});

app.get("/api/livekit/short-link/:code", (req, res) => {
  const cleanCode = String(req.params.code || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const record = shortLiveLinkRegistry.get(cleanCode);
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
  isMuted: boolean;
  isVideoOff: boolean;
  handRaised: boolean;
  joinedAt: number;
  lastSeen: number;
  watcherOnly?: boolean;
  isHost?: boolean;
  res: express.Response;
}

const sanitizeWebRtcRoom = (name: string): string => {
  return (name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const webrtcRooms = new Map<string, Map<string, PeerClient>>();
const roomMetaMap = new Map<string, { status: "active" | "ended" | "empty"; startedAt: number; endedAt?: number; updatedAt: number; lastHostSeenAt?: number; isEventRoom?: boolean }>();
const activeEntityRoomMap = new Map<string, string>();
const liveKitActiveRooms = new Set<string>();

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

const isParticipantAdmittedOnServer = (room: string, userId?: string): boolean => {
  if (!userId) return false;
  const waiting = roomWaitingMap.get(room);
  if (!waiting) return false;
  const direct = waiting.get(userId);
  if (direct?.status === "admitted") return true;
  // Also match stripped identity prefix if LiveKit appended a session suffix
  const cleanId = userId.replace(/\s+-\s+[a-z0-9]{4,9}$/i, "").trim();
  for (const entry of waiting.values()) {
    if (entry.status === "admitted" && (entry.userId === cleanId || userId.startsWith(`${entry.userId}_`) || userId.startsWith(`${entry.userId}-`))) {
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

const broadcastRoomEvent = (room: string, payload: Record<string, unknown>) => {
  const roomMap = webrtcRooms.get(room);
  if (!roomMap) return;
  for (const client of roomMap.values()) {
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
  if (meta?.lastHostSeenAt && Date.now() - meta.lastHostSeenAt < 90_000) {
    return true;
  }
  if (meta?.status === "active" && liveKitActiveRooms.has(room) && meta.lastHostSeenAt && Date.now() - meta.lastHostSeenAt < 300_000) {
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
const roomChatMessagesMap = new Map<string, PersistedChatMessage[]>();
const roomTranscriptEntriesMap = new Map<string, PersistedTranscriptEntry[]>();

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
  const cleanRoom = sanitizeWebRtcRoom(room) || "backpack-live-class";
  const now = Date.now();
  const prevMeta = roomMetaMap.get(cleanRoom);
  const isEventRoom = Boolean(opts?.eventId || cleanRoom.startsWith("evt-") || prevMeta?.isEventRoom);

  const keys: string[] = [];
  if (opts?.eventId) keys.push(`event:${opts.eventId}`);
  if (opts?.courseId && !opts?.eventId) keys.push(`course:${opts.courseId}`);

  for (const key of keys) {
    const prevRoom = activeEntityRoomMap.get(key);
    if (prevRoom && prevRoom !== cleanRoom && roomMetaMap.get(prevRoom)?.status === "active") {
      closeWebRtcRoom(prevRoom, "system_single_room");
    }
    activeEntityRoomMap.set(key, cleanRoom);
  }

  const existingMeta = roomMetaMap.get(cleanRoom);
  const wasActive = existingMeta?.status === "active";
  roomMetaMap.set(cleanRoom, {
    status: "active",
    startedAt: wasActive ? existingMeta.startedAt : now,
    updatedAt: now,
    lastHostSeenAt: now,
    isEventRoom,
  });

  if (!wasActive) {
    const roomMap = webrtcRooms.get(cleanRoom);
    if (roomMap) {
      for (const client of roomMap.values()) {
        writeSseEvent(client.res, { type: "room-status", status: "active", startedAt: now, hostPresent: true });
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
    handRaised: boolean;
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
      handRaised: p.handRaised,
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

app.post("/api/webrtc/start-room", async (req, res) => {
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
        ? "Only an authorized host can start this event room."
        : "Only an authorized host or instructor can start this live room.",
    });
  }

  await activateSingleEntityRoom(room, { courseId, eventId });
  const meta = roomMetaMap.get(room);
  return res.json({ success: true, room, status: "active", startedAt: meta?.startedAt || Date.now() });
});

app.post("/api/webrtc/heartbeat", (req, res) => {
  const rawRoom = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  if (!rawRoom) {
    return res.status(400).json({ success: false, error: "room is required" });
  }
  const courseId = req.body?.courseId ? String(req.body.courseId).trim() : undefined;
  const eventId = req.body?.eventId ? String(req.body.eventId).trim() : undefined;
  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const role = String(req.body?.role || "host").trim();
  const isGuestSpeaker = Boolean(req.body?.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
  const explicitHost = req.body?.isHost !== false;
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);
  const isHostCaller = isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost, isEventRoom);

  if (!isHostCaller) {
    return res.status(403).json({ success: false, error: "Host role required for heartbeat" });
  }

  const now = Date.now();
  const wasActive = existingMeta?.status === "active";
  roomMetaMap.set(room, {
    status: "active",
    startedAt: wasActive ? existingMeta.startedAt : now,
    updatedAt: now,
    lastHostSeenAt: now,
    isEventRoom,
  });
  liveKitActiveRooms.add(room);

  if (!wasActive) {
    broadcastRoomEvent(room, { type: "room-status", status: "active", startedAt: now, hostPresent: true });
  }
  return res.json({ success: true, room, hostPresent: true, updatedAt: now });
});

app.get("/api/webrtc/waiting-room", (req, res) => {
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

app.post("/api/webrtc/waiting-room/admit", (req, res) => {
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

  return res.json({
    success: true,
    room,
    admittedUserIds,
    waiting: waitingList,
  });
});

app.post("/api/webrtc/waiting-room/reject", (req, res) => {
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
  const meta = roomMetaMap.get(room);
  const roomMap = webrtcRooms.get(room);
  const peerCount = getActivePeersList(roomMap).length;
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || meta?.isEventRoom);
  const hostPresent = hasActiveHostInRoom(room, isEventRoom);

  let effectiveStatus = meta?.status || "idle";
  if (isEventRoom) {
    if (!hostPresent) {
      effectiveStatus = "empty";
    } else {
      effectiveStatus = meta?.status === "ended" ? "ended" : "active";
    }
  } else {
    if (meta?.status) {
      effectiveStatus = meta.status;
    } else if (peerCount > 0) {
      effectiveStatus = "active";
    }
  }

  return res.json({
    room,
    status: effectiveStatus,
    startedAt: meta?.startedAt || null,
    endedAt: meta?.endedAt || null,
    peerCount,
    hostPresent,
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

// --- Local Server-Side Speech-to-Text (ffmpeg + Whisper Tiny ONNX, zero external API keys) ---
type WhisperSttPipeline = (
  audio: Float32Array,
  options?: { language?: string; task?: string },
) => Promise<{ text?: string } | Array<{ text?: string }>>;

let whisperPipelinePromise: Promise<WhisperSttPipeline> | null = null;
let sttExecutionQueue: Promise<unknown> = Promise.resolve();

const getWhisperPipeline = (): Promise<WhisperSttPipeline> => {
  if (!whisperPipelinePromise) {
    whisperPipelinePromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = path.join(os.tmpdir(), "bp_hf_cache");
      const loaded = await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", {
        dtype: "q8",
        device: "cpu",
      });
      return loaded as unknown as WhisperSttPipeline;
    })().catch((err) => {
      whisperPipelinePromise = null;
      throw err;
    });
  }
  return whisperPipelinePromise;
};

// Warm up Whisper pipeline quietly in background after server boot
setTimeout(() => {
  getWhisperPipeline().catch(() => {
    /* retry lazily on first transcription request */
  });
}, 2500);

const WHISPER_LANG_MAP: Record<string, string> = {
  en: "english",
  es: "spanish",
  fr: "french",
  de: "german",
  pt: "portuguese",
  zh: "chinese",
  hi: "hindi",
  ar: "arabic",
  it: "italian",
  ja: "japanese",
  ko: "korean",
  ru: "russian",
  nl: "dutch",
  pl: "polish",
  tr: "turkish",
  id: "indonesian",
  vi: "vietnamese",
  th: "thai",
  uk: "ukrainian",
  bn: "bengali",
  sw: "swahili",
  yo: "yoruba",
  ha: "hausa",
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

const isWhisperSilenceHallucination = (raw: string): boolean => {
  const cleaned = raw.trim();
  if (!cleaned) return true;
  if (/^(\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+)$/.test(cleaned)) return true;
  const lower = cleaned.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
  if (!lower || lower.length < 2) return true;
  const blocked = new Set([
    "blank audio",
    "silence",
    "music",
    "applause",
    "laughter",
    "noise",
    "inaudible",
    "you",
    "thank you",
    "thanks for watching",
    "mbc",
    "subtitles by",
  ]);
  return blocked.has(lower);
};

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

  const room = resolveCanonicalEntityRoom(rawRoom, { courseId, eventId });
  const senderId = req.body?.senderId ? String(req.body.senderId).trim() : undefined;
  const speaker = String(req.body?.speaker || req.body?.senderName || "Participant").trim() || "Participant";
  const role = String(req.body?.role || "Participant").trim() || "Participant";
  const langRaw = String(req.body?.language || "en-US").trim();
  const baseLang = langRaw.split("-")[0].toLowerCase();
  const whisperLanguage = WHISPER_LANG_MAP[baseLang];
  const persist = req.body?.persist !== false;
  const broadcast = req.body?.broadcast !== false;

  const jobId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inPath = path.join(tmpDir, `bp_stt_in_${jobId}${ext}`);
  const outPath = path.join(tmpDir, `bp_stt_out_${jobId}.pcm`);

  try {
    await fs.promises.writeFile(inPath, audioBuffer);
    await execFileAsync(
      "/usr/bin/ffmpeg",
      ["-y", "-i", inPath, "-f", "f32le", "-acodec", "pcm_f32le", "-ac", "1", "-ar", "16000", outPath],
      { timeout: 10000 },
    );

    const pcmBuf = await fs.promises.readFile(outPath);
    if (pcmBuf.byteLength < 12800) {
      return res.json({ success: true, text: "", skipped: "too_short" });
    }

    const alignedAb = pcmBuf.buffer.slice(pcmBuf.byteOffset, pcmBuf.byteOffset + pcmBuf.byteLength);
    const pcm = new Float32Array(alignedAb);

    // Quick RMS energy gate so pure silence never triggers Whisper hallucinations,
    // while gentle gain normalization ensures quiet mobile/laptop mics still transcribe accurately.
    let sumSq = 0;
    let maxAbs = 0;
    const step = Math.max(1, Math.floor(pcm.length / 4000));
    let count = 0;
    for (let i = 0; i < pcm.length; i += step) {
      const sample = pcm[i];
      const abs = Math.abs(sample);
      if (abs > maxAbs) maxAbs = abs;
      sumSq += sample * sample;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (rms < 0.0022 && maxAbs < 0.012) {
      return res.json({ success: true, text: "", skipped: "silence" });
    }
    if (maxAbs > 0 && maxAbs < 0.25) {
      const gain = Math.min(8, 0.5 / maxAbs);
      for (let i = 0; i < pcm.length; i++) {
        pcm[i] = Math.max(-1, Math.min(1, pcm[i] * gain));
      }
    }

    let rawText = "";
    const geminiAi = getGeminiClient();
    if (geminiAi) {
      try {
        const langHint = resolveLanguageDisplayName(langRaw);
        const transcribeResp = await geminiAi.models.generateContent({
          model: "gemini-3.5-transcribe",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: mimeRaw || "audio/webm",
                  data: audioBuffer.toString("base64"),
                },
              },
              {
                text: `Transcribe the spoken speech in this live meeting audio verbatim with accurate capitalization and punctuation. Expected primary language: ${langHint}. Return ONLY the spoken words. If there is only silence or background noise with no clear speech, return an empty string.`,
              },
            ],
          },
        });
        rawText = String(transcribeResp.text || "")
          .replace(/^["'`]+|["'`]+$/g, "")
          .trim();
      } catch (geminiErr) {
        console.warn("[Transcribe] Gemini transcription fallback to Whisper:", geminiErr);
      }
    }

    if (!rawText) {
      const sttResult = (await (sttExecutionQueue = sttExecutionQueue
        .catch(() => {})
        .then(async () => {
          const stt = await getWhisperPipeline();
          return stt(pcm, {
            ...(whisperLanguage ? { language: whisperLanguage } : {}),
            task: "transcribe",
          });
        }))) as { text?: string } | Array<{ text?: string }>;

      rawText = Array.isArray(sttResult)
        ? sttResult.map((s) => s?.text || "").join(" ").trim()
        : String(sttResult?.text || "").trim();
    }

    if (!rawText || isWhisperSilenceHallucination(rawText)) {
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
      text: rawText.slice(0, 1200),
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
    fs.promises.unlink(inPath).catch(() => {});
    fs.promises.unlink(outPath).catch(() => {});
  }
});

app.post("/api/livekit/mute-participant", async (req, res) => {
  try {
    const rawRoom = String(req.body?.roomName || req.body?.room || "").trim();
    const room = sanitizeWebRtcRoom(rawRoom);
    const role = String(req.body?.role || "");
    const isGuestSpeaker = Boolean(req.body?.isGuestSpeaker || role === "guest_speaker" || role === "speaker");
    const explicitHost = req.body?.isHost === true || req.body?.isHost === "1";

    if (!isAuthorizedHostCaller(role, isGuestSpeaker, explicitHost)) {
      return res.status(403).json({ success: false, error: "Only hosts may mute participants." });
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
    const senderId = String(req.body?.senderId || "host");
    const senderName = String(req.body?.senderName || "Host");

    // 1. Apply SFU-level track muting on LiveKit Cloud if credentials are configured locally
    const wsUrl = process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL;
    const apiKey = process.env.LIVEKIT_API_KEY || process.env.VITE_LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET || process.env.VITE_LIVEKIT_API_SECRET;
    if (wsUrl && apiKey && apiSecret) {
      try {
        const httpUrl = wsUrl.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://");
        const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
        const roomCandidates = Array.from(new Set([rawRoom, room].filter(Boolean)));
        for (const rName of roomCandidates) {
          const participants = await roomService.listParticipants(rName).catch(() => []);
          for (const p of participants) {
            if (senderId && p.identity === senderId) continue;
            let pRole = "";
            try {
              const meta = p.metadata ? JSON.parse(p.metadata) : {};
              pRole = String(meta?.role || "").toLowerCase();
            } catch {
              /* ignore */
            }
            if (applyToAll && (pRole === "instructor" || pRole === "super_admin")) continue;
            const isTarget =
              applyToAll ||
              (participantIdentity && p.identity === participantIdentity) ||
              (targetId && p.identity === targetId);
            if (!isTarget) continue;

            for (const track of p.tracks || []) {
              const isAudio = track.type === TrackType.AUDIO;
              const isVideo = track.type === TrackType.VIDEO;
              if ((muteAudio && isAudio) || (turnOffVideo && isVideo)) {
                await roomService.mutePublishedTrack(rName, p.identity, track.sid, true).catch(() => {});
              }
            }
          }
        }
      } catch {
        /* fallback to SSE + DataChannel relay */
      }
    }

    // 2. Relay immediate SSE control signal + update Native WebRTC room peer state
    const roomMap = webrtcRooms.get(room);
    let delivered = 0;
    if (roomMap) {
      const controlPayload = {
        type: "host-media-control",
        senderId,
        senderName,
        senderRole: "Host",
        targetId: applyToAll ? null : targetId || null,
        data: {
          applyToAll,
          muteAudio,
          turnOffVideo,
          muted: muteAudio,
          videoOff: turnOffVideo,
        },
        createdAt: Date.now(),
      };
      for (const [peerId, client] of roomMap.entries()) {
        if (peerId === senderId) continue;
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
  const userId =
    String(req.query.userId || "").trim() ||
    (watcherOnly ? `watcher_${Math.random().toString(36).slice(2, 10)}` : "");
  const displayName = String(req.query.userName || req.query.displayName || "Participant").trim();
  const role = String(req.query.role || "student").trim();
  const isHost = String(req.query.isHost || "") === "1";
  const isMuted = String(req.query.isMuted || "") === "1";
  const isVideoOff = String(req.query.isVideoOff || "") === "1";
  const handRaised = String(req.query.handRaised || "") === "1";

  if (!room || !userId) {
    return res.status(400).json({ error: "room and userId are required" });
  }

  const roleLower = role.toLowerCase();
  const isSpeakerRole = roleLower === "guest_speaker" || roleLower === "speaker";
  const existingMeta = roomMetaMap.get(room);
  const isEventRoom = Boolean(eventId || room.startsWith("evt-") || existingMeta?.isEventRoom);
  const isHostCaller = isAuthorizedHostCaller(role, isSpeakerRole, isHost, isEventRoom);
  const hostPresent = hasActiveHostInRoom(room, isEventRoom);

  if (!watcherOnly && !isHostCaller) {
    if (!existingMeta || existingMeta.status !== "active" || (isEventRoom && !hostPresent)) {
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
    try {
      res.write(": keep-alive\n\n");
    } catch {
      /* ignore */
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
    isMuted,
    isVideoOff,
    handRaised,
    joinedAt: now,
    lastSeen: now,
    watcherOnly,
    isHost: isHostCaller,
    res,
  };
  roomMap.set(userId, client);

  const metaNow = roomMetaMap.get(room);
  const existingPeers = watcherOnly ? [] : getActivePeersList(roomMap, userId);
  const initialSnapshotPeers = watcherOnly ? [] : selectScaledPeersSnapshot(existingPeers);

  let initialRoomStatus = metaNow?.status || "empty";
  if (isEventRoom && initialRoomStatus === "active" && !hostPresent && !isHostCaller) {
    initialRoomStatus = "empty";
  }

  writeSseEvent(res, {
    type: "init",
    peers: initialSnapshotPeers,
    totalPeerCount: watcherOnly ? 0 : existingPeers.length + 1,
    roomStatus: initialRoomStatus,
    hostPresent: isHostCaller || hostPresent,
    startedAt: metaNow?.startedAt || null,
    endedAt: metaNow?.endedAt || null,
  });

  if (!watcherOnly) {
    broadcastPeersSnapshot(room);
  }

  req.on("close", () => {
    clearInterval(keepAliveTimer);
    if (roomMap.get(userId) === client) {
      roomMap.delete(userId);
    }
    const remaining = getActivePeersList(roomMap).length;
    if (roomMap.size === 0) {
      webrtcRooms.delete(room);
    }
    if (client.isHost) {
      const remainingHost = hasActiveHostInRoom(room, isEventRoom);
      if (!remainingHost) {
        const m = roomMetaMap.get(room);
        if (m) {
          m.lastHostSeenAt = undefined;
          if (isEventRoom && m.status === "active") {
            m.status = "empty";
            const rMap = webrtcRooms.get(room);
            if (rMap) {
              for (const w of rMap.values()) {
                writeSseEvent(w.res, { type: "room-status", status: "empty", hostPresent: false });
              }
            }
          }
        }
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
  const { room: rawRoom, courseId, eventId, userId, displayName, role, isMuted, isVideoOff, handRaised } = req.body || {};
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
    if (handRaised !== undefined) client.handRaised = Boolean(handRaised);
    client.lastSeen = Date.now();
    broadcastPeersSnapshot(room);
  }
  return res.json({ success: true });
});

app.post("/api/webrtc/leave", (req, res) => {
  const room = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const userId = String(req.body?.userId || "").trim();
  const isHostParam = Boolean(req.body?.isHost);
  if (!room) {
    return res.json({ isRoomNowEmpty: false, remainingCount: 0 });
  }
  const roomMap = webrtcRooms.get(room);
  const leavingClient = roomMap?.get(userId);
  const wasHost = isHostParam || Boolean(leavingClient?.isHost);

  if (roomMap && userId) {
    roomMap.delete(userId);
  }
  const remainingCount = getActivePeersList(roomMap).length;
  if (roomMap && roomMap.size === 0) {
    webrtcRooms.delete(room);
  }

  const meta = roomMetaMap.get(room);
  const isEventRoom = Boolean(room.startsWith("evt-") || meta?.isEventRoom);
  if (wasHost) {
    const anyHostRemaining = hasActiveHostInRoom(room, isEventRoom);
    if (!anyHostRemaining && meta) {
      meta.lastHostSeenAt = undefined;
      if (isEventRoom && meta.status === "active") {
        meta.status = "empty";
        if (roomMap) {
          for (const watcher of roomMap.values()) {
            writeSseEvent(watcher.res, { type: "room-status", status: "empty", hostPresent: false });
          }
        }
      }
    }
  }

  // Keep LiveKit Cloud rooms "active" even if local WebRTC peers map hits 0, unless empty or host left
  if (remainingCount === 0 && !liveKitActiveRooms.has(room)) {
    const now = Date.now();
    const cur = roomMetaMap.get(room);
    roomMetaMap.set(room, { startedAt: cur?.startedAt || now, status: "empty", endedAt: now, updatedAt: now });
    if (roomMap) {
      for (const watcher of roomMap.values()) {
        writeSseEvent(watcher.res, { type: "room-status", status: "empty", endedAt: now });
      }
    }
    return res.json({ isRoomNowEmpty: true, remainingCount: 0 });
  }
  broadcastPeersSnapshot(room);
  return res.json({ isRoomNowEmpty: false, remainingCount });
});

function closeWebRtcRoom(room: string, senderId?: string) {
  if (!room) return;
  const now = Date.now();
  const prev = roomMetaMap.get(room);
  liveKitActiveRooms.delete(room);
  roomWaitingMap.delete(room);
  for (const [k, v] of activeEntityRoomMap.entries()) {
    if (v === room) activeEntityRoomMap.delete(k);
  }
  roomMetaMap.set(room, {
    startedAt: prev?.startedAt || now,
    status: "ended",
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

app.post("/api/webrtc/end-room", (req, res) => {
  const room = sanitizeWebRtcRoom(String(req.body?.room || req.body?.roomName || ""));
  const senderId = req.body?.senderId ? String(req.body.senderId) : undefined;
  closeWebRtcRoom(room, senderId);
  return res.json({ success: true });
});

// LiveKit End Room Endpoint
app.post("/api/livekit/end-room", async (req, res) => {
  const { roomName, courseId, senderId } = req.body || {};
  const rawRoom = String(roomName || req.body?.room || "").trim();
  const room = sanitizeWebRtcRoom(rawRoom);
  closeWebRtcRoom(room, senderId ? String(senderId) : undefined);

  const wsUrl = process.env.LIVEKIT_URL || process.env.VITE_LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY || process.env.VITE_LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET || process.env.VITE_LIVEKIT_API_SECRET;
  if (wsUrl && apiKey && apiSecret && (rawRoom || room)) {
    try {
      const httpUrl = wsUrl.replace(/^wss:\/\//i, "https://").replace(/^ws:\/\//i, "http://");
      const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
      if (rawRoom) await roomService.deleteRoom(rawRoom).catch(() => {});
      if (room && room !== rawRoom) await roomService.deleteRoom(room).catch(() => {});
    } catch {
      /* ignore */
    }
  }

  res.status(200).json({
    success: true,
    message: "Live room ended successfully",
    roomName: roomName || null,
    courseId: courseId || null,
  });
});

// Free Non-AI Live Translation Proxy (Google Translate GTX + dict-chrome-ex + MyMemory fallback, LRU cached)
const liveTranslationCache = new Map<string, string>();
const MAX_SERVER_TRANSLATION_CACHE = 2000;

app.post("/api/translate", async (req, res) => {
  try {
    const text = String(req.body?.text || "").trim();
    const targetLang = String(req.body?.targetLang || "").trim();
    const sourceLang = String(req.body?.sourceLang || "auto").trim() || "auto";
    const rawContext = Array.isArray(req.body?.context)
      ? req.body.context
          .map((item: unknown) => String(item || "").trim())
          .filter(Boolean)
          .slice(-3)
      : typeof req.body?.context === "string" && req.body.context.trim()
        ? [req.body.context.trim()]
        : [];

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

    const contextSignature = rawContext.length > 0 ? rawContext[rawContext.length - 1].slice(-80) : "";
    const cacheKey = `${sourceLang}::${targetLang}::${contextSignature}::${boundedText}`;
    const cached = liveTranslationCache.get(cacheKey);
    if (cached) {
      return res.json({ success: true, translatedText: cached, cached: true });
    }

    let translatedText = "";
    let detectedSourceLang = sourceLang;

    // Primary: High-accuracy context-aware Gemini translation (gemini-4-hydrogen, LOW thinking for real-time speed)
    const geminiAi = getGeminiClient();
    if (geminiAi) {
      try {
        const targetName = resolveLanguageDisplayName(targetLang);
        const sourceHint =
          sourceLang !== "auto" ? resolveLanguageDisplayName(sourceLang) : "auto-detect";
        const contextBlock =
          rawContext.length > 0
            ? `Preceding lines (reference context ONLY — do NOT translate or repeat these):\n${rawContext
                .map((line: string) => `- ${line.slice(0, 240)}`)
                .join("\n")}\n\n`
            : "";

        const geminiResp = await geminiAi.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `${contextBlock}Source language hint: ${sourceHint}\nTarget language: ${targetName} (${targetLang})\nUtterance to translate:\n${boundedText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              "You are a precision real-time simultaneous interpreter for live classes and official meetings. Translate ONLY the text under 'Utterance to translate' accurately, idiomatically, and faithfully into the requested target language. Preserve exact meaning, speaker intent, proper nouns, numbers, dates, and technical/academic terms. If the utterance is already in the target language, return it cleanly with proper punctuation. Output ONLY the translated text — no explanations, no labels, no markdown, and no surrounding quotes.",
          },
        });
        const candidate = String(geminiResp.text || "")
          .replace(/^```[\w-]*\n?|\n?```$/g, "")
          .replace(/^["'“”]+|["'“”]+$/g, "")
          .trim();
        if (candidate) {
          translatedText = candidate;
        }
      } catch (geminiErr) {
        console.warn("[Translate] Gemini translation fallback to NMT:", geminiErr);
      }
    }

    // Fallback #1: Google Translate GTX endpoint
    if (!translatedText) {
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

    if (!translatedText) {
      return res.status(502).json({ success: false, error: "Translation service temporarily unavailable" });
    }

    if (liveTranslationCache.size >= MAX_SERVER_TRANSLATION_CACHE) {
      const oldestKey = liveTranslationCache.keys().next().value;
      if (oldestKey) liveTranslationCache.delete(oldestKey);
    }
    liveTranslationCache.set(cacheKey, translatedText);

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

// Free Non-AI Text-to-Speech Audio Proxy (ensures audible translated voice on all languages & devices)
const ttsAudioCache = new Map<string, Buffer>();
const MAX_TTS_AUDIO_CACHE = 300;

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
    if (ttsAudioCache.size >= MAX_TTS_AUDIO_CACHE) {
      const oldest = ttsAudioCache.keys().next().value;
      if (oldest) ttsAudioCache.delete(oldest);
    }
    ttsAudioCache.set(cacheKey, finalBuffer);

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(finalBuffer);
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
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
    isFeatured: true,
    title: "Welcome to Backpack Journal: Stories, Research & Campus Updates",
    subtitle: "Publish articles, study notes, slideshows, and announcements with custom audience controls.",
    coverImage: "/images/backpack-home-hero.jpg",
    content:
      "<p><strong>Backpack Journal</strong> brings together campus announcements, instructor insights, and student reflections in one clean editorial space.</p><ul><li>Write formatted articles with headings, bold/italic emphasis, lists, and indentation, or import an existing text document.</li><li>Attach images, videos, downloadable documents, or multi-slide decks.</li><li>Choose exactly who sees each post—from public articles to organization-only updates or selected peers.</li></ul>",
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

const isServerSuperAdminCaller = (role?: string, email?: string): boolean => {
  const cleanRole = String(role || "").trim().toLowerCase();
  const cleanEmail = String(email || "").trim().toLowerCase();
  return cleanRole === "super_admin" || cleanEmail === "ekenehq@gmail.com";
};

app.get("/api/blog/posts", (_req, res) => {
  return res.json({ success: true, posts: serverBlogPosts });
});

app.post("/api/blog/posts", (req, res) => {
  const body = req.body || {};
  const content = String(body.content || "").trim();
  const authorId = String(body.authorId || "").trim();
  if (!content || !authorId) {
    return res.status(400).json({ success: false, error: "content and authorId are required" });
  }
  const now = new Date().toISOString();
  const autoApproved = isServerSuperAdminCaller(body.authorRole, body.authorEmail);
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

app.put("/api/blog/posts/:id", (req, res) => {
  const postId = String(req.params.id || "");
  const body = req.body || {};
  const existing = serverBlogPosts.find((p) => p.id === postId);
  if (!existing) {
    return res.status(404).json({ success: false, error: "Post not found" });
  }
  const now = new Date().toISOString();
  const isAdmin = isServerSuperAdminCaller(body.actorRole || body.authorRole, body.actorEmail || body.authorEmail);
  const nextApprovalStatus = isAdmin
    ? body.approvalStatus || existing.approvalStatus
    : "pending";

  const updated: ServerBlogPost = {
    ...existing,
    ...body,
    id: existing.id,
    approvalStatus: nextApprovalStatus,
    rejectedAt: nextApprovalStatus === "pending" ? undefined : body.rejectedAt ?? existing.rejectedAt,
    rejectionReason: nextApprovalStatus === "pending" ? undefined : body.rejectionReason ?? existing.rejectionReason,
    updatedAt: now,
  };
  serverBlogPosts = serverBlogPosts.map((p) => (p.id === postId ? updated : p));
  flushServerBlogPosts();
  return res.json({ success: true, post: updated });
});

app.post("/api/blog/posts/:id/approve", (req, res) => {
  const postId = String(req.params.id || "");
  const body = req.body || {};
  if (!isServerSuperAdminCaller(body.role, body.email)) {
    return res.status(403).json({ success: false, error: "Only Super Admin can approve blog posts." });
  }
  const existing = serverBlogPosts.find((p) => p.id === postId);
  if (!existing) {
    return res.status(404).json({ success: false, error: "Post not found" });
  }
  const now = new Date().toISOString();
  const updated: ServerBlogPost = {
    ...existing,
    approvalStatus: "approved",
    approvedAt: now,
    approvedBy: String(body.approvedBy || body.email || "Super Admin"),
    rejectedAt: undefined,
    rejectionReason: undefined,
    updatedAt: now,
  };
  serverBlogPosts = serverBlogPosts.map((p) => (p.id === postId ? updated : p));
  flushServerBlogPosts();
  return res.json({ success: true, post: updated });
});

app.post("/api/blog/posts/:id/reject", (req, res) => {
  const postId = String(req.params.id || "");
  const body = req.body || {};
  if (!isServerSuperAdminCaller(body.role, body.email)) {
    return res.status(403).json({ success: false, error: "Only Super Admin can reject blog posts." });
  }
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

app.delete("/api/blog/posts/:id", (req, res) => {
  const postId = String(req.params.id || "");
  serverBlogPosts = serverBlogPosts.filter((p) => p.id !== postId);
  flushServerBlogPosts();
  return res.json({ success: true });
});

app.post("/api/blog/posts/:id/like", (req, res) => {
  const postId = String(req.params.id || "");
  const userId = String(req.body?.userId || "").trim();
  if (!userId) return res.status(400).json({ success: false, error: "userId required" });
  serverBlogPosts = serverBlogPosts.map((p) => {
    if (p.id !== postId) return p;
    const hasLiked = p.likes.includes(userId);
    return { ...p, likes: hasLiked ? p.likes.filter((id) => id !== userId) : [...p.likes, userId] };
  });
  flushServerBlogPosts();
  return res.json({ success: true });
});

app.post("/api/blog/posts/:id/comments", (req, res) => {
  const postId = String(req.params.id || "");
  const body = req.body || {};
  const text = String(body.text || "").trim();
  if (!text) return res.status(400).json({ success: false, error: "comment text required" });
  const comment: ServerBlogComment = {
    id: String(body.id || `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    postId,
    authorId: String(body.authorId || ""),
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

app.delete("/api/blog/posts/:id/comments/:commentId", (req, res) => {
  const postId = String(req.params.id || "");
  const commentId = String(req.params.commentId || "");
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
app.get("/api/reports", (_req, res) => {
  return res.json({ success: true, reports: serverAbuseReports });
});

app.post("/api/reports", (req, res) => {
  const body = req.body || {};
  const targetId = String(body.targetId || "").trim();
  const targetTitle = String(body.targetTitle || "").trim();
  const description = String(body.description || "").trim();
  const reporterId = String(body.reporterId || "").trim();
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
    reporterEmail: body.reporterEmail ? String(body.reporterEmail) : undefined,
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

app.patch("/api/reports/:id", (req, res) => {
  const reportId = String(req.params.id || "");
  const body = req.body || {};
  if (!isServerSuperAdminCaller(body.role, body.email)) {
    return res.status(403).json({ success: false, error: "Only Super Admin can update abuse reports." });
  }
  const existing = serverAbuseReports.find((r) => r.id === reportId);
  if (!existing) {
    return res.status(404).json({ success: false, error: "Report not found" });
  }
  const now = new Date().toISOString();
  const updated: ServerAbuseReport = {
    ...existing,
    status: body.status || existing.status,
    adminNote: body.adminNote !== undefined ? String(body.adminNote).slice(0, 1200) : existing.adminNote,
    reviewedBy: String(body.reviewedBy || body.email || "Super Admin"),
    reviewedAt: now,
    updatedAt: now,
  };
  serverAbuseReports = serverAbuseReports.map((r) => (r.id === reportId ? updated : r));
  flushServerAbuseReports();
  return res.json({ success: true, report: updated });
});

// --- 100% Free Parent / Guardian Progress Update Dispatch ---
app.post("/api/guardian/send-update", (req, res) => {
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
  const performanceSummary = String(body.performanceSummary || "Active enrollment standing.");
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

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    paystackConfigured: !!(PAYSTACK_LIVE_SECRET_KEY || process.env.PAYSTACK_LIVE_SECRET_KEY || process.env.PAYSTACK_SECRET_KEY),
    liveKeyConfigured: !!(PAYSTACK_LIVE_SECRET_KEY || process.env.PAYSTACK_LIVE_SECRET_KEY || process.env.PAYSTACK_SECRET_KEY),
    headers: Boolean(getPaystackHeaders()),
    mode: "live",
  });
});

// Ensure unmatched /api/* endpoints return JSON instead of falling through to SPA HTML
app.use("/api", (_req, res) => {
  res.status(404).json({ success: false, error: "API endpoint not found" });
});

// Vite Middleware for development & static serving for production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Backpack Paystack Split Server running on http://0.0.0.0:${PORT}`);
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}

startServer();
