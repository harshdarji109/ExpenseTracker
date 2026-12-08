import { rate } from "./rates.js";
import { DEFAULT_CURRENCY, MAX_AMOUNT_PAISE } from "./constants.js";

const LOCALES = {
  INR: "en-IN",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
  AED: "en-AE"
};

export function fromPaise(paise) {
  return Number(paise || 0) / 100;
}

export function toPaise(rupees) {
  const value = Number(rupees);
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100);
}

export function roundPaise(paise) {
  return Math.round(Number(paise) || 0);
}

export function isValidAmountPaise(paise) {
  return Number.isInteger(paise) && paise > 0 && paise <= MAX_AMOUNT_PAISE;
}

export function currencySymbol(currency = DEFAULT_CURRENCY) {
  const locale = LOCALES[currency] || "en-IN";
  try {
    const parts = new Intl.NumberFormat(locale, { style: "currency", currency }).formatToParts(0);
    return parts.find((part) => part.type === "currency")?.value || currency;
  } catch {
    return currency;
  }
}

export function formatCurrency(paise, currency = DEFAULT_CURRENCY, options = {}) {
  if (!rate(currency)) currency = "INR";
  const locale = LOCALES[currency] || "en-IN";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
      ...options
    }).format(fromPaise(paise) * rate(currency));
  } catch {
    return `₹${fromPaise(paise).toFixed(2)}`;
  }
}

export function formatINR(paise) {
  return formatCurrency(paise, "INR");
}

export function formatNumber(value, options = {}) {
  return new Intl.NumberFormat("en-IN", options).format(Number(value) || 0);
}

export function formatCompactCurrency(paise, currency = DEFAULT_CURRENCY) {
  if (!rate(currency)) currency = "INR";
  const locale = LOCALES[currency] || "en-IN";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1
    }).format(fromPaise(paise) * rate(currency));
  } catch {
    return formatCurrency(paise, currency);
  }
}

export function parseAmountToPaise(rawValue) {
  if (typeof rawValue === "string") {
    const cleaned = rawValue.replace(/,/g, "").replace(/[₹$\s€£]/g, "");
    if (!cleaned) return 0;
    return toPaise(Number(cleaned));
  }
  return toPaise(rawValue);
}

export function formatPaiseInput(paise) {
  return fromPaise(paise).toFixed(2).replace(/\.00$/, "");
}

export function percent(value, total, digits = 0) {
  if (!total) return 0;
  const raw = (Number(value) / Number(total)) * 100;
  return Number(raw.toFixed(digits));
}
