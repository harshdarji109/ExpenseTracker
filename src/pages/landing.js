import { initTheme } from "../utils/theme.js";
import { refreshIcons } from "../utils/icons.js";
import { initCurrentYear, initThemeToggle } from "../utils/ui-init.js";

function initLandingNav() {
  const nav = document.getElementById("landingNav");
  const menuButton = nav?.querySelector("[data-landing-menu]");
  if (!nav) return;

  const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  if (!menuButton) return;
  const close = () => {
    nav.classList.remove("is-open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.innerHTML = '<i data-lucide="menu" class="icon"></i>';
    refreshIcons(menuButton);
  };
  menuButton.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("is-open");
    menuButton.setAttribute("aria-expanded", String(isOpen));
    menuButton.innerHTML = `<i data-lucide="${isOpen ? "x" : "menu"}" class="icon"></i>`;
    refreshIcons(menuButton);
  });
  nav.querySelectorAll(".landing-nav-links a").forEach((link) => {
    link.addEventListener("click", close);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) close();
  });
}

function main() {
  initTheme();
  initThemeToggle();
  initCurrentYear();
  initLandingNav();
  refreshIcons(document);
}

main();
