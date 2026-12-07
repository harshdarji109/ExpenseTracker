
import { refreshAuthUser, resendVerificationEmail, updateDisplayName } from "../services/auth.service.js";
import { updateUserProfile } from "../services/user.service.js";
import { CURRENCIES } from "../utils/constants.js";
import { currencySymbol } from "../utils/currency.js";
import { formatDate } from "../utils/date.js";
import { getInitials } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { buttonLoading } from "../components/loader.js";
import { toast } from "../components/toast.js";
import { applyFieldError, setFormMessage, validateFullName } from "../utils/validators.js";

export function mount({ initProtectedPage, byId, signal }) {
  const form = byId("profileForm");
  const saveButton = byId("saveProfileButton");
  const resendButton = byId("resendVerificationButton");
  const nameInput = form.elements.fullName;
  const emailInput = form.elements.email;

  const state = {
    user: null,
    profile: null
  };

  function currencyLabel(code) {
    const currency = CURRENCIES.find((item) => item.code === code);
    return currency ? `${currencySymbol(code)} ${code}` : code || "—";
  }

  function renderSummary() {
    const { user, profile } = state;
    const name = profile?.fullName || user?.displayName || "User";
    byId("profileAvatar").textContent = getInitials(name);
    byId("profileName").textContent = name;
    byId("profileEmail").textContent = profile?.email || user?.email || "—";
    byId("profileEmailInput").value = profile?.email || user?.email || "";
    byId("profileCreated").textContent = profile?.createdAt
      ? formatDate(profile.createdAt)
      : user?.metadata?.creationTime
        ? formatDate(user.metadata.creationTime)
        : "—";
    byId("profileUpdated").textContent = profile?.updatedAt
      ? formatDate(profile.updatedAt)
      : "—";
    byId("profileCurrency").textContent = currencyLabel(profile?.currency || "INR");
    byId("profileUid").textContent = user?.uid || "—";
    nameInput.value = name;
    nameInput.defaultValue = name;
    renderVerification();
  }

  function renderVerification() {
    const badge = byId("profileVerification");
    const verified = Boolean(state.user?.emailVerified);
    badge.className = `badge ${verified ? "badge-success" : "badge-warning"}`;
    badge.innerHTML = verified
      ? `<i data-lucide="badge-check" class="icon icon-sm"></i> Email verified`
      : `<i data-lucide="mail-warning" class="icon icon-sm"></i> Email not verified`;
    badge.title = verified
      ? "Your email address has been verified."
      : "Check your inbox for the verification link.";
    resendButton.hidden = verified;
    refreshIcons(badge);
  }

  function syncShell(name) {
    const initials = getInitials(name);
    const first = name.split(" ")[0];
    document.querySelectorAll(".sidebar-user .avatar, .user-menu .avatar").forEach((avatar) => {
      avatar.textContent = initials;
    });
    document.querySelectorAll(".sidebar-user strong, .dropdown-header strong").forEach((element) => {
      element.textContent = name;
    });
    document.querySelectorAll(".user-menu-name").forEach((element) => {
      element.textContent = first;
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    setFormMessage(form, "");
    const fullName = nameInput.value.trim();
    const error = validateFullName(fullName);
    if (error) {
      applyFieldError(form, "fullName", error);
      nameInput.focus();
      return;
    }
    applyFieldError(form, "fullName", "");

    try {
      buttonLoading(saveButton, true, "Saving…");
      await updateUserProfile(state.user.uid, { fullName });
      await updateDisplayName(fullName).catch((authError) => {
        console.warn("Auth display name could not be updated.", authError);
      });
      state.profile.fullName = fullName;
      state.profile.updatedAt = new Date();
      renderSummary();
      syncShell(fullName);
      setFormMessage(form, "Your profile has been updated.", "success");
      toast.success("Profile updated.");
    } catch (error) {
      console.error(error);
      setFormMessage(form, "Could not save your profile. Please try again.", "error");
      toast.error("Could not save your profile.");
    } finally {
      buttonLoading(saveButton, false);
    }
  }

  function handleReset(event) {
    event.preventDefault();
    nameInput.value = state.profile?.fullName || "";
    applyFieldError(form, "fullName", "");
    setFormMessage(form, "");
  }

  async function handleResend() {
    try {
      buttonLoading(resendButton, true, "Sending…");
      await resendVerificationEmail();
      toast.success("Verification email sent. Check your inbox.");
    } catch (error) {
      console.error(error);
      toast.error(error.message || "Could not send the verification email.");
    } finally {
      buttonLoading(resendButton, false);
    }
  }

  async function init() {
    const session = await initProtectedPage({
      active: "profile",
      title: "Profile",
      subtitle: "Your account details"
    });
    if (!session || signal.aborted) return;
    state.user = session.user;
    state.profile = session.profile || {};

    renderSummary();
    refreshIcons(document);

    form.addEventListener("submit", handleSave);
    form.addEventListener("reset", handleReset);
    nameInput.addEventListener("input", () => applyFieldError(form, "fullName", ""));
    resendButton.addEventListener("click", handleResend);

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
