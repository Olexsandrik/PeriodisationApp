"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AiKeyCard } from "@/components/AiKeyCard";
import { useAuth } from "@/components/AuthProvider";
import { AvatarPicker } from "@/components/Avatar";
import {
  AthleteFields,
  CompetitionFields,
  EquipmentFields,
  GoalsFields,
  HealthFields,
  MaxesFields,
  ProgramFields,
  validateMaxes,
  type FieldsProps,
  type ProfileDraft,
} from "@/components/profile/fields";
import { ThemePicker } from "@/components/ThemePicker";
import { Button, Card, ErrorNote, Loading, PageTitle, SuccessNote } from "@/components/ui";
import { getRepositories } from "@/data";
import type { Profile } from "@/domain/entities";
import { generateAndSavePlan } from "@/lib/app";
import { useAsync } from "@/lib/useAsync";

export default function SettingsPage() {
  const router = useRouter();
  const { data, loading, error } = useAsync(async () => {
    const profile = await getRepositories().profile.get();
    if (!profile) router.replace("/onboarding");
    return profile;
  });
  if (loading || data === undefined) return error ? <ErrorNote>{error}</ErrorNote> : <Loading />;
  if (!data) return <Loading />;
  return <SettingsForm key={data.updatedAt} initial={data} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </Card>
  );
}

function SettingsForm({ initial }: { initial: ProfileDraft }) {
  const [form, setForm] = useState<ProfileDraft>(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set: FieldsProps["set"] = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setMessage(null);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const props = { form, set };

  async function save(regenerate: boolean) {
    const v = validateMaxes(form);
    if (v) return setError(v);
    if (regenerate && !confirm("Згенерувати новий план з цих даних? Поточний план стане неактивним (записи щоденника залишаться)."))
      return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const profile = await getRepositories().profile.save(form);
      if (regenerate) {
        const { warning } = await generateAndSavePlan(profile);
        setMessage(warning ? `Новий план згенеровано. ${warning}` : "Новий план згенеровано.");
      } else {
        setMessage("Зміни збережено.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** Фото зберігається одразу, не чіпаючи ще не збережені правки форми. */
  async function changeAvatar(avatarUrl: string | null) {
    setForm((f) => ({ ...f, avatarUrl }));
    const repos = getRepositories();
    const current = await repos.profile.get();
    if (current) {
      await repos.profile.save({ ...current, avatarUrl });
      setMessage(avatarUrl ? "Фото оновлено." : "Фото видалено.");
    }
  }

  return (
    <>
      <Link href="/profile" className="mb-3 inline-flex items-center gap-1 px-1 text-sm font-semibold text-accent">
        ← Профіль
      </Link>
      <PageTitle sub="Дані атлета, тема і AI-тренер.">Налаштування</PageTitle>

      <div className="space-y-4">
        <Section title="Тема">
          <ThemePicker />
        </Section>

        <Section title="Атлет">
          <AvatarPicker url={form.avatarUrl} name={form.name} onChange={changeAvatar} />
          <AthleteFields {...props} />
        </Section>
        <Section title="Змагання">
          <CompetitionFields {...props} />
        </Section>
        <Section title="Поточні максимуми (1RM)">
          <MaxesFields {...props} />
        </Section>
        <Section title="Цілі">
          <GoalsFields {...props} />
        </Section>
        <Section title="Програма">
          <ProgramFields {...props} />
        </Section>
        <Section title="Здоров'я та техніка">
          <HealthFields {...props} />
        </Section>
        <Section title="Екіпірування">
          <EquipmentFields {...props} />
        </Section>

        {error && <ErrorNote>{error}</ErrorNote>}
        {message && <SuccessNote>{message}</SuccessNote>}
        <div className="flex flex-col gap-2">
          <Button disabled={busy} onClick={() => save(false)}>
            {busy ? "Зберігаю…" : "Зберегти зміни"}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => save(true)}>
            Зберегти й перебудувати план
          </Button>
          <p className="px-1 text-xs text-muted">
            Максимуми, дата змагань і програма впливають на ваги в плані — щоб вони оновились, перебудуйте план.
          </p>
        </div>

        <AiKeyCard />
        <AccountCard />
      </div>
    </>
  );
}

function AccountCard() {
  const { user, signOut } = useAuth();
  return (
    <Section title="Акаунт">
      <p className="text-sm text-muted">
        Ви увійшли як <span className="font-semibold text-text">{user?.email}</span>
      </p>
      <Button variant="secondary" className="w-full" onClick={() => confirm("Вийти з акаунта?") && signOut()}>
        Вийти
      </Button>
    </Section>
  );
}
