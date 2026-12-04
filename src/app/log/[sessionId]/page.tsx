"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { describePlanned } from "@/coach/buildContext";
import { IconCheck, IconCoach, IconPlus, IconX } from "@/components/icons";
import { Button, Card, ErrorNote, Input, LiftName, Loading, PageTitle, ProgressBar, SuccessNote, Textarea } from "@/components/ui";
import { getRepositories } from "@/data";
import type { PlannedExercise, WorkoutStatus } from "@/domain/entities";
import { runCoachReview } from "@/lib/app";
import { formatHuman, nowIso } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

interface Row {
  done: boolean;
  weightKg: string;
  reps: string;
  rpe: string;
  note: string;
}

const toNum = (s: string) => Number(s.replace(",", "."));

async function loadSession(sessionId: string) {
  const repos = getRepositories();
  const session = await repos.plans.getSession(sessionId);
  if (!session) throw new Error("Тренування не знайдено.");
  const bundle = await repos.plans.getBundle(session.planId);
  const exercises = bundle!.exercises.filter((e) => e.sessionId === sessionId);
  const log = await repos.logs.getBySession(sessionId);
  const sets = log ? await repos.logs.listSets([log.id]) : [];
  return { session, exercises, log, sets };
}

type SessionData = Awaited<ReturnType<typeof loadSession>>;

export default function LogPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { data, loading, error, reload } = useAsync(() => loadSession(sessionId), [sessionId]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  // Після збереження дані перезавантажуються (статус, id запису), а введене у формі лишається.
  return <LogForm key={sessionId} data={data} onSaved={reload} />;
}

function initialRows(data: SessionData): Record<string, Row[]> {
  const init: Record<string, Row[]> = {};
  for (const ex of data.exercises) {
    const logged = data.sets.filter((s) => s.plannedExerciseId === ex.id);
    // Записані підходи + решта запланованих (ще не виконаних).
    init[ex.id] = [
      ...logged.map((s) => ({ done: true, weightKg: String(s.weightKg), reps: String(s.reps), rpe: s.rpe == null ? "" : String(s.rpe), note: s.note })),
      ...Array.from({ length: Math.max(0, ex.sets - logged.length) }, () => ({
        done: false,
        weightKg: String(ex.weightKg),
        reps: String(ex.reps),
        rpe: "",
        note: "",
      })),
    ];
  }
  return init;
}

function LogForm({ data, onSaved }: { data: SessionData; onSaved: () => void }) {
  const router = useRouter();
  const [rows, setRows] = useState<Record<string, Row[]>>(() => initialRows(data));
  const [notes, setNotes] = useState(data.log?.notes ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { session, exercises, log } = data;

  const update = (exId: string, i: number, patch: Partial<Row>) =>
    setRows((r) => ({ ...r, [exId]: r[exId].map((row, k) => (k === i ? { ...row, ...patch } : row)) }));
  const addSet = (ex: PlannedExercise) =>
    setRows((r) => {
      const last = r[ex.id].at(-1);
      return { ...r, [ex.id]: [...r[ex.id], { done: false, weightKg: last?.weightKg ?? String(ex.weightKg), reps: last?.reps ?? String(ex.reps), rpe: "", note: "" }] };
    });
  const removeSet = (exId: string, i: number) => setRows((r) => ({ ...r, [exId]: r[exId].filter((_, k) => k !== i) }));

  async function save(status: WorkoutStatus) {
    // Підхід зберігається лише з галочкою. Щоб завершене тренування не зберіглося порожнім, питаємо.
    const filled = (r: Row) => toNum(r.weightKg) > 0 && toNum(r.reps) > 0;
    const allRows = exercises.flatMap((ex) => rows[ex.id] ?? []);
    let markAll = false;
    if (status === "completed" && !allRows.some((r) => r.done && filled(r))) {
      if (allRows.some(filled)) {
        markAll = window.confirm("Не відмічено жодного підходу. Позначити всі заповнені підходи як виконані?");
        if (!markAll) return;
      } else if (!window.confirm("Завершити тренування без жодного підходу?")) {
        return;
      }
    }
    setBusy(status);
    setActionError(null);
    setMessage(null);
    try {
      const repos = getRepositories();
      const saved = await repos.logs.save({
        id: log?.id,
        planId: session.planId,
        sessionId: session.id,
        date: session.date,
        status,
        notes,
        completedAt: status === "completed" ? (log?.completedAt ?? nowIso()) : null,
      });
      const sets = exercises.flatMap((ex) =>
        (rows[ex.id] ?? [])
          .filter((r) => (r.done || markAll) && filled(r))
          .map((r, i) => ({
            logId: saved.id,
            plannedExerciseId: ex.id,
            lift: ex.lift,
            setIndex: i,
            weightKg: toNum(r.weightKg),
            reps: Math.round(toNum(r.reps)),
            rpe: r.rpe.trim() === "" ? null : Math.min(10, Math.max(1, toNum(r.rpe))),
            note: r.note,
          })),
      );
      await repos.logs.replaceSets(saved.id, status === "skipped" ? [] : sets);
      if (markAll) {
        setRows((r) => Object.fromEntries(Object.entries(r).map(([id, list]) => [id, list.map((row) => (filled(row) ? { ...row, done: true } : row))])));
      }
      setMessage(status === "completed" ? "Тренування завершено." : status === "skipped" ? "Позначено як пропущене." : "Збережено.");
      onSaved();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function review() {
    setBusy("review");
    setActionError(null);
    try {
      const r = await runCoachReview("session", session.id);
      router.push(`/coach/${r.id}`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  }

  const totalSets = exercises.reduce((n, ex) => n + (rows[ex.id]?.length ?? 0), 0);
  const doneSets = exercises.reduce((n, ex) => n + (rows[ex.id]?.filter((r) => r.done).length ?? 0), 0);
  const [phase, title] = session.title.includes(" · ") ? session.title.split(" · ") : [null, session.title];

  return (
    <>
      <PageTitle eyebrow={phase ?? undefined} sub={formatHuman(session.date)}>
        {title}
      </PageTitle>

      <div className="sticky top-2 z-10 mb-4 rounded-2xl border border-border bg-surface/90 px-4 py-3 shadow-card backdrop-blur">
        <div className="mb-1.5 flex justify-between text-sm font-semibold">
          <span>Виконано підходів</span>
          <span className="tabular text-accent">
            {doneSets} / {totalSets}
          </span>
        </div>
        <div className="text-accent">
          <ProgressBar value={totalSets ? (doneSets / totalSets) * 100 : 0} />
        </div>
      </div>

      <div className="space-y-4">
        {exercises.map((ex) => (
          <Card key={ex.id}>
            <div className="mb-4 flex items-start justify-between gap-2">
              <LiftName lift={ex.lift} className="text-lg font-bold" />
              <span className="tabular rounded-xl bg-surface-2 px-2.5 py-1 text-right text-xs font-semibold text-muted">
                план: {describePlanned(ex)}
              </span>
            </div>
            <div className="mb-2 grid grid-cols-[2.75rem_1fr_1fr_1fr_1.75rem] gap-2 px-0.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
              <span className="text-center">#</span>
              <span className="text-center">кг</span>
              <span className="text-center">повт.</span>
              <span className="text-center">RPE</span>
              <span />
            </div>
            <div className="space-y-2">
              {(rows[ex.id] ?? []).map((row, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="grid grid-cols-[2.75rem_1fr_1fr_1fr_1.75rem] items-center gap-2">
                    <button
                      role="checkbox"
                      aria-checked={row.done}
                      aria-label={`Підхід ${i + 1} виконано`}
                      onClick={() => update(ex.id, i, { done: !row.done })}
                      className={`tabular flex size-11 items-center justify-center rounded-2xl text-sm font-bold transition active:scale-90 ${
                        row.done ? "bg-ok text-bg" : "bg-surface-2 text-muted"
                      }`}
                    >
                      {row.done ? <IconCheck width={20} height={20} strokeWidth={3} /> : i + 1}
                    </button>
                    <Input className="tabular px-2 text-center font-semibold" inputMode="decimal" aria-label="Вага" value={row.weightKg} onChange={(e) => update(ex.id, i, { weightKg: e.target.value })} />
                    <Input className="tabular px-2 text-center font-semibold" inputMode="numeric" aria-label="Повтори" value={row.reps} onChange={(e) => update(ex.id, i, { reps: e.target.value })} />
                    <Input className="tabular px-2 text-center font-semibold" inputMode="decimal" aria-label="RPE" placeholder={String(ex.targetRpe)} value={row.rpe} onChange={(e) => update(ex.id, i, { rpe: e.target.value })} />
                    <button className="flex justify-center text-muted" aria-label="Видалити підхід" onClick={() => removeSet(ex.id, i)}>
                      <IconX width={18} height={18} />
                    </button>
                  </div>
                  {row.done && (
                    <Input
                      className="py-2 text-sm"
                      placeholder="Нотатка: техніка, відчуття…"
                      value={row.note}
                      onChange={(e) => update(ex.id, i, { note: e.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>
            <Button variant="ghost" className="mt-2 w-full" onClick={() => addSet(ex)}>
              <IconPlus width={18} height={18} /> Додати підхід
            </Button>
          </Card>
        ))}

        <Card>
          <h2 className="mb-1 font-bold">Як пройшло?</h2>
          <p className="mb-3 text-sm text-muted">Самопочуття, сон, біль, техніка — тренер це читає.</p>
          <Textarea placeholder="Наприклад: присід важкий, коліно ок, спав 6 годин" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Card>

        {actionError && <ErrorNote>{actionError}</ErrorNote>}
        {message && <SuccessNote>{message}</SuccessNote>}

        <div className="flex flex-col gap-2">
          <Button disabled={busy !== null} onClick={() => save("completed")}>
            {busy === "completed" ? "Зберігаю…" : "Завершити тренування"}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" disabled={busy !== null} onClick={() => save("in_progress")}>
              Зберегти
            </Button>
            <Button variant="secondary" disabled={busy !== null} onClick={() => save("skipped")}>
              Пропустити
            </Button>
          </div>
          {log?.status === "completed" && (
            <Button variant="secondary" disabled={busy !== null} onClick={review}>
              <IconCoach width={18} height={18} />
              {busy === "review" ? "Тренер аналізує…" : "Розбір тренування"}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
