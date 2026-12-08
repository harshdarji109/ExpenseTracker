import { loadRates, rate, rateNote } from "./rates.js";
import { checkSchedule } from "../services/ledger.service.js";
import { rememberCurrency, recentCurrency } from "./display-currency.js";
import { getCurrentUser, getRedirectTarget, resendVerificationEmail } from "../services/auth.service.js";
import { ensureUserSetup } from "../services/user.service.js";
import { refreshIcons } from "../utils/icons.js";
import { initTheme, getStoredTheme } from "../utils/theme.js";
import { APP_NAME, DEFAULT_CURRENCY } from "../utils/constants.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderTopbar } from "../components/navbar.js";
import { renderFooter } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { buttonLoading } from "../components/loader.js";

export function redirectToLogin() {
  const file = window.location.pathname.split("/").pop() || "dashboard.html";
  const next = encodeURIComponent(`${file}${window.location.search}`);
  window.location.replace(`login.html?next=${next}`);
}

export async function requireAuth({ redirect = true } = {}) {
  const user = await getCurrentUser();
  if (!user) {
    if (redirect) redirectToLogin();
    return null;
  }
  return user;
}

export async function redirectIfAuthenticated() {
  const user = await getCurrentUser();
  if (user) {
    window.location.replace(getRedirectTarget());
    return true;
  }
  return false;
}

function fallbackProfile(user) {
  return {
    uid: user.uid,
    fullName: user.displayName || user.email?.split("@")[0] || "User",
    email: user.email || "",
    currency: DEFAULT_CURRENCY,
    theme: getStoredTheme()
  };
}

function verificationBanner(user) {
  if (!user || user.emailVerified) return null;
  if (sessionStorage.getItem("verification-banner-dismissed") === "true") return null;
  const banner = document.createElement("div");
  banner.className = "notice-banner";
  banner.innerHTML = `
    <span class="notice-icon"><i data-lucide="mail" class="icon"></i></span>
    <div class="notice-text">
      <strong>Verify your email address</strong>
      <p>We sent a verification link to <span class="notice-email"></span>. Verify it to secure your account.</p>
    </div>
    <div class="notice-actions">
      <button class="btn btn-outline btn-sm" type="button" data-resend>Resend email</button>
      <button class="icon-btn" type="button" data-dismiss aria-label="Dismiss banner"><i data-lucide="x" class="icon"></i></button>
    </div>
  `;
  banner.querySelector(".notice-email").textContent = user.email || "";
  banner.querySelector("[data-dismiss]").addEventListener("click", () => {
    sessionStorage.setItem("verification-banner-dismissed", "true");
    banner.remove();
  });
  banner.querySelector("[data-resend]").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    try {
      buttonLoading(button, true, "Sending…");
      await resendVerificationEmail();
      toast.success("Verification email sent. Check your inbox.");
    } catch (error) {
      toast.error(error.message || "Could not send the verification email.");
    } finally {
      buttonLoading(button, false);
    }
  });
  return banner;
}

let shellReady = false;
let themeReady = false;
export async function initProtectedPage({ signal, active = "", title = "Dashboard", subtitle = "", onAuthenticated } = {}) {
  if (!themeReady) {
    initTheme();
    themeReady = true;
  }
  const user = await requireAuth();
  if (!user || signal.aborted) return null;

  try {
    const pending = await checkSchedule(user.uid);
    if (pending && !signal.aborted) toast.warning("More occurrences are due. Open Money to continue.");
  } catch (error) {
    console.warn("Schedule check failed", error);
    if (!signal.aborted) toast.warning("Recurring entries could not sync. Check your connection and Firestore rules.");
  }
  if (signal.aborted) return null;
  onAuthenticated?.(user);
  let profile;
  try {
    const currency = ["settings", "profile"].includes(active) ? null : recentCurrency(user);
    if (currency) {
      profile = { ...fallbackProfile(user), currency };
    } else {
      profile = await ensureUserSetup(user);
      rememberCurrency(user, profile.currency);
    }
  } catch (error) {
    console.warn("Profile setup failed; using authentication data instead.", error);
    profile = fallbackProfile(user);
  }

  if (signal.aborted) return null;
  const requested = profile.currency || "INR";
  if (!["settings","profile","categories"].includes(active) && requested !== "INR") {
    await loadRates(requested);
    if (signal.aborted) return null;
    if (!rate(requested)) profile = { ...profile, currency: "INR" };
    const note = document.createElement("p");
    note.className = "card-subtitle";
    note.style.marginBottom = "16px";
    note.textContent = rateNote(requested) + " Entries and CSV exports use INR.";
    document.querySelector("main").prepend(note);
  }
  renderSidebar({ active, profile, user });
  if (!shellReady) {
    renderTopbar({ title, subtitle, profile, user });
    renderFooter();
    shellReady = true;
  } else {
    document.querySelector(".topbar-titles h1").textContent = title;
    document.querySelector(".topbar-titles p").textContent = subtitle;
  }
  document.title = `${title} | ${APP_NAME}`;

  const content = document.querySelector(".page-content");
  const banner = verificationBanner(user);
  if (banner && content) {
    content.prepend(banner);
    refreshIcons(banner);
  }

  refreshIcons(document);
  return { user, profile };
}
