import Dexie, { type Table } from "dexie";
import type {
  CoachChatMessage,
  CoachReview,
  LoggedSet,
  Plan,
  PlannedExercise,
  PlannedSession,
  PlanRevision,
  PlanWeek,
  Profile,
  WorkoutLog,
} from "@/domain/entities";

/**
 * Схема IndexedDB. Кожна таблиця відповідає майбутній таблиці Postgres.
 * Зміна схеми = нова `this.version(n)` з міграцією, стару версію не чіпати.
 */
export class PeriodisationDB extends Dexie {
  profiles!: Table<Profile, string>;
  plans!: Table<Plan, string>;
  planWeeks!: Table<PlanWeek, string>;
  plannedSessions!: Table<PlannedSession, string>;
  plannedExercises!: Table<PlannedExercise, string>;
  planRevisions!: Table<PlanRevision, string>;
  workoutLogs!: Table<WorkoutLog, string>;
  loggedSets!: Table<LoggedSet, string>;
  coachReviews!: Table<CoachReview, string>;
  coachMessages!: Table<CoachChatMessage, string>;

  constructor(name = "periodisation") {
    super(name);
    this.version(1).stores({
      profiles: "id, userId",
      plans: "id, userId, [userId+active]",
      planWeeks: "id, userId, planId",
      plannedSessions: "id, userId, planId, date",
      plannedExercises: "id, userId, planId, sessionId",
      planRevisions: "id, userId, planId",
      workoutLogs: "id, userId, planId, sessionId, date",
      loggedSets: "id, userId, logId",
      coachReviews: "id, userId, planId, createdAt",
      coachMessages: "id, userId, reviewId, createdAt",
    });
  }
}
