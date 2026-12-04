"use client";

import { useState } from "react";
import { applyTheme, currentTheme, THEME_LABELS, THEMES, type Theme } from "@/lib/theme";

const SWATCHES: Record<Theme, { bg: string; dot: string }> = {
  light: { bg: "#ffffff", dot: "#6d4aff" },
  dark: { bg: "#0a0a0b", dot: "#c6f432" },
  purple: { bg: "linear-gradient(135deg,#7c3aed,#db2777)", dot: "#ffffff" },
};

export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  return (
    <div role="radiogroup" aria-label="Тема" className="grid grid-cols-3 gap-2">
      {THEMES.map((t) => {
        const active = t === theme;
        return (
          <button
            key={t}
            role="radio"
            aria-checked={active}
            onClick={() => {
              applyTheme(t);
              setTheme(t);
            }}
            className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition ${
              active ? "border-accent bg-accent-soft" : "border-border bg-surface-2"
            }`}
          >
            <span
              className="relative block h-10 w-full rounded-xl border border-black/10"
              style={{ background: SWATCHES[t].bg }}
            >
              <span className="absolute right-2 bottom-2 size-3 rounded-full" style={{ background: SWATCHES[t].dot }} />
            </span>
            <span className="text-sm font-semibold">{THEME_LABELS[t]}</span>
          </button>
        );
      })}
    </div>
  );
}
