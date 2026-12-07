import { auth } from "../config/firebase.js";
import { logoutUser } from "../services/auth.service.js";
import { escapeHtml, getInitials } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { onThemeChange, resolveTheme, toggleTheme } from "../utils/theme.js";
import { toast } from "./toast.js";

function themeIcon(resolved) {
  return resolved === "dark" ? "sun" : "moon";
}

export function renderTopbar({ title = "", subtitle = "", profile = {}, user = auth.currentUser } = {}) {
  const container = document.getElementById("topbar");
  if (!container) return;
  const name = profile?.fullName || user?.displayName || "User";
  const email = profile?.email || user?.email || "";
  const resolved = resolveTheme();

  container.innerHTML = `
    <button class="icon-btn menu-btn" type="button" data-menu-toggle aria-label="Open navigation">
      <i data-lucide="menu" class="icon"></i>
    </button>
    <div class="topbar-titles">
      <h1>${escapeHtml(title)}</h1>
      ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
    </div>
    <div class="topbar-actions">
      <a class="btn btn-primary btn-sm topbar-add" href="expense-form.html">
        <i data-lucide="plus" class="icon"></i>
        <span>Add expense</span>
      </a>
      <button class="icon-btn theme-toggle" type="button" data-theme-toggle aria-label="Toggle dark mode" title="Toggle theme">
        <i data-lucide="${themeIcon(resolved)}" class="icon"></i>
      </button>
      <div class="user-menu" data-user-menu>
        <button class="user-menu-trigger" type="button" data-user-trigger aria-haspopup="menu" aria-expanded="false">
          <span class="avatar avatar-sm">${escapeHtml(getInitials(name))}</span>
          <span class="user-menu-name">${escapeHtml(name.split(" ")[0])}</span>
          <i data-lucide="chevron-down" class="icon"></i>
        </button>
        <div class="dropdown-menu" role="menu" data-user-dropdown hidden>
          <div class="dropdown-header">
            <strong>${escapeHtml(name)}</strong>
            <span>${escapeHtml(email)}</span>
          </div>
          <a class="dropdown-item" role="menuitem" href="profile.html">
            <i data-lucide="user-round" class="icon"></i><span>Profile</span>
          </a>
          <a class="dropdown-item" role="menuitem" href="settings.html">
            <i data-lucide="settings" class="icon"></i><span>Settings</span>
          </a>
          <div class="dropdown-divider"></div>
          <button class="dropdown-item dropdown-danger" type="button" role="menuitem" data-topbar-logout>
            <i data-lucide="log-out" class="icon"></i><span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  `;


  const themeButton = container.querySelector("[data-theme-toggle]");
  themeButton?.addEventListener("click", () => {
    toggleTheme();
  });

  const trigger = container.querySelector("[data-user-trigger]");
  const dropdown = container.querySelector("[data-user-dropdown]");
  const closeDropdown = () => {
    if (!dropdown) return;
    dropdown.hidden = true;
    trigger?.setAttribute("aria-expanded", "false");
  };
  const toggleDropdown = () => {
    const isOpen = !dropdown.hidden;
    dropdown.hidden = isOpen;
    trigger?.setAttribute("aria-expanded", String(!isOpen));
  };
  trigger?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleDropdown();
  });
  const onDocumentClick = (event) => {
    if (!container.querySelector("[data-user-menu]")?.contains(event.target)) closeDropdown();
  };
  const onDocumentKey = (event) => {
    if (event.key === "Escape") closeDropdown();
  };
  document.addEventListener("click", onDocumentClick);
  document.addEventListener("keydown", onDocumentKey);
  window.addEventListener("pagehide", () => {
    document.removeEventListener("click", onDocumentClick);
    document.removeEventListener("keydown", onDocumentKey);
  }, { once: true });

  container.querySelector("[data-topbar-logout]")?.addEventListener("click", async () => {
    try {
      await logoutUser();
      window.location.replace("login.html");
    } catch (error) {
      toast.error("Could not sign out. Please try again.");
      console.error(error);
    }
  });

  const unsubscribeTheme = onThemeChange((theme) => {
    const iconEl = container.querySelector("[data-theme-toggle]");
    if (!iconEl) return;
    iconEl.innerHTML = `<i data-lucide="${themeIcon(theme)}" class="icon"></i>`;
    refreshIcons(container);
  });
  window.addEventListener("pagehide", unsubscribeTheme, { once: true });

  refreshIcons(container);
}
