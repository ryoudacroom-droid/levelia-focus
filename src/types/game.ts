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
  | "top-up"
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
  focusPointsEarned?: number;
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
  updatedAt?: number;
  estimatedSessions?: number;
  completedSessions?: number;
  completionStatus?: TaskCompletionStatus;
  priority?: TaskPriority;
  carriedFromId?: string;
}

export interface FocusSessionLog {
  id: string;
  date: string;
  minutes: number;
  completedAt: number;
  startedAt?: number;
  endedAt?: number;
}

export interface StreakState {
  current: number;
  best: number;
  lastCompletedDate: string | null;
}

export interface TodoExpGrant {
  general: number;
  season: number;
  track: number;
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
  seasonTrackExpEarned?: number;
  prevTasksStreak?: StreakState;
  prevStudyStreak?: StreakState;
  tasksStreakExpGranted?: TodoExpGrant;
  todoStarTierGrants?: Record<number, TodoExpGrant>;
}

export interface InventoryEntry {
  itemId: string;
  count: number;
  unlockedAt: number;
}

export interface FocusPointsDailyLedger {
  pomodoroMinutes: number;
  pomodoroBonusSessions: number;
  pomodoroPoints: number;
  studyUploadDone: boolean;
  mcqUploadDone: boolean;
  studyCompleteDone: boolean;
  mcqCompleteDone: boolean;
  studyHubBasePoints: number;
  studyHubOverLimitPoints: number;
  studyHubRewardedFileIds?: string[];
  /** Phase 5 Economy 2.0 additive fields */
  studyPlanningPoints?: number;
  studyCompletionPoints?: number;
  studyEffortUnits?: number;
  studyBonusPages?: number;
  studyBonusQuestions?: number;
  daily5StarAwarded: boolean;
}

/** Durable account-level reward idempotency registry (never wiped by progress resets). */
export interface StudyRewardRegistry {
  plannedHashes: string[];
  completedHashes: string[];
  effortUnitHashes: string[];
}

export interface FocusPointsWeeklyLedger {
  claimedStreakTracks: Array<"pomodoro" | "tasks" | "studyHub">;
  seasonCompletionClaimed: boolean;
}

export interface GameState {
  version: 1;
  profile: {
    username: string;
    createdAt: number;
  };
  journey?: {
    checkpoint?: {chapterId:string; stepId:string; paused:boolean};
    linkedTaskId?:string;
    navigationReturn?:string;
    tour?:string; draft?:string; priority?:TaskPriority; estimate?:number; wizard?: number; name?: string; starter?: string; goal?: number;
    dashboard?: "hello" | "task" | "demo" | "save";
    taskId?: string; dashboardTutorialCompleted?: boolean;
    study?: number; studyHubTutorialCompleted?: boolean;
    studyHubTutorialRewardClaimed?: boolean;
    claim?: "pending" | "failed" | "confirmed";
    recoveryEmailRewardClaimed?: boolean;
    paused?: "study" | "dashboard";
    events?: string[];
  };
  general: {
    level: number;
    exp: number;
    boost: number;
    allTimeExp: number;
    highestRewardedGeneralLevel?: number;
    rewardedGeneralLevelCycle?: number;
    rewardedGeneralLevel?: number;
    rewardedBoostCount?: number;
  };
  season: {
    number: number;
    level: number;
    exp: number;
    totalExp: number;
    startTimestamp: number;
    starterGiftSeasonNumber?: number;
    highestRewardedSeasonLevel?: number;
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
  subscription?: SubscriptionState;
  seasonTrackExp?: number;
  seasonLoop?: 1 | 2;
  seasonTrackLevel?: number;
  seasonTrackLevelExp?: number;
  loop1MaxCrateLevelAwarded?: number;
  loop2MaxCrateLevelAwarded?: number;
  monthlyGeneralExp?: number;
  monthlyPeriodId?: string;
  yearlyGeneralExp?: number;
  yearlyPeriodId?: string;
  seasonLeaderboardExp?: number;
  seasonPeriodId?: string;
  equipped: {
    titleId: string | null;
    frameId: string | null;
    nameColorId: string | null;
  };
  avatar?: AvatarState;
  deepFocusConfig?: DeepFocusConfig;
  focusPoints?: number;
  focusPointsSpent?: number;
  focusPointsDaily?: Record<string, FocusPointsDailyLedger>;
  focusPointsWeekly?: Record<string, FocusPointsWeeklyLedger>;
  /** Phase 5 durable Study Hub reward idempotency registry. */
  studyRewardRegistry?: StudyRewardRegistry;
  claimedAchievementIds?: string[];
  dev: {
    simulatedDayOffset: number;
  };
  rollbackNonce?: number;
  lastModifiedAt?: number;
  deletedTaskIds?: Record<string, number>;
  consumedCrateIds?: Record<string, number>;
  focusSessions?: FocusSessionLog[];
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
  generalLevelFpEarned?: number;
  boostFpEarned?: number;
}

export interface ToastMessage {
  focusPointsIcon?: boolean;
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
  monthlyGeneralExp?: number;
  yearlyGeneralExp?: number;
  titleId: string;
  frameId: string;
  nameColorId: string;
  pomodoroStreak: number;
}

export type InboxSourceType = "code" | "gift" | "topup";

export interface InboxRewardPayload {
  star1Crates?: number;
  star2Crates?: number;
  star3Crates?: number;
  generalExp?: number;
  focusPoints?: number;
  unlockCosmeticIds?: string[];
  unlockAvatarIds?: string[];
  subscriptionGrant?: SubscriptionGrant;
  subscriptionGrants?: SubscriptionGrant[];
  compensationGeneralExp?: number;
  compensationSeasonTrackExp?: number;
  top3Awarded?: boolean;
}

export interface InboxMessage {
  id: string;
  user_id: string;
  source_type: InboxSourceType;
  gift_key: string | null;
  title_en: string;
  title_ar: string;
  body_en: string;
  body_ar: string;
  reward_payload: InboxRewardPayload;
  claimed: boolean;
  claimed_at: string | null;
  created_at: string;
}

export interface PromoCodeRecord {
  id: string;
  code: string;
  title_en: string | null;
  title_ar: string | null;
  star1_crates: number;
  star2_crates: number;
  star3_crates: number;
  general_exp_units: number;
  standard_sub_days?: number;
  focus_points?: number;
  avatar_id?: string | null;
  starts_at: string | null;
  expires_at: string | null;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
}

export type PromoRedeemErrorCode =
  | "INVALID_CODE"
  | "INACTIVE"
  | "NOT_STARTED"
  | "EXPIRED"
  | "MAX_USES_REACHED"
  | "ALREADY_REDEEMED"
  | "UNAUTHENTICATED";

export type PromoValidationStatus = "OK" | Exclude<PromoRedeemErrorCode, "UNAUTHENTICATED">;

export type SubscriptionTier = "none" | "standard" | "premium" | "legendary";

export interface PausedPass {
  tier: Exclude<SubscriptionTier, "none">;
  remainingMs: number;
  source: "purchase" | "promo" | "gift" | "admin" | "legacy";
  pausedAt: string;
  durationDays?: number;
}

export interface SubscriptionState {
  tier: SubscriptionTier;
  expiresAt: string | null;
  startedAt?: string | null;
  durationDays?: number;
  paidEgp?: number;
  paidUsd?: number;
  source?: "purchase" | "promo" | "gift" | "admin" | "legacy";
  pausedPasses?: PausedPass[];
}

export interface SubscriptionGrant {
  tier: Exclude<SubscriptionTier, "none">;
  days: number;
  isUpgrade?: boolean;
  paidEgpDelta?: number;
  paidUsdDelta?: number;
  source?: "purchase" | "promo" | "gift" | "admin";
}

export type StoreCurrency = "EGP" | "USD";

export type TopUpPackageId =
  | "sub_standard_monthly"
  | "sub_standard_yearly"
  | "sub_premium_monthly"
  | "sub_premium_yearly"
  | "sub_legendary_monthly"
  | "sub_legendary_yearly"
  | "crates_3star_2"
  | "crates_3star_10"
  | "crates_3star_100"
  | "points_pack_starter"
  | "points_pack_popular"
  | "points_pack_mega"
  | "avatar_formal_girl"
  | "avatar_cyber_runner"
  | "avatar_sung_jinwoo"
  | "avatar_yamato_hybrid"
  | "avatar_kaido_hybrid"
  | "avatar_character_01"
  | "avatar_kaito"
  | "avatar_flower_girl"
  | "avatar_royal_butler"
  | "avatar_hinata"
  | "avatar_rem"
  | "avatar_mikasa_ackerman"
  | "avatar_violet_evergarden"
  | "avatar_yor_forger"
  | "avatar_captain_america"
  | "avatar_loki"
  | "avatar_spider_man"
  | "avatar_naruto_sage_mode"
  | "avatar_sasuke_uchiha"
  | "avatar_madara_uchiha"
  | "avatar_luffy_gear_5";

export type StorePricingConfig = Record<
  TopUpPackageId,
  { egp: number; usd: number; points?: number; adminOnly?: boolean }
>;

export interface StoreSettings {
  id: number;
  instapay_link: string;
  is_store_open: boolean;
  pricing_config: StorePricingConfig;
  updated_at?: string;
}

export type TopUpOrderStatus = "pending" | "approved" | "rejected";

export interface TopUpOrderRecord {
  id: string;
  user_id: string;
  package_id: TopUpPackageId;
  currency: StoreCurrency;
  amount: number;
  points_amount?: number;
  original_price?: number | null;
  credited_amount?: number | null;
  net_amount_charged?: number | null;
  is_upgrade?: boolean;
  paid_egp_delta?: number | null;
  paid_usd_delta?: number | null;
  chain_started_at?: string | null;
  target_tier?: string | null;
  target_days?: number | null;
  instapay_ref: string;
  receipt_path: string;
  status: TopUpOrderStatus;
  rejection_reason: string | null;
  general_exp_at_order: number;
  season_track_exp_at_order: number;
  season_id_at_order: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface OwnerTopUpOrderRecord extends TopUpOrderRecord {
  username: string | null;
  email: string | null;
  current_general_exp: number;
  current_season_track_exp: number;
  current_season_id: string | null;
  preview_comp_general_exp: number;
  preview_comp_season_track_exp: number;
}

export type LeaderboardType = "weekly_season" | "monthly_general" | "yearly_general";

export interface LeaderboardRewardBracket {
  id: string;
  minRank: number;
  maxRank: number;
  minExp: number;
  subscriptionGrant?: SubscriptionGrant;
  star1Crates: number;
  focusPoints?: number;
  top3BadgeOnly?: boolean;
  labelEn: string;
  labelAr: string;
  rankRangeLabel: string;
}

export interface LeaderboardSettlementRow {
  period_id: string;
  board_type: "monthly_general" | "weekly_season";
  rewarded_count: number;
  settled_at: string;
  top3_summary: Array<{
    rank: number;
    user_id: string;
    username: string;
    score: number;
    sub_tier?: string | null;
    crates?: number;
    top3_only?: boolean;
  }>;
}

export interface LiveLeaderboardCaller {
  user_id: string;
  rank: number;
  score: number;
}

export interface DeepFocusConfig {
  enabled: boolean;
  updatedAt: number;
}

export interface AvatarState {
  starterRoster?: 2;
  selectedId: string | null;
  hasPickedInitial: boolean;
  lastChangedAt: number | null;
  /** Most recently chosen free (starter) avatar that started the current 3-day cooldown */
  lockedFreeAvatarId?: string | null;
  /** UTC epoch ms (now + 3 days) when switching to a DIFFERENT free avatar becomes allowed */
  freeAvatarCooldownUntil?: number | null;
  ownedIds: string[];
  lowPowerMode?: boolean;
  /**
   * Equipped Boost Aura preference:
   * - `null` / `undefined`: Auto (always display highest unlocked Boost Aura)
   * - `0`: Off / None (hide 3D aura while keeping Prestige Boost rank)
   * - `1..10`: Specific unlocked Boost Aura tier
   */
  equippedAuraTier?: number | null;
  /** UTC epoch ms when equippedAuraTier was last explicitly changed (for deterministic sync merge) */
  auraUpdatedAt?: number | null;
}

export interface LiveLeaderboardResponse<TEntry = Record<string, unknown>> {
  board_type: LeaderboardType;
  period_id: string;
  total_players: number;
  entries: TEntry[];
  caller: LiveLeaderboardCaller | null;
}
