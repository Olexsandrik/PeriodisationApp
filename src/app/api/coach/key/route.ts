import { AI_CONFIG } from "@/config/ai";
import { requireUser, userApiKey } from "@/coach/server/access";
import { describeApiError, getAnthropic } from "@/coach/server/anthropic";

/** Перевірка власного ключа Claude API: запит метаданих моделі, без витрати токенів. Ключ не зберігається. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const own = userApiKey(request);
  if ("response" in own) return own.response;
  if (!own.key) return Response.json({ error: "Вставте ключ Claude API." }, { status: 400 });
  try {
    await getAnthropic(own.key).models.retrieve(AI_CONFIG.model);
    return Response.json({ ok: true });
  } catch (err) {
    const { status, message } = describeApiError(err, true);
    const short = status === 401 ? "Ключ недійсний або відкликаний. Перевірте, що скопіювали його повністю." : message;
    return Response.json({ error: short }, { status });
  }
}
