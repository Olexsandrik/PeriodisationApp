import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { generatePlan } from "@/generator/generate";
import { TEST_PROFILE } from "@/test/fixtures";
import { PeriodisationDB } from "./dexie/db";
import { createDexieRepositories } from "./dexie/repositories";
import type { Repositories } from "./repositories";

/**
 * Контрактні тести репозиторіїв. Коли з'явиться Supabase-реалізація,
 * цей самий набір треба прогнати і для неї (передати іншу фабрику в `makeRepos`).
 */
let n = 0;
function makeRepos(userId = "local"): Repositories {
  return createDexieRepositories(new PeriodisationDB(`test-${++n}`), userId);
}

const UUID = /^[0-9a-f-]{36}$/;

describe("репозиторії (Dexie)", () => {
  let repos: Repositories;
  beforeEach(() => {
    repos = makeRepos();
  });

  it("профіль: створення та оновлення зберігає id і createdAt", async () => {
    const base = {
      name: "Олександр", bodyweightKg: 82, weightClass: "83", competitionName: "Кубок", competitionDate: "2027-03-20",
      oneRepMaxKg: TEST_PROFILE.oneRepMaxKg, goalKg: { squat: 210, bench: null, deadlift: 250 }, priorityLift: "squat" as const,
      injuries: "", techniqueNotes: "", equipment: { belt: true, kneeSleeves: true, kneeWraps: false, wristWraps: true, other: "" },
      periodization: "block" as const, daysPerWeek: 3 as const, avatarUrl: null,
    };
    const p1 = await repos.profile.save(base);
    expect(p1.id).toMatch(UUID);
    expect(p1.userId).toBe("local");
    const p2 = await repos.profile.save({ ...base, bodyweightKg: 81 });
    expect(p2.id).toBe(p1.id);
    expect(p2.createdAt).toBe(p1.createdAt);
    expect((await repos.profile.get())!.bodyweightKg).toBe(81);
  });

  it("план: збереження, активний план, ревізія і відкат", async () => {
    const gen = generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" });
    const plan = await repos.plans.saveGenerated(gen);
    expect((await repos.plans.getActive())!.id).toBe(plan.id);

    const bundle = (await repos.plans.getBundle(plan.id))!;
    expect(bundle.weeks).toHaveLength(plan.totalWeeks);
    expect(bundle.exercises.length).toBe(gen.exercises.length);

    const ex = bundle.exercises[0];
    const before = { sets: ex.sets, reps: ex.reps, weightKg: ex.weightKg, percent1RM: ex.percent1RM, targetRpe: ex.targetRpe };
    const rev = await repos.plans.applyChanges(plan.id, [{ exerciseId: ex.id, before, after: { ...before, weightKg: ex.weightKg + 5 } }], {
      reason: "тест", coachReviewId: null, recommendationIndex: null,
    });
    expect(rev.revision).toBe(1);
    let after = (await repos.plans.getBundle(plan.id))!;
    expect(after.exercises.find((e) => e.id === ex.id)!.weightKg).toBe(ex.weightKg + 5);
    expect(after.plan.revision).toBe(1);

    await repos.plans.revertRevision(rev.id);
    after = (await repos.plans.getBundle(plan.id))!;
    expect(after.exercises.find((e) => e.id === ex.id)!.weightKg).toBe(ex.weightKg);
    expect((await repos.plans.listRevisions(plan.id))[0].revertedAt).not.toBeNull();
  });

  it("новий план деактивує попередній", async () => {
    const p1 = await repos.plans.saveGenerated(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
    const p2 = await repos.plans.saveGenerated(generatePlan({ profile: TEST_PROFILE, today: "2026-12-05" }));
    expect((await repos.plans.getActive())!.id).toBe(p2.id);
    expect(p1.id).not.toBe(p2.id);
  });

  it("щоденник: збереження тренування і заміна сетів", async () => {
    const log = await repos.logs.save({
      planId: "p", sessionId: "s1", date: "2026-12-07", status: "in_progress", notes: "", completedAt: null,
    });
    const again = await repos.logs.save({ ...log, status: "completed", completedAt: "2026-12-07T19:00:00Z" });
    expect(again.id).toBe(log.id);
    await repos.logs.replaceSets(log.id, [
      { logId: log.id, plannedExerciseId: null, lift: "squat", setIndex: 0, weightKg: 150, reps: 5, rpe: 7, note: "" },
    ]);
    await repos.logs.replaceSets(log.id, [
      { logId: log.id, plannedExerciseId: null, lift: "squat", setIndex: 0, weightKg: 152.5, reps: 5, rpe: 7.5, note: "" },
      { logId: log.id, plannedExerciseId: null, lift: "squat", setIndex: 1, weightKg: 152.5, reps: 5, rpe: 8, note: "" },
    ]);
    const sets = await repos.logs.listSets([log.id]);
    expect(sets.map((s) => s.weightKg)).toEqual([152.5, 152.5]);
    expect((await repos.logs.getBySession("s1"))!.status).toBe("completed");
  });

  it("тренер: розбір, рішення по рекомендаціях і чат", async () => {
    const review = await repos.coach.save({
      planId: "p", kind: "week", weekIndex: 0, sessionId: null, model: "m", context: {},
      response: { summary: "ok", positives: [], concerns: [], recommendations: [], questions: [], safetyFlag: false },
      decisions: [{ status: "pending", decidedAt: null, revisionId: null, note: "" }],
    });
    await repos.coach.setDecision(review.id, 0, { status: "rejected", decidedAt: "2026-12-07T00:00:00Z", revisionId: null, note: "" });
    expect((await repos.coach.get(review.id))!.decisions[0].status).toBe("rejected");
    await repos.coach.addMessage({ reviewId: review.id, role: "user", content: "Питання" });
    await repos.coach.addMessage({ reviewId: review.id, role: "assistant", content: "Відповідь" });
    expect((await repos.coach.listMessages(review.id)).map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(await repos.coach.list("p")).toHaveLength(1);
  });

  it("дані ізольовані за userId", async () => {
    const db = new PeriodisationDB(`test-shared-${++n}`);
    const a = createDexieRepositories(db, "a");
    const b = createDexieRepositories(db, "b");
    await a.plans.saveGenerated(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
    expect(await b.plans.getActive()).toBeNull();
  });
});
