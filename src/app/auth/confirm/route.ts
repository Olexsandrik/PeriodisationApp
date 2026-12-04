import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

const ALLOWED_NEXT = ["/today", "/auth/reset", "/settings"];

function toLogin(request: NextRequest, params: Record<string, string>) {
  const to = new URL("/login", request.url);
  for (const [k, v] of Object.entries(params)) to.searchParams.set(k, v);
  return NextResponse.redirect(to);
}

/**
 * Куди веде посилання з листа (підтвердження пошти, відновлення пароля). Підтримує обидва формати:
 * - власний шаблон: /auth/confirm?token_hash=…&type=email|recovery&next=… (працює на будь-якому пристрої;
 *   потребує власного SMTP — на безкоштовному тарифі зі стандартною поштою шаблони змінювати не можна);
 * - стандартний лист Supabase: Supabase сам підтверджує пошту і повертає сюди ?code=… (PKCE).
 *   Обмін коду на сесію вдається лише в тому браузері, де була реєстрація; якщо лист відкрили
 *   на іншому пристрої — пошта вже підтверджена, просимо просто увійти.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const nextParam = searchParams.get("next") ?? "/today";
  const next = ALLOWED_NEXT.includes(nextParam) ? nextParam : "/today";

  const errorCode = searchParams.get("error_code");
  if (errorCode) return toLogin(request, { error: errorCode });

  const supabase = await createServerSupabase();

  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    return toLogin(request, { error: error.code ?? "otp_expired" });
  }

  const code = searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    // Інший пристрій або браузер: для відновлення пароля треба той самий браузер.
    if (next === "/auth/reset") return toLogin(request, { error: "recovery_other_device" });
    return toLogin(request, { confirmed: "1" });
  }

  return toLogin(request, { error: "otp_expired" });
}
