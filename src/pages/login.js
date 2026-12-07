import { initGoogle } from "../components/google.js";
import { authErrorMessage, getRedirectTarget, loginUser } from "../services/auth.service.js";
import { toast } from "../components/toast.js";
import { buttonLoading } from "../components/loader.js";
import { redirectIfAuthenticated } from "../utils/auth-guard.js";
import { initTheme } from "../utils/theme.js";
import { refreshIcons } from "../utils/icons.js";
import { initCurrentYear, initPasswordToggles, initThemeToggle } from "../utils/ui-init.js";
import { getQueryParam } from "../utils/helpers.js";
import {
  applyFieldError,
  setFormMessage,
  validateEmail
} from "../utils/validators.js";

const form = document.getElementById("loginForm");
const submitButton = document.getElementById("loginSubmit");

function readForm() {
  return {
    email: form.email.value.trim(),
    password: form.password.value,
    remember: form.remember.checked
  };
}

function validate(values) {
  const errors = {};
  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;
  if (!values.password) errors.password = "Password is required.";
  return errors;
}

function showErrors(errors) {
  form.querySelectorAll(".form-error").forEach((el) => {
    el.textContent = "";
    el.hidden = true;
  });
  form.querySelectorAll(".form-control").forEach((input) => input.classList.remove("is-invalid"));
  Object.entries(errors).forEach(([field, message]) => applyFieldError(form, field, message));
  const firstInvalid = form.querySelector(".is-invalid");
  firstInvalid?.focus();
}

async function handleSubmit(event) {
  event.preventDefault();
  setFormMessage(form, "");
  const values = readForm();
  const errors = validate(values);
  if (Object.keys(errors).length) {
    showErrors(errors);
    return;
  }
  showErrors({});
  try {
    buttonLoading(submitButton, true, "Signing in…");
    await loginUser(values);
    toast.success("Welcome back! Loading your dashboard.");
    window.location.replace(getRedirectTarget());
  } catch (error) {
    const message = authErrorMessage(error);
    setFormMessage(form, message, "error");
    if (error?.code === "auth/invalid-email" || error?.code === "auth/user-not-found") {
      applyFieldError(form, "email", message);
    } else if (error?.code === "auth/wrong-password" || error?.code === "auth/invalid-credential") {
      applyFieldError(form, "password", "Incorrect email or password.");
    }
    buttonLoading(submitButton, false);
  }
}

async function main() {
  initTheme();
  initThemeToggle();
  initCurrentYear();
  initPasswordToggles();
  refreshIcons(document);

  const prefill = getQueryParam("email");
  if (prefill && form) form.email.value = prefill;

  if (await redirectIfAuthenticated()) return;
  if (!form) return;
  if (getQueryParam("deleted")) {
    setFormMessage(form, "Your account and all associated data have been deleted.", "success");
  }
  initGoogle(form, submitButton);
  form.addEventListener("submit", handleSubmit);
  form.querySelectorAll(".form-control").forEach((input) => {
    input.addEventListener("input", () => {
      applyFieldError(form, input.name, "");
      setFormMessage(form, "");
    });
  });
}

main();
