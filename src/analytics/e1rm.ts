/**
 * Оцінка 1RM (e1RM).
 * З RPE — за таблицею RPE/RIR (Tuchscherer): відсоток від 1RM для «повторів до відмови»
 * = повтори + RIR, де RIR = 10 − RPE. Без RPE — формула Еплі.
 */

/** % від 1RM для N повторів до відмови (RPE 10). Індекс = кількість повторів. */
const PERCENT_AT_RTF = [1, 1, 0.955, 0.922, 0.892, 0.863, 0.837, 0.811, 0.786, 0.762, 0.739, 0.707, 0.68];

function percentForRepsToFailure(rtf: number): number | null {
  if (rtf < 1 || rtf > 12) return null;
  const lo = Math.floor(rtf);
  const hi = Math.ceil(rtf);
  if (lo === hi) return PERCENT_AT_RTF[lo];
  return PERCENT_AT_RTF[lo] + (PERCENT_AT_RTF[hi] - PERCENT_AT_RTF[lo]) * (rtf - lo);
}

export function estimateE1RM(weightKg: number, reps: number, rpe: number | null): number | null {
  if (!(weightKg > 0) || !(reps >= 1)) return null;
  if (rpe != null && rpe >= 6 && rpe <= 10) {
    const pct = percentForRepsToFailure(reps + (10 - rpe));
    if (pct) return round1(weightKg / pct);
  }
  if (reps > 10) return null; // занадто неточно
  return round1(reps === 1 ? weightKg : weightKg * (1 + reps / 30));
}

/** Нахил лінійної регресії y по x (одиниць y на одиницю x). */
export function linearSlope(points: { x: number; y: number }[]): number | null {
  if (points.length < 2) return null;
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const num = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den === 0 ? null : num / den;
}

export function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
