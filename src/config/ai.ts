/** Налаштування AI-тренера. Модель можна перевизначити змінною середовища COACH_MODEL. */
export const AI_CONFIG = {
  model: process.env.COACH_MODEL ?? "claude-sonnet-5-5",
  /** Глибина міркувань: low | medium | high | xhigh | max. */
  effort: "high" as const,
  reviewMaxTokens: 16_000,
  chatMaxTokens: 8_000,
  /** Обмеження вхідних даних від клієнта. */
  maxRequestBytes: 300_000,
  maxChatMessages: 40,
  maxChatMessageChars: 4_000,
};
