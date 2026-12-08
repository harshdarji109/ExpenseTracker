import { schedules } from "../services/ledger.service.js";
import { subscriptionSummary, reminderText } from "../utils/subscriptions.js";
import { toDateInputValue } from "../utils/date.js";
import { incomeTotal } from "../services/ledger.service.js";
import { destroyAllCharts } from "../utils/charts.js";

import { getMonthBudgets, buildBudgetOverview, calculateBudgetProgress } from "../services/budget.service.js";
import { getCategories } from "../services/category.service.js";
import { getExpensesInRange } from "../services/expense.service.js";
import { getGoalsWithContributions, summarizeSavings } from "../services/savings.service.js";
import { groupExpensesByCategory, summarizeExpenses } from "../services/report.service.js";
import { escapeHtml, onDataChanged } from "../utils/helpers.js";
import { formatCurrency } from "../utils/currency.js";
import { formatDate, formatMonthShort, getMonthRange, lastNMonths } from "../utils/date.js";
import { refreshIcons } from "../utils/icons.js";
import { upsertChart, rupeesSeries, themeRefreshHandler } from "../utils/charts.js";
import { emptyState } from "../components/loader.js";
import { toast } from "../components/toast.js";

export function mount({ initProtectedPage, byId, signal }) {
  const state = {
    user: null,
    profile: null,
    currency: "INR",
    categories: [],
    categoryMap: new Map(),
    expenses: [],
    budgets: [],
    goals: [],
    overview: null,
    currentRange: null,
    trendMonths: 6,
    monthlyTotals: []
  };

  function money(paise) {
    return formatCurrency(paise, state.currency);
  }

  function statusClass(status) {
    if (status === "exceeded") return "is-danger";
    if (status === "warning") return "is-warning";
    return "";
  }

  function barClass(status) {
    if (status === "exceeded") return "is-danger";
    if (status === "warning") return "is-warning";
    return "";
  }

  function renderGreeting() {
    const el = document.querySelector(".topbar-titles p");
    if (!el) return;
    el.textContent = "Monthly overview";
  }

  function renderStats() {
    const container = byId("statsGrid");
    if (!container) return;
    const currentExpenses = state.expenses.filter((expense) => {
      const date = expense.expenseDate;
      return date && date >= state.currentRange.start && date < state.currentRange.end;
    });
    const summary = summarizeExpenses(currentExpenses);
    const range = state.currentRange;
    incomeTotal(state.user.uid, range.start, range.end).then(value => {
      if (signal.aborted) return;
      byId("monthIncome").textContent = money(value);
      byId("monthFlow").textContent = money(value - summary.totalPaise);
    }).catch(() => {
      if (signal.aborted) return;
      byId("monthIncome").textContent = "Unavailable";
      byId("monthFlow").textContent = "Unavailable";
    });
    const prevExpenses = state.expenses.filter((expense) => {
      const date = expense.expenseDate;
      return date && date >= state.currentRange.prevStart && date < state.currentRange.prevEnd;
    });
    const prevSummary = summarizeExpenses(prevExpenses);
    const delta = prevSummary.totalPaise
      ? Math.round(((summary.totalPaise - prevSummary.totalPaise) / prevSummary.totalPaise) * 100)
      : null;
    const overview = state.overview || calculateBudgetProgress(0, summary.totalPaise);
    const savings = summarizeSavings(state.goals);
    const allocated = state.overview?.effectiveAllocated || 0;
    const remaining = allocated ? allocated - summary.totalPaise : null;

    const today = new Date();
    const daysLeft = new Date(today.getFullYear(), today.getMonth()+1, 0).getDate() - today.getDate() + 1;
    const deltaMeta = delta === 0 ? "Same as last month" : delta === null
      ? `<span class="text-muted">No spending last month</span>`
      : `<span class="${delta > 0 ? "text-danger" : "text-success"}">
          <i data-lucide="${delta > 0 ? "trending-up" : "trending-down"}" class="icon icon-sm"></i>
          ${Math.abs(delta)}% ${delta > 0 ? "more" : "less"} than last month
        </span>`;

    container.innerHTML = `
      <article class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Total spent</span>

        </div>
        <div class="stat-value">${money(summary.totalPaise)}</div>
        <div class="stat-meta">${summary.count} transaction${summary.count === 1 ? "" : "s"} ${deltaMeta}</div>
      </article>
      <article class="stat-card">
        <div class="stat-top">
          <span class="stat-label">Monthly budget</span>

        </div>
        <div class="stat-value">${allocated ? money(allocated) : "Not set"}</div>
        <div class="stat-meta">
          ${allocated
            ? `<span>${overview.utilization}% of budget used</span><span class="budget-track" aria-hidden="true"><i style="width:${Math.min(100,Math.max(0,overview.utilization))}%"></i></span>`
            : `<a class="link-arrow" href="budgets.html">Set your first budget</a>`}
        </div>
      </article>
      <article class="stat-card">
        <div class="stat-top">
          <span class="stat-label">${remaining < 0 ? "Over budget" : "Remaining"}</span>

        </div>
        <div class="stat-value ${remaining !== null && remaining < 0 ? "text-danger" : ""}">
          ${remaining === null ? "&mdash;" : money(Math.abs(remaining))}
        </div>
        <div class="stat-meta">
          ${remaining === null
            ? "Create a budget to track this"
            : remaining < 0
              ? `<span class="text-danger"><i data-lucide="triangle-alert" class="icon icon-sm"></i> Monthly limit exceeded</span>`
              : `<span class="text-success"><i data-lucide="circle-check" class="icon icon-sm"></i> ${money(Math.floor(remaining / daysLeft))}/day including today</span>`}
        </div>
      </article>

    `;
    byId("savedTotal").textContent = money(savings.totalSavedPaise) + " saved across " + savings.totalGoals + " goals";
    refreshIcons(container);
  }

  function drawCharts() {
    const monthly = state.monthlyTotals.slice(-state.trendMonths);
    const hasTrend = monthly.some((item) => item.totalPaise > 0);
    const trendCanvas = byId("spendingTrendChart");
    const trendEmpty = byId("trendEmpty");
    if (trendCanvas && trendEmpty) {
      trendCanvas.hidden = !hasTrend;
      trendEmpty.hidden = hasTrend;
      if (hasTrend) {
        upsertChart("spendingTrendChart", {
          type: "line",
          currency: state.currency,
          data: {
            labels: monthly.map((item) => formatMonthShort(item.date)),
            datasets: [{
              label: "Spending",
              data: rupeesSeries(monthly.map((item) => item.totalPaise)),
              borderColor: getComputedStyle(document.body).getPropertyValue("--text-primary").trim(),
              backgroundColor: ({chart}) => {
                const gradient = chart.ctx.createLinearGradient(0,0,0,chart.height || 240);
                gradient.addColorStop(0,"rgba(159,193,76,.32)");
                gradient.addColorStop(1,"rgba(159,193,76,0)");
                return gradient;
              },
              pointBackgroundColor: getComputedStyle(document.body).getPropertyValue("--card-bg").trim(), pointRadius: 4,
              fill: true, tension: .32, borderWidth: 2
            }]
          },
          options: {
            plugins: { legend: { display: false } },
            scales: { x: { grid: { display: false } }, y: { beginAtZero: true } }
          }
        });
      }
    }

    const currentExpenses = state.expenses.filter((expense) => {
      const date = expense.expenseDate;
      return date && date >= state.currentRange.start && date < state.currentRange.end;
    });
    const groups = groupExpensesByCategory(currentExpenses, state.categories);
    const palette = ["#91bb34","#64786f","#b89b72","#8896a6","#b9c1b1","#8e817a"];
    const colors = groups.map((group, i) => palette[i] || group.color || "#979994");
    byId("donutTotal").textContent = groups.length ? money(groups.reduce((sum,g) => sum + g.totalPaise,0)) : "";
    const hasCategory = groups.length > 0;
    const categoryCanvas = byId("categoryChart");
    const categoryEmpty = byId("categoryEmpty");
    if (categoryCanvas && categoryEmpty) {
      categoryCanvas.hidden = !hasCategory;
      categoryEmpty.hidden = hasCategory;
    }
    if (hasCategory) {
      upsertChart("categoryChart", {
        type: "doughnut",
        currency: state.currency,
        data: {
          labels: groups.map((group) => group.name),
          datasets: [{
            label: "Spent",
            data: rupeesSeries(groups.map((group) => group.totalPaise)),
            backgroundColor: colors,
            borderWidth: 2,
            hoverOffset: 6
          }]
        },
        options: {
          cutout: "72%",
          plugins: { legend: { display: false } }
        }
      });
    }

    const legend = byId("categoryLegend");
    if (legend) {
      if (!hasCategory) {
        legend.innerHTML = "";
      } else {
        legend.innerHTML = groups.map((group,i) => `
          <div class="legend-entry"><i style="background:${escapeHtml(colors[i])}"></i>
          <span>${escapeHtml(group.name)}</span><b title="${money(group.totalPaise)}">${group.percent}%</b></div>
        `).join("");
        refreshIcons(legend);
      }
    }
  }

  function renderRecent() {
    const container = byId("recentList");
    if (!container) return;
    const recent = [...state.expenses]
      .sort((a, b) => (b.expenseDate?.getTime() || 0) - (a.expenseDate?.getTime() || 0))
      .slice(0, 5);
    if (!recent.length) {
      container.innerHTML = emptyState({
        icon: "receipt-text",
        title: "No expenses yet",
        message: "Add your first expense to see it appear here.",
        action: `<a class="btn btn-primary btn-sm" href="expense-form.html"><i data-lucide="plus" class="icon"></i> Add expense</a>`
      });
      refreshIcons(container);
      return;
    }
    container.innerHTML = `<div class="recent-list">${recent.map((expense) => {
      const category = state.categoryMap.get(expense.categoryId);
      return `
        <div class="recent-item">
          <span class="recent-icon" style="background: ${escapeHtml(category?.color || "#64748B")}1a; color: ${escapeHtml(category?.color || "#64748B")}">
            <i data-lucide="${escapeHtml(category?.icon || "circle-ellipsis")}" class="icon"></i>
          </span>
          <span class="recent-info">
            <span class="recent-title">${escapeHtml(expense.title)}</span>
            </span>
          <span class="expense-chip">${escapeHtml(category?.categoryName || "Uncategorized")}</span>
          <span class="recent-meta">${formatDate(expense.expenseDate)}</span>
          <span class="recent-amount">${money(expense.amountPaise)}</span>
        </div>
      `;
    }).join("")}</div>`;
    refreshIcons(container);
  }

  function renderBudgetAlerts() {
    const container = byId("budgetAlerts");
    if (!container || !state.overview) return;
    const alerts = state.overview.alerts.slice(0, 3);
    if (!alerts.length) {
      const hasBudget = Boolean(state.overview.effectiveAllocated);
      container.innerHTML = `
        <div class="alert-item ${hasBudget ? "is-safe" : ""}">
          <span class="alert-icon"><i data-lucide="${hasBudget ? "circle-check" : "wallet"}" class="icon"></i></span>
          <span class="alert-content">
            <span class="alert-title">${hasBudget ? "All budgets are healthy" : "No budgets set yet"}</span>
            <span class="alert-text">${hasBudget ? "You are within every limit for this month." : "Create a monthly budget to get overspending alerts."}</span>
          </span>
          ${hasBudget ? "" : `<a class="btn btn-outline btn-sm" href="budgets.html">Set budget</a>`}
        </div>
      `;
      refreshIcons(container);
      return;
    }
    container.innerHTML = `<div class="alert-list">${alerts.map((alert) => `
      <div class="alert-item ${alert.status === "exceeded" ? "is-danger" : ""}">
        <span class="alert-icon"><i data-lucide="${alert.status === "exceeded" ? "triangle-alert" : "bell"}" class="icon"></i></span>
        <span class="alert-content">
          <span class="alert-title">${escapeHtml(alert.label)}</span>
          <span class="alert-text">${alert.utilization}% used · ${money(alert.spentPaise)} of ${money(alert.allocatedPaise)}</span>
        </span>
        <span class="alert-value ${alert.status === "exceeded" ? "text-danger" : ""}">
          ${alert.status === "exceeded" ? `+${money(alert.overspendPaise)}` : `${money(alert.remainingPaise)} left`}
        </span>
      </div>
    `).join("")}</div>`;
    refreshIcons(container);
  }

  function renderMonthlySummary() {
    const container = byId("monthlySummary");
    if (!container) return;
    const current = state.expenses.filter((expense) => {
      const date = expense.expenseDate;
      return date && date >= state.currentRange.start && date < state.currentRange.end;
    });
    const previous = state.expenses.filter((expense) => {
      const date = expense.expenseDate;
      return date && date >= state.currentRange.prevStart && date < state.currentRange.prevEnd;
    });
    const currentSummary = summarizeExpenses(current);
    const prevSummary = summarizeExpenses(previous);
    const groups = groupExpensesByCategory(current, state.categories);
    const daysElapsed = Math.max(1, Math.ceil((Math.min(Date.now(), state.currentRange.end) - state.currentRange.start) / 86400000));
    const average = Math.round(currentSummary.totalPaise / daysElapsed);
    const delta = prevSummary.totalPaise
      ? Math.round(((currentSummary.totalPaise - prevSummary.totalPaise) / prevSummary.totalPaise) * 100)
      : null;

    container.innerHTML = `
      <div class="insight-grid">
        <div class="insight-row"><span>Spent this month</span><strong>${money(currentSummary.totalPaise)}</strong></div>
        <div class="insight-row"><span>Spent last month</span><strong>${money(prevSummary.totalPaise)}</strong></div>
        <div class="insight-row"><span>Change</span><strong class="${delta !== null && delta > 0 ? "text-danger" : "text-success"}">
          ${delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`}
        </strong></div>
        <div class="insight-row"><span>Average per day</span><strong>${money(average)}</strong></div>
        <div class="insight-row"><span>Transactions</span><strong>${currentSummary.count}</strong></div>
        <div class="insight-row"><span>Top category</span><strong>${escapeHtml(groups[0]?.name || "—")}</strong></div>
      </div>
      <div class="progress-meta">
        <span>Monthly budget used</span>
        <span>${state.overview?.effectiveAllocated ? `${state.overview.utilization}%` : "No budget"}</span>
      </div>
      <div class="progress" style="margin-top: 7px">
        <span class="progress-bar ${barClass(state.overview?.overall?.status)}" style="width: ${Math.min(state.overview?.utilization || 0, 100)}%"></span>
      </div>
    `;
  }

  function renderGoals() {
    const container = byId("goalsList");
    if (!container) return;
    const active = state.goals.filter((goal) => !goal.isCompleted).slice(0, 3);
    if (!active.length) {
      container.innerHTML = emptyState({
        icon: "target",
        title: state.goals.length ? "All goals completed" : "No savings goals yet",
        message: state.goals.length ? "Create a new goal to keep saving with purpose." : "Set a target and track contributions over time.",
        action: `<a class="btn btn-primary btn-sm" href="savings.html"><i data-lucide="plus" class="icon"></i> New goal</a>`
      });
      refreshIcons(container);
      return;
    }
    container.innerHTML = `<div class="goal-list">${active.map((goal) => `
      <div>
        <div class="goal-mini-header">
          <span class="goal-mini-name">
            <i data-lucide="target" class="icon icon-sm text-success"></i>
            <span>${escapeHtml(goal.goalName)}</span>
          </span>
          <span class="goal-mini-percent">${goal.percent}%</span>
        </div>
        <div class="progress">
          <span class="progress-bar" style="width: ${goal.percent}%"></span>
        </div>
        <div class="goal-mini-meta">
          <span>${money(goal.savedPaise)} saved</span>
          <span>Target ${money(goal.targetPaise)}</span>
        </div>
      </div>
    `).join("")}</div>`;
    refreshIcons(container);
  }

  function renderAll() {
    renderGreeting();
    renderStats();
    drawCharts();
    renderRecent();
    renderBudgetAlerts();
    renderMonthlySummary();
    renderGoals();
  }

  function startReads(uid) {
    const now = new Date();
    const current = getMonthRange(now.getFullYear(), now.getMonth() + 1);
    const prevStart = new Date(current.start.getFullYear(), current.start.getMonth() - 1, 1);
    state.currentRange = {
      ...current,
      prevStart,
      prevEnd: current.start
    };
    const months = lastNMonths(6);
    const oldest = months[0];
    const rangeStart = new Date(oldest.year, oldest.month - 1, 1);

    const pending = Promise.all([
      getExpensesInRange(uid, rangeStart, current.end, 2000),

      getMonthBudgets(uid, current.start.getFullYear(), current.start.getMonth() + 1),
      getGoalsWithContributions(uid)
    ]);
    // Profile setup can take longer than these queries. Handle early rejection.
    pending.catch(() => {});
    return { pending, months, current };
  }

  async function loadData({ pending, months, current } = startReads(state.user.uid)) {
    const [[expenses, budgets, goals], categories] = await Promise.all([
      pending, getCategories(state.user.uid)
    ]);

    state.expenses = expenses;
    state.categories = categories;
    state.categoryMap = new Map(categories.map((category) => [category.id, category]));
    state.budgets = budgets;
    state.goals = goals;
    state.overview = buildBudgetOverview(budgets, expenses.filter((expense) => {
      const date = expense.expenseDate;
      return date && date >= current.start && date < current.end;
    }), categories);
    state.monthlyTotals = months.map((month) => {
      const range = getMonthRange(month.year, month.month);
      const totalPaise = expenses
        .filter((expense) => expense.expenseDate >= range.start && expense.expenseDate < range.end)
        .reduce((total, expense) => total + (Number(expense.amountPaise) || 0), 0);
      return { ...month, totalPaise };
    });
  }

  async function init() {
    let initialReads;
    const session = await initProtectedPage({
      onAuthenticated(user) { initialReads = startReads(user.uid); },
      active: "dashboard",
      title: "Dashboard",
      subtitle: "Your money at a glance"
    });
    if (!session || signal.aborted) return;

    const month = document.createElement("span");
    month.className = "month-label";
    month.textContent = new Date().toLocaleDateString("en-IN",{month:"long",year:"numeric"});
    document.querySelector(".topbar-actions").prepend(month);
    state.user = session.user;
    schedules(session.user.uid).then(records => {
      if (signal.aborted) return;
      const plans = records.filter(r => r.reminderDays != null);
      const { reminders } = subscriptionSummary(plans, toDateInputValue(new Date()));
      if (!reminders.length) return;
      const link = document.createElement("a");
      link.className = "card plan-alert";
      link.href = "subscriptions.html";
      link.textContent = reminders.map(reminderText).join(" / ") + " - View subscriptions";
      byId("statsGrid").before(link);
    }).catch(() => { if (!signal.aborted) toast.warning("Subscription reminders unavailable."); });
    state.profile = session.profile;
    state.currency = session.profile?.currency || "INR";

    signal.addEventListener("abort", destroyAllCharts);
    const ranges = byId("spendingTrendChart").closest(".chart-card").querySelectorAll("[data-months]");
    for (const button of ranges) {
      button.addEventListener("click", () => {
        state.trendMonths = Number(button.dataset.months);
        for (const option of ranges) option.setAttribute("aria-pressed", String(option === button));
        if (state.monthlyTotals.length) drawCharts();
      }, { signal });
    }
    const offTheme = themeRefreshHandler(() => {
      if (state.overview) drawCharts();
    });

    const grid = byId("statsGrid");
    const skeleton = grid.innerHTML;
    let loading = false;
    let queued = false;
    let rendered = false;

    async function refresh(reads) {
      if (loading) {
        queued = true;
        return;
      }
      loading = true;
      grid.setAttribute("aria-busy", "true");
      if (!rendered && !reads) grid.innerHTML = skeleton;
      try {
        await loadData(reads);
        if (signal.aborted) return;
        renderAll();
        rendered = true;
      } catch (error) {
        console.error(error);
        if (rendered) {
          toast.error("Refresh failed. Showing the last loaded dashboard.");
        } else {
          grid.innerHTML = emptyState({
            icon: "wifi-off",
            title: "Dashboard unavailable",
            message: "Check your connection and try again.",
            action: '<button class="btn btn-primary btn-sm" type="button" data-retry>Retry</button>'
          });
          grid.querySelector("[data-retry]").onclick = () => refresh();
          refreshIcons(grid);
        }
      } finally {
        grid.removeAttribute("aria-busy");
        loading = false;
        if (queued) {
          queued = false;
          void refresh();
        }
      }
    }

    signal.addEventListener("abort", offTheme);
    signal.addEventListener("abort", onDataChanged(() => refresh()));
    window.addEventListener("online", () => refresh(), { signal });
    await refresh(initialReads);
  }

  return init();
}
