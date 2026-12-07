import { authErrorMessage, sendResetEmail } from "../services/auth.service.js";
import { toast } from "../components/toast.js";
import { buttonLoading } from "../components/loader.js";
import { initTheme } from "../utils/theme.js";
import { refreshIcons } from "../utils/icons.js";
import { initCurrentYear, initThemeToggle } from "../utils/ui-init.js";
import { applyFieldError, setFormMessage, validateEmail } from "../utils/validators.js";

const form = document.getElementById("forgotForm");
const submitButton = document.getElementById("resetSubmit");
const formSection = document.getElementById("forgotFormSection");
const successSection = document.getElementById("forgotSuccessSection");
const sentEmail = document.getElementById("sentEmail");

async function handleSubmit(event) {
  event.preventDefault();
  setFormMessage(form, "");
  const email = form.email.value.trim();
  const emailError = validateEmail(email);
  if (emailError) {
    applyFieldError(form, "email", emailError);
    form.email.focus();
    return;
  }
  applyFieldError(form, "email", "");
  try {
    buttonLoading(submitButton, true, "Sending link…");
    await sendResetEmail(email);
    sentEmail.textContent = email;
    formSection.hidden = true;
    successSection.hidden = false;
    successSection.querySelector(".auth-success")?.scrollIntoView({ behavior: "smooth", block: "center" });
    toast.success("Password reset email sent. Check your inbox.");
    refreshIcons(successSection);
  } catch (error) {
    setFormMessage(form, authErrorMessage(error), "error");
    buttonLoading(submitButton, false);
  }
}

function main() {
  initTheme();
  initThemeToggle();
  initCurrentYear();
  refreshIcons(document);
  if (!form) return;
  form.addEventListener("submit", handleSubmit);
  form.querySelectorAll(".form-control").forEach((input) => {
    input.addEventListener("input", () => {
      applyFieldError(form, input.name, "");
      setFormMessage(form, "");
    });
  });
}

main();
