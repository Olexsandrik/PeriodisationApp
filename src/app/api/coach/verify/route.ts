import { checkAccess } from "@/coach/server/access";

/** Перевірка коду доступу без виклику Claude API. */
export async function POST(request: Request) {
  return checkAccess(request) ?? Response.json({ ok: true });
}
