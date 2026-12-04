import type { Lift, Phase, PeriodizationType } from "@/domain/entities";

/** Призначення для однієї вправи на тренуванні. */
export interface Prescription {
  sets: number;
  reps: number;
  percent: number; // від 1RM, 0..1
  rpe: number;
}

export interface WeekSpec {
  phase: Phase;
  /** Прогрес усередині фази: 0 на першому тижні, 1 на останньому. */
  t: number;
  /** Порядковий номер тижня серед «робочих» (не deload) — для DUP. */
  workIndex: number;
}

/** Найвища інтенсивність, яку генератор може запланувати (нижче 100% e1RM). */
export const MAX_PLANNED_PERCENT = 0.92;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const roundHalf = (x: number) => Math.round(x * 2) / 2;

interface PhaseRange {
  sets: [number, number];
  reps: [number, number];
  percent: [number, number];
  rpe: [number, number];
}

const BLOCK_PHASES: Partial<Record<Phase, PhaseRange>> = {
  accumulation: { sets: [5, 5], reps: [8, 6], percent: [0.65, 0.72], rpe: [6, 7.5] },
  transformation: { sets: [5, 4], reps: [5, 4], percent: [0.75, 0.84], rpe: [7, 8.5] },
  realization: { sets: [4, 3], reps: [3, 2], percent: [0.85, 0.9], rpe: [8, 9] },
};

const FIXED: Partial<Record<Phase, Prescription>> = {
  peaking: { sets: 3, reps: 1, percent: MAX_PLANNED_PERCENT, rpe: 9 },
  taper: { sets: 3, reps: 2, percent: 0.8, rpe: 7 },
  deload: { sets: 3, reps: 5, percent: 0.6, rpe: 5 },
  competition: { sets: 1, reps: 1, percent: 0.9, rpe: 7 }, // опенери
};

const DUP_DAYS: { label: string; base: Prescription; step: number }[] = [
  { label: "гіпертрофія", base: { sets: 4, reps: 8, percent: 0.66, rpe: 7 }, step: 0.01 },
  { label: "сила", base: { sets: 5, reps: 4, percent: 0.77, rpe: 7.5 }, step: 0.01 },
  { label: "важкий", base: { sets: 4, reps: 2, percent: 0.84, rpe: 8.5 }, step: 0.008 },
];

/**
 * Призначення для вправи.
 * @param slot — яке за рахунком це тренування вправи на тижні (0 = основне).
 */
export function prescribe(type: PeriodizationType, week: WeekSpec, slot: number): Prescription {
  const fixed = FIXED[week.phase];
  if (fixed) return secondary({ ...fixed }, slot, week.phase);

  if (type === "dup") {
    const day = DUP_DAYS[(slot + week.workIndex) % DUP_DAYS.length];
    const percent = Math.min(day.base.percent + day.step * week.workIndex, 0.9);
    return { ...day.base, percent, rpe: Math.min(day.base.rpe + 0.25 * Math.floor(week.workIndex / 2), 9) };
  }

  if (type === "linear") {
    // Одна безперервна прогресія: інтенсивність росте, обсяг падає.
    const p: Prescription = {
      sets: Math.round(lerp(5, 3, week.t)),
      reps: Math.round(lerp(10, 2, week.t)),
      percent: lerp(0.65, 0.9, week.t),
      rpe: roundHalf(lerp(6.5, 9, week.t)),
    };
    return secondary(p, slot, week.phase);
  }

  const range = BLOCK_PHASES[week.phase] ?? BLOCK_PHASES.accumulation!;
  const p: Prescription = {
    sets: Math.round(lerp(range.sets[0], range.sets[1], week.t)),
    reps: Math.round(lerp(range.reps[0], range.reps[1], week.t)),
    percent: lerp(range.percent[0], range.percent[1], week.t),
    rpe: roundHalf(lerp(range.rpe[0], range.rpe[1], week.t)),
  };
  return secondary(p, slot, week.phase);
}

/** Друге тренування вправи за тиждень — легше і з меншим обсягом. */
function secondary(p: Prescription, slot: number, phase: Phase): Prescription {
  if (slot === 0 || phase === "competition") return p;
  return {
    sets: Math.max(2, p.sets - 1),
    reps: p.reps,
    percent: Math.max(0.55, p.percent - 0.075),
    rpe: Math.max(5, p.rpe - 1),
  };
}

/** Розклад: які вправи в який день. */
export const DAY_LAYOUT: Record<3 | 4, Lift[][]> = {
  3: [
    ["squat", "bench"],
    ["deadlift", "bench"],
    ["squat", "bench"],
  ],
  4: [
    ["squat", "bench"],
    ["deadlift", "bench"],
    ["squat", "bench"],
    ["deadlift", "bench"],
  ],
};

/** Зсув днів тренувань від понеділка. */
export const DAY_OFFSETS: Record<3 | 4, number[]> = {
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
};

/** Послідовність фаз для N тижнів (останній — тиждень змагань). */
export function buildPhases(type: PeriodizationType, totalWeeks: number): Phase[] {
  const tail: Phase[] = ["peaking", "taper", "competition"];
  const bodyLen = Math.max(0, totalWeeks - tail.length);

  if (type === "block") {
    // Від кінця: реалізація → deload → трансформація → deload → накопичення.
    let realization = Math.min(3, bodyLen);
    let rest = bodyLen - realization;
    const deload1 = rest >= 4 ? 1 : 0;
    rest -= deload1;
    let transformation = Math.min(4, Math.ceil(rest / 2));
    rest -= transformation;
    const deload2 = rest >= 3 ? 1 : 0;
    rest -= deload2;
    let accumulation = rest;
    if (accumulation > 6) {
      // Довгий цикл: подовжуємо трансформацію й реалізацію замість безкінечного накопичення.
      const extra = accumulation - 6;
      accumulation = 6;
      transformation += Math.ceil(extra / 2);
      realization += Math.floor(extra / 2);
    }
    const body: Phase[] = [
      ...Array<Phase>(accumulation).fill("accumulation"),
      ...Array<Phase>(deload2).fill("deload"),
      ...Array<Phase>(transformation).fill("transformation"),
      ...Array<Phase>(deload1).fill("deload"),
      ...Array<Phase>(realization).fill("realization"),
    ];
    return [...body, ...tail].slice(-totalWeeks);
  }

  // Лінійна і DUP: розвантаження кожен 4-й тиждень (але не перед самим пікінгом).
  const body: Phase[] = [];
  for (let i = 0; i < bodyLen; i++) {
    const isDeload = (i + 1) % 4 === 0 && i < bodyLen - 1;
    if (isDeload) body.push("deload");
    else if (type === "dup") body.push("undulating");
    else body.push("strength"); // уточнюється нижче за інтенсивністю
  }
  return [...body, ...tail].slice(-totalWeeks);
}

/** Для лінійної: назва фази за інтенсивністю тижня. */
export function linearPhaseFor(t: number): Phase {
  const pct = lerp(0.65, 0.9, t);
  if (pct < 0.72) return "hypertrophy";
  if (pct < 0.85) return "strength";
  return "realization";
}
