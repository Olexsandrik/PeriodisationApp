"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { describePlanned } from "@/coach/buildContext";
import { Button, Card, ErrorNote, Input, Loading, PageTitle, Textarea } from "@/components/ui";
import { getRepositories } from "@/data";
import { LIFT_LABELS, type PlannedExercise, type WorkoutStatus } from "@/domain/entities";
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
          .filter((r) => r.done && toNum(r.weightKg) > 0 && toNum(r.reps) > 0)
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

  return (
    <>
      <PageTitle sub={formatHuman(session.date)}>{session.title}</PageTitle>
      <div className="space-y-4">
        {exercises.map((ex) => (
          <Card key={ex.id}>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">{LIFT_LABELS[ex.lift]}</h2>
              <span className="font-mono text-sm text-muted">{describePlanned(ex)}</span>
            </div>
            <div className="mb-1 grid grid-cols-[2rem_1fr_1fr_1fr_2rem] gap-2 text-xs text-muted">
              <span>✓</span>
              <span>кг</span>
              <span>повт.</span>
              <span>RPE</span>
              <span />
            </div>
            <div className="space-y-2">
              {(rows[ex.id] ?? []).map((row, i) => (
                <div key={i} className="space-y-1">
                  <div className="grid grid-cols-[2rem_1fr_1fr_1fr_2rem] items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={`Підхід ${i + 1} виконано`}
                      className="size-6 accent-[var(--accent)]"
                      checked={row.done}
                      onChange={(e) => update(ex.id, i, { done: e.target.checked })}
                    />
                    <Input inputMode="decimal" aria-label="Вага" value={row.weightKg} onChange={(e) => update(ex.id, i, { weightKg: e.target.value })} />
                    <Input inputMode="numeric" aria-label="Повтори" value={row.reps} onChange={(e) => update(ex.id, i, { reps: e.target.value })} />
                    <Input inputMode="decimal" aria-label="RPE" placeholder={String(ex.targetRpe)} value={row.rpe} onChange={(e) => update(ex.id, i, { rpe: e.target.value })} />
                    <button className="text-muted" aria-label="Видалити підхід" onClick={() => removeSet(ex.id, i)}>
                      ×
                    </button>
                  </div>
                  {row.done && (
                    <Input
                      className="py-1.5 text-sm"
                      placeholder="Нотатка до підходу (техніка, відчуття)"
                      value={row.note}
                      onChange={(e) => update(ex.id, i, { note: e.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>
            <Button variant="ghost" className="mt-2" onClick={() => addSet(ex)}>
              + підхід
            </Button>
          </Card>
        ))}

        <Card>
          <h2 className="mb-2 font-semibold">Нотатки до тренування</h2>
          <Textarea
            placeholder="Самопочуття, сон, біль, техніка — тренер це читає."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Card>

        {actionError && <ErrorNote>{actionError}</ErrorNote>}
        {message && <p className="text-sm text-ok">{message}</p>}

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
              {busy === "review" ? "Тренер аналізує…" : "Розбір тренування"}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
