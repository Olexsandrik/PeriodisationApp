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
