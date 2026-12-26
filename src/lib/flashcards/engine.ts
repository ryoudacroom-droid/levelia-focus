import {
  dateChrono, defineScheduler, Rating, State, type Grade,
  schedulerDesiredRetentionMiddleware, schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware, schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware, schedulerMonotonicIntervalMiddleware,
} from "ts-fsrs";
import { FSRS6Model, FSRS6_DEFAULT_WEIGHTS } from "ts-fsrs/models/fsrs-6";
import { formatDateKey } from "../rpg-engine";

export { Rating, State, formatDateKey as studyDay };
export type { Grade };

const policies = {
  quick: { learningSteps: ["5m"], relearningSteps: ["5m"], desiredRetention: .90 },
  balanced: { learningSteps: ["1m", "10m"], relearningSteps: ["10m"], desiredRetention: .90 },
  memorization: { learningSteps: ["1m", "10m", "1h"], relearningSteps: ["10m", "30m"], desiredRetention: .93 },
} as const;
export type Preset = keyof typeof policies;
const version = { engine: "ts-fsrs@6.0.1/FSRS-6", policyVersion: 1 } as const;

// Static model import keeps offline grades independent of lazy model downloads.
// Use upstream scheduling policies in their native order, omitting optional fuzz.
const definition = defineScheduler({ model: FSRS6Model, chrono: dateChrono }).use(
  schedulerDesiredRetentionMiddleware, schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware, schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware, schedulerMonotonicIntervalMiddleware,
);

function engine(preset: Preset) {
  const policy = policies[preset];
  return definition.create({ config: {
    weights: [...FSRS6_DEFAULT_WEIGHTS], enableShortTerm: true,
    fractionalDays: false, allowModelOverride: false,
    numRelearningSteps: policy.relearningSteps.length,
    desiredRetention: policy.desiredRetention,
    learningSteps: [...policy.learningSteps], relearningSteps: [...policy.relearningSteps],
  } });
}

const engines = { quick: engine("quick"), balanced: engine("balanced"), memorization: engine("memorization") };
type Memory = ReturnType<ReturnType<typeof engine>["newCard"]>;

function serialize(card: Memory) {
  return { ...card, dueAt: card.dueAt.getTime(), lastReviewAt: card.lastReviewAt?.getTime() ?? null };
}

export type Schedule = typeof version & {
  memory: ReturnType<typeof serialize>;
  dueDay: string;
  gradedDay: string | null;
  activePreset: Preset | null;
};

export function initialSchedule(at: number): Schedule {
  return {
    ...version,
    memory: serialize(engines.balanced.newCard({ now: new Date(at) })),
    dueDay: formatDateKey(at), gradedDay: null, activePreset: null,
  };
}

export function isStep({ memory }: Schedule) {
  return memory.state === State.Learning || memory.state === State.Relearning;
}

export function transition(previous: Schedule, at: number, grade: Grade, selected: Preset = "balanced") {
  if (previous.engine !== version.engine || previous.policyVersion !== version.policyVersion) {
    throw new Error("Unsupported schedule version");
  }
  const preset = previous.activePreset ?? selected;
  const scheduler = engines[preset];
  const { dueAt, lastReviewAt, ...fields } = previous.memory;
  const now = new Date(at);
  const { card, revlog } = scheduler.review({
    card: { ...fields, dueAt: new Date(dueAt), lastReviewAt: lastReviewAt === null ? null : new Date(lastReviewAt) },
    now, grade,
  });
  const memory = serialize(card);
  const review = card.state === State.Review;
  // Calendar addition keeps a model day a local day across 23/25-hour days.
  // The underlying engine instant remains untouched for later reviews.
  const dueDay = review
    ? formatDateKey(new Date(at).setDate(now.getDate() + card.scheduledDays))
    : formatDateKey(memory.dueAt);
  const after: Schedule = {
    ...version, memory, dueDay, gradedDay: formatDateKey(at), activePreset: review ? null : preset,
  };
  return {
    ...version, after, preset,
    parameters: scheduler.config,
    log: { ...revlog, dueAt: revlog.dueAt.getTime(), lastReviewAt: revlog.lastReviewAt?.getTime() ?? null,
      reviewTime: revlog.reviewTime.getTime() },
    difficultHint: fields.state === State.Review && grade === Rating.Again && card.lapses === 8,
  } as const;
}
