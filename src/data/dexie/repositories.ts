import type {
  BaseEntity,
  CoachChatMessage,
  CoachReview,
  ExerciseChange,
  IsoDate,
  LoggedSet,
  Plan,
  PlanRevision,
  Profile,
  RecommendationDecision,
  WorkoutLog,
} from "@/domain/entities";
import { nowIso } from "@/lib/dates";
import { uuid } from "@/lib/uuid";
import type {
  CoachReviewRepository,
  GeneratedPlan,
  LogRepository,
  NewEntity,
  PlanBundle,
  PlanRepository,
  ProfileRepository,
  Repositories,
} from "../repositories";
import type { PeriodisationDB } from "./db";

function stamp<T>(userId: string, input: NewEntity<T>, existing?: BaseEntity): T {
  const now = nowIso();
  return {
    ...input,
    id: input.id ?? existing?.id ?? uuid(),
    userId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  } as T;
}

class DexieProfileRepository implements ProfileRepository {
  constructor(private db: PeriodisationDB, private userId: string) {}

  async get(): Promise<Profile | null> {
    return (await this.db.profiles.where("userId").equals(this.userId).first()) ?? null;
  }

  async save(input: NewEntity<Profile>): Promise<Profile> {
    const existing = await this.get();
    const profile = stamp<Profile>(this.userId, { ...input, id: existing?.id ?? input.id }, existing ?? undefined);
    await this.db.profiles.put(profile);
    return profile;
  }
}

class DexiePlanRepository implements PlanRepository {
  constructor(private db: PeriodisationDB, private userId: string) {}

  async getActive(): Promise<Plan | null> {
    const plans = await this.db.plans.where("userId").equals(this.userId).toArray();
    const active = plans.filter((p) => p.active).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return active[0] ?? null;
  }

  async getBundle(planId: string): Promise<PlanBundle | null> {
    const plan = await this.db.plans.get(planId);
    if (!plan || plan.userId !== this.userId) return null;
    const [weeks, sessions, exercises] = await Promise.all([
      this.db.planWeeks.where("planId").equals(planId).toArray(),
      this.db.plannedSessions.where("planId").equals(planId).toArray(),
      this.db.plannedExercises.where("planId").equals(planId).toArray(),
    ]);
    weeks.sort((a, b) => a.weekIndex - b.weekIndex);
    sessions.sort((a, b) => a.date.localeCompare(b.date) || a.dayIndex - b.dayIndex);
    exercises.sort((a, b) => a.order - b.order);
    return { plan, weeks, sessions, exercises };
  }

  async getSession(sessionId: string) {
    const s = await this.db.plannedSessions.get(sessionId);
    return s && s.userId === this.userId ? s : null;
  }

  async saveGenerated(generated: GeneratedPlan): Promise<Plan> {
    const { db, userId } = this;
    return db.transaction(
      "rw",
      [db.plans, db.planWeeks, db.plannedSessions, db.plannedExercises],
      async () => {
        const others = await db.plans.where("userId").equals(userId).toArray();
        await Promise.all(others.filter((p) => p.active).map((p) => db.plans.update(p.id, { active: false, updatedAt: nowIso() })));

        const plan = stamp<Plan>(userId, { ...generated.plan, active: true });
        await db.plans.add(plan);
        await db.planWeeks.bulkAdd(generated.weeks.map((w) => stamp(userId, { ...w, planId: plan.id })));

        // Сесії й вправи можуть посилатися на тимчасові id — зберігаємо їх як є, але з planId.
        await db.plannedSessions.bulkAdd(generated.sessions.map((s) => stamp(userId, { ...s, planId: plan.id })));
        await db.plannedExercises.bulkAdd(generated.exercises.map((e) => stamp(userId, { ...e, planId: plan.id })));
        return plan;
      },
    );
  }

  async applyChanges(
    planId: string,
    changes: ExerciseChange[],
    meta: { reason: string; coachReviewId: string | null; recommendationIndex: number | null },
  ): Promise<PlanRevision> {
    const { db, userId } = this;
    return db.transaction("rw", [db.plans, db.plannedExercises, db.planRevisions], async () => {
      const plan = await db.plans.get(planId);
      if (!plan || plan.userId !== userId) throw new Error("План не знайдено");
      const now = nowIso();
      for (const change of changes) {
        const ex = await db.plannedExercises.get(change.exerciseId);
        if (!ex || ex.planId !== planId) throw new Error(`Вправу ${change.exerciseId} не знайдено`);
        await db.plannedExercises.update(change.exerciseId, { ...change.after, updatedAt: now });
      }
      const revision = plan.revision + 1;
      await db.plans.update(planId, { revision, updatedAt: now });
      const rev = stamp<PlanRevision>(userId, {
        planId,
        revision,
        reason: meta.reason,
        coachReviewId: meta.coachReviewId,
        recommendationIndex: meta.recommendationIndex,
        changes,
        revertedAt: null,
      });
      await db.planRevisions.add(rev);
      return rev;
    });
  }

  async listRevisions(planId: string): Promise<PlanRevision[]> {
    const revs = await this.db.planRevisions.where("planId").equals(planId).toArray();
    return revs.filter((r) => r.userId === this.userId).sort((a, b) => b.revision - a.revision);
  }

  async revertRevision(revisionId: string): Promise<void> {
    const { db, userId } = this;
    await db.transaction("rw", [db.plannedExercises, db.planRevisions], async () => {
      const rev = await db.planRevisions.get(revisionId);
      if (!rev || rev.userId !== userId) throw new Error("Ревізію не знайдено");
      if (rev.revertedAt) return;
      const now = nowIso();
      for (const change of rev.changes) {
        await db.plannedExercises.update(change.exerciseId, { ...change.before, updatedAt: now });
      }
      await db.planRevisions.update(revisionId, { revertedAt: now, updatedAt: now });
    });
  }
}

class DexieLogRepository implements LogRepository {
  constructor(private db: PeriodisationDB, private userId: string) {}

  private mine<T extends BaseEntity>(rows: T[]): T[] {
    return rows.filter((r) => r.userId === this.userId);
  }

  async get(logId: string) {
    const log = await this.db.workoutLogs.get(logId);
    return log && log.userId === this.userId ? log : null;
  }

  async getBySession(sessionId: string) {
    const logs = this.mine(await this.db.workoutLogs.where("sessionId").equals(sessionId).toArray());
    return logs[0] ?? null;
  }

  async listByPlan(planId: string) {
    const logs = this.mine(await this.db.workoutLogs.where("planId").equals(planId).toArray());
    return logs.sort((a, b) => a.date.localeCompare(b.date));
  }

  async listSince(planId: string, fromDate: IsoDate) {
    return (await this.listByPlan(planId)).filter((l) => l.date >= fromDate);
  }

  async save(input: NewEntity<WorkoutLog>): Promise<WorkoutLog> {
    const existing = input.id ? await this.get(input.id) : await this.getBySession(input.sessionId);
    const log = stamp<WorkoutLog>(this.userId, input, existing ?? undefined);
    await this.db.workoutLogs.put(log);
    return log;
  }

  async replaceSets(logId: string, sets: NewEntity<LoggedSet>[]): Promise<LoggedSet[]> {
    const { db, userId } = this;
    return db.transaction("rw", db.loggedSets, async () => {
      await db.loggedSets.where("logId").equals(logId).delete();
      const rows = sets.map((s) => stamp<LoggedSet>(userId, { ...s, logId }));
      await db.loggedSets.bulkAdd(rows);
      return rows;
    });
  }

  async listSets(logIds: string[]): Promise<LoggedSet[]> {
    if (logIds.length === 0) return [];
    const rows = this.mine(await this.db.loggedSets.where("logId").anyOf(logIds).toArray());
    return rows.sort((a, b) => a.setIndex - b.setIndex);
  }
}

class DexieCoachReviewRepository implements CoachReviewRepository {
  constructor(private db: PeriodisationDB, private userId: string) {}

  async list(planId: string): Promise<CoachReview[]> {
    const rows = await this.db.coachReviews.where("planId").equals(planId).toArray();
    return rows.filter((r) => r.userId === this.userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async get(reviewId: string) {
    const r = await this.db.coachReviews.get(reviewId);
    return r && r.userId === this.userId ? r : null;
  }

  async save(input: NewEntity<CoachReview>): Promise<CoachReview> {
    const existing = input.id ? await this.get(input.id) : null;
    const review = stamp<CoachReview>(this.userId, input, existing ?? undefined);
    await this.db.coachReviews.put(review);
    return review;
  }

  async setDecision(reviewId: string, index: number, decision: RecommendationDecision) {
    const review = await this.get(reviewId);
    if (!review) throw new Error("Розбір не знайдено");
    const decisions = [...review.decisions];
    decisions[index] = decision;
    await this.db.coachReviews.update(reviewId, { decisions, updatedAt: nowIso() });
  }

  async listMessages(reviewId: string): Promise<CoachChatMessage[]> {
    const rows = await this.db.coachMessages.where("reviewId").equals(reviewId).toArray();
    return rows.filter((m) => m.userId === this.userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async addMessage(input: NewEntity<CoachChatMessage>): Promise<CoachChatMessage> {
    const msg = stamp<CoachChatMessage>(this.userId, input);
    await this.db.coachMessages.add(msg);
    return msg;
  }
}

export function createDexieRepositories(db: PeriodisationDB, userId: string): Repositories {
  return {
    profile: new DexieProfileRepository(db, userId),
    plans: new DexiePlanRepository(db, userId),
    logs: new DexieLogRepository(db, userId),
    coach: new DexieCoachReviewRepository(db, userId),
  };
}
