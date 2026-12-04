import { AI_CONFIG } from "@/config/ai";
import { ReviewRequestSchema } from "@/coach/context";
import { consumeQuota, readJson, requireUser } from "@/coach/server/access";
import { describeApiError, getAnthropic } from "@/coach/server/anthropic";
import { CoachOutputError, CoachRefusalError, runReview } from "@/coach/server/review";

export const maxDuration = 120;

/** Розбір тижня / тренування. Викликається лише вручну з кнопки в застосунку. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const body = await readJson(request, AI_CONFIG.maxRequestBytes);
  if (!body.ok) return body.response;

  const parsed = ReviewRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: "Некоректні дані для розбору.", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }

  const denied = await consumeQuota(auth.supabase, "review");
  if (denied) return denied;

  try {
    const result = await runReview(getAnthropic(), parsed.data.context);
    return Response.json(result);
  } catch (err) {
    if (err instanceof CoachRefusalError) return Response.json({ error: err.message }, { status: 422 });
    if (err instanceof CoachOutputError) return Response.json({ error: err.message }, { status: 502 });
    const { status, message } = describeApiError(err);
    console.error("coach review failed", err);
    return Response.json({ error: message }, { status });
  }
}
