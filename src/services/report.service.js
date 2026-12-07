const UNCATEGORIZED = {
  id: "uncategorized",
  name: "Uncategorized",
  icon: "circle-help",
  color: "#64748B"
};

export function summarizeExpenses(expenses = []) {
  const totalPaise = expenses.reduce((total, expense) => total + (Number(expense.amountPaise) || 0), 0);
  const count = expenses.length;
  const highestExpense = expenses.reduce((highest, expense) => {
    if (!highest || expense.amountPaise > highest.amountPaise) return expense;
    return highest;
  }, null);
  return {
    totalPaise,
    count,
    averagePaise: count ? Math.round(totalPaise / count) : 0,
    highestExpense
  };
}

export function groupExpensesByCategory(expenses = [], categories = []) {
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const groups = new Map();
  let total = 0;
  expenses.forEach((expense) => {
    const amount = Number(expense.amountPaise) || 0;
    total += amount;
    const current = groups.get(expense.categoryId) || { totalPaise: 0, count: 0 };
    current.totalPaise += amount;
    current.count += 1;
    groups.set(expense.categoryId, current);
  });
  return Array.from(groups.entries())
    .map(([categoryId, value]) => {
      const category = categoryMap.get(categoryId);
      return {
        categoryId,
        name: category?.categoryName || UNCATEGORIZED.name,
        icon: category?.icon || UNCATEGORIZED.icon,
        color: category?.color || UNCATEGORIZED.color,
        totalPaise: value.totalPaise,
        count: value.count,
        percent: total ? Math.round((value.totalPaise / total) * 100) : 0
      };
    })
    .sort((a, b) => b.totalPaise - a.totalPaise);
}

export function groupExpensesByMonth(expenses = []) {
  const groups = new Map();
  expenses.forEach((expense) => {
    const date = expense.expenseDate instanceof Date ? expense.expenseDate : new Date(expense.expenseDate);
    if (Number.isNaN(date.getTime())) return;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const current = groups.get(key) || {
      key,
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      totalPaise: 0,
      count: 0
    };
    current.totalPaise += Number(expense.amountPaise) || 0;
    current.count += 1;
    groups.set(key, current);
  });
  return Array.from(groups.values())
    .map((item) => ({
      ...item,
      label: new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric" }).format(
        new Date(item.year, item.month - 1, 1)
      )
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export function groupExpensesByPaymentMethod(expenses = []) {
  const labels = {
    cash: "Cash",
    upi: "UPI",
    "debit-card": "Debit Card",
    "credit-card": "Credit Card",
    "bank-transfer": "Bank Transfer",
    other: "Other"
  };
  const groups = new Map();
  expenses.forEach((expense) => {
    const key = expense.paymentMethod || "other";
    const current = groups.get(key) || { method: key, label: labels[key] || "Other", totalPaise: 0, count: 0 };
    current.totalPaise += Number(expense.amountPaise) || 0;
    current.count += 1;
    groups.set(key, current);
  });
  return Array.from(groups.values()).sort((a, b) => b.totalPaise - a.totalPaise);
}

export function getMostExpensiveCategory(categoryGroups = []) {
  return categoryGroups[0] || null;
}

export function averageDailySpending(expenses = [], startDate, endDate) {
  const { totalPaise } = summarizeExpenses(expenses);
  const start = new Date(startDate);
  const end = new Date(endDate);
  const days = Math.max(1, Math.ceil((end - start) / 86400000));
  return Math.round(totalPaise / days);
}

export function buildCsvFileName(prefix, startDate, endDate) {
  const start = startDate ? new Date(startDate).toISOString().slice(0, 10) : "";
  const end = endDate ? new Date(endDate).toISOString().slice(0, 10) : "";
  const range = start && end ? `${start}_to_${end}` : new Date().toISOString().slice(0, 10);
  return `${prefix}_${range}.csv`;
}
