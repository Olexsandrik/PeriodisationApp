"use client";

import { useRef, useState } from "react";
import { removeAvatar, uploadAvatar } from "@/lib/avatar";
import { useAuth } from "./AuthProvider";
import { IconProfile } from "./icons";
import { ErrorNote } from "./ui";

/** Кругле фото або ініціали. */
export function Avatar({ url, name, size = 48 }: { url: string | null; name?: string; size?: number }) {
  const initials = (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-soft font-bold text-accent"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- зовнішній URL зі Storage, без оптимізації Next
        <img src={url} alt="" className="size-full object-cover" />
      ) : initials ? (
        initials
      ) : (
        <IconProfile width={size * 0.5} height={size * 0.5} />
      )}
    </span>
  );
}

/** Вибір фото з галереї або камери: стиснення в браузері й завантаження у Supabase Storage. */
export function AvatarPicker({
  url,
  name,
  onChange,
}: {
  url: string | null;
  name: string;
  onChange: (url: string | null) => Promise<void> | void;
}) {
  const { user } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file || !user) return;
    setBusy(true);
    setError(null);
    try {
      const newUrl = await uploadAvatar(user.id, file, url);
      await onChange(newUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    if (!user || !url) return;
    setBusy(true);
    setError(null);
    try {
      await removeAvatar(user.id, url);
      await onChange(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="relative rounded-full ring-2 ring-accent ring-offset-2 ring-offset-surface transition active:scale-95"
          aria-label="Змінити фото"
        >
          <Avatar url={url} name={name} size={84} />
          {busy && (
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-xs font-semibold text-white">
              …
            </span>
          )}
        </button>
        <div className="space-y-1">
          <button type="button" disabled={busy} className="block text-sm font-semibold text-accent" onClick={() => input.current?.click()}>
            {url ? "Змінити фото" : "Додати фото"}
          </button>
          {url && (
            <button type="button" disabled={busy} className="block text-sm font-semibold text-muted" onClick={remove}>
              Видалити
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  );
}
