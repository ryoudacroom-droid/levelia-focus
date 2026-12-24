import { eligible, type Practice } from "./study-tour";
import type { GameState } from "../types/game";
import {
  awardGeneralExpOnly,
  EXP_PER_LEVEL,
  formatDateKey,
  getEffectiveNow,
  getOrCreateDailyLog,
  recordStreakCompletion,
  syncTodoStarsForToday,
} from "./rpg-engine";
import { computeProgressionFpDelta } from "./focus-points";
export type Journey = NonNullable<GameState["journey"]>;
export function initialJourney(existing: boolean, level: number): Journey {
  return existing || level > 1
    ? { dashboardTutorialCompleted: level > 1 }
    : { tour: "intro" };
}
export function guideTask(
  s: GameState,
  title: string,
  id: string,
  now: number,
): GameState {
  if (s.journey?.tour !== "add" || !title.trim() || s.journey.taskId) return s;
  const date = formatDateKey(getEffectiveNow(s, now));
  const task = {
    id,
    title: title.trim().slice(0, 120),
    createdAt: now,
    completed: false,
    estimatedSessions: s.journey.estimate ?? 1,
    completedSessions: 0,
    priority: s.journey.priority ?? ("do" as const),
  };
  return syncTodoStarsForToday(
    {
      ...s,
      journey: { ...s.journey, taskId: id, tour: "list" },
      tasksByDate: {
        ...s.tasksByDate,
        [date]: [...(s.tasksByDate[date] ?? []), task],
      },
    },
    now,
    { allowAward: false },
  ).state;
}
export function finishDemo(
  s: GameState,
  now: number,
  elapsedMs: number,
  replay: boolean,
): GameState {
  const j = s.journey,
    g = s.general;
  if (
    replay ||
    !(elapsedMs >= 5000) ||
    j?.checkpoint?.paused ||
    j?.tour !== "pause" ||
    j.linkedTaskId !== j.taskId ||
    !Object.values(s.tasksByDate).some((tasks) =>
      tasks.some((t) => t.id === j.taskId),
    ) ||
    !j.taskId ||
    j.dashboardTutorialCompleted ||
    g.level !== 1 ||
    g.boost ||
    j.events?.includes("dashboard.v1")
  )
    return s;
  const date = formatDateKey(getEffectiveNow(s, now));
  const xp = awardGeneralExpOnly(s, EXP_PER_LEVEL - g.exp).state.general;
  const delta = computeProgressionFpDelta({
    prevCycle: 0,
    prevLevel: g.rewardedGeneralLevel ?? 1,
    prevBoostRewarded: 0,
    nextCycle: 0,
    nextLevel: 2,
  });
  return {
    ...s,
    general: {
      ...g,
      ...xp,
      highestRewardedGeneralLevel: 2,
      rewardedGeneralLevel: delta.nextRewardedLevel,
      rewardedGeneralLevelCycle: 0,
      rewardedBoostCount: 0,
    },
    focusPoints: (s.focusPoints ?? 0) + delta.levelFp,
    streaks: {
      ...s.streaks,
      pomodoro: recordStreakCompletion(s.streaks.pomodoro, date),
    },
    dailyHistory: {
      ...s.dailyHistory,
      [date]: { ...getOrCreateDailyLog(s, date), pomodoroStreakDone: true },
    },
    journey: {
      ...j,
      dashboard: undefined,
      tour: "save",
      checkpoint: undefined,
      dashboardTutorialCompleted: true,
      events: [...(j.events ?? []), "dashboard.v1"],
    },
  };
}
export function finishStudy(
  s: GameState,
  guest: boolean,
  p: Practice,
  replay: boolean,
): GameState {
  if (!eligible(p, replay) || s.journey?.studyHubTutorialCompleted) return s;
  const j = s.journey;
  if (j?.studyHubTutorialRewardClaimed || j?.events?.includes("study.v1"))
    return s;
  return {
    ...s,
    focusPoints: (s.focusPoints ?? 0) + (guest ? 50 : 0),
    journey: {
      ...j,
      study: undefined,
      studyHubTutorialCompleted: true,
      claim: guest ? "confirmed" : "pending",
      studyHubTutorialRewardClaimed: guest,
      events: guest ? [...(j?.events ?? []), "study.v1"] : j?.events,
    },
  };
}
