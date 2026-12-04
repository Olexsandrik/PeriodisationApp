import { describe, expect, it } from "vitest";
import { generatePlan } from "@/generator/generate";
import { bundleFrom, TEST_PROFILE } from "@/test/fixtures";
import { camelToSnake, fromRow, snakeToCamel, toRow } from "./mapping";

describe("мапінг camelCase ↔ snake_case", () => {
  it("перетворює ключі, включно з особливими", () => {
    expect(camelToSnake("bodyweightKg")).toBe("bodyweight_kg");
    expect(camelToSnake("order")).toBe("sort_order");
    expect(camelToSnake("percent1RM")).toBe("percent_1rm");
    expect(snakeToCamel("one_rep_max_kg")).toBe("oneRepMaxKg");
    expect(snakeToCamel("sort_order")).toBe("order");
    expect(snakeToCamel("percent_1rm")).toBe("percent1RM");
  });

  it("не чіпає вміст jsonb-полів", () => {
    const row = toRow({ oneRepMaxKg: { squat: 200 }, equipment: { kneeSleeves: true } });
    expect(row).toEqual({ one_rep_max_kg: { squat: 200 }, equipment: { kneeSleeves: true } });
  });

  it("сутності переживають туди-назад без втрат", () => {
    const b = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
    for (const entity of [b.plan, b.weeks[0], b.sessions[0], b.exercises[0]]) {
      expect(fromRow(toRow(entity))).toEqual(entity);
    }
  });

  it("назви колонок збігаються з міграцією", () => {
    const b = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
    expect(Object.keys(toRow(b.exercises[0])).sort()).toEqual(
      ["created_at", "id", "lift", "percent_1rm", "plan_id", "reps", "session_id", "sets", "sort_order", "target_rpe", "updated_at", "user_id", "weight_kg"].sort(),
    );
  });
});

describe("відповідність міграції", () => {
  it("кожне поле профілю має колонку в таблиці profiles", async () => {
    const { readFileSync } = await import("node:fs");
    const { FULL_PROFILE } = await import("@/test/fixtures");
    const sql = readFileSync("supabase/migrations/20261204120000_init.sql", "utf8");
    const block = sql.slice(sql.indexOf("create table public.profiles"), sql.indexOf(");", sql.indexOf("create table public.profiles")));
    const columns = block
      .split("\n")
      .slice(1)
      .map((l) => l.trim().split(/\s+/)[0])
      .filter(Boolean);
    for (const key of Object.keys(toRow(FULL_PROFILE))) expect(columns).toContain(key);
  });
});
