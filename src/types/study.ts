export type StudySection = "mcq" | "study";

export type StudyFolderScope = StudySection | "unified";

export interface StudyVisualReference {
  pdfPage: number;
  title: string;
  slideLabel?: string;
  note?: string;
}

export interface McqQuestion {
  id: string;
  questionNumber?: string | number;
  stem: string;
  options: string[];
  correctIndex: number;
  /** Original source explanation (optional when the source bank has none). */
  explanation?: string;
  /** Legacy high-yield pearl preserved for backward compatibility. */
  highYield?: string;
  /** Concise source-derived mnemonic shown strictly after evaluation. */
  mnemonic?: string;
  /** Optional spoiler-free reference to original PDF visual/page. */
  visualReference?: StudyVisualReference;
}

export interface McqPackJson {
  type: "mcq";
  title: string;
  subtitle?: string;
  questions: McqQuestion[];
}

export type StudyBlockKind =
  | "paragraph"
  | "bullets"
  | "callout"
  | "table"
  | "mnemonic"
  | "visual_reference";

export type StudyBlockTone = "info" | "warning" | "high-yield";

export interface StudyBlock {
  kind: StudyBlockKind;
  title?: string;
  content?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  tone?: StudyBlockTone;
  /** Original physical 1-based PDF page number (for visual_reference blocks). */
  pdfPage?: number;
  /** Optional printed slide label if different from physical pdfPage. */
  slideLabel?: string;
}

export interface StudyPage {
  id: string;
  pageNumber: number;
  /** Optional physical 1-based PDF page number. */
  pdfPage?: number;
  heading: string;
  summary?: string;
  blocks: StudyBlock[];
}

export interface StudyMaterialJson {
  type: "study";
  title: string;
  subtitle?: string;
  pages: StudyPage[];
}

export interface StudyFolder {
  id: string;
  /** Legacy section namespace ("mcq"|"study") or "unified" for Phase 5 folders. */
  section?: StudyFolderScope;
  /** Null/undefined places the folder directly under My Library (root). */
  parentId?: string | null;
  name: string;
  /** Smart auto-date metadata so language switches & renames never duplicate folders. */
  dateKind?: "month" | "day";
  dateKey?: string;
  isAutoNamed?: boolean;
  createdAt: number;
  updatedAt?: number;
}

export type McqSessionMode = "practice" | "exam";

export interface StudyBodyPayload {
  fileId: string;
  type: "mcq" | "study";
  pages?: StudyPage[];
  questions?: McqQuestion[];
  updatedAt: number;
}

export interface McqFileRecord {
  id: string;
  type: "mcq";
  /** Folder ID, or null when placed directly in My Library root. */
  folderId: string | null;
  title: string;
  subtitle?: string;
  questions: McqQuestion[];
  /** Authoritative derived question count (kept even when body is in IndexedDB). */
  questionCount?: number;
  /** Map of questionId -> chosen optionIndex */
  attempts: Record<string, number>;
  /** Flagged question IDs for quick review. */
  flaggedQuestionIds?: string[];
  /** Last viewed question index for Resume. */
  lastQuestionIndex?: number;
  /** Active runner mode (practice shows immediate feedback; exam defers until submit). */
  mcqMode?: McqSessionMode;
  /** True once an exam-mode session has been submitted. */
  examSubmitted?: boolean;
  /** Optional deterministic shuffled order of question IDs. */
  shuffledOrder?: string[];
  /** Deterministic educational payload hash (excludes mutable title/folder/id). */
  contentHash?: string;
  /** True when heavy question payloads are persisted in IndexedDB. */
  bodyStoredInIdb?: boolean;
  /** YYYY-MM-DD if assigned to a daily target, or null if archived */
  targetDate: string | null;
  createdAt: number;
  updatedAt?: number;
  lastOpenedAt?: number;
  completedOnce?: boolean;
  completedAt?: number;
  progressResetAt?: number;
  sampleKey?: string;
}

export interface StudyMaterialFileRecord {
  id: string;
  type: "study";
  /** Folder ID, or null when placed directly in My Library root. */
  folderId: string | null;
  title: string;
  subtitle?: string;
  pages: StudyPage[];
  /** Authoritative derived page count (kept even when body is in IndexedDB). */
  pageCount?: number;
  completedPageIds: string[];
  /** Bookmarked page IDs for quick jump. */
  bookmarkedPageIds?: string[];
  /** Last viewed page index for Resume. */
  lastPageIndex?: number;
  /** Deterministic educational payload hash (excludes mutable title/folder/id). */
  contentHash?: string;
  /** True when heavy page payloads are persisted in IndexedDB. */
  bodyStoredInIdb?: boolean;
  /** YYYY-MM-DD if assigned to a daily target, or null if archived */
  targetDate: string | null;
  createdAt: number;
  updatedAt?: number;
  lastOpenedAt?: number;
  completedOnce?: boolean;
  completedAt?: number;
  progressResetAt?: number;
  sampleKey?: string;
}

export type StudyFileRecord = McqFileRecord | StudyMaterialFileRecord;

export interface StudyHubState {
  version: 1;
  folders: StudyFolder[];
  files: StudyFileRecord[];
  /** Smart Collection references: dateKey (YYYY-MM-DD) -> ordered unique fileIds. */
  todayPlanByDate?: Record<string, string[]>;
  /** Last explicit modification timestamp per dateKey for safe sync merge. */
  todayPlanUpdatedAt?: Record<string, number>;
  /** Date key (YYYY-MM-DD) for which the yesterday recovery card was dismissed. */
  dismissedRecoveryForDate?: string | null;
  deletedFolderIds?: Record<string, number>;
  deletedFileIds?: Record<string, number>;
  lastModifiedAt?: number;
}

export interface TodayStudyProgress {
  completedItems: number;
  totalItems: number;
  completedQuestions: number;
  totalQuestions: number;
  completedPages: number;
  totalPages: number;
  percent: number;
  computedStars: 0 | 1 | 2 | 3 | 4 | 5;
  todayFileCount: number;
}
