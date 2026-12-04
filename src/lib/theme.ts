export const THEMES = ["light", "dark", "purple"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
  light: "Біла",
  dark: "Чорна",
  purple: "Фіолетова",
};

/** Колір рядка стану (status bar) для кожної теми — збігається з --bg. */
export const THEME_COLORS: Record<Theme, string> = {
  light: "#f3f3f1",
  dark: "#0b0b0c",
  purple: "#140c26",
};

export const THEME_STORAGE_KEY = "theme";

export function readTheme(): Theme | null {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    return THEMES.includes(t as Theme) ? (t as Theme) : null;
  } catch {
    return null;
  }
}

/** Поточна тема: збережена або чорна за замовчуванням. */
export function currentTheme(): Theme {
  return readTheme() ?? "dark";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLORS[theme]));
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* приватний режим: тема діє до перезавантаження */
  }
}

/**
 * Скрипт для <head>: виставляє тему до першого малювання, щоб не було спалаху іншої теми.
 * Рядок, бо виконується до завантаження React.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var c=${JSON.stringify(
  THEME_COLORS,
)};if(c[t]){document.documentElement.dataset.theme=t;}else{t="dark";}var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",c[t]);}catch(e){}})();`;
