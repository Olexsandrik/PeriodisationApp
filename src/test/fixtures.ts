import type { PlanBundle } from "@/data/repositories";
import type { Profile } from "@/domain/entities";
import { generatePlan } from "@/generator/generate";

export const TEST_PROFILE: Pick<
  Profile,
  "oneRepMaxKg" | "periodization" | "daysPerWeek" | "competitionDate" | "competitionName"
> = {
  oneRepMaxKg: { squat: 200, bench: 130, deadlift: 240 },
  periodization: "block",
  daysPerWeek: 3,
  competitionDate: "2027-03-20",
  competitionName: "Кубок",
};

/** План як із репозиторію: заповнює службові поля. */
export function bundleFrom(gen: ReturnType<typeof generatePlan>): PlanBundle {
  const meta = { userId: "local", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" };
  return {
    plan: { ...gen.plan, id: gen.plan.id!, ...meta },
    weeks: gen.weeks.map((w, i) => ({ ...w, id: `w${i}`, ...meta })),
    sessions: gen.sessions.map((s) => ({ ...s, id: s.id!, ...meta })),
    exercises: gen.exercises.map((e, i) => ({ ...e, id: `e${i}`, ...meta })),
  };
}
