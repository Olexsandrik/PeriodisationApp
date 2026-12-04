/**
 * Мапінг між доменними сутностями (camelCase) і рядками Postgres (snake_case).
 * Перетворюються лише ключі верхнього рівня: вміст jsonb-колонок (oneRepMaxKg, equipment, changes…)
 * зберігається як є.
 */

const SPECIAL_TO_DB: Record<string, string> = {
  order: "sort_order", // order — зарезервоване слово SQL
  percent1RM: "percent_1rm",
};
const SPECIAL_FROM_DB: Record<string, string> = Object.fromEntries(
  Object.entries(SPECIAL_TO_DB).map(([k, v]) => [v, k]),
);

export function camelToSnake(key: string): string {
  return SPECIAL_TO_DB[key] ?? key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

export function snakeToCamel(key: string): string {
  return SPECIAL_FROM_DB[key] ?? key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

export function toRow<T extends object>(entity: T): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(entity)) {
    if (v !== undefined) row[camelToSnake(k)] = v;
  }
  return row;
}

export function fromRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[snakeToCamel(k)] = v;
  return out as T;
}
