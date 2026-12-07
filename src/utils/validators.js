import { isValidAmountPaise, parseAmountToPaise } from "./currency.js";
import { parseDateInput } from "./date.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email) {
  if (!email || !email.trim()) return "Email is required.";
  if (!EMAIL_RE.test(email.trim())) return "Enter a valid email address.";
  return "";
}

export function validatePassword(password) {
  if (!password) return "Password is required.";
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(password)) return "Password must include at least one letter.";
  if (!/[0-9]/.test(password)) return "Password must include at least one number.";
  return "";
}

export function validatePasswordConfirm(password, confirm) {
  if (!confirm) return "Please confirm your password.";
  if (password !== confirm) return "Passwords do not match.";
  return "";
}

export function validateFullName(name) {
  if (!name || !name.trim()) return "Full name is required.";
  if (name.trim().length < 2) return "Full name must be at least 2 characters.";
  if (name.trim().length > 80) return "Full name must be 80 characters or fewer.";
  return "";
}

export function validateExpenseTitle(title) {
  if (!title || !title.trim()) return "Expense title is required.";
  if (title.trim().length > 120) return "Title must be 120 characters or fewer.";
  return "";
}

export function validateAmount(value) {
  if (value === "" || value === null || value === undefined) return "Amount is required.";
  const paise = parseAmountToPaise(value);
  if (!Number.isFinite(paise) || paise <= 0) return "Amount must be greater than zero.";
  if (!isValidAmountPaise(paise)) return "Amount is too large.";
  return "";
}

export function validateDate(value) {
  if (!value) return "Date is required.";
  if (!parseDateInput(value)) return "Enter a valid date.";
  return "";
}

export function validateCategory(categoryId) {
  if (!categoryId) return "Select a category.";
  return "";
}

export function validateDescription(description, max = 500) {
  if (description && description.length > max) return `Description must be ${max} characters or fewer.`;
  return "";
}

export function validateCategoryName(name) {
  if (!name || !name.trim()) return "Category name is required.";
  if (name.trim().length > 40) return "Category name must be 40 characters or fewer.";
  return "";
}

export function validateSavingsGoal({ goalName, targetAmount, targetDate, description }) {
  const errors = {};
  if (!goalName || !goalName.trim()) errors.goalName = "Goal name is required.";
  else if (goalName.trim().length > 80) errors.goalName = "Goal name must be 80 characters or fewer.";
  const targetError = validateAmount(targetAmount);
  if (targetError) errors.targetAmount = targetError;
  if (!targetDate) errors.targetDate = "Target date is required.";
  else if (!parseDateInput(targetDate)) errors.targetDate = "Enter a valid target date.";
  else if (parseDateInput(targetDate) < new Date(new Date().toDateString())) {
    errors.targetDate = "Target date cannot be in the past.";
  }
  if (description && description.length > 500) errors.description = "Description must be 500 characters or fewer.";
  return errors;
}

export function validateContribution({ amount, date, notes }) {
  const errors = {};
  const amountError = validateAmount(amount);
  if (amountError) errors.amount = amountError;
  if (!date) errors.date = "Contribution date is required.";
  else if (!parseDateInput(date)) errors.date = "Enter a valid contribution date.";
  if (notes && notes.length > 300) errors.notes = "Notes must be 300 characters or fewer.";
  return errors;
}

export function applyFieldError(form, fieldName, message) {
  const field = form.querySelector(`[name="${fieldName}"]`);
  if (!field) return;
  const wrapper = field.closest(".form-field");
  const errorEl = wrapper?.querySelector(".form-error");
  field.classList.toggle("is-invalid", Boolean(message));
  field.setAttribute("aria-invalid", message ? "true" : "false");
  if (errorEl) {
    errorEl.textContent = message || "";
    errorEl.hidden = !message;
  }
}

export function clearFieldErrors(form) {
  form.querySelectorAll(".is-invalid").forEach((el) => {
    el.classList.remove("is-invalid");
    el.setAttribute("aria-invalid", "false");
  });
  form.querySelectorAll(".form-error").forEach((el) => {
    el.textContent = "";
    el.hidden = true;
  });
}

export function showFormErrors(form, errors) {
  clearFieldErrors(form);
  Object.entries(errors).forEach(([field, message]) => {
    if (message) applyFieldError(form, field, message);
  });
  const firstInvalid = form.querySelector(".is-invalid");
  firstInvalid?.focus();
}

export function setFormMessage(form, message, type = "error") {
  const box = form.querySelector("[data-form-message]")
    || form.parentElement?.querySelector("[data-form-message]")
    || document.querySelector("[data-form-message]");
  if (!box) return;
  box.hidden = !message;
  box.textContent = message || "";
  box.className = `form-message ${type}`;
}
