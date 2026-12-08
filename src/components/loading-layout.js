const bar = (width, height = 12) =>
  `<span class="skeleton" style="width:${width}%;height:${height}px"></span>`;
const card = body => `<div class="skeleton-card">${body}</div>`;
const grid = (count, body, columns = count) =>
  `<div class="loading-grid cols-${columns}">${card(body).repeat(count)}</div>`;
const stats = grid(4, bar(35) + bar(65, 26) + bar(48));
const filters = card(bar(24) + bar(100, 40));
const charts = grid(2, bar(42, 18) + bar(100, 220));
const fields = (bar(32) + bar(100, 42)).repeat(4);
const tiles = grid(6, bar(45, 20) + bar(85) + bar(60), 3);
const rows = card((`<div class="loading-row"><span class="skeleton skeleton-circle"></span>${bar(38)}${bar(20)}</div>`).repeat(6));

export function loadingLayout(page) {
  const layouts = {
    dashboard: grid(3, bar(35) + bar(65, 26) + bar(48)) + charts + rows,
    subscriptions: filters + rows,
    money: filters + rows,
    expenses: filters + rows,
    categories: stats + filters + tiles,
    budgets: card(bar(35) + bar(55, 34) + bar(100, 16)) + tiles,
    savings: stats + tiles,
    reports: filters + stats + charts,
    profile: grid(2, fields),
    settings: grid(2, fields) + filters,
    "expense-form": card(fields + bar(30, 44))
  };
  return `<div class="page-content loading-layout" role="status" aria-label="Loading page">
    <div aria-hidden="true" class="loading-stack">${bar(32, 28)}${bar(55)}${layouts[page]}</div>
    <a class="loading-retry" href="">Taking longer than expected? Retry</a>
  </div>`;
}
