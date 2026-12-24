"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getFriendlyValidationError, validateStudyPack } from "@/lib/study-validation";
import { createId } from "@/lib/rpg-engine";
import {
  createInitialStudyHubState,
  getActiveStorageOwner,
  isStudyImportUnpublished,
  setActiveStorageOwner,
  studyHubStorageAdapter,
} from "@/lib/storage";
import {
  deleteStudyBody,
  getCachedStudyBodySync,
  getStudyBody,
  hasIndexedDbSupport,
  putStudyBody,
} from "@/lib/study-content-db";
import {
  deleteCloudStudyBodies,
  fetchCloudStudyBody,
  syncStudyBodiesWithCloud,
  upsertCloudStudyBody,
  type StudyBodiesSyncResult,
} from "@/lib/study-content-sync";
import {
  canMoveFolder,
  computeMcqQuestionUnitHash,
  computeStudyPageUnitHash,
  computeStudyPackFingerprint,
  getFileContentHash,
  getFileTotalCount,
  getFolderDescendantIds,
  getTodayPlanFileIds,
  getYesterdayUnfinishedMaterials,
  isFileCompleted,
  normalizeParentId,
  resolveOrCreateSmartDateDestination,
} from "@/lib/study-library";
import {
  SAMPLE_MCQ_KEY,
  SAMPLE_MCQ_PACK,
  SAMPLE_STUDY_KEY,
  SAMPLE_STUDY_MATERIAL_PACK,
} from "@/lib/study-samples";
import { mergeStudyHubStates, stampHubChange } from "@/lib/sync-merge";
import { useAuth } from "@/store/useAuthStore";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type {
  McqFileRecord,
  McqPackJson,
  McqQuestion,
  McqSessionMode,
  StudyBodyPayload,
  StudyFileRecord,
  StudyFolder,
  StudyHubState,
  StudyMaterialFileRecord,
  StudyMaterialJson,
  StudyPage,
} from "@/types/study";

function importBody(pack: McqPackJson | StudyMaterialJson, fileId: string, updatedAt: number): StudyBodyPayload {
  return pack.type === "mcq"
    ? { fileId, updatedAt, type: "mcq", questions: pack.questions }
    : { fileId, updatedAt, type: "study", pages: pack.pages };
}

export interface StudyImportOptions {
  /** Folder ID, null for My Library root, or "smart-date" for Month/Day auto-folders. */
  folderId: string | null | "smart-date";
  addToToday: boolean;
  sampleKey?: string;
}

export interface StudyImportResult {
  file: StudyFileRecord;
  planningPointsEarned: number;
  streakWeeklyPoints: number;
  alreadyExistedHash: boolean;
}

export interface StudyPageCompletionResult {
  newlyEarnedCompletionFp: number;
  newlyEarnedEffortFp: number;
  streakWeeklyPoints: number;
  justCompletedMaterial: boolean;
}

export interface McqAnswerResult {
  newlyEarnedCompletionFp: number;
  newlyEarnedEffortFp: number;
  streakWeeklyPoints: number;
  justCompletedMaterial: boolean;
}

interface StudyHubContextValue {
  hubState: StudyHubState;
  isHubHydrated: boolean;
  todayFileIds: string[];
  todayFiles: StudyFileRecord[];
  yesterdayUnfinished: StudyFileRecord[];
  hydrateHubFromCloud: (cloudHub: StudyHubState, uid?: string | null) => void;
  applyMergedHub: (remote: StudyHubState, uid?: string | null) => StudyHubState;
  resetHubToGuestState: () => void;

  // Folder CRUD (unified, nested, cycle-safe)
  createFolder: (name: string, parentId?: string | null) => StudyFolder | null;
  renameFolder: (folderId: string, newName: string) => boolean;
  moveFolder: (folderId: string, targetParentId: string | null) => boolean;
  deleteFolder: (
    folderId: string,
    mode?: "move_to_parent" | "delete_all"
  ) => void;

  // Material CRUD & Body Loader
  importPack: (
    pack: McqPackJson | StudyMaterialJson,
    options: StudyImportOptions
  ) => StudyImportResult;
  importFilePack: (
    pack: McqPackJson | StudyMaterialJson, options: StudyImportOptions
  ) => Promise<StudyImportResult | null>;
  loadSamplePack: (kind?: "both" | "study" | "mcq") => {
    mcqFile: StudyFileRecord | null;
    studyFile: StudyFileRecord | null;
  };
  renameFile: (fileId: string, newTitle: string) => boolean;
  moveFile: (fileId: string, targetFolderId: string | null) => boolean;
  deleteFile: (fileId: string) => void;
  resetFileProgress: (fileId: string) => void;
  exportFileJson: (fileId: string) => Promise<string | null>;
  loadMaterialBody: (fileId: string) => Promise<StudyBodyPayload | null>;
  syncStudyLibraryNow: () => Promise<StudyBodiesSyncResult>;
  markMaterialOpened: (fileId: string) => void;

  // Today's Study smart collection & daily recovery
  addToTodayStudy: (
    fileId: string,
    opts?: { isRecoveryRestore?: boolean }
  ) => { added: boolean; planningPointsEarned: number; streakWeeklyPoints: number };
  removeFromTodayStudy: (fileId: string) => void;
  restoreYesterdayMaterials: (fileIds: string[]) => void;
  dismissYesterdayRecovery: () => void;

  // Reader progress
  updateStudyReaderPosition: (fileId: string, pageIndex: number) => void;
  toggleStudyPageBookmark: (fileId: string, pageId: string) => void;
  markStudyPageCompleted: (
    fileId: string,
    pageId: string,
    page?: StudyPage
  ) => StudyPageCompletionResult;

  // MCQ progress
  recordMcqAnswer: (
    fileId: string,
    questionId: string,
    selectedIndex: number,
    question?: McqQuestion,
    opts?: { deferReward?: boolean }
  ) => McqAnswerResult;
  submitMcqExam: (
    fileId: string,
    questions?: McqQuestion[]
  ) => McqAnswerResult;
  toggleMcqFlag: (fileId: string, questionId: string) => void;
  setMcqSessionMode: (fileId: string, mode: McqSessionMode) => void;
  updateMcqLastIndex: (fileId: string, index: number) => void;
  setMcqShuffledOrder: (fileId: string, order: string[] | undefined) => void;

  // Legacy helper kept for backward compat
  toggleFileTodayTarget: (fileId: string) => void;
}

export const StudyHubContext = createContext<StudyHubContextValue | null>(null);

export function StudyHubProvider({ children }: { children: ReactNode }) {
  const { user, mode, registerOnSignOutReset } = useAuth();
  const {
    todayKey,
    pushToast,
    recordStudyPlanningReward,
    recordStudyCompletionReward,
    recordStudyEffortProgress,
  } = useGameStore();
  const { isAr, lang } = useLanguage();
  const currentUidRef = useRef<string | null>(
    mode === "authenticated" && user ? user.id : null
  );
  useEffect(() => {
    currentUidRef.current = mode === "authenticated" && user ? user.id : null;
  }, [mode, user]);

  const [hubState, setHubState] = useState<StudyHubState>(() =>
    createInitialStudyHubState(0)
  );
  const [isHubHydrated, setIsHubHydrated] = useState(false);

  const hubRef = useRef<StudyHubState>(hubState);
  const todayKeyRef = useRef(todayKey);
  const langRef = useRef(lang);
  const isArRef = useRef(isAr);
  const inFlightRewardKeysRef = useRef<Set<string>>(new Set());
  const migrationStartedRef = useRef(false);

  useEffect(() => {
    hubRef.current = hubState;
  }, [hubState]);
  useEffect(() => {
    todayKeyRef.current = todayKey;
  }, [todayKey]);
  useEffect(() => {
    langRef.current = lang;
    isArRef.current = isAr;
  }, [lang, isAr]);

  // Hydrate from namespaced localStorage on mount
  useEffect(() => {
    if (mode === "loading") return;
    const id = window.setTimeout(() => {
      const owner = user?.id ?? "guest";
      const cached = studyHubStorageAdapter.load(owner);
      if (cached) setActiveStorageOwner(owner);
      const loaded = cached ?? createInitialStudyHubState(Date.now());
      hubRef.current = loaded;
      setHubState(loaded);
      setIsHubHydrated(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [mode, user?.id]);

  // Persist lightweight metadata to namespaced localStorage whenever hydrated state changes
  useEffect(() => {
    if (!isHubHydrated) return;
    if (mode === "loading") return;
    const owner = mode === "authenticated" && user ? user.id : "guest";
    if (hubRef.current === hubState && getActiveStorageOwner() === owner) {
      studyHubStorageAdapter.save(hubState, owner);
    }
  }, [hubState, isHubHydrated, mode, user]);

  // Non-destructive background migration of inline bodies -> IndexedDB (never blocks Home paint!)
  useEffect(() => {
    if (!isHubHydrated || migrationStartedRef.current) return;
    if (!hasIndexedDbSupport()||getActiveStorageOwner()!==(currentUidRef.current??"guest")) return;
    migrationStartedRef.current = true;
    const capturedUid = currentUidRef.current;

    const timer = window.setTimeout(async () => {
      if (currentUidRef.current !== capturedUid) return;
      const current = hubRef.current;
      const toMigrate = current.files.filter(
        (f) =>
          !f.bodyStoredInIdb &&
          ((f.type === "study" && f.pages.length > 0) ||
            (f.type === "mcq" && f.questions.length > 0))
      );
      if (toMigrate.length === 0) return;

      const migratedIds = new Set<string>();
      const metaById = new Map<
        string,
        { contentHash: string; count: number; completedOnce: boolean }
      >();

      for (const file of toMigrate) {
        const payload: StudyBodyPayload =
          file.type === "study"
            ? {
                fileId: file.id,
                type: "study",
                pages: file.pages,
                updatedAt: file.updatedAt ?? file.createdAt,
              }
            : {
                fileId: file.id,
                type: "mcq",
                questions: file.questions,
                updatedAt: file.updatedAt ?? file.createdAt,
              };
        const ok = await putStudyBody(file.id, payload);
        if (ok) {
          migratedIds.add(file.id);
          const count =
            file.type === "study" ? file.pages.length : file.questions.length;
          metaById.set(file.id, {
            contentHash: getFileContentHash(file),
            count,
            completedOnce: Boolean(file.completedOnce || isFileCompleted(file)),
          });
        }
      }

      if (migratedIds.size === 0 || currentUidRef.current !== capturedUid) return;

      // Update state WITHOUT altering updatedAt timestamps so cloud sync stays calm
      // and NEVER triggering retroactive rewards!
      setHubState((prev) => {
        const nextFiles = prev.files.map((f): StudyFileRecord => {
          const meta = metaById.get(f.id);
          if (!meta) return f;
          if (f.type === "study") {
            return {
              ...f,
              pages: [],
              pageCount: meta.count,
              contentHash: meta.contentHash,
              bodyStoredInIdb: true,
              ...(meta.completedOnce ? { completedOnce: true } : {}),
            };
          }
          return {
            ...f,
            questions: [],
            questionCount: meta.count,
            contentHash: meta.contentHash,
            bodyStoredInIdb: true,
            ...(meta.completedOnce ? { completedOnce: true } : {}),
          };
        });
        const next: StudyHubState = { ...prev, files: nextFiles };
        hubRef.current = next;
        studyHubStorageAdapter.save(next, capturedUid ?? "guest");
        return next;
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [isHubHydrated]);

  const commitHubState = useCallback((next: StudyHubState) => {
    const stamped = stampHubChange(hubRef.current, next, Date.now());
    hubRef.current = stamped;
    setHubState(stamped);
    studyHubStorageAdapter.save(stamped, currentUidRef.current ?? "guest");
  }, []);

  const hydrateHubFromCloud = useCallback(
    (cloudHub: StudyHubState, uid?: string | null) => {
      const targetUid = uid ?? currentUidRef.current ?? "guest";
      hubRef.current = cloudHub;
      studyHubStorageAdapter.save(cloudHub, targetUid);
      setHubState(cloudHub);
    },
    []
  );

  const applyMergedHub = useCallback(
    (remote: StudyHubState, uid?: string | null): StudyHubState => {
      const now = Date.now();
      const base = hubRef.current;
      const merged = mergeStudyHubStates(base, remote, now);
      const mergedIds = new Set(merged.files.map((f) => f.id));
      for (const oldFile of base.files) {
        if (!mergedIds.has(oldFile.id)) {
          // Clean up local IndexedDB payload when a file is removed via remote tombstone
          void deleteStudyBody(oldFile.id);
        }
      }
      const targetUid = uid ?? currentUidRef.current ?? "guest";
      hubRef.current = merged;
      studyHubStorageAdapter.save(merged, targetUid);
      setHubState((prev) =>
        prev === base ? merged : mergeStudyHubStates(prev, remote, now)
      );
      return merged;
    },
    []
  );

  const resetHubToGuestState = useCallback(() => {
    const clean = studyHubStorageAdapter.load("guest") ?? createInitialStudyHubState(Date.now());
    hubRef.current = clean;
    setHubState(clean);
  }, []);

  useEffect(() => {
    return registerOnSignOutReset(() => {
      resetHubToGuestState();
    });
  }, [registerOnSignOutReset, resetHubToGuestState]);

  const loadMaterialBody = useCallback(
    async (fileId: string): Promise<StudyBodyPayload | null> => {
      const file = hubRef.current.files.find((f) => f.id === fileId);
      if (!file) return null;

      // 1. Inline legacy or fallback body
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

      // 2. IndexedDB cached/stored body
      const fromDb = await getStudyBody(fileId);
      if (fromDb) return fromDb;

      // 3. On-demand cloud fetch (caches into local IndexedDB automatically)
      const activeUid = currentUidRef.current;
      const isOnlineNow =
        typeof navigator === "undefined" || navigator.onLine !== false;
      if (activeUid && isOnlineNow && !file.sampleKey) {
        const fromCloud = await fetchCloudStudyBody(
          activeUid,
          file.id,
          getFileContentHash(file)
        );
        if (fromCloud) return fromCloud;
      }

      // 4. Built-in sample fallback if DB was cleared
      if (file.sampleKey === SAMPLE_STUDY_KEY) {
        const body: StudyBodyPayload = {
          fileId: file.id,
          type: "study",
          pages: SAMPLE_STUDY_MATERIAL_PACK.pages,
          updatedAt: file.updatedAt ?? file.createdAt,
        };
        void putStudyBody(file.id, body);
        return body;
      }
      if (file.sampleKey === SAMPLE_MCQ_KEY) {
        const body: StudyBodyPayload = {
          fileId: file.id,
          type: "mcq",
          questions: SAMPLE_MCQ_PACK.questions,
          updatedAt: file.updatedAt ?? file.createdAt,
        };
        void putStudyBody(file.id, body);
        return body;
      }

      return null;
    },
    []
  );

  // ── Folder CRUD ────────────────────────────────────────────────────────────

  const createFolder = useCallback(
    (name: string, parentId?: string | null): StudyFolder | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const now = Date.now();
      const folder: StudyFolder = {
        id: createId("folder"),
        section: "unified",
        parentId: normalizeParentId(parentId),
        name: trimmed.slice(0, 80),
        createdAt: now,
        updatedAt: now,
      };
      const cur = hubRef.current;
      commitHubState({
        ...cur,
        folders: [...cur.folders, folder],
      });
      return folder;
    },
    [commitHubState]
  );

  const renameFolder = useCallback(
    (folderId: string, newName: string): boolean => {
      const trimmed = newName.trim();
      if (!trimmed) return false;
      const cur = hubRef.current;
      if (!cur.folders.some((f) => f.id === folderId)) return false;
      const now = Date.now();
      commitHubState({
        ...cur,
        folders: cur.folders.map((f) =>
          f.id === folderId
            ? {
                ...f,
                name: trimmed.slice(0, 80),
                isAutoNamed: false, // Manual edit preserves exact name across language changes
                updatedAt: now,
              }
            : f
        ),
      });
      return true;
    },
    [commitHubState]
  );

  const moveFolder = useCallback(
    (folderId: string, targetParentId: string | null): boolean => {
      const cur = hubRef.current;
      if (!cur.folders.some((f) => f.id === folderId)) return false;
      if (!canMoveFolder(cur.folders, folderId, targetParentId)) return false;
      const now = Date.now();
      commitHubState({
        ...cur,
        folders: cur.folders.map((f) =>
          f.id === folderId
            ? { ...f, parentId: normalizeParentId(targetParentId), updatedAt: now }
            : f
        ),
      });
      return true;
    },
    [commitHubState]
  );

  const deleteFolder = useCallback(
    (
      folderId: string,
      mode: "move_to_parent" | "delete_all" = "move_to_parent"
    ) => {
      const cur = hubRef.current;
      const target = cur.folders.find((f) => f.id === folderId);
      if (!target) return;
      const now = Date.now();

      if (mode === "move_to_parent") {
        const parentId = normalizeParentId(target.parentId);
        commitHubState({
          ...cur,
          folders: cur.folders
            .filter((f) => f.id !== folderId)
            .map((f) =>
              normalizeParentId(f.parentId) === folderId
                ? { ...f, parentId, updatedAt: now }
                : f
            ),
          files: cur.files.map((file) =>
            file.folderId === folderId
              ? { ...file, folderId: parentId, updatedAt: now }
              : file
          ),
        });
        return;
      }

      // delete_all: delete folder, all descendants, and files inside them
      const descendants = getFolderDescendantIds(cur.folders, folderId);
      const removedFolderIds = new Set<string>([folderId, ...descendants]);
      const removedFileIds = new Set(
        cur.files
          .filter((file) => file.folderId && removedFolderIds.has(file.folderId))
          .map((f) => f.id)
      );

      for (const fid of removedFileIds) {
        void deleteStudyBody(fid);
      }
      if (currentUidRef.current && removedFileIds.size > 0) {
        void deleteCloudStudyBodies(
          currentUidRef.current,
          Array.from(removedFileIds)
        );
      }

      const nextPlanByDate: Record<string, string[]> = {};
      for (const [dk, ids] of Object.entries(cur.todayPlanByDate ?? {})) {
        nextPlanByDate[dk] = ids.filter((id) => !removedFileIds.has(id));
      }

      commitHubState({
        ...cur,
        folders: cur.folders.filter((f) => !removedFolderIds.has(f.id)),
        files: cur.files.filter((file) => !removedFileIds.has(file.id)),
        todayPlanByDate: nextPlanByDate,
      });
    },
    [commitHubState]
  );

  // ── Material CRUD ──────────────────────────────────────────────────────────

  const finishImport = useCallback(
    (
      pack: McqPackJson | StudyMaterialJson,
      options: StudyImportOptions,
      fileId: string,
      stored: boolean
    ): StudyImportResult | null => {
      const cur = hubRef.current;
      const owner = currentUidRef.current ?? "guest";
      if (owner !== getActiveStorageOwner() || cur.files.some(f => f.id === fileId) ||
          cur.deletedFileIds?.[fileId]) return null;
      const now = Date.now();
      const dk = todayKeyRef.current;
      const contentHash = computeStudyPackFingerprint(pack);
      const alreadyExistedHash = cur.files.some(
        (f) => getFileContentHash(f) === contentHash
      );

      let nextFolders = cur.folders;
      let resolvedFolderId: string | null = null;

      if (options.folderId === "smart-date" && dk) {
        const smart = resolveOrCreateSmartDateDestination(
          cur.folders,
          dk,
          now,
          langRef.current
        );
        nextFolders = smart.folders;
        resolvedFolderId = smart.targetFolderId;
      } else if (options.folderId && options.folderId !== "smart-date") {
        resolvedFolderId = cur.folders.some((f) => f.id === options.folderId)
          ? options.folderId
          : null;
      }

      const shouldAddToToday = Boolean(options.addToToday && dk);

      let newFile: StudyFileRecord;
      if (pack.type === "mcq") {
        newFile = {
          id: fileId,
          type: "mcq",
          folderId: resolvedFolderId,
          title: pack.title,
          ...(pack.subtitle ? { subtitle: pack.subtitle } : {}),
          questions: stored ? [] : pack.questions,
          questionCount: pack.questions.length,
          attempts: {},
          flaggedQuestionIds: [],
          lastQuestionIndex: 0,
          mcqMode: "practice",
          examSubmitted: false,
          contentHash,
          bodyStoredInIdb: stored,
          targetDate: shouldAddToToday ? dk : null,
          createdAt: now,
          updatedAt: now,
          ...(options.sampleKey ? { sampleKey: options.sampleKey } : {}),
        };
      } else {
        newFile = {
          id: fileId,
          type: "study",
          folderId: resolvedFolderId,
          title: pack.title,
          ...(pack.subtitle ? { subtitle: pack.subtitle } : {}),
          pages: stored ? [] : pack.pages,
          pageCount: pack.pages.length,
          completedPageIds: [],
          bookmarkedPageIds: [],
          lastPageIndex: 0,
          contentHash,
          bodyStoredInIdb: stored,
          targetDate: shouldAddToToday ? dk : null,
          createdAt: now,
          updatedAt: now,
          ...(options.sampleKey ? { sampleKey: options.sampleKey } : {}),
        };
      }

      const nextPlanByDate = { ...(cur.todayPlanByDate ?? {}) };
      const nextPlanUpdatedAt = { ...(cur.todayPlanUpdatedAt ?? {}) };
      if (shouldAddToToday && dk) {
        const existingToday = nextPlanByDate[dk] ?? getTodayPlanFileIds(cur, dk);
        nextPlanByDate[dk] = Array.from(new Set([...existingToday, fileId]));
        nextPlanUpdatedAt[dk] = now;
      }

      const next = stampHubChange(cur, {
        ...cur,
        folders: nextFolders,
        files: [newFile, ...cur.files],
        todayPlanByDate: nextPlanByDate,
        todayPlanUpdatedAt: nextPlanUpdatedAt,
      }, now);
      // The single metadata write publishes the file, folders and plan together.
      if (!studyHubStorageAdapter.save(next, owner, false)) return null;
      hubRef.current = next;
      setHubState(next);
      if (currentUidRef.current && !options.sampleKey) {
        void upsertCloudStudyBody(currentUidRef.current, newFile, importBody(pack, fileId, now));
      }

      // Planning reward: ONLY when added to Today's Study, NEVER on raw library storage or samples!
      let planningPointsEarned = 0;
      let streakWeeklyPoints = 0;
      if (shouldAddToToday && !options.sampleKey) {
        const rewardRes = recordStudyPlanningReward({
          type: pack.type,
          eligibleCount:
            pack.type === "study" ? pack.pages.length : pack.questions.length,
          contentHash,
          isSample: false,
        });
        planningPointsEarned = rewardRes.pointsEarned;
        streakWeeklyPoints = rewardRes.streakWeeklyPoints;
      }

      return {
        file: newFile,
        planningPointsEarned,
        streakWeeklyPoints,
        alreadyExistedHash,
      };
    },
    [recordStudyPlanningReward]
  );

  // Keep the synchronous API for bundled samples and existing inline callers.
  const importPack = useCallback(
    (input: McqPackJson | StudyMaterialJson, options: StudyImportOptions) => {
      const pack = validateStudyPack(input);
      if (!pack.ok) throw new Error(getFriendlyValidationError(pack.errorCode, isArRef.current));
      const result = finishImport(pack.data, options, createId(pack.data.type), false);
      if (!result) throw new Error(getFriendlyValidationError("save_failed", isArRef.current));
      return result;
    }, [finishImport]
  );

  const importGeneration = useRef(0);
  useEffect(() => () => { importGeneration.current++; }, [mode, user?.id]);

  const importFilePack = useCallback(async (
    input: McqPackJson | StudyMaterialJson, options: StudyImportOptions
  ) => {
    const pack = validateStudyPack(input);
    if (!pack.ok) return null;
    const fileId = createId(pack.data.type);
    const owner = currentUidRef.current ?? "guest";
    if (owner !== getActiveStorageOwner() || hubRef.current.files.some(f => f.id === fileId)) return null;
    const generation = importGeneration.current;
    const stored = hasIndexedDbSupport();
    // Add only. Never overwrite an existing body, even across owner namespaces.
    // An interruption before publication can leave an unreferenced body, but
    // cannot leave metadata pointing at a partial transaction.
    if (stored && !await putStudyBody(fileId, importBody(pack.data, fileId, Date.now()), "add")) {
      return null;
    }
    const result = generation === importGeneration.current && owner === (currentUidRef.current ?? "guest")
      ? finishImport(pack.data, options, fileId, stored) : null;
    if (!result && stored && isStudyImportUnpublished(owner, fileId)) {
      await deleteStudyBody(fileId);
    }
    return result;
  }, [finishImport]);

  const loadSamplePack = useCallback(
    (kind: "both" | "study" | "mcq" = "both") => {
      const cur = hubRef.current;
      let studyFile: StudyFileRecord | null =
        cur.files.find((f) => f.sampleKey === SAMPLE_STUDY_KEY) ?? null;
      let mcqFile: StudyFileRecord | null =
        cur.files.find((f) => f.sampleKey === SAMPLE_MCQ_KEY) ?? null;

      try {
        if ((kind === "both" || kind === "study") && !studyFile) {
          studyFile = importPack(SAMPLE_STUDY_MATERIAL_PACK, {
            folderId: "smart-date",
            addToToday: false,
            sampleKey: SAMPLE_STUDY_KEY,
          }).file;
        }
        if ((kind === "both" || kind === "mcq") && !mcqFile) {
          mcqFile = importPack(SAMPLE_MCQ_PACK, {
            folderId: "smart-date",
            addToToday: false,
            sampleKey: SAMPLE_MCQ_KEY,
          }).file;
        }
      } catch {
        pushToast({ tone: "info", title: getFriendlyValidationError("save_failed", isArRef.current) });
        return { mcqFile, studyFile };
      }

      pushToast({
        tone: "info",
        title: isArRef.current
          ? "تمت إضافة حزمة التجربة"
          : "Sample pack added",
        description: isArRef.current
          ? "مواد تجريبية للاستعراض فقط (بدون نقاط تركيز)."
          : "Preview materials added to your library (0 Focus Points).",
      });

      return { mcqFile, studyFile };
    },
    [importPack, pushToast]
  );

  const renameFile = useCallback(
    (fileId: string, newTitle: string): boolean => {
      const trimmed = newTitle.trim();
      if (!trimmed) return false;
      const cur = hubRef.current;
      if (!cur.files.some((f) => f.id === fileId)) return false;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId ? { ...f, title: trimmed.slice(0, 120), updatedAt: now } : f
        ),
      });
      return true;
    },
    [commitHubState]
  );

  const moveFile = useCallback(
    (fileId: string, targetFolderId: string | null): boolean => {
      const cur = hubRef.current;
      if (!cur.files.some((f) => f.id === fileId)) return false;
      const cleanTarget = normalizeParentId(targetFolderId);
      if (cleanTarget && !cur.folders.some((f) => f.id === cleanTarget)) {
        return false;
      }
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId ? { ...f, folderId: cleanTarget, updatedAt: now } : f
        ),
      });
      return true;
    },
    [commitHubState]
  );

  const deleteFile = useCallback(
    (fileId: string) => {
      const cur = hubRef.current;
      void deleteStudyBody(fileId);
      if (currentUidRef.current) {
        void deleteCloudStudyBodies(currentUidRef.current, [fileId]);
      }
      const nextPlanByDate: Record<string, string[]> = {};
      for (const [dk, ids] of Object.entries(cur.todayPlanByDate ?? {})) {
        nextPlanByDate[dk] = ids.filter((id) => id !== fileId);
      }
      commitHubState({
        ...cur,
        files: cur.files.filter((f) => f.id !== fileId),
        todayPlanByDate: nextPlanByDate,
      });
    },
    [commitHubState]
  );

  const resetFileProgress = useCallback(
    (fileId: string) => {
      const cur = hubRef.current;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((file): StudyFileRecord => {
          if (file.id !== fileId) return file;
          if (file.type === "mcq") {
            return {
              ...file,
              attempts: {},
              lastQuestionIndex: 0,
              examSubmitted: false,
              progressResetAt: now,
              updatedAt: now,
              // completedOnce stays intact so reward idempotency is preserved!
            };
          }
          return {
            ...file,
            completedPageIds: [],
            lastPageIndex: 0,
            progressResetAt: now,
            updatedAt: now,
          };
        }),
      });
    },
    [commitHubState]
  );

  const exportFileJson = useCallback(
    async (fileId: string): Promise<string | null> => {
      const file = hubRef.current.files.find((f) => f.id === fileId);
      if (!file) return null;
      const body = await loadMaterialBody(fileId);
      if (!body) return null;
      if (file.type === "study") {
        const out: StudyMaterialJson = {
          type: "study",
          title: file.title,
          ...(file.subtitle ? { subtitle: file.subtitle } : {}),
          pages: body.pages ?? [],
        };
        return JSON.stringify(out, null, 2);
      }
      const out: McqPackJson = {
        type: "mcq",
        title: file.title,
        ...(file.subtitle ? { subtitle: file.subtitle } : {}),
        questions: body.questions ?? [],
      };
      return JSON.stringify(out, null, 2);
    },
    [loadMaterialBody]
  );

  const markMaterialOpened = useCallback(
    (fileId: string) => {
      const cur = hubRef.current;
      const now = Date.now();
      const target = cur.files.find((f) => f.id === fileId);
      if (!target) return;
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId ? { ...f, lastOpenedAt: now, updatedAt: now } : f
        ),
      });
    },
    [commitHubState]
  );

  // ── Today's Study Smart Collection & Rollover ──────────────────────────────

  const addToTodayStudy = useCallback(
    (fileId: string, opts?: { isRecoveryRestore?: boolean }) => {
      const cur = hubRef.current;
      const dk = todayKeyRef.current;
      const file = cur.files.find((f) => f.id === fileId);
      if (!dk || !file) {
        return { added: false, planningPointsEarned: 0, streakWeeklyPoints: 0 };
      }
      const currentPlan = getTodayPlanFileIds(cur, dk);
      if (currentPlan.includes(fileId)) {
        return { added: false, planningPointsEarned: 0, streakWeeklyPoints: 0 };
      }

      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId ? { ...f, targetDate: dk, updatedAt: now } : f
        ),
        todayPlanByDate: {
          ...(cur.todayPlanByDate ?? {}),
          [dk]: [...currentPlan, fileId],
        },
        todayPlanUpdatedAt: {
          ...(cur.todayPlanUpdatedAt ?? {}),
          [dk]: now,
        },
      });

      const contentHash = getFileContentHash(file);
      const rewardRes = recordStudyPlanningReward({
        type: file.type,
        eligibleCount: getFileTotalCount(file),
        contentHash,
        isSample: Boolean(file.sampleKey),
        isRecoveryRestore: Boolean(opts?.isRecoveryRestore),
      });

      return {
        added: true,
        planningPointsEarned: rewardRes.pointsEarned,
        streakWeeklyPoints: rewardRes.streakWeeklyPoints,
      };
    },
    [commitHubState, recordStudyPlanningReward]
  );

  const removeFromTodayStudy = useCallback(
    (fileId: string) => {
      const cur = hubRef.current;
      const dk = todayKeyRef.current;
      if (!dk) return;
      const currentPlan = getTodayPlanFileIds(cur, dk);
      const nextPlan = currentPlan.filter((id) => id !== fileId);
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.targetDate === dk
            ? { ...f, targetDate: null, updatedAt: now }
            : f
        ),
        todayPlanByDate: {
          ...(cur.todayPlanByDate ?? {}),
          [dk]: nextPlan,
        },
        todayPlanUpdatedAt: {
          ...(cur.todayPlanUpdatedAt ?? {}),
          [dk]: now,
        },
      });
    },
    [commitHubState]
  );

  const restoreYesterdayMaterials = useCallback(
    (fileIds: string[]) => {
      const cur = hubRef.current;
      const dk = todayKeyRef.current;
      if (!dk || fileIds.length === 0) return;
      const validSet = new Set(cur.files.map((f) => f.id));
      const existing = getTodayPlanFileIds(cur, dk);
      const merged = Array.from(
        new Set([...existing, ...fileIds.filter((id) => validSet.has(id))])
      );
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          fileIds.includes(f.id) ? { ...f, targetDate: dk, updatedAt: now } : f
        ),
        todayPlanByDate: {
          ...(cur.todayPlanByDate ?? {}),
          [dk]: merged,
        },
        todayPlanUpdatedAt: {
          ...(cur.todayPlanUpdatedAt ?? {}),
          [dk]: now,
        },
        dismissedRecoveryForDate: dk,
      });
      // Recovery restores reference the same original material and grant ZERO duplicate Planning FP!
    },
    [commitHubState]
  );

  const dismissYesterdayRecovery = useCallback(() => {
    const dk = todayKeyRef.current;
    if (!dk) return;
    commitHubState({
      ...hubRef.current,
      dismissedRecoveryForDate: dk,
    });
  }, [commitHubState]);

  const toggleFileTodayTarget = useCallback(
    (fileId: string) => {
      const dk = todayKeyRef.current;
      if (!dk) return;
      const plan = getTodayPlanFileIds(hubRef.current, dk);
      if (plan.includes(fileId)) {
        removeFromTodayStudy(fileId);
      } else {
        addToTodayStudy(fileId);
      }
    },
    [addToTodayStudy, removeFromTodayStudy]
  );

  // ── Study Reader Progress ──────────────────────────────────────────────────

  const updateStudyReaderPosition = useCallback(
    (fileId: string, pageIndex: number) => {
      const cur = hubRef.current;
      const target = cur.files.find((f) => f.id === fileId && f.type === "study");
      if (!target || target.type !== "study") return;
      const total = getFileTotalCount(target);
      const safeIdx = Math.max(0, Math.min(Math.max(0, total - 1), pageIndex));
      if (target.lastPageIndex === safeIdx) return;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "study"
            ? { ...f, lastPageIndex: safeIdx, lastOpenedAt: now, updatedAt: now }
            : f
        ),
      });
    },
    [commitHubState]
  );

  const toggleStudyPageBookmark = useCallback(
    (fileId: string, pageId: string) => {
      const cur = hubRef.current;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) => {
          if (f.id !== fileId || f.type !== "study") return f;
          const prev = new Set(f.bookmarkedPageIds ?? []);
          if (prev.has(pageId)) prev.delete(pageId);
          else prev.add(pageId);
          return { ...f, bookmarkedPageIds: Array.from(prev), updatedAt: now };
        }),
      });
    },
    [commitHubState]
  );

  const markStudyPageCompleted = useCallback(
    (
      fileId: string,
      pageId: string,
      page?: StudyPage
    ): StudyPageCompletionResult => {
      const cur = hubRef.current;
      const target = cur.files.find(
        (f): f is StudyMaterialFileRecord => f.id === fileId && f.type === "study"
      );
      if (!target) {
        return {
          newlyEarnedCompletionFp: 0,
          newlyEarnedEffortFp: 0,
          streakWeeklyPoints: 0,
          justCompletedMaterial: false,
        };
      }

      if (target.completedPageIds.includes(pageId)) {
        return {
          newlyEarnedCompletionFp: 0,
          newlyEarnedEffortFp: 0,
          streakWeeklyPoints: 0,
          justCompletedMaterial: false,
        };
      }

      const guardKey = `sp:${fileId}:${pageId}`;
      if (inFlightRewardKeysRef.current.has(guardKey)) {
        return {
          newlyEarnedCompletionFp: 0,
          newlyEarnedEffortFp: 0,
          streakWeeklyPoints: 0,
          justCompletedMaterial: false,
        };
      }
      inFlightRewardKeysRef.current.add(guardKey);

      const now = Date.now();
      const totalPages = getFileTotalCount(target);
      const nextCompleted = [...target.completedPageIds, pageId];
      const justCompletedMaterial = totalPages > 0 && nextCompleted.length >= totalPages;

      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "study"
            ? {
                ...f,
                completedPageIds: nextCompleted,
                lastOpenedAt: now,
                updatedAt: now,
                ...(justCompletedMaterial
                  ? { completedOnce: true, completedAt: f.completedAt ?? now }
                  : {}),
              }
            : f
        ),
      });

      const isSample = Boolean(target.sampleKey);
      const cachedBody = getCachedStudyBodySync(fileId);
      const resolvedPage =
        page ??
        target.pages.find((p) => p.id === pageId) ??
        cachedBody?.pages?.find((p) => p.id === pageId);

      const unitHash = resolvedPage
        ? computeStudyPageUnitHash(resolvedPage)
        : `sp_id_${getFileContentHash(target)}_${pageId}`;

      const effortRes = recordStudyEffortProgress({
        type: "study",
        unitHashes: [unitHash],
        isSample,
      });

      let completionPoints = 0;
      let streakPoints = effortRes.streakWeeklyPoints;
      if (justCompletedMaterial) {
        const compRes = recordStudyCompletionReward({
          type: "study",
          eligibleCount: totalPages,
          contentHash: getFileContentHash(target),
          isSample,
        });
        completionPoints = compRes.pointsEarned;
        streakPoints += compRes.streakWeeklyPoints;
      }

      window.setTimeout(() => inFlightRewardKeysRef.current.delete(guardKey), 250);

      return {
        newlyEarnedCompletionFp: completionPoints,
        newlyEarnedEffortFp: effortRes.pointsEarned,
        streakWeeklyPoints: streakPoints,
        justCompletedMaterial,
      };
    },
    [commitHubState, recordStudyCompletionReward, recordStudyEffortProgress]
  );

  // ── MCQ Runner Progress ────────────────────────────────────────────────────

  const recordMcqAnswer = useCallback(
    (
      fileId: string,
      questionId: string,
      selectedIndex: number,
      question?: McqQuestion,
      opts?: { deferReward?: boolean }
    ): McqAnswerResult => {
      const cur = hubRef.current;
      const target = cur.files.find(
        (f): f is McqFileRecord => f.id === fileId && f.type === "mcq"
      );
      if (!target) {
        return {
          newlyEarnedCompletionFp: 0,
          newlyEarnedEffortFp: 0,
          streakWeeklyPoints: 0,
          justCompletedMaterial: false,
        };
      }

      const wasAlreadyAnswered =
        Object.prototype.hasOwnProperty.call(target.attempts, questionId);
      const nextAttempts = { ...target.attempts, [questionId]: selectedIndex };
      const totalQ = getFileTotalCount(target);
      const justCompletedMaterial =
        !opts?.deferReward &&
        totalQ > 0 &&
        Object.keys(nextAttempts).length >= totalQ &&
        Object.keys(target.attempts).length < totalQ;

      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "mcq"
            ? {
                ...f,
                attempts: nextAttempts,
                lastOpenedAt: now,
                updatedAt: now,
                ...(justCompletedMaterial
                  ? { completedOnce: true, completedAt: f.completedAt ?? now }
                  : {}),
              }
            : f
        ),
      });

      if (opts?.deferReward) {
        return {
          newlyEarnedCompletionFp: 0,
          newlyEarnedEffortFp: 0,
          streakWeeklyPoints: 0,
          justCompletedMaterial: false,
        };
      }

      const isSample = Boolean(target.sampleKey);
      let effortPoints = 0;
      let streakPoints = 0;

      if (!wasAlreadyAnswered) {
        const cachedBody = getCachedStudyBodySync(fileId);
        const resolvedQ =
          question ??
          target.questions.find((q) => q.id === questionId) ??
          cachedBody?.questions?.find((q) => q.id === questionId);
        const unitHash = resolvedQ
          ? computeMcqQuestionUnitHash(resolvedQ)
          : `mq_id_${getFileContentHash(target)}_${questionId}`;
        const effortRes = recordStudyEffortProgress({
          type: "mcq",
          unitHashes: [unitHash],
          isSample,
        });
        effortPoints = effortRes.pointsEarned;
        streakPoints += effortRes.streakWeeklyPoints;
      }

      let completionPoints = 0;
      if (justCompletedMaterial) {
        const compRes = recordStudyCompletionReward({
          type: "mcq",
          eligibleCount: totalQ,
          contentHash: getFileContentHash(target),
          isSample,
        });
        completionPoints = compRes.pointsEarned;
        streakPoints += compRes.streakWeeklyPoints;
      }

      return {
        newlyEarnedCompletionFp: completionPoints,
        newlyEarnedEffortFp: effortPoints,
        streakWeeklyPoints: streakPoints,
        justCompletedMaterial,
      };
    },
    [commitHubState, recordStudyCompletionReward, recordStudyEffortProgress]
  );

  const submitMcqExam = useCallback(
    (fileId: string, questions?: McqQuestion[]): McqAnswerResult => {
      const cur = hubRef.current;
      const target = cur.files.find(
        (f): f is McqFileRecord => f.id === fileId && f.type === "mcq"
      );
      if (!target) {
        return {
          newlyEarnedCompletionFp: 0,
          newlyEarnedEffortFp: 0,
          streakWeeklyPoints: 0,
          justCompletedMaterial: false,
        };
      }

      const now = Date.now();
      const totalQ = getFileTotalCount(target);
      const answeredIds = Object.keys(target.attempts ?? {});
      const allAnswered = totalQ > 0 && answeredIds.length >= totalQ;
      const justCompletedMaterial = allAnswered && !target.examSubmitted;

      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "mcq"
            ? {
                ...f,
                examSubmitted: true,
                lastOpenedAt: now,
                updatedAt: now,
                ...(allAnswered
                  ? { completedOnce: true, completedAt: f.completedAt ?? now }
                  : {}),
              }
            : f
        ),
      });

      const isSample = Boolean(target.sampleKey);
      const cachedBody = getCachedStudyBodySync(fileId);
      const qList = questions ?? (target.questions.length > 0 ? target.questions : cachedBody?.questions ?? []);
      const qMap = new Map(qList.map((q) => [q.id, q]));

      const unitHashes = answeredIds.map((qId) => {
        const q = qMap.get(qId);
        return q
          ? computeMcqQuestionUnitHash(q)
          : `mq_id_${getFileContentHash(target)}_${qId}`;
      });

      const effortRes = recordStudyEffortProgress({
        type: "mcq",
        unitHashes,
        isSample,
      });

      let completionPoints = 0;
      let streakPoints = effortRes.streakWeeklyPoints;
      if (allAnswered) {
        const compRes = recordStudyCompletionReward({
          type: "mcq",
          eligibleCount: totalQ,
          contentHash: getFileContentHash(target),
          isSample,
        });
        completionPoints = compRes.pointsEarned;
        streakPoints += compRes.streakWeeklyPoints;
      }

      return {
        newlyEarnedCompletionFp: completionPoints,
        newlyEarnedEffortFp: effortRes.pointsEarned,
        streakWeeklyPoints: streakPoints,
        justCompletedMaterial,
      };
    },
    [commitHubState, recordStudyCompletionReward, recordStudyEffortProgress]
  );

  const toggleMcqFlag = useCallback(
    (fileId: string, questionId: string) => {
      const cur = hubRef.current;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) => {
          if (f.id !== fileId || f.type !== "mcq") return f;
          const prev = new Set(f.flaggedQuestionIds ?? []);
          if (prev.has(questionId)) prev.delete(questionId);
          else prev.add(questionId);
          return { ...f, flaggedQuestionIds: Array.from(prev), updatedAt: now };
        }),
      });
    },
    [commitHubState]
  );

  const setMcqSessionMode = useCallback(
    (fileId: string, mode: McqSessionMode) => {
      const cur = hubRef.current;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "mcq"
            ? {
                ...f,
                mcqMode: mode,
                examSubmitted: mode === "practice" ? false : f.examSubmitted,
                updatedAt: now,
              }
            : f
        ),
      });
    },
    [commitHubState]
  );

  const updateMcqLastIndex = useCallback(
    (fileId: string, index: number) => {
      const cur = hubRef.current;
      const target = cur.files.find((f) => f.id === fileId && f.type === "mcq");
      if (!target || target.type !== "mcq") return;
      const safeIdx = Math.max(0, Math.min(Math.max(0, getFileTotalCount(target) - 1), index));
      if (target.lastQuestionIndex === safeIdx) return;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "mcq"
            ? { ...f, lastQuestionIndex: safeIdx, lastOpenedAt: now, updatedAt: now }
            : f
        ),
      });
    },
    [commitHubState]
  );

  const setMcqShuffledOrder = useCallback(
    (fileId: string, order: string[] | undefined) => {
      const cur = hubRef.current;
      const now = Date.now();
      commitHubState({
        ...cur,
        files: cur.files.map((f) =>
          f.id === fileId && f.type === "mcq"
            ? { ...f, shuffledOrder: order, updatedAt: now }
            : f
        ),
      });
    },
    [commitHubState]
  );

  const todayFileIds = useMemo(
    () => getTodayPlanFileIds(hubState, todayKey),
    [hubState, todayKey]
  );

  const todayFiles = useMemo(() => {
    if (todayFileIds.length === 0) return [];
    const map = new Map(hubState.files.map((f) => [f.id, f]));
    return todayFileIds
      .map((id) => map.get(id))
      .filter((f): f is StudyFileRecord => Boolean(f));
  }, [hubState.files, todayFileIds]);

  const yesterdayUnfinished = useMemo(
    () => getYesterdayUnfinishedMaterials(hubState, todayKey),
    [hubState, todayKey]
  );

  const syncStudyLibraryNow = useCallback(async (): Promise<StudyBodiesSyncResult> => {
    const uid = currentUidRef.current;
    if (!uid) {
      return { uploaded: 0, downloaded: 0, missing: 0, skipped: true };
    }
    return syncStudyBodiesWithCloud(uid, hubRef.current.files);
  }, []);

  const value = useMemo<StudyHubContextValue>(
    () => ({
      hubState,
      isHubHydrated,
      todayFileIds,
      todayFiles,
      yesterdayUnfinished,
      hydrateHubFromCloud,
      applyMergedHub,
      resetHubToGuestState,
      createFolder,
      renameFolder,
      moveFolder,
      deleteFolder,
      importPack,
      importFilePack,
      loadSamplePack,
      renameFile,
      moveFile,
      deleteFile,
      resetFileProgress,
      exportFileJson,
      loadMaterialBody,
      syncStudyLibraryNow,
      markMaterialOpened,
      addToTodayStudy,
      removeFromTodayStudy,
      restoreYesterdayMaterials,
      dismissYesterdayRecovery,
      updateStudyReaderPosition,
      toggleStudyPageBookmark,
      markStudyPageCompleted,
      recordMcqAnswer,
      submitMcqExam,
      toggleMcqFlag,
      setMcqSessionMode,
      updateMcqLastIndex,
      setMcqShuffledOrder,
      toggleFileTodayTarget,
    }),
    [
      hubState,
      isHubHydrated,
      todayFileIds,
      todayFiles,
      yesterdayUnfinished,
      hydrateHubFromCloud,
      applyMergedHub,
      resetHubToGuestState,
      createFolder,
      renameFolder,
      moveFolder,
      deleteFolder,
      importPack,
      importFilePack,
      loadSamplePack,
      renameFile,
      moveFile,
      deleteFile,
      resetFileProgress,
      exportFileJson,
      loadMaterialBody,
      syncStudyLibraryNow,
      markMaterialOpened,
      addToTodayStudy,
      removeFromTodayStudy,
      restoreYesterdayMaterials,
      dismissYesterdayRecovery,
      updateStudyReaderPosition,
      toggleStudyPageBookmark,
      markStudyPageCompleted,
      recordMcqAnswer,
      submitMcqExam,
      toggleMcqFlag,
      setMcqSessionMode,
      updateMcqLastIndex,
      setMcqShuffledOrder,
      toggleFileTodayTarget,
    ]
  );

  return (
    <StudyHubContext.Provider value={value}>
      {children}
    </StudyHubContext.Provider>
  );
}

export function useStudyHub(): StudyHubContextValue {
  const ctx = useContext(StudyHubContext);
  if (!ctx) {
    throw new Error("useStudyHub must be used inside a StudyHubProvider");
  }
  return ctx;
}
