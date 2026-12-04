import { describe, expect, it } from "vitest";
import { PERIODIZATION_TYPES } from "@/domain/entities";
import { TEST_PROFILE } from "@/test/fixtures";
import { generatePlan, planWeeks } from "./generate";

const TODAY = "2026-12-04"; // п'ятниця

describe("planWeeks", () => {
  it("починає з наступного понеділка і закінчує тижнем змагань", () => {
    const info = planWeeks(TODAY, "2027-03-20");
    expect(info.startDate).toBe("2026-12-07");
    expect(info.totalWeeks).toBe(15);
  });

  it("без дати змагань — 12 тижнів", () => {
    expect(planWeeks(TODAY, null).totalWeeks).toBe(12);
  });

  it("обмежує довгі цикли і зсуває старт", () => {
    const info = planWeeks(TODAY, "2027-12-01");
    expect(info.totalWeeks).toBe(20);
    expect(info.warning).toBeTruthy();
  });
});

describe.each(PERIODIZATION_TYPES)("generatePlan (%s)", (type) => {
  const gen = generatePlan({ profile: { ...TEST_PROFILE, periodization: type }, today: TODAY });

  it("жоден сет не перевищує 92% від 1RM і 100% e1RM", () => {
    for (const ex of gen.exercises) {
      expect(ex.percent1RM).toBeLessThanOrEqual(0.92);
      expect(ex.weightKg).toBeLessThanOrEqual(TEST_PROFILE.oneRepMaxKg[ex.lift]);
      expect(ex.weightKg % 2.5).toBe(0);
    }
  });

  it("останній тиждень — змагання, перед ним підведення і пікінг", () => {
    const phases = gen.weeks.map((w) => w.phase);
    expect(phases.at(-1)).toBe("competition");
    expect(phases.at(-2)).toBe("taper");
    expect(phases.at(-3)).toBe("peaking");
    expect(gen.weeks.at(-1)!.startDate <= TEST_PROFILE.competitionDate!).toBe(true);
  });

  it("має розвантажувальні тижні", () => {
    expect(gen.weeks.some((w) => w.phase === "deload")).toBe(true);
  });

  it("кожне тренування має вправи, кожна вправа — тренування", () => {
    const sessionIds = new Set(gen.sessions.map((s) => s.id));
    expect(gen.exercises.every((e) => sessionIds.has(e.sessionId))).toBe(true);
    for (const s of gen.sessions) expect(gen.exercises.some((e) => e.sessionId === s.id)).toBe(true);
  });
});

it("лінійна: інтенсивність робочих тижнів не спадає", () => {
  const gen = generatePlan({ profile: { ...TEST_PROFILE, periodization: "linear" }, today: TODAY });
  const work = gen.weeks.filter((w) => ["hypertrophy", "strength", "realization"].includes(w.phase));
  const firstSquat = work.map((w) => {
    const s = gen.sessions.find((x) => x.weekIndex === w.weekIndex && x.dayIndex === 0)!;
    return gen.exercises.find((e) => e.sessionId === s.id && e.lift === "squat")!.percent1RM;
  });
  for (let i = 1; i < firstSquat.length; i++) expect(firstSquat[i]).toBeGreaterThanOrEqual(firstSquat[i - 1]);
});

it("DUP: різні типи днів для жиму протягом тижня", () => {
  const gen = generatePlan({ profile: { ...TEST_PROFILE, periodization: "dup" }, today: TODAY });
  const week0 = gen.sessions.filter((s) => s.weekIndex === 0).map((s) => s.id);
  const reps = gen.exercises.filter((e) => week0.includes(e.sessionId) && e.lift === "bench").map((e) => e.reps);
  expect(new Set(reps).size).toBe(3);
});
