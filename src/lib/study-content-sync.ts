import { getStudyBody, putStudyBody } from "./study-content-db";
import { getFileContentHash } from "./study-library";
import { supabase } from "./supabase";
import type { StudyBodyPayload, StudyFileRecord } from "@/types/study";

const TABLE = "study_material_bodies";
const DOWNLOAD_BATCH_SIZE = 10;

interface CloudBodyMetaRow {
  file_id: string;
  content_hash: string;
  updated_at: string;
}

interface CloudBodyFullRow extends CloudBodyMetaRow {
  material_type: "study" | "mcq";
  payload: StudyBodyPayload | null;
}

export interface StudyBodiesSyncResult {
  uploaded: number;
  downloaded: number;
  missing: number;
  skipped?: boolean;
  error?: string;
}

function isOnlineNow(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

function estimateByteSize(payload: StudyBodyPayload): number {
  try {
    return new TextEncoder().encode(JSON.stringify(payload)).length;
  } catch {
    return 0;
  }
}

function normalizeBodyPayload(
  fileId: string,
  materialType: "study" | "mcq",
  raw: unknown,
  fallbackUpdatedAt: number
): StudyBodyPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<StudyBodyPayload>;
  if (materialType === "mcq") {
    const questions = Array.isArray(obj.questions) ? obj.questions : null;
    if (!questions || questions.length === 0) return null;
    return {
      fileId,
      type: "mcq",
      questions,
      updatedAt:
        typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt)
          ? obj.updatedAt
          : fallbackUpdatedAt,
    };
  }
  const pages = Array.isArray(obj.pages) ? obj.pages : null;
  if (!pages || pages.length === 0) return null;
  return {
    fileId,
    type: "study",
    pages,
    updatedAt:
      typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : fallbackUpdatedAt,
  };
}

function getInlineBody(file: StudyFileRecord): StudyBodyPayload | null {
  if (file.type === "study" && file.pages.length > 0) {
    return {
      fileId: file.id,
      type: "study",
      pages: file.pages,
      updatedAt: file.updatedAt ?? file.createdAt,
    };
  }
  if (file.type === "mcq" && file.questions.length > 0) {
    return {
      fileId: file.id,
      type: "mcq",
      questions: file.questions,
      updatedAt: file.updatedAt ?? file.createdAt,
    };
  }
  return null;
}

/**
 * Uploads a single Study/MCQ body payload into `public.study_material_bodies`.
 * Safe no-op when offline or unconfigured.
 */
export async function upsertCloudStudyBody(
  userId: string,
  file: StudyFileRecord,
  payload: StudyBodyPayload
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !userId || !isOnlineNow()) {
    return { ok: false, error: "offline" };
  }
  const cleanPayload: StudyBodyPayload = {
    ...payload,
    fileId: file.id,
    type: file.type,
    updatedAt: payload.updatedAt || file.updatedAt || file.createdAt || Date.now(),
  };
  try {
    const { error } = await supabase.from(TABLE).upsert(
      {
        user_id: userId,
        file_id: file.id,
        material_type: file.type,
        content_hash: getFileContentHash(file),
        payload: cleanPayload,
        byte_size: estimateByteSize(cleanPayload),
        updated_at: new Date(cleanPayload.updatedAt).toISOString(),
      },
      { onConflict: "user_id,file_id" }
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Upload failed",
    };
  }
}

/**
 * Fetches a single Study/MCQ body payload from `public.study_material_bodies`
 * by `(user_id, file_id)`, falling back to `(user_id, content_hash)` (so
 * identical packs / Combo sub-banks can still resolve cleanly), caches it in
 * local IndexedDB, and returns it.
 */
export async function fetchCloudStudyBody(
  userId: string,
  fileId: string,
  contentHash?: string
): Promise<StudyBodyPayload | null> {
  if (!supabase || !userId || !fileId || !isOnlineNow()) {
    return null;
  }

  try {
    const byId = await supabase
      .from(TABLE)
      .select("file_id, material_type, content_hash, payload, updated_at")
      .eq("user_id", userId)
      .eq("file_id", fileId)
      .maybeSingle();

    let row = (!byId.error ? (byId.data as CloudBodyFullRow | null) : null) ?? null;

    if (!row && contentHash) {
      const byHash = await supabase
        .from(TABLE)
        .select("file_id, material_type, content_hash, payload, updated_at")
        .eq("user_id", userId)
        .eq("content_hash", contentHash)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!byHash.error && byHash.data) {
        row = byHash.data as CloudBodyFullRow;
      }
    }

    if (!row) return null;
    const fallbackTs = Date.parse(row.updated_at) || Date.now();
    const normalized = normalizeBodyPayload(
      fileId,
      row.material_type,
      row.payload,
      fallbackTs
    );
    if (!normalized) return null;
    await putStudyBody(fileId, normalized);
    return normalized;
  } catch {
    return null;
  }
}

/**
 * Deletes removed Study/MCQ body payloads from `public.study_material_bodies`.
 */
export async function deleteCloudStudyBodies(
  userId: string,
  fileIds: string[]
): Promise<void> {
  if (!supabase || !userId || fileIds.length === 0 || !isOnlineNow()) {
    return;
  }
  try {
    await supabase
      .from(TABLE)
      .delete()
      .eq("user_id", userId)
      .in("file_id", fileIds);
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Bidirectional background sweep between local IndexedDB and `public.study_material_bodies`:
 * - Uploads any local body (inline or in IndexedDB) missing on Supabase.
 * - Downloads any cloud body missing from local IndexedDB into IndexedDB.
 */
export async function syncStudyBodiesWithCloud(
  userId: string,
  files: StudyFileRecord[]
): Promise<StudyBodiesSyncResult> {
  if (!supabase || !userId || !isOnlineNow()) {
    return { uploaded: 0, downloaded: 0, missing: 0, skipped: true };
  }
  const activeFiles = files.filter((f) => !f.sampleKey);
  if (activeFiles.length === 0) {
    return { uploaded: 0, downloaded: 0, missing: 0 };
  }

  try {
    const metaRes = await supabase
      .from(TABLE)
      .select("file_id, content_hash, updated_at")
      .eq("user_id", userId);

    if (metaRes.error) {
      return {
        uploaded: 0,
        downloaded: 0,
        missing: 0,
        error: metaRes.error.message,
      };
    }

    const remoteRows = (metaRes.data ?? []) as CloudBodyMetaRow[];
    const remoteById = new Map<string, CloudBodyMetaRow>();
    const remoteByHash = new Map<string, CloudBodyMetaRow>();
    for (const r of remoteRows) {
      remoteById.set(r.file_id, r);
      if (r.content_hash && !remoteByHash.has(r.content_hash)) {
        remoteByHash.set(r.content_hash, r);
      }
    }

    let uploaded = 0;
    let downloaded = 0;
    let missing = 0;
    const toDownloadById: StudyFileRecord[] = [];
    const toDownloadByHash: StudyFileRecord[] = [];

    for (const file of activeFiles) {
      const hash = getFileContentHash(file);
      const localBody = getInlineBody(file) ?? (await getStudyBody(file.id));
      const hasRemoteById = remoteById.has(file.id);
      const hasRemoteByHash = Boolean(hash && remoteByHash.has(hash));

      if (localBody && !hasRemoteById) {
        const up = await upsertCloudStudyBody(userId, file, localBody);
        if (up.ok) {
          uploaded += 1;
          remoteById.set(file.id, {
            file_id: file.id,
            content_hash: hash,
            updated_at: new Date(localBody.updatedAt || Date.now()).toISOString(),
          });
        }
      } else if (!localBody && hasRemoteById) {
        toDownloadById.push(file);
      } else if (!localBody && hasRemoteByHash) {
        toDownloadByHash.push(file);
      } else if (!localBody) {
        missing += 1;
      }
    }

    // Batch download missing bodies by exact file_id
    for (let i = 0; i < toDownloadById.length; i += DOWNLOAD_BATCH_SIZE) {
      const batch = toDownloadById.slice(i, i + DOWNLOAD_BATCH_SIZE);
      const ids = batch.map((f) => f.id);
      const res = await supabase
        .from(TABLE)
        .select("file_id, material_type, content_hash, payload, updated_at")
        .eq("user_id", userId)
        .in("file_id", ids);

      if (res.error || !res.data) {
        missing += batch.length;
        continue;
      }

      const byId = new Map<string, CloudBodyFullRow>();
      for (const row of res.data as CloudBodyFullRow[]) {
        byId.set(row.file_id, row);
      }
      for (const file of batch) {
        const row = byId.get(file.id);
        if (!row) {
          missing += 1;
          continue;
        }
        const normalized = normalizeBodyPayload(
          file.id,
          row.material_type,
          row.payload,
          Date.parse(row.updated_at) || Date.now()
        );
        if (normalized) {
          await putStudyBody(file.id, normalized);
          downloaded += 1;
        } else {
          missing += 1;
        }
      }
    }

    // Hash-fallback downloads (e.g., cloned or re-imported Combo packs)
    for (const file of toDownloadByHash) {
      const body = await fetchCloudStudyBody(
        userId,
        file.id,
        getFileContentHash(file)
      );
      if (body) downloaded += 1;
      else missing += 1;
    }

    return { uploaded, downloaded, missing };
  } catch (err) {
    return {
      uploaded: 0,
      downloaded: 0,
      missing: 0,
      error: err instanceof Error ? err.message : "Sync failed",
    };
  }
}
