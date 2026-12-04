"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Input, PageTitle } from "@/components/ui";
import { getSupabase } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/supabase/errors";

/** Новий пароль після переходу з листа відновлення (сесію вже встановив /auth/confirm). */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Пароль має містити щонайменше 8 символів.");
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    router.replace("/today");
  }

  return (
    <div className="pt-4">
      <PageTitle sub="Придумайте новий пароль для входу.">Новий пароль</PageTitle>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Новий пароль" hint="Щонайменше 8 символів">
            <Input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Зберігаю…" : "Зберегти пароль"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
