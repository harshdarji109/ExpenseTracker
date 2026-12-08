import { formatDate, toDate } from "./date.js";
import { fromPaise } from "./currency.js";

const FORMULA_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

export function neutralizeCsvFormula(value) {
  const text = String(value ?? "");
  if (!text) return text;
  const first = text[0];
  if (FORMULA_PREFIXES.includes(first)) return `'${text}`;
  return text;
}

export function escapeCsvValue(value) {
  const safe = neutralizeCsvFormula(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsv(headers, rows) {
  const lines = [
    headers.map(escapeCsvValue).join(","),
    ...rows.map((row) => row.map(escapeCsvValue).join(","))
  ];
  return lines.join("\r\n");
}

export function expenseRowsForCsv(expenses, categoryNames = {}) {
  return expenses.map((expense) => {
    const date = toDate(expense.expenseDate);
    return [
      expense.id || "",
      expense.title || "",
      fromPaise(expense.amountPaise).toFixed(2),
      categoryNames[expense.categoryId] || "Uncategorized",
      date ? formatDate(date) : "",
      date ? date.toISOString().slice(0, 10) : "",
      expense.paymentMethod || "",
      expense.description || ""
    ];
  });
}

export function expensesToCsv(expenses, categoryNames = {}) {
  const headers = [
    "Expense ID",
    "Title",
    "Amount (INR)",
    "Category",
    "Date",
    "ISO Date",
    "Payment Method",
    "Description"
  ];
  return buildCsv(headers, expenseRowsForCsv(expenses, categoryNames));
}

export function downloadBlob(filename, content, mimeType = "text/csv;charset=utf-8") {
  const blob = new Blob([`\uFEFF${content}`], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadCsv(filename, csv) {
  downloadBlob(filename, csv, "text/csv;charset=utf-8");
}

export function exportExpensesCsv(expenses, categoryNames, filename) {
  const csv = expensesToCsv(expenses, categoryNames);
  downloadCsv(filename, csv);
  return expenses.length;
}
