"use client";

import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { IconChevron, IconCoach, IconTrophy } from "@/components/icons";
import { Badge, Card, EmptyState, ErrorNote, LiftName, Loading, ProgressBar, SectionTitle, type Tone } from "@/components/ui";
import { PHASE_LABELS, type WorkoutStatus } from "@/domain/entities";
import { loadPlanState } from "@/lib/app";
import { addDays, formatHuman, parseDate } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

type Status = WorkoutStatus | "missed" | "planned";

const STATUS: Record<Status, { label: string; tone: Tone }> = {
  completed: { label: "Виконано", tone: "ok" },
  in_progress: { label: "Розпочато", tone: "accent" },
  skipped: { label: "Пропущено", tone: "warn" },
  missed: { label: "Не записано", tone: "danger" },
  planned: { label: "Заплановано", tone: "neutral" },
};

const DAY_SHORT = ["Нд", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function greeting(name: string) {
  const h = new Date().getHours();
  const hello = h < 12 ? "Доброго ранку" : h < 18 ? "Привіт" : "Доброго вечора";
  return name ? `${hello}, ${name.split(" ")[0]}` : hello;
}

export default function TodayPage() {
  const { data, loading, error } = useAsync(loadPlanState);
  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data?.bundle || !data.analytics) {
    return (
      <EmptyState title="Плану ще немає">
        <Link className="mt-3 inline-block font-semibold text-accent" href="/onboarding">
          Заповнити профіль і згенерувати план →
        </Link>
      </EmptyState>
    );
  }

  const { bundle, analytics, logs, today, profile } = data;
  const logBySession = new Map(logs.map((l) => [l.sessionId, l]));
  const statusOf = (sessionId: string, date: string): Status =>
    logBySession.get(sessionId)?.status ?? (date < today ? "missed" : "planned");
  const next = bundle.sessions.find((s) => s.date >= today && statusOf(s.id, s.date) !== "completed");
  const weekIdx = (analytics.currentWeek ?? (today < bundle.plan.startDate ? 1 : bundle.plan.totalWeeks)) - 1;
  const weekStart = bundle.weeks[weekIdx]?.startDate ?? bundle.plan.startDate;
  const weekSessions = bundle.sessions.filter((s) => s.weekIndex === weekIdx);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const progress = analytics.currentWeek ? (analytics.currentWeek / analytics.totalWeeks) * 100 : 0;
  const weeksLeft = analytics.weeksToCompetition != null ? Math.max(0, Math.ceil(analytics.weeksToCompetition)) : null;
  const doneThisWeek = weekSessions.filter((s) => statusOf(s.id, s.date) === "completed").length;

  return (
    <>
      <header className="mb-5 flex items-center justify-between gap-3 px-1">
        <div>
          <p className="text-sm font-semibold text-muted">{formatHuman(today)}</p>
          <h1 className="font-display text-[32px] leading-none font-bold tracking-wide uppercase">{greeting(profile?.name ?? "")} 👋</h1>
        </div>
        <Link href="/profile" aria-label="Профіль">
          <Avatar url={profile?.avatarUrl ?? null} name={profile?.name} size={48} />
        </Link>
      </header>

      {/* Головна картка: фаза, прогрес циклу, відлік до змагань */}
      <section className="hero mb-4 rounded-2xl p-5 shadow-card">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold opacity-80">
              {analytics.currentWeek ? `Тиждень ${analytics.currentWeek} з ${analytics.totalWeeks}` : `Старт ${formatHuman(bundle.plan.startDate)}`}
            </p>
            <p className="font-display text-2xl font-semibold tracking-wide uppercase">
              {analytics.currentPhase ? PHASE_LABELS[analytics.currentPhase] : "Підготовка"}
            </p>
          </div>
          {weeksLeft != null && (
            <div className="rounded-2xl bg-white/15 px-3 py-2 text-right backdrop-blur">
              <p className="flex items-center justify-end gap-1 text-xs font-semibold opacity-80">
                <IconTrophy width={14} height={14} /> до змагань
              </p>
              <p className="num text-xl font-bold">{weeksLeft} тиж.</p>
            </div>
          )}
        </div>
        <ProgressBar value={progress} />
        <p className="mt-2 text-xs font-medium opacity-80">
          Цього тижня: {doneThisWeek} з {weekSessions.length} тренувань
        </p>
      </section>

      {/* Тиждень по днях */}
      <div className="mb-6 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const s = weekSessions.find((x) => x.date === d);
          const st = s ? statusOf(s.id, s.date) : null;
          const isToday = d === today;
          const dot =
            st === "completed" ? "bg-ok" : st === "missed" ? "bg-danger" : st === "skipped" ? "bg-warn" : s ? "bg-accent" : "bg-transparent";
          const inner = (
            <>
              <span className="text-[11px] font-semibold text-muted">{DAY_SHORT[parseDate(d).getUTCDay()]}</span>
              <span className="tabular text-base font-bold">{parseDate(d).getUTCDate()}</span>
              <span className={`size-1.5 rounded-full ${dot}`} />
            </>
          );
          const cls = `flex flex-col items-center gap-1 rounded-2xl py-2 ${isToday ? "bg-accent-soft ring-2 ring-accent" : s ? "bg-surface" : ""}`;
          return s ? (
            <Link key={d} href={`/log/${s.id}`} className={cls} aria-label={`${formatHuman(d)}: ${s.title}`}>
              {inner}
            </Link>
          ) : (
            <div key={d} className={cls}>
              {inner}
            </div>
          );
        })}
      </div>

      {next ? (
        <Card>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-muted">
              {next.date === today ? "Сьогодні" : `Наступне · ${formatHuman(next.date)}`}
            </span>
            <Badge tone={STATUS[statusOf(next.id, next.date)].tone}>{STATUS[statusOf(next.id, next.date)].label}</Badge>
          </div>
          <h2 className="mb-4 text-xl font-bold">{next.title.split(" · ")[1] ?? next.title}</h2>
          <ul className="mb-5 space-y-2">
            {bundle.exercises
              .filter((e) => e.sessionId === next.id)
              .map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
                  <LiftName lift={e.lift} className="font-semibold" />
                  <span className="text-right">
                    <span className="tabular block font-bold">
                      {e.sets}×{e.reps} · {e.weightKg} кг
                    </span>
                    <span className="text-xs text-muted">RPE {e.targetRpe}</span>
                  </span>
                </li>
              ))}
          </ul>
          <Link
            href={`/log/${next.id}`}
            className="flex min-h-12 items-center justify-center rounded-2xl bg-accent px-4 text-[15px] font-semibold text-accent-text shadow-card transition active:scale-[0.97]"
          >
            {logBySession.has(next.id) ? "Продовжити тренування" : "Почати тренування"}
          </Link>
        </Card>
      ) : (
        <EmptyState title="Цикл завершено 🎉">Час для нового плану — згенеруйте його в профілі.</EmptyState>
      )}

      <SectionTitle>Тренер</SectionTitle>
      <Link href="/coach" className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4 shadow-card">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <IconCoach />
        </span>
        <span className="flex-1">
          <span className="block font-bold">Розбір тижня</span>
          <span className="text-sm text-muted">AI-тренер подивиться на щоденник і підкаже, що змінити</span>
        </span>
        <IconChevron className="text-muted" />
      </Link>
    </>
  );
}
