import { escapeHtml } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";

let activeModal = null;

function getRoot() {
  let root = document.getElementById("modal-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "modal-root";
    document.body.appendChild(root);
  }
  return root;
}

function teardown(result) {
  if (!activeModal) return;
  const { root, onClose, previousFocus, keyHandler } = activeModal;
  activeModal = null;
  document.removeEventListener("keydown", keyHandler);
  document.body.classList.remove("modal-open");
  root.innerHTML = "";
  root.classList.remove("is-open");
  root.setAttribute("aria-hidden", "true");
  if (previousFocus?.focus) previousFocus.focus();
  onClose?.(result);
}

export function openModal({
  title = "",
  subtitle = "",
  body = "",
  footer = "",
  size = "md",
  dismissible = true,
  onClose = null
} = {}) {
  if (activeModal) teardown(false);
  const root = getRoot();
  const previousFocus = document.activeElement;
  root.className = "modal-root is-open";
  root.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
  root.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop></div>
    <div class="modal modal-size-${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-header">
        <div>
          <h2 class="modal-title" id="modal-title">${escapeHtml(title)}</h2>
          ${subtitle ? `<p class="modal-subtitle">${escapeHtml(subtitle)}</p>` : ""}
        </div>
        ${dismissible ? `<button class="icon-btn modal-close" type="button" data-modal-close aria-label="Close dialog"><i data-lucide="x" class="icon"></i></button>` : ""}
      </div>
      <div class="modal-body"></div>
      <div class="modal-footer" hidden></div>
    </div>
  `;
  const modalEl = root.querySelector(".modal");
  const bodyEl = modalEl.querySelector(".modal-body");
  const footerEl = modalEl.querySelector(".modal-footer");

  if (body instanceof Node) bodyEl.appendChild(body);
  else bodyEl.innerHTML = body;

  if (footer) {
    footerEl.hidden = false;
    if (footer instanceof Node) footerEl.appendChild(footer);
    else footerEl.innerHTML = footer;
  }

  const close = (result = false) => teardown(result);

  const keyHandler = (event) => {
    if (event.key === "Escape" && dismissible) {
      close(false);
      return;
    }
    if (event.key === "Tab") {
      const focusable = modalEl.querySelectorAll(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  activeModal = { root, onClose, previousFocus, keyHandler };
  document.addEventListener("keydown", keyHandler);

  root.querySelector("[data-modal-backdrop]")?.addEventListener("click", () => {
    if (dismissible) close(false);
  });
  root.querySelector("[data-modal-close]")?.addEventListener("click", () => close(false));

  refreshIcons(root);
  setTimeout(() => {
    const focusTarget = modalEl.querySelector("[data-autofocus], input, textarea, select, button");
    focusTarget?.focus();
  }, 60);

  return { root, element: modalEl, close };
}

export function closeModal(result = false) {
  teardown(result);
}

export function confirmDialog({
  title = "Are you sure?",
  message = "",
  confirmText = "Confirm",
  cancelText = "Cancel",
  danger = false,
  details = ""
} = {}) {
  return new Promise((resolve) => {
    const modal = openModal({
      title,
      size: "sm",
      body: `
        <p class="modal-message">${escapeHtml(message)}</p>
        ${details ? `<div class="modal-details">${details}</div>` : ""}
      `,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>${escapeHtml(cancelText)}</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" type="button" data-confirm data-autofocus>${escapeHtml(confirmText)}</button>
      `,
      onClose: (result) => resolve(Boolean(result))
    });
    modal.element.querySelector("[data-cancel]").addEventListener("click", () => modal.close(false));
    modal.element.querySelector("[data-confirm]").addEventListener("click", () => modal.close(true));
  });
}
