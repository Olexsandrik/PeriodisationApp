import type { IsoDate } from "@/domain/entities";

/** Календарні дати рахуємо в UTC, щоб уникнути зсувів через часові пояси. */
export function parseDate(d: IsoDate): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function formatDate(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: IsoDate, days: number): IsoDate {
  const date = parseDate(d);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000);
}

/** Сьогоднішня дата в локальному часовому поясі пристрою. */
export function todayLocal(now: Date = new Date()): IsoDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Понеділок тижня, що містить дату (0 = неділя в getUTCDay). */
export function mondayOf(d: IsoDate): IsoDate {
  const dow = parseDate(d).getUTCDay();
  const shift = dow === 0 ? -6 : 1 - dow;
  return addDays(d, shift);
}

/** Найближчий понеділок, починаючи з дати (якщо дата — понеділок, повертає її). */
export function nextMonday(d: IsoDate): IsoDate {
  const dow = parseDate(d).getUTCDay();
  const shift = dow === 1 ? 0 : (8 - dow) % 7;
  return addDays(d, shift);
}

let lastNow = 0;

/** Поточний час у ISO; монотонний, щоб записи в межах однієї мілісекунди мали стабільний порядок. */
export function nowIso(): string {
  lastNow = Math.max(Date.now(), lastNow + 1);
  return new Date(lastNow).toISOString();
}

export function formatHuman(d: IsoDate): string {
  return parseDate(d).toLocaleDateString("uk-UA", {
    day: "numeric",
    month: "short",
    weekday: "short",
    timeZone: "UTC",
  });
}
