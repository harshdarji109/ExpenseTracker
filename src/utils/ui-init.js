import { refreshIcons } from "./icons.js";
import { onThemeChange, resolveTheme, toggleTheme } from "./theme.js";

export function syncThemeToggles() {
  const resolved = resolveTheme();
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.innerHTML = `<i data-lucide="${resolved === "dark" ? "sun" : "moon"}" class="icon"></i>`;
    button.setAttribute("aria-label", resolved === "dark" ? "Switch to light mode" : "Switch to dark mode");
    refreshIcons(button);
  });
}

export function initThemeToggle() {
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
    button.addEventListener("click", () => toggleTheme());
  });
  syncThemeToggles();
  const unsubscribe = onThemeChange(() => syncThemeToggles());
  window.addEventListener("pagehide", unsubscribe, { once: true });
}

export function initCurrentYear() {
  document.querySelectorAll("[data-current-year]").forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });
}

export function initPasswordToggles() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.passwordToggle);
      if (!target) return;
      const show = target.type === "password";
      target.type = show ? "text" : "password";
      button.innerHTML = `<i data-lucide="${show ? "eye-off" : "eye"}" class="icon"></i>`;
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
      button.setAttribute("aria-pressed", String(show));
      refreshIcons(button);
    });
  });
}
