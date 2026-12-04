import { AI_CONFIG } from "@/config/ai";
import { ChatRequestSchema } from "@/coach/context";
import { consumeQuota, noSharedKeyResponse, readJson, requireUser, userApiKey } from "@/coach/server/access";
import { describeApiError, getAnthropic, hasSharedKey } from "@/coach/server/anthropic";
import { buildChatMessages } from "@/coach/server/chat";
import { baseParams } from "@/coach/server/review";

export const maxDuration = 120;

/** Уточнювальний чат після розбору — з тим самим контекстом. Відповідь стрімиться як текст. */
export async function POST(request: Request) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const body = await readJson(request, AI_CONFIG.maxRequestBytes);
  if (!body.ok) return body.response;

  const parsed = ChatRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: "Некоректні дані чату.", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }

  // Власний ключ користувача — без ліміту (витрачаються його кредити); інакше спільний ключ із денним лімітом.
  const own = userApiKey(request);
  if ("response" in own) return own.response;
  if (!own.key) {
    if (!hasSharedKey()) return noSharedKeyResponse();
    const denied = await consumeQuota(auth.supabase, "chat");
    if (denied) return denied;
  }

  const client = getAnthropic(own.key ?? undefined);
  const encoder = new TextEncoder();
  let stream;
  try {
    stream = client.beta.messages.stream({
      ...baseParams(),
      max_tokens: AI_CONFIG.chatMaxTokens,
      messages: buildChatMessages(parsed.data),
    });
  } catch (err) {
    const { status, message } = describeApiError(err, Boolean(own.key));
    return Response.json({ error: message }, { status });
  }

  const body$ = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(encoder.encode("\n\n[Тренер не може відповісти на це питання.]"));
        } else if (final.stop_reason === "max_tokens") {
          controller.enqueue(encoder.encode("\n\n[Відповідь обірвалася — задайте питання коротше.]"));
        }
      } catch (err) {
        console.error("coach chat failed", err);
        controller.enqueue(encoder.encode(`\n\n[Помилка: ${describeApiError(err, Boolean(own.key)).message}]`));
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(body$, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
