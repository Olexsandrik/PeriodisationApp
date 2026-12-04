"use client";

import Link from "next/link";
import { useState } from "react";
import { describePlanned } from "@/coach/buildContext";
import { Badge, Button, Card, ErrorNote, Loading, PageTitle } from "@/components/ui";
import { getRepositories } from "@/data";
import { LIFT_LABELS, PERIODIZATION_LABELS, PHASE_LABELS } from "@/domain/entities";
import { loadPlanState } from "@/lib/app";
import { formatHuman } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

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
      <Card>
        <Link className="font-semibold text-accent" href="/settings">
          Згенерувати план →
        </Link>
      </Card>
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
      <PageTitle
        sub={`${PERIODIZATION_LABELS[bundle.plan.type]} · ${bundle.plan.totalWeeks} тижнів · ${bundle.plan.daysPerWeek} трен./тиж.${
          bundle.plan.competitionDate ? ` · змагання ${formatHuman(bundle.plan.competitionDate)}` : ""
        }`}
      >
        {bundle.plan.name}
      </PageTitle>

      <ol className="space-y-2">
        {bundle.weeks.map((w) => {
          const isOpen = expanded === w.weekIndex;
          const sessions = bundle.sessions.filter((s) => s.weekIndex === w.weekIndex);
          return (
            <li key={w.id}>
              <Card className={w.weekIndex === current ? "border-accent" : ""}>
                <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(isOpen ? -1 : w.weekIndex)} aria-expanded={isOpen}>
                  <span>
                    <span className="font-semibold">Тиждень {w.weekIndex + 1}</span>
                    <span className="ml-2 text-sm text-muted">{formatHuman(w.startDate)}</span>
                  </span>
                  <Badge tone={w.phase === "deload" ? "ok" : w.phase === "competition" ? "accent" : "neutral"}>{PHASE_LABELS[w.phase]}</Badge>
                </button>
                {isOpen && (
                  <div className="mt-3 space-y-3">
                    {sessions.map((s) => (
                      <Link key={s.id} href={`/log/${s.id}`} className="block rounded-xl bg-surface-2 p-3">
                        <div className="mb-1 flex justify-between text-sm">
                          <span className="font-medium">{formatHuman(s.date)}</span>
                          {done.has(s.id) && <span className="text-ok">✓</span>}
                        </div>
                        {bundle.exercises
                          .filter((e) => e.sessionId === s.id)
                          .map((e) => (
                            <div key={e.id} className="flex justify-between gap-2 text-sm">
                              <span>{LIFT_LABELS[e.lift]}</span>
                              <span className="font-mono text-muted">{describePlanned(e)}</span>
                            </div>
                          ))}
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ol>

      {revisions.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Зміни плану</h2>
          <ul className="space-y-2">
            {revisions.map((r) => (
              <li key={r.id}>
                <Card className="text-sm">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-muted">
                      Ревізія {r.revision} · {new Date(r.createdAt).toLocaleDateString("uk-UA")} · {r.changes.length} вправ
                    </span>
                    {r.revertedAt ? <Badge>Відкочено</Badge> : null}
                  </div>
                  <p className="mb-2">{r.reason}</p>
                  {!r.revertedAt && (
                    <Button variant="secondary" onClick={() => revert(r.id)}>
                      Відкотити
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
