"use client";

/**
 * Операції застосунку, що поєднують репозиторії, генератор, аналітику й тренера.
 * Екрани викликають лише ці функції та getRepositories().
 */
import { computeAnalytics, e1rmForLimits, type PlanAnalytics } from "@/analytics/compute";
import { buildCoachContext } from "@/coach/buildContext";
import { requestReview } from "@/coach/client";
import type { Recommendation } from "@/coach/schema";
import { getRepositories, type PlanBundle } from "@/data";
import type { CoachReview, LoggedSet, Profile, ReviewKind, WorkoutLog } from "@/domain/entities";
import { applyRecommendation, type AdjustResult } from "@/generator/adjust";
import { generatePlan } from "@/generator/generate";
import { nowIso, todayLocal } from "./dates";

export interface PlanState {
  profile: Profile | null;
  bundle: PlanBundle | null;
  logs: WorkoutLog[];
  sets: LoggedSet[];
  analytics: PlanAnalytics | null;
  today: string;
}

export async function loadPlanState(): Promise<PlanState> {
  const repos = getRepositories();
  const today = todayLocal();
  const [profile, active] = await Promise.all([repos.profile.get(), repos.plans.getActive()]);
  const bundle = active ? await repos.plans.getBundle(active.id) : null;
  if (!bundle) return { profile, bundle: null, logs: [], sets: [], analytics: null, today };
  const logs = await repos.logs.listByPlan(bundle.plan.id);
  const sets = await repos.logs.listSets(logs.map((l) => l.id));
  const analytics = computeAnalytics({ bundle, logs, sets, today });
  return { profile, bundle, logs, sets, analytics, today };
}

export async function generateAndSavePlan(profile: Profile): Promise<{ planId: string; warning: string | null }> {
  const gen = generatePlan({ profile, today: todayLocal() });
  const plan = await getRepositories().plans.saveGenerated(gen);
  return { planId: plan.id, warning: gen.warning };
}

/** Розбір тижня або тренування: рахує аналітику, будує контекст, викликає сервер і зберігає розбір. */
export async function runCoachReview(kind: ReviewKind, sessionId: string | null): Promise<CoachReview> {
  const repos = getRepositories();
  const state = await loadPlanState();
  if (!state.profile || !state.bundle || !state.analytics) throw new Error("Спочатку заповніть профіль і згенеруйте план.");
  const previousReviews = (await repos.coach.list(state.bundle.plan.id)).slice(0, 5);
  const context = buildCoachContext({
    kind,
    sessionId,
    today: state.today,
    profile: state.profile,
    bundle: state.bundle,
    logs: state.logs,
    sets: state.sets,
    analytics: state.analytics,
    previousReviews,
  });
  const { response, model } = await requestReview(context);
  return repos.coach.save({
    planId: state.bundle.plan.id,
    kind,
    weekIndex: (state.analytics.currentWeek ?? 1) - 1,
    sessionId,
    model,
    context,
    response,
    decisions: response.recommendations.map(() => ({ status: "pending", decidedAt: null, revisionId: null, note: "" })),
  });
}

/** Попередній перегляд застосування рекомендації (з перевіркою меж). */
export async function previewRecommendation(rec: Recommendation): Promise<AdjustResult> {
  const state = await loadPlanState();
  if (!state.bundle) return { ok: false, reason: "Немає активного плану." };
  const loggedExerciseIds = new Set(state.sets.map((s) => s.plannedExerciseId).filter((x): x is string => Boolean(x)));
  return applyRecommendation({
    bundle: state.bundle,
    recommendation: rec,
    e1rm: e1rmForLimits(state.analytics, state.bundle.plan.oneRepMaxKg),
    today: state.today,
    loggedExerciseIds,
  });
}

export async function applyReviewRecommendation(review: CoachReview, index: number): Promise<AdjustResult> {
  const repos = getRepositories();
  const rec = review.response.recommendations[index];
  const result = await previewRecommendation(rec);
  if (!result.ok) return result;
  const revision = await repos.plans.applyChanges(review.planId, result.changes, {
    reason: `${rec.change.description} — ${rec.reason}`,
    coachReviewId: review.id,
    recommendationIndex: index,
  });
  await repos.coach.setDecision(review.id, index, {
    status: "applied",
    decidedAt: nowIso(),
    revisionId: revision.id,
    note: result.warnings.join(" "),
  });
  return result;
}

export async function decideRecommendation(review: CoachReview, index: number, status: "rejected" | "acknowledged") {
  await getRepositories().coach.setDecision(review.id, index, { status, decidedAt: nowIso(), revisionId: null, note: "" });
}
