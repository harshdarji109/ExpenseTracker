import { THEME_STORAGE_KEY } from "./constants.js";

export const THEME_EVENT = "themechange";

export function getStoredTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) || "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(theme = getStoredTheme()) {
  if (theme === "light" || theme === "dark") return theme;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme = getStoredTheme(), { persist = false, silent = false } = {}) {
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }
  if (!silent) {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { theme, resolved } }));
  }
  return resolved;
}

export function setTheme(theme) {
  return applyTheme(theme, { persist: true });
}

export function toggleTheme() {
  const current = resolveTheme();
  return setTheme(current === "dark" ? "light" : "dark");
}

export function initTheme() {
  applyTheme(getStoredTheme(), { silent: true });
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  if (media) {
    const onChange = () => {
      if (getStoredTheme() === "system") applyTheme("system", { silent: false });
    };
    media.addEventListener?.("change", onChange);
  }
}

export function onThemeChange(handler) {
  const listener = (event) => handler(event.detail?.resolved || resolveTheme());
  window.addEventListener(THEME_EVENT, listener);
  return () => window.removeEventListener(THEME_EVENT, listener);
}
