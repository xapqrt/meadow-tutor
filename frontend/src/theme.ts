// Card: dark-mode toggle (system-preference default, bright-light brand look stays default)
export type Theme = "light" | "dark"
export const THEME_KEY = "mt-theme"

export function storedTheme(raw: string | null): Theme | null {
  return raw === "light" || raw === "dark" ? raw : null
}

/** Explicit choice wins; otherwise the OS preference decides. Pure. */
export function initialTheme(stored: string | null, prefersDark: boolean): Theme {
  return storedTheme(stored) ?? (prefersDark ? "dark" : "light")
}

export function toggleTheme(cur: Theme): Theme {
  return cur === "dark" ? "light" : "dark"
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  try { localStorage.setItem(THEME_KEY, t) } catch { /* private mode */ }
}

export function initTheme(): Theme {
  let prefersDark = false
  try { prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches } catch { /* non-browser */ }
  let stored: string | null = null
  try { stored = localStorage.getItem(THEME_KEY) } catch { /* private mode */ }
  const t = initialTheme(stored, prefersDark)
  document.documentElement.dataset.theme = t
  return t
}
