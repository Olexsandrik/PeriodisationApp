"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/AuthProvider";
import { AvatarPicker } from "@/components/Avatar";
import { ImportLocalCard } from "@/components/ImportLocalCard";
import {
  AthleteFields,
  CompetitionFields,
  EMPTY_PROFILE,
  EquipmentFields,
  GoalsFields,
  HealthFields,
  MaxesFields,
  ProgramFields,
  validateMaxes,
  type FieldsProps,
  type ProfileDraft,
} from "@/components/profile/fields";
import { Button, ErrorNote, Loading, ProgressBar } from "@/components/ui";
import { getRepositories } from "@/data";
import { hasLocalData } from "@/data/importLocal";
import type { Profile } from "@/domain/entities";
import { generateAndSavePlan } from "@/lib/app";
import { useAsync } from "@/lib/useAsync";

interface Step {
  title: string;
  sub: string;
  optional?: boolean;
  validate?: (f: ProfileDraft) => string | null;
  render: (p: FieldsProps) => ReactNode;
}

const STEPS: Step[] = [
  {
    title: "Давай знайомитись 👋",
    sub: "Ім'я та фото — щоб застосунок був твоїм. Вага потрібна тренеру для контексту.",
    render: (p) => (
      <div className="space-y-5">
        <AvatarPicker url={p.form.avatarUrl} name={p.form.name} onChange={(url) => p.set("avatarUrl", url)} />
        <AthleteFields {...p} />
      </div>
    ),
  },
  {
    title: "До чого готуємось?",
    sub: "План рахується назад від дати змагань: пік сили припаде саме на них.",
    optional: true,
    render: (p) => <CompetitionFields {...p} />,
  },
  {
    title: "Твої максимуми",
    sub: "Поточний 1RM або чесна оцінка. Від них рахуються всі ваги в плані.",
    validate: validateMaxes,
    render: (p) => <MaxesFields {...p} />,
  },
  {
    title: "Цілі на змагання",
    sub: "Скільки хочеш підняти. Тренер порівнюватиме прогрес із цілями.",
    optional: true,
    render: (p) => <GoalsFields {...p} />,
  },
  {
    title: "Як тренуємось?",
    sub: "Тип періодизації і кількість тренувань на тиждень. Змінити можна в налаштуваннях.",
    render: (p) => <ProgramFields {...p} />,
  },
  {
    title: "Здоров'я та екіпірування",
    sub: "Травми й нотатки про техніку допомагають тренеру не радити зайвого.",
    optional: true,
    render: (p) => (
      <div className="space-y-5">
        <HealthFields {...p} />
        <EquipmentFields {...p} />
      </div>
    ),
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { data, loading } = useAsync(async () => {
    const repos = getRepositories();
    const [profile, plan] = await Promise.all([repos.profile.get(), repos.plans.getActive()]);
    if (plan) router.replace("/today");
    const canImport = !profile && (await hasLocalData().catch(() => false));
    return { profile, hasPlan: Boolean(plan), canImport };
  });
  if (loading || !data || data.hasPlan) return <Loading />;
  return (
    <>
      {data.canImport && <ImportLocalCard onDone={() => router.replace("/today")} />}
      <Wizard initial={data.profile ?? EMPTY_PROFILE} />
    </>
  );
}

const DRAFT_KEY = "onboardingDraft";

/** Чернетка опитування на випадок оновлення сторінки (лише на цьому пристрої, до кінця сесії браузера). */
function readDraft(userId: string | undefined): { form: ProfileDraft; step: number } | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    const d = raw ? (JSON.parse(raw) as { userId: string; form: ProfileDraft; step: number }) : null;
    return d && d.userId === userId ? { form: d.form, step: Math.min(d.step, STEPS.length - 1) } : null;
  } catch {
    return null;
  }
}

function Wizard({ initial }: { initial: ProfileDraft }) {
  const router = useRouter();
  const { user } = useAuth();
  const [draft] = useState(() => readDraft(user?.id));
  const [form, setForm] = useState<ProfileDraft>(draft?.form ?? initial);
  const [step, setStep] = useState(draft?.step ?? 0);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ userId: user?.id, form, step }));
    } catch {
      /* приватний режим — без чернетки */
    }
  }, [form, step, user?.id]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set: FieldsProps["set"] = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const current = STEPS[step];
  const last = step === STEPS.length - 1;

  async function next() {
    const err = current.validate?.(form) ?? null;
    if (err) return setError(err);
    setError(null);
    if (!last) {
      setStep(step + 1);
      window.scrollTo({ top: 0 });
      return;
    }
    const maxErr = validateMaxes(form);
    if (maxErr) {
      setStep(2);
      return setError(maxErr);
    }
    setBusy(true);
    try {
      const profile = await getRepositories().profile.save(form);
      await generateAndSavePlan(profile);
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {}
      router.replace("/today");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col pt-2">
      <div className="mb-6 flex items-center gap-3">
        <button
          type="button"
          className="min-h-10 min-w-10 rounded-xl text-xl text-muted disabled:opacity-0"
          disabled={step === 0 || busy}
          onClick={() => {
            setError(null);
            setStep(step - 1);
          }}
          aria-label="Назад"
        >
          ←
        </button>
        <div className="flex-1 text-accent">
          <ProgressBar value={((step + 1) / STEPS.length) * 100} />
        </div>
        <span className="tabular w-10 text-right text-sm font-semibold text-muted">
          {step + 1}/{STEPS.length}
        </span>
      </div>

      <header className="mb-6 px-1">
        <h1 className="font-display text-[32px] leading-none font-bold tracking-wide uppercase">{current.title}</h1>
        <p className="mt-2 text-[15px] text-muted">{current.sub}</p>
      </header>

      <div className="flex-1">{current.render({ form, set })}</div>

      <div className="sticky bottom-0 mt-8 space-y-2 bg-gradient-to-t from-[var(--bg)] from-70% pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button className="w-full" disabled={busy} onClick={next}>
          {busy ? "Складаю план…" : last ? "Створити мій план 🚀" : "Далі"}
        </Button>
        {current.optional && !last && (
          <Button variant="ghost" className="w-full" disabled={busy} onClick={() => setStep(step + 1)}>
            Пропустити
          </Button>
        )}
      </div>
    </div>
  );
}
