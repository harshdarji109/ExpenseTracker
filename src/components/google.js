import { loginWithGoogle, authErrorMessage, getRedirectTarget } from "../services/auth.service.js";
import { setFormMessage } from "../utils/validators.js";

export function initGoogle(form, submit) {
  const button = form.querySelector("[data-google]");
  button.disabled = false;
  button.addEventListener("click", async () => {
    if (submit.disabled) return;
    setFormMessage(form, "");
    button.disabled = submit.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      await loginWithGoogle(form.elements.remember?.checked ?? true);
      window.location.replace(getRedirectTarget());
    } catch (error) {
      button.disabled = submit.disabled = false;
      button.removeAttribute("aria-busy");
      setFormMessage(form, authErrorMessage(error), "error");
    }
  });
}
