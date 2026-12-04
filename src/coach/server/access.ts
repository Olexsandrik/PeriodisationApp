import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";

export type CoachCallKind = "review" | "chat";

const LIMIT_MESSAGES: Record<CoachCallKind, string> = {
  review: "Ліміт розборів на сьогодні вичерпано (3 на день). Спробуйте завтра.",
  chat: "Ліміт повідомлень тренеру на сьогодні вичерпано (30 на день). Спробуйте завтра.",
};

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

/**
 * Крок 1: лише для користувача з активною сесією Supabase.
 * Повертає клієнт від імені користувача або Response 401.
 */
export async function requireUser(): Promise<{ supabase: ServerSupabase } | { response: Response }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { response: Response.json({ error: "Увійдіть в акаунт, щоб користуватися тренером." }, { status: 401 }) };
  }
  return { supabase };
}

/**
 * Крок 2 (після валідації запиту): списує один виклик із денного ліміту.
 * Ліміт рахується атомарно в базі (consume_coach_quota), тож його не обійти з браузера.
 * Повертає Response з помилкою або null, якщо виклик дозволено.
 */
export async function consumeQuota(supabase: ServerSupabase, kind: CoachCallKind): Promise<Response | null> {
  const quota = await supabase.rpc("consume_coach_quota", { kind });
  if (quota.error) {
    console.error("coach quota failed", quota.error);
    return Response.json({ error: "Не вдалося перевірити ліміт. Спробуйте пізніше." }, { status: 500 });
  }
  const q = quota.data as { allowed: boolean; remaining: number; limit: number };
  if (!q.allowed) return Response.json({ error: LIMIT_MESSAGES[kind] }, { status: 429 });
  return null;
}

/** Читає тіло запиту з обмеженням розміру. */
export async function readJson(request: Request, maxBytes: number): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) {
    return { ok: false, response: Response.json({ error: "Запит завеликий." }, { status: 413 }) };
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return { ok: false, response: Response.json({ error: "Запит завеликий." }, { status: 413 }) };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, response: Response.json({ error: "Некоректний JSON." }, { status: 400 }) };
  }
}

export const AI_KEY_HEADER = "x-anthropic-key";

/**
 * Власний ключ користувача із заголовка запиту (або null). Формат перевіряється, щоб не пересилати сміття;
 * ключ ніде не зберігається і не логується.
 */
export function userApiKey(request: Request): { key: string | null } | { response: Response } {
  const raw = request.headers.get(AI_KEY_HEADER)?.trim();
  if (!raw) return { key: null };
  if (!/^sk-ant-[A-Za-z0-9_-]{20,200}$/.test(raw)) {
    return { response: Response.json({ error: "Ключ Claude API має інший формат (очікується sk-ant-…)." }, { status: 400 }) };
  }
  return { key: raw };
}

export function noSharedKeyResponse() {
  return Response.json(
    { error: "Щоб користуватися тренером, додайте свій ключ Claude API в Налаштуваннях." },
    { status: 503 },
  );
}
