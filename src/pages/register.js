import { initGoogle } from "../components/google.js";
import { authErrorMessage, registerUser } from "../services/auth.service.js";
import { toast } from "../components/toast.js";
import { buttonLoading } from "../components/loader.js";
import { redirectIfAuthenticated } from "../utils/auth-guard.js";
import { initTheme } from "../utils/theme.js";
import { refreshIcons } from "../utils/icons.js";
import { initCurrentYear, initPasswordToggles, initThemeToggle } from "../utils/ui-init.js";
import {
  applyFieldError,
  clearFieldErrors,
  setFormMessage,
  validateEmail,
  validateFullName,
  validatePassword,
  validatePasswordConfirm
} from "../utils/validators.js";

const form = document.getElementById("registerForm");
const submitButton = document.getElementById("registerSubmit");
const passwordInput = document.getElementById("registerPassword");
const strengthBars = document.querySelectorAll("#passwordStrength span");

function passwordScore(password) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(4, score);
}

function renderStrength(password) {
  if (!strengthBars.length) return;
  const score = passwordScore(password);
  const level = score >= 3 ? "is-strong" : score >= 2 ? "is-medium" : "is-weak";
  strengthBars.forEach((bar, index) => {
    bar.className = password && index < score ? level : "";
  });
}

function readForm() {
  return {
    fullName: form.fullName.value.trim(),
    email: form.email.value.trim(),
    password: form.password.value,
    confirmPassword: form.confirmPassword.value
  };
}

function validate(values) {
  const errors = {};
  const nameError = validateFullName(values.fullName);
  if (nameError) errors.fullName = nameError;
  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;
  const passwordError = validatePassword(values.password);
  if (passwordError) errors.password = passwordError;
  const confirmError = validatePasswordConfirm(values.password, values.confirmPassword);
  if (confirmError) errors.confirmPassword = confirmError;
  return errors;
}

function showErrors(errors) {
  clearFieldErrors(form);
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
    buttonLoading(submitButton, true, "Creating account…");
    await registerUser(values);
    toast.success("Account created. A verification email is on its way.");
    window.location.replace("dashboard.html");
  } catch (error) {
    const message = authErrorMessage(error);
    setFormMessage(form, message, "error");
    if (error?.code === "auth/email-already-in-use") {
      applyFieldError(form, "email", message);
    } else if (error?.code === "auth/weak-password") {
      applyFieldError(form, "password", message);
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

  if (await redirectIfAuthenticated()) return;
  if (!form) return;

  passwordInput?.addEventListener("input", () => renderStrength(passwordInput.value));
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
