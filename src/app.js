import { refreshIcons } from "./utils/icons.js";
import { initProtectedPage } from "./utils/auth-guard.js";
import { watchAuth } from "./services/auth.service.js";
import { clearReads } from "./utils/read-cache.js";
import { clearCurrency } from "./utils/display-currency.js";
import { closeModal } from "./components/modal.js";
import { loadingLayout } from "./components/loading-layout.js";
import { startPage } from "./utils/start-page.js";

const pages = import.meta.glob("./pages/{dashboard,money,subscriptions,expenses,expense-form,categories,budgets,savings,reports,profile,settings}.js");
const templates = import.meta.glob("../{dashboard,money,subscriptions,expenses,expense-form,categories,budgets,savings,reports,profile,settings}.html", { query: "?raw", import: "default" });
let current;
let owner;

function route(url) {
  if (url.origin !== location.origin || url.hash) return null;
  const page = /^\/([a-z-]+)\.html$/.exec(url.pathname)?.[1];
  return pages["./pages/" + page + ".js"] ? page : null;
}

function activate(page) {
  if (!document.querySelector(".phone-links")) {
    const nav = document.createElement("nav");
    nav.className = "phone-links";
    nav.setAttribute("aria-label", "Quick navigation");
    nav.innerHTML = [
      ["dashboard","layout-dashboard","Home"], ["expenses","receipt-text","Expenses"],
      ["expense-form","plus","Add"], ["money","landmark","Money"], ["reports","file-bar-chart","Reports"]
    ].map(([path,icon,label]) => `<a href="${path}.html"><i class="icon" data-lucide="${icon}"></i>${label}</a>`).join("");
    document.body.append(nav);
    refreshIcons(nav);
  }
  const active = page === "expense-form" ? "expenses" : page;
  for (const link of document.querySelectorAll(".sidebar-nav a, .phone-links a")) {
    const selected = link.pathname === "/" + (link.closest(".phone-links") ? page : active) + ".html";
    link.classList.toggle("is-active", selected);
    if (selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.body.classList.toggle("finance-home", page === "dashboard");
  closeNavigation();
  document.querySelector(".month-label")?.remove();
  const menu = document.querySelector("[data-user-dropdown]");
  if (menu) menu.hidden = true;
  document.querySelector("[data-user-trigger]")?.setAttribute("aria-expanded", "false");
}

async function navigate(target, mode = "push") {
  const url = new URL(target, location.href);
  const page = route(url);
  if (!page) return location.assign(url.href);
  if (mode === "push" && url.href === location.href) return closeNavigation();
  current?.abort();
  current = new AbortController();
  const { signal } = current;
  closeModal(false);
  if (mode === "push") history.pushState(null, "", url);
  activate(page);
  let main = document.querySelector("main");
  if (mode !== "initial") {
    document.querySelector(".loading-layout")?.remove();
    const next = document.createElement("main");
    next.className = "page-content";
    next.inert = true;
    next.setAttribute("aria-busy", "true");
    main.replaceWith(next);
    main = next;
    main.insertAdjacentHTML("afterend", loadingLayout(page));
    window.scrollTo(0, 0);
  }
  await startPage(async () => {
    const [controller, html] = await Promise.all([
      pages["./pages/" + page + ".js"](),
      mode === "initial" ? null : templates["../" + page + ".html"]()
    ]);
    if (signal.aborted) return;
    if (html) {
      const template = new DOMParser().parseFromString(html, "text/html");
      main.replaceChildren(...template.querySelector("main").childNodes);
    }
    await controller.mount({
      signal, navigate,
      byId: id => main.querySelector("#" + CSS.escape(id)),
      initProtectedPage: options => initProtectedPage({ ...options, signal })
    });
  });
  if (!signal.aborted && mode !== "initial" && !main.hidden) {
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
  }
}

function closeNavigation() {
  document.body.classList.remove("sidebar-open");
  document.querySelector("#sidebar-overlay")?.classList.remove("is-visible");
}

// Warm the code for the intended destination without reading user records.
function preload(event) {
  const link = event.target.closest("a[href]");
  if (!link || navigator.connection?.saveData) return;
  const page = route(new URL(link.href));
  if (!page || link.href === location.href) return;
  void Promise.allSettled([pages["./pages/" + page + ".js"](), templates["../" + page + ".html"]()]);
}
document.addEventListener("pointerover", preload);
document.addEventListener("focusin", preload);

document.addEventListener("click", event => {
  const link = event.target.closest("a[href]");
  if (!link || !link.getAttribute("href") || link.target || link.hasAttribute("download") ||
      event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || !route(new URL(link.href))) return;
  event.preventDefault();
  void navigate(link.href);
});
window.addEventListener("popstate", () => navigate(location.href, "history"));
window.addEventListener("online", clearReads);
window.addEventListener("pageshow", event => {
  if (event.persisted) location.reload();
});
watchAuth(user => {
  if (owner && owner !== user?.uid) {
    current?.abort();
    clearReads();
    clearCurrency();
    document.body.hidden = true;
    location.replace(user ? "dashboard.html" : "login.html");
  }
  owner = user?.uid;
});
void navigate(location.href, "initial");
