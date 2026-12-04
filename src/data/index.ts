import { getSupabase } from "@/lib/supabase/client";
import type { Repositories } from "./repositories";
import { PeriodisationDB } from "./dexie/db";
import { DexieCoachReviewRepository } from "./dexie/repositories";
import { createSupabaseRepositories } from "./supabase/repositories";

/** userId, під яким дані зберігалися на пристрої до появи акаунтів. */
export const LOCAL_USER_ID = "local";

let repos: Repositories | null = null;
let currentUserId: string | null = null;
let localDb: PeriodisationDB | null = null;

export function getLocalDb(): PeriodisationDB {
  localDb ??= new PeriodisationDB();
  return localDb;
}

/**
 * Профіль, план і щоденник — у Supabase (акаунт користувача).
 * Розбори та чат AI-тренера — на пристрої (IndexedDB), прив'язані до id акаунта.
 */
export function initRepositories(userId: string): Repositories {
  if (repos && currentUserId === userId) return repos;
  currentUserId = userId;
  repos = {
    ...createSupabaseRepositories(getSupabase(), userId),
    coach: new DexieCoachReviewRepository(getLocalDb(), userId),
  };
  return repos;
}

export function resetRepositories() {
  repos = null;
  currentUserId = null;
}

export function getRepositories(): Repositories {
  if (!repos) throw new Error("Спершу увійдіть в акаунт.");
  return repos;
}

export type * from "./repositories";
