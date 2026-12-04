import { z } from "zod";

/**
 * Схема відповіді AI-тренера. Zod — джерело правди для валідації;
 * JSON Schema для tool (`COACH_TOOL_INPUT_SCHEMA`) повторює її вручну, бо strict tool use
 * підтримує лише підмножину JSON Schema (без maxItems тощо). Відповідність перевіряє тест.
 */

export const RECOMMENDATION_TYPES = ["load", "volume", "technique", "recovery", "deload"] as const;
export const CHANGE_KINDS = ["percent", "kg", "sets", "reps", "none"] as const;
export const RECOMMENDATION_LIFTS = ["squat", "bench", "deadlift", "all"] as const;

export const ChangeSchema = z
  .object({
    description: z.string().min(1),
    kind: z.enum(CHANGE_KINDS),
    value: z.number(),
  })
  .strict();

export const RecommendationSchema = z
  .object({
    lift: z.enum(RECOMMENDATION_LIFTS),
    type: z.enum(RECOMMENDATION_TYPES),
    change: ChangeSchema,
    appliesFrom: z.number().int().min(1),
    reason: z.string().min(1),
  })
  .strict()
  .superRefine((rec, ctx) => {
    const k = rec.change.kind;
    const allowed: Record<(typeof RECOMMENDATION_TYPES)[number], readonly string[]> = {
      load: ["percent", "kg"],
      volume: ["sets", "reps"],
      deload: ["percent"],
      technique: ["none"],
      recovery: ["none"],
    };
    if (!allowed[rec.type].includes(k)) {
      ctx.addIssue({
        code: "custom",
        path: ["change", "kind"],
        message: `Для type="${rec.type}" kind має бути одним з: ${allowed[rec.type].join(", ")}`,
      });
    }
    if (rec.type === "deload" && rec.change.value > 0) {
      ctx.addIssue({ code: "custom", path: ["change", "value"], message: "Розвантаження не може підвищувати навантаження" });
    }
  });

export const CoachResponseSchema = z
  .object({
    summary: z.string().min(1),
    positives: z.array(z.string()),
    concerns: z.array(z.string()),
    recommendations: z.array(RecommendationSchema).max(3),
    questions: z.array(z.string()),
    safetyFlag: z.boolean(),
  })
  .strict();

export type CoachResponse = z.infer<typeof CoachResponseSchema>;
export type Recommendation = z.infer<typeof RecommendationSchema>;

export const COACH_TOOL_NAME = "submit_review";

export const COACH_TOOL_INPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "positives", "concerns", "recommendations", "questions", "safetyFlag"],
  properties: {
    summary: { type: "string", description: "Короткий підсумок: що відбувається з атлетом зараз." },
    positives: { type: "array", items: { type: "string" }, description: "Що реально добре — тільки те, що видно в даних." },
    concerns: { type: "array", items: { type: "string" }, description: "Що турбує, з посиланням на дані." },
    recommendations: {
      type: "array",
      description:
        "Не більше 3 пріоритетних рекомендацій. load → kind percent|kg; volume → sets|reps; deload → percent (від'ємне); technique/recovery → none (value 0).",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["lift", "type", "change", "appliesFrom", "reason"],
        properties: {
          lift: { type: "string", enum: [...RECOMMENDATION_LIFTS] },
          type: { type: "string", enum: [...RECOMMENDATION_TYPES] },
          change: {
            type: "object",
            additionalProperties: false,
            required: ["description", "kind", "value"],
            properties: {
              description: { type: "string", description: "Що змінити, людською мовою (кг, %, підходи/повтори)." },
              kind: { type: "string", enum: [...CHANGE_KINDS] },
              value: {
                type: "number",
                description: "Числове значення зміни: % (напр. -5), кг (напр. 2.5), підходи чи повтори (напр. -1). Для none — 0.",
              },
            },
          },
          appliesFrom: { type: "integer", description: "Номер тижня плану (1-based), з якого діє зміна." },
          reason: { type: "string", description: "Чому — з посиланням на конкретні дані." },
        },
      },
    },
    questions: { type: "array", items: { type: "string" }, description: "Уточнювальні питання до атлета, якщо даних замало." },
    safetyFlag: { type: "boolean", description: "true, якщо є біль, підозра на травму або повторюваний біль." },
  },
} as const;

export const COACH_TOOL_DESCRIPTION =
  "Подати розбір тренувань атлета. Це єдиний спосіб відповісти: виклич цей інструмент рівно один раз із повним розбором.";
