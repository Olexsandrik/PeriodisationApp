"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconChevron, IconCoach } from "@/components/icons";
import { Badge, EmptyState, ErrorNote, Loading, PageTitle, SectionTitle } from "@/components/ui";
import { getRepositories } from "@/data";
import { loadPlanState, runCoachReview } from "@/lib/app";
import { useAsync } from "@/lib/useAsync";

export default function CoachPage() {
  const router = useRouter();
  const { data, loading, error } = useAsync(async () => {
    const state = await loadPlanState();
    const reviews = state.bundle ? await getRepositories().coach.list(state.bundle.plan.id) : [];
    return { state, reviews };
  });
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  if (loading) return <Loading />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  if (!data.state.bundle) {
    return (
      <EmptyState title="Спочатку потрібен план">
        <Link className="mt-3 inline-block font-semibold text-accent" href="/onboarding">
          Згенерувати план →
        </Link>
      </EmptyState>
    );
  }

  async function reviewWeek() {
    setBusy(true);
    setRunError(null);
    try {
      const review = await runCoachReview("week", null);
      router.push(`/coach/${review.id}`);
    } catch (e) {
      setRunError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <>
      <PageTitle eyebrow="AI-тренер" sub="Бачить профіль, аналітику, щоденник за 3 тижні і свої попередні поради. План змінюєте тільки ви.">
        Розбір тренувань
      </PageTitle>

      <section className="hero mb-2 rounded-2xl p-5 shadow-card">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15">
            <IconCoach />
          </span>
          <div>
            <p className="font-display text-lg font-semibold tracking-wide uppercase">Як пройшов тиждень?</p>
            <p className="text-sm opacity-80">Тренер порівняє план і факт, RPE та нотатки</p>
          </div>
        </div>
        <button
          disabled={busy}
          onClick={reviewWeek}
          className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-white text-[15px] font-bold text-black transition active:scale-[0.97] disabled:opacity-60"
        >
          {busy ? "Тренер аналізує тиждень…" : "Розбір тижня"}
        </button>
      </section>
      <p className="mb-2 px-1 text-xs text-muted">Розбір окремого тренування — кнопка на екрані завершеного тренування.</p>
      {runError && (
        <div className="mb-4">
          <ErrorNote>{runError}</ErrorNote>
        </div>
      )}

      <SectionTitle>Історія розборів</SectionTitle>
      {data.reviews.length === 0 ? (
        <EmptyState title="Ще немає розборів">Після першого тижня тренувань натисніть «Розбір тижня».</EmptyState>
      ) : (
        <ul className="space-y-2.5">
          {data.reviews.map((r) => {
            const pending = r.decisions.filter((d) => d.status === "pending").length;
            return (
              <li key={r.id}>
                <Link href={`/coach/${r.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
                  <span className="flex-1">
                    <span className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{r.kind === "week" ? `Тиждень ${r.weekIndex + 1}` : "Тренування"}</Badge>
                      {r.response.safetyFlag && <Badge tone="danger">Увага</Badge>}
                      {pending > 0 && <Badge tone="warn">{pending} без рішення</Badge>}
                      <span className="text-xs text-muted">{new Date(r.createdAt).toLocaleDateString("uk-UA")}</span>
                    </span>
                    <span className="line-clamp-2 text-sm">{r.response.summary}</span>
                  </span>
                  <IconChevron className="shrink-0 text-muted" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
