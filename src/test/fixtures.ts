import type { PlanBundle } from "@/data/repositories";
import type { Profile } from "@/domain/entities";
import { generatePlan } from "@/generator/generate";
import { computeAnalytics } from "@/analytics/compute";
import { buildCoachContext } from "@/coach/buildContext";
import { CoachContextSchema, type CoachContext } from "@/coach/context";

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

export const FULL_PROFILE: Profile = {
  id: "p1",
  userId: "local",
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  name: "Атлет",
  bodyweightKg: 82,
  weightClass: "83",
  goalKg: { squat: 210, bench: 135, deadlift: 250 },
  priorityLift: "squat",
  injuries: "",
  techniqueNotes: "",
  equipment: { belt: true, kneeSleeves: true, kneeWraps: false, wristWraps: true, other: "" },
  avatarUrl: null,
  ...TEST_PROFILE,
};

/** Валідний контекст тренера для тестів route-ів. */
export function makeCoachContext(): CoachContext {
  const bundle = bundleFrom(generatePlan({ profile: TEST_PROFILE, today: "2026-12-04" }));
  const today = "2026-12-16";
  const analytics = computeAnalytics({ bundle, logs: [], sets: [], today });
  return CoachContextSchema.parse(
    buildCoachContext({
      kind: "week", sessionId: null, today, profile: FULL_PROFILE, bundle, logs: [], sets: [], analytics, previousReviews: [],
    }),
  );
}
