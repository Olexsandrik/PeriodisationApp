"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { IconCoach, IconPlan, IconToday } from "@/components/icons";
import { Button, Card, ErrorNote, Field, Input, SuccessNote } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/supabase/errors";

type Mode = "signin" | "signup" | "forgot" | "sent";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  );
}

function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => {
    const code = params.get("error");
    return code ? authErrorMessage({ code }) : null;
  });
  const [info, setInfo] = useState<string | null>(() =>
    params.get("confirmed") ? "Пошту підтверджено ✅ Тепер увійдіть із паролем." : null,
  );
  const [needsConfirm, setNeedsConfirm] = useState(false);

  const origin = typeof window === "undefined" ? "" : window.location.origin;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const sb = getSupabase();
    run(async () => {
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) {
          setNeedsConfirm(error.code === "email_not_confirmed");
          return setError(authErrorMessage(error));
        }
        // "/" сам вирішує: є план → «Сьогодні», немає → заповнення профілю.
        router.replace("/");
        router.refresh();
      } else if (mode === "signup") {
        if (password.length < 8) return setError("Пароль має містити щонайменше 8 символів.");
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${origin}/auth/confirm` },
        });
        if (error) return setError(authErrorMessage(error));
        // Supabase не каже прямо, що email зайнятий: у такому разі identities порожній.
        if (data.user && data.user.identities?.length === 0) {
          return setError(authErrorMessage({ code: "user_already_exists" }));
        }
        setMode("sent");
      } else if (mode === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm?next=/auth/reset` });
        if (error) return setError(authErrorMessage(error));
        setInfo("Якщо такий акаунт існує, ми надіслали лист із посиланням для нового пароля.");
      }
    });
  };

  const resend = () =>
    run(async () => {
      const { error } = await getSupabase().auth.resend({ type: "signup", email, options: { emailRedirectTo: `${origin}/auth/confirm` } });
      if (error) return setError(authErrorMessage(error));
      setInfo("Лист надіслано ще раз. Перевірте також «Спам».");
    });

  return (
    <div className="pt-4">
      <header className="mb-6 px-1">
        <Image src="/icon.svg" alt="" width={56} height={56} className="mb-4 rounded-2xl shadow-card" priority />
        <h1 className="font-display text-[40px] leading-none font-bold tracking-wide uppercase">Тріада</h1>
        <p className="mt-2 text-xs font-semibold tracking-[0.2em] text-accent uppercase">Присід · Жим · Тяга</p>
        <p className="mt-2 text-[15px] text-muted">План з пауерліфтингу до змагань, щоденник тренувань і AI-тренер, який читає твої RPE та нотатки.</p>
      </header>

      <ul className="mb-6 grid grid-cols-3 gap-2 text-center text-xs font-semibold">
        {[
          { Icon: IconPlan, t: "План до змагань" },
          { Icon: IconToday, t: "Щоденник і RPE" },
          { Icon: IconCoach, t: "AI-тренер" },
        ].map(({ Icon, t }) => (
          <li key={t} className="flex flex-col items-center gap-2 rounded-2xl bg-surface p-3 shadow-card">
            <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Icon width={20} height={20} />
            </span>
            {t}
          </li>
        ))}
      </ul>

      <Card>
        {mode === "sent" ? (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">Перевірте пошту 📬</h2>
            <p className="text-[15px] text-muted">
              Ми надіслали лист на <span className="font-semibold text-text">{email}</span>. Відкрийте його і натисніть «Підтвердити пошту» —
              після цього ви одразу потрапите в застосунок.
            </p>
            {info && <SuccessNote>{info}</SuccessNote>}
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button variant="secondary" className="w-full" disabled={busy} onClick={resend}>
              Надіслати лист ще раз
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setMode("signin")}>
              Повернутися до входу
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {mode !== "forgot" ? (
              <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1">
                {(
                  [
                    ["signin", "Вхід"],
                    ["signup", "Реєстрація"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => {
                      setMode(m);
                      setError(null);
                      setInfo(null);
                    }}
                    className={`min-h-10 rounded-xl text-sm font-semibold transition ${mode === m ? "bg-surface text-text shadow-card" : "text-muted"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <h2 className="text-xl font-bold">Відновлення пароля</h2>
            )}

            <Field label="Email">
              <Input type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value.trim())} />
            </Field>
            {mode !== "forgot" && (
              <Field label="Пароль" hint={mode === "signup" ? "Щонайменше 8 символів" : undefined}>
                <Input
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  minLength={mode === "signup" ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            )}

            {error && <ErrorNote>{error}</ErrorNote>}
            {info && <SuccessNote>{info}</SuccessNote>}

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Зачекайте…" : mode === "signin" ? "Увійти" : mode === "signup" ? "Створити акаунт" : "Надіслати посилання"}
            </Button>

            {needsConfirm && mode === "signin" && (
              <Button type="button" variant="secondary" className="w-full" disabled={busy} onClick={resend}>
                Надіслати лист підтвердження ще раз
              </Button>
            )}

            {mode === "signin" && (
              <button type="button" className="w-full text-sm font-semibold text-accent" onClick={() => setMode("forgot")}>
                Забули пароль?
              </button>
            )}
            {mode === "forgot" && (
              <button type="button" className="w-full text-sm font-semibold text-accent" onClick={() => setMode("signin")}>
                Назад до входу
              </button>
            )}
          </form>
        )}
      </Card>
    </div>
  );
}
