import { wallets, incomes, schedules, walletBalance, saveRecord, removeRecord, checkSchedule } from "../services/ledger.service.js";
import { getCategories } from "../services/category.service.js";
import { formatCurrency, formatPaiseInput, parseAmountToPaise } from "../utils/currency.js";
import { formatDate, getMonthRange, parseMonthInput, parseDateInput, toDateInputValue } from "../utils/date.js";
import { PAYMENT_METHODS, MAX_AMOUNT_PAISE } from "../utils/constants.js";
import { escapeHtml as esc } from "../utils/helpers.js";
import { confirmDialog } from "../components/modal.js";
import { toast } from "../components/toast.js";

export async function mount({ initProtectedPage, byId, signal }) {
  const session = await initProtectedPage({ active: "money", title: "Money", subtitle: "Income, wallets and recurring transactions" });
  if (!session || signal.aborted) return;
  const uid = session.user.uid;
  const money = n => formatCurrency(n, session.profile.currency);
  const today = () => toDateInputValue(new Date());
  const tab = new URLSearchParams(location.search).get("tab");
  const name = ["wallets", "recurring"].includes(tab) ? tab : "income";
  const wallet = name === "wallets", repeat = name === "recurring";
  const form = byId("ledgerForm"), rows = byId("ledgerRows"), month = byId("ledgerMonth");
  const message = byId("ledgerMessage"), summary = byId("ledgerSummary");
  const label = wallet ? "wallet" : repeat ? "schedule" : "income";
  const field = (title, input) => '<label class="form-field"><span>' + title + '</span>' + input + '</label>';
  const option = (id, title) => '<option value="' + esc(id) + '">' + esc(title) + '</option>';
  const select = (key, options) => '<select class="form-control" name="' + key + '">' + options + '</select>';
  const button = (action, text) => '<button type="button" class="btn btn-outline btn-sm" data-action="' + action + '">' + text + '</button>';
  let items = [], accounts = [], categories = [], editing = null, busy = false;
  const control = key => form.elements.namedItem(key);
  month.value = today().slice(0,7);
  month.hidden = wallet || repeat;
  form.closest("main").querySelectorAll(".money-tabs a").forEach(a => {
    if ((new URL(a.href).searchParams.get("tab") || "income") === name) a.setAttribute("aria-current","page");
  });
  byId("ledgerHint").textContent = wallet
    ? "Balances include opening amounts and all assigned records. Archiving keeps history and existing schedules."
    : repeat ? "Entries post when the app opens. Resuming catches up missed dates. This only records transactions and never moves money."
    : "Record salary, freelance work or other income. Select a wallet to include it in the balance.";

  function editor(item = null) {
    editing = item;
    byId("ledgerTitle").textContent = (item ? "Edit " : "Add ") + label;
    const available = accounts.filter(a => !a.archived || a.id === item?.walletId);
    form.innerHTML = field(wallet ? "Wallet name" : repeat ? "Description" : "Source",
      '<input class="form-control" name="title" required maxlength="80">') +
      field((wallet ? "Opening balance" : "Amount") + " (" + esc(session.profile.currency) + ")",
      '<input class="form-control" name="amount" type="number" step="0.01" min="' + (wallet ? 0 : 0.01) + '" required>') +
      (wallet ? "" : field("Wallet", select("walletId", option("", "Unassigned") + available.map(a => option(a.id,a.title)).join(""))) +
      field(repeat ? "Next date" : "Received on", '<input class="form-control" name="date" type="date" min="1900-01-01" max="' + (repeat ? "2099-12-31" : today()) + '" required>')) +
      (repeat ? field("Type", select("kind", option("income","Income") + option("expense","Expense"))) +
      field("Repeat", select("frequency", ["weekly","monthly","yearly"].map(f => option(f,f)).join(""))) +
      field("Category", select("categoryId", option("", "Select category") + categories.filter(c => !c.isArchived || c.id === item?.categoryId).map(c => option(c.id,c.categoryName)).join(""))) +
      field("Payment method", select("paymentMethod", PAYMENT_METHODS.map(p => option(p.value,p.label)).join(""))) : "") +
      '<div class="ledger-actions"><button class="btn btn-primary" type="submit">' + (item ? "Save changes" : "Add " + label) + '</button>' + (item ? button("cancel","Cancel") : "") + '</div>';
    control("title").value = item?.title || "";
    control("amount").value = item ? formatPaiseInput(wallet ? item.opening : item.amountPaise) : wallet ? "0" : "";
    if (!wallet) {
      control("walletId").value = item?.walletId || "";
      control("date").value = item ? repeat ? item.nextDate : toDateInputValue(item.date.toDate()) : today();
    }
    if (repeat) {
      for (const key of ["kind","frequency","categoryId","paymentMethod"]) {
        if (item?.[key]) control(key).value = item[key];
      }
      if (!item) control("frequency").value = "monthly";
      const sync = () => {
        const expense = control("kind").value === "expense";
        for (const key of ["categoryId","paymentMethod"]) {
          control(key).closest("label").hidden = !expense;
          control(key).required = expense;
        }
      };
      control("kind").onchange = sync;
      sync();
    }
    if (item) control("title").focus();
  }

  async function refresh() {
    const period = parseMonthInput(month.value);
    if (!period) return;
    const {start,end} = getMonthRange(period.year,period.month);
    [accounts, categories, items] = await Promise.all([
      wallets(uid), repeat ? getCategories(uid) : [], wallet ? wallets(uid) : repeat ? schedules(uid) : incomes(uid,start,end)
    ]);
    if (signal.aborted) return;
    const amounts = await Promise.all(items.map(r => wallet ? walletBalance(uid,r.id,r.opening) : r.amountPaise));
    if (signal.aborted) return;
    summary.textContent = repeat ? items.filter(r => r.active).length + " active schedules" :
      (wallet ? "All wallets including archived" : "Monthly income") + " · " + money(amounts.reduce((a,b) => a+b,0));
    rows.innerHTML = items.map((r,i) => {
      const account = accounts.find(a => a.id === r.walletId)?.title || "Unassigned";
      const details = wallet ? (r.archived ? "Archived · " : "") + "Opening " + money(r.opening) :
        (repeat ? [r.active ? r.kind : "Paused " + r.kind, r.frequency, "Next " + r.nextDate].join(" · ") : formatDate(r.date.toDate())) + " · " + account;
      return '<article class="ledger-row" data-index="' + i + '"><div><strong>' + esc(r.title) +
        '</strong><p>' + esc(details) + '</p></div><strong>' + (r.kind === "expense" ? "−" : "") + money(amounts[i]) +
        '</strong><div class="ledger-actions">' + button("edit","Edit") +
        (wallet ? button("toggle",r.archived ? "Restore" : "Archive") : (repeat ? button("toggle",r.active ? "Pause" : "Resume") : "") + button("delete","Delete")) + '</div></article>';
    }).join("") || '<p>No entries yet. Use the form above to add your first ' + label + '.</p>';
    editor();
  }

  async function run(task) {
    if (busy) return;
    busy = true;
    form.inert = rows.inert = month.disabled = true;
    message.textContent = "Updating...";
    try {
      await task();
      message.textContent = "";
    } catch (error) {
      console.error(error);
      message.textContent = "Could not complete the update. Check your connection and Firestore rules, then refresh before retrying.";
    } finally {
      busy = false;
      form.inert = rows.inert = month.disabled = false;
    }
  }
  async function reload() {
    if (repeat && await checkSchedule(uid)) toast.warning("More than 40 payments due. Reload to continue.");
    await refresh();
  }
  month.onchange = () => run(refresh);
  form.onclick = e => { if (e.target.dataset.action === "cancel") editor(); };
  form.onsubmit = e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    const amount = parseAmountToPaise(v.amount);
    if (!v.title.trim() || amount > MAX_AMOUNT_PAISE || amount < (wallet ? 0 : 1)) {
      message.textContent = "Enter a name and a valid amount up to 100,000,000.";
      return;
    }
    const data = { title: v.title.trim() };
    if (wallet) Object.assign(data, { opening: amount, archived: editing?.archived ?? false });
    else {
      Object.assign(data, { amountPaise: amount, walletId: v.walletId || null });
      if (!repeat) data.date = parseDateInput(v.date);
      else Object.assign(data, { kind: v.kind, nextDate: v.date, frequency: v.frequency,
        anchor: editing?.nextDate === v.date ? editing.anchor : parseDateInput(v.date).getDate(),
        active: editing?.active ?? true, categoryId: v.kind === "expense" ? v.categoryId : null,
        paymentMethod: v.paymentMethod });
    }
    run(async () => {
      if (repeat && data.active && data.nextDate < today() && !await confirmDialog({
        title: "Record past occurrences?", message: "All due dates from the chosen date will be recorded, including past dates.", confirmText: "Record entries"
      })) return;
      if (signal.aborted) return;
      await saveRecord(uid,name,editing?.id,data);
      if (!wallet && !repeat) month.value = v.date.slice(0,7);
      editor();
      await reload();
    });
  };
  rows.onclick = event => {
    const action = event.target.dataset.action;
    if (!action || busy) return;
    const item = items[event.target.closest("article").dataset.index];
    if (action === "edit") return editor(item);
    run(async () => {
      if (action === "delete") {
        if (!await confirmDialog({ title: "Delete " + label + "?", message: repeat ? "Posted entries will remain in your history." : "This will also update the wallet balance.", danger: true, confirmText: "Delete" }) || signal.aborted) return;
        await removeRecord(uid,name,item.id);
      } else await saveRecord(uid,name,item.id,wallet ? {archived: !item.archived} : {active: !item.active});
      await reload();
    });
  };
  await refresh();
}
