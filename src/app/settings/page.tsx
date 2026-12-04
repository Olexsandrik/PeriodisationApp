"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { getAccessCode, setAccessCode, verifyAccessCode } from "@/coach/client";
import { useAuth } from "@/components/AuthProvider";
import { AvatarPicker } from "@/components/Avatar";
import { ThemePicker } from "@/components/ThemePicker";
import { Button, Card, ErrorNote, Field, Input, LiftName, Loading, PageTitle, Select, SuccessNote, Textarea } from "@/components/ui";
import { getRepositories, type NewEntity } from "@/data";
import { hasLocalData, importLocalData } from "@/data/importLocal";
import {
  LIFT_LABELS,
  LIFTS,
  PERIODIZATION_LABELS,
  PERIODIZATION_TYPES,
  type Lift,
  type PeriodizationType,
  type Profile,
} from "@/domain/entities";
import { generateAndSavePlan } from "@/lib/app";
import { getSupabase } from "@/lib/supabase/client";
import { useAsync } from "@/lib/useAsync";

const EMPTY: NewEntity<Profile> = {
  name: "",
  bodyweightKg: null,
  weightClass: "",
  competitionName: "",
  competitionDate: null,
  oneRepMaxKg: { squat: 0, bench: 0, deadlift: 0 },
  goalKg: { squat: null, bench: null, deadlift: null },
  priorityLift: null,
  injuries: "",
  techniqueNotes: "",
  equipment: { belt: false, kneeSleeves: false, kneeWraps: false, wristWraps: false, other: "" },
  periodization: "block",
  daysPerWeek: 3,
  avatarUrl: null,
};

const num = (v: string): number | null => (v.trim() === "" ? null : Number(v.replace(",", ".")));

export default function SettingsPage() {
  const { data, loading, error, reload } = useAsync(async () => {
    const repos = getRepositories();
    const [profile, plan] = await Promise.all([repos.profile.get(), repos.plans.getActive()]);
    const canImport = !profile && !plan && (await hasLocalData().catch(() => false));
    return { profile, hasPlan: Boolean(plan), canImport };
  });
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorNote>{error}</ErrorNote>;
  return (
    <>
      {data.canImport && <ImportLocalCard onDone={reload} />}
      <SettingsForm key={data.profile?.updatedAt ?? "new"} initial={data.profile ?? EMPTY} firstRun={!data.hasPlan} />
    </>
  );
}

/** Дані, створені на цьому пристрої до появи акаунтів, можна перенести в акаунт. */
function ImportLocalCard({ onDone }: { onDone: () => void }) {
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
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="mb-4 space-y-3 border-accent">
      <h2 className="text-lg font-bold">На цьому пристрої є ваші дані</h2>
      <p className="text-sm text-muted">Профіль, план і щоденник, створені до входу. Перенести їх в акаунт?</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button className="w-full" disabled={busy} onClick={run}>
        {busy ? "Переношу…" : "Перенести в акаунт"}
      </Button>
    </Card>
  );
}

function AccountCard() {
  const { user, signOut } = useAuth();
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">Акаунт</h2>
      <p className="text-sm text-muted">
        Ви увійшли як <span className="font-semibold text-text">{user?.email}</span>
      </p>
      <Button variant="secondary" className="w-full" onClick={() => confirm("Вийти з акаунта?") && signOut()}>
        Вийти
      </Button>
    </Card>
  );
}

function SettingsForm({ initial, firstRun }: { initial: NewEntity<Profile>; firstRun: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState<NewEntity<Profile>>(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(getAccessCode);
  const [codeStatus, setCodeStatus] = useState<string | null>(null);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setLiftValue = (key: "oneRepMaxKg" | "goalKg", lift: Lift, v: string) =>
    setForm((f) => ({ ...f, [key]: { ...f[key], [lift]: key === "oneRepMaxKg" ? (num(v) ?? 0) : num(v) } }));

  function validate(): string | null {
    for (const lift of LIFTS) {
      if (!(form.oneRepMaxKg[lift] > 0)) return `Вкажіть поточний максимум: ${LIFT_LABELS[lift].toLowerCase()}.`;
    }
    return null;
  }

  async function save(regenerate: boolean) {
    const v = validate();
    if (v) return setError(v);
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const profile = await getRepositories().profile.save(form);
      if (regenerate) {
        const { warning } = await generateAndSavePlan(profile);
        if (firstRun) {
          router.push("/today");
          return;
        }
        setMessage(warning ? `План згенеровано. ${warning}` : "Новий план згенеровано.");
      } else {
        setMessage("Профіль збережено.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** Фото зберігається одразу, якщо профіль уже існує; інакше — разом із профілем. */
  async function changeAvatar(avatarUrl: string | null) {
    setForm((f) => ({ ...f, avatarUrl }));
    // Зберігаємо лише фото, не чіпаючи ще не збережені правки форми.
    const repos = getRepositories();
    const current = await repos.profile.get();
    if (current) {
      await repos.profile.save({ ...current, avatarUrl });
      setMessage(avatarUrl ? "Фото оновлено." : "Фото видалено.");
    }
  }

  async function checkCode() {
    setCodeStatus("Перевіряю…");
    const ok = await verifyAccessCode(code).catch(() => false);
    if (ok) setAccessCode(code);
    setCodeStatus(ok ? "Код прийнято і збережено на цьому пристрої." : "Код не підходить.");
  }

  return (
    <>
      <PageTitle sub={firstRun ? "Заповніть профіль — з нього згенерується план до змагань." : "Ці дані використовує генератор плану та AI-тренер."}>
        {firstRun ? "Вітаю! Почнемо з профілю" : "Профіль"}
      </PageTitle>

      <div className="space-y-4">
        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Тема</h2>
          <ThemePicker />
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Атлет</h2>
          <AvatarPicker url={form.avatarUrl} name={form.name} onChange={changeAvatar} />
          <Field label="Ім'я">
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Вага тіла, кг">
              <Input inputMode="decimal" value={form.bodyweightKg ?? ""} onChange={(e) => set("bodyweightKg", num(e.target.value))} />
            </Field>
            <Field label="Вагова категорія">
              <Input value={form.weightClass} placeholder="напр. 83" onChange={(e) => set("weightClass", e.target.value)} />
            </Field>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Змагання</h2>
          <Field label="Назва">
            <Input value={form.competitionName} onChange={(e) => set("competitionName", e.target.value)} />
          </Field>
          <Field label="Дата" hint="Без дати план будується на 12 тижнів.">
            <Input type="date" value={form.competitionDate ?? ""} onChange={(e) => set("competitionDate", e.target.value || null)} />
          </Field>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Максимуми та цілі, кг</h2>
          <div className="grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-2 text-xs text-muted">
            <span />
            <span>Зараз (1RM)</span>
            <span>Ціль</span>
          </div>
          {LIFTS.map((lift) => (
            <div key={lift} className="grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-2">
              <LiftName lift={lift} className="text-sm font-semibold" />
              <Input
                inputMode="decimal"
                aria-label={`${LIFT_LABELS[lift]}: поточний максимум`}
                value={form.oneRepMaxKg[lift] || ""}
                onChange={(e) => setLiftValue("oneRepMaxKg", lift, e.target.value)}
              />
              <Input
                inputMode="decimal"
                aria-label={`${LIFT_LABELS[lift]}: ціль`}
                value={form.goalKg[lift] ?? ""}
                onChange={(e) => setLiftValue("goalKg", lift, e.target.value)}
              />
            </div>
          ))}
          <Field label="Пріоритетна вправа">
            <Select value={form.priorityLift ?? ""} onChange={(e) => set("priorityLift", (e.target.value || null) as Lift | null)}>
              <option value="">Без пріоритету</option>
              {LIFTS.map((l) => (
                <option key={l} value={l}>
                  {LIFT_LABELS[l]}
                </option>
              ))}
            </Select>
          </Field>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Програма</h2>
          <Field label="Тип періодизації">
            <Select value={form.periodization} onChange={(e) => set("periodization", e.target.value as PeriodizationType)}>
              {PERIODIZATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {PERIODIZATION_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Тренувань на тиждень">
            <Select value={form.daysPerWeek} onChange={(e) => set("daysPerWeek", Number(e.target.value) as 3 | 4)}>
              <option value={3}>3</option>
              <option value={4}>4</option>
            </Select>
          </Field>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">Здоров&apos;я та техніка</h2>
          <Field label="Травми й обмеження">
            <Textarea value={form.injuries} onChange={(e) => set("injuries", e.target.value)} />
          </Field>
          <Field label="Нотатки про техніку">
            <Textarea value={form.techniqueNotes} onChange={(e) => set("techniqueNotes", e.target.value)} />
          </Field>
        </Card>

        <Card className="space-y-2">
          <h2 className="text-lg font-bold">Екіпірування</h2>
          {(
            [
              ["belt", "Пояс"],
              ["kneeSleeves", "Наколінники"],
              ["kneeWraps", "Бинти на коліна"],
              ["wristWraps", "Кистьові бинти"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface-2 px-4">
              <input
                type="checkbox"
                className="size-5"
                checked={form.equipment[key]}
                onChange={(e) => set("equipment", { ...form.equipment, [key]: e.target.checked })}
              />
              <span className="text-sm">{label}</span>
            </label>
          ))}
          <Field label="Інше">
            <Input value={form.equipment.other} onChange={(e) => set("equipment", { ...form.equipment, other: e.target.value })} />
          </Field>
        </Card>

        {error && <ErrorNote>{error}</ErrorNote>}
        {message && <SuccessNote>{message}</SuccessNote>}

        <div className="flex flex-col gap-2">
          {firstRun ? (
            <Button disabled={busy} onClick={() => save(true)}>
              Зберегти й згенерувати план
            </Button>
          ) : (
            <>
              <Button disabled={busy} onClick={() => save(false)}>
                Зберегти профіль
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  if (confirm("Згенерувати новий план? Поточний план стане неактивним (записи щоденника залишаться).")) save(true);
                }}
              >
                Згенерувати новий план
              </Button>
            </>
          )}
        </div>

        <Card className="space-y-3">
          <h2 className="text-lg font-bold">AI-тренер</h2>
          <Field label="Код доступу" hint="Вводиться один раз і зберігається на цьому пристрої.">
            <Input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Button variant="secondary" disabled={!code} onClick={checkCode}>
            Перевірити й зберегти код
          </Button>
          {codeStatus && <p className="text-sm text-muted">{codeStatus}</p>}
        </Card>

        <AccountCard />
      </div>
    </>
  );
}
