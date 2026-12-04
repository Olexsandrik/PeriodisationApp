"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, ErrorNote, Loading, PageTitle } from "@/components/ui";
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
      <Card>
        <Link className="font-semibold text-accent" href="/settings">
          Спочатку згенеруйте план →
        </Link>
      </Card>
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
      <PageTitle sub="Тренер бачить профіль, аналітику, щоденник за 3 тижні і свої попередні поради. План змінюєте тільки ви.">
        AI-тренер
      </PageTitle>

      <Button className="mb-2 w-full" disabled={busy} onClick={reviewWeek}>
        {busy ? "Тренер аналізує тиждень…" : "Розбір тижня"}
      </Button>
      <p className="mb-6 text-xs text-muted">Розбір окремого тренування — кнопка на екрані завершеного тренування.</p>
      {runError && (
        <div className="mb-4">
          <ErrorNote>{runError}</ErrorNote>
        </div>
      )}

      <h2 className="mb-2 font-semibold">Історія розборів</h2>
      {data.reviews.length === 0 ? (
        <p className="text-sm text-muted">Ще немає розборів.</p>
      ) : (
        <ul className="space-y-2">
          {data.reviews.map((r) => {
            const pending = r.decisions.filter((d) => d.status === "pending").length;
            return (
              <li key={r.id}>
                <Link href={`/coach/${r.id}`} className="block rounded-2xl border border-border bg-surface p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">{new Date(r.createdAt).toLocaleDateString("uk-UA")}</span>
                    <Badge>{r.kind === "week" ? `Тиждень ${r.weekIndex + 1}` : "Тренування"}</Badge>
                    {r.response.safetyFlag && <Badge tone="danger">Увага</Badge>}
                    {pending > 0 && <Badge tone="accent">{pending} без рішення</Badge>}
                  </div>
                  <p className="line-clamp-2 text-sm">{r.response.summary}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
