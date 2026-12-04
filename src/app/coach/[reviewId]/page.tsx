"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { streamChat } from "@/coach/client";
import type { Recommendation } from "@/coach/schema";
import { Badge, Button, Card, ErrorNote, Loading, PageTitle, Textarea } from "@/components/ui";
import { getRepositories, type PlanBundle } from "@/data";
import { LIFT_LABELS, type CoachChatMessage, type CoachReview, type RecommendationStatus } from "@/domain/entities";
import type { AdjustResult } from "@/generator/adjust";
import { applyReviewRecommendation, decideRecommendation, previewRecommendation } from "@/lib/app";
import { formatHuman } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

const TYPE_LABELS: Record<Recommendation["type"], string> = {
  load: "Навантаження",
  volume: "Обсяг",
  technique: "Техніка",
  recovery: "Відновлення",
  deload: "Розвантаження",
};

const STATUS_LABELS: Record<RecommendationStatus, { label: string; tone: "ok" | "neutral" | "accent" | "warn" }> = {
  pending: { label: "Очікує рішення", tone: "accent" },
  applied: { label: "Застосовано", tone: "ok" },
  rejected: { label: "Відхилено", tone: "neutral" },
  acknowledged: { label: "Прийнято", tone: "ok" },
};

async function load(reviewId: string) {
  const repos = getRepositories();
  const review = await repos.coach.get(reviewId);
  if (!review) throw new Error("Розбір не знайдено.");
  const [bundle, messages] = await Promise.all([repos.plans.getBundle(review.planId), repos.coach.listMessages(reviewId)]);
  return { review, bundle, messages };
}

export default function ReviewPage() {
  const { reviewId } = useParams<{ reviewId: string }>();
  const { data, loading, error, reload } = useAsync(() => load(reviewId), [reviewId]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  const { review, bundle } = data;
  const r = review.response;

  return (
    <>
      {r.safetyFlag && (
        <div role="alert" className="mb-4 rounded-2xl border-2 border-danger bg-danger-bg p-4 text-danger">
          <p className="font-bold">⚠ Увага: можлива проблема зі здоров&apos;ям</p>
          <p className="mt-1 text-sm">
            Тренер побачив ознаки болю або травми. Приберіть болючий рух і зверніться до лікаря або фізіотерапевта.
          </p>
        </div>
      )}

      <PageTitle sub={`${new Date(review.createdAt).toLocaleString("uk-UA")} · ${review.model}`}>
        {review.kind === "week" ? `Розбір тижня ${review.weekIndex + 1}` : "Розбір тренування"}
      </PageTitle>

      <div className="space-y-4">
        <Card>
          <p>{r.summary}</p>
        </Card>

        {r.positives.length > 0 && <ListCard title="Що добре" items={r.positives} />}
        {r.concerns.length > 0 && <ListCard title="Що турбує" items={r.concerns} />}

        {r.recommendations.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-semibold">Рекомендації</h2>
            {r.recommendations.map((rec, i) => (
              <RecommendationCard key={i} review={review} index={i} rec={rec} bundle={bundle} onChange={reload} />
            ))}
          </section>
        )}

        {r.questions.length > 0 && <ListCard title="Питання від тренера" items={r.questions} />}

        <Chat review={review} initial={data.messages} />
      </div>
    </>
  );
}

function ListCard({ title, items }: { title: string; items: string[] }) {
  return (
    <Card>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </Card>
  );
}

function RecommendationCard({
  review,
  index,
  rec,
  bundle,
  onChange,
}: {
  review: CoachReview;
  index: number;
  rec: Recommendation;
  bundle: PlanBundle | null;
  onChange: () => void;
}) {
  const decision = review.decisions[index] ?? { status: "pending" as const, note: "" };
  const changesPlan = rec.type === "load" || rec.type === "volume" || rec.type === "deload";
  const [preview, setPreview] = useState<AdjustResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const st = STATUS_LABELS[decision.status];

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      onChange();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge>{rec.lift === "all" ? "Усі вправи" : LIFT_LABELS[rec.lift]}</Badge>
        <Badge>{TYPE_LABELS[rec.type]}</Badge>
        <Badge>з тижня {rec.appliesFrom}</Badge>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>
      <p className="font-semibold">{rec.change.description}</p>
      <p className="mt-1 text-sm text-muted">{rec.reason}</p>
      {decision.note && <p className="mt-2 text-xs text-warn">{decision.note}</p>}

      {decision.status === "pending" && (
        <div className="mt-3 space-y-2">
          {preview && <PreviewDiff result={preview} bundle={bundle} />}
          {err && <ErrorNote>{err}</ErrorNote>}
          <div className="grid grid-cols-2 gap-2">
            {changesPlan ? (
              preview?.ok ? (
                <Button disabled={busy} onClick={() => run(() => applyReviewRecommendation(review, index))}>
                  Підтвердити
                </Button>
              ) : (
                <Button disabled={busy || preview?.ok === false} onClick={() => run(async () => setPreview(await previewRecommendation(rec)))}>
                  Застосувати
                </Button>
              )
            ) : (
              <Button disabled={busy} onClick={() => run(() => decideRecommendation(review, index, "acknowledged"))}>
                Прийнято
              </Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => run(() => decideRecommendation(review, index, "rejected"))}>
              Відхилити
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function PreviewDiff({ result, bundle }: { result: AdjustResult; bundle: PlanBundle | null }) {
  if (!result.ok) return <ErrorNote>{result.reason}</ErrorNote>;
  const exById = new Map(bundle?.exercises.map((e) => [e.id, e]));
  const sessionById = new Map(bundle?.sessions.map((s) => [s.id, s]));
  const dateOf = (exerciseId: string) => sessionById.get(exById.get(exerciseId)?.sessionId ?? "")?.date ?? "";
  const shown = [...result.changes].sort((a, b) => dateOf(a.exerciseId).localeCompare(dateOf(b.exerciseId))).slice(0, 6);
  return (
    <div className="rounded-xl bg-surface-2 p-3 text-sm">
      <p className="mb-2 font-medium">
        Зміниться {result.changes.length} вправ, починаючи з тижня {result.fromWeek}:
      </p>
      <ul className="space-y-1 font-mono text-xs">
        {shown.map((c) => {
          const ex = exById.get(c.exerciseId);
          const s = ex ? sessionById.get(ex.sessionId) : undefined;
          return (
            <li key={c.exerciseId}>
              {s ? formatHuman(s.date) : ""} {ex ? LIFT_LABELS[ex.lift] : ""}: {c.before.sets}×{c.before.reps} @ {c.before.weightKg} → {c.after.sets}×
              {c.after.reps} @ {c.after.weightKg} кг
            </li>
          );
        })}
        {result.changes.length > shown.length && <li>…і ще {result.changes.length - shown.length}</li>}
      </ul>
      {result.warnings.map((w, i) => (
        <p key={i} className="mt-2 text-xs text-warn">
          {w}
        </p>
      ))}
    </div>
  );
}

function Chat({ review, initial }: { review: CoachReview; initial: CoachChatMessage[] }) {
  const [messages, setMessages] = useState(initial.map((m) => ({ role: m.role, content: m.content })));
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    const text = input.trim();
    if (!text || streaming !== null) return;
    const repos = getRepositories();
    const history = [...messages, { role: "user" as const, content: text }];
    setMessages(history);
    setInput("");
    setErr(null);
    setStreaming("");
    try {
      await repos.coach.addMessage({ reviewId: review.id, role: "user", content: text });
      const answer = await streamChat({ context: review.context, review: review.response, messages: history.slice(-40) }, (chunk) =>
        setStreaming((s) => (s ?? "") + chunk),
      );
      await repos.coach.addMessage({ reviewId: review.id, role: "assistant", content: answer });
      setMessages([...history, { role: "assistant", content: answer }]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      // Повідомлення атлета лишається в історії; чат має закінчуватися питанням, тож повтор надішле його знову.
    } finally {
      setStreaming(null);
    }
  }

  return (
    <Card>
      <h2 className="mb-3 font-semibold">Уточнити в тренера</h2>
      <div className="mb-3 space-y-2">
        {messages.map((m, i) => (
          <p key={i} className={`whitespace-pre-wrap rounded-xl p-3 text-sm ${m.role === "user" ? "ml-8 bg-surface-2" : "mr-4 border border-border"}`}>
            {m.content}
          </p>
        ))}
        {streaming !== null && (
          <p className="mr-4 whitespace-pre-wrap rounded-xl border border-border p-3 text-sm">{streaming || "…"}</p>
        )}
      </div>
      {err && (
        <div className="mb-2">
          <ErrorNote>{err}</ErrorNote>
        </div>
      )}
      <Textarea placeholder="Наприклад: чому зменшити вагу саме в присіді?" value={input} maxLength={4000} onChange={(e) => setInput(e.target.value)} />
      <Button className="mt-2 w-full" disabled={!input.trim() || streaming !== null} onClick={send}>
        {streaming !== null ? "Тренер відповідає…" : "Надіслати"}
      </Button>
    </Card>
  );
}
