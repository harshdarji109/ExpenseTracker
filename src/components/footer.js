import { APP_NAME } from "../utils/constants.js";

export function renderFooter() {
  const container = document.getElementById("app-footer");
  if (!container) return;
  container.innerHTML = `
    <div class="app-footer-inner">
      <span>&copy; <span data-current-year></span> ${APP_NAME}</span>
      <span class="app-footer-links">
        <a href="reports.html">Reports</a>
        <a href="settings.html">Settings</a>
      </span>
    </div>
  `;
  container.querySelectorAll("[data-current-year]").forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });
}
