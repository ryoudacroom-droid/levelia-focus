import type { ExclusiveGroup, Rarity, SubscriptionTier } from "@/types/game";

export type Language = "en" | "ar";

export const LANGUAGE_STORAGE_KEY = "levelia_focus_lang";
const LEGACY_GUIDE_LANG_KEY = "levelia_focus_guide_lang";

export const PRIORITY_HASHTAG_REGEX = /(#(?:DoNow|DoNext|Quick|IfFree))/;
export const PRIORITY_HASHTAG_SPLIT_REGEX = /(#(?:DoNow|DoNext|Quick|IfFree))/g;

export interface Translations {
  common: {
    guide: string;
    close: string;
    cancel: string;
    confirm: string;
    yes: string;
    no: string;
    save: string;
    delete: string;
    delShort: string;
    refresh: string;
    loading: string;
    you: string;
    guest: string;
    owner: string;
    admin: string;
    promoter: string;
    firstTrial: string;
    boost: string;
    today: string;
    newBadge: string;
    duplicate: string;
    dupShort: string;
    unlocked: string;
    locked: string;
    open: string;
    closed: string;
    or: string;
  };
  nav: {
    tagline: string;
    dashboard: string;
    dashboardShort: string;
    studyHub: string;
    studyHubShort: string;
    seasonCrates: string;
    seasonCratesShort: string;
    topUp: string;
    topUpShort: string;
    leaderboard: string;
    leaderboardShort: string;
    studyGroup: string;
    studyGroupShort: string;
    streakHistory: string;
    streakHistoryShort: string;
    ownerPanel: string;
    ownerPanelShort: string;
    localMode: string;
    localShort: string;
    loading: string;
    syncing: string;
    syncingShort: string;
    syncError: string;
    offlinePending: string;
    offlineShort: string;
    errorShort: string;
    synced: string;
    syncedShort: string;
    clickToSync: string;
    signOut: string;
    signInSync: string;
    dailyCap: string;
    openGuideAria: string;
    langToggleAria: string;
    downloadAndroidApk: string;
    downloadAndroidApkShort: string;
    downloadAndroidApkSub: string;
  };
  auth: {
    cloudSubtitle: string;
    closeAria: string;
    signIn: string;
    signUp: string;
    envMissingTitle: string;
    envMissingBody: string;
    username: string;
    usernamePlaceholder: string;
    usernameHint: string;
    password: string;
    passwordPlaceholder: string;
    signingIn: string;
    creatingAccount: string;
    signInAndSync: string;
    createHeroAccount: string;
    continueGuest: string;
    authFailed: string;
  };
  character: {
    editUsernameAria: string;
    saveUsernameAria: string;
    cancelEditAria: string;
    editUsernameTitle: string;
    streakPomodoro: string;
    streakTasks: string;
    streakStars: string;
    done: string;
    bestPrefix: string;
    generalLevel: string;
    seasonPrefix: string;
    resetIn: string;
    generalResetHint: string;
    dailyExpCap: string;
    maxed: string;
    global: string;
    capHitHint: string;
    genExpLeft: (n: number) => string;
    prestigeBoostTitle: (roman: string) => string;
    starMeterAria: (stars: number) => string;
    halfStarBanked: string;
    rewarded: string;
    hintIfFreeOnly: string;
    hintLessThan3: (max: number) => string;
    hintEmpty: string;
    top3Count: (n: number) => string;
  };
  pomodoro: {
    title: string;
    subtitleFocus: string;
    subtitleBreak: string;
    focusLabel: (m: number) => string;
    breakLabel: (m: number) => string;
    muteChime: string;
    enableChime: string;
    linkedTaskLabel: string;
    sessionsBadge: (done: number, est: number, overtime: boolean) => string;
    freeFocusOption: string;
    optionSessionsLeft: (done: number, est: number, remaining: number, overtime: boolean) => string;
    deepFocus: string;
    restMode: string;
    breakNoExp: string;
    dailyStreakSecured: string;
    firstFocusLocks: string;
    start: string;
    resume: string;
    pause: string;
    reset: string;
    focusDuration: string;
    breakDuration: string;
    lockedMidSession: string;
    previewExp: (mins: number, exp: number, rem: number) => string;
    rechargeTimer: string;
    bankedTitle: string;
    bankedSubtitle: string;
    bankedCounter: (mins: number) => string;
    todaySummary: (mins: number, sessions: number) => string;
  };
  tasks: {
    title: string;
    subtitle: string;
    streakLocked: string;
    emptyHint: string;
    leftForStreak: (n: number) => string;
    ifFreeOnlyHint: string;
    addMoreCoreHint: (max: number) => string;
    addPlaceholder: string;
    add: string;
    estimatedLabel: string;
    sessionsValue: (n: number, mins: number) => string;
    listView: string;
    matrixView: string;
    emptyTitle: string;
    emptyBody: string;
    early: string;
    onTarget: string;
    overtime: string;
    doneIn: (done: number, est: number) => string;
    sessionCount: (done: number, est: number, overtime: boolean) => string;
    focusBtn: string;
    activeBtn: string;
    linkedTitle: string;
    linkTitle: string;
    ifFreeRuleShort: string;
    emptyQuadrant: (q: string) => string;
    addToPlaceholder: (label: string) => string;
    sessionsShort: string;
    switchPriorityTitle: (label: string, hashtag: string) => string;
    archiveView: string;
    archiveReadOnly: string;
    archiveEmptyTitle: string;
    archiveEmptyBody: string;
    archiveCompletedBadge: (done: number, total: number) => string;
    carryOverBtn: (n: number) => string;
    dismissCarryOver: string;
    quadrants: {
      do: { label: string; subtitle: string; hashtag: string };
      schedule: { label: string; subtitle: string; hashtag: string };
      delegate: { label: string; subtitle: string; hashtag: string };
      eliminate: { label: string; subtitle: string; hashtag: string };
    };
  };
  seasonCrates: {
    seasonBadge: (num: number) => string;
    title: string;
    subtitlePrefix: string;
    milestoneHighlight: string;
    subtitleSuffix: string;
    weeklyResetIn: string;
    seasonLv: (lv: number) => string;
    totalSznExp: (exp: number) => string;
    queueTitle: string;
    queueSubtitle: (total: number, star1: number, star2: number, star3: number) => string;
    openNext: string;
    openNextRemaining: (remaining: number) => string;
    openAll: (count: number) => string;
    equipped: string;
    equipNow: string;
    equip: string;
    equippedShort: string;
    haulTitle: (count: number) => string;
    noCratesTitle: string;
    noCratesBody: string;
    star1Crate: string;
    star2Crate: string;
    star3Crate: string;
    starterGiftLabel: string;
    inboxGiftLabel: string;
    lvReward: (lv: number) => string;
    milestoneFreeLabel: string;
    revealModalTitle: string;
    jackpotTag: string;
    crateTag: string;
    skipAnim: string;
    upgradedBadge: string;
    openingRolling: string;
    fallbackCascadeBadge: string;
    rolloverHeading: (count: number) => string;
    overflowGeneralOnlyNote: (copies: number) => string;
    oddsTitle: string;
    star1OddsLine: string;
    star2OddsLine: string;
    star3OddsLine: string;
    antiMaxOddsNote: string;
    loop1Toggle: string;
    loop2Toggle: string;
    loop2LockedMsg: string;
    loop2CompleteLoop1First: string;
    goToTreasuryBtn: string;
    legendaryPassBadge: string;
    wardrobeAndPacksTitle: string;
    unclaimedCratesBanner: (count: number) => string;
    dropRatesModalTitle: string;
    exclusivePacksLabel: string;
    openSingleShort: string;
    openAllShort: string;
    seasonPassHeading: string;
    redeemCodeShort: string;
    openCratesCount: (count: number) => string;
    nextMilestoneLabel: string;
    nextRewardLabel: string;
    levelsLeft: (n: number) => string;
    myLevelBtn: string;
    stateReady: string;
    stateClaimed: string;
    stateLocked: string;
    jackpotLabel: string;
    seasonCompleteLabel: string;
    unlockedFraction: (owned: number, total: number) => string;
    resetsInLabel: string;
    evolutionGuideTitle: string;
    evolutionGuideSubtitle: string;
    evolutionPreviewNote: string;
    evolutionExceptionsTitle: string;
    evolutionExceptionsBody: string;
    previewingTierBadge: (roman: string) => string;
    liveProfilePreviewAria: string;
    rarities: Record<Rarity, string>;
    exclusiveBadge: string;
    exclusiveTitle: string;
    exclusiveSubtitle: string;
    yourTier: (tierLabel: string, count: number) => string;
    previewing: (tierLabel: string) => string;
    toNextTier: (current: number, next: number) => string;
    slotTitle: string;
    slotFrame: string;
    slotColor: string;
    equipFullTrio: string;
    fullTrioEquipped: string;
    eventClosed: string;
    trios: Record<
      ExclusiveGroup,
      { tagline: string; unlockCondition: string }
    >;
    wardrobeTitle: string;
    wardrobeSubtitle: (ownedCount: number) => string;
    tabTitles: string;
    tabFrames: string;
    tabColors: string;
    lockedCrateHint: string;
    tierLabel: (tier: number) => string;
    maxTierBadge: string;
    copiesCounter: (count: number, max: number) => string;
    tierUpBanner: (tier: number) => string;
    awakenedMaxBanner: string;
    overflowExpNote: (exp: number) => string;
    top3TiersHint: string;
  };
  leaderboard: {
    demoOfflinePrefix: string;
    demoOfflineBody: string;
    demoModePrefix: string;
    demoModeBody: string;
    signIn: string;
    arenaBadge: string;
    liveSupabase: (seasonId: string) => string;
    sampleRivals: string;
    title: string;
    liveSubtitle: string;
    demoSubtitle: string;
    yourRank: string;
    ofPlayers: (count: number) => string;
    weeklySeason: string;
    monthlyGeneral: string;
    yearlyGeneral: string;
    allTimeGeneral: string;
    dailyCapBadge: (cap: number) => string;
    periodResetIn: string;
    rankTieHint: string;
    colRank: string;
    colPlayer: string;
    colBoost: string;
    colStreak: string;
    colSeasonLevel: string;
    colGeneralLevel: string;
    colPeriodExp: string;
    loadingLive: string;
    emptySeason: string;
    base: string;
    rewardStatusWeeklyTitle: string;
    rewardStatusMonthlyTitle: string;
    yourCurrentReward: string;
    notQualifiedYet: string;
    nextBracketHint: (label: string, expNeed: number, rankNeed: number) => string;
    highestBracketReached: string;
    showRewardsTable: string;
    hideRewardsTable: string;
    tableColBracket: string;
    tableColMinExp: string;
    tableColReward: string;
    tableFallbackNoteWeekly: string;
    tableFallbackNoteMonthly: string;
    qualifiedBadge: string;
    rank3ExclusiveNote: string;
    weeklyTop3NoCratesNote: string;
    settleMonthlyBtn: string;
    settleWeeklyBtn: string;
    settlementHistoryTitle: string;
    settledRewardsCount: (count: number) => string;
    ranksHeading: string;
    sampleInlineNotice: string;
    viewRewardsBtn: string;
    rewardsShortBtn: string;
    guideTitle: string;
    guideRankingLabel: string;
    guideRankingBody: string;
    guideTiesLabel: string;
    guideTiesBody: string;
    guideDailyLimitLabel: string;
    guideDailyLimitBody: (period: "weekly_season" | "monthly_general" | "yearly_general", cap: number) => string;
    guideRewardsLabel: string;
    guideRewardsBody: string;
    guideLowerBracketLabel: string;
    guideLowerBracketBody: string;
    guideResetLabel: string;
    guideResetBody: (period: "weekly_season" | "monthly_general" | "yearly_general") => string;
    guideTop3Label: string;
    guideTop3Body: (period: "weekly_season" | "monthly_general" | "yearly_general") => string;
    top3SharedNoteWeekly: string;
    top3SharedNoteMonthly: string;
    scrollToMyRankAria: string;
    tiedBadge: string;
  };
  history: {
    title: string;
    subtitle: string;
    allTimeExp: string;
    focusedTime: string;
    sessionsLogged: (n: number) => string;
    activeDays: string;
    bestPomo: (d: number) => string;
    totalStars: string;
    bestStars: (d: number) => string;
    last14Days: string;
    dailyCapLabel: (cap: number) => string;
    dailyLog: string;
    dayFocusMeta: (mins: number, sessions: number) => string;
    pomoPill: string;
    tasksPill: string;
    downloadCardBtn: string;
    generatingCard: string;
    downloadSuccess: string;
    downloadError: string;
    viewDailyLogBtn: string;
    hideDailyLogBtn: string;
    currentStreakHighlight: string;
    allTimeStatsTag: string;
  };
  studyHub: {
    optionalBadge: string;
    title: string;
    subtitleBefore: string;
    subtitleHighlight: string;
    subtitleAfter: string;
    importAdjustBtn: string;
    todayProgress: string;
    itemsCount: (done: number, total: number) => string;
    breakdown: (cQ: number, tQ: number, cP: number, tP: number) => string;
    mcqsHub: string;
    notesHub: string;
    newFolder: string;
    newFolderPlaceholder: (isMcq: boolean) => string;
    create: string;
    cancel: string;
    allFilter: (n: number) => string;
    todayTargets: (n: number) => string;
    deleteFolderPrompt: (name: string) => string;
    emptySectionTitle: (isMcq: boolean) => string;
    emptyFilterTitle: string;
    emptySectionBody: string;
    emptyFilterBody: string;
    loadSampleBtn: string;
    copyPromptBtn: string;
    importJsonBtn: string;
    todayBadge: string;
    archivedBadge: string;
    toggleTodayTitle: (isToday: boolean) => string;
    answeredCount: (done: number, total: number) => string;
    pagesCount: (done: number, total: number) => string;
    accSuffix: (pct: number) => string;
    openMcqPack: string;
    openNotes: string;
    modalTitle: string;
    modalSubtitle: string;
    tabImport: string;
    tabPrompts: string;
    dropHint: string;
    dropSubHint: string;
    chooseJson: string;
    orPaste: string;
    clear: string;
    validDetected: (isMcq: boolean, title: string) => string;
    validCount: (isMcq: boolean, count: number) => string;
    validationErrors: string;
    targetFolder: (isMcq: boolean) => string;
    newBtn: string;
    folderPlaceholder: string;
    addBtn: string;
    autoCreatedFolder: string;
    setTodayTitle: string;
    setTodaySubtitle: string;
    mcqPromptTitle: string;
    studyPromptTitle: string;
    copied: string;
    copyPrompt: string;
    importPack: string;
    backToHub: string;
    todayTargetActive: string;
    setAsToday: string;
    singleMode: string;
    allListMode: string;
    answeredStat: string;
    scoreStat: string;
    starsStayEarned: string;
    confirmReset: string;
    resetAttempts: string;
    questionOf: (idx: number, total: number) => string;
    correct: string;
    incorrect: string;
    explanation: string;
    highYield: string;
    prev: string;
    nextQuestion: string;
    next: string;
    pagesFinished: (done: number, total: number) => string;
    readingPages: string;
    pgShort: (num: number) => string;
    pageOf: (num: number, total: number) => string;
    finished: string;
    pageFinishedBtn: string;
    markPageFinishedBtn: string;
    defaultHighYield: string;
    defaultWarning: string;
    defaultInfo: string;
    defaultMnemonic: string;
  };
  ownerPanel: {
    restrictedTitle: string;
    restrictedBody: string;
    badge: string;
    title: string;
    subtitle: string;
    crownConfirm: (seasonId: string) => string;
    awardedBadge: (seasonId: string) => string;
    awardTop3Btn: (seasonId: string) => string;
    firstTrialCardTitle: string;
    firstTrialOpenDesc: string;
    firstTrialClosedDesc: string;
    updating: string;
    closeFirstTrial: string;
    reopenFirstTrial: string;
    searchPlaceholder: string;
    registeredUsers: (count: number) => string;
    loadingPlayers: string;
    revokeAdmin: string;
    grantAdmin: string;
    promoterOn: string;
    promoterOff: string;
    firstTrialOn: string;
    firstTrialOff: string;
    resetPrompt: string;
    forceReset: string;
    awardedHistoryTitle: string;
    noTop3Finishes: string;
  };
  toasts: {
    dismissAria: string;
    seasonBegunTitle: (num: number) => string;
    seasonBegunDesc: string;
    seasonStartedTitle: (num: number) => string;
    seasonStartedDesc: string;
    expSummaryTitle: (source: string, gen: number, szn: number) => string;
    dailyCapReachedTitle: string;
    dailyCapReachedDesc: string;
    dailyCapNotePrefix: string;
    prestigeTitle: (roman: string) => string;
    prestigeDesc: string;
    levelUpFpTitle: (fp: number) => string;
    boostFpNote: (fp: number) => string;
    cratesEarnedTitle: (count: number) => string;
    cratesEarnedMilestoneDesc: (star2: number, star3: number) => string;
    cratesEarnedNormalDesc: string;
    pomodoroCompleteSource: (mins: number) => string;
    pomodoroLinkedNote: (title: string) => string;
    pomodoroStreakNote: string;
    bankedMinsNote: (mins: number) => string;
    tasksCompleteSource: string;
    tasksStreakNote: string;
    dailyStarsUnlocked: (tier: number) => string;
    dailyStarsStreakNote: string;
    dailyStarsUpgradedNote: (tier: number) => string;
    alreadyStarTitle: (stars: number) => string;
    alreadyStarDesc: string;
    studyHubRewardSource: (stars: number) => string;
    studyHubStreakNote: string;
    upgradedToStarsNote: (stars: number) => string;
    tierUpTitle: (name: string, tier: number) => string;
    tierUpDesc: (count: number, max: number) => string;
    awakenedTitle: (name: string) => string;
    awakenedDesc: string;
    overflowTitle: (name: string, exp: number) => string;
    overflowDesc: (copies: number) => string;
  };
  cosmeticInspector: {
    modalTitle: string;
    inspectBtn: string;
    previewStageLabel: string;
    statusUnlocked: string;
    statusEquipped: string;
    statusPreviewLocked: string;
    crateSourceTitle: string;
    crateSourceDesc: string;
    exclusiveSourceTitle: string;
    previewTierHeading: string;
    tierRoadmapHeading: string;
    yourCopies: (count: number, max: number) => string;
    yourTop3Finishes: (label: string) => string;
    equipsAtActualTier: (tierRoman: string) => string;
    reachedBadge: string;
    lockedTierBadge: string;
    lockedOpenCratesBtn: string;
    overflowRuleTitle: string;
    overflowRuleDesc: (exp: number, rarityLabel: string) => string;
    crateRoadmap: Array<{
      tier: 1 | 2 | 3 | 4 | 5;
      req: string;
      desc: string;
    }>;
    crateFrameRoadmap: Array<{
      tier: 1 | 2 | 3 | 4 | 5;
      req: string;
      desc: string;
    }>;
    crateNameColorRoadmap: Array<{
      tier: 1 | 2 | 3 | 4 | 5;
      req: string;
      desc: string;
    }>;
    top3Roadmap: Array<{
      tier: 1 | 2 | 3 | 4 | 5;
      req: string;
      desc: string;
    }>;
  };
  inbox: {
    headerBtn: string;
    headerAria: string;
    modalTitle: string;
    modalSubtitle: string;
    tabAll: string;
    tabCode: string;
    tabGift: string;
    tabTopup: string;
    sourceCode: string;
    sourceGift: string;
    sourceTopup: string;
    claimBtn: string;
    claimAllBtn: (count: number) => string;
    claimedBadge: string;
    claiming: string;
    emptyTitle: string;
    emptyBody: string;
    guestTitle: string;
    guestBody: string;
    signInBtn: string;
    firstTrialTrioChip: string;
    generalExpChip: (exp: number) => string;
    crateChip: (count: number, star: 1 | 2 | 3) => string;
    subChip: (tier: SubscriptionTier, days: number) => string;
    compGeneralChip: (exp: number) => string;
    compTrackChip: (exp: number) => string;
    top3AwardedChip: string;
    claimedToastTitle: string;
    claimedAllToastTitle: (count: number) => string;
    claimedToastDesc: (
      crates: number,
      genExp: number,
      firstTrial: boolean,
      subSummary?: string | null
    ) => string;
    generalOnlyNote: string;
  };
  redeemCode: {
    title: string;
    subtitle: string;
    placeholder: string;
    redeemBtn: string;
    redeeming: string;
    signInRequired: string;
    successTitle: string;
    successBody: string;
    openInboxBtn: string;
    errors: {
      INVALID_CODE: string;
      INACTIVE: string;
      NOT_STARTED: string;
      EXPIRED: string;
      MAX_USES_REACHED: string;
      ALREADY_REDEEMED: string;
      UNAUTHENTICATED: string;
    };
  };
  ownerPromoCodes: {
    tabRoster: string;
    tabOrders: string;
    tabStoreSettings: string;
    tabDirectGift: string;
    tabPromoCodes: string;
    createTitle: string;
    createSubtitle: string;
    codeLabel: string;
    codePlaceholder: string;
    titleEnLabel: string;
    titleEnPlaceholder: string;
    titleArLabel: string;
    titleArPlaceholder: string;
    star1Label: string;
    star2Label: string;
    star3Label: string;
    genExpUnitsLabel: string;
    genExpPreview: (totalExp: number) => string;
    standardSubDaysLabel: string;
    standardSubOnlyNote: string;
    standardSubChip: (days: number) => string;
    startsAtLabel: string;
    expiresAtLabel: string;
    maxUsesLabel: string;
    maxUsesPlaceholder: string;
    createBtn: string;
    creating: string;
    listTitle: (count: number) => string;
    emptyList: string;
    usesLabel: (used: number, max: number | null) => string;
    windowAny: string;
    statusActive: string;
    statusScheduled: string;
    statusExpired: string;
    statusMaxed: string;
    statusDisabled: string;
    enableBtn: string;
    disableBtn: string;
    deleteBtn: string;
    confirmDelete: string;
    rewardRequiredErr: string;
  };
  topUp: {
    badge: string;
    title: string;
    subtitle: string;
    activeSubLabel: (tier: SubscriptionTier, daysLeft: number) => string;
    currencyEgp: string;
    currencyUsd: string;
    trustBannerTitle: string;
    trustBannerBody: string;
    storeClosedTitle: string;
    storeClosedBody: string;
    subsSectionTitle: string;
    subsSectionSub: string;
    monthly: string;
    yearly: string;
    yearlySavings: string;
    perMonth: string;
    perYear: string;
    oneTime: string;
    subBenefits: {
      standard: string[];
      premium: string[];
      legendary: string[];
    };
    cratesSectionTitle: string;
    cratesSectionSub: string;
    buyBtn: string;
    signInToBuy: string;
    myOrdersTitle: string;
    noOrdersYet: string;
    statusPending: string;
    statusApproved: string;
    statusRejected: string;
    rejectedReasonPrefix: string;
    openInboxBtn: string;
    checkoutTitle: string;
    instapayStep1: string;
    openInstapayBtn: string;
    instapayNotSet: string;
    instapayRefLabel: string;
    instapayRefPlaceholder: string;
    receiptLabel: string;
    receiptHint: string;
    submitOrderBtn: string;
    submittingOrder: string;
    orderSubmittedTitle: string;
    orderSubmittedDesc: string;
    loop2Badge: (loop: 1 | 2, level: number, max: number) => string;
    topUpShortcutBtn: string;
  };
  avatar: {
    changeBtn: string;
    pause3d: string;
    resume3d: string;
    modalTitle: string;
    modalSubtitle: string;
    filterAll: string;
    filterMale: string;
    filterFemale: string;
    freeFirstPick: string;
    cooldownActive: (time: string) => string;
    weeklySwitchReady: string;
    selectedBadge: string;
    lockedBadge: string;
    confirmBtn: string;
    confirmFreeBtn: string;
    dragHint: string;
    auraTierLabel: (boost: number) => string;
    comingSoonBanner: string;
    switchedToastTitle: string;
    switchedToastDesc: (name: string) => string;
    cooldownToastTitle: string;
    cooldownToastDesc: (time: string) => string;
    tabCharacters: string;
    tabAuras: string;
    auraSectionTitle: string;
    auraSectionSubtitle: string;
    auraPillLabel: string;
    auraOffShort: string;
    auraAutoTitle: string;
    auraAutoDesc: string;
    auraNoneTitle: string;
    auraNoneDesc: string;
    auraStatusEquipped: string;
    auraStatusActiveAuto: string;
    auraStatusUnlocked: string;
    auraStatusLocked: string;
    auraEquipBtn: string;
    auraEquipShort: string;
    auraEquippedBtn: string;
    auraUseAutoBtn: string;
    auraDisableBtn: string;
    auraLockedBtn: (roman: string) => string;
    auraReqLabel: (roman: string, expTotal: string) => string;
    auraProgressNext: (nextRoman: string, currentExp: number) => string;
    auraAllUnlocked: string;
    auraHowToUnlockNote: string;
    auraEquippedToastTitle: string;
    auraEquippedToastAuto: (roman: string, name: string) => string;
    auraEquippedToastAutoPending: string;
    auraEquippedToastOff: string;
    auraEquippedToastTier: (roman: string, name: string) => string;
    auraLockedToastTitle: string;
    auraLockedToastDesc: (roman: string) => string;
    auraComingSoonTitle: string;
    auraComingSoonDesc: string;
  };
}

export const I18N: Record<Language, Translations> = {
  en: {
    common: {
      guide: "Guide",
      close: "Close",
      cancel: "Cancel",
      confirm: "Confirm",
      yes: "Yes",
      no: "No",
      save: "Save",
      delete: "Delete",
      delShort: "Del",
      refresh: "Refresh",
      loading: "Loading...",
      you: "You",
      guest: "Guest",
      owner: "Owner",
      admin: "Admin",
      promoter: "Promoter",
      firstTrial: "First Trial",
      boost: "Boost",
      today: "Today",
      newBadge: "NEW!",
      duplicate: "Duplicate",
      dupShort: "Dup",
      unlocked: "Unlocked",
      locked: "Locked",
      open: "OPEN",
      closed: "CLOSED",
      or: "or",
    },
    nav: {
      tagline: "Study RPG • Cloud",
      dashboard: "Dashboard",
      dashboardShort: "Home",
      studyHub: "Study Hub",
      studyHubShort: "Study",
      seasonCrates: "Seasons",
      seasonCratesShort: "Seasons",
      topUp: "Store",
      topUpShort: "Store",
      leaderboard: "Leaderboard",
      leaderboardShort: "Ranks",
      studyGroup: "Study Group",
      studyGroupShort: "Group",
      streakHistory: "Streak History",
      streakHistoryShort: "History",
      ownerPanel: "Owner Panel",
      ownerPanelShort: "Owner",
      localMode: "Local Mode",
      localShort: "Local",
      loading: "Loading...",
      syncing: "Syncing...",
      syncingShort: "Syncing",
      syncError: "Sync Error",
      offlinePending: "Offline — saved locally",
      offlineShort: "Offline",
      errorShort: "Error",
      synced: "Synced ✓",
      syncedShort: "Synced",
      clickToSync: "Click to sync now",
      signOut: "Sign Out",
      signInSync: "Sign In / Cloud Sync",
      dailyCap: "Daily Cap",
      openGuideAria: "Open Levelia Focus Guide",
      langToggleAria: "Switch language",
      downloadAndroidApk: "Download Android App (APK)",
      downloadAndroidApkShort: "APK",
      downloadAndroidApkSub: "Direct install for Android — auto-updates with every release.",
    },
    auth: {
      cloudSubtitle: "Cloud Sync & Live Leaderboard",
      closeAria: "Close auth dialog",
      signIn: "Sign In",
      signUp: "Sign Up",
      envMissingTitle: "Supabase Env Vars Missing",
      envMissingBody:
        "Running in Local Storage mode. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable cloud sync.",
      username: "Username",
      usernamePlaceholder: "e.g. shadow_scholar",
      usernameHint:
        "Use 3–20 letters, numbers or underscores.",
      password: "Password",
      passwordPlaceholder: "At least 6 characters",
      signingIn: "Signing in...",
      creatingAccount: "Creating account...",
      signInAndSync: "Sign In & Sync",
      createHeroAccount: "Create Hero Account",
      continueGuest: "Continue as Guest (Local Only)",
      authFailed: "Authentication failed.",
    },
    character: {
      editUsernameAria: "Edit username",
      saveUsernameAria: "Save username",
      cancelEditAria: "Cancel edit",
      editUsernameTitle: "Click to edit username",
      streakPomodoro: "Pomodoro",
      streakTasks: "Daily Tasks",
      streakStars: "Daily Stars",
      done: "Done",
      bestPrefix: "Best",
      generalLevel: "General Level",
      seasonPrefix: "Season",
      resetIn: "Reset in",
      generalResetHint: "Lv. 100 resets to Lv. 1 & grants",
      dailyExpCap: "Daily EXP Cap",
      maxed: "MAXED",
      global: "GLOBAL",
      capHitHint: "Cap hit — minutes & streaks still log.",
      genExpLeft: (n) => `${n} Gen EXP left today`,
      prestigeBoostTitle: (roman) => `Prestige Boost ${roman}`,
      starMeterAria: (stars) => `Daily stars ${stars} out of 5`,
      halfStarBanked: "+0.5★ Banked",
      rewarded: "Rewarded:",
      hintIfFreeOnly:
        "• If Free-only day · Max 1★ (add #DoNow / #DoNext / #Quick tasks to unlock up to 5★)",
      hintLessThan3: (max) =>
        `• Add 3+ core tasks (#DoNow / #DoNext / #Quick) to unlock up to 5★ today (current max: ${max}★)`,
      hintEmpty:
        "• Add 3+ core tasks (#DoNow / #DoNext / #Quick) to unlock up to 5★ today",
      top3Count: (n) => `Top 3 ×${n}`,
    },
    pomodoro: {
      title: "Pomodoro Arena",
      subtitleFocus:
        "+1 Gen EXP / 10 mins • First focus (≥10m) locks +10 Streak EXP",
      subtitleBreak: "Short recharge before your next quest block",
      focusLabel: (m) => `Focus ${m}m`,
      breakLabel: (m) => `Break ${m}m`,
      muteChime: "Mute completion chime",
      enableChime: "Enable completion chime",
      linkedTaskLabel: "Linked To-Do Task",
      sessionsBadge: (done, est, overtime) =>
        `${done}/${est} sessions${overtime ? " (Overtime)" : ""}`,
      freeFocusOption: "Free Focus (No linked task)",
      optionSessionsLeft: (done, est, remaining, overtime) =>
        `${done}/${est} sessions (${overtime ? "overtime" : `${remaining} left`})`,
      deepFocus: "Deep Focus",
      restMode: "Rest Mode",
      breakNoExp: "No EXP • Auto-returns to Focus",
      dailyStreakSecured: "Daily streak secured",
      firstFocusLocks: "1st focus (≥10m) locks +10 Streak EXP",
      start: "Start",
      resume: "Resume",
      pause: "Pause",
      reset: "Reset",
      focusDuration: "Focus Duration",
      breakDuration: "Break Duration",
      lockedMidSession: "Locked mid-session • Reset to edit",
      previewExp: (mins, exp, rem) =>
        `${mins}m → +${exp} Study EXP${rem > 0 ? ` • ${rem}m banked` : ""}`,
      rechargeTimer: "Recharge timer",
      bankedTitle: "Banked Study Minutes",
      bankedSubtitle:
        "Carries over across sessions toward your next +1 General EXP",
      bankedCounter: (mins) => `${mins}/10 mins banked`,
      todaySummary: (mins, sessions) =>
        `Today: ${mins}m (${sessions} ${sessions === 1 ? "session" : "sessions"})`,
    },
    tasks: {
      title: "Daily To-Do List",
      subtitle: "All done (≥1) = +10 Streak EXP • Drives Daily 0–5★ Meter",
      streakLocked: "Daily Tasks Streak locked in (+10 Gen EXP)",
      emptyHint:
        "Add 3+ core tasks (#DoNow / #DoNext / #Quick) to unlock up to 5★ today",
      leftForStreak: (n) => `${n} left for +10 Streak EXP`,
      ifFreeOnlyHint:
        "If Free-only day · Max 1★ (add #DoNow / #DoNext / #Quick tasks to unlock up to 5★)",
      addMoreCoreHint: (max) =>
        `Add 3+ core tasks (#DoNow / #DoNext / #Quick) to unlock up to 5★ today (current max: ${max}★)`,
      addPlaceholder: "Add a daily task...",
      add: "Add",
      estimatedLabel: "Estimated Focus Sessions (25m units)",
      sessionsValue: (n, mins) =>
        `${n} ${n === 1 ? "session" : "sessions"} (~${mins}m)`,
      listView: "List",
      matrixView: "Matrix",
      emptyTitle: "Your quest log is empty",
      emptyBody:
        "Add 3+ tasks to unlock up to 5★ today and link them to your Pomodoro timer.",
      early: "Early",
      onTarget: "On Target",
      overtime: "Overtime",
      doneIn: (done, est) =>
        `Done in ${done}/${est} ${est === 1 ? "session" : "sessions"}`,
      sessionCount: (done, est, overtime) =>
        `${done}/${est} ${est === 1 ? "session" : "sessions"}${
          overtime ? " • Overtime" : ""
        }`,
      focusBtn: "Focus",
      activeBtn: "Active",
      linkedTitle: "Currently linked to Pomodoro",
      linkTitle: "Link this task to Pomodoro",
      ifFreeRuleShort: "No ★ with core tasks · Max 1★ alone",
      emptyQuadrant: (q) => `No tasks in ${q} yet — tap + to add one.`,
      addToPlaceholder: (label) => `Add to ${label}...`,
      sessionsShort: "Sessions (25m)",
      switchPriorityTitle: (label, hashtag) =>
        `Switch priority to ${label} (${hashtag})`,
      archiveView: "Archive",
      archiveReadOnly: "Read-only",
      archiveEmptyTitle: "No archived days yet",
      archiveEmptyBody:
        "Completed and unfinished tasks from previous days will appear here automatically.",
      archiveCompletedBadge: (done, total) => `${done}/${total} done`,
      carryOverBtn: (n) =>
        `Carry over ${n} unfinished ${n === 1 ? "task" : "tasks"} from yesterday`,
      dismissCarryOver: "Dismiss for today",
      quadrants: {
        do: {
          label: "Do Now",
          subtitle: "Urgent & Important",
          hashtag: "#DoNow",
        },
        schedule: {
          label: "Do Next",
          subtitle: "Important, Not Urgent",
          hashtag: "#DoNext",
        },
        delegate: {
          label: "Quick",
          subtitle: "Urgent, Less Important",
          hashtag: "#Quick",
        },
        eliminate: {
          label: "If Free",
          subtitle: "Optional / Low Priority",
          hashtag: "#IfFree",
        },
      },
    },
    seasonCrates: {
      seasonBadge: (num) => `Season #${num} • 2x EXP`,
      title: "Season & Crates",
      subtitlePrefix:
        "100 Crates every Season: Lv. 1 free gift, 96 Standard (1★),",
      milestoneHighlight: "3 Guaranteed 2★ (Lv. 25/50/75) & 1 Guaranteed 3★ (Lv. 100)",
      subtitleSuffix: ".",
      weeklyResetIn: "Weekly Reset In",
      seasonLv: (lv) => `Season Lv. ${lv}`,
      totalSznExp: (exp) => `${exp} total SZN EXP`,
      queueTitle: "Unopened Crates Queue",
      queueSubtitle: (total, star1, star2, star3) =>
        `${total} waiting (${star1} × 1★ • ${star2} × 2★ • ${star3} × 3★)`,
      openNext: "Open Next Crate",
      openNextRemaining: (remaining) => `Open Next Crate (${remaining} left)`,
      openAll: (count) => `Open All (${count})`,
      equipped: "Equipped",
      equipNow: "Equip Now",
      equip: "Equip",
      equippedShort: "On",
      haulTitle: (count) => `Opened ${count} Crates — Loot Haul`,
      noCratesTitle: "No unopened crates in your queue",
      noCratesBody:
        "Earn Season EXP (2x rate!) from Pomodoro sessions, Daily Tasks, or Daily Stars to unlock more 1★ / 2★ / 3★ crates.",
      star1Crate: "1★ Standard",
      star2Crate: "2★ Guaranteed",
      star3Crate: "3★ Jackpot",
      starterGiftLabel: "Lv. 1 Free Gift",
      inboxGiftLabel: "Inbox Reward",
      lvReward: (lv) => `Lv. ${lv} Reward`,
      milestoneFreeLabel: "Free 1★",
      revealModalTitle: "Crate Opening Reveal",
      jackpotTag: "JACKPOT",
      crateTag: "CRATE",
      skipAnim: "Skip",
      upgradedBadge: "UPGRADE!",
      openingRolling: "Rolling star upgrade...",
      fallbackCascadeBadge: "Anti-Max Cascade",
      rolloverHeading: (count) => `Rollover Distribution (${count} items)`,
      overflowGeneralOnlyNote: (copies) =>
        `${copies} excess ${copies === 1 ? "copy" : "copies"} converted to General EXP ONLY (0 Season EXP).`,
      oddsTitle: "3-Star Crate Odds, Copies & General-Only Overflow",
      star1OddsLine: "1★ Standard (80% 1★ / 18% → 2★ / 2% → 3★): 1 copy • C 60% / R 25% / E 12% / L 3%",
      star2OddsLine: "2★ Guaranteed (90% 2★ / 10% → 3★): C 7 (30%) / R 4 (30%) / E 2 (30%) / L 1 (10%)",
      star3OddsLine: "3★ Jackpot (100% 3★): C 30 (15%) / R 18 (15%) / E 9 (15%) / L 4 (55%)",
      antiMaxOddsNote:
        "3★ Anti-Max redistributes maxed C/R/E weight equally & cascades maxed Legendary (E9 → R18 → C30 → +40 Gen EXP). Overflow: +2 C / +3 R / +5 E / +10 L General EXP ONLY.",
      loop1Toggle: "Loop 1 (Lv. 1–100)",
      loop2Toggle: "Loop 2",
      loop2LockedMsg:
        "Unlocks after completing Loop 1 (Lv. 100) for Premium Pass (up to Lv. 50) or Legendary Pass (up to Lv. 100) subscribers.",
      loop2CompleteLoop1First: "Complete Loop 1 (Lv. 100) to enter Loop 2.",
      goToTreasuryBtn: "Go to The Treasury",
      legendaryPassBadge: "Legendary Pass",
      wardrobeAndPacksTitle: "Wardrobe & Packs",
      unclaimedCratesBanner: (count) => `Unclaimed Crates (${count})`,
      dropRatesModalTitle: "Crate Drop Rates",
      exclusivePacksLabel: "Exclusive Packs",
      openSingleShort: "Open",
      openAllShort: "Open All",
      seasonPassHeading: "Season Pass",
      redeemCodeShort: "Redeem Code",
      openCratesCount: (count) => `Open Crates (${count})`,
      nextMilestoneLabel: "Next Milestone",
      nextRewardLabel: "Next Reward",
      levelsLeft: (n) => `${n} ${n === 1 ? "level" : "levels"} left`,
      myLevelBtn: "My Level",
      stateReady: "Ready",
      stateClaimed: "Claimed",
      stateLocked: "Locked",
      jackpotLabel: "Jackpot",
      seasonCompleteLabel: "Track Complete",
      unlockedFraction: (owned, total) => `${owned} / ${total} Unlocked`,
      resetsInLabel: "Resets in",
      evolutionGuideTitle: "Evolution Guide",
      evolutionGuideSubtitle:
        "Duplicate copies evolve crate cosmetics from Tier I to Tier V.",
      evolutionPreviewNote:
        "Tapping locked tiers previews their visual style without unlocking or equipping them.",
      evolutionExceptionsTitle: "Exceptions & Overflow",
      evolutionExceptionsBody:
        "Top 3 Exclusive cosmetics evolve via Leaderboard Top 3 finishes (1–9, 10–24, 25–50, 51–100, 100+). Other Exclusive Packs are single-tier. Copies past 100/100 convert to General EXP (+2 Common, +3 Rare, +5 Epic, +10 Legendary).",
      previewingTierBadge: (roman) => `Previewing Tier ${roman}`,
      liveProfilePreviewAria: "Live Profile Preview",
      rarities: {
        common: "Common",
        rare: "Rare",
        epic: "Epic",
        legendary: "Legendary",
      },
      exclusiveBadge: "Exclusive & Prestige • Never in Crates",
      exclusiveTitle: "Exclusive Cosmetic Trios",
      exclusiveSubtitle:
        "Each trio includes a matching Title, Avatar Frame, and Name Color. Locked trios remain visible for everyone to preview.",
      yourTier: (tierLabel, count) =>
        `Your Tier: ${tierLabel} (${count} finishes)`,
      previewing: (tierLabel) => `Previewing: ${tierLabel}`,
      toNextTier: (current, next) => `${current}/${next} to next tier`,
      slotTitle: "Title",
      slotFrame: "Frame",
      slotColor: "Color",
      equipFullTrio: "Equip Full Trio",
      fullTrioEquipped: "Full Trio Equipped ✓",
      eventClosed: "Event Closed",
      trios: {
        owner: {
          tagline: "Forged for the Site Owner",
          unlockCondition: "Exclusive to the Site Owner",
        },
        admin: {
          tagline: "Assigned to Platform Moderators",
          unlockCondition: "Be an Admin",
        },
        promoter: {
          tagline: "Rewarded to Official Website Promoters",
          unlockCondition: "Official Site Promoter",
        },
        top3: {
          tagline: "Evolves across 5 apex tiers with Top 3 finishes (up to 100+)",
          unlockCondition:
            "Finish Top 3 in a Weekly Season — Evolves across 5 tiers (up to 100+)",
        },
        firstTrial: {
          tagline: "Calm frosted-platinum edition for early pioneers",
          unlockCondition: "Join during the First Trial",
        },
      },
      wardrobeTitle: "Crate Wardrobe",
      wardrobeSubtitle: (ownedCount) =>
        `Equipped cosmetics immediately style your Character Card and Live Leaderboard row. (${ownedCount} unlocked from crates)`,
      tabTitles: "Titles",
      tabFrames: "Avatar Frames",
      tabColors: "Name Colors",
      lockedCrateHint: "Locked • Open Season Crates",
      tierLabel: (tier) => `Tier ${["I", "II", "III", "IV", "V"][Math.max(0, Math.min(4, tier - 1))]}`,
      maxTierBadge: "Tier V • MAX",
      copiesCounter: (count, max) => `${count} / ${max}`,
      tierUpBanner: (tier) =>
        `TIER ${["I", "II", "III", "IV", "V"][Math.max(0, Math.min(4, tier - 1))]} UNLOCKED!`,
      awakenedMaxBanner: "AWAKENED! TIER V MAX (100/100)",
      overflowExpNote: (exp) => `MAX (100/100) · +${exp} Overflow EXP`,
      top3TiersHint: "1–9 • 10–24 • 25–50 • 51–100 • 100+",
    },
    leaderboard: {
      demoOfflinePrefix: "Demo Mode (Offline / Setup Pending)",
      demoOfflineBody:
        "Showing sample rivals until Supabase tables are reachable.",
      demoModePrefix: "Demo Mode",
      demoModeBody: "Sign in to join Live Rankings.",
      signIn: "Sign In",
      arenaBadge: "Arena Rankings",
      liveSupabase: (seasonId) => `Live Supabase • ${seasonId}`,
      sampleRivals: "Sample Rivals",
      title: "Leaderboard",
      liveSubtitle: "Real-time rankings synced from Supabase profiles.",
      demoSubtitle:
        "Your equipped Title, Avatar Frame, Name Color, and Boost badge reflect live.",
      yourRank: "Your Rank",
      ofPlayers: (count) =>
        `of ${count} ${count === 1 ? "player" : "players"}`,
      weeklySeason: "Weekly Season",
      monthlyGeneral: "Monthly General",
      yearlyGeneral: "Annual General",
      allTimeGeneral: "Annual General",
      dailyCapBadge: (cap) => `Fair Cap: ${cap} EXP/day`,
      periodResetIn: "Resets in",
      rankTieHint: "RANK(): Ties share the exact same rank & reward",
      colRank: "Rank",
      colPlayer: "Player",
      colBoost: "Boost",
      colStreak: "Streak",
      colSeasonLevel: "Season Level",
      colGeneralLevel: "General Level",
      colPeriodExp: "Period EXP",
      loadingLive: "Loading live rankings...",
      emptySeason:
        "No players ranked for this period yet. Earn EXP to claim #1!",
      base: "Base",
      rewardStatusWeeklyTitle: "Your Weekly Reward Status",
      rewardStatusMonthlyTitle: "Your Monthly Reward Status",
      yourCurrentReward: "Currently Qualified",
      notQualifiedYet: "Not yet qualified — keep studying!",
      nextBracketHint: (label, expNeed, rankNeed) => {
        const parts: string[] = [];
        if (expNeed > 0) parts.push(`+${expNeed} EXP`);
        if (rankNeed > 0) parts.push(`climb ${rankNeed} ${rankNeed === 1 ? "rank" : "ranks"}`);
        return `Next (${label}): ${parts.join(" & ")}`;
      },
      highestBracketReached: "Highest reward bracket qualified!",
      showRewardsTable: "View Full Rewards & Min-EXP Table",
      hideRewardsTable: "Hide Rewards Table",
      tableColBracket: "Rank (RANK())",
      tableColMinExp: "Min EXP",
      tableColReward: "Reward",
      tableFallbackNoteWeekly:
        "Smart Downward Fallback: If you miss your rank's Min EXP, you receive the highest lower bracket whose Min EXP you meet. Below 100 EXP or Rank > 10,000 = no reward.",
      tableFallbackNoteMonthly:
        "Smart Downward Fallback: Study General EXP ONLY (100/day cap; Overflow/Promo/Gift excluded). If you miss your rank's Min EXP, you drop to the highest lower bracket satisfied. Below 200 EXP or Rank > 10,000 = no reward.",
      qualifiedBadge: "Qualified",
      rank3ExclusiveNote: "100 crates are for Rank #3 ONLY",
      weeklyTop3NoCratesNote: "Ranks #1–#3 receive Top 3 status ONLY (0 crates)",
      settleMonthlyBtn: "Settle Monthly Rewards",
      settleWeeklyBtn: "Settle Weekly Rewards",
      settlementHistoryTitle: "Recent Leaderboard Settlements",
      settledRewardsCount: (count) => `${count} rewarded`,
      ranksHeading: "Ranks",
      sampleInlineNotice: "Sample rankings · Sign in to compete",
      viewRewardsBtn: "View Rewards",
      rewardsShortBtn: "Rewards",
      guideTitle: "How Ranking Works",
      guideRankingLabel: "Ranking",
      guideRankingBody: "Earn EXP through studying and tasks to climb the board.",
      guideTiesLabel: "Ties",
      guideTiesBody: "Players with equal scores share the same rank and reward.",
      guideDailyLimitLabel: "Daily Limit",
      guideDailyLimitBody: (period, cap) =>
        period === "weekly_season"
          ? `Up to ${cap} Season EXP counts toward your ranking each day.`
          : `Up to ${cap} General EXP counts toward your ranking each day.`,
      guideRewardsLabel: "Rewards",
      guideRewardsBody: "Meet both the rank and minimum EXP requirements to qualify.",
      guideLowerBracketLabel: "Lower Reward Brackets",
      guideLowerBracketBody:
        "If you miss a bracket's EXP requirement, you receive the highest lower reward you qualify for.",
      guideResetLabel: "Reset",
      guideResetBody: (period) =>
        period === "weekly_season"
          ? "Weekly Season rankings reset every week."
          : period === "monthly_general"
          ? "Monthly General rankings reset at the end of each month."
          : "Annual General rankings reset at the end of each year.",
      guideTop3Label: "Top 3",
      guideTop3Body: (period) =>
        period === "weekly_season"
          ? "Ranks #1–#3 earn Top 3 status and Focus Points."
          : period === "monthly_general"
          ? "Top 3 earn exclusive rewards; the 100-crate prize is for Rank #3 only."
          : "Top finishers hold prestigious annual standing.",
      top3SharedNoteWeekly:
        "Ranks #1–#3 earn Top 3 status and Focus Points when meeting the minimum EXP requirement. Below minimum EXP or past Rank 10,000 earns no reward.",
      top3SharedNoteMonthly:
        "The 100-crate bonus is exclusive to Rank #3. Below minimum EXP or past Rank 10,000 earns no reward.",
      scrollToMyRankAria: "Jump to your rank",
      tiedBadge: "Tie",
    },
    history: {
      title: "Streak History",
      subtitle:
        "Daily ledger of EXP earned, focused minutes, streak locks, and Daily Stars.",
      allTimeExp: "All-Time EXP",
      focusedTime: "Focused Time",
      sessionsLogged: (n) =>
        `${n} ${n === 1 ? "session" : "sessions"} logged`,
      activeDays: "Active Days",
      bestPomo: (d) => `Best Pomo: ${d}d`,
      totalStars: "Total Stars",
      bestStars: (d) => `Best Stars: ${d}d`,
      last14Days: "Last 14 Days Activity",
      dailyCapLabel: (cap) => `Daily Cap: ${cap} Gen EXP`,
      dailyLog: "Daily Log",
      dayFocusMeta: (mins, sessions) => `${mins}m focused • ${sessions} pomo`,
      pomoPill: "Pomo",
      tasksPill: "Tasks",
      downloadCardBtn: "Download Card",
      generatingCard: "Generating PNG...",
      downloadSuccess: "Flex Card saved!",
      downloadError: "Could not export card. Please try again.",
      viewDailyLogBtn: "View Daily Log",
      hideDailyLogBtn: "Hide Daily Log",
      currentStreakHighlight: "Focus Streak",
      allTimeStatsTag: "All-Time Record",
    },
    studyHub: {
      optionalBadge: "Unified Study Library",
      title: "Study Hub",
      subtitleBefore: "Organize lectures, question banks, and",
      subtitleHighlight: "Today's Study",
      subtitleAfter: "in one workspace.",
      importAdjustBtn: "Upload .json / Prompt",
      todayProgress: "Today's Study Progress",
      itemsCount: (done, total) => `${done} / ${total} items`,
      breakdown: (cQ, tQ, cP, tP) => `(${cQ}/${tQ} MCQs • ${cP}/${tP} Pages)`,
      mcqsHub: "MCQs Hub",
      notesHub: "Study Material Hub",
      newFolder: "New Folder",
      newFolderPlaceholder: (isMcq) =>
        `New ${isMcq ? "MCQs" : "Study"} folder name (e.g. Part 2, Cardiology)...`,
      create: "Create",
      cancel: "Cancel",
      allFilter: (n) => `All (${n})`,
      todayTargets: (n) => `Today's Targets (${n})`,
      deleteFolderPrompt: (name) => `Delete "${name}"?`,
      emptySectionTitle: (isMcq) =>
        `No ${isMcq ? "MCQ packs" : "Study Material"} imported yet`,
      emptyFilterTitle: "No files match this filter",
      emptySectionBody:
        "Load the Sample Today's Pack to preview the MCQ & Notes viewers, or copy an AI Adjust Prompt to convert your own PDF.",
      emptyFilterBody:
        "Switch back to 'All' or import a new pack into this folder.",
      loadSampleBtn: "Load Sample Today's Pack",
      copyPromptBtn: "Copy Adjust Prompt",
      importJsonBtn: "Upload .json File",
      todayBadge: "Today",
      archivedBadge: "Archived",
      toggleTodayTitle: (isToday) =>
        isToday
          ? "Click to archive out of Today's Target"
          : "Click to assign to Today's Target",
      answeredCount: (done, total) => `${done}/${total} answered`,
      pagesCount: (done, total) => `${done}/${total} pages`,
      accSuffix: (pct) => `${pct}% acc`,
      openMcqPack: "Open MCQ Pack",
      openNotes: "Open Notes",
      modalTitle: "Import / Adjust Prompt",
      modalSubtitle:
        "Upload strict JSON packs or copy AI prompts to convert any PDF.",
      tabImport: "Import JSON",
      tabPrompts: "Copy Adjust Prompt",
      dropHint: "Upload or drop a .json file here (recommended)",
      dropSubHint:
        'Supports MCQ Packs (type: "mcq") & Study Material (type: "study") with no size limit',
      chooseJson: "Upload .json File",
      orPaste: "Or Paste JSON Directly (unlimited length)",
      clear: "Clear",
      validDetected: (isMcq, title) =>
        `Valid ${isMcq ? "MCQ Pack" : "Study Material"} Detected: "${title}"`,
      validCount: (isMcq, count) =>
        isMcq
          ? `${count} questions ready to import into MCQs Hub.`
          : `${count} pages ready to import into Study Material Hub.`,
      validationErrors: "Validation Errors",
      targetFolder: (isMcq) =>
        `Target Folder (${isMcq ? "MCQs Hub" : "Study Hub"})`,
      newBtn: "New",
      folderPlaceholder: "Folder name...",
      addBtn: "Add",
      autoCreatedFolder: "Part 1 (auto-created)",
      setTodayTitle: "Set as Today's Target",
      setTodaySubtitle: "Counts toward today's optional progress bar",
      mcqPromptTitle: "MCQ Pack JSON Prompt",
      studyPromptTitle: "Study Material JSON Prompt",
      copied: "Copied ✓",
      copyPrompt: "Copy Prompt",
      importPack: "Import Pack",
      backToHub: "Back to Study Hub",
      todayTargetActive: "Today's Target",
      setAsToday: "Set as Today",
      singleMode: "Single",
      allListMode: "All List",
      answeredStat: "Answered:",
      scoreStat: "Score:",
      starsStayEarned: "Stars stay earned.",
      confirmReset: "Confirm Reset",
      resetAttempts: "Reset Attempts",
      questionOf: (idx, total) => `Question ${idx} / ${total}`,
      correct: "Correct",
      incorrect: "Incorrect",
      explanation: "Explanation",
      highYield: "High-Yield Pearl",
      prev: "Prev",
      nextQuestion: "Next Question",
      next: "Next",
      pagesFinished: (done, total) => `${done}/${total} Pages Finished`,
      readingPages: "Reading Pages",
      pgShort: (num) => `Pg ${num}`,
      pageOf: (num, total) => `Page ${num} of ${total}`,
      finished: "Finished",
      pageFinishedBtn: "Page Finished ✓",
      markPageFinishedBtn: "Mark Page Finished",
      defaultHighYield: "High-Yield Pearl",
      defaultWarning: "Watch Out",
      defaultInfo: "Key Note",
      defaultMnemonic: "Mnemonic Anchor",
    },
    ownerPanel: {
      restrictedTitle: "Owner Access Required",
      restrictedBody:
        "This command center is strictly restricted to the Site Owner.",
      badge: "Owner Command Center",
      title: "Owner Panel",
      subtitle:
        "Manage Admin roles, Promoter badges, Top 3 evolutions, weekly crowning, and server-authoritative resets.",
      crownConfirm: (seasonId) => `Crown ${seasonId}?`,
      awardedBadge: (seasonId) => `${seasonId} Awarded ✓`,
      awardTop3Btn: (seasonId) => `Award ${seasonId} Top 3`,
      firstTrialCardTitle: "First Trial Registration Gift",
      firstTrialOpenDesc:
        "Every newly registered account automatically receives the calm frosted-platinum First Trial Trio (Title, Frame, Name Color).",
      firstTrialClosedDesc:
        "Event is closed — future sign-ups will no longer receive the First Trial Trio. Existing First Trial members keep it permanently.",
      updating: "Updating...",
      closeFirstTrial: "Close First Trial",
      reopenFirstTrial: "Reopen First Trial",
      searchPlaceholder: "Search users by username...",
      registeredUsers: (count) =>
        `${count} registered ${count === 1 ? "user" : "users"}`,
      loadingPlayers: "Loading players...",
      revokeAdmin: "Revoke Admin",
      grantAdmin: "Grant Admin",
      promoterOn: "Promoter ✓",
      promoterOff: "Promoter",
      firstTrialOn: "First Trial ✓",
      firstTrialOff: "First Trial",
      resetPrompt: "Reset?",
      forceReset: "Force Reset",
      awardedHistoryTitle: "Awarded Seasons History",
      noTop3Finishes: "No Top 3 finishes",
    },
    toasts: {
      dismissAria: "Dismiss notification",
      seasonBegunTitle: (num) => `Season ${num} Has Begun!`,
      seasonBegunDesc:
        "Weekly Season Level reset to 1. Your crates and gear are safe.",
      seasonStartedTitle: (num) => `Season ${num} Started!`,
      seasonStartedDesc:
        "Weekly UTC cycle rolled over. Weekly Season Level reset to 1.",
      expSummaryTitle: (source, gen, szn) =>
        `${source}: +${gen} Gen / +${szn} Season EXP`,
      dailyCapReachedTitle: "Daily EXP Cap Reached (100/100)",
      dailyCapReachedDesc: "Streaks & focus minutes still logged normally.",
      dailyCapNotePrefix: "Daily Cap reached (100/100).",
      prestigeTitle: (roman) => `Prestige! Character Boost ${roman} Gained!`,
      prestigeDesc: "Reached Lv. 100 General — prestige aura upgraded.",
      levelUpFpTitle: (fp) => `Level Up! +${fp} FP`,
      boostFpNote: (fp) => `Character Boost! +${fp} FP`,
      cratesEarnedTitle: (count) =>
        `Earned ${count} Season ${count === 1 ? "Crate" : "Crates"}!`,
      cratesEarnedMilestoneDesc: (star2, star3) => {
        const parts: string[] = [];
        if (star3 > 0) parts.push(`${star3} Guaranteed 3★ Jackpot`);
        if (star2 > 0) parts.push(`${star2} Guaranteed 2★`);
        return `Includes ${parts.join(" & ")}!`;
      },
      cratesEarnedNormalDesc: "Visit Season & Crates to open your loot.",
      pomodoroCompleteSource: (mins) => `Pomodoro Complete (${mins}m)`,
      pomodoroLinkedNote: (title) => `Linked: ${title} (+1 session)`,
      pomodoroStreakNote: "🔥 Pomodoro Streak +1",
      bankedMinsNote: (mins) => `${mins}/10 mins banked`,
      tasksCompleteSource: "Daily Tasks Complete!",
      tasksStreakNote: "✅ Daily Tasks Streak locked in for today!",
      dailyStarsUnlocked: (tier) => `Daily Stars ${tier}★ Unlocked!`,
      dailyStarsStreakNote: "⭐ Daily Stars Streak +1",
      dailyStarsUpgradedNote: (tier) => `To-Do Stars upgraded to ${tier}/5★`,
      alreadyStarTitle: (stars) => `Already at ${stars}★ or higher today`,
      alreadyStarDesc: "Daily stars reset automatically tomorrow.",
      studyHubRewardSource: (stars) => `Daily Stars ${stars}★ Reward`,
      studyHubStreakNote: "⭐ Daily Stars Streak +1",
      upgradedToStarsNote: (stars) => `Upgraded to ${stars}/5 Stars`,
      tierUpTitle: (name, tier) =>
        `Cosmetic Evolved! ${name} → Tier ${["I", "II", "III", "IV", "V"][Math.max(0, Math.min(4, tier - 1))]}`,
      tierUpDesc: (count, max) =>
        `Reached ${count}/${max} copies — new visual tier unlocked!`,
      awakenedTitle: (name) => `AWAKENED! ${name} Hit Tier V MAX!`,
      awakenedDesc:
        "100/100 copies collected — pulsing rarity aura & shimmer unlocked!",
      overflowTitle: (name, exp) => `Overflow: +${exp} General EXP Only`,
      overflowDesc: (copies) =>
        `${copies} excess ${copies === 1 ? "copy" : "copies"} at 100/100 MAX — credited to General Level only (0 Season EXP).`,
    },
    cosmeticInspector: {
      modalTitle: "Cosmetic Inspector",
      inspectBtn: "Inspect / Preview",
      previewStageLabel: "Live Profile Preview",
      statusUnlocked: "Unlocked",
      statusEquipped: "Equipped",
      statusPreviewLocked: "Preview Only · Locked",
      crateSourceTitle: "Source: Season Crates",
      crateSourceDesc: "Drops from 1★ / 2★ / 3★ Season Crates. Exclusives never drop.",
      exclusiveSourceTitle: "Exclusive Unlock Requirement",
      previewTierHeading: "Preview Evolution Tier",
      tierRoadmapHeading: "Tier Roadmap & Requirements",
      yourCopies: (count, max) => `Your copies: ${count} / ${max}`,
      yourTop3Finishes: (label) => `Your Top 3 finishes: ${label}`,
      equipsAtActualTier: (tierRoman) =>
        `Previewing a locked tier — equipping applies your earned Tier ${tierRoman}.`,
      reachedBadge: "Reached",
      lockedTierBadge: "Locked",
      lockedOpenCratesBtn: "Locked · Open Crates to Unlock",
      overflowRuleTitle: "Overflow Duplicate EXP (100+ MAX)",
      overflowRuleDesc: (exp, rarityLabel) =>
        `Once at 100/100 MAX, every extra ${rarityLabel} duplicate converts into +${exp} General EXP.`,
      crateRoadmap: [
        {
          tier: 1,
          req: "1–9 copies",
          desc: "Base matte pill, thin border, clean humble finish.",
        },
        {
          tier: 2,
          req: "10–24 copies",
          desc: "Forged metallic border trim, satin sheen & II badge.",
        },
        {
          tier: 3,
          req: "25–50 copies",
          desc: "Empowered gradient, bevel highlight & static rarity glow.",
        },
        {
          tier: 4,
          req: "51–99 copies",
          desc: "Ascended double foil border, light-sweep shimmer & outer halo.",
        },
        {
          tier: 5,
          req: "100 copies (MAX)",
          desc: "Awakened rarity-matched pulsing aura, holographic sweep & V ★.",
        },
      ],
      crateFrameRoadmap: [
        {
          tier: 1,
          req: "1–9 copies",
          desc: "Clean base rarity ring with zero glow.",
        },
        {
          tier: 2,
          req: "10–24 copies",
          desc: "Forged metallic border with subtle sheen & II corner badge.",
        },
        {
          tier: 3,
          req: "25–50 copies",
          desc: "Multi-stop rarity gradient ring, inner highlight & static glow.",
        },
        {
          tier: 4,
          req: "51–99 copies",
          desc: "Double-ring prestige foil border, light sweep & strong halo.",
        },
        {
          tier: 5,
          req: "100 copies (MAX)",
          desc: "Awakened dual-layer pulsing aura, continuous shimmer & V ★.",
        },
      ],
      crateNameColorRoadmap: [
        {
          tier: 1,
          req: "1–9 copies",
          desc: "Clean base rarity username color.",
        },
        {
          tier: 2,
          req: "10–24 copies",
          desc: "Crisp two-tone metallic gradient text.",
        },
        {
          tier: 3,
          req: "25–50 copies",
          desc: "Rich multi-stop gradient text with static rarity glow.",
        },
        {
          tier: 4,
          req: "51–99 copies",
          desc: "Animated light-sweep shimmer across your name & stronger halo.",
        },
        {
          tier: 5,
          req: "100 copies (MAX)",
          desc: "Awakened animated gradient with pulsing rarity aura text-glow.",
        },
      ],
      top3Roadmap: [
        {
          tier: 1,
          req: "1–9 Top 3 finishes",
          desc: "Champion Bronze-Gold trio.",
        },
        {
          tier: 2,
          req: "10–24 Top 3 finishes",
          desc: "Radiant Sapphire Vanguard trio.",
        },
        {
          tier: 3,
          req: "25–50 Top 3 finishes",
          desc: "Imperial Plasma Violet Sovereign trio.",
        },
        {
          tier: 4,
          req: "51–100 Top 3 finishes",
          desc: "Prismatic Mythic Eternal Apex trio with light sweep.",
        },
        {
          tier: 5,
          req: "101+ Top 3 finishes (100+)",
          desc: "Apex Celestial Form with dual-layer pulsing aura & shimmer.",
        },
      ],
    },
    inbox: {
      headerBtn: "Inbox",
      headerAria: "Open Rewards Inbox",
      modalTitle: "Rewards Inbox",
      modalSubtitle: "Claim promo codes, app gifts, and future top-up rewards.",
      tabAll: "All",
      tabCode: "Codes",
      tabGift: "App Gifts",
      tabTopup: "Top-Up",
      sourceCode: "Code",
      sourceGift: "App Gift",
      sourceTopup: "Top-Up",
      claimBtn: "Claim",
      claimAllBtn: (count) => `Claim All (${count})`,
      claimedBadge: "Claimed ✓",
      claiming: "Claiming...",
      emptyTitle: "No messages here yet",
      emptyBody: "Redeem a promo code or check back for special Levelia Focus gifts.",
      guestTitle: "Sign in to access your Inbox",
      guestBody: "Rewards, promo codes, and First Trial gifts are verified per account.",
      signInBtn: "Sign In",
      firstTrialTrioChip: "First Trial Trio",
      generalExpChip: (exp) => `+${exp} General EXP`,
      crateChip: (count, star) => `${count}× ${star}★ Crate`,
      subChip: (tier, days) => {
        const label =
          tier === "legendary"
            ? "2× Legendary EXP"
            : tier === "premium"
            ? "2× Premium EXP"
            : "2× Standard EXP";
        return `${label} · ${days}d`;
      },
      compGeneralChip: (exp) => `+${exp} Comp General EXP`,
      compTrackChip: (exp) => `+${exp} Comp Track EXP`,
      top3AwardedChip: "Top 3 Prestige +1 (0 Crates)",
      claimedToastTitle: "Reward Claimed!",
      claimedAllToastTitle: (count) => `Claimed ${count} Inbox Rewards!`,
      claimedToastDesc: (crates, genExp, firstTrial, subSummary) => {
        const parts: string[] = [];
        if (crates > 0) parts.push(`${crates} ${crates === 1 ? "crate" : "crates"}`);
        if (genExp > 0) parts.push(`+${genExp} General EXP (0 Season EXP)`);
        if (subSummary) parts.push(subSummary);
        if (firstTrial) parts.push("First Trial Trio unlocked!");
        return parts.join(" • ") || "Saved to your account.";
      },
      generalOnlyNote: "General EXP & Track compensation never inflate Weekly Season rankings.",
    },
    redeemCode: {
      title: "Redeem Promo Code",
      subtitle: "Enter a promo code to deliver bonus crates or General EXP directly to your Inbox.",
      placeholder: "ENTER CODE (e.g. WELCOME2026)",
      redeemBtn: "Redeem",
      redeeming: "Checking...",
      signInRequired: "Please sign in to redeem promo codes.",
      successTitle: "Code Redeemed! Delivered to Inbox",
      successBody: "Open your Rewards Inbox to claim your gift.",
      openInboxBtn: "Open Inbox",
      errors: {
        INVALID_CODE: "Invalid code. Please check spelling and try again.",
        INACTIVE: "This code is currently disabled.",
        NOT_STARTED: "This code is not active yet.",
        EXPIRED: "This code has expired.",
        MAX_USES_REACHED: "This code has reached its redemption limit.",
        ALREADY_REDEEMED: "You have already redeemed this code.",
        UNAUTHENTICATED: "Please sign in to redeem promo codes.",
      },
    },
    ownerPromoCodes: {
      tabRoster: "Player Roster",
      tabOrders: "Top-Up Orders",
      tabStoreSettings: "Store Settings",
      tabDirectGift: "Direct Gift",
      tabPromoCodes: "Promo Codes",
      createTitle: "Create Promo Code",
      createSubtitle: "Owner-only generator. General EXP units multiply by 10 (General ONLY) and 2× days strictly grant Standard tier.",
      codeLabel: "Code Name",
      codePlaceholder: "e.g. RAMADAN26",
      titleEnLabel: "Sponsor / Gift Title (EN)",
      titleEnPlaceholder: "Optional English label",
      titleArLabel: "Sponsor / Gift Title (AR)",
      titleArPlaceholder: "عنوان عربي اختياري",
      star1Label: "1★ Crates",
      star2Label: "2★ Crates",
      star3Label: "3★ Crates",
      genExpUnitsLabel: "General EXP Units (×10)",
      genExpPreview: (totalExp) => `= +${totalExp} General EXP (0 Season EXP)`,
      standardSubDaysLabel: "2× Standard EXP (Days)",
      standardSubOnlyNote: "Promo codes grant Standard 2× ONLY (never Premium or Legendary).",
      standardSubChip: (days) => `2× Standard · ${days}d`,
      startsAtLabel: "Starts At (Optional)",
      expiresAtLabel: "Expires At (Optional)",
      maxUsesLabel: "Max Uses (Optional)",
      maxUsesPlaceholder: "Unlimited",
      createBtn: "Create Code",
      creating: "Creating...",
      listTitle: (count) => `All Promo Codes (${count})`,
      emptyList: "No promo codes created yet.",
      usesLabel: (used, max) => `${used} / ${max === null ? "∞" : max}`,
      windowAny: "Always active",
      statusActive: "Active",
      statusScheduled: "Scheduled",
      statusExpired: "Expired",
      statusMaxed: "Maxed",
      statusDisabled: "Disabled",
      enableBtn: "Enable",
      disableBtn: "Disable",
      deleteBtn: "Delete",
      confirmDelete: "Delete?",
      rewardRequiredErr: "Please add at least 1 crate, 1 General EXP unit (×10), or 1+ 2× Standard days.",
    },
    topUp: {
      badge: "InstaPay Store",
      title: "Top-Up & 2× EXP Subscriptions",
      subtitle: "Unlock faster progression, Loop 2 season crates, or instant 3★ Jackpot Crates — delivered safely to your Rewards Inbox.",
      activeSubLabel: (tier, daysLeft) => {
        const name =
          tier === "legendary"
            ? "2× Legendary"
            : tier === "premium"
            ? "2× Premium"
            : "2× Standard";
        return `${name} · ${daysLeft}d left`;
      },
      currencyEgp: "EGP ج.م",
      currencyUsd: "USD $",
      trustBannerTitle: "Fast Review & Pending-Window EXP Protection",
      trustBannerBody:
        "Orders are reviewed daily from 9:00 AM to 10:00 PM (usually within 5–30 minutes) and delivered immediately to your Inbox. Any order placed after 10:00 PM is approved the next morning — and if your package includes 2× EXP, you are automatically compensated with double EXP for everything you earned while waiting.",
      storeClosedTitle: "Store Temporarily Paused",
      storeClosedBody: "New purchases are paused right now. Please check back soon — existing subscriptions continue normally.",
      subsSectionTitle: "2× EXP Subscriptions",
      subsSectionSub: "2× General EXP (hits 100/day with 50 effort) & 2× Season Crate Track (400/day) while Weekly Leaderboard stays fairly capped at 200/day for everyone.",
      monthly: "Monthly",
      yearly: "Yearly",
      yearlySavings: "SAVE",
      perMonth: "/ 30 days",
      perYear: "/ 365 days",
      oneTime: "one-time",
      subBenefits: {
        standard: [
          "2× General EXP (hits 100/day cap with 50 base effort)",
          "2× Season Crate Track speed (400/day, Loop 1 Lv. 100 in 2.5 days)",
          "100 Season Crates max per week",
          "Weekly Leaderboard stays fair (200/day cap)",
        ],
        premium: [
          "Everything in Standard 2× EXP",
          "Unlocks Loop 2 Crates: Lv. 1–50 (+50 extra crates)",
          "150 Season Crates max per week",
          "Guaranteed 2★ crates at Loop 2 Lv. 25 & Lv. 50",
        ],
        legendary: [
          "Everything in Premium 2× EXP",
          "Full Loop 2 Crates: Lv. 1–100 (+100 extra crates)",
          "200 Season Crates max per week",
          "Guaranteed 2★ at Loop 2 Lv. 25/50/75 & 3★ Jackpot at Lv. 100",
        ],
      },
      cratesSectionTitle: "Instant 3★ Jackpot Crate Packs",
      cratesSectionSub: "Delivered directly to your Rewards Inbox upon approval.",
      buyBtn: "Order via InstaPay",
      signInToBuy: "Please sign in to place a top-up order.",
      myOrdersTitle: "My Orders",
      noOrdersYet: "You haven't placed any orders yet.",
      statusPending: "Pending Review",
      statusApproved: "Approved",
      statusRejected: "Rejected",
      rejectedReasonPrefix: "Reason:",
      openInboxBtn: "Claim in Inbox",
      checkoutTitle: "Complete InstaPay Transfer",
      instapayStep1: "Transfer the exact amount using the InstaPay link below, then enter your InstaPay username/reference and upload a clear receipt screenshot.",
      openInstapayBtn: "Open InstaPay Payment Link",
      instapayNotSet: "InstaPay payment link is not configured yet. Please contact the Owner.",
      instapayRefLabel: "Your InstaPay Handle or Reference #",
      instapayRefPlaceholder: "e.g. username@instapay or #123456",
      receiptLabel: "Transfer Receipt Screenshot (max 5 MB)",
      receiptHint: "Click to upload PNG, JPG, or WebP screenshot",
      submitOrderBtn: "Submit Order",
      submittingOrder: "Uploading...",
      orderSubmittedTitle: "Order Submitted!",
      orderSubmittedDesc: "We'll review your receipt shortly and deliver your reward to your Inbox.",
      loop2Badge: (loop, level, max) => `Loop ${loop} · Lv. ${level}/${max}`,
      topUpShortcutBtn: "Top-Up",
    },
    avatar: {
      changeBtn: "Change Avatar",
      pause3d: "Power Saver",
      resume3d: "Enable 3D",
      modalTitle: "Choose Your 3D Character",
      modalSubtitle:
        "Faceless low-poly RPG avatars. Auras unlock exclusively through Character Boosts.",
      filterAll: "All (6)",
      filterMale: "Male (3)",
      filterFemale: "Female · Modest (3)",
      freeFirstPick: "First pick is FREE (no cooldown)",
      cooldownActive: (time) => `Next switch available in ${time}`,
      weeklySwitchReady: "Weekly switch ready (1 per 7 days)",
      selectedBadge: "Equipped",
      lockedBadge: "Locked",
      confirmBtn: "Switch Character",
      confirmFreeBtn: "Confirm First Character",
      dragHint: "Drag to rotate 360°",
      auraTierLabel: (boost) =>
        boost >= 4
          ? `Celestial Aura · Boost ${boost}`
          : boost === 3
          ? "Golden-Indigo Aura · Boost III"
          : boost === 2
          ? "Dual Crystal Aura · Boost II"
          : boost === 1
          ? "Cyan Ring Aura · Boost I"
          : "Base Pedestal · Reach Boost I for Aura",
      comingSoonBanner:
        "More shop & event cartoon 3D characters coming soon!",
      switchedToastTitle: "Character Updated",
      switchedToastDesc: (name) => `Now representing ${name}.`,
      cooldownToastTitle: "Weekly Cooldown Active",
      cooldownToastDesc: (time) =>
        `You can switch characters again in ${time}.`,
      tabCharacters: "Characters",
      tabAuras: "Auras",
      auraSectionTitle: "Boost Auras",
      auraSectionSubtitle:
        "Preview all 10 prestige tiers live and equip any unlocked Aura.",
      auraPillLabel: "Aura",
      auraOffShort: "Off",
      auraAutoTitle: "Auto (Highest)",
      auraAutoDesc:
        "Always equips your highest unlocked Aura automatically as you boost.",
      auraNoneTitle: "None (Off)",
      auraNoneDesc:
        "Hide the 3D Aura effect while keeping your Boost rank badge.",
      auraStatusEquipped: "Equipped",
      auraStatusActiveAuto: "Active · Auto",
      auraStatusUnlocked: "Unlocked",
      auraStatusLocked: "Locked",
      auraEquipBtn: "Equip Aura",
      auraEquipShort: "Equip",
      auraEquippedBtn: "Equipped",
      auraUseAutoBtn: "Use Auto (Highest)",
      auraDisableBtn: "Hide Aura (Off)",
      auraLockedBtn: (roman) => `Locked · Requires Boost ${roman}`,
      auraReqLabel: (roman, expTotal) =>
        `Requires Boost ${roman} · ${expTotal} General EXP`,
      auraProgressNext: (nextRoman, currentExp) =>
        `Next tier: Boost ${nextRoman} (${currentExp}/1,000 EXP)`,
      auraAllUnlocked: "All 10 Boost Auras unlocked!",
      auraHowToUnlockNote:
        "Auras unlock strictly through Character Boost progression (every 100 General Levels) and are never sold.",
      auraEquippedToastTitle: "Aura Updated",
      auraEquippedToastAuto: (roman, name) =>
        `Auto mode active — showing Boost ${roman} · ${name}.`,
      auraEquippedToastAutoPending:
        "Auto mode active — your Aura will appear as soon as you reach Boost I.",
      auraEquippedToastOff:
        "3D Aura hidden (your Boost rank stays visible).",
      auraEquippedToastTier: (roman, name) =>
        `Now wearing Boost ${roman} · ${name}.`,
      auraLockedToastTitle: "Aura Locked",
      auraLockedToastDesc: (roman) =>
        `Reach Character Boost ${roman} to unlock and equip this Aura.`,
      auraComingSoonTitle: "Coming Soon · Boost XI+",
      auraComingSoonDesc:
        "New celestial prestige auras are in development for future updates.",
    },
  },
  ar: {
    common: {
      guide: "الدليل",
      close: "إغلاق",
      cancel: "إلغاء",
      confirm: "تأكيد",
      yes: "نعم",
      no: "لا",
      save: "حفظ",
      delete: "حذف",
      delShort: "حذف",
      refresh: "تحديث",
      loading: "جاري التحميل...",
      you: "أنت",
      guest: "ضيف",
      owner: "المالك",
      admin: "مشرف",
      promoter: "مروّج",
      firstTrial: "First Trial",
      boost: "بوست",
      today: "اليوم",
      newBadge: "جديد!",
      duplicate: "مكرر",
      dupShort: "مكرر",
      unlocked: "مفتوح",
      locked: "مقفل",
      open: "مفتوح",
      closed: "مغلق",
      or: "أو",
    },
    nav: {
      tagline: "مذاكرة RPG • سحابي",
      dashboard: "الرئيسية",
      dashboardShort: "الرئيسية",
      studyHub: "مركز الدراسة",
      studyHubShort: "الدراسة",
      seasonCrates: "المواسم والصناديق",
      seasonCratesShort: "المواسم",
      topUp: "المتجر",
      topUpShort: "المتجر",
      leaderboard: "المتصدرين",
      leaderboardShort: "الترتيب",
      studyGroup: "مجموعة المذاكرة",
      studyGroupShort: "مجموعة",
      streakHistory: "سجل الستريك",
      streakHistoryShort: "السجل",
      ownerPanel: "لوحة المالك",
      ownerPanelShort: "المالك",
      localMode: "وضع محلي",
      localShort: "محلي",
      loading: "جاري التحميل...",
      syncing: "جاري المزامنة...",
      syncingShort: "مزامنة",
      syncError: "خطأ مزامنة",
      offlinePending: "غير متصل — محفوظ محلياً",
      offlineShort: "غير متصل",
      errorShort: "خطأ",
      synced: "متزامن ✓",
      syncedShort: "متزامن",
      clickToSync: "اضغط للمزامنة الآن",
      signOut: "تسجيل الخروج",
      signInSync: "تسجيل الدخول / المزامنة",
      dailyCap: "الحد اليومي",
      openGuideAria: "افتح دليل Levelia Focus",
      langToggleAria: "تغيير اللغة",
      downloadAndroidApk: "تحميل تطبيق الأندرويد (APK)",
      downloadAndroidApkShort: "APK",
      downloadAndroidApkSub: "تثبيت مباشر على الأندرويد مع تحديث تلقائي دائم.",
    },
    auth: {
      cloudSubtitle: "مزامنة سحابية ولوحة متصدرين مباشرة",
      closeAria: "إغلاق نافذة الحساب",
      signIn: "تسجيل الدخول",
      signUp: "حساب جديد",
      envMissingTitle: "إعدادات Supabase غير متوفرة",
      envMissingBody:
        "التطبيق يعمل الآن في الوضع المحلي. أضف NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY لتفعيل المزامنة السحابية.",
      username: "اسم المستخدم",
      usernamePlaceholder: "مثال: shadow_scholar",
      usernameHint: "من 3 إلى 20 حرفاً (أحرف إنجليزية أو أرقام أو _).",
      password: "كلمة المرور",
      passwordPlaceholder: "6 أحرف على الأقل",
      signingIn: "جاري الدخول...",
      creatingAccount: "جاري إنشاء الحساب...",
      signInAndSync: "دخول ومزامنة",
      createHeroAccount: "إنشاء حسابك",
      continueGuest: "المتابعة كضيف (محلي فقط)",
      authFailed: "فشل تسجيل الدخول.",
    },
    character: {
      editUsernameAria: "تعديل اسم المستخدم",
      saveUsernameAria: "حفظ اسم المستخدم",
      cancelEditAria: "إلغاء التعديل",
      editUsernameTitle: "اضغط لتعديل الاسم",
      streakPomodoro: "بومودورو",
      streakTasks: "المهام",
      streakStars: "النجوم",
      done: "تم",
      bestPrefix: "الأفضل",
      generalLevel: "المستوى العام",
      seasonPrefix: "الموسم",
      resetIn: "يتصفّر خلال",
      generalResetHint: "المستوى 100 يعود لـ 1 ويمنحك",
      dailyExpCap: "الحد اليومي للخبرة",
      maxed: "مكتمل",
      global: "شامل",
      capHitHint: "وصلت للحد — الدقائق والستريك ما زالا يُسجّلان.",
      genExpLeft: (n) => `متبقي ${n} Gen EXP اليوم`,
      prestigeBoostTitle: (roman) => `بوست الهيبة ${roman}`,
      starMeterAria: (stars) => `نجوم اليوم ${stars} من 5`,
      halfStarBanked: "+0.5★ محفوظة",
      rewarded: "المكافأة:",
      hintIfFreeOnly:
        "• يوم #IfFree فقط · الحد الأقصى 1★ (أضف مهام #DoNow / #DoNext / #Quick لفتح حتى 5★)",
      hintLessThan3: (max) =>
        `• أضف 3 مهام أساسية (#DoNow / #DoNext / #Quick) لفتح حتى 5★ اليوم (الحد الحالي: ${max}★)`,
      hintEmpty:
        "• أضف 3 مهام أساسية (#DoNow / #DoNext / #Quick) لفتح حتى 5★ اليوم",
      top3Count: (n) => `Top 3 ×${n}`,
    },
    pomodoro: {
      title: "ساحة البومودورو",
      subtitleFocus:
        "+1 Gen EXP لكل 10 دقائق • أول جلسة (≥10د) تُثبّت ستريك +10 EXP",
      subtitleBreak: "استراحة قصيرة قبل جلسة المذاكرة التالية",
      focusLabel: (m) => `تركيز ${m}د`,
      breakLabel: (m) => `راحة ${m}د`,
      muteChime: "كتم صوت النهاية",
      enableChime: "تفعيل صوت النهاية",
      linkedTaskLabel: "المهمة المرتبطة",
      sessionsBadge: (done, est, overtime) =>
        `${done}/${est} جلسات${overtime ? " (وقت إضافي)" : ""}`,
      freeFocusOption: "تركيز حر (بدون مهمة محددة)",
      optionSessionsLeft: (done, est, remaining, overtime) =>
        `${done}/${est} جلسات (${overtime ? "وقت إضافي" : `متبقي ${remaining}`})`,
      deepFocus: "تركيز عميق",
      restMode: "وقت الراحة",
      breakNoExp: "بدون EXP • يعود تلقائياً للتركيز",
      dailyStreakSecured: "تم تأمين ستريك اليوم",
      firstFocusLocks: "أول جلسة (≥10د) تُثبّت ستريك +10 EXP",
      start: "ابدأ",
      resume: "متابعة",
      pause: "إيقاف مؤقت",
      reset: "إعادة",
      focusDuration: "مدة التركيز",
      breakDuration: "مدة الراحة",
      lockedMidSession: "مقفل أثناء الجلسة • أعد الضبط للتعديل",
      previewExp: (mins, exp, rem) =>
        `${mins}د ← +${exp} Study EXP${rem > 0 ? ` • ${rem}د محفوظة` : ""}`,
      rechargeTimer: "مؤقت الاستراحة",
      bankedTitle: "دقائق المذاكرة المحفوظة",
      bankedSubtitle: "تُرحّل تلقائياً بين الجلسات نحو +1 General EXP التالية",
      bankedCounter: (mins) => `${mins}/10 دقائق محفوظة`,
      todaySummary: (mins, sessions) =>
        `اليوم: ${mins}د (${sessions} ${sessions === 1 ? "جلسة" : "جلسات"})`,
    },
    tasks: {
      title: "قائمة مهام اليوم",
      subtitle: "إنهاء الكل (≥1) = +10 EXP ستريك • تقود عداد نجوم اليوم 0–5★",
      streakLocked: "تم تثبيت ستريك المهام اليومي (+10 Gen EXP)",
      emptyHint:
        "أضف 3 مهام أساسية (#DoNow / #DoNext / #Quick) لفتح حتى 5★ اليوم",
      leftForStreak: (n) => `متبقي ${n} للحصول على +10 EXP ستريك`,
      ifFreeOnlyHint:
        "يوم #IfFree فقط · الحد الأقصى 1★ (أضف مهام #DoNow / #DoNext / #Quick لفتح حتى 5★)",
      addMoreCoreHint: (max) =>
        `أضف 3 مهام أساسية (#DoNow / #DoNext / #Quick) لفتح حتى 5★ اليوم (الحد الحالي: ${max}★)`,
      addPlaceholder: "أضف مهمة اليوم...",
      add: "إضافة",
      estimatedLabel: "عدد جلسات التركيز المتوقعة (25 دقيقة للجلسة)",
      sessionsValue: (n, mins) =>
        `${n} ${n === 1 ? "جلسة" : "جلسات"} (~${mins}د)`,
      listView: "قائمة",
      matrixView: "مصفوفة",
      emptyTitle: "قائمة مهامك فارغة",
      emptyBody:
        "أضف 3 مهام أو أكثر لفتح حتى 5★ اليوم واربطها بمؤقت البومودورو.",
      early: "مبكّر",
      onTarget: "في الوقت",
      overtime: "وقت إضافي",
      doneIn: (done, est) =>
        `أُنجزت في ${done}/${est} ${est === 1 ? "جلسة" : "جلسات"}`,
      sessionCount: (done, est, overtime) =>
        `${done}/${est} ${est === 1 ? "جلسة" : "جلسات"}${
          overtime ? " • وقت إضافي" : ""
        }`,
      focusBtn: "ركّز",
      activeBtn: "نشط",
      linkedTitle: "مرتبطة حالياً بمؤقت البومودورو",
      linkTitle: "ربط هذه المهمة بمؤقت البومودورو",
      ifFreeRuleShort: "لا تُحسب مع المهام الأساسية · 1★ كحد أقصى وحدها",
      emptyQuadrant: (q) => `لا توجد مهام في ${q} بعد — اضغط + للإضافة.`,
      addToPlaceholder: (label) => `أضف إلى ${label}...`,
      sessionsShort: "جلسات (25د)",
      switchPriorityTitle: (label, hashtag) =>
        `تغيير الأولوية إلى ${label} (${hashtag})`,
      archiveView: "الأرشيف",
      archiveReadOnly: "للعرض فقط",
      archiveEmptyTitle: "لا توجد أيام مؤرشفة بعد",
      archiveEmptyBody:
        "ستظهر المهام المكتملة وغير المكتملة من الأيام السابقة هنا تلقائياً.",
      archiveCompletedBadge: (done, total) => `${done}/${total} مكتملة`,
      carryOverBtn: (n) =>
        `ترحيل ${n} ${
          n === 1 ? "مهمة غير مكتملة" : "مهام غير مكتملة"
        } من أمس`,
      dismissCarryOver: "إخفاء اليوم",
      quadrants: {
        do: {
          label: "دلوقتي",
          subtitle: "عاجل ومهم",
          hashtag: "#DoNow",
        },
        schedule: {
          label: "الخطوة الجاية",
          subtitle: "مهم لكن غير عاجل",
          hashtag: "#DoNext",
        },
        delegate: {
          label: "سريع",
          subtitle: "عاجل وأقل أهمية",
          hashtag: "#Quick",
        },
        eliminate: {
          label: "لو فضيت",
          subtitle: "اختياري / أولوية منخفضة",
          hashtag: "#IfFree",
        },
      },
    },
    seasonCrates: {
      seasonBadge: (num) => `الموسم #${num} • 2x EXP`,
      title: "الموسم والصناديق",
      subtitlePrefix:
        "100 صندوق كل موسم: هدية Lv. 1 مجانية، 96 صندوق 1★ قياسي،",
      milestoneHighlight: "3 صناديق 2★ مضمونة (25/50/75) و1 صندوق 3★ مضمون (100)",
      subtitleSuffix: ".",
      weeklyResetIn: "يتجدد الموسم خلال",
      seasonLv: (lv) => `مستوى الموسم ${lv}`,
      totalSznExp: (exp) => `إجمالي ${exp} SZN EXP`,
      queueTitle: "الصناديق غير المفتوحة",
      queueSubtitle: (total, star1, star2, star3) =>
        `${total} بالانتظار (${star1} × 1★ • ${star2} × 2★ • ${star3} × 3★)`,
      openNext: "افتح الصندوق التالي",
      openNextRemaining: (remaining) => `افتح الصندوق التالي (${remaining} متبقي)`,
      openAll: (count) => `افتح الكل (${count})`,
      equipped: "مُجهّز",
      equipNow: "تجهيز الآن",
      equip: "تجهيز",
      equippedShort: "مُفعّل",
      haulTitle: (count) => `تم فتح ${count} صناديق — الحصيلة`,
      noCratesTitle: "لا توجد صناديق غير مفتوحة حالياً",
      noCratesBody:
        "اكسب خبرة الموسم (بمعدل 2x!) من البومودورو والمهام اليومية ونجوم اليوم لفتح صناديق 1★ / 2★ / 3★ جديدة.",
      star1Crate: "1★ قياسي",
      star2Crate: "2★ مضمون",
      star3Crate: "3★ جاكبوت",
      starterGiftLabel: "هدية Lv. 1 مجانية",
      inboxGiftLabel: "مكافأة الرسائل",
      lvReward: (lv) => `مكافأة Lv. ${lv}`,
      milestoneFreeLabel: "مجاني 1★",
      revealModalTitle: "فتح الصندوق",
      jackpotTag: "جاكبوت",
      crateTag: "صندوق",
      skipAnim: "تخطي",
      upgradedBadge: "ترقية!",
      openingRolling: "جاري تحديد ترقية النجوم...",
      fallbackCascadeBadge: "حماية ضد الماكس",
      rolloverHeading: (count) => `توزيع النسخ الفائضة (${count} عناصر)`,
      overflowGeneralOnlyNote: (copies) =>
        `تم تحويل ${copies} ${copies === 1 ? "نسخة فائضة" : "نسخ فائضة"} إلى General EXP فقط (0 Season EXP).`,
      oddsTitle: "نسب صناديق النجوم (1★/2★/3★) وفائض General EXP فقط",
      star1OddsLine: "1★ قياسي (80% 1★ / 18% ← 2★ / 2% ← 3★): نسخة واحدة • C 60% / R 25% / E 12% / L 3%",
      star2OddsLine: "2★ مضمون (90% 2★ / 10% ← 3★): C 7 (30%) / R 4 (30%) / E 2 (30%) / L 1 (10%)",
      star3OddsLine: "3★ جاكبوت (100% 3★): C 30 (15%) / R 18 (15%) / E 9 (15%) / L 4 (55%)",
      antiMaxOddsNote:
        "حماية 3★ تُعيد توزيع نسب C/R/E الممتلئة بالتساوي وتُحوّل Legendary الممتلئة (E9 ← R18 ← C30 ← +40 Gen EXP). الفائض: +2 C / +3 R / +5 E / +10 L لـ General EXP فقط.",
      loop1Toggle: "Loop 1 (Lv. 1–100)",
      loop2Toggle: "Loop 2",
      loop2LockedMsg:
        "يُفتح بعد إنهاء Loop 1 (Lv. 100) لمشتركي باقة المميز (حتى Lv. 50) أو الأسطوري (حتى Lv. 100).",
      loop2CompleteLoop1First: "أكمل Loop 1 (Lv. 100) للدخول إلى Loop 2.",
      goToTreasuryBtn: "الذهاب إلى الخزينة",
      legendaryPassBadge: "الباقة الأسطورية",
      wardrobeAndPacksTitle: "الخزانة والباقات",
      unclaimedCratesBanner: (count) => `صناديق غير مفتوحة (${count})`,
      dropRatesModalTitle: "نسب سقوط الصناديق",
      exclusivePacksLabel: "الباقات الحصرية",
      openSingleShort: "فتح",
      openAllShort: "فتح الكل",
      seasonPassHeading: "تذكرة الموسم",
      redeemCodeShort: "استبدال كود",
      openCratesCount: (count) => `فتح الصناديق (${count})`,
      nextMilestoneLabel: "المحطة القادمة",
      nextRewardLabel: "المكافأة القادمة",
      levelsLeft: (n) => `متبقي ${n} ${n === 1 ? "مستوى" : "مستويات"}`,
      myLevelBtn: "مستواي",
      stateReady: "جاهز",
      stateClaimed: "تم الاستلام",
      stateLocked: "مقفل",
      jackpotLabel: "جاكبوت",
      seasonCompleteLabel: "اكتمل المسار",
      unlockedFraction: (owned, total) => `${owned} / ${total} مفتوح`,
      resetsInLabel: "يتجدد خلال",
      evolutionGuideTitle: "دليل التطور",
      evolutionGuideSubtitle:
        "النسخ المكررة تطوّر مقتنيات الصناديق من المستوى I إلى المستوى V.",
      evolutionPreviewNote:
        "الضغط على المستويات المقفلة يعرض معاينة بصرية فقط دون فتحها أو تجهيزها.",
      evolutionExceptionsTitle: "الاستثناءات والفائض",
      evolutionExceptionsBody:
        "مقتنيات Top 3 الحصرية تتطور بعدد مرات الدخول ضمن Top 3 (1–9، 10–24، 25–50، 51–100، +100). باقي الباقات الحصرية بمستوى واحد. النسخ بعد 100/100 تتحول إلى General EXP (+2 عادي، +3 نادر، +5 ملحمي، +10 أسطوري).",
      previewingTierBadge: (roman) => `معاينة المستوى ${roman}`,
      liveProfilePreviewAria: "معاينة الملف الحي",
      rarities: {
        common: "عادي",
        rare: "نادر",
        epic: "ملحمي",
        legendary: "أسطوري",
      },
      exclusiveBadge: "حصري وهيبة • لا يسقط من الصناديق",
      exclusiveTitle: "الأطقم الحصرية",
      exclusiveSubtitle:
        "كل طقم يضم لقباً وإطار صورة ولون اسم متناسق. الأطقم المقفلة تظهر للجميع للمعاينة.",
      yourTier: (tierLabel, count) => `مستواك: ${tierLabel} (${count} مرات)`,
      previewing: (tierLabel) => `معاينة: ${tierLabel}`,
      toNextTier: (current, next) => `${current}/${next} للمستوى التالي`,
      slotTitle: "اللقب",
      slotFrame: "الإطار",
      slotColor: "اللون",
      equipFullTrio: "تجهيز الطقم كاملاً",
      fullTrioEquipped: "الطقم مُجهّز بالكامل ✓",
      eventClosed: "الفعالية مغلقة",
      trios: {
        owner: {
          tagline: "صُمّم خصيصاً لمالك المنصة",
          unlockCondition: "حصري لمالك الموقع",
        },
        admin: {
          tagline: "يُمنح لمشرفي المنصة الرسميين",
          unlockCondition: "أن تكون مشرفاً (Admin)",
        },
        promoter: {
          tagline: "مكافأة المروّجين الرسميين للموقع",
          unlockCondition: "مروّج رسمي للموقع",
        },
        top3: {
          tagline: "يتطور عبر 5 مراحل قمة مع إنهاء الموسم ضمن أفضل 3 (حتى +100)",
          unlockCondition:
            "أنهِ الموسم الأسبوعي ضمن أفضل 3 — يتطور عبر 5 مراحل (حتى +100)",
        },
        firstTrial: {
          tagline: "إصدار بلاتيني هادئ لأوائل المستخدمين",
          unlockCondition: "التسجيل خلال فترة First Trial",
        },
      },
      wardrobeTitle: "خزانة الصناديق",
      wardrobeSubtitle: (ownedCount) =>
        `العناصر المُجهّزة تظهر فوراً على بطاقة شخصيتك وفي لوحة المتصدرين. (${ownedCount} مفتوح من الصناديق)`,
      tabTitles: "الألقاب",
      tabFrames: "إطارات الصورة",
      tabColors: "ألوان الاسم",
      lockedCrateHint: "مقفل • افتح صناديق الموسم",
      tierLabel: (tier) => `الطور ${["I", "II", "III", "IV", "V"][Math.max(0, Math.min(4, tier - 1))]}`,
      maxTierBadge: "الطور V • MAX",
      copiesCounter: (count, max) => `${count} / ${max}`,
      tierUpBanner: (tier) =>
        `ترقية! تم فتح الطور ${["I", "II", "III", "IV", "V"][Math.max(0, Math.min(4, tier - 1))]}!`,
      awakenedMaxBanner: "AWAKENED! الطور V MAX (100/100)",
      overflowExpNote: (exp) => `MAX (100/100) · +${exp} فائض EXP`,
      top3TiersHint: "1–9 • 10–24 • 25–50 • 51–100 • 100+",
    },
    leaderboard: {
      demoOfflinePrefix: "وضع تجريبي (غير متصل / الإعداد قيد الانتظار)",
      demoOfflineBody:
        "يتم عرض منافسين تجريبيين حتى تتوفر جداول Supabase.",
      demoModePrefix: "وضع تجريبي",
      demoModeBody: "سجّل دخولك للانضمام للترتيب المباشر.",
      signIn: "تسجيل الدخول",
      arenaBadge: "ترتيب الساحة",
      liveSupabase: (seasonId) => `مباشر • ${seasonId}`,
      sampleRivals: "منافسين تجريبيين",
      title: "لوحة المتصدرين",
      liveSubtitle: "ترتيب مباشر متزامن مع حسابات اللاعبين.",
      demoSubtitle: "لقبك وإطارك ولون اسمك وشارة البوست تظهر مباشرة.",
      yourRank: "ترتيبك",
      ofPlayers: (count) => `من أصل ${count} ${count === 1 ? "لاعب" : "لاعبين"}`,
      weeklySeason: "الموسمي الأسبوعي",
      monthlyGeneral: "الجينرال الشهري",
      yearlyGeneral: "الجينرال السنوي",
      allTimeGeneral: "الجينرال السنوي",
      dailyCapBadge: (cap) => `حد عادل: ${cap} EXP/يوم`,
      periodResetIn: "يتصفّر خلال",
      rankTieHint: "RANK(): المتعادلون يتشاركون نفس المركز ونفس المكافأة",
      colRank: "المركز",
      colPlayer: "اللاعب",
      colBoost: "بوست",
      colStreak: "ستريك",
      colSeasonLevel: "مستوى الموسم",
      colGeneralLevel: "المستوى العام",
      colPeriodExp: "خبرة الفترة",
      loadingLive: "جاري تحميل الترتيب المباشر...",
      emptySeason: "لا يوجد لاعبون في هذه الفترة بعد. اكسب EXP لتتصدر!",
      base: "أساسي",
      rewardStatusWeeklyTitle: "حالة مكافأتك الأسبوعية",
      rewardStatusMonthlyTitle: "حالة مكافأتك الشهرية",
      yourCurrentReward: "المكافأة المؤهل لها حالياً",
      notQualifiedYet: "غير مؤهل بعد — واصل المذاكرة!",
      nextBracketHint: (label, expNeed, rankNeed) => {
        const parts: string[] = [];
        if (expNeed > 0) parts.push(`\u2066+${expNeed} EXP\u2069`);
        if (rankNeed > 0) parts.push(`تقدّم ${rankNeed} ${rankNeed === 1 ? "مركز" : "مراكز"}`);
        return `الدرجة التالية (\u2066${label}\u2069): ${parts.join(" و ")}`;
      },
      highestBracketReached: "أنت مؤهل لأعلى فئة مكافآت!",
      showRewardsTable: "عرض جدول المكافآت والحد الأدنى للخبرة",
      hideRewardsTable: "إخفاء جدول المكافآت",
      tableColBracket: "المركز (RANK())",
      tableColMinExp: "أقل EXP",
      tableColReward: "المكافأة",
      tableFallbackNoteWeekly:
        "الهبوط الذكي: إذا لم تحقق الحد الأدنى لمركزك، تحصل تلقائياً على أعلى فئة أدنى حققت شرطها. أقل من 100 EXP أو بعد المركز 10,000 = بدون مكافأة.",
      tableFallbackNoteMonthly:
        "الهبوط الذكي: يُحسب General EXP من المذاكرة فقط (حد 100/يوم؛ لا تُحسب مكافآت الفائض أو الأكواد أو الهدايا). أقل من 200 EXP أو بعد المركز 10,000 = بدون مكافأة.",
      qualifiedBadge: "مؤهل",
      rank3ExclusiveNote: "الـ 100 صندوق للمركز #3 فقط",
      weeklyTop3NoCratesNote: "المراكز #1–#3 تحصل على شارة Top 3 فقط (0 صناديق)",
      settleMonthlyBtn: "توزيع مكافآت الشهر",
      settleWeeklyBtn: "توزيع مكافآت الأسبوع",
      settlementHistoryTitle: "سجل تسويات لوحة المتصدرين",
      settledRewardsCount: (count) => `${count} مكافأة`,
      ranksHeading: "الترتيب",
      sampleInlineNotice: "ترتيب تجريبي · سجّل دخولك للمنافسة",
      viewRewardsBtn: "عرض المكافآت",
      rewardsShortBtn: "المكافآت",
      guideTitle: "كيف يعمل الترتيب؟",
      guideRankingLabel: "الترتيب",
      guideRankingBody: "اجمع نقاط الخبرة من الدراسة والمهام للتقدم في الترتيب.",
      guideTiesLabel: "التعادل",
      guideTiesBody: "اللاعبون المتساوون في النقاط يحصلون على نفس المركز والمكافأة.",
      guideDailyLimitLabel: "الحد اليومي",
      guideDailyLimitBody: (period, cap) =>
        period === "weekly_season"
          ? `يُحتسب حتى \u2066${cap}\u2069 نقطة خبرة موسمية يوميًا في ترتيبك.`
          : `يُحتسب حتى \u2066${cap}\u2069 نقطة خبرة عامة يوميًا في ترتيبك.`,
      guideRewardsLabel: "المكافآت",
      guideRewardsBody: "استوفِ شرط المركز والحد الأدنى من الخبرة للحصول على المكافأة.",
      guideLowerBracketLabel: "المكافأة البديلة",
      guideLowerBracketBody:
        "إذا لم تستوفِ شرط الخبرة، تحصل على أعلى مكافأة أقل تستحقها.",
      guideResetLabel: "إعادة التعيين",
      guideResetBody: (period) =>
        period === "weekly_season"
          ? "يبدأ ترتيب الموسم الأسبوعي من جديد كل أسبوع."
          : period === "monthly_general"
          ? "يبدأ الترتيب الشهري العام من جديد في نهاية كل شهر."
          : "يبدأ الترتيب السنوي العام من جديد في نهاية كل عام.",
      guideTop3Label: "المراكز الثلاثة الأولى",
      guideTop3Body: (period) =>
        period === "weekly_season"
          ? "المراكز الثلاثة الأولى تحصل على شارة Top 3 ونقاط التركيز."
          : period === "monthly_general"
          ? "الثلاثة الأوائل يحصلون على مكافآت حصرية؛ جائزة الـ 100 صندوق للمركز #3 فقط."
          : "المراكز الأولى تحظى بمكانة سنوية مميزة.",
      top3SharedNoteWeekly:
        "المراكز الثلاثة الأولى تحصل على شارة Top 3 ونقاط التركيز عند استيفاء الحد الأدنى للخبرة. أقل من الحد الأدنى أو بعد المركز 10,000 لا يحصل على مكافأة.",
      top3SharedNoteMonthly:
        "مكافأة الـ 100 صندوق حصرية للمركز #3 فقط. أقل من الحد الأدنى أو بعد المركز 10,000 لا يحصل على مكافأة.",
      scrollToMyRankAria: "الانتقال إلى مركزك",
      tiedBadge: "تعادل",
    },
    history: {
      title: "سجل الستريك",
      subtitle: "سجل يومي للخبرة المكتسبة ودقائق التركيز والستريك والنجوم.",
      allTimeExp: "إجمالي الخبرة",
      focusedTime: "وقت التركيز",
      sessionsLogged: (n) => `${n} ${n === 1 ? "جلسة مسجلة" : "جلسات مسجلة"}`,
      activeDays: "أيام النشاط",
      bestPomo: (d) => `أفضل بومودورو: ${d} يوم`,
      totalStars: "إجمالي النجوم",
      bestStars: (d) => `أفضل نجوم: ${d} يوم`,
      last14Days: "نشاط آخر 14 يوماً",
      dailyCapLabel: (cap) => `الحد اليومي: \u2066${cap} Gen EXP\u2069`,
      dailyLog: "السجل اليومي",
      dayFocusMeta: (mins, sessions) => `${mins}د تركيز • ${sessions} بومودورو`,
      pomoPill: "بومودورو",
      tasksPill: "المهام",
      downloadCardBtn: "تحميل البطاقة",
      generatingCard: "جاري إنشاء الصورة...",
      downloadSuccess: "تم حفظ البطاقة!",
      downloadError: "تعذر تصدير البطاقة. حاول مرة أخرى.",
      viewDailyLogBtn: "عرض السجل اليومي",
      hideDailyLogBtn: "إخفاء السجل اليومي",
      currentStreakHighlight: "سلسلة التركيز",
      allTimeStatsTag: "السجل الشامل",
    },
    studyHub: {
      optionalBadge: "مكتبة دراسة موحدة",
      title: "مركز الدراسة",
      subtitleBefore: "نظّم المحاضرات وبنوك الأسئلة و",
      subtitleHighlight: "مذاكرة اليوم",
      subtitleAfter: "في مكان واحد.",
      importAdjustBtn: "رفع ملف .json / برومبت",
      todayProgress: "تقدّم مذاكرة اليوم",
      itemsCount: (done, total) => `${done} / ${total} عنصر`,
      breakdown: (cQ, tQ, cP, tP) => `(${cQ}/${tQ} سؤال • ${cP}/${tP} صفحة)`,
      mcqsHub: "مركز الأسئلة",
      notesHub: "مركز الشرح",
      newFolder: "مجلد جديد",
      newFolderPlaceholder: (isMcq) =>
        `اسم مجلد ${isMcq ? "الأسئلة" : "الشرح"} (مثال: Part 2، القلب)...`,
      create: "إنشاء",
      cancel: "إلغاء",
      allFilter: (n) => `الكل (${n})`,
      todayTargets: (n) => `أهداف اليوم (${n})`,
      deleteFolderPrompt: (name) => `حذف "${name}"؟`,
      emptySectionTitle: (isMcq) =>
        `لم يتم استيراد ${isMcq ? "ملفات أسئلة" : "مواد دراسية"} بعد`,
      emptyFilterTitle: "لا توجد ملفات مطابقة للفلتر",
      emptySectionBody:
        "حمّل حزمة التجربة لتستعرض عارض الأسئلة والملاحظات، أو انسخ برومبت التحويل لتجهيز ملفات PDF الخاصة بك.",
      emptyFilterBody: "ارجع إلى 'الكل' أو استورد حزمة جديدة داخل هذا المجلد.",
      loadSampleBtn: "تحميل حزمة تجربة",
      copyPromptBtn: "نسخ برومبت التحويل",
      importJsonBtn: "رفع ملف .json",
      todayBadge: "اليوم",
      archivedBadge: "مؤرشف",
      toggleTodayTitle: (isToday) =>
        isToday
          ? "اضغط لإزالته من أهداف اليوم"
          : "اضغط لإضافته إلى أهداف اليوم",
      answeredCount: (done, total) => `${done}/${total} مجاب`,
      pagesCount: (done, total) => `${done}/${total} صفحة`,
      accSuffix: (pct) => `دقة ${pct}%`,
      openMcqPack: "فتح الأسئلة",
      openNotes: "فتح الشرح",
      modalTitle: "رفع ملف .json / برومبت التحويل",
      modalSubtitle:
        "ارفع ملف .json الناتج مباشرة أو انسخ برومبت الذكاء الاصطناعي لتحويل أي PDF.",
      tabImport: "رفع / لصق JSON",
      tabPrompts: "نسخ برومبت التحويل",
      dropHint: "ارفع ملف .json أو اسحبه هنا (الطريقة الأسرع)",
      dropSubHint:
        'يدعم حزم الأسئلة (type: "mcq") وحزم الشرح (type: "study") بدون حد أقصى للحجم',
      chooseJson: "اختيار ملف .json",
      orPaste: "أو الصق كود JSON مباشرة (بدون حد لعدد الأحرف)",
      clear: "مسح",
      validDetected: (isMcq, title) =>
        `تم التحقق من ${isMcq ? "حزمة الأسئلة" : "مادة الشرح"}: "${title}"`,
      validCount: (isMcq, count) =>
        isMcq
          ? `${count} سؤال جاهز للاستيراد في مركز الأسئلة.`
          : `${count} صفحة جاهزة للاستيراد في مركز الشرح.`,
      validationErrors: "أخطاء في الصيغة",
      targetFolder: (isMcq) =>
        `المجلد المستهدف (${isMcq ? "الأسئلة" : "الشرح"})`,
      newBtn: "جديد",
      folderPlaceholder: "اسم المجلد...",
      addBtn: "إضافة",
      autoCreatedFolder: "Part 1 (يُنشأ تلقائياً)",
      setTodayTitle: "تعيين كهدف اليوم",
      setTodaySubtitle: "يُحتسب ضمن شريط تقدّم اليوم الاختياري",
      mcqPromptTitle: "برومبت تحويل PDF إلى أسئلة JSON",
      studyPromptTitle: "برومبت تحويل PDF إلى شرح JSON",
      copied: "تم النسخ ✓",
      copyPrompt: "نسخ البرومبت",
      importPack: "استيراد الحزمة",
      backToHub: "العودة لمركز الدراسة",
      todayTargetActive: "هدف اليوم",
      setAsToday: "تعيين لليوم",
      singleMode: "سؤال بسؤال",
      allListMode: "عرض الكل",
      answeredStat: "المُجاب:",
      scoreStat: "الدرجة:",
      starsStayEarned: "النجوم تبقى محفوظة.",
      confirmReset: "تأكيد المسح",
      resetAttempts: "إعادة المحاولات",
      questionOf: (idx, total) => `سؤال ${idx} / ${total}`,
      correct: "إجابة صحيحة",
      incorrect: "إجابة خاطئة",
      explanation: "الشرح",
      highYield: "نقطة ذهبية (High-Yield)",
      prev: "السابق",
      nextQuestion: "السؤال التالي",
      next: "التالي",
      pagesFinished: (done, total) => `${done}/${total} صفحات مكتملة`,
      readingPages: "الصفحات",
      pgShort: (num) => `ص ${num}`,
      pageOf: (num, total) => `صفحة ${num} من ${total}`,
      finished: "مكتملة",
      pageFinishedBtn: "تم إنهاء الصفحة ✓",
      markPageFinishedBtn: "تحديد الصفحة كمكتملة",
      defaultHighYield: "نقطة ذهبية (High-Yield)",
      defaultWarning: "انتبه",
      defaultInfo: "ملاحظة مهمة",
      defaultMnemonic: "طريقة حفظ سريعة",
    },
    ownerPanel: {
      restrictedTitle: "صلاحية المالك مطلوبة",
      restrictedBody: "هذه اللوحة مخصصة حصرياً لمالك المنصة فقط.",
      badge: "مركز تحكم المالك",
      title: "لوحة المالك",
      subtitle:
        "إدارة المشرفين والمروّجين وتتويج أفضل 3 أسبوعياً وإعادة ضبط الحسابات.",
      crownConfirm: (seasonId) => `تتويج ${seasonId}؟`,
      awardedBadge: (seasonId) => `تم تتويج ${seasonId} ✓`,
      awardTop3Btn: (seasonId) => `تتويج أفضل 3 (${seasonId})`,
      firstTrialCardTitle: "هدية التسجيل First Trial",
      firstTrialOpenDesc:
        "كل حساب جديد يحصل تلقائياً على طقم First Trial البلاتيني الهادئ (لقب + إطار + لون اسم).",
      firstTrialClosedDesc:
        "الفعالية مغلقة — الحسابات الجديدة لن تحصل على الطقم بعد الآن، ويحتفظ به من امتلكه مسبقاً للأبد.",
      updating: "جاري التحديث...",
      closeFirstTrial: "إغلاق First Trial",
      reopenFirstTrial: "إعادة فتح First Trial",
      searchPlaceholder: "ابحث باسم المستخدم...",
      registeredUsers: (count) =>
        `${count} ${count === 1 ? "مستخدم مسجل" : "مستخدمين مسجلين"}`,
      loadingPlayers: "جاري تحميل اللاعبين...",
      revokeAdmin: "سحب الإشراف",
      grantAdmin: "منح إشراف",
      promoterOn: "مروّج ✓",
      promoterOff: "مروّج",
      firstTrialOn: "First Trial ✓",
      firstTrialOff: "First Trial",
      resetPrompt: "تصفير؟",
      forceReset: "تصفير إجباري",
      awardedHistoryTitle: "سجل المواسم المُتوَّجة",
      noTop3Finishes: "لا توجد مرات فوز ضمن Top 3",
    },
    toasts: {
      dismissAria: "إغلاق الإشعار",
      seasonBegunTitle: (num) => `بدأ الموسم ${num}!`,
      seasonBegunDesc:
        "تم تصفير مستوى الموسم الأسبوعي إلى 1. صناديقك ومقتنياتك بأمان.",
      seasonStartedTitle: (num) => `انطلق الموسم ${num}!`,
      seasonStartedDesc: "انتهت دورة الـ 7 أيام وعاد مستوى الموسم إلى 1.",
      expSummaryTitle: (source, gen, szn) =>
        `${source}: +${gen} Gen / +${szn} Season EXP`,
      dailyCapReachedTitle: "وصلت للحد اليومي (100/100)",
      dailyCapReachedDesc: "يستمر تسجيل الستريك ودقائق التركيز بشكل طبيعي.",
      dailyCapNotePrefix: "وصلت للحد اليومي (100/100).",
      prestigeTitle: (roman) => `إنجاز هيبة! حصلت على Boost ${roman}!`,
      prestigeDesc: "وصلت للمستوى 100 العام — تم ترقية هالة الهيبة.",
      levelUpFpTitle: (fp) =>
        `ارتقاء للمستوى! +${fp} ${fp === 1 ? "نقطة تركيز" : "نقاط تركيز"}`,
      boostFpNote: (fp) => `تعزيز الشخصية! +${fp} نقاط تركيز`,
      cratesEarnedTitle: (count) =>
        `حصلت على ${count} ${count === 1 ? "صندوق موسم" : "صناديق موسم"}!`,
      cratesEarnedMilestoneDesc: (star2, star3) => {
        const parts: string[] = [];
        if (star3 > 0) parts.push(`${star3} صندوق 3★ جاكبوت مضمون`);
        if (star2 > 0) parts.push(`${star2} صندوق 2★ مضمون`);
        return `يتضمن ${parts.join(" و")}!`;
      },
      cratesEarnedNormalDesc: "توجّه إلى الموسم والصناديق لفتح الغنائم.",
      pomodoroCompleteSource: (mins) => `اكتملت جلسة البومودورو (${mins}د)`,
      pomodoroLinkedNote: (title) => `مرتبطة بـ: ${title} (+1 جلسة)`,
      pomodoroStreakNote: "🔥 ستريك البومودورو +1",
      bankedMinsNote: (mins) => `${mins}/10 دقائق محفوظة`,
      tasksCompleteSource: "اكتملت مهام اليوم!",
      tasksStreakNote: "✅ تم تثبيت ستريك المهام اليومي!",
      dailyStarsUnlocked: (tier) => `تم فتح ${tier}★ لنجوم اليوم!`,
      dailyStarsStreakNote: "⭐ ستريك النجوم +1",
      dailyStarsUpgradedNote: (tier) => `ارتفعت نجوم المهام إلى ${tier}/5★`,
      alreadyStarTitle: (stars) => `أنت بالفعل عند ${stars}★ أو أعلى اليوم`,
      alreadyStarDesc: "تُعاد نجوم اليوم تلقائياً غداً.",
      studyHubRewardSource: (stars) => `مكافأة ${stars}★ لنجوم اليوم`,
      studyHubStreakNote: "⭐ ستريك النجوم +1",
      upgradedToStarsNote: (stars) => `تمت الترقية إلى ${stars}/5 نجوم`,
      tierUpTitle: (name, tier) =>
        `تطوّر العنصر! ${name} ← الطور ${["I", "II", "III", "IV", "V"][Math.max(0, Math.min(4, tier - 1))]}`,
      tierUpDesc: (count, max) =>
        `وصلت إلى ${count}/${max} نسخة — تم فتح مظهر جديد!`,
      awakenedTitle: (name) => `AWAKENED! وصل ${name} إلى الطور V MAX!`,
      awakenedDesc: "جمعت 100/100 نسخة — تم فتح الهالة النابضة والبريق الكامل!",
      overflowTitle: (name, exp) => `فائض 100/100: +${exp} General EXP فقط`,
      overflowDesc: (copies) =>
        `تم تحويل ${copies} ${copies === 1 ? "نسخة فائضة" : "نسخ فائضة"} للمستوى العام فقط (0 Season EXP).`,
    },
    cosmeticInspector: {
      modalTitle: "معاينة العنصر",
      inspectBtn: "معاينة / تفاصيل",
      previewStageLabel: "معاينة مباشرة على حسابك",
      statusUnlocked: "مفتوح",
      statusEquipped: "مُجهّز",
      statusPreviewLocked: "معاينة فقط · مقفل",
      crateSourceTitle: "المصدر: صناديق الموسم",
      crateSourceDesc: "يسقط من صناديق الموسم 1★ / 2★ / 3★. العناصر الحصرية لا تسقط أبداً.",
      exclusiveSourceTitle: "شرط فتح العنصر الحصري",
      previewTierHeading: "معاينة طور التطوّر",
      tierRoadmapHeading: "مراحل التطوّر والمتطلبات",
      yourCopies: (count, max) => `نسخك الحالية: ${count} / ${max}`,
      yourTop3Finishes: (label) => `مرات Top 3: ${label}`,
      equipsAtActualTier: (tierRoman) =>
        `أنت تعاين طوراً مقفلاً — عند التجهيز سيُطبَّق طورك الفعلي (${tierRoman}).`,
      reachedBadge: "تم الوصول",
      lockedTierBadge: "مقفل",
      lockedOpenCratesBtn: "مقفل · افتح الصناديق للفتح",
      overflowRuleTitle: "خبرة الفائض بعد 100/100 (MAX)",
      overflowRuleDesc: (exp, rarityLabel) =>
        `عند وصول العنصر إلى 100/100، تتحوّل كل نسخة ${rarityLabel} مكررة إضافية إلى +${exp} General EXP.`,
      crateRoadmap: [
        {
          tier: 1,
          req: "1–9 نسخ",
          desc: "مظهر أساسي هادئ بحافة رفيعة بدون توهج.",
        },
        {
          tier: 2,
          req: "10–24 نسخة",
          desc: "إطار معدني مصقول ولمعان خفيف مع شارة II.",
        },
        {
          tier: 3,
          req: "25–50 نسخة",
          desc: "تدرج لوني غني ولمعة علوية وتوهج ثابت بلون الندرة.",
        },
        {
          tier: 4,
          req: "51–99 نسخة",
          desc: "إطار مزدوج فخم وميض ضوئي متحرك وهالة خارجية قوية.",
        },
        {
          tier: 5,
          req: "100 نسخة (MAX)",
          desc: "هالة نابضة مزدوجة بلون الندرة + بريق مستمر + شارة V ★.",
        },
      ],
      crateFrameRoadmap: [
        {
          tier: 1,
          req: "1–9 نسخ",
          desc: "حلقة أساسية نظيفة بلون الندرة بدون توهج.",
        },
        {
          tier: 2,
          req: "10–24 نسخة",
          desc: "إطار معدني مصقول ولمعة خفيفة مع شارة II بالزاوية.",
        },
        {
          tier: 3,
          req: "25–50 نسخة",
          desc: "حلقة بتدرج ندرة غني وإضاءة داخلية وتوهج ثابت.",
        },
        {
          tier: 4,
          req: "51–99 نسخة",
          desc: "إطار فخم مزدوج مع وميض ضوئي متحرك وهالة قوية.",
        },
        {
          tier: 5,
          req: "100 نسخة (MAX)",
          desc: "الهيئة المتيقظة بهالة نابضة مزدوجة وبريق مستمر وشارة V ★.",
        },
      ],
      crateNameColorRoadmap: [
        {
          tier: 1,
          req: "1–9 نسخ",
          desc: "لون اسم أساسي نظيف حسب الندرة.",
        },
        {
          tier: 2,
          req: "10–24 نسخة",
          desc: "تدرج معدني ثنائي حاد لاسم المستخدم.",
        },
        {
          tier: 3,
          req: "25–50 نسخة",
          desc: "تدرج غني متعدد الألوان مع توهج ندرة ثابت.",
        },
        {
          tier: 4,
          req: "51–99 نسخة",
          desc: "وميض ضوئي متحرك يعبر الاسم مع هالة أقوى.",
        },
        {
          tier: 5,
          req: "100 نسخة (MAX)",
          desc: "تدرج متحرك مضيء مع هالة نصية نابضة بلون الندرة.",
        },
      ],
      top3Roadmap: [
        {
          tier: 1,
          req: "1–9 مرات Top 3",
          desc: "طقم Champion البرونزي-الذهبي.",
        },
        {
          tier: 2,
          req: "10–24 مرة Top 3",
          desc: "طقم Vanguard الياقوتي الأزرق المتألق.",
        },
        {
          tier: 3,
          req: "25–50 مرة Top 3",
          desc: "طقم Sovereign البنفسجي البلازمي.",
        },
        {
          tier: 4,
          req: "51–100 مرة Top 3",
          desc: "طقم Eternal Apex الموشوري الأسطوري مع وميض متحرك.",
        },
        {
          tier: 5,
          req: "+101 مرة Top 3 (100+)",
          desc: "الهيئة السماوية Apex بهالة نابضة مزدوجة وبريق ساحر.",
        },
      ],
    },
    inbox: {
      headerBtn: "الرسائل",
      headerAria: "فتح صندوق الرسائل والمكافآت",
      modalTitle: "الرسائل والمكافآت",
      modalSubtitle: "استلم مكافآت الأكواد وهدايا التطبيق ومكافآت الشحن المستقبلية.",
      tabAll: "الكل",
      tabCode: "الأكواد",
      tabGift: "هدايا التطبيق",
      tabTopup: "الشحن",
      sourceCode: "كود",
      sourceGift: "هدية تطبيق",
      sourceTopup: "شحن",
      claimBtn: "استلام",
      claimAllBtn: (count) => `استلام الكل (${count})`,
      claimedBadge: "تم الاستلام ✓",
      claiming: "جاري الاستلام...",
      emptyTitle: "لا توجد رسائل هنا حالياً",
      emptyBody: "فعّل كود هدية أو تابع رسائل Levelia Focus للهدايا القادمة.",
      guestTitle: "سجّل دخولك لفتح صندوق الرسائل",
      guestBody: "المكافآت والأكواد وهدايا First Trial تُحفظ وتُوثّق لكل حساب.",
      signInBtn: "تسجيل الدخول",
      firstTrialTrioChip: "First Trial Trio",
      generalExpChip: (exp) => `+${exp} General EXP`,
      crateChip: (count, star) => `${count}× صندوق ${star}★`,
      subChip: (tier, days) => {
        const label =
          tier === "legendary"
            ? "باقة 2× الأسطورية"
            : tier === "premium"
            ? "باقة 2× المميزة"
            : "باقة 2× العادية";
        return `${label} · ${days} ${days === 1 ? "يوم" : "أيام"}`;
      },
      compGeneralChip: (exp) => `+${exp} تعويض General EXP`,
      compTrackChip: (exp) => `+${exp} تعويض Track EXP`,
      top3AwardedChip: "Top 3 رصيد +1 (بدون صناديق)",
      claimedToastTitle: "تم استلام المكافأة!",
      claimedAllToastTitle: (count) => `تم استلام ${count} مكافآت من الرسائل!`,
      claimedToastDesc: (crates, genExp, firstTrial, subSummary) => {
        const parts: string[] = [];
        if (crates > 0) parts.push(`${crates} صناديق`);
        if (genExp > 0) parts.push(`+${genExp} General EXP (0 Season EXP)`);
        if (subSummary) parts.push(subSummary);
        if (firstTrial) parts.push("تم فتح طقم First Trial Trio!");
        return parts.join(" • ") || "تم الحفظ في حسابك.";
      },
      generalOnlyNote: "خبرة General EXP وتعويضات الصناديق لا تؤثر على الترتيب الأسبوعي.",
    },
    redeemCode: {
      title: "تفعيل كود",
      subtitle: "أدخل كود هدية لإرسال الصناديق أو General EXP مباشرة إلى صندوق الرسائل.",
      placeholder: "أدخل الكود (مثال: WELCOME2026)",
      redeemBtn: "تفعيل",
      redeeming: "جاري التحقق...",
      signInRequired: "يرجى تسجيل الدخول لتفعيل الأكواد.",
      successTitle: "تم تفعيل الكود! وصلت هديتك للرسائل",
      successBody: "افتح صندوق الرسائل لاستلام مكافأتك الآن.",
      openInboxBtn: "فتح الرسائل",
      errors: {
        INVALID_CODE: "الكود غير صحيح. تحقق من الكتابة وحاول مرة أخرى.",
        INACTIVE: "هذا الكود متوقف حالياً.",
        NOT_STARTED: "هذا الكود لم يبدأ وقت تفعيله بعد.",
        EXPIRED: "انتهت صلاحية هذا الكود.",
        MAX_USES_REACHED: "وصل هذا الكود إلى الحد الأقصى للاستخدام.",
        ALREADY_REDEEMED: "لقد قمت بتفعيل هذا الكود من قبل.",
        UNAUTHENTICATED: "يرجى تسجيل الدخول لتفعيل الأكواد.",
      },
    },
    ownerPromoCodes: {
      tabRoster: "قائمة اللاعبين",
      tabOrders: "طلبات الشحن",
      tabStoreSettings: "إعدادات المتجر",
      tabDirectGift: "هدية مباشرة",
      tabPromoCodes: "إدارة الأكواد",
      createTitle: "إنشاء كود هدية جديد",
      createSubtitle: "خاص بالمالك فقط. كل وحدة General EXP تساوي 10 للمستوى العام فقط، وأيام 2× تمنح الباقة العادية (Standard) حصراً.",
      codeLabel: "اسم الكود",
      codePlaceholder: "مثال: RAMADAN26",
      titleEnLabel: "عنوان الراعي / الهدية (EN)",
      titleEnPlaceholder: "عنوان إنجليزي اختياري",
      titleArLabel: "عنوان الراعي / الهدية (AR)",
      titleArPlaceholder: "عنوان عربي اختياري",
      star1Label: "صناديق 1★",
      star2Label: "صناديق 2★",
      star3Label: "صناديق 3★",
      genExpUnitsLabel: "وحدات General EXP (×10)",
      genExpPreview: (totalExp) => `= +${totalExp} General EXP (0 Season EXP)`,
      standardSubDaysLabel: "باقة 2× العادية (بالأيام)",
      standardSubOnlyNote: "الأكواد تدعم باقة Standard 2× فقط (بدون Premium أو Legendary).",
      standardSubChip: (days) => `2× Standard · ${days}d`,
      startsAtLabel: "يبدأ في (اختياري)",
      expiresAtLabel: "ينتهي في (اختياري)",
      maxUsesLabel: "الحد الأقصى للاستخدام (اختياري)",
      maxUsesPlaceholder: "غير محدود",
      createBtn: "إنشاء الكود",
      creating: "جاري الإنشاء...",
      listTitle: (count) => `جميع الأكواد (${count})`,
      emptyList: "لم يتم إنشاء أي أكواد بعد.",
      usesLabel: (used, max) => `${used} / ${max === null ? "∞" : max}`,
      windowAny: "مفعّل دائماً",
      statusActive: "نشط",
      statusScheduled: "مجدول",
      statusExpired: "منتهي",
      statusMaxed: "مكتمل",
      statusDisabled: "معطّل",
      enableBtn: "تفعيل",
      disableBtn: "تعطيل",
      deleteBtn: "حذف",
      confirmDelete: "تأكيد؟",
      rewardRequiredErr: "أضف صندوقاً أو وحدة General EXP (×10) أو أيام باقة 2× العادية على الأقل.",
    },
    topUp: {
      badge: "متجر InstaPay",
      title: "الشحن وباقات 2× EXP",
      subtitle: "سرّع تقدمك وافتح صناديق الدورة الثانية (Loop 2) أو صناديق 3★ جاكبوت — تصل فوراً إلى صندوق الرسائل بعد الموافقة.",
      activeSubLabel: (tier, daysLeft) => {
        const name =
          tier === "legendary"
            ? "2× الأسطورية"
            : tier === "premium"
            ? "2× المميزة"
            : "2× العادية";
        return `${name} · متبقي ${daysLeft} يوم`;
      },
      currencyEgp: "EGP ج.م",
      currencyUsd: "USD $",
      trustBannerTitle: "مراجعة سريعة وحماية تعويض فترة الانتظار",
      trustBannerBody:
        "تتم مراجعة الطلبات يومياً من 9 صباحاً حتى 10 مساءً (غالباً خلال 5–30 دقيقة)، وتصل الباقة فوراً في الرسائل. أي طلب بعد 10 مساءً يُقبل صباح اليوم التالي — وإذا كانت باقتك تتضمن 2× EXP، يتم تعويضك تلقائياً بضعف كل الـ EXP الذي اكتسبته أثناء فترة الانتظار.",
      storeClosedTitle: "المتجر متوقف مؤقتاً",
      storeClosedBody: "تم إيقاف استقبال الطلبات الجديدة مؤقتاً. ستستمر الباقات المفعّلة حالياً بشكل طبيعي.",
      subsSectionTitle: "باقات 2× EXP",
      subsSectionSub: "ضعف General EXP (100/يوم بمجهود 50) وضعف مسار صناديق الموسم (400/يوم) مع بقاء لوحة المتصدرين الأسبوعية عادلة بحد 200/يوم للجميع.",
      monthly: "شهري",
      yearly: "سنوي",
      yearlySavings: "وفّر",
      perMonth: "/ 30 يوم",
      perYear: "/ 365 يوم",
      oneTime: "دفعة واحدة",
      subBenefits: {
        standard: [
          "2× General EXP (تصل لحد 100/يوم بمجهود 50)",
          "سرعة مضاعفة لمسار الصناديق (400/يوم — تصل لـ Lv. 100 خلال 2.5 يوم)",
          "100 صندوق أسبوعياً كحد أقصى",
          "لوحة المتصدرين الأسبوعية تبقى عادلة (حد 200/يوم للجميع)",
        ],
        premium: [
          "كل مميزات باقة Standard 2× EXP",
          "تفتح صناديق Loop 2: من Lv. 1 إلى Lv. 50 (+50 صندوق إضافي)",
          "150 صندوق أسبوعياً كحد أقصى",
          "صناديق 2★ مضمونة عند Loop 2 Lv. 25 و Lv. 50",
        ],
        legendary: [
          "كل مميزات باقة Premium 2× EXP",
          "كامل صناديق Loop 2: من Lv. 1 إلى Lv. 100 (+100 صندوق إضافي)",
          "200 صندوق أسبوعياً كحد أقصى",
          "صناديق 2★ مضمونة عند Loop 2 Lv. 25/50/75 وصندوق 3★ جاكبوت عند Lv. 100",
        ],
      },
      cratesSectionTitle: "باقات صناديق 3★ جاكبوت الفورية",
      cratesSectionSub: "تُرسل مباشرة إلى صندوق الرسائل فور الموافقة على الطلب.",
      buyBtn: "اطلب عبر InstaPay",
      signInToBuy: "يرجى تسجيل الدخول أولاً لإتمام طلب الشحن.",
      myOrdersTitle: "طلباتي",
      noOrdersYet: "لا توجد طلبات شحن حتى الآن.",
      statusPending: "قيد المراجعة",
      statusApproved: "تمت الموافقة",
      statusRejected: "مرفوض",
      rejectedReasonPrefix: "السبب:",
      openInboxBtn: "استلم من الرسائل",
      checkoutTitle: "إتمام التحويل عبر InstaPay",
      instapayStep1: "حوّل المبلغ المطلوب عبر رابط InstaPay أدناه، ثم أدخل حسابك أو رقم العملية وارفع صورة واضحة للإيصال.",
      openInstapayBtn: "فتح رابط الدفع InstaPay",
      instapayNotSet: "لم يتم تعيين رابط InstaPay بعد. يرجى التواصل مع مالك الموقع.",
      instapayRefLabel: "حساب InstaPay أو رقم العملية",
      instapayRefPlaceholder: "مثال: username@instapay أو #123456",
      receiptLabel: "صورة إيصال التحويل (الحد الأقصى 5MB)",
      receiptHint: "اضغط لرفع صورة PNG أو JPG أو WebP",
      submitOrderBtn: "إرسال الطلب",
      submittingOrder: "جاري الرفع...",
      orderSubmittedTitle: "تم إرسال الطلب بنجاح!",
      orderSubmittedDesc: "سيتم مراجعة الإيصال وإرسال مكافأتك إلى صندوق الرسائل.",
      loop2Badge: (loop, level, max) => `Loop ${loop} · Lv. ${level}/${max}`,
      topUpShortcutBtn: "الشحن",
    },
    avatar: {
      changeBtn: "تغيير الشخصية",
      pause3d: "توفير الطاقة",
      resume3d: "تشغيل 3D",
      modalTitle: "اختر شخصيتك ثلاثية الأبعاد",
      modalSubtitle:
        "شخصيات Low-Poly بدون ملامح وجه. الهالات تُفتح حصرياً عبر Character Boost.",
      filterAll: "الكل (6)",
      filterMale: "ذكور (3)",
      filterFemale: "إناث محجبات (3)",
      freeFirstPick: "الاختيار الأول مجاني بدون فترة انتظار",
      cooldownActive: (time) => `التبديل القادم متاح بعد ${time}`,
      weeklySwitchReady: "التبديل الأسبوعي متاح (مرة كل 7 أيام)",
      selectedBadge: "مختارة",
      lockedBadge: "مغلقة",
      confirmBtn: "تبديل الشخصية",
      confirmFreeBtn: "تأكيد الشخصية الأولى",
      dragHint: "اسحب للتدوير 360°",
      auraTierLabel: (boost) =>
        boost >= 4
          ? `الهالة السماوية · بوست ${boost}`
          : boost === 3
          ? "الهالة الذهبية النيلية · بوست III"
          : boost === 2
          ? "هالة البلورات المزدوجة · بوست II"
          : boost === 1
          ? "هالة الحلقة السماوية · بوست I"
          : "القاعدة الأساسية · افتح الهالة عند Boost I",
      comingSoonBanner:
        "المزيد من شخصيات 3D الخاصة بالمتجر والفعاليات قريباً!",
      switchedToastTitle: "تم تحديث الشخصية",
      switchedToastDesc: (name) => `تم اختيار ${name} بنجاح.`,
      cooldownToastTitle: "فترة الانتظار الأسبوعية نشطة",
      cooldownToastDesc: (time) => `يمكنك تبديل شخصيتك مجدداً بعد ${time}.`,
      tabCharacters: "الشخصيات",
      tabAuras: "الهالات",
      auraSectionTitle: "هالات البوست",
      auraSectionSubtitle:
        "عاين جميع المستويات الـ10 مباشرة وجهّز أي هالة مفتوحة.",
      auraPillLabel: "الهالة",
      auraOffShort: "متوقفة",
      auraAutoTitle: "تلقائي (الأعلى)",
      auraAutoDesc:
        "يُجهّز أعلى هالة مفتوحة لديك تلقائياً مع كل Boost جديد.",
      auraNoneTitle: "بدون هالة",
      auraNoneDesc:
        "إخفاء تأثير الهالة ثلاثية الأبعاد مع الاحتفاظ بشارة البوست.",
      auraStatusEquipped: "مُجهّزة",
      auraStatusActiveAuto: "نشطة · تلقائي",
      auraStatusUnlocked: "مفتوحة",
      auraStatusLocked: "مقفلة",
      auraEquipBtn: "تجهيز الهالة",
      auraEquipShort: "تجهيز",
      auraEquippedBtn: "مُجهّزة حالياً",
      auraUseAutoBtn: "تفعيل التلقائي (الأعلى)",
      auraDisableBtn: "إخفاء الهالة",
      auraLockedBtn: (roman) => `مقفلة · تتطلب Boost ${roman}`,
      auraReqLabel: (roman, expTotal) =>
        `تتطلب Boost ${roman} · ${expTotal} خبرة عامة`,
      auraProgressNext: (nextRoman, currentExp) =>
        `المستوى القادم: Boost ${nextRoman} (${currentExp}/1,000 خبرة)`,
      auraAllUnlocked: "تم فتح جميع هالات البوست الـ10!",
      auraHowToUnlockNote:
        "تُفتح الهالات حصرياً عبر تقدّم Character Boost (كل 100 مستوى عام) ولا تُباع في المتجر.",
      auraEquippedToastTitle: "تم تحديث الهالة",
      auraEquippedToastAuto: (roman, name) =>
        `الوضع التلقائي نشط — يعرض Boost ${roman} · ${name}.`,
      auraEquippedToastAutoPending:
        "الوضع التلقائي نشط — ستظهر هالتك تلقائياً فور وصولك إلى Boost I.",
      auraEquippedToastOff:
        "تم إخفاء الهالة ثلاثية الأبعاد (تبقى رتبة البوست ظاهرة).",
      auraEquippedToastTier: (roman, name) =>
        `تم تجهيز هالة Boost ${roman} · ${name}.`,
      auraLockedToastTitle: "الهالة مقفلة",
      auraLockedToastDesc: (roman) =>
        `صل إلى Character Boost ${roman} لفتح هذه الهالة وتجهيزها.`,
      auraComingSoonTitle: "قريباً · Boost XI+",
      auraComingSoonDesc:
        "هالات أسطورية جديدة قيد التصميم لتحديثات قادمة.",
    },
  },
};

export function readStoredLanguage(): Language {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === "ar" || saved === "en") return saved;
    const legacy = window.localStorage.getItem(LEGACY_GUIDE_LANG_KEY);
    if (legacy === "ar" || legacy === "en") return legacy;
  } catch {
    // Ignore storage errors
  }
  return navigator.language?.toLowerCase().startsWith("ar") ? "ar" : "en";
}

export function translateAuthError(message: string, lang: Language): string {
  if (message === "OFFLINE_AUTH_REQUIRED") {
    return lang === "ar"
      ? "يلزم الاتصال بالإنترنت لتسجيل الدخول — يمكنك المتابعة في وضع الضيف/الأوفلاين."
      : "Internet required to sign in — you can continue in Guest/Offline mode.";
  }
  if (lang !== "ar") return message;
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "اسم المستخدم أو كلمة المرور غير صحيحة.";
  }
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "اسم المستخدم مسجل بالفعل. جرّب تسجيلاً أو اسماً آخر.";
  }
  if (lower.includes("3–20") || lower.includes("3-20")) {
    return "اسم المستخدم يجب أن يكون بين 3 و20 حرفاً (أحرف إنجليزية، أرقام، أو _).";
  }
  if (lower.includes("at least 6")) {
    return "كلمة المرور يجب أن تكون 6 أحرف على الأقل.";
  }
  if (lower.includes("network") || lower.includes("fetch")) {
    return "تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.";
  }
  return message;
}

export const journeyCopy = {
 en:{
 deleted:"Your account was deleted.",erase:"Permanently delete account",reauth:"Verify password",partial:"Deletion is incomplete. Some receipts may already be removed. Retry to finish.",badPassword:"Incorrect password or expired session. Please try again.",deleteBlocked:"Owner and admin accounts cannot be self-deleted here.",language:"Choose your language",login:"Already have an account? Sign in",name:"Display name · 1–24 characters",starter:"Choose a free starter",goal:"Daily goal in completed focus sessions",start:"Start your first focus session",next:"Next",back:"Back",pause:"Pause",resume:"Resume guide",replay:"Replay guide · practice only",hello:"Earn XP by focusing. Come back each day to build a streak.",task:"Daily Tasks · Add one task to focus on",demo:"Try a 5-second demo",linked:"Solo Focus · Demo time does not count as study time.",win:"Level 2 · +1 FP · First streak active",save:"Save your progress",guest:"Continue as guest",bonus:"Verify your recovery email for 5 upgradeable 1★ Star Chests.",hub:"Use folders to organize your files. Copy a conversion prompt into an external assistant with your PDF, then import the JSON here.",mcq:"Open sample question bank",notes:"Open sample reading notes",finish:"Finish",claim:"Claim 50 FP",won:"Study Hub · +50 FP",failed:"Could not save. Please retry.",settings:"Account settings",email:"Recovery email",identifier:"Username or verified email",forgot:"Forgot password?",neutral:"If eligible, a reset link will arrive at your verified email.",verify:"Check your email to confirm.",secure:"Secure your account and claim 5 chests",later:"Later",change:"Change password",pending:"Awaiting verification",verified:"Verified email",reward:"5 chests claimed",danger:"Danger zone",deletion:"Permanently delete account",details:"Permanently delete your profile, saves, study files, inbox, receipts, and memberships. Hosted groups close for everyone while other members keep their personal saves. This action cannot be undone.",resend:"Resend",invalid:"This link is invalid or expired.",conflict:"Sign in to use the cloud profile? Your guest progress will stay separate on this device.",request:"Request received for review. No data has been deleted.",retry:"Retry",odds:"Star Chest odds",practice:"Practice",sent:"Confirmation sent to your new email.",close:"Close",
 checkNow:"I confirmed — Check now",
 checkingNow:"Checking...",
 notConfirmedYet:"Not confirmed yet — open the confirmation email or enter the 6-digit code below.",
 otpLabel:"6-digit verification code",
 otpPlaceholder:"000000",
 verifyCode:"Verify Code",
 verifyingCode:"Verifying...",
 otpInvalidFormat:"Please enter the 6-digit code from your email.",
 otpInvalidOrExpired:"Invalid or expired code. Check the latest email or request a new code.",
 offlineVerify:"You are offline. Reconnect to check or confirm your email.",
 verifiedToastTitle:"Email verified successfully ✓",
 verifiedAndClaimedTitle:"Email verified & 5 Star Chests claimed! ✓",
 verifiedAndClaimedDesc:"5 unopened 1★ Star Chests have been added to your inventory.",
 pkceMismatchTitle:"Opened in another browser",
 pkceMismatchDesc:"Return to the Levelia Focus app and tap \"I confirmed — Check now\" or enter the 6-digit code.",
 linkExpiredTitle:"Verification link invalid or expired",
 linkExpiredDesc:"Request a new verification email or enter the 6-digit code inside the app.",
 emailChangeStepOne:"First link confirmed — please confirm the link sent to your other email too."
 },
 ar:{
  "deleted":"تم حذف حسابك.","erase":"حذف الحساب نهائيًا","reauth":"تحقّق من كلمة السر","partial":"لم يكتمل الحذف. ربما حُذفت بعض الإيصالات. حاول مرة أخرى لإتمام الحذف.","badPassword":"كلمة السر غير صحيحة أو انتهت الجلسة. حاول مرة أخرى.","deleteBlocked":"لا يمكن حذف حسابات المالك والمشرفين ذاتيًا من هنا.","language": "اختر لغتك",
  "login": "لديك حساب؟ سجّل الدخول",
  "name": "اسم العرض · من حرف إلى ٢٤ حرفًا",
  "starter": "اختر شخصية مجانية",
  "goal": "هدفك اليومي من جلسات التركيز المكتملة",
  "start": "ابدأ أول جلسة تركيز",
  "next": "التالي",
  "back": "رجوع",
  "pause": "توقّف مؤقتًا",
  "resume": "استكمل الشرح",
  "replay": "أعد الشرح للتدريب فقط",
  "hello": "اجمع الخبرة بالتركيز. ارجع كل يوم لتحافظ على سلسلة أيامك.",
  "task": "المهام اليومية · أضف مهمة للتركيز عليها",
  "demo": "جرّب المؤقت لمدة ٥ ثوانٍ",
  "linked": "تركيز فردي · وقت التجربة لا يُحسب ضمن المذاكرة.",
  "win": "المستوى ٢ · نقطة تركيز واحدة · بدأت سلسلة أيامك",
  "save": "احفظ تقدّمك",
  "guest": "المتابعة كضيف",
  "bonus": "أكّد بريد الاسترداد لتحصل على ٥ صناديق نجمة واحدة قابلة للترقية.",
  "hub": "نظّم ملفاتك في مجلدات. انسخ تعليمات التحويل لمساعد خارجي وأرفق ملف PDF ثم استورد ملف JSON هنا.",
  "mcq": "افتح نموذج بنك الأسئلة",
  "notes": "افتح نموذج ملاحظات القراءة",
  "finish": "إنهاء",
  "claim": "استلم ٥٠ نقطة تركيز",
  "won": "مركز الدراسة · ٥٠ نقطة تركيز",
  "failed": "تعذّر الحفظ. حاول مرة أخرى.",
  "settings": "إعدادات الحساب",
  "email": "بريد الاسترداد",
  "identifier": "اسم المستخدم أو البريد المؤكّد",
  "forgot": "نسيت كلمة السر؟",
  "neutral": "إذا كان الحساب مؤهلًا فسيصل رابط الاسترداد إلى البريد المؤكّد.",
  "verify": "راجع بريدك لإتمام التأكيد.",
  "secure": "أمّن حسابك واحصل على ٥ صناديق نجمة",
  "later": "لاحقًا",
  "change": "تغيير كلمة السر",
  "pending": "في انتظار التأكيد",
  "verified": "البريد مؤكّد",
  "reward": "تم استلام ٥ صناديق",
  "danger": "منطقة الخطر",
  "deletion": "حذف الحساب نهائيًا",
  "details": "احذف ملفك الشخصي وتقدّمك وملفات الدراسة والرسائل والإيصالات والعضويات نهائيًا. ستُغلق المجموعات التي تستضيفها للجميع ويحتفظ الأعضاء الآخرون بتقدّمهم. لا يمكن التراجع عن هذا الإجراء.",
  "resend": "إعادة الإرسال",
  "invalid": "الرابط غير صالح أو انتهت صلاحيته.",
  "conflict": "تسجيل الدخول لاستخدام الملف السحابي؟ سيبقى تقدّم الضيف منفصلًا على هذا الجهاز.",
  "request": "تم تسجيل طلب المراجعة. لم يُحذف أي شيء.",
  "retry": "إعادة المحاولة",
  "odds": "احتمالات صناديق النجوم",
  "practice": "تدريب",
  "sent": "أُرسلت رسالة التأكيد إلى بريدك الإلكتروني الجديد.",
  "close": "إغلاق",
  "checkNow": "أكّدت الإيميل — تحقّق الآن",
  "checkingNow": "جاري التحقق...",
  "notConfirmedYet": "لسه ما اتأكدش — افتح رسالة التأكيد في إيميلك أو اكتب الكود المكوّن من 6 أرقام",
  "otpLabel": "كود التأكيد المكوّن من 6 أرقام",
  "otpPlaceholder": "000000",
  "verifyCode": "تأكيد الكود",
  "verifyingCode": "جاري التأكيد...",
  "otpInvalidFormat": "أدخل الكود المكوّن من 6 أرقام من رسالة الإيميل.",
  "otpInvalidOrExpired": "الكود غير صحيح أو انتهت صلاحيته. راجع آخر رسالة أو أعد الإرسال.",
  "offlineVerify": "أنت غير متصل بالإنترنت. أعد الاتصال للتحقق من الإيميل أو تأكيده.",
  "verifiedToastTitle": "تم تأكيد بريدك الإلكتروني بنجاح ✓",
  "verifiedAndClaimedTitle": "تم تأكيد الإيميل واستلام ٥ صناديق نجمة! ✓",
  "verifiedAndClaimedDesc": "تمت إضافة ٥ صناديق 1★ غير مفتوحة إلى حسابك.",
  "pkceMismatchTitle": "تم فتح الرابط في متصفح آخر",
  "pkceMismatchDesc": "ارجع لتطبيق Levelia Focus واضغط «أكّدت الإيميل — تحقّق الآن» أو اكتب الكود المكوّن من 6 أرقام.",
  "linkExpiredTitle": "رابط التأكيد غير صالح أو انتهت صلاحيته",
  "linkExpiredDesc": "أعد إرسال رسالة التأكيد أو اكتب الكود المكوّن من 6 أرقام من داخل التطبيق.",
  "emailChangeStepOne": "تم تأكيد الرابط الأول — يُرجى تأكيد الرابط المُرسل لبريدك الآخر أيضاً."
}
};

export const liveCopy={
 openHere:["Open here","افتح هنا"],
 tapHere:["Tap here","اضغط هنا"],
 typeHere:["Type here","اكتب هنا"],
 chooseHere:["Choose here","اختار هنا"],
 adjustHere:["Adjust here","عدّل هنا"],
 confirmHere:["Pick & confirm here","اختر وثبّت هنا"],
 timerHere:["Pause / resume","إيقاف مؤقت / متابعة"],
 needTask:["Create an open task first, then link it for your five-second demo.","أنشئ مهمة الأول، وبعدها اربطها بالمؤقت لتجربة الخمس ثواني."],
 taskInfo:["Daily Tasks keeps your to-do list beside the timer.","هنا قائمة مهامك اليومية جنب المؤقت."],
 goalInfo:["Your daily goal counts completed focus sessions.","هدفك اليومي بيتحسب بعدد جلسات التركيز اللي بتكمّلها."],
 restart:["Restart from beginning","ابدأ من الأول"],
 chapters:["Chapters","المراحل"],
 savedTask:["Your task is already saved. Continue to use it.","مهمتك محفوظة. كمّل عشان تستخدمها."],
 intro:["What should Owen call you?","تحب أوين يناديك بإيه؟"],
 choose:["Choose your starter","اختار شخصيتك"],
 set:["Set daily goal","ثبّت هدفك اليومي"],
 reload:["Reload Dashboard","افتح الرئيسية من جديد"],
 finish:["Start studying","ابدأ مذاكرتك"],
 name:["Hi {name}, I’m Owen! This is your Dashboard. Let’s get your first win.","أهلاً يا {name}، أنا أوين! دي صفحتك. يلا نحقق أول إنجاز."],
 character:["Your character lives here. Change their look with cosmetics.","دي شخصيتك. غيّر شكلها بالإطارات والألقاب."],
 avatars:["Pick a free starter below. Avatars lets you change later.","اختار شخصية مجانية من هنا. تقدر تغيّرها من الشخصيات."],
 frame:["Tap your frame to browse frames from chests and seasons.","اضغط على الإطار عشان تشوف إطارات الصناديق والمواسم."],
 title:["Your title appears under your name. Find more in chests.","لقبك تحت اسمك. افتح صناديق عشان تلاقي ألقاب جديدة."],
 aura:["Aura shows your boost. Finish a level cycle to increase it.","الهالة بتبيّن قوة شخصيتك. كمّل دورة المستويات عشان تزودها."],
 power:["Use Power Saver to replace 3D animation with a portrait.","فعّل توفير الطاقة عشان تعرض صورة بدل الحركة."],
 level:["Level {level}. Focus and finish tasks to level up.","مستواك {level}. ركّز وخلّص مهام عشان تعلى."],
 xp:["{xp} more XP to level up. This bar fills as you earn it.","فاضلك {xp} خبرة للمستوى الجاي. الشريط بيتملي مع كل إنجاز."],
 daily:["Today you earned {earned} of {cap} general XP. The cap resets daily.","كسبت {earned} من {cap} خبرة عامة النهارده. الحد بيتجدد كل يوم."],
 season:["Before caps, one base XP earns {mult} weekly leaderboard XP.","قبل الحد اليومي، كل نقطة خبرة أساسية بتديك {mult} في ترتيب الأسبوع."],
 clock:["When this ends the season restarts. Your general level stays.","لما العد يخلص الموسم بيتجدد، ومستواك العام بيفضل."],
 fp:["You have {fp} FP. Earn points by leveling up and spend them on characters.","معاك {fp} نقطة تركيز. زوّد مستواك واستخدم النقط للشخصيات."],
 inbox:["Collect gifts and leaderboard rewards here.","استلم الهدايا ومكافآت الترتيب من هنا."],
 account:["Sign in here later to save progress across devices.","سجّل دخول من هنا بعدين عشان تحفظ تقدمك على أجهزتك."],
 stars:["Finish core tasks for stars. Optional tasks help, and half a star can carry over.","خلّص المهام الأساسية عشان تجمع نجوم. الاختيارية بتساعد ونص نجمة ممكن يترحّل."],
 pomodoro:["This counts consecutive days with qualifying focus sessions.","ده عدد الأيام اللي ركّزت فيها جلسات مؤهلة ورا بعض."],
 tasks:["Finish your daily task goals to keep this streak going.","كمّل هدف المهام كل يوم عشان تحافظ على السلسلة دي."],
 studyHub:["Your star streak tracks daily stars separately from focus.","سلسلة النجوم بتتابع نجومك اليومية لوحدها بعيد عن التركيز."],
 history:["Open history here to review your activity.","من هنا تراجع سجل نشاطك."],
 open:["Tap Daily Tasks to plan something real.","دوس على المهام اليومية عشان نخطط لحاجة عايز تخلصها."],
 field:["Type one thing you want to finish, then tap Next.","اكتب مهمة عايز تخلصها وبعدها دوس التالي."],
 priority:["Pick a priority for this task, then tap Next.","اختار أولوية المهمة، وبعدها اضغط «التالي»."],
 estimate:["Set the session count with + or −, then tap Next.","حدّد عدد الجلسات بعلامة + أو −، وبعدها اضغط «التالي»."],
 add:["Press + to save this task.","دوس على + عشان تحفظ المهمة."],
 list:["List shows your tasks together.","القائمة بتجمع مهامك كلها."],
 matrix:["Matrix groups tasks by priority.","المصفوفة بترتب المهام حسب الأولوية."],
 archive:["Archive keeps earlier days here.","الأرشيف فيه مهام الأيام اللي فاتت."],
 check:["Check this only when you finish. Leave it open for now.","علّم هنا لما تخلص المهمة. دلوقتي سيبها مفتوحة."],
 link:["Tap Focus beside your task to link it to the timer.","اضغط ركّز جنب مهمتك عشان تربطها بالمؤقت."],
 solo:["Solo follows your linked task.","التركيز الفردي بيتابع المهمة اللي ربطتها."],
 group:["Sign in later to focus with a group.","بعد تسجيل الدخول تقدر تذاكر مع مجموعة من هنا."],
 focus:["Focus counts study time when you finish.","وضع التركيز بيحسب وقت المذاكرة لما تكمّل."],
 rest:["Switch to Rest for a break between sessions.","اختار الراحة عشان تفصل بين الجلسات."],
 preset:["Choose a preset duration in minutes.","اختار مدة جاهزة بالدقايق."],
 custom:["Custom lets you set your own duration.","من مخصّص تقدر تضبط المدة بنفسك."],
 streak:["Focus for at least {min} minutes daily. Your first qualifying session earns {bonus} bonus XP before caps.","كمّل {min} دقايق على الأقل يوميًا. أول جلسة مؤهلة بتديك {bonus} خبرة إضافية قبل الحد."],
 bank:["Every {unit} minutes earn one base XP. Half now and half later count together.","كل {unit} دقايق بنقطة خبرة أساسية. لو جمعت نصهم دلوقتي والباقي بعدين بيتحسبوا سوا."],
 minutes:["You focused for {minutes} minutes today.","ركّزت {minutes} دقيقة النهارده."],
 goal:['How many real focus sessions do you want each day? Pick a number and tap “Set daily goal”.','تحب تكمّل كام جلسة حقيقية كل يوم؟ اختار العدد واضغط «ثبّت هدفك اليومي».'],
 deep:["Deep Focus cancels the whole session after {grace} seconds away.","التركيز العميق بيلغي الجلسة كلها لو خرجت {grace} ثانية."],
 notifications:["Allow notifications here later for timer alerts.","اسمح بالإشعارات من هنا بعدين عشان تنبيه المؤقت."],
 mute:["Toggle timer sounds here.","شغّل صوت المؤقت أو اقفله من هنا."],
 settings:["Adjust timer and sound preferences here.","ظبّط إعدادات المؤقت والصوت من هنا."],
 reset:["Reset returns the timer to its original duration.","إعادة بترجّع المؤقت لمدته الأصلية."],
 "study-hub":["Open Study Hub for notes and question banks.","مركز الدراسة للمذكرات وبنوك الأسئلة."],
 "top-up":["Visit the store for characters and packs.","المتجر للشخصيات والباقات."],
 "season-crates":["Open season chests here.","افتح صناديق الموسم من هنا."],
 leaderboard:["Compare ranks and review history here.","شوف ترتيبك وسجلك من هنا."],
 timer:["Five-second demo only. It adds no study time.","تجربة خمس ثواني بس. مش هتتحسب وقت مذاكرة."],
 start:["Tap Start for the five-second demo.","دوس ابدأ عشان نجرّب خمس ثواني."],
 pause:["Let the timer finish. Tap here to pause or resume.","سيب المؤقت يكمّل. اضغط هنا لو حابب توقفه مؤقتًا أو تكمّل."],
} as const;

export const studyCopy:Record<string,[string,string]>={
greet:["Hi {name} 🌸 Keep your lectures and practice questions here. Let’s try both!","أهلاً يا {name} 🌸 هنا هتجمع محاضراتك وتحل أسئلتك. تعالى نجرّب الاتنين مع بعض!"],
offer:["Finish both samples for a one-time +50 FP.","كمّل التجربتين وخد ٥٠ نقطة تركيز مرة واحدة."],
limits:["Daily limits · Planning {plan}, completion {done}, extra effort {extra} FP. The tour reward is separate.","هنا بتشوف كسبت كام نقطة. الحد اليومي للتخطيط {plan}، والإنجاز {done}، والاجتهاد {extra}. مكافأة الجولة منفصلة."],
plan:["Choose today’s materials here. Completed files count toward today’s progress.","من هنا بتختار هتذاكر إيه النهارده. كل ملف بتخلّصه بيتحسب في تقدّم اليوم."],
empty:["Import your first material to start planning. The samples stay out of your plan.","لما تضيف أول ملف تقدر تحطّه في خطة النهارده. التجربة مش هتدخل في خطتك."],
library:["Your folders and materials live here.","هنا هتلاقي مجلداتك وملفاتك."],
folder:["Make a folder for each subject and keep its lectures and questions together.","ممكن تعمل مجلد لكل مادة، وجوّاه تحط محاضراتها وأسئلتها."],
addMenu:["Add lets you import JSON or create a folder.","من إضافة تقدر تستورد ملف JSON أو تعمل مجلد."],
guide:["Open AI Guide to prepare a file.","دوس على دليل التحويل عشان تشوف إزاي تجهّز ملفك."],
mode:["Switch from study notes to questions. Each uses a different prompt.","اختار الأسئلة بدل المحاضرات. تعليمات الأسئلة مختلفة عن تعليمات المحاضرة."],
preview:["Open the prompt preview.","افتح معاينة التعليمات."],
promptText:["These instructions describe how to format the questions.","دي التعليمات اللي بتحدّد شكل الأسئلة في الملف."],
copyPrompt:["Copy the prompt here when you need it. Nothing is copied during the tour.","من هنا تنسخ التعليمات وقت ما تحتاجها. مش هننسخ حاجة دلوقتي."],
json:["Use the prompt with your file in an external assistant. Import the resulting JSON here.","بتستخدم التعليمات مع ملفك في مساعد خارجي، وبترجع هنا تستورد ملف JSON اللي طلعلك."],
dismiss:["Close the guide to return to your library.","اقفل الدليل عشان نرجع للمكتبة."],
samples:["Open the samples. No upload needed.","جهزتلك سؤال ومحاضرة عشان تجرّب بنفسك. افتح النماذج من غير ما ترفع أي ملف."],
shortcut:["Try built-in samples","جرّب النماذج الجاهزة"],
path:["The folder path shows where you are.","من المسار ده تعرف إنت في أي مجلد."],
search:["Search by name, or filter your library by type.","لو مكتبتك كبرت، ابحث بالاسم أو اختار نوع الملف."],
questions:["Select MCQs to see the question bank.","اختار الأسئلة عشان يظهر بنك الأسئلة."],
quizCard:["Open the sample question bank. Your imports will look like this too.","افتح بنك الأسئلة التجريبي. أسئلتك بعد الاستيراد هتظهر بنفس الشكل."],
training:["Practice gives instant feedback. Exam waits until submission.","التدريب بيوريك النتيجة فورًا. الامتحان بيستنى لحد ما تسلّم."],
layout:["Show one question at a time or see the whole list.","اعرض سؤال واحد أو القائمة كلها."],
shuffle:["Shuffle changes the question order.","من هنا تقدر تغيّر ترتيب الأسئلة عشوائيًا."],
map:["Use the question map to jump between questions.","من الخريطة تقدر تنقل بين الأسئلة."],
stem:["Read the question, then try an answer.","اقرأ السؤال وجرّب تجاوب."],
answer:["Pick any answer, even if you’re unsure.","اختار إجابة بنفسك، حتى لو مش متأكد."],
correct:["That’s right! Read the explanation to help it stick.","إجابة مظبوطة! بص على الشرح عشان تثبّت المعلومة."],
wrong:["No worries. Here’s the right answer and why.","ولا يهمك، هنا هتشوف الإجابة الصح والسبب."],
memory:["Use this tip to remember the key idea.","المعلومة دي هتساعدك تفتكر الفكرة الأساسية."],
flag:["Flag the question so you can revisit it.","اضغط على العلم عشان ترجع للسؤال الصعب بعدين."],
counter:["This counts answered questions.","هنا بتشوف جاوبت كام سؤال."],
nextQuestion:["Next moves you to another question.","من التالي تقدر تفتح السؤال اللي بعده."],
quizBack:["Tap Back to return to the sample folder.","اضغط رجوع عشان نرجع لمجلد النماذج."],
lectures:["Choose Study Notes to find the lecture.","اختار المحاضرات عشان نفتح المذكّرة."],
notesCard:["Open the lecture to see how imported notes look.","دلوقتي افتح المحاضرة. كده هتشوف شكل مذكّراتك بعد الاستيراد."],
heading:["Each page has a number and title.","لكل صفحة رقم وعنوان."],
index:["The index takes you directly to any page.","من الفهرس تقدر تروح لأي صفحة."],
settingsOpen:["Tap Aa to open reading settings.","اضغط Aa عشان تفتح إعدادات القراءة."],
font:["Change the text size here.","من هنا تكبّر الخط أو تصغّره."],
aids:["Show or hide memory aids here.","من هنا تظهر أو تخفي وسائل التذكّر."],
settingsClose:["Tap Aa again to close settings.","اضغط Aa تاني عشان تقفل الإعدادات."],
bookmark:["Bookmark a page to find it again.","من العلامة دي تقدر ترجع لمكانك."],
turn:["Turn to the next page.","اقلب للصفحة اللي بعدها."],
mark:["Mark this page complete.","علّم على الصفحة دي إنك خلصتها."],
progress:["The bar now includes the page you finished.","الشريط اتحرّك بعد ما خلّصت الصفحة."],
readerBack:["Return to the library.","اضغط رجوع عشان نرجع للمكتبة."],
finish:["You tried questions and lectures. Ready to use your own material?","جرّبت الأسئلة والمحاضرات بنفسك. جاهز تكمّل بمادتك؟"],
missingQuiz:["Try the question bank to finish both samples.","جرّب بنك الأسئلة عشان تكمّل التجربتين."],
finishLabel:["Finish Tour","أنهِ الجولة"],
balance:["+50 FP 🌸","+50 نقطة تركيز 🌸"],
pending:["Reward pending. We’ll retry automatically.","المكافأة قيد التأكيد. هنحاول تاني تلقائيًا."]
};
