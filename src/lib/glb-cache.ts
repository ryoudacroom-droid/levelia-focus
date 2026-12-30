const cacheName = "levelia-avatars-v2";
const memory = new Map<string, ArrayBuffer>();
type Pending = { controller: AbortController; readers: number; result: Promise<ArrayBuffer> };
const pending = new Map<string, Pending>();
let cleaned = false;

async function diskCache() {
  try {
    const cache = await window.caches.open(cacheName);
    if (!cleaned) {
      cleaned = true;
      const old = /^\/models\/(arcane_mage|azure_sentinel|hooded_mage|female_guardian|female_sage|female_scholar)\.glb$/;
      void cache.keys().then(keys => Promise.all(keys
        .filter(request => old.test(new URL(request.url).pathname))
        .map(request => cache.delete(request)))).catch(() => {});
    }
    return cache;
  } catch {
    return null;
  }
}

async function load(url: string, signal: AbortSignal, fresh = false): Promise<ArrayBuffer> {
  // Capacitor already serves immutable local files from the APK. A second
  // disk cache copies multi-megabyte buffers and can retain an older build.
  const native = typeof window !== "undefined" &&
    (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.();
  const cache = native ? null : await diskCache();
  signal.throwIfAborted();
  const cached = fresh ? undefined : await cache?.match(url).catch(() => undefined);
  const response = cached?.ok ? cached : await fetch(url, { signal, cache: "force-cache" });
  if (!response.ok) throw Error("Model unavailable");
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const header = new DataView(bytes);
  if (bytes.byteLength < 20 || header.getUint32(0, true) !== 0x46546c67 ||
      header.getUint32(8, true) !== bytes.byteLength) {
    if (cached) await cache?.delete(url).catch(() => false);
    if (cached) return load(url, signal, true);
    throw Error("Invalid model");
  }
  if (!cached) void cache?.put(url, new Response(bytes)).catch(() => {});
  if (memory.size >= 2) memory.delete(memory.keys().next().value!);
  memory.set(url, bytes);
  return bytes;
}

// Each consumer may leave independently. Cancel the transfer at the last release.
export async function fetchGlbBuffer(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  signal.throwIfAborted();
  const key = new URL(url, location.origin).href;
  const hit = memory.get(key);
  if (hit) {
    memory.delete(key);
    memory.set(key, hit);
    return hit;
  }
  let entry = pending.get(key);
  if (!entry) {
    const controller = new AbortController();
    const result = load(key, controller.signal).finally(() => {
      if (pending.get(key)?.controller === controller) pending.delete(key);
    });
    entry = { controller, readers: 0, result };
    pending.set(key, entry);
  }
  const shared = entry;
  shared.readers++;
  const release = () => {
    if (--shared.readers === 0 && pending.get(key) === shared) {
      pending.delete(key);
      shared.controller.abort();
    }
  };
  signal.addEventListener("abort", release, { once: true });
  try {
    const bytes = await shared.result;
    signal.throwIfAborted();
    return bytes;
  } finally {
    signal.removeEventListener("abort", release);
    if (!signal.aborted) release();
  }
}
