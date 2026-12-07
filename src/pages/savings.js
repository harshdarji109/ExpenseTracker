
import {
  addContribution,
  createGoal,
  deleteContribution,
  deleteGoal,
  getGoalsWithContributions,
  summarizeSavings,
  updateContribution,
  updateGoal
} from "../services/savings.service.js";
import { currencySymbol, formatCurrency, formatPaiseInput } from "../utils/currency.js";
import { addMonths, formatDate, parseDateInput, toDateInputValue } from "../utils/date.js";
import { emitDataChanged, escapeHtml } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { buttonLoading, emptyState } from "../components/loader.js";
import { confirmDialog, openModal } from "../components/modal.js";
import { toast } from "../components/toast.js";
import {
  applyFieldError,
  setFormMessage,
  validateAmount,
  validateContribution,
  validateDescription
} from "../utils/validators.js";

export function mount({ initProtectedPage, byId, signal }) {
  const goalGrid = byId("goalGrid");
  const statusFilter = byId("goalStatusFilter");

  const state = {
    user: null,
    currency: "INR",
    goals: [],
    status: "all"
  };

  function money(paise) {
    return formatCurrency(paise, state.currency);
  }

  function todayValue() {
    return toDateInputValue(new Date());
  }

  function renderSummary() {
    const summary = summarizeSavings(state.goals);
    byId("savingsTarget").textContent = money(summary.totalTargetPaise);
    byId("savingsSaved").textContent = money(summary.totalSavedPaise);
    byId("savingsRemaining").textContent = money(summary.remainingPaise);
    byId("savingsCompleted").textContent = `${summary.completedCount} / ${summary.totalGoals}`;
  }

  function filteredGoals() {
    return state.goals.filter((goal) => {
      if (state.status === "active") return !goal.isCompleted;
      if (state.status === "completed") return goal.isCompleted;
      if (state.status === "overdue") return goal.isOverdue;
      return true;
    });
  }

  function goalCard(goal) {
    const badge = goal.isCompleted
      ? `<span class="badge badge-success"><i data-lucide="check" class="icon icon-sm"></i> Completed</span>`
      : goal.isOverdue
        ? `<span class="badge badge-danger"><i data-lucide="clock" class="icon icon-sm"></i> Overdue</span>`
        : `<span class="badge badge-primary">In progress</span>`;

    return `
      <article class="goal-card ${goal.isCompleted ? "is-completed" : ""}">
        <div class="goal-card-top">
          <span class="goal-icon"><i data-lucide="${goal.isCompleted ? "circle-check" : "target"}" class="icon"></i></span>
          <div class="goal-title-wrap">
            <div class="goal-name">${escapeHtml(goal.goalName)}</div>
            <div class="goal-desc">${escapeHtml(goal.description || "No description")}</div>
          </div>
          <div class="goal-actions">
            <button class="icon-btn icon-btn-sm" type="button" data-edit-goal="${escapeHtml(goal.id)}" aria-label="Edit ${escapeHtml(goal.goalName)}">
              <i data-lucide="pencil" class="icon"></i>
            </button>
            <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" data-delete-goal="${escapeHtml(goal.id)}" aria-label="Delete ${escapeHtml(goal.goalName)}">
              <i data-lucide="trash-2" class="icon"></i>
            </button>
          </div>
        </div>

        <div class="goal-amount-row">
          <span class="goal-saved">${money(goal.savedPaise)} <small>of ${money(goal.targetPaise)}</small></span>
          <span class="goal-mini-percent">${goal.percent}%</span>
        </div>
        <div class="progress">
          <span class="progress-bar ${goal.isCompleted ? "" : goal.isOverdue ? "is-warning" : ""}" style="width: ${goal.percent}%"></span>
        </div>
        <div class="goal-stats">
          <div class="goal-stat"><span>Target</span><strong>${money(goal.targetPaise)}</strong></div>
          <div class="goal-stat"><span>Remaining</span><strong>${money(goal.remainingPaise)}</strong></div>
          <div class="goal-stat"><span>Contributions</span><strong>${goal.contributionCount}</strong></div>
        </div>
        <div class="goal-footer">
          <span class="goal-deadline"><i data-lucide="calendar" class="icon"></i> ${goal.targetDate ? formatDate(goal.targetDate) : "No target date"}</span>
          ${badge}
        </div>
        <div class="inline-actions">
          <button class="btn btn-outline btn-sm" type="button" data-contribute="${escapeHtml(goal.id)}">
            <i data-lucide="plus" class="icon"></i> Add contribution
          </button>
          <button class="btn btn-ghost btn-sm" type="button" data-view-goal="${escapeHtml(goal.id)}">
            Details <i data-lucide="arrow-right" class="icon"></i>
          </button>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    const goals = filteredGoals();
    if (!goals.length) {
      goalGrid.innerHTML = emptyState({
        icon: "target",
        title: state.goals.length ? "No goals match this filter" : "No savings goals yet",
        message: state.goals.length ? "Try another status filter." : "Create a goal and start tracking contributions towards it.",
        action: state.goals.length ? "" : `<button class="btn btn-primary btn-sm" type="button" data-new-goal><i data-lucide="plus" class="icon"></i> Create a goal</button>`
      });
      goalGrid.style.display = "block";
      refreshIcons(goalGrid);
      return;
    }
    goalGrid.style.display = "";
    goalGrid.innerHTML = goals.map(goalCard).join("");
    refreshIcons(goalGrid);
  }

  function render() {
    renderSummary();
    renderGrid();
  }

  async function loadData() {
    state.goals = await getGoalsWithContributions(state.user.uid);
    render();
  }

  function openGoalModal(goal = null, { reopenDetail = false } = {}) {
    const isEdit = Boolean(goal);
    const defaultDate = addMonths(new Date(), 6);
    const body = `
      <form id="goalForm" novalidate>
        <div class="form-grid">
          <div class="form-field span-2">
            <label for="goalName">Goal name *</label>
            <input class="form-control" type="text" id="goalName" name="goalName" maxlength="80" placeholder="e.g. Emergency fund" value="${escapeHtml(goal?.goalName || "")}" required />
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field">
            <label for="goalTarget">Target amount *</label>
            <div class="input-group">
              <span class="input-prefix">${escapeHtml(currencySymbol(state.currency))}</span>
              <input class="form-control" type="text" id="goalTarget" name="targetAmount" inputmode="decimal" placeholder="0.00" value="${goal?.targetAmountPaise ? escapeHtml(formatPaiseInput(goal.targetAmountPaise)) : ""}" required />
            </div>
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field">
            <label for="goalDate">Target date *</label>
            <input class="form-control" type="date" id="goalDate" name="targetDate" value="${toDateInputValue(goal?.targetDate || defaultDate)}" required />
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field span-2">
            <label for="goalDescription">Description <span class="optional">(optional)</span></label>
            <textarea class="form-control" id="goalDescription" name="description" rows="3" maxlength="500" placeholder="What are you saving for?">${escapeHtml(goal?.description || "")}</textarea>
            <span class="form-error" hidden></span>
          </div>
        </div>
      </form>
    `;

    const modal = openModal({
      title: isEdit ? "Edit savings goal" : "New savings goal",
      subtitle: isEdit ? "Update your target and deadline." : "Set a target and track contributions towards it.",
      body,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="button" data-save>${isEdit ? "Save changes" : "Create goal"}</button>
      `,
      onClose: (result) => {
        if (!result && reopenDetail) openGoalDetail(goal.id);
      }
    });

    const form = modal.element.querySelector("#goalForm");
    const saveButton = modal.element.querySelector("[data-save]");
    modal.element.querySelector("[data-cancel]")?.addEventListener("click", () => modal.close(false));
    saveButton.addEventListener("click", () => form.requestSubmit());
    form.querySelectorAll("input, textarea").forEach((input) => {
      input.addEventListener("input", () => applyFieldError(form, input.name, ""));
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = {
        goalName: form.elements.goalName.value.trim(),
        targetAmount: form.elements.targetAmount.value.trim(),
        targetDate: form.elements.targetDate.value,
        description: form.elements.description.value.trim()
      };
      const errors = {};
      if (!values.goalName) errors.goalName = "Goal name is required.";
      else if (values.goalName.length > 80) errors.goalName = "Goal name must be 80 characters or fewer.";
      const amountError = validateAmount(values.targetAmount);
      if (amountError) errors.targetAmount = amountError;
      if (!values.targetDate) errors.targetDate = "Target date is required.";
      else if (!parseDateInput(values.targetDate)) errors.targetDate = "Enter a valid target date.";
      else if (!isEdit && parseDateInput(values.targetDate) < new Date(new Date().toDateString())) {
        errors.targetDate = "Target date cannot be in the past.";
      }
      const descriptionError = validateDescription(values.description, 500);
      if (descriptionError) errors.description = descriptionError;
      if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([field, message]) => applyFieldError(form, field, message));
        return;
      }

      try {
        buttonLoading(saveButton, true, "Saving…");
        const payload = {
          goalName: values.goalName,
          targetAmountPaise: Number(values.targetAmount.replace(/,/g, "")) * 100,
          targetDate: parseDateInput(values.targetDate),
          description: values.description
        };
        payload.targetAmountPaise = Math.round(payload.targetAmountPaise);
        if (isEdit) {
          await updateGoal(state.user.uid, goal.id, payload);
          toast.success("Goal updated.");
        } else {
          await createGoal(state.user.uid, payload);
          toast.success("Savings goal created.");
        }
        emitDataChanged({ type: "goal-saved" });
        modal.close(true);
        await loadData();
        if (reopenDetail) openGoalDetail(goal.id);
      } catch (error) {
        console.error(error);
        toast.error("Could not save the goal. Please try again.");
        buttonLoading(saveButton, false);
      }
    });

    form.elements.goalName.focus();
    refreshIcons(modal.root);
  }

  function contributionRow(contribution) {
    return `
      <div class="contribution-item">
        <span class="contribution-icon"><i data-lucide="hand-coins" class="icon"></i></span>
        <span class="contribution-info">
          <strong>+ ${money(contribution.amountPaise)}</strong>
          <span>${formatDate(contribution.contributionDate)}${contribution.notes ? ` · ${escapeHtml(contribution.notes)}` : ""}</span>
        </span>
        <span class="contribution-actions">
          <button class="icon-btn icon-btn-sm" type="button" data-edit-contribution="${escapeHtml(contribution.id)}" aria-label="Edit contribution">
            <i data-lucide="pencil" class="icon"></i>
          </button>
          <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" data-delete-contribution="${escapeHtml(contribution.id)}" aria-label="Delete contribution">
            <i data-lucide="trash-2" class="icon"></i>
          </button>
        </span>
      </div>
    `;
  }

  function openGoalDetail(goalId) {
    const goal = state.goals.find((item) => item.id === goalId);
    if (!goal) return;
    const contributions = goal.contributions || [];

    const body = `
      <div class="goal-detail-summary">
        <div class="summary-item">
          <span class="summary-item-icon"><i data-lucide="piggy-bank" class="icon"></i></span>
          <span class="summary-item-text"><span class="summary-item-label">Saved</span><span class="summary-item-value">${money(goal.savedPaise)}</span></span>
        </div>
        <div class="summary-item">
          <span class="summary-item-icon"><i data-lucide="target" class="icon"></i></span>
          <span class="summary-item-text"><span class="summary-item-label">Target</span><span class="summary-item-value">${money(goal.targetPaise)}</span></span>
        </div>
        <div class="summary-item">
          <span class="summary-item-icon"><i data-lucide="hand-coins" class="icon"></i></span>
          <span class="summary-item-text"><span class="summary-item-label">Remaining</span><span class="summary-item-value">${money(goal.remainingPaise)}</span></span>
        </div>
      </div>
      <div class="progress progress-lg">
        <span class="progress-bar" style="width: ${goal.percent}%"></span>
      </div>
      <div class="progress-meta">
        <span>${goal.percent}% funded${goal.isCompleted ? " · goal completed" : ""}</span>
        <span>${goal.targetDate ? `Target ${formatDate(goal.targetDate)}` : "No target date"}</span>
      </div>
      ${goal.description ? `<p class="modal-message" style="margin-top: 14px">${escapeHtml(goal.description)}</p>` : ""}

      <div class="toolbar-row" style="margin-top: 20px">
        <h4 style="font-size: 13.5px; font-weight: 700">Contributions (${contributions.length})</h4>
      </div>
      <div class="contribution-list">
        ${contributions.length ? contributions.map(contributionRow).join("") : `<div class="empty-state" style="padding: 22px"><span class="empty-state-icon"><i data-lucide="hand-coins" class="icon"></i></span><h3>No contributions yet</h3><p>Add your first contribution below.</p></div>`}
      </div>

      <div style="margin-top: 20px; border-top: 1px solid var(--border); padding-top: 16px">
        <h4 style="font-size: 13.5px; font-weight: 700; margin-bottom: 10px">Add a contribution</h4>
        <div class="form-message" data-form-message hidden></div>
        <form id="contributionForm" class="form-grid" novalidate>
          <div class="form-field">
            <label for="contributionAmount">Amount *</label>
            <div class="input-group">
              <span class="input-prefix">${escapeHtml(currencySymbol(state.currency))}</span>
              <input class="form-control" type="text" id="contributionAmount" name="amount" inputmode="decimal" placeholder="0.00" required />
            </div>
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field">
            <label for="contributionDate">Date *</label>
            <input class="form-control" type="date" id="contributionDate" name="date" value="${todayValue()}" required />
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field span-2">
            <label for="contributionNotes">Notes <span class="optional">(optional)</span></label>
            <input class="form-control" type="text" id="contributionNotes" name="notes" maxlength="300" placeholder="e.g. Monthly transfer" />
            <span class="form-error" hidden></span>
          </div>
        </form>
      </div>
    `;

    const modal = openModal({
      title: goal.goalName,
      subtitle: "Goal details and contribution history",
      size: "lg",
      body,
      footer: `
        <button class="btn btn-ghost" type="button" data-close>Close</button>
        <button class="btn btn-outline" type="button" data-edit-goal-detail><i data-lucide="pencil" class="icon"></i> Edit goal</button>
        <button class="btn btn-primary" type="button" data-add-contribution><i data-lucide="plus" class="icon"></i> Add contribution</button>
      `,
      onClose: (result) => {
        if (!result) return;
      }
    });

    const form = modal.element.querySelector("#contributionForm");
    const addButton = modal.element.querySelector("[data-add-contribution]");
    modal.element.querySelector("[data-close]")?.addEventListener("click", () => modal.close(false));
    modal.element.querySelector("[data-edit-goal-detail]")?.addEventListener("click", () => {
      modal.close(false);
      openGoalModal(goal, { reopenDetail: true });
    });
    addButton.addEventListener("click", () => form.requestSubmit());
    form.querySelectorAll("input").forEach((input) => {
      input.addEventListener("input", () => applyFieldError(form, input.name, ""));
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      setFormMessage(form, "");
      const values = {
        amount: form.elements.amount.value.trim(),
        date: form.elements.date.value,
        notes: form.elements.notes.value.trim()
      };
      const errors = validateContribution(values);
      if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([field, message]) => applyFieldError(form, field, message));
        return;
      }
      try {
        buttonLoading(addButton, true, "Adding…");
        await addContribution(state.user.uid, goal.id, {
          amountPaise: Math.round(Number(values.amount.replace(/,/g, "")) * 100),
          contributionDate: parseDateInput(values.date),
          notes: values.notes
        });
        toast.success("Contribution added.");
        emitDataChanged({ type: "contribution-saved" });
        modal.close(true);
        await loadData();
        openGoalDetail(goal.id);
      } catch (error) {
        console.error(error);
        setFormMessage(form, "Could not add the contribution. Please try again.", "error");
        toast.error("Could not add the contribution.");
        buttonLoading(addButton, false);
      }
    });

    modal.element.querySelectorAll("[data-edit-contribution]").forEach((button) => {
      button.addEventListener("click", () => {
        const contribution = contributions.find((item) => item.id === button.dataset.editContribution);
        if (contribution) openContributionModal(goal, contribution);
      });
    });
    modal.element.querySelectorAll("[data-delete-contribution]").forEach((button) => {
      button.addEventListener("click", async () => {
        const contribution = contributions.find((item) => item.id === button.dataset.deleteContribution);
        if (!contribution) return;
        const confirmed = await confirmDialog({
          title: "Delete contribution?",
          message: `This contribution of ${money(contribution.amountPaise)} will be removed from the goal.`,
          confirmText: "Delete contribution",
          danger: true
        });
        if (!confirmed) {
          openGoalDetail(goal.id);
          return;
        }
        try {
          await deleteContribution(state.user.uid, goal.id, contribution.id);
          toast.success("Contribution deleted.");
          emitDataChanged({ type: "contribution-deleted" });
          await loadData();
        } catch (error) {
          console.error(error);
          toast.error("Could not delete the contribution.");
          await loadData();
        }
        openGoalDetail(goal.id);
      });
    });

    refreshIcons(modal.root);
  }

  function openContributionModal(goal, contribution) {
    const isEdit = Boolean(contribution);
    const body = `
      <form id="contributionEditForm" novalidate>
        <div class="form-grid">
          <div class="form-field">
            <label for="editContributionAmount">Amount *</label>
            <div class="input-group">
              <span class="input-prefix">${escapeHtml(currencySymbol(state.currency))}</span>
              <input class="form-control" type="text" id="editContributionAmount" name="amount" inputmode="decimal" value="${escapeHtml(formatPaiseInput(contribution?.amountPaise || 0))}" required />
            </div>
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field">
            <label for="editContributionDate">Date *</label>
            <input class="form-control" type="date" id="editContributionDate" name="date" value="${toDateInputValue(contribution?.contributionDate || new Date())}" required />
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field span-2">
            <label for="editContributionNotes">Notes <span class="optional">(optional)</span></label>
            <input class="form-control" type="text" id="editContributionNotes" name="notes" maxlength="300" value="${escapeHtml(contribution?.notes || "")}" />
            <span class="form-error" hidden></span>
          </div>
        </div>
      </form>
    `;

    const modal = openModal({
      title: isEdit ? "Edit contribution" : "Add contribution",
      subtitle: goal.goalName,
      body,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="button" data-save>${isEdit ? "Save changes" : "Add contribution"}</button>
      `,
      onClose: (result) => {
        if (!result) openGoalDetail(goal.id);
      }
    });

    const form = modal.element.querySelector("#contributionEditForm");
    const saveButton = modal.element.querySelector("[data-save]");
    modal.element.querySelector("[data-cancel]")?.addEventListener("click", () => modal.close(false));
    saveButton.addEventListener("click", () => form.requestSubmit());
    form.querySelectorAll("input").forEach((input) => {
      input.addEventListener("input", () => applyFieldError(form, input.name, ""));
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = {
        amount: form.elements.amount.value.trim(),
        date: form.elements.date.value,
        notes: form.elements.notes.value.trim()
      };
      const errors = validateContribution(values);
      if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([field, message]) => applyFieldError(form, field, message));
        return;
      }
      try {
        buttonLoading(saveButton, true, "Saving…");
        const payload = {
          amountPaise: Math.round(Number(values.amount.replace(/,/g, "")) * 100),
          contributionDate: parseDateInput(values.date),
          notes: values.notes
        };
        if (isEdit) await updateContribution(state.user.uid, goal.id, contribution.id, payload);
        else await addContribution(state.user.uid, goal.id, payload);
        toast.success(isEdit ? "Contribution updated." : "Contribution added.");
        emitDataChanged({ type: "contribution-saved" });
        modal.close(true);
        await loadData();
        openGoalDetail(goal.id);
      } catch (error) {
        console.error(error);
        toast.error("Could not save the contribution. Please try again.");
        buttonLoading(saveButton, false);
      }
    });

    form.elements.amount.focus();
    refreshIcons(modal.root);
  }

  async function removeGoal(goal) {
    const confirmed = await confirmDialog({
      title: "Delete savings goal?",
      message: `“${goal.goalName}” and its ${goal.contributionCount} contribution${goal.contributionCount === 1 ? "" : "s"} will be permanently removed.`,
      confirmText: "Delete goal",
      danger: true
    });
    if (!confirmed) return;
    try {
      await deleteGoal(state.user.uid, goal.id);
      toast.success("Goal deleted.");
      emitDataChanged({ type: "goal-deleted" });
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error("Could not delete the goal. Please try again.");
    }
  }

  function bindEvents() {
    byId("addGoalButton").addEventListener("click", () => openGoalModal());
    statusFilter.addEventListener("change", () => {
      state.status = statusFilter.value;
      renderGrid();
    });
    goalGrid.addEventListener("click", (event) => {
      if (event.target.closest("[data-new-goal]")) {
        openGoalModal();
        return;
      }
      const view = event.target.closest("[data-view-goal]") || event.target.closest("[data-contribute]");
      if (view) {
        const id = view.dataset.viewGoal || view.dataset.contribute;
        openGoalDetail(id);
        return;
      }
      const edit = event.target.closest("[data-edit-goal]");
      if (edit) {
        const goal = state.goals.find((item) => item.id === edit.dataset.editGoal);
        if (goal) openGoalModal(goal);
        return;
      }
      const remove = event.target.closest("[data-delete-goal]");
      if (remove) {
        const goal = state.goals.find((item) => item.id === remove.dataset.deleteGoal);
        if (goal) removeGoal(goal);
      }
    });
  }

  async function init() {
    const session = await initProtectedPage({
      active: "savings",
      title: "Savings goals",
      subtitle: "Save with purpose and track progress"
    });
    if (!session || signal.aborted) return;
    state.user = session.user;
    state.currency = session.profile?.currency || "INR";
    bindEvents();

    try {
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error("Could not load your savings goals. Please try again.");
      goalGrid.style.display = "block";
      goalGrid.innerHTML = emptyState({
        icon: "wifi-off",
        title: "Goals unavailable",
        message: "Check your connection and refresh the page.",
        action: `<button class="btn btn-primary btn-sm" type="button" onclick="window.location.reload()">Retry</button>`
      });
      refreshIcons(goalGrid);
    }
  }

  return init();
}
