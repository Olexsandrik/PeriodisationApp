import type { PlanAnalytics } from "@/analytics/compute";
import type { PlanBundle } from "@/data/repositories";
import type { CoachReview, IsoDate, LoggedSet, PlannedExercise, Profile, ReviewKind, WorkoutLog } from "@/domain/entities";
import { addDays } from "@/lib/dates";
import type { CoachContext } from "./context";

export interface BuildContextInput {
  kind: ReviewKind;
  sessionId: string | null;
  today: IsoDate;
  profile: Profile;
  bundle: PlanBundle;
  logs: WorkoutLog[];
  sets: LoggedSet[];
  analytics: PlanAnalytics;
  previousReviews: CoachReview[];
  journalWeeks?: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function describePlanned(e: Pick<PlannedExercise, "sets" | "reps" | "weightKg" | "targetRpe">): string {
  return `${e.sets}×${e.reps} @ ${e.weightKg} кг (RPE ${e.targetRpe})`;
}

/** Компактний JSON для тренера: без id та службових полів, лише те, що потрібно для висновків. */
export function buildCoachContext(input: BuildContextInput): CoachContext {
  const { kind, sessionId, today, profile, bundle, logs, sets, analytics, previousReviews, journalWeeks = 3 } = input;
  const { plan, sessions, exercises } = bundle;
  // Кінець щоденника — та сама точка відліку, що й в аналітиці (враховує тренування, записані наперед).
  const asOf = analytics.window.toDate > today ? analytics.window.toDate : today;
  const fromDate = addDays(asOf, -7 * journalWeeks);
  const logBySession = new Map(logs.map((l) => [l.sessionId, l]));
  const setsByLog = new Map<string, LoggedSet[]>();
  for (const s of sets) setsByLog.set(s.logId, [...(setsByLog.get(s.logId) ?? []), s]);

  const journal = sessions
    .filter((s) => s.date >= fromDate && s.date <= asOf)
    .map((s) => {
      const log = logBySession.get(s.id);
      const loggedSets = log ? (setsByLog.get(log.id) ?? []) : [];
      const planned = exercises.filter((e) => e.sessionId === s.id);
      const status = log ? log.status : s.date < asOf ? "missed" : "planned";
      return {
        date: s.date,
        week: s.weekIndex + 1,
        title: s.title,
        status,
        notes: log?.notes ?? "",
        exercises: planned.map((e) => ({
          lift: e.lift,
          planned: describePlanned(e),
          sets: loggedSets
            .filter((x) => x.plannedExerciseId === e.id)
            .map((x) => ({ kg: x.weightKg, reps: x.reps, rpe: x.rpe, note: x.note })),
        })),
      } as CoachContext["journal"][number];
    });

  const session = sessionId ? sessions.find((s) => s.id === sessionId) : null;
  const currentWeekIdx = (analytics.currentWeek ?? 1) - 1;
  const currentWeekPlan = sessions
    .filter((s) => s.weekIndex === currentWeekIdx)
    .map((s) => ({
      date: s.date,
      title: s.title,
      exercises: exercises.filter((e) => e.sessionId === s.id).map((e) => `${e.lift}: ${describePlanned(e)}`),
    }));

  const previousRecommendations = previousReviews
    .flatMap((rev) =>
      rev.response.recommendations.map((rec, i) => ({
        reviewDate: rev.createdAt.slice(0, 10),
        lift: rec.lift,
        type: rec.type,
        change: rec.change.description,
        appliesFrom: rec.appliesFrom,
        reason: rec.reason,
        status: rev.decisions[i]?.status ?? "pending",
        decidedAt: rev.decisions[i]?.decidedAt?.slice(0, 10) ?? null,
      })),
    )
    .slice(0, 15);

  const equipment = [
    profile.equipment.belt && "пояс",
    profile.equipment.kneeSleeves && "наколінники",
    profile.equipment.kneeWraps && "бинти на коліна",
    profile.equipment.wristWraps && "кистьові бинти",
    profile.equipment.other.trim() || null,
  ].filter((x): x is string => Boolean(x));

  return {
    request: {
      kind,
      today,
      sessionDate: session?.date ?? null,
      sessionTitle: session?.title ?? null,
    },
    athlete: {
      bodyweightKg: profile.bodyweightKg,
      weightClass: profile.weightClass,
      competition: profile.competitionName || profile.competitionDate
        ? { name: profile.competitionName, date: profile.competitionDate }
        : null,
      oneRepMaxKg: profile.oneRepMaxKg,
      goalKg: profile.goalKg,
      priorityLift: profile.priorityLift,
      injuries: profile.injuries,
      techniqueNotes: profile.techniqueNotes,
      equipment,
    },
    plan: {
      type: plan.type,
      name: plan.name,
      startDate: plan.startDate,
      currentWeekPlan,
    },
    analytics: {
      ...analytics,
      weeksToCompetition: analytics.weeksToCompetition == null ? null : r1(analytics.weeksToCompetition),
    },
    journal: journal.slice(-25),
    previousRecommendations,
  };
}

