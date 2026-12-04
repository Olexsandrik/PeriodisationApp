import type { IsoDate, Lift, LoggedSet, Phase, WorkoutLog } from "@/domain/entities";
import { LIFTS } from "@/domain/entities";
import type { PlanBundle } from "@/data/repositories";
import { addDays, daysBetween } from "@/lib/dates";
import { estimateE1RM, linearSlope, round1 } from "./e1rm";

export interface LiftAnalytics {
  /** Найкращий e1RM за останні 2 тижні з даними (або null, якщо даних нема). */
  e1rmCurrent: number | null;
  e1rmByWeek: { week: number; e1rm: number }[];
  /** Тренд e1RM, кг/тиждень, за останні до 6 тижнів. */
  trendKgPerWeek: number | null;
  planVsFact: {
    matchedSets: number;
    avgWeightDiffKg: number | null;
    avgRepsDiff: number | null;
    avgRpeDiff: number | null;
  };
  /** Виконано підходів / заплановано (за вікно аналізу, лише минулі тренування). */
  volumeCompletionPct: number | null;
  tonnageCompletionPct: number | null;
}

export interface PlanAnalytics {
  today: IsoDate;
  currentWeek: number | null; // 1-based
  totalWeeks: number;
  currentPhase: Phase | null;
  upcomingPhases: { week: number; phase: Phase }[];
  weeksToCompetition: number | null;
  window: { fromDate: IsoDate; toDate: IsoDate; weeks: number };
  lifts: Record<Lift, LiftAnalytics>;
  avgRpeDeviation: number | null;
  sessions: { plannedInWindow: number; completed: number; missed: number; missedDates: IsoDate[] };
}

export interface AnalyticsInput {
  bundle: PlanBundle;
  logs: WorkoutLog[];
  sets: LoggedSet[];
  today: IsoDate;
  windowWeeks?: number;
}

const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

export function computeAnalytics({ bundle, logs, sets, today, windowWeeks = 3 }: AnalyticsInput): PlanAnalytics {
  const { plan, weeks, sessions, exercises } = bundle;

  // Точка відліку: сьогодні або дата останнього записаного тренування, якщо атлет записує наперед
  // (напр. план ще не стартував за календарем). Інакше такі тренування випадали б з аналізу.
  const asOf = logs.reduce((d, l) => (l.status === "completed" && l.date > d ? l.date : d), today);

  const dayIdx = daysBetween(plan.startDate, asOf);
  const weekIdx = Math.floor(dayIdx / 7);
  const inPlan = dayIdx >= 0 && weekIdx < plan.totalWeeks;
  const currentWeek = inPlan ? weekIdx + 1 : null;
  const currentPhase = inPlan ? (weeks.find((w) => w.weekIndex === weekIdx)?.phase ?? null) : null;
  const upcomingPhases = weeks
    .filter((w) => w.weekIndex > weekIdx && w.weekIndex <= weekIdx + 4)
    .map((w) => ({ week: w.weekIndex + 1, phase: w.phase }));
  const weeksToCompetition = plan.competitionDate ? round1(daysBetween(today, plan.competitionDate) / 7) : null;

  const fromDate = addDays(asOf, -7 * windowWeeks);
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const exerciseById = new Map(exercises.map((e) => [e.id, e]));
  const completedLogs = logs.filter((l) => l.status === "completed");
  const logById = new Map(completedLogs.map((l) => [l.id, l]));
  const completedSessionIds = new Set(completedLogs.map((l) => l.sessionId));

  // Тренування у вікні, дата яких уже минула (день відліку — тільки якщо завершене).
  const windowSessions = sessions.filter(
    (s) => s.date >= fromDate && (s.date < asOf || (s.date === asOf && completedSessionIds.has(s.id))),
  );
  const missedDates = windowSessions.filter((s) => s.date < asOf && !completedSessionIds.has(s.id)).map((s) => s.date);

  const setsDone = sets.filter((s) => logById.has(s.logId));
  const rpeDiffsAll: number[] = [];

  const lifts = {} as Record<Lift, LiftAnalytics>;
  for (const lift of LIFTS) {
    const liftSets = setsDone.filter((s) => s.lift === lift);

    // e1RM по тижнях плану.
    const byWeek = new Map<number, number>();
    for (const s of liftSets) {
      const log = logById.get(s.logId)!;
      const e = estimateE1RM(s.weightKg, s.reps, s.rpe);
      if (e == null) continue;
      const w = Math.floor(daysBetween(plan.startDate, log.date) / 7) + 1;
      byWeek.set(w, Math.max(byWeek.get(w) ?? 0, e));
    }
    const e1rmByWeek = [...byWeek.entries()].sort((a, b) => a[0] - b[0]).map(([week, e1rm]) => ({ week, e1rm }));
    const recent = e1rmByWeek.slice(-6);
    const slope = linearSlope(recent.map((p) => ({ x: p.week, y: p.e1rm })));
    const lastTwo = e1rmByWeek.slice(-2).map((p) => p.e1rm);

    // План vs факт: сети у вікні, прив'язані до запланованої вправи.
    const windowLogIds = new Set(completedLogs.filter((l) => l.date >= fromDate).map((l) => l.id));
    const matched = liftSets.filter((s) => windowLogIds.has(s.logId) && s.plannedExerciseId && exerciseById.has(s.plannedExerciseId));
    const wDiff: number[] = [];
    const rDiff: number[] = [];
    const rpeDiff: number[] = [];
    for (const s of matched) {
      const ex = exerciseById.get(s.plannedExerciseId!)!;
      wDiff.push(s.weightKg - ex.weightKg);
      rDiff.push(s.reps - ex.reps);
      if (s.rpe != null) rpeDiff.push(s.rpe - ex.targetRpe);
    }
    rpeDiffsAll.push(...rpeDiff);

    // Виконання обсягу.
    const plannedEx = exercises.filter((e) => e.lift === lift && windowSessions.some((s) => s.id === e.sessionId));
    const plannedSets = plannedEx.reduce((n, e) => n + e.sets, 0);
    const plannedTonnage = plannedEx.reduce((n, e) => n + e.sets * e.reps * e.weightKg, 0);
    const doneInWindow = liftSets.filter((s) => {
      const log = logById.get(s.logId)!;
      return log.date >= fromDate && sessionById.has(log.sessionId) && windowSessions.some((ws) => ws.id === log.sessionId);
    });
    const doneTonnage = doneInWindow.reduce((n, s) => n + s.reps * s.weightKg, 0);

    lifts[lift] = {
      e1rmCurrent: lastTwo.length ? Math.max(...lastTwo) : null,
      e1rmByWeek,
      trendKgPerWeek: slope == null ? null : round1(slope),
      planVsFact: {
        matchedSets: matched.length,
        avgWeightDiffKg: avg(wDiff),
        avgRepsDiff: avg(rDiff),
        avgRpeDiff: avg(rpeDiff),
      },
      volumeCompletionPct: pct(doneInWindow.length, plannedSets),
      tonnageCompletionPct: pct(doneTonnage, plannedTonnage),
    };
  }

  return {
    today,
    currentWeek,
    totalWeeks: plan.totalWeeks,
    currentPhase,
    upcomingPhases,
    weeksToCompetition,
    window: { fromDate, toDate: asOf, weeks: windowWeeks },
    lifts,
    avgRpeDeviation: avg(rpeDiffsAll),
    sessions: {
      plannedInWindow: windowSessions.length,
      completed: windowSessions.filter((s) => completedSessionIds.has(s.id)).length,
      missed: missedDates.length,
      missedDates,
    },
  };
}

/**
 * e1RM для перевірки меж: більше з 1RM, від якого згенеровано план, і свіжої оцінки.
 * Оцінка з об'ємних підходів (напр. 8 повторів на RPE 7) систематично занижує максимум,
 * тож сама по собі вона обрізала б пікінгові ваги. Падіння сили бачить тренер у тренді e1RM.
 */
export function e1rmForLimits(analytics: PlanAnalytics | null, planOneRm: Record<Lift, number>): Record<Lift, number> {
  const out = {} as Record<Lift, number>;
  for (const lift of LIFTS) {
    out[lift] = Math.max(planOneRm[lift], analytics?.lifts[lift].e1rmCurrent ?? 0);
  }
  return out;
}
