
import {
  createCategory,
  deleteCategory,
  getCategories,
  getCategoryUsageCounts,
  setCategoryArchived,
  updateCategory
} from "../services/category.service.js";
import { CATEGORY_COLORS, CATEGORY_ICONS } from "../utils/constants.js";
import { emitDataChanged, escapeHtml } from "../utils/helpers.js";
import { refreshIcons } from "../utils/icons.js";
import { buttonLoading } from "../components/loader.js";
import { confirmDialog, openModal } from "../components/modal.js";
import { toast } from "../components/toast.js";
import { applyFieldError, validateCategoryName } from "../utils/validators.js";

export function mount({ initProtectedPage, byId, signal }) {
  const grid = byId("categoryGrid");
  const addButton = byId("addCategoryButton");
  const searchInput = byId("categorySearch");
  const statusFilter = byId("categoryStatusFilter");
  const clearButton = byId("clearCategoryFilters");

  const state = {
    user: null,
    categories: [],
    usage: {},
    query: "",
    status: "all"
  };

  function totalUsage() {
    return Object.values(state.usage).reduce((total, count) => total + (Number(count) || 0), 0);
  }

  function renderSummary() {
    byId("totalCount").textContent = String(state.categories.length);
    byId("activeCount").textContent = String(state.categories.filter((c) => !c.isArchived).length);
    byId("archivedCount").textContent = String(state.categories.filter((c) => c.isArchived).length);
    byId("usageCount").textContent = String(totalUsage());
  }

  function filteredCategories() {
    const query = state.query.trim().toLowerCase();
    return state.categories.filter((category) => {
      if (state.status === "active" && category.isArchived) return false;
      if (state.status === "archived" && !category.isArchived) return false;
      if (query && !category.categoryName.toLowerCase().includes(query)) return false;
      return true;
    });
  }

  function categoryCard(category) {
    const count = state.usage[category.id] || 0;
    return `
      <article class="category-card ${category.isArchived ? "is-archived" : ""}">
        <div class="category-card-header">
          <span class="category-icon" style="--cat-color: ${escapeHtml(category.color || "#64748B")}">
            <i data-lucide="${escapeHtml(category.icon || "circle-ellipsis")}" class="icon"></i>
          </span>
          <div class="category-title-wrap">
            <div class="category-name">${escapeHtml(category.categoryName)}</div>
            <div class="category-badges">
              ${category.isDefault ? `<span class="badge badge-neutral">Default</span>` : `<span class="badge badge-primary">Custom</span>`}
              ${category.isArchived ? `<span class="badge badge-warning"><i data-lucide="archive" class="icon icon-sm"></i> Archived</span>` : ""}
            </div>
          </div>
          <div class="category-actions">
            <button class="icon-btn icon-btn-sm" type="button" data-edit="${escapeHtml(category.id)}" aria-label="Edit ${escapeHtml(category.categoryName)}">
              <i data-lucide="pencil" class="icon"></i>
            </button>
            <button class="icon-btn icon-btn-sm" type="button" data-archive="${escapeHtml(category.id)}" aria-label="${category.isArchived ? "Restore" : "Archive"} ${escapeHtml(category.categoryName)}">
              <i data-lucide="${category.isArchived ? "archive-restore" : "archive"}" class="icon"></i>
            </button>
            <button class="icon-btn icon-btn-sm icon-btn-danger" type="button" data-delete="${escapeHtml(category.id)}" aria-label="Delete ${escapeHtml(category.categoryName)}">
              <i data-lucide="trash-2" class="icon"></i>
            </button>
          </div>
        </div>
        <div class="category-meta">
          <span class="category-usage"><i data-lucide="receipt-text" class="icon"></i> ${count} expense${count === 1 ? "" : "s"}</span>
          <span class="text-muted">${category.isDefault ? "Starter category" : "Custom category"}</span>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    const items = filteredCategories();
    if (!items.length) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1">
          <span class="empty-state-icon"><i data-lucide="tags" class="icon"></i></span>
          <h3>${state.query || state.status !== "all" ? "No matching categories" : "No categories yet"}</h3>
          <p>${state.query || state.status !== "all" ? "Try clearing the search or status filter." : "Create your first category to start organizing expenses."}</p>
          <button class="btn btn-primary btn-sm" type="button" data-add>Add category</button>
        </div>
      `;
      refreshIcons(grid);
      return;
    }
    grid.innerHTML = items.map(categoryCard).join("");
    refreshIcons(grid);
  }

  async function loadData() {
    const categories = await getCategories(state.user.uid);
    let usage = {};
    try {
      usage = await getCategoryUsageCounts(state.user.uid, categories.map((item) => item.id));
    } catch (error) {
      console.warn("Could not load category usage counts", error);
    }
    state.categories = categories;
    state.usage = usage || {};
    renderSummary();
    renderGrid();
  }

  function updatePreview(form, icon, color) {
    const preview = form.querySelector("[data-preview]");
    const name = form.querySelector('[name="categoryName"]').value.trim() || "Category name";
    if (!preview) return;
    preview.style.setProperty("--cat-color", color);
    const iconEl = preview.querySelector("[data-preview-icon]");
    iconEl.innerHTML = `<i data-lucide="${escapeHtml(icon)}" class="icon"></i>`;
    preview.querySelector("[data-preview-name]").textContent = name;
    iconEl.style.setProperty("--cat-color", color);
    refreshIcons(iconEl);
  }

  function openCategoryModal(category = null) {
    const isEdit = Boolean(category);
    let selectedIcon = category?.icon || "utensils";
    let selectedColor = category?.color || CATEGORY_COLORS[0];

    const iconOptions = [...new Set(CATEGORY_ICONS)].map((name) => `
      <button class="icon-option ${name === selectedIcon ? "is-selected" : ""}" type="button" data-icon="${name}" aria-label="Choose ${name} icon">
        <i data-lucide="${name}" class="icon"></i>
      </button>
    `).join("");

    const colorOptions = CATEGORY_COLORS.map((color) => `
      <button class="color-swatch ${color === selectedColor ? "is-selected" : ""}" type="button" data-color="${color}" style="--swatch: ${color}" aria-label="Choose color ${color}"></button>
    `).join("");

    const body = `
      <form id="categoryForm" novalidate>
        <div class="form-grid">
          <div class="form-field span-2">
            <label for="categoryName">Category name *</label>
            <input class="form-control" type="text" id="categoryName" name="categoryName" maxlength="40" placeholder="e.g. Subscriptions" value="${escapeHtml(category?.categoryName || "")}" required />
            <span class="form-error" hidden></span>
          </div>
          <div class="form-field span-2">
            <label>Icon</label>
            <div class="icon-picker" data-icon-picker>${iconOptions}</div>
          </div>
          <div class="form-field span-2">
            <label>Color</label>
            <div class="color-picker">
              ${colorOptions}
              <input class="color-native" type="color" value="${escapeHtml(selectedColor)}" aria-label="Choose custom color" data-color-native />
            </div>
          </div>
          <div class="form-field span-2">
            <label>Preview</label>
            <div class="category-preview" data-preview style="--cat-color: ${escapeHtml(selectedColor)}">
              <span class="category-icon" data-preview-icon style="--cat-color: ${escapeHtml(selectedColor)}">
                <i data-lucide="${escapeHtml(selectedIcon)}" class="icon"></i>
              </span>
              <div>
                <div class="category-name" data-preview-name>${escapeHtml(category?.categoryName || "Category name")}</div>
                <div class="table-sub">This is how the category will appear across the app.</div>
              </div>
            </div>
          </div>
        </div>
      </form>
    `;

    const modal = openModal({
      title: isEdit ? "Edit category" : "Add category",
      subtitle: isEdit ? "Update the name, icon or color." : "Create a category for a type of spending.",
      size: "md",
      body,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
        <button class="btn btn-primary" type="button" data-save>${isEdit ? "Save changes" : "Create category"}</button>
      `
    });

    const form = modal.element.querySelector("#categoryForm");
    const saveButton = modal.element.querySelector("[data-save]");
    const nameInput = form.elements.categoryName;

    form.querySelectorAll("[data-icon]").forEach((button) => {
      button.addEventListener("click", () => {
        selectedIcon = button.dataset.icon;
        form.querySelectorAll("[data-icon]").forEach((item) => item.classList.toggle("is-selected", item === button));
        updatePreview(form, selectedIcon, selectedColor);
      });
    });

    const syncColors = () => {
      form.querySelectorAll("[data-color]").forEach((item) => {
        item.classList.toggle("is-selected", item.dataset.color.toLowerCase() === selectedColor.toLowerCase());
      });
      form.querySelector("[data-color-native]").value = selectedColor;
    };

    form.querySelectorAll("[data-color]").forEach((button) => {
      button.addEventListener("click", () => {
        selectedColor = button.dataset.color;
        syncColors();
        updatePreview(form, selectedIcon, selectedColor);
      });
    });
    form.querySelector("[data-color-native]").addEventListener("input", (event) => {
      selectedColor = event.target.value;
      syncColors();
      updatePreview(form, selectedIcon, selectedColor);
    });

    nameInput.addEventListener("input", () => {
      applyFieldError(form, "categoryName", "");
      updatePreview(form, selectedIcon, selectedColor);
    });

    modal.element.querySelector("[data-cancel]")?.addEventListener("click", () => modal.close(false));
    saveButton.addEventListener("click", () => form.requestSubmit());

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const error = validateCategoryName(name);
      if (error) {
        applyFieldError(form, "categoryName", error);
        nameInput.focus();
        return;
      }
      const duplicate = state.categories.some(
        (item) => item.id !== category?.id && item.categoryName.trim().toLowerCase() === name.toLowerCase()
      );
      if (duplicate) {
        applyFieldError(form, "categoryName", "A category with this name already exists.");
        nameInput.focus();
        return;
      }
      try {
        buttonLoading(saveButton, true, isEdit ? "Saving…" : "Creating…");
        if (isEdit) {
          await updateCategory(state.user.uid, category.id, { name, icon: selectedIcon, color: selectedColor });
          toast.success("Category updated.");
        } else {
          await createCategory(state.user.uid, { name, icon: selectedIcon, color: selectedColor });
          toast.success("Category created.");
        }
        modal.close(true);
        emitDataChanged({ type: "category-saved" });
        await loadData();
      } catch (error2) {
        console.error(error2);
        toast.error("Could not save the category. Please try again.");
        buttonLoading(saveButton, false);
      }
    });

    nameInput.focus();
    refreshIcons(modal.root);
  }

  async function toggleArchive(category) {
    try {
      await setCategoryArchived(state.user.uid, category.id, !category.isArchived);
      toast.success(category.isArchived ? "Category restored." : "Category archived.");
      emitDataChanged({ type: "category-archived" });
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error("Could not update the category. Please try again.");
    }
  }

  async function removeCategory(category) {
    const usage = state.usage[category.id] || 0;
    if (usage > 0) {
      const archive = await confirmDialog({
        title: "Category is in use",
        message: `“${category.categoryName}” is used by ${usage} expense${usage === 1 ? "" : "s"}. Deleting it would leave those records uncategorized.`,
        details: `<span>Archive the category instead to hide it from new expenses while keeping history intact.</span>`,
        confirmText: "Archive category",
        cancelText: "Keep category"
      });
      if (archive) await toggleArchive(category);
      return;
    }
    const confirmed = await confirmDialog({
      title: "Delete category?",
      message: `“${category.categoryName}” will be permanently removed. This cannot be undone.`,
      confirmText: "Delete category",
      danger: true
    });
    if (!confirmed) return;
    try {
      await deleteCategory(state.user.uid, category.id);
      toast.success("Category deleted.");
      emitDataChanged({ type: "category-deleted" });
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error(error.message === "schedule-in-use" ? "Change the recurring schedule before deleting this category." : "Could not delete the category. Please try again.");
    }
  }

  function bindEvents() {
    addButton.addEventListener("click", () => openCategoryModal());
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      renderGrid();
    });
    statusFilter.addEventListener("change", () => {
      state.status = statusFilter.value;
      renderGrid();
    });
    clearButton.addEventListener("click", () => {
      searchInput.value = "";
      statusFilter.value = "all";
      state.query = "";
      state.status = "all";
      renderGrid();
    });
    grid.addEventListener("click", (event) => {
      if (event.target.closest("[data-add]")) {
        openCategoryModal();
        return;
      }
      const edit = event.target.closest("[data-edit]");
      if (edit) {
        const category = state.categories.find((item) => item.id === edit.dataset.edit);
        if (category) openCategoryModal(category);
        return;
      }
      const archive = event.target.closest("[data-archive]");
      if (archive) {
        const category = state.categories.find((item) => item.id === archive.dataset.archive);
        if (category) toggleArchive(category);
        return;
      }
      const remove = event.target.closest("[data-delete]");
      if (remove) {
        const category = state.categories.find((item) => item.id === remove.dataset.delete);
        if (category) removeCategory(category);
      }
    });
  }

  async function init() {
    const session = await initProtectedPage({
      active: "categories",
      title: "Categories",
      subtitle: "Organize the way you spend"
    });
    if (!session || signal.aborted) return;
    state.user = session.user;
    bindEvents();

    try {
      await loadData();
    } catch (error) {
      console.error(error);
      toast.error("Could not load your categories. Please try again.");
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1">
          <span class="empty-state-icon"><i data-lucide="wifi-off" class="icon"></i></span>
          <h3>Categories unavailable</h3>
          <p>Check your connection and refresh the page.</p>
        </div>
      `;
      refreshIcons(grid);
    }
  }

  return init();
}
