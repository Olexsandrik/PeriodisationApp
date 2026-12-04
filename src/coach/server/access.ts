import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export const ACCESS_HEADER = "x-coach-code";

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * Захист route-ів тренера кодом доступу, поки немає авторизації.
 * Повертає Response з помилкою або null, якщо доступ дозволено.
 */
export function checkAccess(request: Request): Response | null {
  const expected = process.env.COACH_ACCESS_CODE;
  if (!expected) {
    return Response.json({ error: "Сервер не налаштований: відсутній COACH_ACCESS_CODE." }, { status: 500 });
  }
  const provided = request.headers.get(ACCESS_HEADER) ?? "";
  if (!provided || !timingSafeEqual(digest(provided), digest(expected))) {
    return Response.json({ error: "Невірний код доступу." }, { status: 401 });
  }
  return null;
}

/** Читає тіло запиту з обмеженням розміру. */
export async function readJson(request: Request, maxBytes: number): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) {
    return { ok: false, response: Response.json({ error: "Запит завеликий." }, { status: 413 }) };
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return { ok: false, response: Response.json({ error: "Запит завеликий." }, { status: 413 }) };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, response: Response.json({ error: "Некоректний JSON." }, { status: 400 }) };
  }
}
