const GLB_CACHE_NAME = "levelia-avatars-v2";

const memoryCache = new Map<string, ArrayBuffer>();
const inFlightRequests = new Map<string, Promise<ArrayBuffer>>();

function resolveCacheUrl(url: string): string {
  if (typeof window !== "undefined") {
    try {
      return new URL(url, window.location.origin).href;
    } catch {
      return url;
    }
  }
  return url;
}

async function openGlbCache(): Promise<Cache | null> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return null;
  }
  try {
    return await window.caches.open(GLB_CACHE_NAME);
  } catch {
    return null;
  }
}

export function hasCachedGlbInMemory(url: string): boolean {
  return memoryCache.has(resolveCacheUrl(url));
}

export async function fetchGlbBuffer(url: string): Promise<ArrayBuffer> {
  const key = resolveCacheUrl(url);

  // Layer 1: In-memory RAM cache
  const memHit = memoryCache.get(key);
  if (memHit) {
    return memHit;
  }

  // Deduplicate concurrent requests for the same URL
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing;
  }

  const requestPromise = (async (): Promise<ArrayBuffer> => {
    // Layer 2: Persistent CacheStorage (disk cache across reloads/sessions)
    const cache = await openGlbCache();
    if (cache) {
      try {
        const cachedResponse = await cache.match(key);
        if (cachedResponse && cachedResponse.ok) {
          const buf = await cachedResponse.arrayBuffer();
          if (buf.byteLength > 0) {
            memoryCache.set(key, buf);
            return buf;
          }
        }
      } catch {
        // Ignore CacheStorage read errors and fall back to network
      }
    }

    const res = await fetch(key, { cache: "force-cache" });
    if (!res.ok) {
      throw new Error(`Failed to fetch GLB (${res.status}): ${url}`);
    }

    const resForCache = cache ? res.clone() : null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) {
      throw new Error(`Empty GLB response: ${url}`);
    }

    memoryCache.set(key, buf);

    if (cache && resForCache) {
      void cache.put(key, resForCache).catch(() => {
        // Ignore quota or CacheStorage write errors
      });
    }

    return buf;
  })().finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, requestPromise);
  return requestPromise;
}

export function prefetchGlbUrls(
  urls: (string | undefined | null)[],
  concurrency = 2
): void {
  if (typeof window === "undefined") return;

  const seen = new Set<string>();
  const queue: string[] = [];
  for (const raw of urls) {
    if (!raw) continue;
    const key = resolveCacheUrl(raw);
    if (seen.has(key) || memoryCache.has(key) || inFlightRequests.has(key)) {
      continue;
    }
    seen.add(key);
    queue.push(raw);
  }

  if (queue.length === 0) return;

  const runPool = () => {
    const workerCount = Math.max(1, Math.min(concurrency, queue.length));
    const runWorker = async () => {
      while (queue.length > 0) {
        const nextUrl = queue.shift();
        if (!nextUrl) break;
        try {
          await fetchGlbBuffer(nextUrl);
        } catch {
          // Prefetch is best-effort; ignore failures silently
        }
      }
    };
    for (let i = 0; i < workerCount; i += 1) {
      void runWorker();
    }
  };

  const idleWin = window as Window & {
    requestIdleCallback?: (
      cb: () => void,
      opts?: { timeout?: number }
    ) => number;
  };
  if (typeof idleWin.requestIdleCallback === "function") {
    idleWin.requestIdleCallback(runPool, { timeout: 2000 });
  } else {
    window.setTimeout(runPool, 250);
  }
}
