const NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", href: "dashboard.html", icon: "layout-dashboard" },
  { key: "expenses", label: "Expenses", href: "expenses.html", icon: "receipt-text" },
  { key: "money", label: "Money", href: "money.html", icon: "landmark" },
  { key: "subscriptions", label: "Subscriptions", href: "subscriptions.html", icon: "calendar-clock" },
  { key: "categories", label: "Categories", href: "categories.html", icon: "tags" },
  { key: "budgets", label: "Budgets", href: "budgets.html", icon: "wallet" },
  { key: "savings", label: "Savings Goals", href: "savings.html", icon: "piggy-bank" },
  { key: "reports", label: "Reports", href: "reports.html", icon: "file-bar-chart" }
];

const ACCOUNT_ITEMS = [
  { key: "profile", label: "Profile", href: "profile.html", icon: "user-round" },
  { key: "settings", label: "Settings", href: "settings.html", icon: "settings" }
];

function navItem(item, active) {
  const isActive = item.key === active;
  return `
    <a class="nav-item${isActive ? " is-active" : ""}" href="${item.href}" ${isActive ? 'aria-current="page"' : ""}>
      <span class="nav-icon"><i data-lucide="${item.icon}" class="icon"></i></span>
      <span>${item.label}</span>
    </a>
  `;
}

export function sidebarMarkup(active) {
  return `
    <div class="sidebar-inner">
      <div class="sidebar-brand">
        <a class="brand" href="dashboard.html" aria-label="Expense Tracker dashboard">
          <span class="brand-mark"><i data-lucide="receipt-indian-rupee" class="icon"></i></span>
          <span class="brand-text">
            <strong>Expense</strong>
            <span>Tracker</span>
          </span>
        </a>
        <button class="icon-btn sidebar-close" type="button" data-sidebar-close aria-label="Close navigation">
          <i data-lucide="x" class="icon"></i>
        </button>
      </div>

      <nav class="sidebar-nav" aria-label="Primary navigation">
        <span class="nav-label">Overview</span>
        ${NAV_ITEMS.map((item) => navItem(item, active)).join("")}
        <span class="nav-label">Account</span>
        ${ACCOUNT_ITEMS.map((item) => navItem(item, active)).join("")}
      </nav>

      <div class="sidebar-footer">
        <div class="sidebar-user" style="visibility:hidden">
          <span class="avatar avatar-sm"></span>
          <span class="sidebar-user-text">
            <strong></strong>
            <span></span>
          </span>
        </div>
        <button class="nav-item nav-item-logout" type="button" data-logout disabled>
          <span class="nav-icon"><i data-lucide="log-out" class="icon"></i></span>
          <span>Sign out</span>
        </button>
      </div>
    </div>
  `;
}
