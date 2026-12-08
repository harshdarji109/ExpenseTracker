import { rate } from "../utils/rates.js";

import {
  deleteExpense,
  fetchExpensesForSearch,
  getExpensePage,
  getExpensesForExport,
  getFilteredCount
} from "../services/expense.service.js";
import { getCategories } from "../services/category.service.js";
import { buildCsvFileName } from "../services/report.service.js";
import { exportExpensesCsv } from "../utils/csv-export.js";
import { formatCurrency, fromPaise } from "../utils/currency.js";
import { formatDate, parseDateInput } from "../utils/date.js";
import { debounce, escapeHtml } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { EXPENSE_PAGE_SIZE, PAYMENT_METHODS, PAYMENT_METHOD_LABELS, SEARCH_SCAN_LIMIT } from "../utils/constants.js";
import { buttonLoading, emptyState, skeletonRows } from "../components/loader.js";
import { confirmDialog } from "../components/modal.js";
import { toast } from "../components/toast.js";

export function mount({ initProtectedPage, byId, signal }) {
  const form = byId("filtersForm");
  const searchInput = byId("searchInput");
  const categoryFilter = byId("categoryFilter");
  const paymentFilter = byId("paymentFilter");
  const fromDateInput = byId("fromDate");
  const toDateInput = byId("toDate");
  const sortFilter = byId("sortFilter");
  const tbody = byId("expensesTableBody");
  const pageMeta = byId("pageMeta");
  const paginationMeta = byId("paginationMeta");
  const prevPage = byId("prevPage");
  const nextPage = byId("nextPage");
  const pageIndicator = byId("pageIndicator");
  const searchNotice = byId("searchNotice");
  const exportButton = byId("exportButton");

  const state = {
    user: null,
    currency: "INR",
    categories: [],
    categoryMap: new Map(),
    filters: {},
    sort: "date-desc",
    pageIndex: 0,
    cursors: [null],
    lastVisible: null,
    hasMore: false,
    searchMode: false,
    searchResults: [],
    items: [],
    total: 0
  };

  function money(paise) {
    return formatCurrency(paise, state.currency);
  }

  function populateSelects() {
    if (categoryFilter) {
      categoryFilter.innerHTML = `<option value="">All categories</option>${state.categories
        .map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.categoryName)}${category.isArchived ? " (archived)" : ""}</option>`)
        .join("")}`;
    }
    if (paymentFilter) {
      paymentFilter.innerHTML = `<option value="">All methods</option>${PAYMENT_METHODS
        .map((method) => `<option value="${method.value}">${escapeHtml(method.label)}</option>`)
        .join("")}`;
    }
  }

  function gatherFilters() {
    const startRaw = fromDateInput.value;
    const endRaw = toDateInput.value;
    const startDate = startRaw ? parseDateInput(startRaw) : null;
    const endDate = endRaw ? parseDateInput(endRaw) : null;
    if (startRaw && !startDate) {
      toast.warning("Enter a valid start date.");
      return null;
    }
    if (endRaw && !endDate) {
      toast.warning("Enter a valid end date.");
      return null;
    }
    if (startDate && endDate && startDate > endDate) {
      toast.warning("The start date must be before the end date.");
      return null;
    }
    return {
      search: searchInput.value.trim(),
      categoryId: categoryFilter.value || "",
      paymentMethod: paymentFilter.value || "",
      startDate: startDate || null,
      endDate: endDate || null
    };
  }

  function serverFilters() {
    const { search, ...rest } = state.filters;
    return rest;
  }

  function matchesSearch(expense, term) {
    const category = state.categoryMap.get(expense.categoryId);
    const haystack = [
      expense.title,
      expense.description,
      category?.categoryName || "Uncategorized",
      PAYMENT_METHOD_LABELS[expense.paymentMethod] || "",
      formatDate(expense.expenseDate),
      fromPaise(expense.amountPaise).toFixed(2), (fromPaise(expense.amountPaise) * (rate(state.currency) || 1)).toFixed(2)
    ].join(" ").toLowerCase();
    return haystack.includes(term);
  }

  async function loadServerPage() {
    const filters = serverFilters();
    const cursor = state.cursors[state.pageIndex] || null;
    const count = getFilteredCount(state.user.uid, filters).catch(() => null);
    const page = await getExpensePage(state.user.uid, {
      filters,
      sort: state.sort,
      pageSize: EXPENSE_PAGE_SIZE,
      cursor
    });
    state.items = page.items;
    state.lastVisible = page.lastVisible;
    state.hasMore = page.hasMore;
    state.total = await count;
    if (state.total == null) {

      state.total = state.pageIndex * EXPENSE_PAGE_SIZE + page.items.length + (page.hasMore ? 1 : 0);
    }
  }

  async function loadSearchPage() {
    const filters = serverFilters();
    const scanned = await fetchExpensesForSearch(state.user.uid, { filters, sort: state.sort });
    const term = state.filters.search.toLowerCase();
    const filtered = scanned.filter((expense) => matchesSearch(expense, term));
    state.searchResults = filtered;
    state.total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(filtered.length / EXPENSE_PAGE_SIZE));
    if (state.pageIndex > totalPages - 1) state.pageIndex = totalPages - 1;
    const start = state.pageIndex * EXPENSE_PAGE_SIZE;
    state.items = filtered.slice(start, start + EXPENSE_PAGE_SIZE);
    state.hasMore = state.pageIndex < totalPages - 1;
    state.lastVisible = null;
  }

  async function loadPage({ categoriesReady, reset = false } = {}) {
    if (reset) {
      state.pageIndex = 0;
      state.cursors = [null];
    }
    tbody.innerHTML = skeletonRows(6, 4);
    state.searchMode = Boolean(state.filters.search);
    searchNotice.hidden = !state.searchMode;
    try {
      if (state.searchMode) await loadSearchPage();
      else await Promise.all([loadServerPage(), categoriesReady]);
      renderTable();
      renderPagination();
    } catch (error) {
      console.error(error);
      state.items = [];
      state.total = 0;
      tbody.innerHTML = `<tr><td colspan="6">${emptyState({
        icon: "wifi-off",
        title: "Could not load expenses",
        message: "Check your connection and try again.",
        action: `<button class="btn btn-primary btn-sm" type="button" data-retry>Retry</button>`
      })}</td></tr>`;
      refreshIcons(tbody);
      toast.error("Could not load expenses. Please try again.");
    }
  }

  function renderTable() {
    if (!state.items.length) {
      tbody.innerHTML = `<tr><td colspan="6">${emptyState({
        icon: "receipt-text",
        title: state.filters.search ? "No matching expenses" : "No expenses found",
        message: state.filters.search
          ? `Nothing matched “${escapeHtml(state.filters.search)}”. Try a different search or clear your filters.`
          : "Add your first expense or adjust the filters to see results.",
        action: `<a class="btn btn-primary btn-sm" href="expense-form.html"><i data-lucide="plus" class="icon"></i> Add expense</a>`
      })}</td></tr>`;
      refreshIcons(tbody);
      return;
    }

    tbody.innerHTML = state.items.map((expense) => {
      const category = state.categoryMap.get(expense.categoryId);
      const color = category?.color || "#64748B";
      return `
        <tr>
          <td class="cell-primary" data-label="Expense">
            <div class="table-primary">
              <span class="table-icon" style="background: ${escapeHtml(color)}1a; color: ${escapeHtml(color)}">
                <i data-lucide="${escapeHtml(category?.icon || "circle-ellipsis")}" class="icon"></i>
              </span>
              <span>
                <span class="table-title">${escapeHtml(expense.title)}</span>
                <span class="table-sub">${escapeHtml(expense.description || PAYMENT_METHOD_LABELS[expense.paymentMethod] || "No notes")}</span>
              </span>
            </div>
          </td>
          <td data-label="Category">
            <span class="badge badge-neutral">
              <span class="status-dot" style="background: ${escapeHtml(color)}"></span>
              ${escapeHtml(category?.categoryName || "Uncategorized")}
            </span>
          </td>
          <td data-label="Date">${formatDate(expense.expenseDate)}</td>
          <td data-label="Payment">${escapeHtml(PAYMENT_METHOD_LABELS[expense.paymentMethod] || "Other")}</td>
          <td data-label="Amount"><span class="amount-cell">${money(expense.amountPaise)}</span></td>
          <td data-label="Actions">
            <div class="table-actions">
              <a class="icon-btn icon-btn-sm" href="expense-form.html?id=${encodeURIComponent(expense.id)}" aria-label="Edit ${escapeHtml(expense.title)}">
                <i data-lucide="pencil" class="icon"></i>
              </a>
              <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" data-delete="${escapeHtml(expense.id)}"
                data-title="${escapeHtml(expense.title)}" data-amount="${expense.amountPaise}" aria-label="Delete ${escapeHtml(expense.title)}">
                <i data-lucide="trash-2" class="icon"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
    refreshIcons(tbody);
  }

  function renderPagination() {
    const total = state.total;
    const start = total ? state.pageIndex * EXPENSE_PAGE_SIZE + 1 : 0;
    const end = Math.min(total, (state.pageIndex + 1) * EXPENSE_PAGE_SIZE);
    if (pageMeta) {
      pageMeta.textContent = `${total} expense${total === 1 ? "" : "s"}${state.searchMode ? " matched" : ""}`
        + (state.filters.categoryId || state.filters.paymentMethod || state.filters.startDate || state.filters.endDate ? " with current filters" : "");
    }
    if (paginationMeta) {
      paginationMeta.textContent = total
        ? `Showing ${start}–${end} of ${total}`
        : "No expenses to show";
    }
    if (pageIndicator) pageIndicator.textContent = String(state.pageIndex + 1);
    if (prevPage) prevPage.disabled = state.pageIndex === 0;
    if (nextPage) nextPage.disabled = !state.hasMore;
  }

  function applyFilters() {
    const next = gatherFilters();
    if (!next) return;
    state.filters = next;
    state.sort = sortFilter.value;
    loadPage({ reset: true });
  }

  async function handleDelete(button) {
    const id = button.dataset.delete;
    const title = button.dataset.title;
    const amount = Number(button.dataset.amount) || 0;
    const confirmed = await confirmDialog({
      title: "Delete this expense?",
      message: "This action cannot be undone. The expense will be permanently removed from your account.",
      details: `<div style="display:flex;justify-content:space-between;gap:12px"><span>${escapeHtml(title)}</span><strong style="color:var(--text-primary)">${money(amount)}</strong></div>`,
      confirmText: "Delete expense",
      danger: true
    });
    if (!confirmed) return;
    try {
      buttonLoading(button, true, "");
      await deleteExpense(state.user.uid, id);
      toast.success("Expense deleted.");
      if (state.items.length === 1 && state.pageIndex > 0) state.pageIndex -= 1;
      await loadPage();
    } catch (error) {
      console.error(error);
      toast.error("Could not delete the expense. Please try again.");
      buttonLoading(button, false);
    }
  }

  async function handleExport() {
    try {
      buttonLoading(exportButton, true, "Preparing…");
      let expenses;
      let truncated = false;
      if (state.searchMode) {
        expenses = state.searchResults;
        truncated = expenses.length >= SEARCH_SCAN_LIMIT;
      } else {
        const result = await getExpensesForExport(state.user.uid, {
          filters: serverFilters(),
          sort: state.sort
        });
        expenses = result.items;
        truncated = result.truncated;
      }
      if (!expenses.length) {
        toast.info("There are no expenses to export for the current filters.");
        return;
      }
      const categoryNames = Object.fromEntries(
        state.categories.map((category) => [category.id, category.categoryName])
      );
      const filename = buildCsvFileName("expenses", state.filters.startDate, state.filters.endDate);
      exportExpensesCsv(expenses, categoryNames, filename);
      toast.success(
        `${expenses.length} expense${expenses.length === 1 ? "" : "s"} exported.`
        + (truncated ? " Export limited to the maximum scan size." : "")
      );
    } catch (error) {
      console.error(error);
      toast.error("Could not export your expenses. Please try again.");
    } finally {
      buttonLoading(exportButton, false);
    }
  }

  function goPrev() {
    if (state.pageIndex === 0) return;
    state.pageIndex -= 1;
    loadPage();
  }

  function goNext() {
    if (!state.hasMore) return;
    if (!state.searchMode) state.cursors[state.pageIndex + 1] = state.lastVisible;
    state.pageIndex += 1;
    loadPage();
  }

  function bindEvents() {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      applyFilters();
    });
    byId("resetFilters").addEventListener("click", () => {
      form.reset();
      sortFilter.value = "date-desc";
      applyFilters();
    });
    [categoryFilter, paymentFilter, sortFilter, fromDateInput, toDateInput].forEach((control) => {
      control.addEventListener("change", applyFilters);
    });
    const debouncedSearch = debounce(() => {
      const value = searchInput.value.trim();
      if (!value || value.length >= 2) applyFilters();
    }, 500);
    searchInput.addEventListener("input", debouncedSearch);
    prevPage.addEventListener("click", goPrev);
    nextPage.addEventListener("click", goNext);
    tbody.addEventListener("click", (event) => {
      const deleteButton = event.target.closest("[data-delete]");
      if (deleteButton) {
        handleDelete(deleteButton);
        return;
      }
      if (event.target.closest("[data-retry]")) loadPage();
    });
    exportButton.addEventListener("click", handleExport);
  }

  async function init() {
    const session = await initProtectedPage({
      active: "expenses",
      title: "Expenses",
      subtitle: "Every transaction in one place"
    });
    if (!session || signal.aborted) return;

    state.user = session.user;
    state.currency = session.profile?.currency || "INR";

    const categoriesReady = loadFilters(session.user.uid);
    await loadPage({ reset: true, categoriesReady });
    await categoriesReady;
    bindEvents();
  }

  async function loadFilters(uid) {
    try {
      state.categories = await getCategories(uid);
    } catch (error) {
      console.warn("Could not load categories for filters", error);
      state.categories = [];
    }
    state.categoryMap = new Map(state.categories.map((category) => [category.id, category]));
    populateSelects();

  }

  return init();
}
