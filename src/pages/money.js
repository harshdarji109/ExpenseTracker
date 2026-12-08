import { setupTypes, brand, planType } from "../utils/plan-types.js";
import { renderSubscriptions } from "../utils/subscriptions.js";
import { firstBilling, resumeDate, resumeSchedule } from "../utils/ledger.js";
﻿import { createSubscription, wallets, incomes, schedules, walletBalance, saveRecord, removeRecord, checkSchedule } from "../services/ledger.service.js";
import { createCategory, getCategories } from "../services/category.service.js";
import { formatCurrency, formatPaiseInput, parseAmountToPaise } from "../utils/currency.js";
import { formatDate, getMonthRange, parseMonthInput, parseDateInput, toDateInputValue } from "../utils/date.js";
import { PAYMENT_METHODS, MAX_AMOUNT_PAISE } from "../utils/constants.js";
import { escapeHtml as esc } from "../utils/helpers.js";
import { openModal, confirmDialog } from "../components/modal.js";
import { toast } from "../components/toast.js";

export async function mount({ initProtectedPage, byId, signal }, plans = false) {
  const session = await initProtectedPage({ active: plans ? "subscriptions" : "money", title: plans ? "Subscriptions" : "Money", subtitle: "Income, wallets and recurring transactions" });
  if (!session || signal.aborted) return;
  const uid = session.user.uid;
  const money = n => formatCurrency(n, session.profile.currency);
  const today = () => toDateInputValue(new Date());
  const tab = new URLSearchParams(location.search).get("tab");
  const name = plans ? "recurring" : ["wallets", "recurring"].includes(tab) ? tab : "income";
  const wallet = name === "wallets", repeat = name === "recurring";
  const form = byId("ledgerForm"), rows = byId("ledgerRows"), month = byId("ledgerMonth");
  const message = byId("ledgerMessage"), summary = byId("ledgerSummary");
  const label = plans ? "subscription" : wallet ? "wallet" : repeat ? "schedule" : "income";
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
  byId("ledgerHint").textContent = plans ? "Entries post when you open the app. Set a trial date to track expiry without posting payments. Add existing plans from Money > Recurring." : wallet
    ? "Balances include opening amounts and all assigned records. Archiving keeps history and existing schedules."
    : repeat ? "Entries post when the app opens. Paused dates are skipped. Resume on the original schedule or choose a new start date. This only records transactions and never moves money."
    : "Record salary, freelance work or other income. Select a wallet to include it in the balance.";

  function editor(item = null) {
    editing = item;
    byId("ledgerTitle").textContent = (item ? "Edit " : "Add ") + label;
    const available = accounts.filter(a => !a.archived || a.id === item?.walletId);
    form.innerHTML = field(wallet ? "Wallet name" : repeat ? "Description" : "Source",
      '<input class="form-control" name="title" required maxlength="80">') +
      field((wallet ? "Opening balance" : "Amount") + " (" + "INR" + ")",
      '<input class="form-control" name="amount" type="number" step="0.01" min="' + (wallet ? 0 : 0.01) + '" required>') +
      (wallet ? "" : field("Wallet", select("walletId", option("", "Unassigned") + available.map(a => option(a.id,a.title)).join(""))) +
      field(plans ? "Next billing or trial end date" : repeat ? "Next date" : "Received on", '<input class="form-control" name="date" type="date" min="1900-01-01" max="' + (repeat ? "2099-12-31" : today()) + '" required>')) +
      (repeat ? field("Type", select("kind", option("income","Income") + option("expense","Expense"))) +
      field("Repeat", select("frequency", ["weekly","monthly","yearly"].map(f => option(f,f)).join(""))) +
      field("Category", select("categoryId", option("", "Select category") + categories.filter(c => !c.isArchived || c.id === item?.categoryId).map(c => option(c.id,c.categoryName)).join(""))) +
      field("Payment method", select("paymentMethod", PAYMENT_METHODS.map(p => option(p.value,p.label)).join(""))) : "") +
      '<div class="ledger-actions"><button class="btn btn-primary" type="submit">' + (item ? "Save changes" : "Add " + label) + '</button>' + (item ? button("cancel","Cancel") : "") + '</div>';
    if (plans || item?.reminderDays != null) {
      control("kind").value = "expense";
      control("kind").closest("label").hidden = true;
      const actions = form.querySelector(".ledger-actions");
      actions.insertAdjacentHTML("beforebegin", field("In-app reminder", select("reminderDays",
        [[-1,"Off"],[0,"On due date"],[1,"1 day before"],[3,"3 days before"],[7,"7 days before"]].map(([n,t])=>option(String(n),t)).join(""))));
      control("reminderDays").value = String(item?.reminderDays ?? 3);
    }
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
    if (control("reminderDays")) {
      const billing = control("date");
      billing.closest("label").insertAdjacentHTML("beforebegin", field("Subscription start date",
        '<input class="form-control" type="date" name="startDate" min="1900-01-01" max="' + today() + '" ' + (item && !item.startDate ? "" : "required") + '>'));
      const start = control("startDate");
      start.value = item ? item.startDate || "" : today();
      if (!item) form.insertAdjacentHTML("beforeend", `
        <fieldset class="payment-options">
          <legend>Payment preferences</legend>
          <label>
            <span><strong id="trialTitle">Free trial</strong><small id="trialHelp">Record payments only after you activate the subscription.</small></span>
            <input type="checkbox" role="switch" name="trial" aria-labelledby="trialTitle" aria-describedby="trialHelp">
          </label>
          <label>
            <span><strong id="recordedTitle">First payment already recorded</strong><small id="recordedHelp">Skip the first expense to avoid counting it twice.</small></span>
            <input type="checkbox" role="switch" name="recorded" aria-labelledby="recordedTitle" aria-describedby="recordedHelp">
          </label>
        </fieldset>`);
      const hint = document.createElement("p");
      hint.className = "card-subtitle";
      hint.style.gridColumn = "1 / -1";
      form.append(hint, form.querySelector(".ledger-actions"));
      function updateDates(recalculate) {
        const trial = item ? item.trial : control("trial").checked;
        billing.closest("label").querySelector("span").textContent = trial ? "Trial end date" : "Next billing date";
        if (!item) {
          control("recorded").disabled = trial;
          control("recorded").closest("label").hidden = trial;
        }
        billing.min = start.value || "1900-01-01";
        if (start.value && recalculate && !trial) {
          billing.value = firstBilling(start.value, control("frequency").value).suggested;
        }
        billing.setCustomValidity(!item && !trial && billing.value <= start.value ? "Choose a billing date after the start date." : "");
        hint.textContent = item ? "Editing dates leaves previous expenses unchanged." : trial ?
          "Choose when the trial ends. No payment is recorded until activation." :
          (control("recorded").checked ? "Skip the first payment." : "Record the first payment on " + start.value + ".") +
          " Renewals begin on the next billing date. You can edit that date.";
      }
      start.oninput = control("frequency").onchange = () => updateDates(!item);
      billing.oninput = () => updateDates(false);
      if (!item) {
        control("trial").onchange = () => updateDates(false);
        control("recorded").onchange = () => updateDates(false);
      }
      updateDates(!item);
      setupTypes(form,item,items,categories);
    }
    if (item) control("title").focus();
  }

  function planRow(r, i, account) {
    const date = key => formatDate(parseDateInput(key), {day:"numeric"});
    const status = r.cancelledOn ? "Cancelled" : r.trial ? "Trial" : r.active ? "Active" : "Paused";
    const period = {weekly:"week",monthly:"month",yearly:"year"}[r.frequency];
    const method = PAYMENT_METHODS.find(p => p.value === r.paymentMethod)?.label || "Other";
    const notice = r.reminderDays < 0 ? "Off" : !r.reminderDays ? "On due date" :
      r.reminderDays + (r.reminderDays === 1 ? " day" : " days") + " before";
    const when = r.cancelledOn ? "Cancelled on" : r.trial ? "Trial ends" : r.active ? "Next renewal" : "Renewals paused";
    const icon = brand(r.title) || '<span class="plan-letter" aria-hidden="true">'+esc(r.title.slice(0,1).toUpperCase())+'</span>';
    const fields = [["Started on",r.startDate ? date(r.startDate) : "Not recorded"],["Wallet",account],
      ["Payment method",method],["Billing cycle",r.frequency],["Reminder",notice]];
    return `
      <article class="plan-entry" data-index="${i}">
        <details class="plan-info">
          <summary>
            <span class="plan-name">${icon}<span><strong>${esc(r.title)}</strong><small>${esc(planType(r))}</small></span></span>
            <span class="plan-price"><strong>${money(r.amountPaise)}</strong> /${period}<small>${method}</small></span>
            <span class="plan-date"><small>${when}</small>${r.cancelledOn || r.active || r.trial ? date(r.cancelledOn || r.nextDate) : "No payment due"}</span>
            <span class="plan-state" data-state="${status}">${status}</span>
            <span class="plan-arrow" aria-hidden="true"></span>
          </summary>
          <dl>${fields.map(([key,value])=>'<div><dt>'+key+'</dt><dd>'+esc(value)+'</dd></div>').join("")}</dl>
        </details>
        <div class="plan-actions">
          ${button("edit","Edit")}
          ${button("toggle",r.active ? "Pause" : r.cancelledOn ? "Restart" : r.trial ? "Activate" : "Resume")}
          ${r.cancelledOn ? "" : '<details class="plan-more"><summary aria-label="More actions for '+esc(r.title)+'">&#8942;</summary>'+button("end","Cancel subscription")+'</details>'}
        </div>
      </article>`;
  }

  function dismissMenus(event) {
    for (const menu of rows.querySelectorAll(".plan-more[open]")) {
      if (event.type === "keydown") {
        if (event.key !== "Escape") continue;
        menu.querySelector("summary").focus();
      } else if (menu.querySelector("summary").contains(event.target)) continue;
      menu.open = false;
    }
  }
  document.addEventListener("click", dismissMenus, {signal, capture:true});
  document.addEventListener("keydown", dismissMenus, {signal});

  async function refresh() {
    const period = parseMonthInput(month.value);
    if (!period) return;
    const {start,end} = getMonthRange(period.year,period.month);
    [accounts, categories, items] = await Promise.all([
      wallets(uid), repeat ? getCategories(uid) : [], wallet ? wallets(uid) : repeat ? schedules(uid) : incomes(uid,start,end)
    ]);
    if (signal.aborted) return;
    if (plans) {
      items = items.filter(r => r.reminderDays != null);
      renderSubscriptions(byId("planOverview"), items, today(), money, esc);
    }
    const amounts = await Promise.all(items.map(r => wallet ? walletBalance(uid,r.id,r.opening) : r.amountPaise));
    if (signal.aborted) return;
    summary.textContent = plans ? "All subscriptions (" + items.length + ")" : repeat ? items.filter(r => r.active).length + " active schedules" :
      (wallet ? "All wallets including archived" : "Monthly income") + " · " + money(amounts.reduce((a,b) => a+b,0));
    rows.innerHTML = items.map((r,i) => {
      const account = accounts.find(a => a.id === r.walletId)?.title || "Unassigned";
      if (r.reminderDays != null) return planRow(r,i,account);
      const details = wallet ? (r.archived ? "Archived · " : "") + "Opening " + money(r.opening) :
        (repeat ? [r.active ? r.kind : "Paused " + r.kind, r.frequency, r.active ? "Next " + r.nextDate : "If resumed, next " + resumeDate(r, today())].join(" · ") : formatDate(r.date.toDate())) + " · " + account;
      return '<article class="ledger-row" data-index="' + i + '"><div><strong>' + esc(r.title) +
        '</strong><p>' + esc(details) + '</p></div><strong>' + (r.kind === "expense" ? "−" : "") + money(amounts[i]) +
        '</strong><div class="ledger-actions">' + button("edit","Edit") +
        (wallet ? button("toggle",r.archived ? "Restore" : "Archive") : (repeat ? button("toggle",r.active ? "Pause" : "Resume") : "") + (repeat && r.kind === "expense" ? button("track","Add to subscriptions") : "") + button("delete","Delete")) + '</div></article>';
    }).join("") || '<p>No entries yet. Use the form above to add your first ' + label + '.</p>';
    editor();
  }

  function chooseResume(item) {
    const now = today();
    const original = resumeDate(item, now);
    return new Promise(resolve => {
      const body = document.createElement("form");
      body.className = "resume-options";
      body.innerHTML = `
        <label><input type="radio" name="mode" value="keep" checked> Keep original billing date</label>
        <p class="card-subtitle">Next entry on ${formatDate(parseDateInput(original))}. Missed dates stay skipped.</p>
        <label><input type="radio" name="mode" value="restart"> Restart with a new billing date</label>
        <div class="form-field" hidden>
          <label for="restartDate">First payment date</label>
          <input class="form-control" type="date" id="restartDate" name="restartDate" min="${item.startDate || "1900-01-01"}" required disabled>
          <p class="card-subtitle" aria-live="polite"></p>
        </div>
        <div class="ledger-actions"><button type="button" class="btn btn-outline">Cancel</button>
        <button type="submit" class="btn btn-primary">Resume</button></div>`;
      const dialog = openModal({ title: "Resume " + item.title, body, onClose: resolve });
      const date = body.elements.restartDate;
      date.value = now;
      body.querySelector("button").onclick = () => dialog.close(false);
      body.oninput = () => {
        const restart = body.elements.mode.value === "restart";
        date.disabled = !restart;
        date.parentElement.hidden = !restart;
        date.nextElementSibling.textContent = !date.value ? "" : date.value < now
          ? "All payments due from this date through today will be recorded."
          : "The first entry is due on this date. Future payments follow the new schedule.";
      };
      body.onsubmit = event => {
        event.preventDefault();
        dialog.close(resumeSchedule(item, today(), date.disabled ? null : date.value));
      };
    });
  }

  let committed = false;
  async function run(task) {
    if (!busy) committed = false;
    if (busy) return;
    busy = true;
    form.inert = rows.inert = month.disabled = true;
    message.textContent = "Updating...";
    try {
      await task();
      message.textContent = "";
    } catch (error) {
      console.error(error);
      const code = error?.code || error?.name || "unknown";
      const reason = {
        "permission-denied": "Firestore rejected the request. Check the deployed rules and the selected category and wallet.",
        "unauthenticated": "Sign in again to continue.",
        "unavailable": "Firestore is unavailable. Check your connection and refresh before retrying.",
        "invalid-argument": "Check the amount, dates and category."
      }[code] || "Refresh and check your entries before trying again.";
      message.textContent = committed
        ? "Saved, but the list could not refresh. Do not submit again. Reload the page. (" + code + ")"
        : reason + " (" + code + ")";
    } finally {
      busy = false;
      form.inert = rows.inert = month.disabled = false;
    }
  }
  async function reload() {
    committed = true;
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
    if (control("reminderDays")) {
      if (v.startDate) data.startDate = v.startDate;
      data.planCategory = v.planCategory || v.customType.trim();
      data.reminderDays = Number(v.reminderDays);
      data.trial = editing?.trial ?? Boolean(v.trial);
      data.cancelledOn = editing?.cancelledOn ?? null;
      if (data.trial || data.cancelledOn) data.active = false;
    }
    run(async () => {
      if (repeat && data.active && data.nextDate < today() && !await confirmDialog({
        title: "Record past occurrences?", message: "All due dates from the chosen date will be recorded, including past dates.", confirmText: "Record entries"
      })) return;
      if (signal.aborted) return;
      if (data.categoryId === "__software" && data.planCategory) {
        data.categoryId = await createCategory(uid,{name:"Software & Technology",icon:"laptop",color:"#64786F"});
        if (signal.aborted) return;
      }
      if (!editing && plans) {
        const first = firstBilling(v.startDate,v.frequency,v.date,today(),Boolean(v.recorded),data.trial);
        data.anchor = first.anchor;
        await createSubscription(uid,data,first.recordFirst);
      } else await saveRecord(uid,name,editing?.id,data);
      committed = true;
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
      if (action === "track") {
        await saveRecord(uid,name,item.id,{reminderDays:3,trial:false,cancelledOn:null});
        toast.success("Added to Subscriptions.");
      } else if (action === "end") {
        if (!await confirmDialog({ title:"Cancel " + item.title + "?", message:"Stop future entries and reminders. Your past expenses will stay in your history.",confirmText:"Cancel subscription",danger:true }) || signal.aborted) return;
        await saveRecord(uid,name,item.id,{active:false,trial:false,cancelledOn:today()});
      } else if (action === "delete") {
        if (!await confirmDialog({ title: "Delete " + label + "?", message: repeat ? "Posted entries will remain in your history." : "This will also update the wallet balance.", danger: true, confirmText: "Delete" }) || signal.aborted) return;
        await removeRecord(uid,name,item.id);
      } else if (wallet) {
        await saveRecord(uid, name, item.id, { archived: !item.archived });
      } else {
        const update = item.active ? { active: false } : await chooseResume(item);
        if (!update || signal.aborted) return;
        if (update.anchor && update.nextDate < today()) {
          if (!await confirmDialog({ title: "Record past payments?", message: "Record every scheduled payment from " + update.nextDate + " through today?", confirmText: "Record payments" }) || signal.aborted) return;
        }
        if (item.reminderDays != null && update.active) Object.assign(update,{trial:false,cancelledOn:null});
        await saveRecord(uid, name, item.id, update);
      }
      await reload();
    });
  };
  await refresh();
}
