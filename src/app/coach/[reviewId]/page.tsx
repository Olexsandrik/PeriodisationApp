"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { streamChat } from "@/coach/client";
import type { Recommendation } from "@/coach/schema";
import { IconAlert, IconSend } from "@/components/icons";
import { Badge, Button, Card, ErrorNote, LiftName, Loading, PageTitle, Textarea } from "@/components/ui";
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
        <div role="alert" className="mb-5 flex gap-3 rounded-3xl border-2 border-danger bg-danger-soft p-4 text-danger">
          <IconAlert className="mt-0.5 shrink-0" />
          <div>
          <p className="font-bold">Увага: можлива проблема зі здоров&apos;ям</p>
          <p className="mt-1 text-sm">
            Тренер побачив ознаки болю або травми. Приберіть болючий рух і зверніться до лікаря або фізіотерапевта.
          </p>
          </div>
        </div>
      )}

      <PageTitle eyebrow="AI-тренер" sub={`${new Date(review.createdAt).toLocaleString("uk-UA")} · ${review.model}`}>
        {review.kind === "week" ? `Розбір тижня ${review.weekIndex + 1}` : "Розбір тренування"}
      </PageTitle>

      <div className="space-y-4">
        <section className="hero rounded-3xl p-5 shadow-card">
          <p className="mb-1 text-sm font-semibold opacity-80">Підсумок</p>
          <p className="text-[17px] leading-relaxed font-medium">{r.summary}</p>
        </section>

        {r.positives.length > 0 && <ListCard title="Що добре" items={r.positives} tone="ok" />}
        {r.concerns.length > 0 && <ListCard title="Що турбує" items={r.concerns} tone="warn" />}

        {r.recommendations.length > 0 && (
          <section className="space-y-3">
            <h2 className="mt-2 px-1 text-lg font-bold">Рекомендації</h2>
            {r.recommendations.map((rec, i) => (
              <RecommendationCard key={i} review={review} index={i} rec={rec} bundle={bundle} onChange={reload} />
            ))}
          </section>
        )}

        {r.questions.length > 0 && <ListCard title="Питання від тренера" items={r.questions} tone="accent" />}

        <Chat review={review} initial={data.messages} />
      </div>
    </>
  );
}

const DOT: Record<"ok" | "warn" | "accent", string> = { ok: "bg-ok", warn: "bg-warn", accent: "bg-accent" };

function ListCard({ title, items, tone }: { title: string; items: string[]; tone: "ok" | "warn" | "accent" }) {
  return (
    <Card>
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      <ul className="space-y-2.5 text-[15px]">
        {items.map((x, i) => (
          <li key={i} className="flex gap-3">
            <span className={`mt-2 size-2 shrink-0 rounded-full ${DOT[tone]}`} />
            <span>{x}</span>
          </li>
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
        {rec.lift === "all" ? <Badge>Усі вправи</Badge> : <Badge><LiftName lift={rec.lift} /></Badge>}
        <Badge>{TYPE_LABELS[rec.type]}</Badge>
        <Badge>з тижня {rec.appliesFrom}</Badge>
        <Badge tone={st.tone}>{st.label}</Badge>
      </div>
      <p className="text-lg font-bold">{rec.change.description}</p>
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
    <div className="rounded-2xl bg-surface-2 p-4 text-sm">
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
      <h2 className="mb-3 text-lg font-bold">Уточнити в тренера</h2>
      <div className="mb-3 space-y-2">
        {messages.map((m, i) => (
          <p key={i} className={`whitespace-pre-wrap rounded-3xl px-4 py-3 text-[15px] ${m.role === "user" ? "ml-10 rounded-br-lg bg-accent text-accent-text" : "mr-6 rounded-bl-lg bg-surface-2"}`}>
            {m.content}
          </p>
        ))}
        {streaming !== null && (
          <p className="mr-6 whitespace-pre-wrap rounded-3xl rounded-bl-lg bg-surface-2 px-4 py-3 text-[15px]">{streaming || "…"}</p>
        )}
      </div>
      {err && (
        <div className="mb-2">
          <ErrorNote>{err}</ErrorNote>
        </div>
      )}
      <Textarea placeholder="Наприклад: чому зменшити вагу саме в присіді?" value={input} maxLength={4000} onChange={(e) => setInput(e.target.value)} />
      <Button className="mt-2 w-full" disabled={!input.trim() || streaming !== null} onClick={send}>
        <IconSend width={18} height={18} />
        {streaming !== null ? "Тренер відповідає…" : "Надіслати"}
      </Button>
    </Card>
  );
}
