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
import { createId } from "@/lib/rpg-engine";
import {
  createInitialStudyHubState,
  loadOrCreateStudyHubState,
  studyHubStorageAdapter,
} from "@/lib/storage";
import {
  SAMPLE_MCQ_KEY,
  SAMPLE_MCQ_PACK,
  SAMPLE_STUDY_KEY,
  SAMPLE_STUDY_MATERIAL_PACK,
} from "@/lib/study-samples";
import {
  calculateTodayStudyProgress,
  parseAndValidateStudyJson,
} from "@/lib/study-validation";
import { mergeStudyHubStates, stampHubChange } from "@/lib/sync-merge";
import { useGameStore } from "@/store/useGameStore";
import type {
  McqFileRecord,
  StudyFileRecord,
  StudyFolder,
  StudyHubState,
  StudyMaterialFileRecord,
  StudySection,
  TodayStudyProgress,
} from "@/types/study";

interface StudyHubContextValue {
  hubState: StudyHubState;
  isHubHydrated: boolean;
  todayProgress: TodayStudyProgress;
  earnedTodayStars: number;
  hydrateHubFromCloud: (cloudHub: StudyHubState) => void;
  applyMergedHub: (remote: StudyHubState) => StudyHubState;
  createFolder: (section: StudySection, name: string) => StudyFolder | null;
  renameFolder: (folderId: string, name: string) => void;
  deleteFolder: (folderId: string) => void;
  importStudyJson: (
    rawText: string,
    folderId: string,
    setAsTodayTarget: boolean
  ) => { ok: true; file: StudyFileRecord } | { ok: false; errors: string[] };
  deleteFile: (fileId: string) => void;
  toggleFileTodayTarget: (fileId: string) => void;
  answerMcqQuestion: (
    fileId: string,
    questionId: string,
    optionIndex: number
  ) => void;
  resetMcqAttempts: (fileId: string) => void;
  toggleStudyPageFinished: (fileId: string, pageId: string) => void;
  loadSamplePack: () => void;
}

const StudyHubContext = createContext<StudyHubContextValue | null>(null);

export function StudyHubProvider({ children }: { children: ReactNode }) {
  const { todayKey, todayLog, effectiveNow, pushToast, recordStudyHubPointsEvent } = useGameStore();

  const [hubState, setHubState] = useState<StudyHubState>(() =>
    createInitialStudyHubState(0)
  );
  const [isHubHydrated, setIsHubHydrated] = useState(false);

  const hubRef = useRef<StudyHubState>(hubState);
  const todayKeyRef = useRef<string>(todayKey);
  const effectiveNowRef = useRef<number>(effectiveNow);

  useEffect(() => {
    hubRef.current = hubState;
  }, [hubState]);

  useEffect(() => {
    todayKeyRef.current = todayKey;
  }, [todayKey]);

  useEffect(() => {
    effectiveNowRef.current = effectiveNow;
  }, [effectiveNow]);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    queueMicrotask(() => {
      const loaded = loadOrCreateStudyHubState(Date.now());
      hubRef.current = loaded;
      setHubState(loaded);
      setIsHubHydrated(true);
    });
  }, []);

  // Persist changes to localStorage after hydration
  useEffect(() => {
    if (!isHubHydrated) return;
    studyHubStorageAdapter.save(hubState);
  }, [hubState, isHubHydrated]);

  const commitHubState = useCallback((next: StudyHubState) => {
    const stamped = stampHubChange(hubRef.current, next, Date.now());
    hubRef.current = stamped;
    setHubState(stamped);
  }, []);

  const hydrateHubFromCloud = useCallback((cloudHub: StudyHubState) => {
    hubRef.current = cloudHub;
    studyHubStorageAdapter.save(cloudHub);
    setHubState(cloudHub);
  }, []);

  const applyMergedHub = useCallback((remote: StudyHubState): StudyHubState => {
    const now = Date.now();
    const base = hubRef.current;
    const merged = mergeStudyHubStates(base, remote, now);
    hubRef.current = merged;
    studyHubStorageAdapter.save(merged);
    setHubState((prev) =>
      prev === base ? merged : mergeStudyHubStates(prev, remote, now)
    );
    return merged;
  }, []);

  const createFolder = useCallback(
    (section: StudySection, name: string): StudyFolder | null => {
      const trimmed = name.trim().slice(0, 40);
      if (!trimmed) return null;
      const folder: StudyFolder = {
        id: createId("folder"),
        section,
        name: trimmed,
        createdAt: effectiveNowRef.current || Date.now(),
      };
      const next: StudyHubState = {
        ...hubRef.current,
        folders: [...hubRef.current.folders, folder],
      };
      commitHubState(next);
      pushToast({
        title: `Folder "${trimmed}" created`,
        description:
          section === "mcq"
            ? "Added to MCQs Hub."
            : "Added to Study Material Hub.",
        tone: "info",
      });
      return folder;
    },
    [commitHubState, pushToast]
  );

  const renameFolder = useCallback(
    (folderId: string, name: string) => {
      const trimmed = name.trim().slice(0, 40);
      if (!trimmed) return;
      const next: StudyHubState = {
        ...hubRef.current,
        folders: hubRef.current.folders.map((folder) =>
          folder.id === folderId ? { ...folder, name: trimmed } : folder
        ),
      };
      commitHubState(next);
    },
    [commitHubState]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      const target = hubRef.current.folders.find((f) => f.id === folderId);
      const next: StudyHubState = {
        ...hubRef.current,
        folders: hubRef.current.folders.filter((f) => f.id !== folderId),
        files: hubRef.current.files.filter((file) => file.folderId !== folderId),
      };
      commitHubState(next);
      if (target) {
        pushToast({
          title: `Deleted folder "${target.name}"`,
          description: "Already-earned daily stars remain intact.",
          tone: "info",
        });
      }
    },
    [commitHubState, pushToast]
  );

  const importStudyJson = useCallback(
    (
      rawText: string,
      folderId: string,
      setAsTodayTarget: boolean
    ): { ok: true; file: StudyFileRecord } | { ok: false; errors: string[] } => {
      const parsed = parseAndValidateStudyJson(rawText);
      if (!parsed.ok) {
        return { ok: false, errors: parsed.errors };
      }

      const targetSection: StudySection = parsed.data.type;
      const current = hubRef.current;
      let resolvedFolderId = folderId;
      let nextFolders = current.folders;

      const folderMatch = current.folders.find(
        (f) => f.id === folderId && f.section === targetSection
      );
      if (!folderMatch) {
        const fallback = current.folders.find(
          (f) => f.section === targetSection
        );
        if (fallback) {
          resolvedFolderId = fallback.id;
        } else {
          const autoFolder: StudyFolder = {
            id: createId("folder"),
            section: targetSection,
            name: "Part 1",
            createdAt: effectiveNowRef.current || Date.now(),
          };
          nextFolders = [...current.folders, autoFolder];
          resolvedFolderId = autoFolder.id;
        }
      }

      const nowTs = effectiveNowRef.current || Date.now();
      const targetDate = setAsTodayTarget ? todayKeyRef.current || null : null;

      let createdFile: StudyFileRecord;
      if (parsed.data.type === "mcq") {
        const mcqRecord: McqFileRecord = {
          id: createId("mcq"),
          type: "mcq",
          folderId: resolvedFolderId,
          title: parsed.data.title,
          ...(parsed.data.subtitle ? { subtitle: parsed.data.subtitle } : {}),
          questions: parsed.data.questions,
          attempts: {},
          targetDate,
          createdAt: nowTs,
        };
        createdFile = mcqRecord;
      } else {
        const studyRecord: StudyMaterialFileRecord = {
          id: createId("study"),
          type: "study",
          folderId: resolvedFolderId,
          title: parsed.data.title,
          ...(parsed.data.subtitle ? { subtitle: parsed.data.subtitle } : {}),
          pages: parsed.data.pages,
          completedPageIds: [],
          targetDate,
          createdAt: nowTs,
        };
        createdFile = studyRecord;
      }

      const next: StudyHubState = {
        ...current,
        folders: nextFolders,
        files: [createdFile, ...current.files],
      };
      commitHubState(next);
      recordStudyHubPointsEvent(
        createdFile.type === "mcq" ? "upload_mcq" : "upload_study",
        createdFile.id
      );

      pushToast({
        title: `Imported "${createdFile.title}"`,
        description:
          createdFile.type === "mcq"
            ? `${createdFile.questions.length} MCQs • ${
                targetDate ? "Added to Today's Target" : "Archived in folder"
              }`
            : `${createdFile.pages.length} Pages • ${
                targetDate ? "Added to Today's Target" : "Archived in folder"
              }`,
        tone: "info",
      });

      return { ok: true, file: createdFile };
    },
    [commitHubState, pushToast, recordStudyHubPointsEvent]
  );

  const deleteFile = useCallback(
    (fileId: string) => {
      const target = hubRef.current.files.find((f) => f.id === fileId);
      const nextFiles = hubRef.current.files.filter((f) => f.id !== fileId);
      commitHubState({
        ...hubRef.current,
        files: nextFiles,
      });
      if (target) {
        pushToast({
          title: `Removed "${target.title}"`,
          description: "Already-earned daily stars are preserved.",
          tone: "info",
        });
      }
    },
    [commitHubState, pushToast]
  );

  const toggleFileTodayTarget = useCallback(
    (fileId: string) => {
      const key = todayKeyRef.current;
      if (!key) return;
      let becameToday = false;
      let title = "";
      const nextFiles = hubRef.current.files.map((file) => {
        if (file.id !== fileId) return file;
        title = file.title;
        becameToday = file.targetDate !== key;
        return {
          ...file,
          targetDate: becameToday ? key : null,
        };
      });
      commitHubState({
        ...hubRef.current,
        files: nextFiles,
      });
      if (title) {
        pushToast({
          title: becameToday
            ? "Added to Today's Target"
            : "Moved out of Today's Target",
          description: title,
          tone: "info",
        });
      }
    },
    [commitHubState, pushToast]
  );

  const answerMcqQuestion = useCallback(
    (fileId: string, questionId: string, optionIndex: number) => {
      let changed = false;
      let completedFileId: string | null = null;
      const nextFiles = hubRef.current.files.map((file) => {
        if (file.id !== fileId || file.type !== "mcq") return file;
        if (file.attempts[questionId] !== undefined) return file;
        const question = file.questions.find((q) => q.id === questionId);
        if (
          !question ||
          optionIndex < 0 ||
          optionIndex >= question.options.length
        ) {
          return file;
        }
        changed = true;
        const nextAttempts = {
          ...file.attempts,
          [questionId]: optionIndex,
        };
        if (
          file.questions.length > 0 &&
          Object.keys(file.attempts).length < file.questions.length &&
          Object.keys(nextAttempts).length >= file.questions.length
        ) {
          completedFileId = file.id;
        }
        return {
          ...file,
          attempts: nextAttempts,
        };
      });

      if (!changed) return;
      commitHubState({
        ...hubRef.current,
        files: nextFiles,
      });
      if (completedFileId) {
        recordStudyHubPointsEvent("complete_mcq", completedFileId);
      }
    },
    [commitHubState, recordStudyHubPointsEvent]
  );

  const resetMcqAttempts = useCallback(
    (fileId: string) => {
      const now = Date.now();
      let title = "";
      const nextFiles = hubRef.current.files.map((file) => {
        if (file.id !== fileId || file.type !== "mcq") return file;
        title = file.title;
        return {
          ...file,
          attempts: {},
          progressResetAt: now,
        };
      });
      commitHubState({
        ...hubRef.current,
        files: nextFiles,
      });
      if (title) {
        pushToast({
          title: "MCQ Attempts Reset",
          description: `"${title}" is ready to retry. Daily stars remain intact.`,
          tone: "info",
        });
      }
    },
    [commitHubState, pushToast]
  );

  const toggleStudyPageFinished = useCallback(
    (fileId: string, pageId: string) => {
      const now = Date.now();
      let markedFinished = false;
      let completedFileId: string | null = null;
      let pageLabel = "";
      const nextFiles = hubRef.current.files.map((file) => {
        if (file.id !== fileId || file.type !== "study") return file;
        const page = file.pages.find((p) => p.id === pageId);
        if (!page) return file;
        pageLabel = `Page ${page.pageNumber}: ${page.heading}`;
        const exists = file.completedPageIds.includes(pageId);
        markedFinished = !exists;
        const nextIds = exists
          ? file.completedPageIds.filter((id) => id !== pageId)
          : [...file.completedPageIds, pageId];
        if (
          !exists &&
          file.pages.length > 0 &&
          file.completedPageIds.length < file.pages.length &&
          nextIds.length >= file.pages.length
        ) {
          completedFileId = file.id;
        }
        return {
          ...file,
          completedPageIds: nextIds,
          ...(exists ? { progressResetAt: now } : {}),
        };
      });

      if (!pageLabel) return;
      commitHubState({
        ...hubRef.current,
        files: nextFiles,
      });

      if (completedFileId) {
        recordStudyHubPointsEvent("complete_study", completedFileId);
      }

      if (markedFinished) {
        pushToast(
          {
            title: "Page Marked Finished",
            description: pageLabel,
            tone: "info",
          },
          2800
        );
      }
    },
    [commitHubState, pushToast, recordStudyHubPointsEvent]
  );

  const loadSamplePack = useCallback(() => {
    const current = hubRef.current;
    const nowTs = effectiveNowRef.current || Date.now();
    const targetKey = todayKeyRef.current || null;

    let nextFolders = [...current.folders];

    let mcqPart1 = nextFolders.find(
      (f) => f.section === "mcq" && f.name.toLowerCase() === "part 1"
    );
    if (!mcqPart1) {
      mcqPart1 = {
        id: "folder-mcq-part-1",
        section: "mcq",
        name: "Part 1",
        createdAt: nowTs,
      };
      nextFolders = [...nextFolders, mcqPart1];
    }

    let studyPart1 = nextFolders.find(
      (f) => f.section === "study" && f.name.toLowerCase() === "part 1"
    );
    if (!studyPart1) {
      studyPart1 = {
        id: "folder-study-part-1",
        section: "study",
        name: "Part 1",
        createdAt: nowTs,
      };
      nextFolders = [...nextFolders, studyPart1];
    }

    let nextFiles = [...current.files];
    let addedCount = 0;

    const existingSampleMcq = nextFiles.find(
      (f) => f.sampleKey === SAMPLE_MCQ_KEY
    );
    if (existingSampleMcq) {
      nextFiles = nextFiles.map((f) =>
        f.id === existingSampleMcq.id
          ? { ...f, folderId: mcqPart1.id, targetDate: targetKey }
          : f
      );
    } else {
      const sampleMcq: McqFileRecord = {
        id: createId("mcq"),
        type: "mcq",
        folderId: mcqPart1.id,
        title: SAMPLE_MCQ_PACK.title,
        subtitle: SAMPLE_MCQ_PACK.subtitle,
        questions: SAMPLE_MCQ_PACK.questions,
        attempts: {},
        targetDate: targetKey,
        createdAt: nowTs,
        sampleKey: SAMPLE_MCQ_KEY,
      };
      nextFiles = [sampleMcq, ...nextFiles];
      addedCount += 1;
    }

    const existingSampleStudy = nextFiles.find(
      (f) => f.sampleKey === SAMPLE_STUDY_KEY
    );
    if (existingSampleStudy) {
      nextFiles = nextFiles.map((f) =>
        f.id === existingSampleStudy.id
          ? { ...f, folderId: studyPart1.id, targetDate: targetKey }
          : f
      );
    } else {
      const sampleStudy: StudyMaterialFileRecord = {
        id: createId("study"),
        type: "study",
        folderId: studyPart1.id,
        title: SAMPLE_STUDY_MATERIAL_PACK.title,
        subtitle: SAMPLE_STUDY_MATERIAL_PACK.subtitle,
        pages: SAMPLE_STUDY_MATERIAL_PACK.pages,
        completedPageIds: [],
        targetDate: targetKey,
        createdAt: nowTs,
        sampleKey: SAMPLE_STUDY_KEY,
      };
      nextFiles = [sampleStudy, ...nextFiles];
      addedCount += 1;
    }

    commitHubState({
      ...current,
      folders: nextFolders,
      files: nextFiles,
    });

      pushToast({
        title:
          addedCount > 0
            ? "Sample Today's Pack Loaded!"
            : "Sample Pack Re-Targeted to Today",
        description:
          "Part 1 now has 4 MCQs + 3 Study Pages (optional study workspace).",
        tone: "info",
      });
  }, [commitHubState, pushToast]);

  const todayProgress = useMemo<TodayStudyProgress>(
    () => calculateTodayStudyProgress(hubState.files, todayKey),
    [hubState.files, todayKey]
  );

  const value = useMemo<StudyHubContextValue>(
    () => ({
      hubState,
      isHubHydrated,
      todayProgress,
      earnedTodayStars: todayLog.studyStars,
      hydrateHubFromCloud,
      applyMergedHub,
      createFolder,
      renameFolder,
      deleteFolder,
      importStudyJson,
      deleteFile,
      toggleFileTodayTarget,
      answerMcqQuestion,
      resetMcqAttempts,
      toggleStudyPageFinished,
      loadSamplePack,
    }),
    [
      hubState,
      isHubHydrated,
      todayProgress,
      todayLog.studyStars,
      hydrateHubFromCloud,
      applyMergedHub,
      createFolder,
      renameFolder,
      deleteFolder,
      importStudyJson,
      deleteFile,
      toggleFileTodayTarget,
      answerMcqQuestion,
      resetMcqAttempts,
      toggleStudyPageFinished,
      loadSamplePack,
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
