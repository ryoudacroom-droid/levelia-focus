import { normalizeStudyBody } from "./study-validation";
import type { StudyBodyPayload } from "@/types/study";

const DB_NAME = "levelia_study_content_v1";
const DB_VERSION = 1;
const STORE_NAME = "materials";
const MAX_LRU_ENTRIES = 5;

const memoryCache = new Map<string, StudyBodyPayload>();
let cacheGeneration = 0;
export function resetStudyBodyCache() {
  cacheGeneration++;
  memoryCache.clear();
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function touchCache(fileId: string, payload: StudyBodyPayload) {
  if (memoryCache.has(fileId)) {
    memoryCache.delete(fileId);
  }
  memoryCache.set(fileId, payload);
  while (memoryCache.size > MAX_LRU_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    memoryCache.delete(oldestKey);
  }
}

export function hasIndexedDbSupport(): boolean {
  try {
    return typeof window !== "undefined" && window.indexedDB != null;
  } catch {
    return false;
  }
}

function openStudyDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDbSupport()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  const opening = new Promise<IDBDatabase | null>((resolve) => {
    let blocked = false;
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "fileId" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) {
          db.close();
          return;
        }
        db.onclose = () => {
          if (dbPromise === opening) dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          if (dbPromise === opening) dbPromise = null;
        };
        resolve(db);
      };
      request.onblocked = () => {
        blocked = true;
        resolve(null);
      };
      request.onerror = () => {
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });

  dbPromise = opening;
  void opening.then(db => {
    if (!db && dbPromise === opening) dbPromise = null;
  });
  return opening;
}

export function getCachedStudyBodySync(fileId: string): StudyBodyPayload | null {
  const hit = memoryCache.get(fileId);
  if (!hit) return null;
  touchCache(fileId, hit);
  return hit;
}

export async function putStudyBody(
  fileId: string,
  payload: StudyBodyPayload,
  mode: "add" | "put" = "put"
): Promise<boolean> {
  const record = normalizeStudyBody(fileId, payload.type, payload, payload.updatedAt);
  if (!record) return false;
  const generation = cacheGeneration;

  const db = await openStudyDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store[mode](record);
      tx.oncomplete = () => {
        if (generation === cacheGeneration) touchCache(fileId, record);
        resolve(true);
      };
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getStudyBody(
  fileId: string
): Promise<StudyBodyPayload | null> {
  const generation = cacheGeneration;
  const cached = getCachedStudyBodySync(fileId);
  if (cached) return cached;

  const db = await openStudyDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(fileId);
      req.onsuccess = () => {
        const raw = req.result as StudyBodyPayload | undefined;
        const value = raw?.fileId === fileId
          ? normalizeStudyBody(fileId, raw.type, raw, 0) : null;
        if (value) {
          if (generation === cacheGeneration) touchCache(fileId, value);
          resolve(value);
        } else {
          resolve(null);
        }
      };
      req.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteStudyBody(fileId: string): Promise<void> {
  memoryCache.delete(fileId);
  const db = await openStudyDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllStudyBodies(): Promise<void> {
  resetStudyBodyCache();
  const db = await openStudyDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
