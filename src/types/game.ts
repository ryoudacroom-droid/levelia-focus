export type Rarity = "common" | "rare" | "epic" | "legendary";

export type ItemRarity = Rarity;

export type EvolutionTier = 1 | 2 | 3 | 4 | 5;

export type ItemSlot = "title" | "frame" | "nameColor";

export type UserRole = "owner" | "admin" | "user";

export type ExclusiveGroup = "owner" | "admin" | "promoter" | "top3" | "firstTrial";

export interface AccountBadges {
  role: UserRole;
  isPromoter: boolean;
  isFirstTrial: boolean;
  top3Finishes: number;
  resetNonce: number;
}

export type NavView =
  | "dashboard"
  | "study-hub"
  | "season-crates"
  | "leaderboard"
  | "streak-history"
  | "owner-panel";

export interface CatalogItem {
  id: string;
  name: string;
  slot: ItemSlot;
  rarity: Rarity;
  description: string;
  /** Primary preview class (e.g. text color / gradient / frame ring) */
  previewClass: string;
  /** Optional badge styling for Titles */
  badgeClass?: string;
  /** Optional avatar frame ring/glow styling */
  ringClass?: string;
  /** Exclusive items NEVER drop from Season Crates */
  exclusive?: boolean;
  exclusiveGroup?: ExclusiveGroup;
  unlockCondition?: string;
}

export type CrateType = "star1" | "star2" | "star3";

export type CrateStarTier = 1 | 2 | 3;

export interface Crate {
  id: string;
  type: CrateType;
  sourceLevel: number;
  earnedAt: number;
}

export interface CrateItemAllocation {
  item: CatalogItem;
  copiesAdded: number;
  isNew: boolean;
  isDuplicate: boolean;
  previousCount: number;
  newCount: number;
  previousTier: EvolutionTier | null;
  newTier: EvolutionTier;
  tierUpgraded: boolean;
}

export interface CrateDropResult {
  crate: Crate;
  baseStar: CrateStarTier;
  finalStar: CrateStarTier;
  upgraded: boolean;
  rolledRarity: Rarity;
  effectiveRarity: Rarity;
  fallbackTriggered: boolean;
  totalCopiesRolled: number;
  allocations: CrateItemAllocation[];
  copiesGranted: number;
  overflowCopies: number;
  overflowBonusExp: number;
  /** Primary item summary (first allocation, or representative maxed item when all overflowed) */
  item: CatalogItem;
  isDuplicate: boolean;
  previousCount?: number;
  newCount?: number;
  previousTier?: EvolutionTier | null;
  newTier?: EvolutionTier;
  tierUpgraded?: boolean;
  isMaxOverflow?: boolean;
}

export type TaskCompletionStatus = "early" | "on-target" | "overtime" | null;

export type TaskPriority = "do" | "schedule" | "delegate" | "eliminate";

export interface DailyTask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
  estimatedSessions?: number;
  completedSessions?: number;
  completionStatus?: TaskCompletionStatus;
  priority?: TaskPriority;
}

export interface StreakState {
  current: number;
  best: number;
  lastCompletedDate: string | null;
}

export interface DailyLog {
  date: string;
  generalExpEarned: number;
  seasonExpEarned: number;
  focusedMinutes: number;
  pomodoroSessions: number;
  pomodoroStreakDone: boolean;
  tasksStreakDone: boolean;
  studyStars: number;
  studyStreakDone: boolean;
  todoRawStars?: number;
}

export interface InventoryEntry {
  itemId: string;
  count: number;
  unlockedAt: number;
}

export interface GameState {
  version: 1;
  profile: {
    username: string;
    createdAt: number;
  };
  general: {
    level: number;
    exp: number;
    boost: number;
    allTimeExp: number;
  };
  season: {
    number: number;
    level: number;
    exp: number;
    totalExp: number;
    startTimestamp: number;
    starterGiftSeasonNumber?: number;
  };
  bankedMinutes: number;
  bankedHalfStar?: 0 | 0.5;
  halfStarRolloverDate?: string | null;
  streaks: {
    pomodoro: StreakState;
    tasks: StreakState;
    studyHub: StreakState;
  };
  tasksByDate: Record<string, DailyTask[]>;
  dailyHistory: Record<string, DailyLog>;
  unopenedCrates: Crate[];
  inventory: Record<string, InventoryEntry>;
  itemCounts?: Record<string, number>;
  equipped: {
    titleId: string | null;
    frameId: string | null;
    nameColorId: string | null;
  };
  dev: {
    simulatedDayOffset: number;
  };
}

export interface ExpGrantSummary {
  requestedGeneralExp: number;
  grantedGeneralExp: number;
  grantedSeasonExp: number;
  capped: boolean;
  generalLevelsGained: number;
  boostsGained: number;
  seasonLevelsGained: number;
  cratesEarned: Crate[];
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: "exp" | "level" | "crate" | "warning" | "info";
}

export interface RivalPlayer {
  id: string;
  username: string;
  boost: number;
  generalLevel: number;
  generalExp: number;
  allTimeExp: number;
  seasonLevel: number;
  seasonExp: number;
  seasonTotalExp: number;
  titleId: string;
  frameId: string;
  nameColorId: string;
  pomodoroStreak: number;
}
