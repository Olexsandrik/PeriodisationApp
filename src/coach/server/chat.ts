import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { ChatRequest } from "../context";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;

export function chatIntro(req: ChatRequest): string {
  return [
    "Контекст атлета (JSON), на основі якого ти зробив розбір:",
    "```json",
    JSON.stringify(req.context),
    "```",
    "Твій розбір:",
    "```json",
    JSON.stringify(req.review),
    "```",
    "Далі атлет ставить уточнювальні питання. Відповідай звичайним текстом, коротко, українською, спираючись лише на ці дані.",
    "План ти не змінюєш: якщо потрібна зміна — опиши її, атлет застосує її сам через картки рекомендацій.",
  ].join("\n");
}

/** Перше повідомлення атлета об'єднується з контекстом (кешується), далі — історія чату. */
export function buildChatMessages(req: ChatRequest): BetaMessageParam[] {
  const [first, ...rest] = req.messages;
  return [
    {
      role: "user",
      content: [
        { type: "text", text: chatIntro(req), cache_control: { type: "ephemeral" } },
        { type: "text", text: first.content },
      ],
    },
    ...rest.map((m) => ({ role: m.role, content: m.content }) as BetaMessageParam),
  ];
}
