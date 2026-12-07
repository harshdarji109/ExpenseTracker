import { wallets } from "../services/ledger.service.js";

import { getCategories } from "../services/category.service.js";
import { createExpense, getExpense, updateExpense } from "../services/expense.service.js";
import { currencySymbol, formatCurrency, parseAmountToPaise } from "../utils/currency.js";
import { parseDateInput, toDateInputValue } from "../utils/date.js";
import { emitDataChanged, escapeHtml, getQueryParam } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { PAYMENT_METHODS } from "../utils/constants.js";
import { buttonLoading } from "../components/loader.js";
import { toast } from "../components/toast.js";
import {
  applyFieldError,
  clearFieldErrors,
  setFormMessage,
  validateAmount,
  validateCategory,
  validateDate,
  validateDescription,
  validateExpenseTitle
} from "../utils/validators.js";

export function mount({ initProtectedPage, byId, signal, navigate }) {
  const form = byId("expenseForm");
  const saveButton = byId("saveExpenseButton");
  const heading = byId("formHeading");
  const subheading = byId("formSubheading");
  const categorySelect = byId("expenseCategory");
  const paymentSelect = byId("expensePayment");
  const amountInput = byId("expenseAmount");
  const amountPreview = byId("amountPreview");
  const currencyPrefix = byId("currencyPrefix");
  const description = byId("expenseDescription");
  const descriptionCount = byId("descriptionCount");
  const expenseId = getQueryParam("id");

  const state = {
    user: null,
    currency: "INR",
    categories: [],
    editing: Boolean(expenseId),
    loaded: false
  };

  function updateAmountPreview() {
    const paise = parseAmountToPaise(amountInput.value);
    amountPreview.textContent = formatCurrency(paise > 0 ? paise : 0, state.currency);
  }

  function updateDescriptionCount() {
    descriptionCount.textContent = `${description.value.length} / 500`;
  }

  function setDate(value) {
    byId("expenseDate").value = toDateInputValue(value);
  }

  function populateCategories(selectedId = categorySelect.value) {
    const options = state.categories
      .filter((category) => !category.isArchived || category.id === selectedId)
      .map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.categoryName)}${category.isArchived ? " (archived)" : ""}</option>`)
      .join("");
    categorySelect.innerHTML = `<option value="">Select a category</option>${options}`;
    if (selectedId) categorySelect.value = selectedId;
  }

  function populatePayments() {
    paymentSelect.innerHTML = PAYMENT_METHODS
      .map((method) => `<option value="${method.value}">${escapeHtml(method.label)}</option>`)
      .join("");
  }

  function readForm() {
    return {
      title: form.elements.title.value.trim(),
      amount: form.elements.amount.value.trim(),
      expenseDate: form.elements.expenseDate.value,
      categoryId: form.elements.categoryId.value,
      paymentMethod: form.elements.paymentMethod.value,
      description: form.elements.description.value.trim()
    };
  }

  function validate(values) {
    const errors = {};
    const titleError = validateExpenseTitle(values.title);
    if (titleError) errors.title = titleError;
    const amountError = validateAmount(values.amount);
    if (amountError) errors.amount = amountError;
    const dateError = validateDate(values.expenseDate);
    if (dateError) errors.expenseDate = dateError;
    const categoryError = validateCategory(values.categoryId);
    if (categoryError) errors.categoryId = categoryError;
    if (!values.paymentMethod) errors.paymentMethod = "Select a payment method.";
    const descriptionError = validateDescription(values.description);
    if (descriptionError) errors.description = descriptionError;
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
    if (!state.loaded) return;
    setFormMessage(form, "");
    const values = readForm();
    const errors = validate(values);
    if (Object.keys(errors).length) {
      showErrors(errors);
      return;
    }
    showErrors({});
    const payload = {
      title: values.title,
      amountPaise: parseAmountToPaise(values.amount),
      categoryId: values.categoryId,
      expenseDate: parseDateInput(values.expenseDate),
      paymentMethod: values.paymentMethod,
      walletId: form.elements.walletId.disabled ? undefined : form.elements.walletId.value,
      description: values.description
    };
    try {
      buttonLoading(saveButton, true, state.editing ? "Saving changes…" : "Saving expense…");
      if (state.editing) {
        await updateExpense(state.user.uid, expenseId, payload);
        toast.success("Expense updated.");
      } else {
        await createExpense(state.user.uid, payload);
        toast.success("Expense added.");
      }
      emitDataChanged({ type: "expense-saved" });
      if (!signal.aborted) navigate("expenses.html");
    } catch (error) {
      console.error(error);
      setFormMessage(form, "Could not save the expense. Check your connection and try again.", "error");
      toast.error("Could not save the expense.");
      buttonLoading(saveButton, false);
    }
  }

  async function loadExpense() {
    if (!expenseId) {
      state.loaded = true;
      return;
    }
    try {
      const [expense, categories] = await Promise.all([
        getExpense(state.user.uid, expenseId),
        getCategories(state.user.uid)
      ]);
      state.categories = categories;
      populateCategories(expense?.categoryId);
      if (!expense) {
        setFormMessage(form, "This expense no longer exists. It may have been deleted.", "error");
        saveButton.disabled = true;
        state.loaded = false;
        toast.warning("Expense not found.");
        return;
      }
      if (expense.walletId) {
        const select = form.elements.walletId;
        if (![...select.options].some(o => o.value === expense.walletId)) select.add(new Option("Archived wallet", expense.walletId));
        select.value = expense.walletId;
      }
      form.elements.title.value = expense.title || "";
      form.elements.amount.value = (Number(expense.amountPaise || 0) / 100).toFixed(2).replace(/\.00$/, "");
      setDate(expense.expenseDate || new Date());
      form.elements.categoryId.value = expense.categoryId || "";
      form.elements.paymentMethod.value = expense.paymentMethod || "upi";
      form.elements.description.value = expense.description || "";
      heading.textContent = "Edit expense";
      subheading.textContent = "Update the details below and save your changes.";
      saveButton.innerHTML = '<i data-lucide="save" class="icon"></i> Save changes';
      document.title = "Edit expense | Expense Tracker";
      updateAmountPreview();
      updateDescriptionCount();
      refreshIcons(saveButton);
      state.loaded = true;
    } catch (error) {
      console.error(error);
      setFormMessage(form, "Could not load this expense. Please try again.", "error");
      toast.error("Could not load the expense.");
      state.loaded = false;
    }
  }

  async function init() {
    const session = await initProtectedPage({
      active: "expenses",
      title: state.editing ? "Edit expense" : "Add expense",
      subtitle: state.editing ? "Update an existing transaction" : "Record a new transaction"
    });
    if (!session || signal.aborted) return;

    state.user = session.user;
    state.currency = session.profile?.currency || "INR";
    currencyPrefix.textContent = currencySymbol(state.currency);

    const walletLoad = wallets(state.user.uid).then(list => {
      for (const item of list) if (!item.archived) form.elements.walletId.add(new Option(item.title, item.id));
    }).catch(() => {
      form.elements.walletId.disabled = true;
      toast.warning("Wallet selection unavailable. Check Firestore rules.");
    });
    populatePayments();
    if (!state.editing) {
      try {
        state.categories = await getCategories(state.user.uid);
        populateCategories();
      } catch (error) {
        console.warn("Could not load categories", error);
        toast.error("Could not load your categories. Refresh the page to try again.");
      }
    }
    if (signal.aborted) return;
    if (!state.editing) setDate(new Date());
    updateAmountPreview();
    updateDescriptionCount();

    form.addEventListener("submit", handleSubmit);
    amountInput.addEventListener("input", updateAmountPreview);
    description.addEventListener("input", updateDescriptionCount);
    form.querySelectorAll("[data-date-offset]").forEach((button) => {
      button.addEventListener("click", () => {
        const date = new Date();
        date.setDate(date.getDate() + Number(button.dataset.dateOffset));
        setDate(date);
        applyFieldError(form, "expenseDate", "");
      });
    });
    form.querySelectorAll("input, select, textarea").forEach((input) => {
      input.addEventListener("input", () => {
        applyFieldError(form, input.name, "");
        setFormMessage(form, "");
      });
    });

    refreshIcons(document);
    await walletLoad;
    if (signal.aborted) return;
    await loadExpense();
    refreshIcons(document);
  }

  return init();
}
