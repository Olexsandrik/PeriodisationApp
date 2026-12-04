/**
 * Інтерфейси доступу до даних. UI, генератор і тренер працюють ТІЛЬКИ з ними.
 * Зараз реалізація — Dexie (IndexedDB), пізніше — Supabase з тими ж інтерфейсами.
 * Ідентифікатор користувача задається при створенні репозиторію, а не в кожному виклику.
 */
import type {
  CoachChatMessage,
  CoachReview,
  ExerciseChange,
  IsoDate,
  LoggedSet,
  Plan,
  PlannedExercise,
  PlannedSession,
  PlanRevision,
  PlanWeek,
  Profile,
  RecommendationDecision,
  WorkoutLog,
} from "@/domain/entities";

/** Поля, які репозиторій заповнює сам. */
export type NewEntity<T> = Omit<T, "id" | "userId" | "createdAt" | "updatedAt"> & {
  id?: string;
};

export interface ProfileRepository {
  get(): Promise<Profile | null>;
  save(profile: NewEntity<Profile>): Promise<Profile>;
}

export interface GeneratedPlan {
  plan: NewEntity<Plan>;
  weeks: NewEntity<PlanWeek>[];
  sessions: NewEntity<PlannedSession>[];
  exercises: NewEntity<PlannedExercise>[];
}

export interface PlanBundle {
  plan: Plan;
  weeks: PlanWeek[];
  sessions: PlannedSession[];
  exercises: PlannedExercise[];
}

export interface PlanRepository {
  getActive(): Promise<Plan | null>;
  getBundle(planId: string): Promise<PlanBundle | null>;
  getSession(sessionId: string): Promise<PlannedSession | null>;
  /** Зберігає згенерований план і робить його активним (попередні — неактивні). */
  saveGenerated(generated: GeneratedPlan): Promise<Plan>;
  /** Атомарно застосовує зміни вправ і записує ревізію. */
  applyChanges(
    planId: string,
    changes: ExerciseChange[],
    meta: { reason: string; coachReviewId: string | null; recommendationIndex: number | null },
  ): Promise<PlanRevision>;
  listRevisions(planId: string): Promise<PlanRevision[]>;
  revertRevision(revisionId: string): Promise<void>;
}

export interface LogRepository {
  get(logId: string): Promise<WorkoutLog | null>;
  getBySession(sessionId: string): Promise<WorkoutLog | null>;
  listByPlan(planId: string): Promise<WorkoutLog[]>;
  save(log: NewEntity<WorkoutLog>): Promise<WorkoutLog>;
  /** Повністю замінює сети тренування. */
  replaceSets(logId: string, sets: NewEntity<LoggedSet>[]): Promise<LoggedSet[]>;
  listSets(logIds: string[]): Promise<LoggedSet[]>;
  listSince(planId: string, fromDate: IsoDate): Promise<WorkoutLog[]>;
}

export interface CoachReviewRepository {
  list(planId: string): Promise<CoachReview[]>;
  get(reviewId: string): Promise<CoachReview | null>;
  save(review: NewEntity<CoachReview>): Promise<CoachReview>;
  setDecision(reviewId: string, index: number, decision: RecommendationDecision): Promise<void>;
  listMessages(reviewId: string): Promise<CoachChatMessage[]>;
  addMessage(message: NewEntity<CoachChatMessage>): Promise<CoachChatMessage>;
}

export interface Repositories {
  profile: ProfileRepository;
  plans: PlanRepository;
  logs: LogRepository;
  coach: CoachReviewRepository;
}
