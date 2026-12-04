import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;
let systemPrompt: string | null = null;

/**
 * Клієнт Claude API. Без аргументу — спільний ключ сервера (ANTHROPIC_API_KEY, не потрапляє в браузер).
 * З аргументом — власний ключ користувача лише для цього запиту (не кешується й не зберігається).
 */
export function getAnthropic(userKey?: string): Anthropic {
  if (userKey) return new Anthropic({ apiKey: userKey, maxRetries: 1 });
  client ??= new Anthropic();
  return client;
}

export const hasSharedKey = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Системний промпт тренера з prompts/coach-system.md. */
export function getSystemPrompt(): string {
  systemPrompt ??= readFileSync(path.join(process.cwd(), "prompts", "coach-system.md"), "utf8");
  return systemPrompt;
}

/** Повідомлення про помилку API для користувача (без деталей ключа). */
export function describeApiError(err: unknown, ownKey = false): { status: number; message: string } {
  if (err instanceof Anthropic.AuthenticationError) {
    return ownKey
      ? { status: 401, message: "Ваш ключ Claude API недійсний або відкликаний — перевірте його в Налаштуваннях." }
      : { status: 502, message: "Сервер не зміг автентифікуватися в Claude API — перевірте ANTHROPIC_API_KEY." };
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { status: 403, message: "Ключ Claude API не має доступу до цієї моделі." };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { status: 429, message: "Перевищено ліміт запитів до Claude API. Спробуйте за хвилину." };
  }
  if (err instanceof Anthropic.BadRequestError) {
    return { status: 502, message: `Claude API відхилив запит: ${err.message}` };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { status: 503, message: "Немає зв'язку з Claude API. Спробуйте пізніше." };
  }
  if (err instanceof Anthropic.APIError) {
    return { status: 502, message: `Помилка Claude API (${err.status ?? "?"}). Спробуйте пізніше.` };
  }
  return { status: 500, message: "Внутрішня помилка сервера." };
}
