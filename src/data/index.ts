import type { Repositories } from "./repositories";
import { PeriodisationDB } from "./dexie/db";
import { createDexieRepositories } from "./dexie/repositories";

/** Поки немає авторизації — усі дані належать одному локальному користувачу. */
export const LOCAL_USER_ID = "local";

let repos: Repositories | null = null;

/**
 * Єдина точка вибору реалізації сховища.
 * Щоб перейти на Supabase: створити `createSupabaseRepositories(client, session.user.id)`
 * з тими ж інтерфейсами і повертати її тут (див. README → «Як додати авторизацію»).
 */
export function getRepositories(): Repositories {
  if (typeof window === "undefined") {
    throw new Error("Репозиторії IndexedDB доступні лише в браузері");
  }
  repos ??= createDexieRepositories(new PeriodisationDB(), LOCAL_USER_ID);
  return repos;
}

export type * from "./repositories";
