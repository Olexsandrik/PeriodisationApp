"use client";

import { AI_KEY_HEADER, getAiKey } from "@/lib/aiKey";
import type { CoachContext } from "./context";
import type { CoachResponse } from "./schema";

export class CoachRequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function post(path: string, body: unknown): Promise<Response> {
  // Сесія Supabase їде в cookies автоматично (той самий домен); власний ключ — у заголовку.
  const headers: Record<string, string> = { "content-type": "application/json" };
  const key = getAiKey();
  if (key) headers[AI_KEY_HEADER] = key;
  const res = await fetch(path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new CoachRequestError(data.error ?? `Помилка ${res.status}`, res.status);
  }
  return res;
}

export async function requestReview(context: CoachContext): Promise<{ response: CoachResponse; model: string }> {
  const res = await post("/api/coach/review", { context });
  return res.json();
}

/** Чат: повертає текст відповіді по частинах через onText. */
export async function streamChat(
  payload: { context: unknown; review: CoachResponse; messages: { role: "user" | "assistant"; content: string }[] },
  onText: (chunk: string) => void,
): Promise<string> {
  const res = await post("/api/coach/chat", payload);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    full += chunk;
    onText(chunk);
  }
  return full;
}

export interface CoachStatus {
  sharedKey: boolean;
  remaining: { reviews: number; chats: number };
  limits: { reviews: number; chats: number };
}

export async function fetchCoachStatus(): Promise<CoachStatus> {
  const res = await fetch("/api/coach/status");
  if (!res.ok) throw new CoachRequestError("Не вдалося отримати статус тренера.", res.status);
  return res.json();
}

/** Перевіряє ключ запитом до Claude API без витрати токенів. */
export async function verifyAiKey(key: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch("/api/coach/key", { method: "POST", headers: { [AI_KEY_HEADER]: key.trim() } });
  if (res.ok) return { ok: true };
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: false, error: data.error ?? `Помилка ${res.status}` };
}
