import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { AI_CONFIG } from "@/config/ai";
import type { CoachContext } from "../context";
import {
  COACH_TOOL_DESCRIPTION,
  COACH_TOOL_INPUT_SCHEMA,
  COACH_TOOL_NAME,
  CoachResponseSchema,
  type CoachResponse,
} from "../schema";
import { getSystemPrompt } from "./anthropic";

type BetaParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;

export class CoachOutputError extends Error {}
export class CoachRefusalError extends Error {}

export interface ReviewResult {
  response: CoachResponse;
  model: string;
}

export function reviewUserMessage(context: CoachContext): string {
  const what =
    context.request.kind === "week"
      ? "Розбір тижня."
      : `Розбір тренування ${context.request.sessionDate ?? ""} (${context.request.sessionTitle ?? ""}).`;
  return [
    what,
    "Дані атлета (JSON):",
    "```json",
    JSON.stringify(context),
    "```",
    `Відповідай лише викликом інструмента ${COACH_TOOL_NAME} — рівно один раз, з повним розбором.`,
  ].join("\n");
}

/** Спільні параметри запиту до Claude (модель, міркування, системний промпт, fallback при відмові). */
export function baseParams() {
  return {
    model: AI_CONFIG.model,
    thinking: { type: "adaptive" as const },
    output_config: { effort: AI_CONFIG.effort },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default" as const,
    system: [{ type: "text" as const, text: getSystemPrompt(), cache_control: { type: "ephemeral" as const } }],
  };
}

/**
 * Розбір тренувань. Відповідь — через tool use (strict), далі валідація Zod.
 * У claude-sonnet-5-5 примусовий tool_choice (any/tool) не підтримується, тому tool_choice = auto
 * + явна інструкція; якщо модель не викликала інструмент або дані не пройшли валідацію — один повтор.
 */
export async function runReview(client: Anthropic, context: CoachContext): Promise<ReviewResult> {
  const messages: BetaMessageParam[] = [{ role: "user", content: reviewUserMessage(context) }];
  const tool: Anthropic.Beta.Messages.BetaTool = {
    name: COACH_TOOL_NAME,
    description: COACH_TOOL_DESCRIPTION,
    input_schema: COACH_TOOL_INPUT_SCHEMA as unknown as Anthropic.Beta.Messages.BetaTool.InputSchema,
    strict: true,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await client.beta.messages.create({
      ...baseParams(),
      max_tokens: AI_CONFIG.reviewMaxTokens,
      tools: [tool],
      tool_choice: { type: "auto" },
      messages,
    } as BetaParams);

    if (res.stop_reason === "refusal") {
      throw new CoachRefusalError("Тренер відмовився відповідати на цей запит.");
    }
    if (res.stop_reason === "max_tokens") {
      throw new CoachOutputError("Відповідь тренера обірвалася (ліміт токенів).");
    }

    const toolUse = res.content.find((b) => b.type === "tool_use" && b.name === COACH_TOOL_NAME);
    if (toolUse && toolUse.type === "tool_use") {
      const parsed = CoachResponseSchema.safeParse(toolUse.input);
      if (parsed.success) return { response: parsed.data, model: res.model };
      if (attempt === 1) break;
      messages.push({ role: "assistant", content: res.content as unknown as Anthropic.Beta.Messages.BetaMessageContentParam });
      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: toolUse.id,
            is_error: true,
            content: `Дані не пройшли валідацію: ${parsed.error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ")}. Виправ і виклич ${COACH_TOOL_NAME} ще раз.`,
          },
        ],
      });
      continue;
    }

    if (attempt === 1) break;
    messages.push({ role: "assistant", content: res.content as unknown as Anthropic.Beta.Messages.BetaMessageContentParam });
    messages.push({
      role: "user",
      content: `Ти не викликав інструмент ${COACH_TOOL_NAME}. Подай розбір саме через нього.`,
    });
  }

  throw new CoachOutputError("Тренер повернув відповідь у неправильному форматі. Спробуйте ще раз.");
}
