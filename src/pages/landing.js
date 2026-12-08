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

// Illustrative records only. No application data is loaded on the public page.
function sampleLedger() {
  const periods = [
    ["Jul", 8200, 3940, 2180], ["Aug", 8600, 5120, 2840],
    ["Sep", 8600, 4480, 2370], ["Oct", 9200, 6840, 4250],
    ["Nov", 9200, 4830, 2510], ["Dec", 9200, 5830, 3210]
  ];
  const categories = ["Rent", "Food & groceries", "Travel"];
  const budget = 31000;
  const format = n => new Intl.NumberFormat("en-IN", { style:"currency", currency:"INR", maximumFractionDigits:0 }).format(n);
  const chart = document.getElementById("sampleChart");
  const totals = periods.map(([, ...values]) => values.reduce((a,b) => a+b,0));
  function select(index) {
    const [month,...values] = periods[index];
    const total = totals[index];
    chart.querySelectorAll("button").forEach((button,i) => button.setAttribute("aria-pressed", String(i === index)));
    document.getElementById("sampleDate").textContent = month + " 2026";
    document.getElementById("sampleSpent").textContent = format(total);
    document.getElementById("sampleBudget").textContent = format(budget);
    document.getElementById("sampleItems").innerHTML = categories.map((title,i) =>
      '<div><dt>' + title + '</dt><dd>' + format(values[i]) + '</dd></div>').join("");
    document.getElementById("sampleLeft").textContent = format(budget-total);
  }
  periods.forEach(([month],i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.style.setProperty("--level", totals[i] / Math.max(...totals));
    button.textContent = month;
    button.setAttribute("aria-label", month + " spending " + format(totals[i]));
    button.onclick = () => select(i);
    chart.append(button);
  });
  select(periods.length-1);
}
sampleLedger();
