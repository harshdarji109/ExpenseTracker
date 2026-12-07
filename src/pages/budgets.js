
import {
  buildBudgetOverview,
  deleteBudget,
  getMonthBudgets,
  setBudget
} from "../services/budget.service.js";
import { getCategories } from "../services/category.service.js";
import { getExpensesInRange } from "../services/expense.service.js";
import { groupExpensesByCategory } from "../services/report.service.js";
import { currencySymbol, formatCurrency, formatPaiseInput, parseAmountToPaise } from "../utils/currency.js";
import {
  formatMonthYear,
  getMonthRange,
  parseMonthInput,
  toMonthInputValue
} from "../utils/date.js";
import { emitDataChanged, escapeHtml } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { buttonLoading, emptyState } from "../components/loader.js";
import { confirmDialog, openModal } from "../components/modal.js";
import { toast } from "../components/toast.js";
import { applyFieldError, validateAmount } from "../utils/validators.js";

export function mount({ initProtectedPage, byId, signal }) {
  const monthInput = byId("budgetMonth");
  const budgetGrid = byId("budgetGrid");

  const state = {
    user: null,
    currency: "INR",
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    categories: [],
    categoryMap: new Map(),
    expenses: [],
    budgets: [],
    overview: null
  };

  function money(paise) {
    return formatCurrency(paise, state.currency);
  }

  function chunkStatus(status) {
    if (status === "exceeded") return "is-danger";
    if (status === "warning") return "is-warning";
    return "";
  }

  function overallStatus() {
    if (!state.overview) return "not-set";
    if (state.overview.overallAllocated) return state.overview.overall.status;
    if (state.overview.categoryAllocated) {
      if (state.overview.utilization >= 100) return "exceeded";
      if (state.overview.utilization >= 80) return "warning";
      return "safe";
    }
    return "not-set";
  }

  function statusLabel(status) {
    if (status === "exceeded") return "Exceeded";
    if (status === "warning") return "Warning";
    if (status === "safe") return "On track";
    return "No budget";
  }

  function renderHero() {
    const overview = state.overview;
    if (!overview) return;
    const allocated = overview.effectiveAllocated;
    const spent = overview.totalSpent;
    const remaining = allocated ? allocated - spent : null;
    const status = overallStatus();
    const utilization = overview.utilization;
    const percentCapped = Math.min(utilization, 100);

    byId("heroMonth").textContent = formatMonthYear(state.year, state.month);
    byId("heroAllocated").textContent = allocated ? money(allocated) : "Not set";
    byId("heroSpent").textContent = money(spent);
    byId("heroRemaining").textContent = remaining === null ? "—" : money(Math.abs(remaining));
    byId("heroRemaining").classList.toggle("is-danger", remaining !== null && remaining < 0);
    byId("heroUtilization").textContent = allocated ? `${utilization}%` : "—";
    byId("heroProgress").style.width = `${percentCapped}%`;
    byId("heroProgress").className = `progress-bar ${chunkStatus(status)}`;
    byId("heroPercent").textContent = allocated ? `${utilization}% of budget used` : "No budget allocated";

    const statusText = byId("heroStatusText");
    if (status === "not-set") {
      statusText.textContent = "No budget set for this month yet. Set an overall budget or add category limits.";
    } else if (status === "exceeded") {
      statusText.textContent = `You have exceeded this month's budget by ${money(Math.abs(remaining))}. Consider reducing spending.`;
    } else if (status === "warning") {
      statusText.textContent = `You have used ${utilization}% of your monthly budget. You are close to the limit.`;
    } else {
      statusText.textContent = `You are on track. ${remaining !== null ? `${money(remaining)} remains` : "Keep logging expenses"}.`;
    }

    const removeButton = byId("removeOverall");
    removeButton.hidden = !overview.overallBudget;
    byId("editOverall").innerHTML = `<i data-lucide="pencil" class="icon"></i> ${overview.overallBudget ? "Edit overall" : "Set overall"}`;
    refreshIcons(byId("editOverall"));

    const alertsContainer = byId("budgetAlerts");
    if (!overview.alerts.length) {
      alertsContainer.innerHTML = overview.effectiveAllocated
        ? `<div class="alert-item is-safe">
            <span class="alert-icon"><i data-lucide="circle-check" class="icon"></i></span>
            <span class="alert-content"><span class="alert-title">Every budget is healthy</span><span class="alert-text">No category has crossed the 80% warning threshold this month.</span></span>
          </div>`
        : "";
    } else {
      alertsContainer.innerHTML = `<div class="alert-list">${overview.alerts.map((alert) => `
        <div class="alert-item ${alert.status === "exceeded" ? "is-danger" : ""}">
          <span class="alert-icon"><i data-lucide="${alert.status === "exceeded" ? "triangle-alert" : "bell"}" class="icon"></i></span>
          <span class="alert-content">
            <span class="alert-title">${escapeHtml(alert.label)} — ${statusLabel(alert.status)}</span>
            <span class="alert-text">${alert.utilization}% used · ${money(alert.spentPaise)} of ${money(alert.allocatedPaise)}</span>
          </span>
          <span class="alert-value ${alert.status === "exceeded" ? "text-danger" : ""}">
            ${alert.status === "exceeded" ? `+${money(alert.overspendPaise)}` : `${money(alert.remainingPaise)} left`}
          </span>
        </div>
      `).join("")}</div>`;
    }
    refreshIcons(alertsContainer);
  }

  function budgetCard(item) {
    return `
      <article class="budget-card is-${item.status}">
        <div class="budget-card-header">
          <span class="category-icon" style="--cat-color: ${escapeHtml(item.categoryColor)}; width: 36px; height: 36px">
            <i data-lucide="${escapeHtml(item.categoryIcon)}" class="icon"></i>
          </span>
          <span class="budget-card-name">${escapeHtml(item.categoryName)}</span>
          <div class="budget-actions">
            <button class="icon-btn icon-btn-sm" type="button" data-edit="${escapeHtml(item.categoryId)}" aria-label="Edit budget for ${escapeHtml(item.categoryName)}">
              <i data-lucide="pencil" class="icon"></i>
            </button>
            <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" data-remove="${escapeHtml(item.categoryId)}" aria-label="Remove budget for ${escapeHtml(item.categoryName)}">
              <i data-lucide="trash-2" class="icon"></i>
            </button>
          </div>
        </div>
        <div class="progress">
          <span class="progress-bar ${chunkStatus(item.status)}" style="width: ${item.percentCapped}%"></span>
        </div>
        <div class="budget-card-numbers">
          <span>Spent <strong>${money(item.spentPaise)}</strong></span>
          <span>Budget <strong>${money(item.allocatedPaise)}</strong></span>
        </div>
        <div class="budget-card-footer">
          <span class="badge ${item.status === "exceeded" ? "badge-danger" : item.status === "warning" ? "badge-warning" : "badge-success"}">${statusLabel(item.status)}</span>
          <span>${item.status === "exceeded"
            ? `<span class="text-danger">${money(item.overspendPaise)} over</span>`
            : `${money(item.remainingPaise)} left`}</span>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    const items = state.overview?.categoryBudgets || [];
    if (!items.length) {
      budgetGrid.innerHTML = emptyState({
        icon: "wallet",
        title: "No category budgets yet",
        message: "Add limits for the categories where you want more control.",
        action: `<button class="btn btn-primary btn-sm" type="button" data-add-budget><i data-lucide="plus" class="icon"></i> Add category budget</button>`
      });
      budgetGrid.style.display = "block";
      refreshIcons(budgetGrid);
      return;
    }
    budgetGrid.style.display = "";
    budgetGrid.innerHTML = items.map(budgetCard).join("");
    refreshIcons(budgetGrid);
  }

  function suggestionRows() {
    const budgeted = new Set(
      state.overview?.categoryBudgets.map((item) => item.categoryId) || []
    );
    const groups = groupExpensesByCategory(state.expenses, state.categories);
    return groups
      .filter((group) => !budgeted.has(group.categoryId) && group.totalPaise > 0)
      .slice(0, 3)
      .map((group) => ({
        ...group,
        suggestedPaise: Math.max(50000, Math.ceil(group.totalPaise / 100000) * 100000)
      }));
  }

  function renderSuggestions() {
    const card = byId("suggestionsCard");
    const list = byId("suggestionList");
    const suggestions = suggestionRows();
    if (!suggestions.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    list.innerHTML = suggestions.map((item) => `
      <div class="recent-item">
        <span class="recent-icon" style="background: ${escapeHtml(item.color)}1a; color: ${escapeHtml(item.color)}">
          <i data-lucide="${escapeHtml(item.icon)}" class="icon"></i>
        </span>
        <span class="recent-info">
          <span class="recent-title">${escapeHtml(item.name)}</span>
          <span class="recent-meta">Spent ${money(item.totalPaise)} this month without a budget</span>
        </span>
        <button class="btn btn-outline btn-sm" type="button" data-suggest="${escapeHtml(item.categoryId)}" data-amount="${item.suggestedPaise}">
          Set ${money(item.suggestedPaise)}
        </button>
      </div>
    `).join("");
    refreshIcons(list);
  }

  function render() {
    renderHero();
    renderGrid();
    renderSuggestions();
  }

  function availableCategories(selectedId = null) {
    const budgeted = new Set(state.budgets.filter((budget) => budget.categoryId).map((budget) => budget.categoryId));
    return state.categories.filter((category) => {
      if (category.id === selectedId) return true;
      if (category.isArchived) return false;
      return !budgeted.has(category.id);
    });
  }

  function openBudgetModal({ categoryId = null, amountPaise = null, overall = false, suggested = false } = {}) {
    const existing = overall
      ? state.budgets.find((budget) => !budget.categoryId)
      : state.budgets.find((budget) => budget.categoryId === categoryId);
    const isEdit = Boolean(existing);
    const selectedCategory = categoryId || existing?.categoryId || "";
    const amount = amountPaise ?? existing?.budgetAmountPaise ?? 0;
    const categoryOptions = availableCategories(selectedCategory);

    const body = `
      <form id="budgetForm" novalidate>
        <div class="form-grid">
          ${overall ? "" : `
            <div class="form-field span-2">
              <label for="budgetCategory">Category *</label>
              <select class="form-control" id="budgetCategory" name="categoryId" ${isEdit ? "disabled" : ""}>
                <option value="">Select a category</option>
                ${categoryOptions.map((category) => `<option value="${escapeHtml(category.id)}" ${category.id === selectedCategory ? "selected" : ""}>${escapeHtml(category.categoryName)}</option>`).join("")}
              </select>
              <span class="form-error" hidden></span>
            </div>
          `}
          <div class="form-field span-2">
            <label for="budgetAmount">${overall ? "Overall monthly budget" : "Category budget amount"} *</label>
            <div class="input-group">
              <span class="input-prefix">${escapeHtml(currencySymbol(state.currency))}</span>
              <input class="form-control" type="text" id="budgetAmount" name="amount" inputmode="decimal" placeholder="0.00" value="${amount ? escapeHtml(formatPaiseInput(amount)) : ""}" required />
            </div>
            <span class="form-hint">${overall
              ? "This limit is compared with all expenses in the selected month."
              : "The limit applies only to expenses in the selected category."}</span>
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field span-2">
            <div class="alert-item is-safe" style="align-items: center">
              <span class="alert-icon"><i data-lucide="info" class="icon"></i></span>
              <span class="alert-content"><span class="alert-text">You will receive alerts at 80% and 100% of this budget. ${suggested ? "The amount is pre-filled from this month's spending." : ""}</span></span>
            </div>
          </div>
        </div>
      </form>
    `;

    const modal = openModal({
      title: overall ? (isEdit ? "Edit overall budget" : "Set overall budget") : (isEdit ? "Edit category budget" : "Add category budget"),
      subtitle: `${formatMonthYear(state.year, state.month)} · ${overall ? "All spending" : "One category"}`,
      body,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="button" data-save>${isEdit ? "Save budget" : "Set budget"}</button>
      `
    });

    const form = modal.element.querySelector("#budgetForm");
    const saveButton = modal.element.querySelector("[data-save]");
    const amountInput = form.elements.amount;
    const categorySelect = form.elements.categoryId;

    modal.element.querySelector("[data-cancel]")?.addEventListener("click", () => modal.close(false));
    saveButton.addEventListener("click", () => form.requestSubmit());
    form.querySelectorAll("input, select").forEach((input) => {
      input.addEventListener("input", () => applyFieldError(form, input.name, ""));
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const chosenCategory = overall ? null : (categorySelect?.value || "");
      let hasError = false;
      if (!overall && !chosenCategory) {
        applyFieldError(form, "categoryId", "Select a category.");
        hasError = true;
      }
      const amountError = validateAmount(amountInput.value);
      if (amountError) {
        applyFieldError(form, "amount", amountError);
        hasError = true;
      }
      if (hasError) return;

      try {
        buttonLoading(saveButton, true, "Saving…");
        await setBudget(state.user.uid, {
          year: state.year,
          month: state.month,
          categoryId: chosenCategory,
          amountPaise: parseAmountToPaise(amountInput.value)
        });
        toast.success("Budget saved.");
        modal.close(true);
        emitDataChanged({ type: "budget-saved" });
        await loadData();
      } catch (error) {
        console.error(error);
        toast.error("Could not save the budget. Please try again.");
        buttonLoading(saveButton, false);
      }
    });

    amountInput.focus();
    refreshIcons(modal.root);
  }

  async function removeBudget(categoryId, label) {
    const confirmed = await confirmDialog({
      title: "Remove budget?",
      message: `The budget for “${label}” in ${formatMonthYear(state.year, state.month)} will be removed. Expenses are not affected.`,
      confirmText: "Remove budget",
      danger: true
    });
    if (!confirmed) return;
    try {
      await deleteBudget(state.user.uid, { year: state.year, month: state.month, categoryId });
      toast.success("Budget removed.");
      emitDataChanged({ type: "budget-deleted" });
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error("Could not remove the budget. Please try again.");
    }
  }

  async function loadData() {
    budgetGrid.innerHTML = `<div class="skeleton-card"><span class="skeleton skeleton-circle"></span><span class="skeleton skeleton-line w-60"></span><span class="skeleton skeleton-line w-40"></span></div>`;
    const range = getMonthRange(state.year, state.month);
    const [budgets, categories, expenses] = await Promise.all([
      getMonthBudgets(state.user.uid, state.year, state.month),
      getCategories(state.user.uid),
      getExpensesInRange(state.user.uid, range.start, range.end, 3000)
    ]);
    state.budgets = budgets;
    state.categories = categories;
    state.categoryMap = new Map(categories.map((category) => [category.id, category]));
    state.expenses = expenses;
    state.overview = buildBudgetOverview(budgets, expenses, categories);
    render();
  }

  function setMonth(year, month) {
    state.year = year;
    state.month = month;
    monthInput.value = `${year}-${String(month).padStart(2, "0")}`;
  }

  function bindEvents() {
    const openAdd = () => openBudgetModal();
    byId("addBudgetButton").addEventListener("click", openAdd);
    byId("addBudgetButtonSecondary").addEventListener("click", openAdd);
    byId("editOverall").addEventListener("click", () => {
      openBudgetModal({ overall: true, amountPaise: state.overview?.overallBudget?.budgetAmountPaise || null });
    });
    byId("removeOverall").addEventListener("click", () => removeBudget(null, "Overall monthly budget"));
    byId("prevMonth").addEventListener("click", () => {
      const date = new Date(state.year, state.month - 2, 1);
      setMonth(date.getFullYear(), date.getMonth() + 1);
      loadData();
    });
    byId("nextMonth").addEventListener("click", () => {
      const date = new Date(state.year, state.month, 1);
      setMonth(date.getFullYear(), date.getMonth() + 1);
      loadData();
    });
    byId("currentMonth").addEventListener("click", () => {
      const now = new Date();
      setMonth(now.getFullYear(), now.getMonth() + 1);
      loadData();
    });
    monthInput.addEventListener("change", () => {
      const parsed = parseMonthInput(monthInput.value);
      if (!parsed) {
        monthInput.value = `${state.year}-${String(state.month).padStart(2, "0")}`;
        return;
      }
      setMonth(parsed.year, parsed.month);
      loadData();
    });
    budgetGrid.addEventListener("click", (event) => {
      if (event.target.closest("[data-add-budget]")) {
        openBudgetModal();
        return;
      }
      const edit = event.target.closest("[data-edit]");
      if (edit) {
        const item = state.overview?.categoryBudgets.find((budget) => budget.categoryId === edit.dataset.edit);
        openBudgetModal({
          categoryId: edit.dataset.edit,
          amountPaise: item?.allocatedPaise || null
        });
        return;
      }
      const remove = event.target.closest("[data-remove]");
      if (remove) {
        const item = state.overview?.categoryBudgets.find((budget) => budget.categoryId === remove.dataset.remove);
        removeBudget(remove.dataset.remove, item?.categoryName || "this category");
      }
    });
    byId("suggestionList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-suggest]");
      if (!button) return;
      openBudgetModal({
        categoryId: button.dataset.suggest,
        amountPaise: Number(button.dataset.amount) || null,
        suggested: true
      });
    });
  }

  async function init() {
    const session = await initProtectedPage({
      active: "budgets",
      title: "Budgets",
      subtitle: "Plan spending with monthly limits"
    });
    if (!session || signal.aborted) return;
    state.user = session.user;
    state.currency = session.profile?.currency || "INR";
    setMonth(state.year, state.month);
    bindEvents();

    try {
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error("Could not load your budgets. Please try again.");
      budgetGrid.style.display = "block";
      budgetGrid.innerHTML = emptyState({
        icon: "wifi-off",
        title: "Budgets unavailable",
        message: "Check your connection and refresh the page.",
        action: `<button class="btn btn-primary btn-sm" type="button" onclick="window.location.reload()">Retry</button>`
      });
      refreshIcons(budgetGrid);
    }
  }

  return init();
}
