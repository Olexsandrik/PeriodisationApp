"use client";

import { useState } from "react";
import { importLocalData } from "@/data/importLocal";
import { getSupabase } from "@/lib/supabase/client";
import { useAuth } from "./AuthProvider";
import { Button, Card, ErrorNote } from "./ui";

/** Дані, створені на цьому пристрої до появи акаунтів, можна перенести в акаунт. */
export function ImportLocalCard({ onDone }: { onDone: () => void }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run() {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await importLocalData(getSupabase(), user.id);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Card className="mb-5 space-y-3 border-accent">
      <h2 className="text-lg font-bold">На цьому пристрої вже є ваш план</h2>
      <p className="text-sm text-muted">Профіль, план і щоденник, створені до реєстрації. Перенести їх в акаунт замість опитування?</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button className="w-full" disabled={busy} onClick={run}>
        {busy ? "Переношу…" : "Перенести в акаунт"}
      </Button>
    </Card>
  );
}
