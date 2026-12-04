"use client";

import { useEffect, useState } from "react";
import { fetchCoachStatus, verifyAiKey, type CoachStatus } from "@/coach/client";
import { getAiKey, looksLikeAnthropicKey, maskKey, setAiKey } from "@/lib/aiKey";
import { Button, Card, ErrorNote, Field, Input, SuccessNote } from "./ui";

/**
 * Власний ключ Claude API. Зберігається лише на цьому пристрої; з ним тренер працює без денного ліміту
 * (за кредити власника ключа). Без нього — спільний ключ застосунку з лімітом, якщо він налаштований.
 */
export function AiKeyCard() {
  const [saved, setSaved] = useState<string | null>(getAiKey);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [status, setStatus] = useState<CoachStatus | null>(null);

  useEffect(() => {
    fetchCoachStatus().then(setStatus, () => setStatus(null));
  }, []);

  async function save() {
    const key = input.trim();
    setError(null);
    setOk(null);
    if (!looksLikeAnthropicKey(key)) return setError("Ключ має починатися з sk-ant-… Скопіюйте його повністю з console.anthropic.com.");
    setBusy(true);
    const res = await verifyAiKey(key).catch(() => ({ ok: false, error: "Немає зв'язку з сервером." }));
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Ключ не пройшов перевірку.");
    setAiKey(key);
    setSaved(key);
    setInput("");
    setOk("Ключ перевірено й збережено на цьому пристрої.");
  }

  function remove() {
    if (!confirm("Видалити ключ з цього пристрою?")) return;
    setAiKey(null);
    setSaved(null);
    setOk("Ключ видалено.");
  }

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">AI-тренер</h2>

      {saved ? (
        <div className="rounded-2xl bg-ok-soft p-4 text-sm">
          <p className="font-semibold text-ok">Використовується ваш ключ</p>
          <p className="tabular mt-0.5 text-muted">{maskKey(saved)} · без денного ліміту</p>
        </div>
      ) : status?.sharedKey ? (
        <div className="rounded-2xl bg-surface-2 p-4 text-sm">
          <p className="font-semibold">Спільний ключ застосунку</p>
          <p className="mt-0.5 text-muted">
            Сьогодні лишилось: {status.remaining.reviews} з {status.limits.reviews} розборів, {status.remaining.chats} з {status.limits.chats} повідомлень.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-warn-soft p-4 text-sm text-warn">
          Тренер запрацює після того, як ви додасте свій ключ Claude API.
        </div>
      )}

      <Field
        label={saved ? "Замінити ключ" : "Ваш ключ Claude API"}
        hint="Створіть ключ на console.anthropic.com → API Keys. Він зберігається лише на цьому пристрої й передається тренеру тільки під час запиту — у базу не потрапляє."
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </Field>
      {error && <ErrorNote>{error}</ErrorNote>}
      {ok && <SuccessNote>{ok}</SuccessNote>}
      <div className="grid grid-cols-1 gap-2">
        <Button disabled={busy || !input.trim()} onClick={save}>
          {busy ? "Перевіряю ключ…" : "Перевірити й зберегти"}
        </Button>
        {saved && (
          <Button variant="secondary" disabled={busy} onClick={remove}>
            Видалити ключ
          </Button>
        )}
      </div>
    </Card>
  );
}
