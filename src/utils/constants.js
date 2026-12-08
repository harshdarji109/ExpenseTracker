export const APP_NAME = "Expense Tracker";

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash", icon: "banknote" },
  { value: "upi", label: "UPI", icon: "smartphone" },
  { value: "debit-card", label: "Debit Card", icon: "credit-card" },
  { value: "credit-card", label: "Credit Card", icon: "credit-card" },
  { value: "bank-transfer", label: "Bank Transfer", icon: "landmark" },
  { value: "other", label: "Other", icon: "circle-ellipsis" }
];

export const PAYMENT_METHOD_LABELS = Object.fromEntries(
  PAYMENT_METHODS.map((method) => [method.value, method.label])
);

export const CURRENCIES = [
  { code: "INR", label: "Indian Rupee (INR)", locale: "en-IN" },
  { code: "USD", label: "US Dollar (USD)", locale: "en-US" },
  { code: "EUR", label: "Euro (EUR)", locale: "de-DE" },
  { code: "GBP", label: "British Pound (GBP)", locale: "en-GB" },
  { code: "AED", label: "UAE Dirham (AED)", locale: "en-AE" }
];

export const DEFAULT_CURRENCY = "INR";

export const DEFAULT_CATEGORIES = [
  { id: "food-dining", name: "Food and Dining", icon: "utensils", color: "#F97316" },
  { id: "transportation", name: "Transportation", icon: "car-front", color: "#3B82F6" },
  { id: "shopping", name: "Shopping", icon: "shopping-bag", color: "#EC4899" },
  { id: "entertainment", name: "Entertainment", icon: "clapperboard", color: "#8B5CF6" },
  { id: "education", name: "Education", icon: "graduation-cap", color: "#0EA5E9" },
  { id: "healthcare", name: "Healthcare", icon: "heart-pulse", color: "#EF4444" },
  { id: "bills-utilities", name: "Bills and Utilities", icon: "receipt-text", color: "#F59E0B" },
  { id: "travel", name: "Travel", icon: "plane", color: "#14B8A6" },
  { id: "groceries", name: "Groceries", icon: "shopping-basket", color: "#84CC16" },
  { id: "other", name: "Other", icon: "circle-ellipsis", color: "#64748B" }
];

export const CATEGORY_COLORS = [
  "#10B981", "#059669", "#0EA5E9", "#3B82F6", "#6366F1",
  "#8B5CF6", "#EC4899", "#F43F5E", "#EF4444", "#F97316",
  "#F59E0B", "#EAB308", "#84CC16", "#14B8A6", "#64748B"
];

export const CATEGORY_ICONS = [
  "utensils", "car-front", "shopping-bag", "clapperboard", "graduation-cap",
  "heart-pulse", "receipt-text", "plane", "shopping-basket", "circle-ellipsis",
  "coffee", "house", "gift", "dumbbell", "baby", "paw-print", "briefcase",
  "book-open", "gamepad-2", "music", "fuel", "bus", "train-front", "smartphone",
  "laptop", "shirt", "stethoscope", "pill", "wrench", "hammer", "wifi",
  "droplet", "flame", "tv", "film", "ticket", "banknote", "piggy-bank",
  "wallet", "credit-card", "landmark", "hand-coins", "sparkles", "scissors"
];

export const THEME_STORAGE_KEY = "expense-tracker-theme";

export const EXPENSE_PAGE_SIZE = 10;
export const SEARCH_SCAN_LIMIT = 500;
export const EXPORT_SCAN_LIMIT = 5000;

export const MAX_AMOUNT_PAISE = 10000000000;
export const BUDGET_ALERT_THRESHOLDS = [80, 100];

export const CHART_PALETTE = [
  "#10B981", "#3B82F6", "#EC4899", "#8B5CF6", "#F59E0B",
  "#14B8A6", "#EF4444", "#84CC16", "#6366F1", "#F97316"
];
