import type { ExerciseChange, ExerciseValues, IsoDate, Lift, PlannedExercise } from "@/domain/entities";
import { LIFT_LABELS, LIFTS } from "@/domain/entities";
import type { PlanBundle } from "@/data/repositories";
import type { Recommendation } from "@/coach/schema";
import { floorToPlate, roundToPlate } from "./generate";

/** Жорсткі межі застосування рекомендацій (AI ніколи не змінює план напряму). */
export const LIMITS = {
  /** Максимальна зміна навантаження за раз, % (в обидва боки). */
  maxLoadChangePct: 10,
  /** Максимальне зниження при розвантаженні, %. */
  maxDeloadPct: 40,
  /** Максимальна зміна підходів / повторів за раз. */
  maxSetsChange: 2,
  maxRepsChange: 2,
  /** Найвища дозволена вага — частка від e1RM. */
  maxPercentOfE1rm: 1,
} as const;

export interface AdjustInput {
  bundle: PlanBundle;
  recommendation: Recommendation;
  /** e1RM по вправах (свіжа оцінка або 1RM плану). */
  e1rm: Record<Lift, number>;
  today: IsoDate;
  /** id вправ, по яких уже є записи (їх не чіпаємо). */
  loggedExerciseIds?: Set<string>;
}

export type AdjustResult =
  | { ok: true; changes: ExerciseChange[]; warnings: string[]; fromWeek: number }
  | { ok: false; reason: string };

function values(e: PlannedExercise): ExerciseValues {
  return { sets: e.sets, reps: e.reps, weightKg: e.weightKg, percent1RM: e.percent1RM, targetRpe: e.targetRpe };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Округлює до блинів (2.5 кг), не виходячи за межу зміни у % від початкової ваги. */
function withinLimit(before: number, target: number, maxPct: number): number {
  const maxDelta = (before * maxPct) / 100;
  let w = roundToPlate(target);
  while (Math.abs(w - before) > maxDelta + 1e-9) w += w > before ? -2.5 : 2.5;
  return w;
}

/**
 * Перетворює рекомендацію тренера на конкретні зміни майбутніх вправ з перевіркою меж.
 * Нічого не зберігає — результат показується користувачу як diff і застосовується через репозиторій.
 */
export function applyRecommendation(input: AdjustInput): AdjustResult {
  const { bundle, recommendation: rec, e1rm, today, loggedExerciseIds = new Set() } = input;
  const { kind, value } = rec.change;

  if (rec.type === "technique" || rec.type === "recovery" || kind === "none") {
    return { ok: false, reason: "Ця рекомендація не змінює план — її виконують на тренуванні." };
  }
  if (!Number.isFinite(value) || value === 0) {
    return { ok: false, reason: "Рекомендація не містить числової зміни." };
  }

  const warnings: string[] = [];
  const currentWeekIdx = Math.max(0, Math.floor((Date.parse(today) - Date.parse(bundle.plan.startDate)) / (7 * 86_400_000)));
  let fromWeekIdx = rec.appliesFrom - 1;
  if (fromWeekIdx < currentWeekIdx) {
    warnings.push(`Тиждень ${rec.appliesFrom} уже минув — зміну застосовано з поточного тижня ${currentWeekIdx + 1}.`);
    fromWeekIdx = currentWeekIdx;
  }
  if (fromWeekIdx >= bundle.plan.totalWeeks) {
    return { ok: false, reason: `Тиждень ${rec.appliesFrom} виходить за межі плану (${bundle.plan.totalWeeks} тижнів).` };
  }

  const lifts: Lift[] = rec.lift === "all" ? [...LIFTS] : [rec.lift];
  const sessionIds = new Set(
    bundle.sessions.filter((s) => s.weekIndex >= fromWeekIdx && s.date >= today).map((s) => s.id),
  );
  const targets = bundle.exercises.filter(
    (e) => lifts.includes(e.lift) && sessionIds.has(e.sessionId) && !loggedExerciseIds.has(e.id),
  );
  if (targets.length === 0) {
    return { ok: false, reason: "Немає майбутніх тренувань, до яких можна застосувати зміну." };
  }

  // Обмеження величини зміни.
  let effective = value;
  if (kind === "percent") {
    const [lo, hi] = rec.type === "deload" ? [-LIMITS.maxDeloadPct, 0] : [-LIMITS.maxLoadChangePct, LIMITS.maxLoadChangePct];
    effective = clamp(value, lo, hi);
  } else if (kind === "sets") {
    effective = clamp(Math.round(value), -LIMITS.maxSetsChange, LIMITS.maxSetsChange);
  } else if (kind === "reps") {
    effective = clamp(Math.round(value), -LIMITS.maxRepsChange, LIMITS.maxRepsChange);
  }
  if (effective !== value) {
    const unit = kind === "percent" ? "%" : kind === "sets" ? " підх." : " повт.";
    warnings.push(`Зміну ${value}${unit} обмежено до ${effective}${unit} (межа безпеки).`);
  }

  const changes: ExerciseChange[] = [];
  let cappedByE1rm = false;
  let cappedKg = false;

  for (const ex of targets) {
    const before = values(ex);
    const after = { ...before };
    const oneRm = e1rm[ex.lift];

    if (kind === "percent") {
      const maxPct = rec.type === "deload" ? LIMITS.maxDeloadPct : LIMITS.maxLoadChangePct;
      after.weightKg = withinLimit(ex.weightKg, ex.weightKg * (1 + effective / 100), maxPct);
    } else if (kind === "kg") {
      const maxDelta = (ex.weightKg * LIMITS.maxLoadChangePct) / 100;
      const delta = clamp(value, -maxDelta, maxDelta);
      if (delta !== value) cappedKg = true;
      after.weightKg = withinLimit(ex.weightKg, ex.weightKg + delta, LIMITS.maxLoadChangePct);
    } else if (kind === "sets") {
      after.sets = Math.max(1, ex.sets + effective);
    } else if (kind === "reps") {
      after.reps = Math.max(1, ex.reps + effective);
    }

    const maxWeight = floorToPlate(oneRm * LIMITS.maxPercentOfE1rm);
    if (after.weightKg > maxWeight) {
      after.weightKg = maxWeight;
      cappedByE1rm = true;
    }
    if (after.weightKg <= 0) after.weightKg = before.weightKg;
    after.percent1RM = oneRm > 0 ? Math.round((after.weightKg / oneRm) * 1000) / 1000 : before.percent1RM;

    if (after.weightKg !== before.weightKg || after.sets !== before.sets || after.reps !== before.reps) {
      changes.push({ exerciseId: ex.id, before, after });
    }
  }

  if (cappedKg) warnings.push(`Зміну у кг обмежено до ±${LIMITS.maxLoadChangePct}% від робочої ваги.`);
  if (cappedByE1rm) {
    const names = lifts.map((l) => `${LIFT_LABELS[l]} ${e1rm[l]} кг`).join(", ");
    warnings.push(`Деякі ваги обмежено до 100% e1RM (${names}).`);
  }
  if (changes.length === 0) {
    return { ok: false, reason: "Після перевірки меж план не змінюється." };
  }
  return { ok: true, changes, warnings, fromWeek: fromWeekIdx + 1 };
}
