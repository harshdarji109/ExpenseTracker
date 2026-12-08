import { rememberCurrency } from "../utils/display-currency.js";
import { loadRates, rateNote } from "../utils/rates.js";
import { googleOnly } from "../services/auth.service.js";

import {
  authErrorMessage,
  changePassword,
  deleteUserAccount,
  logoutUser,
  refreshAuthUser,
  resendVerificationEmail
} from "../services/auth.service.js";
import { clearFinancialData, saveUserPreferences } from "../services/user.service.js";
import { generateDemoData } from "../services/demo.service.js";
import { CURRENCIES } from "../utils/constants.js";
import { getStoredTheme, setTheme } from "../utils/theme.js";
import { emitDataChanged } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { initPasswordToggles } from "../utils/ui-init.js";
import { buttonLoading } from "../components/loader.js";
import { confirmDialog, openModal } from "../components/modal.js";
import { toast } from "../components/toast.js";
import {
  applyFieldError,
  setFormMessage,
  validatePassword,
  validatePasswordConfirm
} from "../utils/validators.js";

export function mount({ initProtectedPage, byId, signal }) {
  const preferencesForm = byId("preferencesForm");
  const currencySelect = byId("preferredCurrency");
  const themeSelect = byId("preferredTheme");
  const passwordForm = byId("passwordForm");

  const state = {
    user: null,
    profile: null
  };

  async function previewRate() {
    const code = currencySelect.value;
    await loadRates(code);
    if (!signal.aborted && currencySelect.value === code) byId("rateNote").textContent = rateNote(code);
  }
  function populateCurrencyOptions() {
    currencySelect.innerHTML = CURRENCIES
      .map((currency) => `<option value="${currency.code}">${currency.label}</option>`)
      .join("");
  }

  function renderPreferences() {
    const currency = state.profile?.currency || "INR";
    const theme = state.profile?.theme || getStoredTheme() || "system";
    currencySelect.value = CURRENCIES.some((item) => item.code === currency) ? currency : "INR";
    void previewRate();
    themeSelect.value = ["light", "dark", "system"].includes(theme) ? theme : "system";
  }

  function renderVerification() {
    const verified = Boolean(state.user?.emailVerified);
    const badge = byId("verificationStatusBadge");
    const text = byId("verificationStatusText");
    const help = byId("verificationStatusHelp");
    const resend = byId("settingsResendVerification");

    badge.className = `badge ${verified ? "badge-success" : "badge-warning"}`;
    badge.innerHTML = verified
      ? `<i data-lucide="badge-check" class="icon icon-sm"></i> Verified`
      : `<i data-lucide="mail-warning" class="icon icon-sm"></i> Unverified`;
    text.textContent = verified ? "Email verified" : "Email not verified";
    help.textContent = verified
      ? "Your email address is verified and can be used for account recovery."
      : "Verify your email address to secure account recovery.";
    resend.hidden = verified;
    refreshIcons(badge);
  }

  async function handlePreferences(event) {
    event.preventDefault();
    setFormMessage(preferencesForm, "");
    const currency = currencySelect.value;
    const theme = themeSelect.value;
    if (!CURRENCIES.some((item) => item.code === currency)) {
      applyFieldError(preferencesForm, "currency", "Choose a supported currency.");
      return;
    }
    if (!["light", "dark", "system"].includes(theme)) {
      applyFieldError(preferencesForm, "theme", "Choose a valid theme.");
      return;
    }

    const button = byId("savePreferencesButton");
    try {
      buttonLoading(button, true, "Saving…");
      await saveUserPreferences(state.user.uid, { currency, theme });
      rememberCurrency(state.user, currency);
      state.profile.currency = currency;
      state.profile.theme = theme;
      setTheme(theme);
      setFormMessage(preferencesForm, "Preferences saved.", "success");
      toast.success("Preferences updated.");
    } catch (error) {
      console.error(error);
      setFormMessage(preferencesForm, "Could not save preferences. Please try again.", "error");
      toast.error("Could not save preferences.");
    } finally {
      buttonLoading(button, false);
    }
  }

  async function handleResendVerification() {
    const button = byId("settingsResendVerification");
    try {
      buttonLoading(button, true, "Sending…");
      await resendVerificationEmail();
      toast.success("Verification email sent. Check your inbox.");
    } catch (error) {
      console.error(error);
      toast.error(error.message || "Could not send the verification email.");
    } finally {
      buttonLoading(button, false);
    }
  }

  function clearPasswordErrors() {
    passwordForm.reset();
    passwordForm.querySelectorAll("input").forEach((input) => applyFieldError(passwordForm, input.name, ""));
    setFormMessage(passwordForm, "");
  }

  async function handlePasswordChange(event) {
    event.preventDefault();
    setFormMessage(passwordForm, "");
    const values = {
      currentPassword: passwordForm.elements.currentPassword.value,
      newPassword: passwordForm.elements.newPassword.value,
      confirmPassword: passwordForm.elements.confirmPassword.value
    };
    const errors = {};
    if (!values.currentPassword) errors.currentPassword = "Enter your current password.";
    const newError = validatePassword(values.newPassword);
    if (newError) errors.newPassword = newError;
    const confirmError = validatePasswordConfirm(values.newPassword, values.confirmPassword);
    if (confirmError) errors.confirmPassword = confirmError;
    if (Object.keys(errors).length) {
      Object.entries(errors).forEach(([field, message]) => applyFieldError(passwordForm, field, message));
      passwordForm.querySelector(".is-invalid")?.focus();
      return;
    }

    const button = byId("changePasswordButton");
    try {
      buttonLoading(button, true, "Updating…");
      await changePassword(values.currentPassword, values.newPassword);
      passwordForm.reset();
      toast.success("Password changed successfully.");
      setFormMessage(passwordForm, "Your password has been changed.", "success");
    } catch (error) {
      console.error(error);
      const message = authErrorMessage(error);
      if (error?.code === "auth/wrong-password" || error?.code === "auth/invalid-credential") {
        applyFieldError(passwordForm, "currentPassword", "Current password is incorrect.");
      }
      setFormMessage(passwordForm, message, "error");
      toast.error(message);
    } finally {
      buttonLoading(button, false);
    }
  }

  async function handleDemoData() {
    const confirmed = await confirmDialog({
      title: "Add demo data?",
      message: "This adds 12 sample expenses, budgets for this month and 3 savings goals. Your existing data is kept.",
      confirmText: "Add demo data"
    });
    if (!confirmed) return;
    const button = byId("generateDemoButton");
    try {
      buttonLoading(button, true, "Generating…");
      const result = await generateDemoData(state.user.uid);
      emitDataChanged({ type: "demo-data" });
      toast.success(
        `Added ${result.expenseCount} expenses, ${result.goalCount} goals and ${result.contributionCount} contributions.`
      );
    } catch (error) {
      console.error(error);
      toast.error("Could not generate demo data. Please try again.");
    } finally {
      buttonLoading(button, false);
    }
  }

  async function handleClearData() {
    const confirmed = await confirmDialog({
      title: "Clear all financial data?",
      message: "This permanently deletes all schedules, income, wallets, expenses, budgets and savings goals, including contributions. Categories and your account are kept.",
      confirmText: "Delete all data",
      danger: true
    });
    if (!confirmed) return;
    const button = byId("clearDataButton");
    try {
      buttonLoading(button, true, "Clearing…");
      const count = await clearFinancialData(state.user.uid);
      emitDataChanged({ type: "data-cleared" });
      if (count) toast.success(`${count} record${count === 1 ? "" : "s"} deleted.`);
      else toast.info("There was no financial data to delete.");
    } catch (error) {
      console.error(error);
      toast.error("Could not clear your data. Please try again.");
    } finally {
      buttonLoading(button, false);
    }
  }

  function openDeleteAccountModal() {
    const modal = openModal({
      title: "Delete your account?",
      size: "sm",
      body: `
        <p class="modal-message">This permanently deletes your account along with all income, wallets, schedules, expenses, budgets and savings goals. This cannot be undone.</p>
        <div class="form-message" data-form-message hidden></div>
        <form id="deleteAccountForm" novalidate style="margin-top: 14px">
          <div class="form-field">
            <label for="deleteAccountPassword">Confirm your password *</label>
            <input class="form-control" type="password" id="deleteAccountPassword" name="password" autocomplete="current-password" required />
            <span class="form-error" hidden></span>
          </div>
        </form>
      `,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
        <button class="btn btn-danger" type="button" data-confirm-delete>
          <i data-lucide="trash-2" class="icon"></i> Delete account
        </button>
      `
    });

    const form = modal.element.querySelector("#deleteAccountForm");
    const passwordInput = form.elements.password;
    if (googleOnly(state.user)) {
      passwordInput.disabled = true;
      passwordInput.hidden = true;
      form.querySelector("label[for=deleteAccountPassword]").textContent = "Confirm your identity with Google to delete your account.";
    }
    const deleteButton = modal.element.querySelector("[data-confirm-delete]");
    modal.element.querySelector("[data-cancel]")?.addEventListener("click", () => modal.close(false));
    passwordInput.addEventListener("input", () => applyFieldError(form, "password", ""));

    const submit = async (event) => {
      event?.preventDefault();
      setFormMessage(form, "");
      if (!passwordInput.disabled && !passwordInput.value) {
        applyFieldError(form, "password", "Enter your password to continue.");
        passwordInput.focus();
        return;
      }
      try {
        buttonLoading(deleteButton, true, "Deleting…");
        await deleteUserAccount(passwordInput.value);
        toast.success("Your account has been deleted.");
        window.location.replace("login.html?deleted=1");
      } catch (error) {
        console.error(error);
        const message = authErrorMessage(error);
        setFormMessage(form, message, "error");
        buttonLoading(deleteButton, false);
      }
    };

    deleteButton.addEventListener("click", submit);
    form.addEventListener("submit", submit);
    passwordInput.focus();
    refreshIcons(modal.root);
  }

  async function handleSignOut() {
    try {
      await logoutUser();
      window.location.replace("login.html");
    } catch (error) {
      console.error(error);
      toast.error("Could not sign out. Please try again.");
    }
  }

  function bindEvents() {
    preferencesForm.addEventListener("submit", handlePreferences);
    passwordForm.addEventListener("submit", handlePasswordChange);
    passwordForm.querySelectorAll("input").forEach((input) => {
      input.addEventListener("input", () => {
        applyFieldError(passwordForm, input.name, "");
        setFormMessage(passwordForm, "");
      });
    });
    currencySelect.addEventListener("change", previewRate);
    currencySelect.addEventListener("change", () => applyFieldError(preferencesForm, "currency", ""));
    themeSelect.addEventListener("change", () => applyFieldError(preferencesForm, "theme", ""));
    byId("settingsResendVerification").addEventListener("click", handleResendVerification);
    byId("generateDemoButton").addEventListener("click", handleDemoData);
    byId("clearDataButton").addEventListener("click", handleClearData);
    byId("deleteAccountButton").addEventListener("click", openDeleteAccountModal);
    byId("settingsSignOut").addEventListener("click", handleSignOut);
    document.querySelector("[data-cancel-password]")?.addEventListener("click", clearPasswordErrors);
  }

  async function init() {
    const session = await initProtectedPage({
      active: "settings",
      title: "Settings",
      subtitle: "Preferences and account security"
    });
    if (!session || signal.aborted) return;
    state.user = session.user;
    if (googleOnly(state.user)) passwordForm.closest("section").style.display = "none";
    state.profile = session.profile || {};

    populateCurrencyOptions();
    renderPreferences();
    renderVerification();
    initPasswordToggles();
    bindEvents();
    refreshIcons(document);

    window.addEventListener("focus", async () => {
      if (state.user.emailVerified) return;
      try {
        const refreshed = await refreshAuthUser();
        if (refreshed?.emailVerified) {
          state.user = refreshed;
          renderVerification();
          toast.success("Email verified. Your account is fully secured.");
        }
      } catch (error) {
        console.warn("Could not refresh verification status.", error);
      }
    }, { signal });
  }

  return init();
}
