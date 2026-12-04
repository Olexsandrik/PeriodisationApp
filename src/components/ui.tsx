import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import type { Lift } from "@/domain/entities";
import { LIFT_LABELS } from "@/domain/entities";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const styles: Record<Variant, string> = {
    primary: "bg-accent text-accent-text shadow-card",
    secondary: "bg-surface-2 text-text",
    ghost: "text-accent",
    danger: "bg-danger text-white",
  };
  return (
    <button
      {...props}
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-bold tracking-wide transition active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100",
        styles[variant],
        className,
      )}
    />
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-2xl border border-border bg-surface p-5 shadow-card", className)}>{children}</section>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-center justify-between px-1">
      <h2 className="font-display text-lg font-semibold tracking-wider uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function PageTitle({ children, sub, eyebrow }: { children: ReactNode; sub?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-6 px-1">
      {eyebrow && <p className="mb-2 text-xs font-bold tracking-[0.18em] text-accent uppercase">{eyebrow}</p>}
      <h1 className="font-display text-[34px] leading-none font-bold tracking-wide uppercase">{children}</h1>
      {sub && <p className="mt-1.5 text-[15px] text-muted">{sub}</p>}
    </header>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const inputBase = "w-full rounded-xl border py-3 text-text placeholder:text-muted/70 outline-none transition focus:border-accent";
const inputCls = cx(inputBase, "border-transparent bg-surface-2 px-4 focus:bg-surface");

/** tone="raised" — поле на кольоровому фоні рядка (контрастна рамка, менші відступи). */
export function Input({ tone = "default", ...props }: InputHTMLAttributes<HTMLInputElement> & { tone?: "default" | "raised" }) {
  const base = tone === "raised" ? cx(inputBase, "border-border bg-surface px-2") : inputCls;
  return <input {...props} className={cx(base, props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cx(inputCls, "resize-none", props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputCls, "appearance-none", props.className)} />;
}

export type Tone = "neutral" | "ok" | "warn" | "danger" | "accent";

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  const tones: Record<Tone, string> = {
    neutral: "bg-surface-2 text-muted",
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    danger: "bg-danger-soft text-danger",
    accent: "bg-accent-soft text-accent",
  };
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold tracking-wider whitespace-nowrap uppercase", tones[tone])}>
      {children}
    </span>
  );
}

const LIFT_DOT: Record<Lift, string> = { squat: "bg-squat", bench: "bg-bench", deadlift: "bg-deadlift" };

/** Назва вправи з кольоровою міткою (кожна вправа має свій колір у всіх темах). */
export function LiftName({ lift, className }: { lift: Lift; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <span className={cx("h-3 w-1.5 shrink-0 rounded-sm", LIFT_DOT[lift])} />
      {LIFT_LABELS[lift]}
    </span>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cx("h-2 overflow-hidden rounded-sm bg-current/20", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-sm bg-current transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-danger-soft p-4 text-sm font-medium text-danger">{children}</p>;
}

export function SuccessNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-ok-soft p-4 text-sm font-medium text-ok">{children}</p>;
}

export function Loading() {
  return (
    <div className="space-y-3 py-6" aria-label="Завантаження">
      <div className="h-8 w-2/3 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-36 animate-pulse rounded-2xl bg-surface-2" />
      <div className="h-20 animate-pulse rounded-2xl bg-surface-2" />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Card className="text-center">
      <p className="mb-1 font-display text-xl font-semibold tracking-wide uppercase">{title}</p>
      <div className="text-sm text-muted">{children}</div>
    </Card>
  );
}
