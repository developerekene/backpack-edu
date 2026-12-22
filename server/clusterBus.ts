import crypto from "crypto";
import Redis from "ioredis";

export interface ClusterEnvelope<T = unknown> {
  instanceId: string;
  ts: number;
  type: string;
  payload: T;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

export const INSTANCE_ID =
  (process.env.INSTANCE_ID || process.env.HOSTNAME || "").trim() ||
  `bp_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;

const CLUSTER_CHANNEL = "bp:cluster:events:v1";
const KEY_PREFIX = (process.env.REDIS_KEY_PREFIX || "bp:v1:").trim();

class ClusterBus {
  private cmdClient: Redis | null = null;
  private subClient: Redis | null = null;
  private ready = false;
  private handlers = new Map<string, Set<(payload: unknown) => void>>();
  private localRateWindows = new Map<string, { count: number; resetAtMs: number }>();
  private rateSweepTimer: ReturnType<typeof setInterval>;

  constructor() {
    this.rateSweepTimer = setInterval(() => this.pruneLocalRateWindows(), 60_000);
    this.rateSweepTimer.unref?.();
    this.initRedis();
  }

  private initRedis(): void {
    const redisUrl = (process.env.REDIS_URL || "").trim();
    if (!redisUrl) {
      return;
    }

    const commonOpts = {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: false,
      retryStrategy: (times: number) => Math.min(times * 250, 5_000),
      ...(redisUrl.startsWith("rediss://") ? { tls: { rejectUnauthorized: false } } : {}),
    };

    try {
      this.cmdClient = new Redis(redisUrl, commonOpts);
      this.subClient = new Redis(redisUrl, commonOpts);

      this.cmdClient.on("ready", () => {
        this.ready = true;
        console.log(`[ClusterBus] Connected to Redis (${INSTANCE_ID}) — multi-instance sync ACTIVE.`);
      });

      this.cmdClient.on("error", (err) => {
        this.ready = false;
        console.warn("[ClusterBus] Redis command client notice:", err?.message || err);
      });

      this.cmdClient.on("close", () => {
        this.ready = false;
      });

      this.subClient.on("error", (err) => {
        console.warn("[ClusterBus] Redis pub/sub client notice:", err?.message || err);
      });

      this.subClient.subscribe(CLUSTER_CHANNEL, (err) => {
        if (err) {
          console.warn("[ClusterBus] Failed to subscribe to cluster channel:", err.message);
        }
      });

      this.subClient.on("message", (_channel, rawMessage) => {
        try {
          const envelope = JSON.parse(rawMessage) as ClusterEnvelope;
          if (!envelope || envelope.instanceId === INSTANCE_ID) return;
          const set = this.handlers.get(envelope.type);
          if (!set || set.size === 0) return;
          for (const fn of set) {
            try {
              fn(envelope.payload);
            } catch (handlerErr) {
              console.warn(`[ClusterBus] Handler error for ${envelope.type}:`, handlerErr);
            }
          }
        } catch {
          /* ignore malformed message */
        }
      });
    } catch (err) {
      console.warn("[ClusterBus] Falling back to single-instance mode:", err);
      this.cmdClient = null;
      this.subClient = null;
      this.ready = false;
    }
  }

  public isDistributed(): boolean {
    return Boolean(this.cmdClient && this.ready);
  }

  public getStatus(): {
    mode: "redis-cluster" | "single-instance";
    configured: boolean;
    connected: boolean;
    instanceId: string;
  } {
    const configured = Boolean((process.env.REDIS_URL || "").trim());
    return {
      mode: this.isDistributed() ? "redis-cluster" : "single-instance",
      configured,
      connected: this.ready,
      instanceId: INSTANCE_ID,
    };
  }

  public subscribe<T = unknown>(eventType: string, handler: (payload: T) => void): () => void {
    let set = this.handlers.get(eventType);
    if (!set) {
      set = new Set();
      this.handlers.set(eventType, set);
    }
    const wrapped = handler as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  public publish<T = unknown>(eventType: string, payload: T): void {
    if (!this.cmdClient || !this.ready) return;
    const envelope: ClusterEnvelope<T> = {
      instanceId: INSTANCE_ID,
      ts: Date.now(),
      type: eventType,
      payload,
    };
    this.cmdClient.publish(CLUSTER_CHANNEL, JSON.stringify(envelope)).catch(() => {
      /* non-fatal pub/sub miss */
    });
  }

  private getFirestoreProjectId(): string {
    return (
      process.env.VITE_FIREBASE_PROJECT_ID ||
      process.env.FIREBASE_PROJECT_ID ||
      "backpack-9e1e0"
    ).trim();
  }

  private toPublicFirestoreShortLinkDocId(key: string): string | null {
    if (!key.startsWith("shortlink:")) return null;
    const slug = key.slice("shortlink:".length).replace(/[^a-z0-9_-]/gi, "").slice(0, 64);
    return slug ? `__shortlink_${slug}` : null;
  }

  public async getJson<T>(key: string): Promise<T | null> {
    if (this.cmdClient && this.ready) {
      try {
        const raw = await this.cmdClient.get(`${KEY_PREFIX}${key}`);
        if (raw) return JSON.parse(raw) as T;
      } catch {
        /* fall through */
      }
    }

    // Zero-config multi-instance fallback for non-PII public short live links via existing Firestore project
    const fsDocId = this.toPublicFirestoreShortLinkDocId(key);
    if (fsDocId) {
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          this.getFirestoreProjectId(),
        )}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(fsDocId)}`;
        const res = await fetch(url, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(4_000),
        });
        if (!res.ok) return null;
        const doc = (await res.json().catch(() => null)) as {
          fields?: { payloadJson?: { stringValue?: string } };
        } | null;
        const raw = doc?.fields?.payloadJson?.stringValue;
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  public async setJson(key: string, value: unknown, ttlSec = 86_400): Promise<boolean> {
    if (this.cmdClient && this.ready) {
      try {
        const serialized = JSON.stringify(value);
        if (ttlSec > 0) {
          await this.cmdClient.set(`${KEY_PREFIX}${key}`, serialized, "EX", ttlSec);
        } else {
          await this.cmdClient.set(`${KEY_PREFIX}${key}`, serialized);
        }
        return true;
      } catch {
        /* fall through */
      }
    }

    // Zero-config multi-instance persistence for non-PII public short live links via existing Firestore project
    const fsDocId = this.toPublicFirestoreShortLinkDocId(key);
    if (fsDocId) {
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          this.getFirestoreProjectId(),
        )}/databases/(default)/documents/webrtc_rooms/${encodeURIComponent(fsDocId)}`;
        const res = await fetch(url, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          signal: AbortSignal.timeout(4_000),
          body: JSON.stringify({
            fields: {
              payloadJson: { stringValue: JSON.stringify(value) },
              updatedAt: { integerValue: String(Date.now()) },
            },
          }),
        });
        return res.ok;
      } catch {
        return false;
      }
    }
    return false;
  }

  public async delKey(key: string): Promise<void> {
    if (!this.cmdClient || !this.ready) return;
    try {
      await this.cmdClient.del(`${KEY_PREFIX}${key}`);
    } catch {
      /* ignore */
    }
  }

  /**
   * Distributed leader lock so periodic jobs (like gateway warm-up pings)
   * execute once across the whole fleet instead of N times.
   */
  public async tryAcquireLeaderLock(lockName: string, ttlSec: number): Promise<boolean> {
    if (!this.cmdClient || !this.ready) return true;
    try {
      const result = await this.cmdClient.set(
        `${KEY_PREFIX}lock:${lockName}`,
        INSTANCE_ID,
        "EX",
        Math.max(5, Math.floor(ttlSec)),
        "NX",
      );
      return result === "OK";
    } catch {
      return true;
    }
  }

  /**
   * Fixed-window atomic rate limiter: Redis-backed across instances when available,
   * bounded in-memory Map fallback in single-instance mode.
   */
  public async checkRateLimit(
    bucketKey: string,
    limit: number,
    windowSec: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const windowMs = windowSec * 1000;

    if (this.cmdClient && this.ready) {
      const redisKey = `${KEY_PREFIX}rl:${bucketKey}`;
      try {
        const count = await this.cmdClient.incr(redisKey);
        if (count === 1) {
          await this.cmdClient.expire(redisKey, windowSec);
        }
        const ttlSec = Math.max(1, await this.cmdClient.ttl(redisKey));
        const resetAtMs = now + ttlSec * 1000;
        const allowed = count <= limit;
        return {
          allowed,
          limit,
          remaining: Math.max(0, limit - count),
          resetAtMs,
          retryAfterSec: allowed ? 0 : ttlSec,
        };
      } catch {
        // Fall through to local limiter on transient Redis error
      }
    }

    let entry = this.localRateWindows.get(bucketKey);
    if (!entry || entry.resetAtMs <= now) {
      if (this.localRateWindows.size >= 20_000) {
        this.pruneLocalRateWindows();
      }
      entry = { count: 0, resetAtMs: now + windowMs };
      this.localRateWindows.set(bucketKey, entry);
    }
    entry.count += 1;
    const allowed = entry.count <= limit;
    const retryAfterSec = allowed ? 0 : Math.max(1, Math.ceil((entry.resetAtMs - now) / 1000));
    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - entry.count),
      resetAtMs: entry.resetAtMs,
      retryAfterSec,
    };
  }

  private pruneLocalRateWindows(): void {
    const now = Date.now();
    for (const [k, v] of this.localRateWindows.entries()) {
      if (v.resetAtMs <= now) {
        this.localRateWindows.delete(k);
      }
    }
  }

  public async shutdown(): Promise<void> {
    clearInterval(this.rateSweepTimer);
    const tasks: Promise<unknown>[] = [];
    if (this.subClient) {
      tasks.push(this.subClient.quit().catch(() => this.subClient?.disconnect()));
    }
    if (this.cmdClient) {
      tasks.push(this.cmdClient.quit().catch(() => this.cmdClient?.disconnect()));
    }
    await Promise.allSettled(tasks);
    this.ready = false;
  }
}

export const clusterBus = new ClusterBus();
