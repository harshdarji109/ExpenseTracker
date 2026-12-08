import { navigation } from "./navigation.js";
import { defineConfig } from "vite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

const pages = [
  "index",
  "login",
  "register",
  "forgot-password",
  "dashboard",
  "money",
  "subscriptions",
  "expenses",
  "expense-form",
  "categories",
  "budgets",
  "savings",
  "reports",
  "profile",
  "settings"
];

export default defineConfig({
  plugins: [navigation, {
    name: "installable-app",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(/<meta name="theme-color"[^>]*>/g, "").replace("</head>", `
        <meta name="theme-color" content="#151714">
        <link rel="manifest" href="/manifest.webmanifest">
        <link rel="apple-touch-icon" href="/ledger-192.png">
        <script defer src="/install.js"></script>
      </head>`);
    }
  }],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: Object.fromEntries(
        pages.map((page) => [page, resolve(root, `${page}.html`)])
      ),
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/firebase") || id.includes("node_modules/@firebase")) return "firebase";
          if (id.includes("node_modules/chart.js")) return "charts";
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173,
    open: false
  },
  preview: {
    port: 4173
  }
});
