import type { IsoDate, Lift, Profile, WorkoutLog } from "@/domain/entities";
import { LIFTS } from "@/domain/entities";
import type { PlanBundle } from "@/data/repositories";
import type { PlanAnalytics } from "./compute";
import { round1 } from "./e1rm";

export interface LiftProgress {
  lift: Lift;
  /** 1RM, від якого згенеровано план. */
  start: number;
  /** Найкраща оцінка 1RM за цикл (не нижче стартової: об'ємні підходи занижують оцінку). */
  best: number;
  goal: number | null;
  gainedKg: number;
  /** Шлях від старту до цілі, 0–100 (null, якщо цілі немає). */
  toGoalPct: number | null;
  trendKgPerWeek: number | null;
  /** Прогноз на змагання за поточним трендом (обережний: не більше +15% від найкращого). */
  projected: number | null;
  history: { week: number; e1rm: number }[];
}

export interface AthleteProgress {
  lifts: LiftProgress[];
  total: { start: number; best: number; goal: number | null; projected: number | null };
  sessions: { done: number; due: number; total: number; pct: number | null };
  avgRpeDeviation: number | null;
  weeksLeft: number | null;
  currentWeek: number | null;
  totalWeeks: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function computeProgress(input: {
  profile: Pick<Profile, "goalKg">;
  bundle: PlanBundle;
  logs: WorkoutLog[];
  analytics: PlanAnalytics;
  today: IsoDate;
}): AthleteProgress {
  const { profile, bundle, logs, analytics, today } = input;
  const weeksLeft = analytics.weeksToCompetition == null ? null : Math.max(0, analytics.weeksToCompetition);

  const lifts = LIFTS.map((lift): LiftProgress => {
    const a = analytics.lifts[lift];
    const start = bundle.plan.oneRepMaxKg[lift];
    const best = Math.max(start, ...a.e1rmByWeek.map((p) => p.e1rm));
    const goal = profile.goalKg[lift];
    const toGoalPct =
      goal == null ? null : goal <= start ? (best >= goal ? 100 : 0) : Math.round(clamp(((best - start) / (goal - start)) * 100, 0, 100));
    const trend = a.e1rmByWeek.length >= 3 ? a.trendKgPerWeek : null;
    const projected =
      trend != null && weeksLeft != null ? round1(clamp(best + Math.max(0, trend) * weeksLeft, best, best * 1.15)) : null;
    return {
      lift,
      start,
      best: round1(best),
      goal,
      gainedKg: round1(best - start),
      toGoalPct,
      trendKgPerWeek: trend,
      projected,
      history: a.e1rmByWeek,
    };
  });

  const sum = (f: (l: LiftProgress) => number | null) => {
    const vals = lifts.map(f);
    return vals.every((v) => v != null) ? round1(vals.reduce((s, v) => s + (v as number), 0)) : null;
  };

  const completed = new Set(logs.filter((l) => l.status === "completed").map((l) => l.sessionId));
  const due = bundle.sessions.filter((s) => s.date < today || completed.has(s.id)).length;
  const done = bundle.sessions.filter((s) => completed.has(s.id)).length;

  return {
    lifts,
    total: { start: sum((l) => l.start)!, best: sum((l) => l.best)!, goal: sum((l) => l.goal), projected: sum((l) => l.projected) },
    sessions: { done, due, total: bundle.sessions.length, pct: due ? Math.round((done / due) * 100) : null },
    avgRpeDeviation: analytics.avgRpeDeviation,
    weeksLeft,
    currentWeek: analytics.currentWeek,
    totalWeeks: analytics.totalWeeks,
  };
}
