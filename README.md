# Expense Tracker

A production-oriented personal finance dashboard built with **HTML5, CSS3, vanilla JavaScript, Firebase, Chart.js and Vite**. It covers authentication, expense CRUD, categories, monthly budgets, savings goals, reports, CSV export, profile/settings and account management across 13 pages.

No UI framework and no backend server: Firebase Auth handles identity, Firestore stores user-scoped data, and Cloud Firestore Security Rules enforce ownership and data validation.

## Features

- Email/password registration, login, logout and password reset
- Email verification banner with resend support
- Dashboard with monthly totals, budget status, recent expenses and savings snapshot
- Expense CRUD with title, amount, date, category, payment method and notes
- Server-side cursor pagination, filtering and up to 500-record search
- Category management with archive/restore
- Per-month budgets, overall or per-category, with safe/warning/exceeded states
- Savings goals with contributions, progress, deadlines and completion states
- Reports with 6/12-month trends, category and payment breakdowns, top expenses and CSV export
- Light, dark and system themes with chart re-rendering
- Profile and settings pages, demo data seeding, data clearing and full account deletion
- Owner-scoped Firestore rules with schema validation and composite indexes
- Responsive layout, accessible dialogs, skeleton loaders, toasts and empty states

## Tech Stack

| Layer | Choice |
| --- | --- |
| Markup / styling | HTML5, CSS3 with custom properties |
| Application logic | Vanilla JavaScript ES modules |
| Build tool | Vite with a signed-in SPA |
| Auth | Firebase Authentication (email/password) |
| Database | Cloud Firestore |
| Charts | Chart.js |
| Icons | Lucide |
| Tests | Node.js built-in test runner |

## Quick Start

Requirements: Node.js 20.19+ or 22.12+ and npm. This project was verified with Node 26.

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

Other commands:

```bash
npm run build       # production build into dist/
npm run preview     # preview the production build
npm test            # run pure-logic unit tests
npm run test:rules  # run Firestore rules tests against the emulator
npm run emulators   # start local Auth and Firestore
npm run deploy:rules
npm run deploy:hosting
```

On Windows PowerShell, if `npm.ps1` is blocked by execution policy, use `npm.cmd run dev` instead.

## Firebase Setup

The repository includes a working Firebase config in `src/config/firebase.js` for the project used during development. To run your own instance:

1. Create a Firebase project and a Web App.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create a **Cloud Firestore** database.
4. Copy the web app config into `src/config/firebase.js`.
5. Install the Firebase CLI and log in:
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
6. Set the project in `.firebaserc`, then deploy rules and indexes:
   ```bash
   npm run deploy:rules
   ```
7. Add your local and production domains under **Authentication → Settings → Authorized domains**.
8. For hosting, run `npm run deploy:hosting`.

Registration creates the user profile and default categories in an idempotent setup step, so subsequent logins repair missing defaults.

> Firestore rules and indexes are included. Run the rules tests and verify deployment in your Firebase project. Deploy them before using the app against a new Firebase project.

## Project Structure

```text
.
├── *.html                     # 13 Vite entry points
├── firebase.json              # Hosting, Firestore and emulator config
├── firestore.rules            # Ownership and schema validation rules
├── firestore.indexes.json     # Composite indexes used by queries
├── vite.config.js             # Multi-page build and chunking
├── public/                    # Static assets
├── src/
│   ├── config/firebase.js     # Firebase initialization
│   ├── pages/                 # One controller per page
│   ├── services/              # Auth, user, expense, category, budget, savings, report, demo
│   ├── components/            # Sidebar, navbar, footer, modal, toast, loaders
│   ├── utils/                 # Currency, dates, validation, charts, CSV, theme, icons, guards
│   └── styles/                # Tokens, global, auth, dashboard, landing, responsive, themes
└── tests/calc.test.js         # Unit tests for pure calculation logic
```

## Architecture

```mermaid
flowchart TD
  A[HTML pages + Vite entries] --> B[Page controllers]
  B --> C[Auth guard]
  B --> D[Services]
  B --> E[Components / UI utils]
  D --> F[Firebase Auth]
  D --> G[Cloud Firestore]
  D --> H[Report / CSV / chart helpers]
  E --> I[Theme, toast, modal, icons]
```

Page controllers own DOM state and event wiring. Services own all Firebase reads/writes. Utilities are side-effect-light and hold the logic covered by unit tests. Firestore listeners and user actions notify the UI through a small `financial-data-changed` event bus.

## Data Model

All user data lives under `users/{uid}`.

| Collection | Document ID | Key fields |
| --- | --- | --- |
| `users` | `{uid}` | `email`, `fullName`, `currency`, `theme`, timestamps |
| `categories` | auto ID | `categoryName`, `color`, `icon`, `isArchived`, timestamps |
| `expenses` | auto ID | `title`, `amountPaise`, `expenseDate`, `categoryId`, `paymentMethod`, `description`, timestamps |
| `budgets` | `{year}-{MM}-{categoryId or overall}` | `year`, `month`, `categoryId`, `limitPaise`, timestamps |
| `savingsGoals` | auto ID | `goalName`, `targetAmountPaise`, `targetDate`, `description`, timestamps |
| `savingsGoals/{goalId}/contributions` | auto ID | `amountPaise`, `contributionDate`, `notes`, timestamps |

Amounts are stored as **integer paise** to avoid floating-point drift. `createdAt` and `updatedAt` use server timestamps.

### Firestore Indexes

Composite indexes cover expense queries by category, payment method, date and amount combinations; budgets by `year + month`; and categories by `isArchived + categoryName`. See `firestore.indexes.json`.

## Security

`firestore.rules` provides defense in depth:

- Every operation must be authenticated and scoped to `users/{uid}`.
- Users can only read and write their own profile, categories, expenses, budgets, goals and contributions.
- Create/update payloads use `hasOnly` so clients cannot inject unexpected fields.
- `createdAt`, `uid` and profile `email` are immutable where required.
- Amounts must be positive integers within the application limit.
- Enums (payment method, theme, currency, colors, icons) are validated.
- Expenses must reference an existing category; contributions must reference an existing goal.
- Deletes are restricted to owned documents.

Client-side validation improves UX, but rules are the actual authority.

## Design Decisions

- **Integer paise everywhere.** All calculations and comparisons happen in the smallest currency unit; formatting is presentation-only.
- **Navigation.** The nine protected HTML URLs share src/app.js. Direct loads use the original HTML. In-app navigation keeps the shell mounted and lazy-loads templates and controllers. Each route gets an AbortSignal for cleanup. Public authentication pages remain separate.
- **Caching.** Up to 32 user-scoped reads are reused in memory for 30 seconds. Writes, account changes and reconnects clear the cache. Other devices can take until the next read after expiry to show changes. Refresh for an immediate new request.
- **Services as the Firebase boundary.** Pages never import Firestore directly, which keeps data access testable and consistent.
- **Cursor pagination.** Expense lists use Firestore cursors instead of offsets, keeping reads stable as data changes.
- **Bounded search/export.** Search scans at most 500 records and export at most 5,000 to prevent unbounded reads; both limits are explicit constants.
- **Server timestamps.** `serverTimestamp()` avoids trusting client clocks and satisfies rule expectations on create/update.
- **Theme event.** A `themechange` event lets Chart.js re-render charts without coupling the theme module to page controllers.
- **Safety in rendering.** User-provided text is escaped before insertion into HTML; CSV exports neutralize formula prefixes and escape delimiters.
- **Idempotent setup.** Registration/login setup can be retried without duplicating default categories.

## Testing

```bash
npm test            # pure calculations, no emulator required
npm run test:rules  # Firestore rules against the local emulator
```

`npm test` uses Node's built-in runner and covers:

- integer-paise currency conversion, parsing and formatting
- impossible-date rejection
- credential and password validation
- savings goal date validation
- budget progress thresholds
- savings summaries
- expense totals and groupings
- CSV escaping and spreadsheet-formula neutralization

`npm run test:rules` starts the Firestore emulator and verifies:

- unauthenticated access is denied
- owners can create valid profiles, categories, expenses, budgets, goals and contributions
- cross-user reads and writes are denied
- invalid schemas, amounts, enums, months and extra fields are rejected
- expenses require an existing category and contributions require an existing goal
- immutable `createdAt`, `uid` and profile `email` fields are protected
- orphaned contributions can still be cleaned up by their owner

The rules suite requires Java and downloads the Firestore emulator jar on first run. It does not require a Firebase login.

## Production Checklist

- [ ] Replace `src/config/firebase.js` with your project config if forking.
- [ ] Enable Email/Password auth and add authorized domains.
- [ ] Deploy `firestore.rules` and `firestore.indexes.json`.
- [x] Verify rules in the Firestore emulator with allowed and denied cases.
- [ ] Run `npm test`, `npm run test:rules` and `npm run build`.
- [ ] Smoke-test signup, login, CRUD, budgets, savings, reports, export, theme, password change and account deletion.
- [ ] Enable Firebase App Check and billing alerts if this will be public.

## Known Limitations

- Email verification does not gate access to the app; it is surfaced as a banner and in settings.
- Search and CSV export are intentionally capped rather than unbounded.
- Account deletion cascades client-side because the project does not use Cloud Functions.
- There is no automated browser/E2E suite yet; page controllers still need manual smoke testing.
- Demo data is clearly separated and can be cleared from Settings.

## Interview Walkthrough

**30-second summary:** A serverless personal finance app with 13 Vite pages, Firebase Auth and Firestore. All money is integer paise, all reads/writes go through service modules, expense lists use cursor pagination, reports are derived from period-scoped reads, and Firestore rules enforce ownership plus schema validation. Pure calculation logic is unit-tested with Node's built-in runner.

Useful talking points:

- Why integer paise prevents rounding bugs and how amounts move between UI strings and storage.
- How pushState and popstate preserve navigation while keeping existing Firebase Hosting URLs.
- How ownership scoping and `hasOnly` validation in rules protect against malicious clients.
- How cursor pagination differs from offset pagination under concurrent writes.
- How the theme event keeps Chart.js instances synchronized with light/dark changes.
- Why search/export limits exist and what a Cloud Function or aggregation query would change.
- What you would add next: Playwright smoke tests, App Check, and server-side cascade deletion.

## License

Private project. Add a license before distributing.

## Local testing without production data

Run `npm run emulators` in one terminal. In a second PowerShell terminal run `$env:VITE_USE_EMULATORS="true"` then `npm run dev`. Confirm both emulators started before registering a test account. Use the links printed by the Auth emulator for verification and password reset. Stop the emulators before running `npm run test:rules`. A normal dev session without the flag and all production builds use the configured Firebase project.
