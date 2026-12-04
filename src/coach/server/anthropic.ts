import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;
let systemPrompt: string | null = null;

/** Клієнт Claude API. Ключ береться з ANTHROPIC_API_KEY і ніколи не потрапляє в клієнтський код. */
export function getAnthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

/** Системний промпт тренера з prompts/coach-system.md. */
export function getSystemPrompt(): string {
  systemPrompt ??= readFileSync(path.join(process.cwd(), "prompts", "coach-system.md"), "utf8");
  return systemPrompt;
}

/** Повідомлення про помилку API для користувача (без деталей ключа). */
export function describeApiError(err: unknown): { status: number; message: string } {
  if (err instanceof Anthropic.AuthenticationError) {
    return { status: 502, message: "Сервер не зміг автентифікуватися в Claude API — перевірте ANTHROPIC_API_KEY." };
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
