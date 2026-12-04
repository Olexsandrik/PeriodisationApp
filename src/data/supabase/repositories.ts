import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ExerciseChange,
  IsoDate,
  LoggedSet,
  Plan,
  PlannedExercise,
  PlannedSession,
  PlanRevision,
  PlanWeek,
  Profile,
  WorkoutLog,
} from "@/domain/entities";
import { uuid } from "@/lib/uuid";
import type {
  GeneratedPlan,
  LogRepository,
  NewEntity,
  PlanBundle,
  PlanRepository,
  ProfileRepository,
} from "../repositories";
import { stamp } from "../stamp";
import { fromRow, toRow } from "./mapping";

type Row = Record<string, unknown>;

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const many = <T>(rows: Row[] | null) => (rows ?? []).map((r) => fromRow<T>(r));

/**
 * Репозиторії на Supabase (Postgres). Доступ до чужих рядків блокує RLS на сервері;
 * фільтр за user_id тут — лише для ясності й індексів.
 */
class SupabaseProfileRepository implements ProfileRepository {
  constructor(private sb: SupabaseClient, private userId: string) {}

  async get(): Promise<Profile | null> {
    const row = check(await this.sb.from("profiles").select("*").eq("user_id", this.userId).maybeSingle());
    return row ? fromRow<Profile>(row) : null;
  }

  async save(input: NewEntity<Profile>): Promise<Profile> {
    const existing = await this.get();
    const profile = stamp<Profile>(this.userId, { ...input, id: existing?.id ?? input.id }, existing ?? undefined);
    check(await this.sb.from("profiles").upsert(toRow(profile), { onConflict: "user_id" }));
    return profile;
  }
}

class SupabasePlanRepository implements PlanRepository {
  constructor(private sb: SupabaseClient, private userId: string) {}

  async getActive(): Promise<Plan | null> {
    const row = check(
      await this.sb
        .from("plans")
        .select("*")
        .eq("user_id", this.userId)
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    return row ? fromRow<Plan>(row) : null;
  }

  async getBundle(planId: string): Promise<PlanBundle | null> {
    const planRow = check(await this.sb.from("plans").select("*").eq("id", planId).maybeSingle());
    if (!planRow) return null;
    const [weeks, sessions, exercises] = await Promise.all([
      this.sb.from("plan_weeks").select("*").eq("plan_id", planId).order("week_index"),
      this.sb.from("planned_sessions").select("*").eq("plan_id", planId).order("date").order("day_index"),
      this.sb.from("planned_exercises").select("*").eq("plan_id", planId).order("sort_order"),
    ]);
    return {
      plan: fromRow<Plan>(planRow),
      weeks: many<PlanWeek>(check(weeks)),
      sessions: many<PlannedSession>(check(sessions)),
      exercises: many<PlannedExercise>(check(exercises)),
    };
  }

  async getSession(sessionId: string) {
    const row = check(await this.sb.from("planned_sessions").select("*").eq("id", sessionId).maybeSingle());
    return row ? fromRow<PlannedSession>(row) : null;
  }

  async saveGenerated(generated: GeneratedPlan): Promise<Plan> {
    const { userId } = this;
    const plan = stamp<Plan>(userId, { ...generated.plan, active: true });
    const withPlan = <T extends object>(x: NewEntity<T>) => toRow(stamp<T>(userId, { ...x, planId: plan.id } as NewEntity<T>));
    check(
      await this.sb.rpc("save_generated_plan", {
        p: {
          plan: toRow(plan),
          weeks: generated.weeks.map((w) => withPlan<PlanWeek>(w)),
          sessions: generated.sessions.map((s) => withPlan<PlannedSession>(s)),
          exercises: generated.exercises.map((e) => withPlan<PlannedExercise>(e)),
        },
      }),
    );
    return plan;
  }

  async applyChanges(
    planId: string,
    changes: ExerciseChange[],
    meta: { reason: string; coachReviewId: string | null; recommendationIndex: number | null },
  ): Promise<PlanRevision> {
    const row = check(
      await this.sb.rpc("apply_plan_changes", {
        p_id: uuid(),
        p_plan_id: planId,
        p_changes: changes,
        p_reason: meta.reason,
        p_review_id: meta.coachReviewId,
        p_rec_index: meta.recommendationIndex,
      }),
    ) as Row;
    return fromRow<PlanRevision>(row);
  }

  async listRevisions(planId: string): Promise<PlanRevision[]> {
    const rows = check(await this.sb.from("plan_revisions").select("*").eq("plan_id", planId).order("revision", { ascending: false }));
    return many<PlanRevision>(rows);
  }

  async revertRevision(revisionId: string): Promise<void> {
    check(await this.sb.rpc("revert_plan_revision", { p_id: revisionId }));
  }
}

class SupabaseLogRepository implements LogRepository {
  constructor(private sb: SupabaseClient, private userId: string) {}

  async get(logId: string) {
    const row = check(await this.sb.from("workout_logs").select("*").eq("id", logId).maybeSingle());
    return row ? fromRow<WorkoutLog>(row) : null;
  }

  async getBySession(sessionId: string) {
    const row = check(await this.sb.from("workout_logs").select("*").eq("session_id", sessionId).maybeSingle());
    return row ? fromRow<WorkoutLog>(row) : null;
  }

  async listByPlan(planId: string) {
    return many<WorkoutLog>(check(await this.sb.from("workout_logs").select("*").eq("plan_id", planId).order("date")));
  }

  async listSince(planId: string, fromDate: IsoDate) {
    return many<WorkoutLog>(
      check(await this.sb.from("workout_logs").select("*").eq("plan_id", planId).gte("date", fromDate).order("date")),
    );
  }

  async save(input: NewEntity<WorkoutLog>): Promise<WorkoutLog> {
    const existing = input.id ? await this.get(input.id) : await this.getBySession(input.sessionId);
    const log = stamp<WorkoutLog>(this.userId, input, existing ?? undefined);
    check(await this.sb.from("workout_logs").upsert(toRow(log), { onConflict: "id" }));
    return log;
  }

  async replaceSets(logId: string, sets: NewEntity<LoggedSet>[]): Promise<LoggedSet[]> {
    const rows = sets.map((s) => stamp<LoggedSet>(this.userId, { ...s, logId }));
    check(await this.sb.rpc("replace_logged_sets", { p_log_id: logId, p_sets: rows.map(toRow) }));
    return rows;
  }

  async listSets(logIds: string[]): Promise<LoggedSet[]> {
    const out: LoggedSet[] = [];
    // Частинами, щоб не впертися в довжину URL.
    for (let i = 0; i < logIds.length; i += 100) {
      const chunk = logIds.slice(i, i + 100);
      out.push(...many<LoggedSet>(check(await this.sb.from("logged_sets").select("*").in("log_id", chunk))));
    }
    return out.sort((a, b) => a.setIndex - b.setIndex);
  }
}

export function createSupabaseRepositories(sb: SupabaseClient, userId: string) {
  return {
    profile: new SupabaseProfileRepository(sb, userId),
    plans: new SupabasePlanRepository(sb, userId),
    logs: new SupabaseLogRepository(sb, userId),
  };
}
