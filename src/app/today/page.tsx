"use client";

import Link from "next/link";
import { describePlanned } from "@/coach/buildContext";
import { Badge, Card, ErrorNote, Loading, PageTitle } from "@/components/ui";
import { LIFT_LABELS, PHASE_LABELS, type WorkoutStatus } from "@/domain/entities";
import { loadPlanState } from "@/lib/app";
import { formatHuman } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

const STATUS: Record<WorkoutStatus | "missed" | "planned", { label: string; tone: "ok" | "warn" | "danger" | "neutral" | "accent" }> = {
  completed: { label: "Виконано", tone: "ok" },
  in_progress: { label: "Розпочато", tone: "accent" },
  skipped: { label: "Пропущено", tone: "warn" },
  missed: { label: "Не записано", tone: "danger" },
  planned: { label: "Заплановано", tone: "neutral" },
};

export default function TodayPage() {
  const { data, loading, error } = useAsync(loadPlanState);
  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data?.bundle || !data.analytics) {
    return (
      <Card>
        <p className="mb-3">Плану ще немає.</p>
        <Link className="font-semibold text-accent" href="/settings">
          Заповнити профіль і згенерувати план →
        </Link>
      </Card>
    );
  }

  const { bundle, analytics, logs, today } = data;
  const logBySession = new Map(logs.map((l) => [l.sessionId, l]));
  const statusOf = (sessionId: string, date: string) =>
    logBySession.get(sessionId)?.status ?? (date < today ? "missed" : "planned");
  const next = bundle.sessions.find((s) => s.date >= today && statusOf(s.id, s.date) !== "completed");
  const weekIdx = (analytics.currentWeek ?? (today < bundle.plan.startDate ? 1 : bundle.plan.totalWeeks)) - 1;
  const weekSessions = bundle.sessions.filter((s) => s.weekIndex === weekIdx);

  return (
    <>
      <PageTitle
        sub={
          analytics.currentWeek
            ? `Тиждень ${analytics.currentWeek} з ${analytics.totalWeeks} · ${analytics.currentPhase ? PHASE_LABELS[analytics.currentPhase] : ""}${
                analytics.weeksToCompetition != null ? ` · до змагань ${Math.max(0, Math.ceil(analytics.weeksToCompetition))} тиж.` : ""
              }`
            : `План стартує ${formatHuman(bundle.plan.startDate)}`
        }
      >
        Сьогодні
      </PageTitle>

      {next ? (
        <Card className="mb-5 border-accent">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-sm text-muted">{next.date === today ? "Тренування сьогодні" : `Наступне: ${formatHuman(next.date)}`}</span>
            <Badge tone={STATUS[statusOf(next.id, next.date)].tone}>{STATUS[statusOf(next.id, next.date)].label}</Badge>
          </div>
          <h2 className="mb-3 text-lg font-semibold">{next.title}</h2>
          <ul className="mb-4 space-y-1.5">
            {bundle.exercises
              .filter((e) => e.sessionId === next.id)
              .map((e) => (
                <li key={e.id} className="flex justify-between gap-3 text-sm">
                  <span>{LIFT_LABELS[e.lift]}</span>
                  <span className="font-mono text-muted">{describePlanned(e)}</span>
                </li>
              ))}
          </ul>
          <Link href={`/log/${next.id}`} className="flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-text">
            {logBySession.has(next.id) ? "Продовжити запис" : "Почати тренування"}
          </Link>
        </Card>
      ) : (
        <Card className="mb-5">
          <p>Усі тренування плану завершено. Час для нового циклу — згенеруйте план у профілі.</p>
        </Card>
      )}

      <h2 className="mb-2 font-semibold">Цей тиждень</h2>
      <ul className="space-y-2">
        {weekSessions.map((s) => {
          const st = STATUS[statusOf(s.id, s.date)];
          return (
            <li key={s.id}>
              <Link href={`/log/${s.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3">
                <span>
                  <span className="block text-sm text-muted">{formatHuman(s.date)}</span>
                  <span className="text-sm font-medium">{s.title}</span>
                </span>
                <Badge tone={st.tone}>{st.label}</Badge>
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 text-sm">
        <Link href="/coach" className="font-semibold text-accent">
          Розбір тижня з тренером →
        </Link>
      </div>
    </>
  );
}
