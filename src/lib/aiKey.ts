"use client";

/**
 * Власний ключ Claude API користувача. Зберігається ЛИШЕ на цьому пристрої (localStorage),
 * надсилається на наш сервер у заголовку конкретного запиту до тренера і там не зберігається.
 */
const STORAGE_KEY = "anthropicApiKey";
export const AI_KEY_HEADER = "x-anthropic-key";

export function looksLikeAnthropicKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,200}$/.test(key.trim());
}

export function getAiKey(): string | null {
  try {
    const k = localStorage.getItem(STORAGE_KEY);
    return k && looksLikeAnthropicKey(k) ? k : null;
  } catch {
    return null;
  }
}

export function setAiKey(key: string | null) {
  try {
    if (key) localStorage.setItem(STORAGE_KEY, key.trim());
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* приватний режим: ключ діятиме до перезавантаження */
  }
}

/** Показує ключ так, щоб його можна було впізнати, але не прочитати. */
export function maskKey(key: string): string {
  return `${key.slice(0, 10)}…${key.slice(-4)}`;
}
