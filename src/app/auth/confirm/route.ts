import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

const ALLOWED_NEXT = ["/today", "/auth/reset", "/settings"];

/**
 * Посилання з листа (підтвердження пошти, відновлення пароля):
 * /auth/confirm?token_hash=…&type=email|recovery&next=/today
 * Працює на будь-якому пристрої, бо не залежить від стану браузера, де була реєстрація.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextParam = searchParams.get("next") ?? "/today";
  const next = ALLOWED_NEXT.includes(nextParam) ? nextParam : "/today";

  if (tokenHash && type) {
    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, request.url));
    const to = new URL("/login", request.url);
    to.searchParams.set("error", error.code ?? "otp_expired");
    return NextResponse.redirect(to);
  }
  const to = new URL("/login", request.url);
  to.searchParams.set("error", "otp_expired");
  return NextResponse.redirect(to);
}
