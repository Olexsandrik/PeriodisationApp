"use client";

import type { NewEntity } from "@/data";
import {
  LIFT_LABELS,
  LIFTS,
  PERIODIZATION_LABELS,
  PERIODIZATION_TYPES,
  type Lift,
  type Profile,
} from "@/domain/entities";
import { Field, Input, LiftName, Textarea } from "../ui";

/** Спільні блоки полів профілю: їх використовують і опитування після реєстрації, і налаштування. */

export type ProfileDraft = NewEntity<Profile>;
export interface FieldsProps {
  form: ProfileDraft;
  set: <K extends keyof Profile>(key: K, value: Profile[K]) => void;
}

export const EMPTY_PROFILE: ProfileDraft = {
  name: "",
  bodyweightKg: null,
  weightClass: "",
  competitionName: "",
  competitionDate: null,
  oneRepMaxKg: { squat: 0, bench: 0, deadlift: 0 },
  goalKg: { squat: null, bench: null, deadlift: null },
  priorityLift: null,
  injuries: "",
  techniqueNotes: "",
  equipment: { belt: false, kneeSleeves: false, kneeWraps: false, wristWraps: false, other: "" },
  periodization: "block",
  daysPerWeek: 3,
  avatarUrl: null,
};

export const num = (v: string): number | null => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export function validateMaxes(form: ProfileDraft): string | null {
  for (const lift of LIFTS) {
    const v = form.oneRepMaxKg[lift];
    if (!(v > 0)) return `Вкажіть поточний максимум: ${LIFT_LABELS[lift].toLowerCase()}.`;
    if (v > 600) return `Перевірте максимум: ${LIFT_LABELS[lift].toLowerCase()} — ${v} кг?`;
  }
  return null;
}

export function AthleteFields({ form, set }: FieldsProps) {
  return (
    <div className="space-y-3">
      <Field label="Ім'я">
        <Input value={form.name} autoComplete="given-name" onChange={(e) => set("name", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Вага тіла, кг">
          <Input inputMode="decimal" value={form.bodyweightKg ?? ""} onChange={(e) => set("bodyweightKg", num(e.target.value))} />
        </Field>
        <Field label="Вагова категорія">
          <Input value={form.weightClass} placeholder="напр. 83" onChange={(e) => set("weightClass", e.target.value)} />
        </Field>
      </div>
    </div>
  );
}

export function CompetitionFields({ form, set }: FieldsProps) {
  return (
    <div className="space-y-3">
      <Field label="Назва змагань">
        <Input value={form.competitionName} placeholder="напр. Кубок області" onChange={(e) => set("competitionName", e.target.value)} />
      </Field>
      <Field label="Дата" hint="Без дати план будується на 12 тижнів.">
        <Input type="date" value={form.competitionDate ?? ""} onChange={(e) => set("competitionDate", e.target.value || null)} />
      </Field>
    </div>
  );
}

function LiftInputs({ form, set, field }: FieldsProps & { field: "oneRepMaxKg" | "goalKg" }) {
  return (
    <div className="space-y-2.5">
      {LIFTS.map((lift) => (
        <label key={lift} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 py-2 pr-2 pl-4">
          <LiftName lift={lift} className="font-semibold" />
          <span className="flex shrink-0 items-center gap-2">
            <Input
              inputMode="decimal"
              placeholder="0"
              aria-label={`${LIFT_LABELS[lift]}: ${field === "oneRepMaxKg" ? "поточний максимум" : "ціль"}`}
              style={{ width: "6rem" }}
              tone="raised"
              className="tabular text-center text-lg font-bold"
              value={field === "oneRepMaxKg" ? form.oneRepMaxKg[lift] || "" : (form.goalKg[lift] ?? "")}
              onChange={(e) => {
                const v = num(e.target.value);
                set(field, { ...form[field], [lift]: field === "oneRepMaxKg" ? (v ?? 0) : v } as Profile[typeof field]);
              }}
            />
            <span className="pr-2 text-sm text-muted">кг</span>
          </span>
        </label>
      ))}
    </div>
  );
}

export function MaxesFields(props: FieldsProps) {
  return <LiftInputs {...props} field="oneRepMaxKg" />;
}

export function GoalsFields(props: FieldsProps) {
  const { form, set } = props;
  return (
    <div className="space-y-4">
      <LiftInputs {...props} field="goalKg" />
      <div>
        <p className="mb-2 text-sm font-semibold text-muted">Пріоритетна вправа</p>
        <div className="grid grid-cols-2 gap-2">
          {([null, ...LIFTS] as (Lift | null)[]).map((l) => (
            <Choice key={l ?? "none"} active={form.priorityLift === l} onClick={() => set("priorityLift", l)}>
              {l ? LIFT_LABELS[l] : "Без пріоритету"}
            </Choice>
          ))}
        </div>
      </div>
    </div>
  );
}

const PERIODIZATION_HINTS: Record<(typeof PERIODIZATION_TYPES)[number], string> = {
  block: "Накопичення → трансформація → реалізація → пікінг. Класика підготовки до змагань.",
  dup: "Різні типи днів щотижня: гіпертрофія, сила, важкий. Добре для досвідчених.",
  linear: "Щотижня важче й менше повторів. Просто і зрозуміло для старту.",
};

export function ProgramFields({ form, set }: FieldsProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {PERIODIZATION_TYPES.map((t) => (
          <Choice key={t} active={form.periodization === t} onClick={() => set("periodization", t)} className="text-left">
            <span className="block font-bold">{PERIODIZATION_LABELS[t]}</span>
            <span className="mt-0.5 block text-sm font-normal text-muted">{PERIODIZATION_HINTS[t]}</span>
          </Choice>
        ))}
      </div>
      <div>
        <p className="mb-2 text-sm font-semibold text-muted">Тренувань на тиждень</p>
        <div className="grid grid-cols-2 gap-2">
          {([3, 4] as const).map((d) => (
            <Choice key={d} active={form.daysPerWeek === d} onClick={() => set("daysPerWeek", d)}>
              {d} тренування
            </Choice>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HealthFields({ form, set }: FieldsProps) {
  return (
    <div className="space-y-3">
      <Field label="Травми й обмеження">
        <Textarea value={form.injuries} placeholder="напр. дискомфорт у лівому коліні на глибокому присіді" onChange={(e) => set("injuries", e.target.value)} />
      </Field>
      <Field label="Нотатки про техніку">
        <Textarea value={form.techniqueNotes} placeholder="напр. в становій округлюється верх спини на важких" onChange={(e) => set("techniqueNotes", e.target.value)} />
      </Field>
    </div>
  );
}

export function EquipmentFields({ form, set }: FieldsProps) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["belt", "Пояс"],
            ["kneeSleeves", "Наколінники"],
            ["kneeWraps", "Бинти на коліна"],
            ["wristWraps", "Кистьові бинти"],
          ] as const
        ).map(([key, label]) => (
          <Choice key={key} active={form.equipment[key]} onClick={() => set("equipment", { ...form.equipment, [key]: !form.equipment[key] })}>
            {label}
          </Choice>
        ))}
      </div>
      <Field label="Інше">
        <Input value={form.equipment.other} onChange={(e) => set("equipment", { ...form.equipment, other: e.target.value })} />
      </Field>
    </div>
  );
}

/** Велика кнопка-вибір (замість select/checkbox — зручніше пальцем). */
export function Choice({
  active,
  onClick,
  children,
  className = "",
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-12 w-full rounded-2xl border-2 px-4 py-3 text-sm font-semibold transition active:scale-[0.98] ${
        active ? "border-accent bg-accent-soft text-text" : "border-transparent bg-surface-2 text-muted"
      } ${className}`}
    >
      {children}
    </button>
  );
}
