"use client";

import type { CoachContext } from "./context";
import type { CoachResponse } from "./schema";

const STORAGE_KEY = "coachAccessCode";

export function getAccessCode(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setAccessCode(code: string) {
  try {
    if (code) localStorage.setItem(STORAGE_KEY, code);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* приватний режим — код доведеться вводити знову */
  }
}

export class CoachRequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function post(path: string, body: unknown): Promise<Response> {
  const code = getAccessCode();
  if (!code) throw new CoachRequestError("Введіть код доступу тренера в профілі.", 401);
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-coach-code": code },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new CoachRequestError(data.error ?? `Помилка ${res.status}`, res.status);
  }
  return res;
}

export async function verifyAccessCode(code: string): Promise<boolean> {
  const res = await fetch("/api/coach/verify", { method: "POST", headers: { "x-coach-code": code } });
  return res.ok;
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
