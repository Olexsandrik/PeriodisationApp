import { describe, expect, it } from "vitest";
import { computeAnalytics } from "@/analytics/compute";
import type { LoggedSet, WorkoutLog } from "@/domain/entities";
import { generatePlan } from "@/generator/generate";
import { bundleFrom, FULL_PROFILE, TEST_PROFILE } from "@/test/fixtures";
import { buildCoachContext } from "./buildContext";
import { CoachContextSchema } from "./context";

/** План стартує в майбутньому, а атлет уже записав перше тренування наперед. */
describe("тренування, записані до дати за планом", () => {
  const bundle = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
  const today = "2026-11-20"; // раніше за старт плану
  const first = bundle.sessions.toSorted((a, b) => a.date.localeCompare(b.date))[0];
  const meta = { userId: "local", createdAt: "", updatedAt: "" };
  const logs: WorkoutLog[] = [
    { ...meta, id: "l1", planId: bundle.plan.id, sessionId: first.id, date: first.date, status: "completed", notes: "легко", completedAt: first.date },
  ];
  const sets: LoggedSet[] = bundle.exercises
    .filter((e) => e.sessionId === first.id)
    .map((e, k) => ({
      ...meta, id: `s${k}`, logId: "l1", plannedExerciseId: e.id, lift: e.lift,
      setIndex: 0, weightKg: e.weightKg, reps: e.reps, rpe: e.targetRpe, note: "",
    }));

  it("аналітика рахує тренування як виконане", () => {
    expect(first.date > today).toBe(true);
    const a = computeAnalytics({ bundle, logs, sets, today });
    expect(a.today).toBe(today);
    expect(a.window.toDate).toBe(first.date);
    expect(a.currentWeek).toBe(1);
    expect(a.sessions.completed).toBe(1);
    expect(a.sessions.missed).toBe(0);
  });

  it("тренер бачить його в щоденнику з підходами", () => {
    const analytics = computeAnalytics({ bundle, logs, sets, today });
    const ctx = buildCoachContext({
      kind: "week", sessionId: null, today, profile: FULL_PROFILE, bundle, logs, sets, analytics, previousReviews: [],
    });
    expect(() => CoachContextSchema.parse(ctx)).not.toThrow();
    const entry = ctx.journal.find((j) => j.date === first.date);
    expect(entry?.status).toBe("completed");
    expect(entry?.exercises.flatMap((e) => e.sets).length).toBe(sets.length);
  });

  it("без записів наперед нічого не змінюється", () => {
    const a = computeAnalytics({ bundle, logs: [], sets: [], today });
    expect(a.window.toDate).toBe(today);
    expect(a.currentWeek).toBeNull();
  });
});
