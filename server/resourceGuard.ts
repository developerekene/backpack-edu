/**
 * Memory-safe LRU + TTL cache with strict byte & entry ceilings so heavy
 * audio buffers and translation strings cannot cause OOM crashes under load.
 */
export class ByteBoundedLruCache<V> {
  private map = new Map<string, { value: V; bytes: number; expiresAtMs: number }>();
  private totalBytes = 0;

  constructor(
    private readonly options: {
      maxEntries: number;
      maxBytes: number;
      defaultTtlMs: number;
      sizeOf: (value: V) => number;
    },
  ) {}

  public get(key: string): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAtMs) {
      this.delete(key);
      return undefined;
    }
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  public set(key: string, value: V, ttlMs?: number): void {
    const bytes = Math.max(1, this.options.sizeOf(value));
    if (bytes > this.options.maxBytes) {
      return;
    }
    if (this.map.has(key)) {
      this.delete(key);
    }
    const expiresAtMs = Date.now() + (ttlMs ?? this.options.defaultTtlMs);
    this.map.set(key, { value, bytes, expiresAtMs });
    this.totalBytes += bytes;
    this.evictIfNeeded();
  }

  public delete(key: string): boolean {
    const entry = this.map.get(key);
    if (!entry) return false;
    this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
    return this.map.delete(key);
  }

  public clear(): void {
    this.map.clear();
    this.totalBytes = 0;
  }

  public pruneExpired(): number {
    const now = Date.now();
    let removed = 0;
    for (const [key, entry] of this.map.entries()) {
      if (now > entry.expiresAtMs) {
        this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
        this.map.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  public get size(): number {
    return this.map.size;
  }

  public get currentBytes(): number {
    return this.totalBytes;
  }

  private evictIfNeeded(): void {
    while (
      this.map.size > this.options.maxEntries ||
      this.totalBytes > this.options.maxBytes
    ) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      this.delete(oldestKey);
    }
  }
}

/**
 * Bounded concurrency semaphore with queue ceiling to protect CPU/RAM
 * during bursty ffmpeg, speech-to-text, or voice-cloning workloads.
 */
export class AsyncSemaphore {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueued: number,
  ) {}

  public tryAcquire(): Promise<() => void> | null {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return Promise.resolve(this.makeRelease());
    }
    if (this.queue.length >= this.maxQueued) {
      return null;
    }
    return new Promise((resolve) => {
      this.queue.push(() => {
        this.active += 1;
        resolve(this.makeRelease());
      });
    });
  }

  public getStats(): { active: number; queued: number; maxConcurrent: number; maxQueued: number } {
    return {
      active: this.active,
      queued: this.queue.length,
      maxConcurrent: this.maxConcurrent,
      maxQueued: this.maxQueued,
    };
  }

  private makeRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.active = Math.max(0, this.active - 1);
      const next = this.queue.shift();
      if (next) next();
    };
  }
}
