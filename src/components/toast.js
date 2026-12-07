import { refreshIcons } from "../utils/icons.js";

const ICONS = {
  success: "circle-check",
  error: "circle-x",
  warning: "triangle-alert",
  info: "info"
};

function getRoot() {
  let root = document.getElementById("toast-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "toast-root";
    root.className = "toast-root";
    root.setAttribute("aria-live", "polite");
    root.setAttribute("aria-atomic", "false");
    document.body.appendChild(root);
  }
  return root;
}

export function showToast(message, { type = "info", title = "", duration = 3800 } = {}) {
  const root = getRoot();
  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.innerHTML = `
    <span class="toast-icon"><i data-lucide="${ICONS[type] || ICONS.info}" class="icon"></i></span>
    <span class="toast-content">
      ${title ? `<strong class="toast-title"></strong>` : ""}
      <span class="toast-message"></span>
    </span>
    <button class="toast-close" type="button" aria-label="Dismiss notification">
      <i data-lucide="x" class="icon"></i>
    </button>
  `;
  if (title) toast.querySelector(".toast-title").textContent = title;
  toast.querySelector(".toast-message").textContent = message;

  const dismiss = () => {
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 220);
  };
  toast.querySelector(".toast-close").addEventListener("click", dismiss);
  root.appendChild(toast);
  refreshIcons(toast);
  if (duration > 0) setTimeout(dismiss, duration);
  return { dismiss, element: toast };
}

export const toast = {
  success: (message, options = {}) => showToast(message, { ...options, type: "success" }),
  error: (message, options = {}) => showToast(message, { ...options, type: "error" }),
  warning: (message, options = {}) => showToast(message, { ...options, type: "warning" }),
  info: (message, options = {}) => showToast(message, { ...options, type: "info" })
};
