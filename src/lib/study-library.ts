import type {
  McqPackJson,
  McqQuestion,
  StudyBlock,
  StudyFileRecord,
  StudyFolder,
  StudyHubState,
  StudyMaterialJson,
  StudyPage,
} from "@/types/study";

// ── Deterministic Dual-64bit Content Fingerprinting ──────────────────────────
// Normalizes whitespace and excludes mutable metadata (title, subtitle, folderId,
// id, sampleKey, questionNumber) so renaming, moving, reordering JSON keys, or
// deleting & re-importing identical content produces the exact same hash.

function normalizeText(value: string | undefined | null): string {
  if (!value) return "";
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function hashPairHex(input: string): string {
  // Dual independent 32-bit FNV-1a + DJB2-variant combined into 16 hex chars
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) >>> 0) + (h2 >>> 2);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${p1}${p2}`;
}

function canonicalBlock(block: StudyBlock): string {
  return JSON.stringify([
    block.kind,
    normalizeText(block.title),
    normalizeText(block.content),
    (block.items ?? []).map(normalizeText),
    (block.headers ?? []).map(normalizeText),
    (block.rows ?? []).map((row) => row.map(normalizeText)),
    block.tone ?? "",
    block.pdfPage ?? 0,
    normalizeText(block.slideLabel),
  ]);
}

export function computeStudyPageUnitHash(page: StudyPage): string {
  const payload = JSON.stringify([
    "sp",
    normalizeText(page.heading),
    normalizeText(page.summary),
    page.pdfPage ?? 0,
    (page.blocks ?? []).map(canonicalBlock),
  ]);
  return `sp_${hashPairHex(payload)}`;
}

export function computeMcqQuestionUnitHash(question: McqQuestion): string {
  const payload = JSON.stringify([
    "mq",
    normalizeText(question.stem),
    (question.options ?? []).map(normalizeText),
    question.correctIndex,
    normalizeText(question.explanation),
    normalizeText(question.highYield),
    normalizeText(question.mnemonic),
    question.visualReference
      ? [
          question.visualReference.pdfPage,
          normalizeText(question.visualReference.title),
          normalizeText(question.visualReference.slideLabel),
        ]
      : null,
  ]);
  return `mq_${hashPairHex(payload)}`;
}

export function computeStudyPackFingerprint(
  pack: McqPackJson | StudyMaterialJson
): string {
  if (pack.type === "study") {
    const unitHashes = pack.pages.map(computeStudyPageUnitHash);
    return `study_${pack.pages.length}_${hashPairHex(unitHashes.join("|"))}`;
  }
  const unitHashes = pack.questions.map(computeMcqQuestionUnitHash);
  return `mcq_${pack.questions.length}_${hashPairHex(unitHashes.join("|"))}`;
}

export function getFileContentHash(file: StudyFileRecord): string {
  if (file.contentHash && file.contentHash.trim().length > 0) {
    return file.contentHash;
  }
  if (file.type === "study" && file.pages.length > 0) {
    return computeStudyPackFingerprint({
      type: "study",
      title: file.title,
      pages: file.pages,
    });
  }
  if (file.type === "mcq" && file.questions.length > 0) {
    return computeStudyPackFingerprint({
      type: "mcq",
      title: file.title,
      questions: file.questions,
    });
  }
  return `${file.type}_legacy_${file.id}`;
}

// ── Date Helpers & Smart Monthly/Daily Folders ───────────────────────────────

function parseDateKeyParts(dateKey: string): { year: number; month: number; day: number } | null {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

function parseMonthKeyParts(monthKey: string): { year: number; month: number } | null {
  const m = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
  };
}

export function getPreviousCalendarDateKey(dateKey: string): string {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) return "";
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 1));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getSmartDateKeys(dateKey: string): {
  monthKey: string;
  dayKey: string;
  monthId: string;
  dayId: string;
} {
  const parts = parseDateKeyParts(dateKey);
  if (!parts) {
    const safe = "2026-01-01";
    return {
      monthKey: "2026-01",
      dayKey: safe,
      monthId: "folder-month-2026-01",
      dayId: `folder-day-${safe}`,
    };
  }
  const monthKey = `${parts.year}-${String(parts.month).padStart(2, "0")}`;
  const dayKey = `${monthKey}-${String(parts.day).padStart(2, "0")}`;
  return {
    monthKey,
    dayKey,
    monthId: `folder-month-${monthKey}`,
    dayId: `folder-day-${dayKey}`,
  };
}

export function formatSmartFolderName(
  dateKind: "month" | "day",
  dateKey: string,
  lang: "en" | "ar"
): string {
  const locale = lang === "ar" ? "ar-u-nu-latn" : "en-US";
  try {
    if (dateKind === "month") {
      const p = parseMonthKeyParts(dateKey);
      if (!p) return dateKey;
      const dt = new Date(Date.UTC(p.year, p.month - 1, 15));
      return new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(dt);
    }
    const p = parseDateKeyParts(dateKey);
    if (!p) return dateKey;
    const dt = new Date(Date.UTC(p.year, p.month - 1, p.day, 12));
    return new Intl.DateTimeFormat(locale, {
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(dt);
  } catch {
    return dateKey;
  }
}

export function getFolderDisplayName(folder: StudyFolder, lang: "en" | "ar"): string {
  if (folder.isAutoNamed && folder.dateKind && folder.dateKey) {
    return formatSmartFolderName(folder.dateKind, folder.dateKey, lang);
  }
  return folder.name;
}

export function findSmartDateFolders(
  folders: StudyFolder[],
  dateKey: string
): { monthFolder: StudyFolder | null; dayFolder: StudyFolder | null } {
  const { monthKey, dayKey } = getSmartDateKeys(dateKey);
  const monthFolder =
    folders.find((f) => f.dateKind === "month" && f.dateKey === monthKey) ?? null;
  const dayFolder =
    folders.find((f) => f.dateKind === "day" && f.dateKey === dayKey) ?? null;
  return { monthFolder, dayFolder };
}

/**
 * Resolves or atomically creates ONLY missing monthly & daily smart folders.
 * Lookup strictly uses stable date metadata (dateKind + dateKey), NEVER display name,
 * so manual renames or language switches never produce duplicate folders.
 */
export function resolveOrCreateSmartDateDestination(
  folders: StudyFolder[],
  dateKey: string,
  now: number,
  lang: "en" | "ar" = "en"
): { folders: StudyFolder[]; targetFolderId: string; createdAny: boolean } {
  const { monthKey, dayKey, monthId, dayId } = getSmartDateKeys(dateKey);
  const next = [...folders];
  let createdAny = false;

  let monthFolder =
    next.find((f) => f.dateKind === "month" && f.dateKey === monthKey) ?? null;
  if (!monthFolder) {
    monthFolder = {
      id: next.some((f) => f.id === monthId) ? `${monthId}-${now}` : monthId,
      section: "unified",
      parentId: null,
      name: formatSmartFolderName("month", monthKey, lang),
      dateKind: "month",
      dateKey: monthKey,
      isAutoNamed: true,
      createdAt: now,
      updatedAt: now,
    };
    next.push(monthFolder);
    createdAny = true;
  }

  let dayFolder =
    next.find((f) => f.dateKind === "day" && f.dateKey === dayKey) ?? null;
  if (!dayFolder) {
    dayFolder = {
      id: next.some((f) => f.id === dayId) ? `${dayId}-${now}` : dayId,
      section: "unified",
      parentId: monthFolder.id,
      name: formatSmartFolderName("day", dayKey, lang),
      dateKind: "day",
      dateKey: dayKey,
      isAutoNamed: true,
      createdAt: now,
      updatedAt: now,
    };
    next.push(dayFolder);
    createdAny = true;
  }

  return { folders: next, targetFolderId: dayFolder.id, createdAny };
}

// ── Folder Hierarchy, Cycle Safety & Stats ───────────────────────────────────

export function normalizeParentId(parentId: string | null | undefined): string | null {
  if (!parentId || !parentId.trim()) return null;
  return parentId;
}

export function getFolderAncestors(
  folders: StudyFolder[],
  folderId: string | null | undefined
): StudyFolder[] {
  const map = new Map(folders.map((f) => [f.id, f]));
  const chain: StudyFolder[] = [];
  const visited = new Set<string>();
  let curId = normalizeParentId(folderId);
  while (curId && !visited.has(curId)) {
    visited.add(curId);
    const folder = map.get(curId);
    if (!folder) break;
    chain.unshift(folder);
    curId = normalizeParentId(folder.parentId);
  }
  return chain;
}

export function getFolderDescendantIds(
  folders: StudyFolder[],
  rootFolderId: string
): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const f of folders) {
    const pid = normalizeParentId(f.parentId);
    if (!pid) continue;
    const list = childrenMap.get(pid);
    if (list) list.push(f.id);
    else childrenMap.set(pid, [f.id]);
  }
  const result = new Set<string>();
  const stack: string[] = [rootFolderId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const childId of childrenMap.get(cur) ?? []) {
      if (!result.has(childId) && childId !== rootFolderId) {
        result.add(childId);
        stack.push(childId);
      }
    }
  }
  return result;
}

export function canMoveFolder(
  folders: StudyFolder[],
  folderId: string,
  targetParentId: string | null
): boolean {
  const cleanTarget = normalizeParentId(targetParentId);
  if (cleanTarget === null) return true;
  if (cleanTarget === folderId) return false;
  const descendants = getFolderDescendantIds(folders, folderId);
  return !descendants.has(cleanTarget);
}

export function getFolderBreadcrumbPath(
  folders: StudyFolder[],
  folderId: string | null | undefined,
  lang: "en" | "ar",
  rootLabel: string
): string {
  const ancestors = getFolderAncestors(folders, folderId);
  if (ancestors.length === 0) return rootLabel;
  return ancestors.map((f) => getFolderDisplayName(f, lang)).join(" / ");
}

export function getFileTotalCount(file: StudyFileRecord): number {
  if (file.type === "study") {
    const derived = file.pages.length;
    return derived > 0 ? derived : Math.max(0, file.pageCount ?? 0);
  }
  const derived = file.questions.length;
  return derived > 0 ? derived : Math.max(0, file.questionCount ?? 0);
}

export function getFileCompletedCount(file: StudyFileRecord): number {
  if (file.type === "study") {
    return file.completedPageIds.length;
  }
  return Object.keys(file.attempts ?? {}).length;
}

export function getFileProgressPct(file: StudyFileRecord): number {
  const total = getFileTotalCount(file);
  if (total <= 0) return 0;
  const done = Math.min(total, getFileCompletedCount(file));
  return Math.round((done / total) * 100);
}

export function isFileCompleted(file: StudyFileRecord): boolean {
  const total = getFileTotalCount(file);
  return total > 0 && getFileCompletedCount(file) >= total;
}

export function getFileStatus(
  file: StudyFileRecord
): "not_started" | "in_progress" | "completed" {
  const done = getFileCompletedCount(file);
  const total = getFileTotalCount(file);
  if (total > 0 && done >= total) return "completed";
  if (done > 0 || Boolean(file.lastOpenedAt)) return "in_progress";
  return "not_started";
}

// Question IDs are user content and can coincide with Object.prototype keys.
export function getMcqAttempt(attempts: Record<string, number>, id: string): number | undefined {
  return Object.prototype.hasOwnProperty.call(attempts, id) ? attempts[id] : undefined;
}

export function getMcqAccuracyPct(file: StudyFileRecord): number | null {
  if (file.type !== "mcq") return null;
  if (file.mcqMode === "exam" && !file.examSubmitted) return null;
  const attempts = Object.entries(file.attempts ?? {});
  if (attempts.length === 0 || file.questions.length === 0) return null;
  const qMap = new Map(file.questions.map((q) => [q.id, q]));
  let correct = 0;
  let total = 0;
  for (const [qId, choice] of attempts) {
    const q = qMap.get(qId);
    if (!q) continue;
    total += 1;
    if (choice === q.correctIndex) correct += 1;
  }
  if (total === 0) return null;
  return Math.round((correct / total) * 100);
}

export interface FolderTreeStats {
  directSubfolders: number;
  totalSubfolders: number;
  totalMaterials: number;
  completedMaterials: number;
  progressPct: number | null; // null when folder has 0 materials
}

/**
 * Single O(F + M) tree aggregation pass counting every descendant material ONCE.
 */
export function computeFolderTreeStats(
  folders: StudyFolder[],
  files: StudyFileRecord[]
): Map<string, FolderTreeStats> {
  const stats = new Map<string, FolderTreeStats>();
  const childrenMap = new Map<string, string[]>();

  for (const f of folders) {
    stats.set(f.id, {
      directSubfolders: 0,
      totalSubfolders: 0,
      totalMaterials: 0,
      completedMaterials: 0,
      progressPct: null,
    });
  }

  for (const f of folders) {
    const pid = normalizeParentId(f.parentId);
    if (!pid || !stats.has(pid)) continue;
    const list = childrenMap.get(pid);
    if (list) list.push(f.id);
    else childrenMap.set(pid, [f.id]);
    stats.get(pid)!.directSubfolders += 1;
  }

  // Track direct file counts per folder
  const directTotal = new Map<string, number>();
  const directDone = new Map<string, number>();
  for (const file of files) {
    const fid = normalizeParentId(file.folderId);
    if (!fid || !stats.has(fid)) continue;
    directTotal.set(fid, (directTotal.get(fid) ?? 0) + 1);
    if (isFileCompleted(file)) {
      directDone.set(fid, (directDone.get(fid) ?? 0) + 1);
    }
  }

  const visited = new Set<string>();
  const compute = (id: string): { sub: number; tot: number; done: number } => {
    const entry = stats.get(id)!;
    if (visited.has(id)) {
      return {
        sub: entry.totalSubfolders,
        tot: entry.totalMaterials,
        done: entry.completedMaterials,
      };
    }
    visited.add(id);
    let sub = 0;
    let tot = directTotal.get(id) ?? 0;
    let done = directDone.get(id) ?? 0;
    for (const childId of childrenMap.get(id) ?? []) {
      const child = compute(childId);
      sub += 1 + child.sub;
      tot += child.tot;
      done += child.done;
    }
    entry.totalSubfolders = sub;
    entry.totalMaterials = tot;
    entry.completedMaterials = done;
    entry.progressPct = tot > 0 ? Math.round((done / tot) * 100) : null;
    return { sub, tot, done };
  };

  for (const f of folders) {
    if (!visited.has(f.id)) compute(f.id);
  }

  return stats;
}

// ── Today's Study Smart Collection & Rollover ────────────────────────────────

export function getTodayPlanFileIds(
  hub: StudyHubState,
  todayKey: string
): string[] {
  if (!todayKey) return [];
  const validIds = new Set(hub.files.map((f) => f.id));

  if (hub.todayPlanByDate !== undefined) {
    const raw = hub.todayPlanByDate[todayKey] ?? [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of raw) {
      if (validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  // Legacy fallback: honor existing targetDate === todayKey before first Phase 5 write
  return hub.files
    .filter((f) => f.targetDate === todayKey)
    .map((f) => f.id);
}

export function getYesterdayUnfinishedMaterials(
  hub: StudyHubState,
  todayKey: string
): StudyFileRecord[] {
  if (!todayKey) return [];
  if (hub.dismissedRecoveryForDate === todayKey) return [];

  const yesterdayKey = getPreviousCalendarDateKey(todayKey);
  if (!yesterdayKey) return [];

  const fileMap = new Map(hub.files.map((f) => [f.id, f]));
  const todayIds = new Set(getTodayPlanFileIds(hub, todayKey));

  const yesterdayIds =
    hub.todayPlanByDate?.[yesterdayKey] ??
    hub.files.filter((f) => f.targetDate === yesterdayKey).map((f) => f.id);

  const seen = new Set<string>();
  const out: StudyFileRecord[] = [];
  for (const id of yesterdayIds) {
    if (seen.has(id) || todayIds.has(id)) continue;
    seen.add(id);
    const file = fileMap.get(id);
    if (!file) continue;
    if (!isFileCompleted(file)) {
      out.push(file);
    }
  }
  return out;
}

export function buildFlattenedFolderOptions(
  folders: StudyFolder[],
  lang: "en" | "ar",
  excludeIds?: Set<string>
): Array<{ id: string; label: string; depth: number; folder: StudyFolder }> {
  const childrenMap = new Map<string | null, StudyFolder[]>();
  const idSet = new Set(folders.map((f) => f.id));

  for (const f of folders) {
    if (excludeIds?.has(f.id)) continue;
    const rawPid = normalizeParentId(f.parentId);
    const pid = rawPid && idSet.has(rawPid) && !excludeIds?.has(rawPid) ? rawPid : null;
    const list = childrenMap.get(pid);
    if (list) list.push(f);
    else childrenMap.set(pid, [f]);
  }

  for (const list of childrenMap.values()) {
    list.sort((a, b) => {
      if (a.dateKey && b.dateKey) return b.dateKey.localeCompare(a.dateKey);
      return getFolderDisplayName(a, lang).localeCompare(getFolderDisplayName(b, lang));
    });
  }

  const out: Array<{ id: string; label: string; depth: number; folder: StudyFolder }> = [];
  const visited = new Set<string>();
  const walk = (pid: string | null, depth: number) => {
    for (const f of childrenMap.get(pid) ?? []) {
      if (visited.has(f.id)) continue;
      visited.add(f.id);
      out.push({ id: f.id, label: getFolderDisplayName(f, lang), depth, folder: f });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}
