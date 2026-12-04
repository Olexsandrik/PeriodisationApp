import type {
  IsoDate,
  Lift,
  Phase,
  PlannedExercise,
  PlannedSession,
  PlanWeek,
  Profile,
} from "@/domain/entities";
import { LIFT_LABELS, PERIODIZATION_LABELS, PHASE_LABELS } from "@/domain/entities";
import type { GeneratedPlan, NewEntity } from "@/data/repositories";
import { addDays, daysBetween, nextMonday } from "@/lib/dates";
import { uuid } from "@/lib/uuid";
import {
  buildPhases,
  DAY_LAYOUT,
  DAY_OFFSETS,
  linearPhaseFor,
  MAX_PLANNED_PERCENT,
  prescribe,
  type WeekSpec,
} from "./templates";

export const DEFAULT_WEEKS = 12;
export const MIN_WEEKS = 4;
export const MAX_WEEKS = 20;

export function roundToPlate(kg: number, step = 2.5): number {
  return Math.round(kg / step) * step;
}

export function floorToPlate(kg: number, step = 2.5): number {
  return Math.floor(kg / step) * step;
}

export interface GenerateInput {
  profile: Pick<Profile, "oneRepMaxKg" | "periodization" | "daysPerWeek" | "competitionDate" | "competitionName">;
  today: IsoDate;
}

export interface WeeksInfo {
  startDate: IsoDate;
  totalWeeks: number;
  warning: string | null;
}

/** Скільки тижнів до змагань (тиждень змагань — останній). */
export function planWeeks(today: IsoDate, competitionDate: IsoDate | null): WeeksInfo {
  const startDate = nextMonday(today);
  if (!competitionDate) return { startDate, totalWeeks: DEFAULT_WEEKS, warning: null };
  const raw = Math.floor(daysBetween(startDate, competitionDate) / 7) + 1;
  if (raw < MIN_WEEKS) {
    return { startDate, totalWeeks: MIN_WEEKS, warning: `До змагань менше ${MIN_WEEKS} тижнів — план стиснуто до мінімуму.` };
  }
  if (raw > MAX_WEEKS) {
    return {
      startDate: addDays(startDate, (raw - MAX_WEEKS) * 7),
      totalWeeks: MAX_WEEKS,
      warning: `До змагань понад ${MAX_WEEKS} тижнів — план починається пізніше, щоб пік припав на змагання.`,
    };
  }
  return { startDate, totalWeeks: raw, warning: null };
}

function weekSpecs(type: Profile["periodization"], phases: Phase[]): WeekSpec[] {
  const workWeeks = phases.map((p, i) => ({ p, i })).filter(({ p }) => !["deload", "peaking", "taper", "competition"].includes(p));
  const specs: WeekSpec[] = [];
  let workIndex = 0;
  for (let i = 0; i < phases.length; i++) {
    const phase = phases[i];
    const isWork = !["deload", "peaking", "taper", "competition"].includes(phase);
    let t = 0;
    if (type === "linear" && isWork) {
      const pos = workWeeks.findIndex((w) => w.i === i);
      t = workWeeks.length > 1 ? pos / (workWeeks.length - 1) : 1;
    } else {
      // Прогрес усередині суцільного відрізку однакової фази.
      let start = i;
      while (start > 0 && phases[start - 1] === phase) start--;
      let end = i;
      while (end < phases.length - 1 && phases[end + 1] === phase) end++;
      t = end > start ? (i - start) / (end - start) : 1;
    }
    specs.push({ phase: type === "linear" && isWork ? linearPhaseFor(t) : phase, t, workIndex });
    if (isWork) workIndex++;
  }
  return specs;
}

/** Генерує повний план. Детерміновано: однаковий вхід → однаковий план (крім id). */
export function generatePlan({ profile, today }: GenerateInput): GeneratedPlan & { warning: string | null } {
  const { startDate, totalWeeks, warning } = planWeeks(today, profile.competitionDate);
  const type = profile.periodization;
  const daysPerWeek = profile.daysPerWeek;
  const specs = weekSpecs(type, buildPhases(type, totalWeeks));
  const planId = uuid();

  const weeks: NewEntity<PlanWeek>[] = [];
  const sessions: NewEntity<PlannedSession>[] = [];
  const exercises: NewEntity<PlannedExercise>[] = [];

  specs.forEach((spec, weekIndex) => {
    const weekStart = addDays(startDate, weekIndex * 7);
    weeks.push({ planId, weekIndex, phase: spec.phase, startDate: weekStart });

    // Тиждень змагань: одне легке тренування з опенерами на початку тижня.
    const layout = spec.phase === "competition" ? [["squat", "bench", "deadlift"] as Lift[]] : DAY_LAYOUT[daysPerWeek];
    const slotCount: Partial<Record<Lift, number>> = {};

    layout.forEach((lifts, dayIndex) => {
      const sessionId = uuid();
      const date = addDays(weekStart, DAY_OFFSETS[daysPerWeek][dayIndex]);
      sessions.push({
        id: sessionId,
        planId,
        weekIndex,
        dayIndex,
        date,
        title:
          spec.phase === "competition"
            ? "Опенери"
            : `${PHASE_LABELS[spec.phase]} · ${lifts.map((l) => LIFT_LABELS[l]).join(" + ")}`,
      });
      lifts.forEach((lift, order) => {
        const slot = slotCount[lift] ?? 0;
        slotCount[lift] = slot + 1;
        const p = prescribe(type, spec, slot);
        const percent = Math.min(p.percent, MAX_PLANNED_PERCENT);
        const oneRm = profile.oneRepMaxKg[lift];
        exercises.push({
          planId,
          sessionId,
          order,
          lift,
          sets: p.sets,
          reps: p.reps,
          percent1RM: Math.round(percent * 1000) / 1000,
          weightKg: Math.min(roundToPlate(oneRm * percent), floorToPlate(oneRm)),
          targetRpe: p.rpe,
        });
      });
    });
  });

  const compLabel = profile.competitionName ? ` до «${profile.competitionName}»` : "";
  return {
    plan: {
      id: planId,
      name: `${PERIODIZATION_LABELS[type]}${compLabel}`,
      type,
      startDate,
      competitionDate: profile.competitionDate,
      totalWeeks,
      daysPerWeek,
      oneRepMaxKg: { ...profile.oneRepMaxKg },
      active: true,
      revision: 0,
    },
    weeks,
    sessions,
    exercises,
    warning,
  };
}
