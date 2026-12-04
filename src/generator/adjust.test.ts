import { describe, expect, it } from "vitest";
import type { Recommendation } from "@/coach/schema";
import { bundleFrom, TEST_PROFILE } from "@/test/fixtures";
import { applyRecommendation, LIMITS } from "./adjust";
import { generatePlan } from "./generate";

const TODAY = "2026-12-04";
const bundle = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: TODAY }));
const e1rm = { ...TEST_PROFILE.oneRepMaxKg };

function rec(partial: Partial<Recommendation> & Pick<Recommendation, "change">): Recommendation {
  return { lift: "squat", type: "load", appliesFrom: 2, reason: "тест", ...partial };
}

describe("applyRecommendation — межі", () => {
  it("+15% обрізається до +10%", () => {
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY,
      recommendation: rec({ change: { description: "+15%", kind: "percent", value: 15 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings.join(" ")).toMatch(/обмежено до 10%/);
    for (const c of r.changes) {
      // Жорстко: навіть після округлення до 2.5 кг не більше +10%.
      expect(c.after.weightKg - c.before.weightKg).toBeLessThanOrEqual((c.before.weightKg * LIMITS.maxLoadChangePct) / 100 + 1e-9);
      expect(c.after.weightKg).toBeGreaterThan(c.before.weightKg);
    }
  });

  it("ніколи не перевищує 100% e1RM", () => {
    const lowE1rm = { ...e1rm, squat: 150 };
    const r = applyRecommendation({
      bundle, e1rm: lowE1rm, today: TODAY,
      recommendation: rec({ change: { description: "+10%", kind: "percent", value: 10 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const c of r.changes) expect(c.after.weightKg).toBeLessThanOrEqual(150);
    expect(r.warnings.join(" ")).toMatch(/100% e1RM/);
  });

  it("зміна в кг обмежена ±10% від робочої ваги", () => {
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY,
      recommendation: rec({ change: { description: "+50 кг", kind: "kg", value: 50 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const c of r.changes) expect(c.after.weightKg - c.before.weightKg).toBeLessThanOrEqual(c.before.weightKg * 0.1);
  });

  it("розвантаження дозволяє зниження понад 10%, але не нижче −40%", () => {
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY,
      recommendation: rec({ type: "deload", change: { description: "−60%", kind: "percent", value: -60 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const c of r.changes) {
      expect(c.after.weightKg).toBeLessThan(c.before.weightKg);
      expect(c.after.weightKg).toBeGreaterThanOrEqual(c.before.weightKg * 0.6 - 2.5);
    }
  });

  it("змінює тільки вказану вправу і тільки з appliesFrom", () => {
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY,
      recommendation: rec({ appliesFrom: 5, change: { description: "+5%", kind: "percent", value: 5 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const byId = new Map(bundle.exercises.map((e) => [e.id, e]));
    const sessions = new Map(bundle.sessions.map((s) => [s.id, s]));
    for (const c of r.changes) {
      const ex = byId.get(c.exerciseId)!;
      expect(ex.lift).toBe("squat");
      expect(sessions.get(ex.sessionId)!.weekIndex).toBeGreaterThanOrEqual(4);
    }
  });

  it("минулий тиждень → застосовується з поточного з попередженням", () => {
    const later = "2027-01-06"; // 5-й тиждень
    const r = applyRecommendation({
      bundle, e1rm, today: later,
      recommendation: rec({ appliesFrom: 1, change: { description: "+2%", kind: "percent", value: 2 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fromWeek).toBe(5);
    const sessions = new Map(bundle.sessions.map((s) => [s.id, s]));
    const byId = new Map(bundle.exercises.map((e) => [e.id, e]));
    for (const c of r.changes) expect(sessions.get(byId.get(c.exerciseId)!.sessionId)!.date >= later).toBe(true);
  });

  it("підходи: не більше ±2 і не менше 1", () => {
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY,
      recommendation: rec({ type: "volume", change: { description: "−9 підходів", kind: "sets", value: -9 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const c of r.changes) {
      expect(c.after.sets).toBeGreaterThanOrEqual(1);
      expect(c.before.sets - c.after.sets).toBeLessThanOrEqual(2);
    }
  });

  it("technique/recovery не змінюють план", () => {
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY,
      recommendation: rec({ type: "technique", change: { description: "паузи", kind: "none", value: 0 } }),
    });
    expect(r.ok).toBe(false);
  });

  it("не чіпає вправи, по яких уже є записи", () => {
    const first = bundle.exercises.find((e) => e.lift === "squat")!;
    const r = applyRecommendation({
      bundle, e1rm, today: TODAY, loggedExerciseIds: new Set([first.id]),
      recommendation: rec({ appliesFrom: 1, change: { description: "+5%", kind: "percent", value: 5 } }),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.changes.some((c) => c.exerciseId === first.id)).toBe(false);
  });
});
