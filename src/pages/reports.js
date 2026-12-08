import { spendingOutlook } from "../utils/outlook.js";
import { destroyAllCharts } from "../utils/charts.js";

import { getExpensesInRange } from "../services/expense.service.js";
import { getCategories } from "../services/category.service.js";
import {
  buildCsvFileName,
  groupExpensesByCategory,
  groupExpensesByMonth,
  groupExpensesByPaymentMethod,
  summarizeExpenses
} from "../services/report.service.js";
import { EXPORT_SCAN_LIMIT, PAYMENT_METHOD_LABELS } from "../utils/constants.js";
import { exportExpensesCsv } from "../utils/csv-export.js";
import { formatCurrency, formatNumber } from "../utils/currency.js";
import {
  formatDate,
  formatMonthShort,
  formatMonthYear,
  monthKey,
  parseMonthInput,
  toMonthInputValue
} from "../utils/date.js";
import { escapeHtml, onDataChanged } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import {
  createDoughnutConfig,
  currencyTickCallback,
  rupeesSeries,
  themeRefreshHandler,
  upsertChart
} from "../utils/charts.js";
import { buttonLoading, emptyState } from "../components/loader.js";
import { toast } from "../components/toast.js";

export function mount({ initProtectedPage, byId, signal }) {
  const modeSelect = byId("reportMode");
  const monthInput = byId("reportMonth");
  const yearSelect = byId("reportYear");
  const applyButton = byId("applyReportButton");
  const exportButton = byId("exportReportButton");
  const tbody = byId("topExpensesBody");

  const PAYMENT_COLORS = ["#91bb34","#64786f","#b89b72","#8896a6","#b9c1b1","#8e817a"];

  const state = {
    user: null,
    currency: "INR",
    categories: [],
    categoryMap: new Map(),
    periodExpenses: [],
    trendExpenses: [],
    periodStart: null,
    periodEnd: null,
    label: "",
    truncated: false,
    loading: false,
    requestId: 0
  };

  function money(paise) {
    return formatCurrency(paise, state.currency);
  }

  function populateYears() {
    const current = new Date().getFullYear();
    const years = [];
    for (let year = current - 9; year <= current; year += 1) years.push(year);
    yearSelect.innerHTML = years
      .map((year) => `<option value="${year}">${year}</option>`)
      .join("");
    yearSelect.value = String(current);
  }

  function syncFilterState() {
    const mode = modeSelect.value;
    monthInput.disabled = mode === "year";
    yearSelect.disabled = mode === "month";
  }

  function periodRanges() {
    const mode = modeSelect.value;
    if (mode === "year") {
      const year = Number(yearSelect.value) || new Date().getFullYear();
      const start = new Date(year, 0, 1);
      const end = new Date(year + 1, 0, 1);
      return {
        start,
        end,
        trendStart: start,
        label: `${year}`,
        trendSubtitle: `Monthly totals for ${year}`
      };
    }
    const parsed = parseMonthInput(monthInput.value) || {
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1
    };
    const start = new Date(parsed.year, parsed.month - 1, 1);
    const end = new Date(parsed.year, parsed.month, 1);
    return {
      start,
      end,
      trendStart: new Date(parsed.year, parsed.month - 6, 1),
      label: formatMonthYear(parsed.year, parsed.month),
      trendSubtitle: "Monthly totals for the last six months"
    };
  }

  function buildTrendRows() {
    const grouped = groupExpensesByMonth(state.trendExpenses);
    const byKey = new Map(grouped.map((item) => [item.key, item]));
    const rows = [];
    let cursor = new Date(state.trendStart.getFullYear(), state.trendStart.getMonth(), 1);
    while (cursor < state.periodEnd) {
      const key = monthKey(cursor);
      const match = byKey.get(key);
      rows.push({
        key,
        date: new Date(cursor),
        totalPaise: match?.totalPaise || 0,
        count: match?.count || 0
      });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    }
    return rows;
  }

  function renderSummary() {
    const summary = summarizeExpenses(state.periodExpenses);
    const categoryGroups = groupExpensesByCategory(state.periodExpenses, state.categories);
    const highest = summary.highestExpense;

    byId("reportTotal").textContent = money(summary.totalPaise);
    byId("reportAverage").textContent = summary.count ? money(summary.averagePaise) : "—";
    byId("reportHighest").textContent = highest ? money(highest.amountPaise) : "—";
    byId("reportTopCategory").textContent = categoryGroups[0]?.name || "—";

    const totalEl = byId("reportTotal");
    totalEl.title = `${formatNumber(summary.count)} transaction${summary.count === 1 ? "" : "s"}`;
    const highestEl = byId("reportHighest");
    highestEl.title = highest ? highest.title : "No expenses in this period";
    const topEl = byId("reportTopCategory");
    topEl.title = categoryGroups[0]
      ? `${money(categoryGroups[0].totalPaise)} · ${categoryGroups[0].percent}% of spending`
      : "No category data";
  }

  function chartEmpty(canvasId, emptyId, hasData) {
    const canvas = byId(canvasId);
    const empty = byId(emptyId);
    if (canvas) canvas.hidden = !hasData;
    if (empty) empty.hidden = hasData;
  }

  function renderTrendChart() {
    const rows = buildTrendRows();
    const hasData = rows.some((row) => row.totalPaise > 0);
    byId("trendSubtitle").textContent = state.trendSubtitle;
    chartEmpty("reportTrendChart", "reportTrendEmpty", hasData);
    if (!hasData) return;
    upsertChart("reportTrendChart", {
      type: "bar",
      currency: state.currency,
      data: {
        labels: rows.map((row) => formatMonthShort(row.date)),
        datasets: [{
          label: "Spending",
          data: rupeesSeries(rows.map((row) => row.totalPaise)),
          backgroundColor: "#94ae6a",
          hoverBackgroundColor: "#638128",
          borderRadius: 7,
          maxBarThickness: 44
        }]
      },
      options: {
        plugins: { legend: { display: false } },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: currencyTickCallback(state.currency) }
          }
        }
      }
    });
  }

  function renderCategoryChart() {
    const groups = groupExpensesByCategory(state.periodExpenses, state.categories);
    const hasData = groups.length > 0;
    chartEmpty("reportCategoryChart", "reportCategoryEmpty", hasData);
    const legend = byId("reportCategoryLegend");
    if (!hasData) {
      if (legend) legend.innerHTML = "";
      return;
    }
    const config = createDoughnutConfig(
      groups.map((group) => ({ label: group.name, value: group.totalPaise, color: group.color })),
      { label: "Spent" }
    );
    config.options = { ...config.options, plugins: { legend: { display: false } } };
    upsertChart("reportCategoryChart", { ...config, currency: state.currency });
    if (legend) {
      legend.innerHTML = groups.slice(0, 5).map((group) => `
        <div class="recent-item" style="padding: 5px 0">
          <span class="recent-icon" style="background: ${escapeHtml(group.color)}1a; color: ${escapeHtml(group.color)}; width: 28px; height: 28px">
            <i data-lucide="${escapeHtml(group.icon)}" class="icon"></i>
          </span>
          <span class="recent-info">
            <span class="recent-title">${escapeHtml(group.name)}</span>
            <span class="recent-meta">${group.count} expense${group.count === 1 ? "" : "s"}</span>
          </span>
          <span class="recent-amount">${money(group.totalPaise)}<small>${group.percent}%</small></span>
        </div>
      `).join("");
      refreshIcons(legend);
    }
  }

  function renderCategoryBreakdown() {
    const groups = groupExpensesByCategory(state.periodExpenses, state.categories);
    const container = byId("categoryBreakdown");
    byId("categoryBreakdownSubtitle").textContent = groups.length
      ? `${groups.length} categor${groups.length === 1 ? "y" : "ies"} in ${state.label}`
      : "Where your money went";
    if (!groups.length) {
      container.innerHTML = emptyState({
        icon: "tag",
        title: "No spending recorded",
        message: "There are no expenses for this period.",
        action: `<a class="btn btn-primary btn-sm" href="expense-form.html"><i data-lucide="plus" class="icon"></i> Add expense</a>`
      });
      refreshIcons(container);
      return;
    }
    container.innerHTML = `<div class="breakdown-list">${groups.map((group) => `
      <div class="breakdown-row">
        <div class="breakdown-head">
          <span class="breakdown-dot" style="background: ${escapeHtml(group.color)}"></span>
          <span class="breakdown-name">${escapeHtml(group.name)}</span>
          <span class="breakdown-amount">${money(group.totalPaise)} <small>${group.percent}%</small></span>
        </div>
        <div class="progress progress-sm">
          <span class="progress-bar" style="width: ${group.percent}%; background: ${escapeHtml(group.color)}"></span>
        </div>
      </div>
    `).join("")}</div>`;
  }

  function renderPaymentChart() {
    const groups = groupExpensesByPaymentMethod(state.periodExpenses);
    const hasData = groups.length > 0;
    chartEmpty("reportPaymentChart", "reportPaymentEmpty", hasData);
    const legend = byId("reportPaymentLegend");
    if (!hasData) {
      if (legend) legend.innerHTML = "";
      return;
    }
    const total = groups.reduce((sum, group) => sum + group.totalPaise, 0);
    const config = createDoughnutConfig(
      groups.map((group, index) => ({
        label: group.label,
        value: group.totalPaise,
        color: PAYMENT_COLORS[index % PAYMENT_COLORS.length]
      })),
      { label: "Spent" }
    );
    config.options = { ...config.options, plugins: { legend: { display: false } } };
    upsertChart("reportPaymentChart", { ...config, currency: state.currency });
    if (legend) {
      legend.innerHTML = groups.map((group, index) => `
        <div class="recent-item" style="padding: 5px 0">
          <span class="breakdown-dot" style="background: ${PAYMENT_COLORS[index % PAYMENT_COLORS.length]}"></span>
          <span class="recent-info">
            <span class="recent-title">${escapeHtml(group.label)}</span>
            <span class="recent-meta">${group.count} expense${group.count === 1 ? "" : "s"}</span>
          </span>
          <span class="recent-amount">${money(group.totalPaise)}<small>${total ? Math.round((group.totalPaise / total) * 100) : 0}%</small></span>
        </div>
      `).join("");
    }
  }

  function renderTopExpenses() {
    const top = [...state.periodExpenses]
      .sort((a, b) => (b.amountPaise || 0) - (a.amountPaise || 0))
      .slice(0, 5);
    if (!top.length) {
      tbody.innerHTML = `<tr><td colspan="4">${emptyState({
        icon: "receipt-text",
        title: "No expenses in this period",
        message: "Try selecting another month or add a new expense.",
        action: `<a class="btn btn-primary btn-sm" href="expense-form.html"><i data-lucide="plus" class="icon"></i> Add expense</a>`
      })}</td></tr>`;
      refreshIcons(tbody);
      return;
    }
    tbody.innerHTML = top.map((expense) => {
      const category = state.categoryMap.get(expense.categoryId);
      return `
        <tr>
          <td data-label="Expense">
            <div class="table-title">${escapeHtml(expense.title)}</div>
            <span class="table-sub">${escapeHtml(PAYMENT_METHOD_LABELS[expense.paymentMethod] || "Other")}</span>
          </td>
          <td data-label="Category">
            <span class="badge badge-neutral">
              <span class="breakdown-dot" style="background: ${escapeHtml(category?.color || "#64748B")}; width: 7px; height: 7px"></span>
              ${escapeHtml(category?.categoryName || "Uncategorized")}
            </span>
          </td>
          <td data-label="Date">${formatDate(expense.expenseDate)}</td>
          <td data-label="Amount"><span class="amount-cell">${money(expense.amountPaise)}</span></td>
        </tr>
      `;
    }).join("");
    refreshIcons(tbody);
  }

  function renderNote() {
    const count = state.periodExpenses.length;
    const note = byId("reportNote");
    if (!count) {
      note.textContent = `No expenses recorded for ${state.label}.`;
      return;
    }
    note.textContent = `${state.label} · ${formatNumber(count)} expense${count === 1 ? "" : "s"}`
      + (state.truncated ? ` · showing the first ${formatNumber(EXPORT_SCAN_LIMIT)} transactions` : "");
  }

  function renderInsights() {
    const panel = byId("reportInsights");
    panel.hidden = false;
    const rows = buildTrendRows();
    const now = new Date();
    const current = new Date(now.getFullYear(), now.getMonth(), 1);
    if (state.truncated || state.periodStart > current) {
      panel.textContent = state.truncated ? "Insights paused because the report reached its transaction limit." : "Select a current or past period for insights.";
      return;
    }
    const { complete, latest, previous, change, forecast } = spendingOutlook(rows, now);
    const label = date => date.toLocaleDateString("en-IN", { month:"short", year:"numeric" });
    const next = latest && new Date(latest.date.getFullYear(), latest.date.getMonth()+1, 1);
    const groups = groupExpensesByCategory(state.periodExpenses, state.categories);
    const top = groups[0];
    const comparison = change === null ? "Record expenses in two consecutive completed months to compare them."
      : label(latest.date) + (change === 0 ? " matched " : " was " + money(Math.abs(change)) + (change > 0 ? " above " : " below ")) + label(previous.date) + ".";
    const visible = rows.filter(row => row.date <= current);
    const open = panel.querySelector("details")?.open;
    panel.innerHTML = `
      <div class="outlook-grid">
        <div><h3>Leading category</h3><strong>${top ? escapeHtml(top.name) : "No expenses"}</strong>
        <p>${top ? money(top.totalPaise) + " (" + top.percent + "%) in " + escapeHtml(state.label) : "No category totals for this period."}</p></div>
        <div><h3>Last two full months</h3><strong>${change === null ? "Awaiting history" : change === 0 ? "Unchanged" : change > 0 ? "Spending rose" : "Spending fell"}</strong><p>${comparison}</p></div>
        <div><h3>${next ? label(next) + " forecast" : "Spending forecast"}</h3><strong>${forecast === null ? "Awaiting history" : money(forecast)}</strong>
        <p>${forecast === null ? "Needs spending in each of the last three full months shown." : "Estimated from average monthly spending, " + label(complete.at(-3).date) + " to " + label(latest.date) + "."}</p></div>
      </div>
      <details ${open ? "open" : ""}><summary>Monthly comparison</summary>
      <div class="outlook-scroll"><table><thead><tr><th>Month</th><th>Expenses</th><th>Spent</th><th>Change</th></tr></thead>
      <tbody>${visible.map((row,i) => {
        const prior = visible[i-1];
        const partial = +row.date === +current;
        const diff = !partial && prior?.count && row.count ? row.totalPaise - prior.totalPaise : null;
        return `<tr><th scope="row">${label(row.date)}${partial ? " (open)" : ""}</th><td>${row.count}</td><td>${money(row.totalPaise)}</td><td>${diff === null ? "&mdash;" : (diff > 0 ? "+" : "") + money(diff)}</td></tr>`;
      }).join("")}</tbody></table></div></details>`;
  }

  function renderAll() {
    renderInsights();
    renderNote();
    renderSummary();
    renderTrendChart();
    renderCategoryChart();
    renderCategoryBreakdown();
    renderPaymentChart();
    renderTopExpenses();
  }

  async function loadReport(categoriesReady) {
    if (state.loading) return;
    const requestId = ++state.requestId;
    state.loading = true;
    buttonLoading(applyButton, true, "Loading…");

    try {
      const { start, end, trendStart, label, trendSubtitle } = periodRanges();
      const [expenses] = await Promise.all([
        getExpensesInRange(state.user.uid, trendStart, end, EXPORT_SCAN_LIMIT), categoriesReady
      ]);
      if (signal.aborted || requestId !== state.requestId) return;

      state.periodStart = start;
      state.periodEnd = end;
      state.trendStart = trendStart;
      state.trendSubtitle = trendSubtitle;
      state.label = label;
      state.trendExpenses = expenses;
      state.periodExpenses = expenses.filter((expense) => {
        const date = expense.expenseDate;
        return date && date >= start && date < end;
      });
      state.truncated = expenses.length >= EXPORT_SCAN_LIMIT;
      renderAll();
    } catch (error) {
      if (signal.aborted || requestId !== state.requestId) return;
      console.error(error);
      toast.error("Could not load the report. Please try again.");
      byId("reportNote").textContent = "The report could not be loaded. Check your connection and refresh.";
    } finally {
      if (requestId === state.requestId) {
        state.loading = false;
        buttonLoading(applyButton, false);
      }
    }
  }

  function exportReport() {
    if (!state.periodExpenses.length) {
      toast.info("There are no expenses to export for this period.");
      return;
    }
    const categoryNames = Object.fromEntries(
      state.categories.map((category) => [category.id, category.categoryName])
    );
    const filename = buildCsvFileName("expense-report", state.periodStart, state.periodEnd);
    exportExpensesCsv(state.periodExpenses, categoryNames, filename);
    toast.success(
      `${state.periodExpenses.length} expense${state.periodExpenses.length === 1 ? "" : "s"} exported.`
      + (state.truncated ? " The report is limited to the first 5,000 expenses." : "")
    );
  }

  async function init() {
    const session = await initProtectedPage({
      active: "reports",
      title: "Reports",
      subtitle: "Analyse spending patterns"
    });
    if (!session || signal.aborted) return;
    state.user = session.user;
    state.currency = session.profile?.currency || "INR";

    populateYears();
    monthInput.value = toMonthInputValue(new Date());
    syncFilterState();

    modeSelect.addEventListener("change", () => {
      syncFilterState();
      loadReport();
    });
    monthInput.addEventListener("change", () => loadReport());
    yearSelect.addEventListener("change", () => loadReport());
    applyButton.addEventListener("click", () => loadReport());
    exportButton.addEventListener("click", exportReport);

    signal.addEventListener("abort", destroyAllCharts);
    const offTheme = themeRefreshHandler(() => {
      renderTrendChart();
      renderCategoryChart();
      renderPaymentChart();
    });
    signal.addEventListener("abort", offTheme, { once: true });
    const offData = onDataChanged(() => loadReport());
    signal.addEventListener("abort", offData, { once: true });

    await loadReport(loadCategories());
  }

  async function loadCategories() {
    try {
      const categories = await getCategories(state.user.uid, { includeArchived: true });
      state.categories = categories;
      state.categoryMap = new Map(categories.map((category) => [category.id, category]));
    } catch (error) {
      console.error(error);
      toast.error("Could not load your categories. Report labels may be incomplete.");
    }

  }

  return init();
}
