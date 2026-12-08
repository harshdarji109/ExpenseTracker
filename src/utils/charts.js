import { rate } from "./rates.js";
import Chart from "chart.js/auto";
import { onThemeChange } from "./theme.js";

const registry = new Map();

function cssVar(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function chartTheme() {
  return {
    text: cssVar("--text-secondary", "#64748B"),
    strongText: cssVar("--text-primary", "#1E293B"),
    grid: cssVar("--chart-grid", "rgba(148, 163, 184, 0.18)"),
    surface: cssVar("--card-bg", "#FFFFFF"),
    primary: cssVar("--primary", "#10B981"),
    danger: cssVar("--danger", "#EF4444")
  };
}

function mergeDeep(target, source) {
  if (!source) return target;
  const output = { ...target };
  Object.entries(source).forEach(([key, value]) => {
    if (value && typeof value === "object" && !Array.isArray(value) && typeof target[key] === "object") {
      output[key] = mergeDeep(target[key], value);
    } else {
      output[key] = value;
    }
  });
  return output;
}

function baseOptions(theme, currency = "INR") {
  const money = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2
  });
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? false : { duration: 200, easing: "easeOutQuad" },
    interaction: { mode: "nearest", intersect: false },
    plugins: {
      legend: {
        labels: {
          color: theme.text,
          usePointStyle: true,
          pointStyle: "circle",
          boxWidth: 8,
          boxHeight: 8,
          padding: 16,
          font: { family: "'Plus Jakarta Sans', system-ui, sans-serif", size: 12 }
        }
      },
      tooltip: {
        backgroundColor: theme.surface,
        titleColor: theme.strongText,
        bodyColor: theme.text,
        borderColor: theme.grid,
        borderWidth: 1,
        padding: 12,
        cornerRadius: 10,
        titleFont: { family: "'Plus Jakarta Sans', system-ui, sans-serif", weight: "600" },
        bodyFont: { family: "'Plus Jakarta Sans', system-ui, sans-serif" },
        displayColors: true,
        boxPadding: 4,
        callbacks: {
          label(context) {
            const label = context.dataset.label ? `${context.dataset.label}: ` : "";
            const value = context.parsed?.y ?? context.parsed?.x ?? context.parsed;
            if (typeof value === "number") {
              return `${label}${money.format(value)}`;
            }
            return `${label}${value}`;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { color: theme.grid, drawBorder: false },
        ticks: { color: theme.text, font: { size: 12, family: "Consolas, monospace" } }
      },
      y: {
        grid: { color: theme.grid, drawBorder: false },
        ticks: { color: theme.text, font: { size: 12, family: "Consolas, monospace" } }
      }
    }
  };
}

export function destroyChart(chartId) {
  const existing = registry.get(chartId);
  if (existing) {
    existing.destroy();
    registry.delete(chartId);
  }
}

export function destroyAllCharts() {
  Array.from(registry.keys()).forEach(destroyChart);
}

export function upsertChart(chartId, config) {
  const canvas = document.getElementById(chartId);
  if (!canvas) return null;
  const theme = chartTheme();
  const factor = rate(config.currency || "INR");
  if (!factor) config.currency = "INR";
  else if (factor !== 1) {
    config.data = { ...config.data, datasets: config.data.datasets.map(series => ({
      ...series, data: series.data.map(value => value * factor)
    })) };
  }
  const options = mergeDeep(baseOptions(theme, config.currency || "INR"), config.options);
  if (config.type === "doughnut") delete options.scales;
  const existing = registry.get(chartId);

  if (existing && existing.config.type === config.type) {
    existing.data = config.data;
    existing.options = options;
    existing.update();
    return existing;
  }

  if (existing) existing.destroy();
  const chart = new Chart(canvas, {
    ...config,
    type: config.type,
    data: config.data,
    options
  });
  registry.set(chartId, chart);
  return chart;
}

export function themeRefreshHandler(renderFn) {
  return onThemeChange(() => {
    destroyAllCharts();
    renderFn();
  });
}

export function currencyTickCallback(currency = "INR") {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return (value) => new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 1
  }).format(Number(value) || 0);
}

export function rupeesSeries(paiseValues) {
  return paiseValues.map((value) => Number((Number(value || 0) / 100).toFixed(2)));
}

export function createDoughnutConfig(items, { colors = [], label = "Spent" } = {}) {
  return {
    type: "doughnut",
    data: {
      labels: items.map((item) => item.label),
      datasets: [{
        label,
        data: items.map((item) => Number((item.value / 100).toFixed(2))),
        backgroundColor: items.map((item, index) => item.color || colors[index % colors.length]),
        borderWidth: 2,
        borderColor: cssVar("--card-bg", "#FFFFFF"),
        hoverOffset: 6
      }]
    },
    options: {
      cutout: "64%",
      plugins: {
        legend: { position: "bottom" }
      }
    }
  };
}

export { Chart };
