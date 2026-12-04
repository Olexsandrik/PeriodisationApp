"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BaseEntity } from "@/domain/entities";
import { getLocalDb, LOCAL_USER_ID } from "./index";
import { toRow } from "./supabase/mapping";

/** Чи є на пристрої дані, створені до появи акаунтів. */
export async function hasLocalData(): Promise<boolean> {
  const db = getLocalDb();
  const [profiles, plans] = await Promise.all([
    db.profiles.where("userId").equals(LOCAL_USER_ID).count(),
    db.plans.where("userId").equals(LOCAL_USER_ID).count(),
  ]);
  return profiles + plans > 0;
}

/**
 * Переносить локальні дані (userId "local") в акаунт: ті самі UUID, новий user_id.
 * Розбори тренера лишаються на пристрої, але переходять під id акаунта.
 */
export async function importLocalData(sb: SupabaseClient, userId: string): Promise<void> {
  const db = getLocalDb();
  const mine = <T extends BaseEntity>(rows: T[]) => rows.filter((r) => r.userId === LOCAL_USER_ID);
  const rows = <T extends BaseEntity>(items: T[]) => items.map((x) => toRow({ ...x, userId }));

  const [profiles, plans, weeks, sessions, exercises, revisions, logs, sets] = await Promise.all([
    db.profiles.toArray().then(mine),
    db.plans.toArray().then(mine),
    db.planWeeks.toArray().then(mine),
    db.plannedSessions.toArray().then(mine),
    db.plannedExercises.toArray().then(mine),
    db.planRevisions.toArray().then(mine),
    db.workoutLogs.toArray().then(mine),
    db.loggedSets.toArray().then(mine),
  ]);

  // Порядок важливий через зовнішні ключі.
  const steps: [string, Record<string, unknown>[], string][] = [
    ["profiles", rows(profiles.slice(0, 1)), "user_id"],
    ["plans", rows(plans), "id"],
    ["plan_weeks", rows(weeks), "id"],
    ["planned_sessions", rows(sessions), "id"],
    ["planned_exercises", rows(exercises), "id"],
    ["plan_revisions", rows(revisions), "id"],
    ["workout_logs", rows(logs), "id"],
    ["logged_sets", rows(sets), "id"],
  ];
  // Активним лишається один план — найновіший.
  const latest = [...plans].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  for (const p of steps[1][1]) p.active = latest ? p.id === latest.id : false;

  for (const [table, data, onConflict] of steps) {
    for (let i = 0; i < data.length; i += 500) {
      const { error } = await sb.from(table).upsert(data.slice(i, i + 500), { onConflict });
      if (error) throw new Error(`Не вдалося перенести ${table}: ${error.message}`);
    }
  }

  await db.transaction("rw", [db.coachReviews, db.coachMessages], async () => {
    await db.coachReviews.where("userId").equals(LOCAL_USER_ID).modify({ userId });
    await db.coachMessages.where("userId").equals(LOCAL_USER_ID).modify({ userId });
  });

  // Після успішного перенесення локальні копії більше не потрібні.
  await db.transaction(
    "rw",
    [db.profiles, db.plans, db.planWeeks, db.plannedSessions, db.plannedExercises, db.planRevisions, db.workoutLogs, db.loggedSets],
    async () => {
      for (const t of [db.profiles, db.plans, db.planWeeks, db.plannedSessions, db.plannedExercises, db.planRevisions, db.workoutLogs, db.loggedSets]) {
        await t.where("userId").equals(LOCAL_USER_ID).delete();
      }
    },
  );
}
