/**
 * Доменні сутності. Чисті типи без залежностей від БД чи UI.
 *
 * Правила, щоб дані без змін переїхали в Postgres (Supabase):
 * - кожна сутність має `id` (UUID), `userId`, `createdAt`, `updatedAt` (ISO-рядки);
 * - вкладені дані зберігаються окремими сутностями з посиланням (FK), а не масивами;
 * - календарні дати — рядки `YYYY-MM-DD` (тип `IsoDate`).
 */

import type { CoachResponse } from "@/coach/schema";

export type IsoDate = string; // YYYY-MM-DD
export type IsoDateTime = string; // повний ISO 8601

export interface BaseEntity {
  id: string;
  userId: string;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export const LIFTS = ["squat", "bench", "deadlift"] as const;
export type Lift = (typeof LIFTS)[number];

export const LIFT_LABELS: Record<Lift, string> = {
  squat: "Присід",
  bench: "Жим лежачи",
  deadlift: "Станова тяга",
};

export type PerLift<T> = Record<Lift, T>;

export const PERIODIZATION_TYPES = ["block", "dup", "linear"] as const;
export type PeriodizationType = (typeof PERIODIZATION_TYPES)[number];

export const PERIODIZATION_LABELS: Record<PeriodizationType, string> = {
  block: "Блокова",
  dup: "Хвилеподібна (DUP)",
  linear: "Лінійна",
};

export interface Equipment {
  belt: boolean;
  kneeSleeves: boolean;
  kneeWraps: boolean;
  wristWraps: boolean;
  other: string;
}

export interface Profile extends BaseEntity {
  name: string;
  bodyweightKg: number | null;
  weightClass: string;
  competitionName: string;
  competitionDate: IsoDate | null;
  /** Поточні максимуми (1RM або e1RM), від яких рахується план. */
  oneRepMaxKg: PerLift<number>;
  /** Цілі на змагання. */
  goalKg: PerLift<number | null>;
  priorityLift: Lift | null;
  injuries: string;
  techniqueNotes: string;
  equipment: Equipment;
  periodization: PeriodizationType;
  daysPerWeek: 3 | 4;
  /** Публічне посилання на фото у Supabase Storage (bucket avatars). */
  avatarUrl: string | null;
}

export const PHASES = [
  "accumulation",
  "transformation",
  "realization",
  "hypertrophy",
  "strength",
  "undulating",
  "peaking",
  "taper",
  "deload",
  "competition",
] as const;
export type Phase = (typeof PHASES)[number];

export const PHASE_LABELS: Record<Phase, string> = {
  accumulation: "Накопичення",
  transformation: "Трансформація",
  realization: "Реалізація",
  hypertrophy: "Гіпертрофія",
  strength: "Сила",
  undulating: "Хвилеподібна",
  peaking: "Пікінг",
  taper: "Підведення",
  deload: "Розвантаження",
  competition: "Змагання",
};

export interface Plan extends BaseEntity {
  name: string;
  type: PeriodizationType;
  startDate: IsoDate; // понеділок першого тижня
  competitionDate: IsoDate | null;
  totalWeeks: number;
  daysPerWeek: 3 | 4;
  /** Максимуми, від яких згенеровано план. */
  oneRepMaxKg: PerLift<number>;
  active: boolean;
  /** Номер ревізії; збільшується при кожному застосуванні рекомендації. */
  revision: number;
}

export interface PlanWeek extends BaseEntity {
  planId: string;
  weekIndex: number; // 0-based
  phase: Phase;
  startDate: IsoDate;
}

export interface PlannedSession extends BaseEntity {
  planId: string;
  weekIndex: number;
  dayIndex: number;
  date: IsoDate;
  title: string;
}

/** Робота у вправі на тренуванні: `sets` × `reps` @ `weightKg` (RPE `targetRpe`). */
export interface PlannedExercise extends BaseEntity {
  planId: string;
  sessionId: string;
  order: number;
  lift: Lift;
  sets: number;
  reps: number;
  percent1RM: number; // 0..1
  weightKg: number;
  targetRpe: number;
}

/** Запис змін плану, щоб можна було відкотити застосовану рекомендацію. */
export interface PlanRevision extends BaseEntity {
  planId: string;
  revision: number;
  reason: string;
  coachReviewId: string | null;
  recommendationIndex: number | null;
  changes: ExerciseChange[];
  revertedAt: IsoDateTime | null;
}

export interface ExerciseValues {
  sets: number;
  reps: number;
  weightKg: number;
  percent1RM: number;
  targetRpe: number;
}

export interface ExerciseChange {
  exerciseId: string;
  before: ExerciseValues;
  after: ExerciseValues;
}

export type WorkoutStatus = "in_progress" | "completed" | "skipped";

export interface WorkoutLog extends BaseEntity {
  planId: string;
  sessionId: string;
  date: IsoDate;
  status: WorkoutStatus;
  notes: string;
  completedAt: IsoDateTime | null;
}

export interface LoggedSet extends BaseEntity {
  logId: string;
  plannedExerciseId: string | null;
  lift: Lift;
  setIndex: number;
  weightKg: number;
  reps: number;
  rpe: number | null;
  note: string;
}

export type RecommendationStatus = "pending" | "applied" | "rejected" | "acknowledged";

export interface RecommendationDecision {
  status: RecommendationStatus;
  decidedAt: IsoDateTime | null;
  revisionId: string | null;
  note: string;
}

export type ReviewKind = "week" | "session";

export interface CoachReview extends BaseEntity {
  planId: string;
  kind: ReviewKind;
  weekIndex: number;
  sessionId: string | null;
  model: string;
  /** Знімок контексту, з яким робився розбір (використовується в чаті). */
  context: unknown;
  /** Відповідь тренера (валідована схемою CoachResponse). */
  response: CoachResponse;
  decisions: RecommendationDecision[];
}

export interface CoachChatMessage extends BaseEntity {
  reviewId: string;
  role: "user" | "assistant";
  content: string;
}
