import { describe, expect, it } from "vitest";
import type { LoggedSet, WorkoutLog } from "@/domain/entities";
import { generatePlan } from "@/generator/generate";
import { bundleFrom, TEST_PROFILE } from "@/test/fixtures";
import { computeAnalytics } from "./compute";
import { estimateE1RM, linearSlope } from "./e1rm";

describe("estimateE1RM", () => {
  it("1 повтор на RPE 10 = вага", () => {
    expect(estimateE1RM(200, 1, 10)).toBe(200);
  });
  it("5 повторів на RPE 8 ≈ 7 до відмови", () => {
    expect(estimateE1RM(150, 5, 8)).toBeCloseTo(150 / 0.811, 0);
  });
  it("без RPE — Еплі", () => {
    expect(estimateE1RM(100, 5, null)).toBeCloseTo(116.7, 1);
  });
  it("некоректні дані → null", () => {
    expect(estimateE1RM(0, 5, 8)).toBeNull();
    expect(estimateE1RM(100, 15, null)).toBeNull();
  });
});

describe("linearSlope", () => {
  it("рахує нахил", () => {
    expect(linearSlope([{ x: 1, y: 100 }, { x: 2, y: 102 }, { x: 3, y: 104 }])).toBeCloseTo(2);
  });
  it("одна точка → null", () => {
    expect(linearSlope([{ x: 1, y: 1 }])).toBeNull();
  });
});

describe("computeAnalytics", () => {
  const bundle = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
  const today = "2026-12-23"; // середа 3-го тижня
  const past = bundle.sessions.filter((s) => s.date < today);
  const meta = { userId: "local", createdAt: "", updatedAt: "" };

  // Виконали всі минулі тренування, крім першого; RPE на +1 вище плану, вага як у плані.
  const logs: WorkoutLog[] = past.slice(1).map((s, i) => ({
    ...meta, id: `l${i}`, planId: bundle.plan.id, sessionId: s.id, date: s.date, status: "completed", notes: "", completedAt: s.date,
  }));
  const sets: LoggedSet[] = logs.flatMap((log) =>
    bundle.exercises
      .filter((e) => e.sessionId === log.sessionId)
      .flatMap((e) =>
        Array.from({ length: e.sets }, (_, k) => ({
          ...meta, id: `${log.id}-${e.id}-${k}`, logId: log.id, plannedExerciseId: e.id, lift: e.lift,
          setIndex: k, weightKg: e.weightKg, reps: e.reps, rpe: e.targetRpe + 1, note: "",
        })),
      ),
  );

  const a = computeAnalytics({ bundle, logs, sets, today });

  it("визначає поточний тиждень і фазу", () => {
    expect(a.currentWeek).toBe(3);
    expect(a.currentPhase).toBe(bundle.weeks[2].phase);
    expect(a.weeksToCompetition).toBeGreaterThan(10);
  });

  it("рахує пропущені тренування", () => {
    expect(a.sessions.missed).toBe(1);
    expect(a.sessions.missedDates).toEqual([past[0].date]);
  });

  it("середнє відхилення RPE = +1", () => {
    expect(a.avgRpeDeviation).toBe(1);
    expect(a.lifts.squat.planVsFact.avgRpeDiff).toBe(1);
    expect(a.lifts.squat.planVsFact.avgWeightDiffKg).toBe(0);
  });

  it("виконання обсягу < 100% через пропуск", () => {
    expect(a.lifts.squat.volumeCompletionPct).toBeLessThan(100);
    expect(a.lifts.bench.volumeCompletionPct).toBeGreaterThan(0);
  });

  it("e1RM і тренд пораховані", () => {
    expect(a.lifts.squat.e1rmCurrent).toBeGreaterThan(0);
    expect(a.lifts.squat.e1rmByWeek.length).toBeGreaterThanOrEqual(2);
    expect(a.lifts.squat.trendKgPerWeek).not.toBeNull();
  });
});

describe("e1rmForLimits", () => {
  it("бере більше з 1RM плану і свіжої оцінки", async () => {
    const { e1rmForLimits } = await import("./compute");
    const fake = { lifts: { squat: { e1rmCurrent: 184 }, bench: { e1rmCurrent: 140 }, deadlift: { e1rmCurrent: null } } } as never;
    expect(e1rmForLimits(fake, { squat: 200, bench: 130, deadlift: 240 })).toEqual({ squat: 200, bench: 140, deadlift: 240 });
  });
});

describe("computeProgress", () => {
  it("рахує найкращий 1RM, шлях до цілі, тоталь і виконання", async () => {
    const { computeProgress } = await import("./progress");
    const bundle = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
    const analytics = computeAnalytics({ bundle, logs: [], sets: [], today: "2026-12-16" });
    analytics.lifts.squat.e1rmByWeek = [
      { week: 1, e1rm: 195 },
      { week: 2, e1rm: 205 },
      { week: 3, e1rm: 210 },
    ];
    analytics.lifts.squat.trendKgPerWeek = 7.5;
    const p = computeProgress({ profile: { goalKg: { squat: 220, bench: null, deadlift: 250 } }, bundle, logs: [], analytics, today: "2026-12-16" });
    const squat = p.lifts.find((l) => l.lift === "squat")!;
    expect(squat.best).toBe(210);
    expect(squat.gainedKg).toBe(10);
    expect(squat.toGoalPct).toBe(50);
    expect(squat.projected).toBeLessThanOrEqual(241.5);
    expect(p.lifts.find((l) => l.lift === "bench")!.best).toBe(130); // не нижче старту
    expect(p.total.best).toBe(210 + 130 + 240);
    expect(p.total.goal).toBeNull(); // жим без цілі
    expect(p.sessions.done).toBe(0);
    expect(p.sessions.due).toBeGreaterThan(0);
  });
});
