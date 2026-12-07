import { escapeHtml } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";

export function buttonLoading(button, isLoading, loadingText = "Please wait…") {
  if (!button) return;
  if (isLoading) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add("is-loading");
    button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingText)}</span>`;
  } else {
    button.disabled = false;
    button.classList.remove("is-loading");
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
      refreshIcons(button);
    }
  }
}

export function skeletonRows(columns, rows = 5) {
  return Array.from({ length: rows }).map(() => `
    <tr class="skeleton-row">
      ${Array.from({ length: columns }).map(() => `<td><span class="skeleton skeleton-line"></span></td>`).join("")}
    </tr>
  `).join("");
}

export function skeletonCards(count = 4) {
  return Array.from({ length: count }).map(() => `
    <div class="skeleton-card">
      <span class="skeleton skeleton-circle"></span>
      <span class="skeleton skeleton-line w-60"></span>
      <span class="skeleton skeleton-line w-40"></span>
    </div>
  `).join("");
}

export function emptyState({ icon = "receipt-text", title = "Nothing here yet", message = "", action = "" } = {}) {
  return `
    <div class="empty-state">
      <span class="empty-state-icon"><i data-lucide="${escapeHtml(icon)}" class="icon"></i></span>
      <h3>${escapeHtml(title)}</h3>
      ${message ? `<p>${escapeHtml(message)}</p>` : ""}
      ${action}
    </div>
  `;
}

export function toggleSkeleton(container, show, skeletonHtml) {
  if (!container) return;
  if (show) {
    container.dataset.previousHtml = container.innerHTML;
    container.innerHTML = skeletonHtml;
  } else if (container.dataset.previousHtml !== undefined) {
    container.innerHTML = container.dataset.previousHtml;
    delete container.dataset.previousHtml;
  }
}
