"use client";

import Link from "next/link";
import { useState } from "react";
import { IconCheck, IconChevron } from "@/components/icons";
import { Badge, Button, Card, EmptyState, ErrorNote, LiftName, Loading, PageTitle, SectionTitle, type Tone } from "@/components/ui";
import { getRepositories } from "@/data";
import { PHASE_LABELS, type Phase } from "@/domain/entities";
import { loadPlanState } from "@/lib/app";
import { formatHuman } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

const PHASE_TONE: Partial<Record<Phase, Tone>> = {
  deload: "ok",
  peaking: "warn",
  taper: "warn",
  competition: "danger",
};

export default function PlanPage() {
  const { data, loading, error, reload } = useAsync(async () => {
    const state = await loadPlanState();
    const revisions = state.bundle ? await getRepositories().plans.listRevisions(state.bundle.plan.id) : [];
    return { ...state, revisions };
  });
  const [open, setOpen] = useState<number | null>(null);

  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data?.bundle) {
    return (
      <EmptyState title="Плану ще немає">
        <Link className="mt-3 inline-block font-semibold text-accent" href="/onboarding">
          Згенерувати план →
        </Link>
      </EmptyState>
    );
  }

  const { bundle, analytics, logs, revisions } = data;
  const current = (analytics?.currentWeek ?? 0) - 1;
  const expanded = open ?? Math.max(0, current);
  const done = new Set(logs.filter((l) => l.status === "completed").map((l) => l.sessionId));

  async function revert(id: string) {
    if (!confirm("Відкотити цю зміну плану?")) return;
    await getRepositories().plans.revertRevision(id);
    reload();
  }

  return (
    <>
      <PageTitle eyebrow="Твій план" sub={`${bundle.plan.totalWeeks} тижнів · ${bundle.plan.daysPerWeek} тренування на тиждень${
        bundle.plan.competitionDate ? ` · змагання ${formatHuman(bundle.plan.competitionDate)}` : ""
      }`}>
        {bundle.plan.name}
      </PageTitle>

      {/* Смуга фаз циклу */}
      <div className="mb-6 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {bundle.weeks.map((w) => (
          <span
            key={w.id}
            className={`flex-1 ${w.weekIndex < current ? "bg-accent" : w.weekIndex === current ? "bg-accent animate-pulse" : "bg-surface-2"}`}
          />
        ))}
      </div>

      <ol className="space-y-2.5">
        {bundle.weeks.map((w) => {
          const isOpen = expanded === w.weekIndex;
          const isCurrent = w.weekIndex === current;
          const sessions = bundle.sessions.filter((s) => s.weekIndex === w.weekIndex);
          const doneCount = sessions.filter((s) => done.has(s.id)).length;
          return (
            <li key={w.id}>
              <section className={`rounded-3xl border bg-surface shadow-card ${isCurrent ? "border-accent" : "border-border"}`}>
                <button
                  className="flex w-full items-center gap-3 p-4 text-left"
                  onClick={() => setOpen(isOpen ? -1 : w.weekIndex)}
                  aria-expanded={isOpen}
                >
                  <span
                    className={`tabular flex size-11 shrink-0 items-center justify-center rounded-2xl text-lg font-extrabold ${
                      isCurrent ? "bg-accent text-accent-text" : "bg-surface-2"
                    }`}
                  >
                    {w.weekIndex + 1}
                  </span>
                  <span className="flex-1">
                    <span className="block font-bold">{isCurrent ? "Цей тиждень" : `Тиждень ${w.weekIndex + 1}`}</span>
                    <span className="text-sm text-muted">
                      {formatHuman(w.startDate)} · {doneCount}/{sessions.length}
                    </span>
                  </span>
                  <Badge tone={PHASE_TONE[w.phase] ?? (isCurrent ? "accent" : "neutral")}>{PHASE_LABELS[w.phase]}</Badge>
                  <IconChevron width={18} height={18} className={`text-muted transition ${isOpen ? "rotate-90" : ""}`} />
                </button>
                {isOpen && (
                  <div className="space-y-2 px-4 pb-4">
                    {sessions.map((s) => (
                      <Link key={s.id} href={`/log/${s.id}`} className="block rounded-2xl bg-surface-2 p-3.5">
                        <div className="mb-2 flex items-center justify-between text-sm">
                          <span className="font-semibold">{formatHuman(s.date)}</span>
                          {done.has(s.id) && (
                            <span className="flex size-6 items-center justify-center rounded-full bg-ok text-bg">
                              <IconCheck width={14} height={14} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <div className="space-y-1">
                          {bundle.exercises
                            .filter((e) => e.sessionId === s.id)
                            .map((e) => (
                              <div key={e.id} className="flex justify-between gap-2 text-sm">
                                <LiftName lift={e.lift} />
                                <span className="tabular text-muted">
                                  {e.sets}×{e.reps} · <span className="font-semibold text-text">{e.weightKg} кг</span> · RPE {e.targetRpe}
                                </span>
                              </div>
                            ))}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </li>
          );
        })}
      </ol>

      {revisions.length > 0 && (
        <>
          <SectionTitle>Зміни плану</SectionTitle>
          <ul className="space-y-2.5">
            {revisions.map((r) => (
              <li key={r.id}>
                <Card className="text-sm">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-muted">
                      {new Date(r.createdAt).toLocaleDateString("uk-UA")} · {r.changes.length} вправ
                    </span>
                    {r.revertedAt ? <Badge>Відкочено</Badge> : <Badge tone="accent">Ревізія {r.revision}</Badge>}
                  </div>
                  <p className="mb-3">{r.reason}</p>
                  {!r.revertedAt && (
                    <Button variant="secondary" className="w-full" onClick={() => revert(r.id)}>
                      Відкотити
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
