"use client";

import Link from "next/link";
import { computeProgress, type LiftProgress } from "@/analytics/progress";
import { useAuth } from "@/components/AuthProvider";
import { Avatar } from "@/components/Avatar";
import { IconSettings, IconTrophy } from "@/components/icons";
import { Card, EmptyState, ErrorNote, LiftName, Loading, ProgressBar, SectionTitle } from "@/components/ui";
import { PERIODIZATION_LABELS } from "@/domain/entities";
import { loadPlanState } from "@/lib/app";
import { formatHuman } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

const LIFT_COLOR = { squat: "text-squat", bench: "text-bench", deadlift: "text-deadlift" } as const;

export default function ProfilePage() {
  const { user } = useAuth();
  const { data, loading, error } = useAsync(loadPlanState);
  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data?.profile || !data.bundle || !data.analytics) {
    return (
      <EmptyState title="Профіль ще не заповнений">
        <Link className="mt-3 inline-block font-semibold text-accent" href="/onboarding">
          Пройти коротке опитування →
        </Link>
      </EmptyState>
    );
  }

  const { profile, bundle, logs, analytics, today } = data;
  const p = computeProgress({ profile, bundle, logs, analytics, today });
  const meta = [profile.weightClass && `кат. ${profile.weightClass}`, profile.bodyweightKg && `${profile.bodyweightKg} кг`]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <header className="mb-6 flex items-center gap-4 px-1">
        <Avatar url={profile.avatarUrl} name={profile.name} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[32px] leading-none font-bold tracking-wide uppercase">{profile.name || "Атлет"}</h1>
          <p className="truncate text-sm text-muted">{meta || user?.email}</p>
        </div>
        <Link
          href="/settings"
          aria-label="Налаштування"
          className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-surface text-muted shadow-card"
        >
          <IconSettings />
        </Link>
      </header>

      {/* Змагання і прогрес циклу */}
      <section className="hero mb-4 rounded-2xl p-5 shadow-card">
        <p className="flex items-center gap-1.5 text-sm font-semibold opacity-80">
          <IconTrophy width={16} height={16} />
          {profile.competitionName || "Ціль циклу"}
        </p>
        <p className="mt-1 font-display text-2xl font-semibold tracking-wide uppercase">
          {p.weeksLeft != null ? `${Math.ceil(p.weeksLeft)} тиж. до змагань` : PERIODIZATION_LABELS[bundle.plan.type]}
        </p>
        {profile.competitionDate && <p className="text-sm opacity-80">{formatHuman(profile.competitionDate)}</p>}
        <div className="mt-4">
          <ProgressBar value={p.currentWeek ? (p.currentWeek / p.totalWeeks) * 100 : 0} />
        </div>
        <p className="mt-2 text-xs font-medium opacity-80">
          {p.currentWeek ? `Тиждень ${p.currentWeek} з ${p.totalWeeks}` : `Старт ${formatHuman(bundle.plan.startDate)}`}
        </p>
      </section>

      {/* Сума трьох вправ */}
      <Card className="mb-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-muted">Сума (тоталь)</p>
            <p className="num text-4xl font-bold">
              {p.total.best}
              <span className="ml-1 text-lg font-bold text-muted">кг</span>
            </p>
          </div>
          {p.total.goal != null && (
            <div className="text-right">
              <p className="text-sm font-semibold text-muted">ціль</p>
              <p className="tabular text-xl font-bold">{p.total.goal} кг</p>
            </div>
          )}
        </div>
        {p.total.goal != null && p.total.goal > p.total.start && (
          <div className="mt-3 text-accent">
            <ProgressBar value={((p.total.best - p.total.start) / (p.total.goal - p.total.start)) * 100} />
          </div>
        )}
        <p className="mt-2 text-sm text-muted">
          Старт циклу: {p.total.start} кг
          {p.total.best > p.total.start && <span className="font-semibold text-ok"> · +{Math.round((p.total.best - p.total.start) * 10) / 10} кг</span>}
          {p.total.projected != null && p.total.projected > p.total.best && <> · прогноз {p.total.projected} кг</>}
        </p>
      </Card>

      <SectionTitle>Сила по вправах</SectionTitle>
      <div className="space-y-3">
        {p.lifts.map((l) => (
          <LiftCard key={l.lift} l={l} />
        ))}
      </div>

      <SectionTitle>Дисципліна</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-sm font-semibold text-muted">Тренувань</p>
          <p className="num text-3xl font-bold">
            {p.sessions.done}
            <span className="text-lg text-muted">/{p.sessions.due}</span>
          </p>
          <p className="text-xs text-muted">{p.sessions.pct != null ? `${p.sessions.pct}% запланованих` : "ще попереду"}</p>
        </Card>
        <Card>
          <p className="text-sm font-semibold text-muted">RPE проти плану</p>
          <p className="num text-3xl font-bold">
            {p.avgRpeDeviation == null ? "—" : `${p.avgRpeDeviation > 0 ? "+" : ""}${p.avgRpeDeviation}`}
          </p>
          <p className="text-xs text-muted">
            {p.avgRpeDeviation == null
              ? "з'явиться після тренувань"
              : p.avgRpeDeviation > 0.5
                ? "важче, ніж плановано"
                : p.avgRpeDeviation < -0.5
                  ? "є запас для росту"
                  : "в межах плану"}
          </p>
        </Card>
      </div>
      <p className="mt-6 px-1 text-xs text-muted">
        Оцінка 1RM рахується з твоїх підходів за таблицею RPE. Детальний розбір — у вкладці «Тренер».
      </p>
    </>
  );
}

function LiftCard({ l }: { l: LiftProgress }) {
  return (
    <Card>
      <div className="mb-3 flex items-start justify-between gap-3">
        <LiftName lift={l.lift} className="text-lg font-bold" />
        {l.trendKgPerWeek != null && (
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${l.trendKgPerWeek >= 0 ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>
            {l.trendKgPerWeek >= 0 ? "+" : ""}
            {l.trendKgPerWeek} кг/тиж
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="num text-3xl font-bold">
            {l.best}
            <span className="ml-1 text-base font-bold text-muted">кг</span>
          </p>
          <p className="text-xs text-muted">
            старт {l.start}
            {l.gainedKg > 0 && <span className="font-semibold text-ok"> · +{l.gainedKg}</span>}
            {l.projected != null && l.projected > l.best && <> · прогноз {l.projected}</>}
          </p>
        </div>
        <Sparkline points={l.history.map((h) => h.e1rm)} className={LIFT_COLOR[l.lift]} />
      </div>
      {l.goal != null && (
        <div className="mt-3">
          <div className={LIFT_COLOR[l.lift]}>
            <ProgressBar value={l.toGoalPct ?? 0} />
          </div>
          <p className="mt-1.5 flex justify-between text-xs text-muted">
            <span>до цілі</span>
            <span className="tabular font-semibold text-text">
              {l.toGoalPct}% · {l.goal} кг
            </span>
          </p>
        </div>
      )}
    </Card>
  );
}

/** Міні-графік e1RM по тижнях. */
function Sparkline({ points, className }: { points: number[]; className?: string }) {
  if (points.length < 2) {
    return <span className="text-xs text-muted">графік з’явиться після тренувань</span>;
  }
  const w = 120;
  const h = 40;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((v, i) => [(i / (points.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 8)] as const);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={className} aria-label="Динаміка e1RM" role="img">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r={3.5} fill="currentColor" />
    </svg>
  );
}
