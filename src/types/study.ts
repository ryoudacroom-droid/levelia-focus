export type StudySection = "mcq" | "study";

export interface McqQuestion {
  id: string;
  stem: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  highYield?: string;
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
  | "mnemonic";

export type StudyBlockTone = "info" | "warning" | "high-yield";

export interface StudyBlock {
  kind: StudyBlockKind;
  title?: string;
  content?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  tone?: StudyBlockTone;
}

export interface StudyPage {
  id: string;
  pageNumber: number;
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
  section: StudySection;
  name: string;
  createdAt: number;
  updatedAt?: number;
}

export interface McqFileRecord {
  id: string;
  type: "mcq";
  folderId: string;
  title: string;
  subtitle?: string;
  questions: McqQuestion[];
  /** Map of questionId -> chosen optionIndex */
  attempts: Record<string, number>;
  /** YYYY-MM-DD if assigned to a daily target, or null if archived */
  targetDate: string | null;
  createdAt: number;
  updatedAt?: number;
  progressResetAt?: number;
  sampleKey?: string;
}

export interface StudyMaterialFileRecord {
  id: string;
  type: "study";
  folderId: string;
  title: string;
  subtitle?: string;
  pages: StudyPage[];
  completedPageIds: string[];
  /** YYYY-MM-DD if assigned to a daily target, or null if archived */
  targetDate: string | null;
  createdAt: number;
  updatedAt?: number;
  progressResetAt?: number;
  sampleKey?: string;
}

export type StudyFileRecord = McqFileRecord | StudyMaterialFileRecord;

export interface StudyHubState {
  version: 1;
  folders: StudyFolder[];
  files: StudyFileRecord[];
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
