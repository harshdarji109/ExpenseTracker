import test from "node:test";
import assert from "node:assert/strict";

import {
  formatCurrency,
  formatPaiseInput,
  fromPaise,
  isValidAmountPaise,
  parseAmountToPaise,
  percent,
  roundPaise,
  toPaise
} from "../src/utils/currency.js";
import { MAX_AMOUNT_PAISE } from "../src/utils/constants.js";
import { parseDateInput, toDateInputValue } from "../src/utils/date.js";
import {
  validateAmount,
  validateEmail,
  validatePassword,
  validatePasswordConfirm,
  validateSavingsGoal
} from "../src/utils/validators.js";
import {
  calculateBudgetProgress
} from "../src/services/budget.service.js";
import {
  summarizeGoal,
  summarizeSavings
} from "../src/services/savings.service.js";
import {
  groupExpensesByCategory,
  groupExpensesByMonth,
  groupExpensesByPaymentMethod,
  summarizeExpenses
} from "../src/services/report.service.js";
import { buildCsv, escapeCsvValue, neutralizeCsvFormula } from "../src/utils/csv-export.js";

test("currency conversion keeps integer paise without floating point drift", () => {
  assert.equal(toPaise(19.99), 1999);
  assert.equal(toPaise("0.1"), 10);
  assert.equal(toPaise(0.1 + 0.2), 30);
  assert.equal(fromPaise(1999), 19.99);
  assert.equal(roundPaise(1999.4), 1999);
  assert.equal(roundPaise(1999.6), 2000);
  assert.equal(roundPaise(Number.NaN), 0);
});

test("amount parsing strips currency symbols and separators", () => {
  assert.equal(parseAmountToPaise("₹1,234.50"), 123450);
  assert.equal(parseAmountToPaise("$ 19.99"), 1999);
  assert.equal(parseAmountToPaise(""), 0);
  assert.equal(parseAmountToPaise("not a number"), 0);
});

test("amount validation enforces positive integer bounds", () => {
  assert.equal(isValidAmountPaise(1), true);
  assert.equal(isValidAmountPaise(MAX_AMOUNT_PAISE), true);
  assert.equal(isValidAmountPaise(MAX_AMOUNT_PAISE + 1), false);
  assert.equal(isValidAmountPaise(1.5), false);
  assert.equal(isValidAmountPaise(0), false);
  assert.equal(validateAmount(""), "Amount is required.");
  assert.equal(validateAmount("0"), "Amount must be greater than zero.");
  assert.equal(validateAmount("10000000001"), "Amount is too large.");
  assert.equal(validateAmount("125.50"), "");
});

test("currency formatting and input helpers share the same value", () => {
  assert.match(formatCurrency(123450, "INR"), /1,234.5/);
  assert.equal(formatPaiseInput(123400), "1234");
  assert.equal(formatPaiseInput(123450), "1234.50");
  assert.equal(percent(25, 200), 13);
  assert.equal(percent(1, 0), 0);
});

test("date parsing rejects impossible and malformed dates", () => {
  assert.ok(parseDateInput("2024-02-29") instanceof Date);
  assert.equal(parseDateInput("2023-02-29"), null);
  assert.equal(parseDateInput("2024-13-01"), null);
  assert.equal(parseDateInput("29-02-2024"), null);
  assert.equal(toDateInputValue(parseDateInput("2024-02-29")), "2024-02-29");
});

test("credential validators enforce password and email rules", () => {
  assert.equal(validateEmail("user@example.com"), "");
  assert.notEqual(validateEmail("user@example"), "");
  assert.equal(validatePassword("secret123"), "");
  assert.notEqual(validatePassword("short1"), "");
  assert.notEqual(validatePassword("onlyletters"), "");
  assert.notEqual(validatePassword("12345678"), "");
  assert.equal(validatePasswordConfirm("secret123", "secret123"), "");
  assert.notEqual(validatePasswordConfirm("secret123", "different1"), "");
});

test("savings goal validation rejects past target dates", () => {
  const past = new Date();
  past.setFullYear(past.getFullYear() - 1);
  const errors = validateSavingsGoal({
    goalName: "Holiday",
    targetAmount: "50000",
    targetDate: toDateInputValue(past),
    description: ""
  });
  assert.equal(errors.targetDate, "Target date cannot be in the past.");
});

test("budget progress handles unset, safe, warning and exceeded states", () => {
  assert.equal(calculateBudgetProgress(0, 5000).status, "not-set");

  const safe = calculateBudgetProgress(100000, 25000);
  assert.equal(safe.utilization, 25);
  assert.equal(safe.remainingPaise, 75000);
  assert.equal(safe.status, "safe");

  const warning = calculateBudgetProgress(100000, 85000);
  assert.equal(warning.status, "warning");
  assert.equal(warning.percentCapped, 85);

  const exceeded = calculateBudgetProgress(100000, 120000);
  assert.equal(exceeded.status, "exceeded");
  assert.equal(exceeded.overspendPaise, 20000);
  assert.equal(exceeded.percentCapped, 100);
});

test("savings summaries aggregate contributions and completion", () => {
  const goal = { id: "g1", targetAmountPaise: 100000, targetDate: new Date(Date.now() - 86400000) };
  const partial = summarizeGoal(goal, [
    { id: "c1", amountPaise: 25000 },
    { id: "c2", amountPaise: 25000 }
  ]);
  assert.equal(partial.savedPaise, 50000);
  assert.equal(partial.remainingPaise, 50000);
  assert.equal(partial.percent, 50);
  assert.equal(partial.isCompleted, false);
  assert.equal(partial.isOverdue, true);

  const completed = summarizeGoal(goal, [{ id: "c3", amountPaise: 100000 }]);
  assert.equal(completed.isCompleted, true);
  assert.equal(completed.isOverdue, false);
  assert.equal(completed.percent, 100);

  const totals = summarizeSavings([partial, completed]);
  assert.equal(totals.totalTargetPaise, 200000);
  assert.equal(totals.totalSavedPaise, 150000);
  assert.equal(totals.remainingPaise, 50000);
  assert.equal(totals.completedCount, 1);
  assert.equal(totals.activeCount, 1);
});

test("expense summaries and groupings calculate totals", () => {
  const expenses = [
    { amountPaise: 1000, categoryId: "food", paymentMethod: "upi", expenseDate: new Date(2024, 0, 10) },
    { amountPaise: 2500, categoryId: "food", paymentMethod: "cash", expenseDate: new Date(2024, 0, 20) },
    { amountPaise: 500, categoryId: "unknown", paymentMethod: "upi", expenseDate: new Date(2024, 1, 2) }
  ];
  const summary = summarizeExpenses(expenses);
  assert.equal(summary.totalPaise, 4000);
  assert.equal(summary.count, 3);
  assert.equal(summary.averagePaise, 1333);
  assert.equal(summary.highestExpense.amountPaise, 2500);

  const categories = [{ id: "food", categoryName: "Food", icon: "utensils", color: "#F97316" }];
  const byCategory = groupExpensesByCategory(expenses, categories);
  assert.equal(byCategory[0].name, "Food");
  assert.equal(byCategory[0].totalPaise, 3500);
  assert.equal(byCategory[1].name, "Uncategorized");
  assert.equal(byCategory[1].totalPaise, 500);

  const byMonth = groupExpensesByMonth(expenses);
  assert.equal(byMonth.length, 2);
  assert.equal(byMonth[0].key, "2024-01");
  assert.equal(byMonth[0].totalPaise, 3500);

  const byMethod = groupExpensesByPaymentMethod(expenses);
  assert.equal(byMethod[0].method, "cash");
  assert.equal(byMethod[0].totalPaise, 2500);
  assert.equal(byMethod.find((group) => group.method === "upi").totalPaise, 1500);
});

test("CSV values neutralise spreadsheet formulas and escape delimiters", () => {
  assert.equal(neutralizeCsvFormula("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(neutralizeCsvFormula("+123"), "'+123");
  assert.equal(neutralizeCsvFormula("-5"), "'-5");
  assert.equal(neutralizeCsvFormula("@cmd"), "'@cmd");
  assert.equal(neutralizeCsvFormula("safe"), "safe");
  assert.equal(escapeCsvValue('a,"b"'), '"a,""b"""');
  assert.equal(escapeCsvValue("line\nbreak"), '"line\nbreak"');

  const csv = buildCsv(["Name", "Note"], [["Coffee", "=cmd"], ["Tea", "plain"]]);
  assert.equal(csv, "Name,Note\r\nCoffee,'=cmd\r\nTea,plain");
});

import { getRedirectTarget } from "../src/services/auth.service.js";

test("login preserves encoded filters and rejects redirect loops", () => {
  const next = "expenses.html?q=50%25%26more";
  assert.equal(getRedirectTarget("?next=" + encodeURIComponent(next)), next);
  for (const path of ["login.html", "%", "//example.com", "register.html"]) {
    assert.equal(getRedirectTarget("?next=" + path), "dashboard.html");
  }
});

test("extra savings stay assigned to their own goal", () => {
  const goal = { targetAmountPaise: 10000 };
  const totals = summarizeSavings([summarizeGoal(goal, [{amountPaise: 20000}]), summarizeGoal(goal)]);
  assert.equal(totals.remainingPaise, 10000);
  assert.equal(totals.totalSavedPaise, 20000);
  assert.equal(totals.percent, 50);
});

test("a goal due today with one paise left is active", () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const goal = summarizeGoal({targetDate: today, targetAmountPaise: 10000}, [{amountPaise: 9999}]);
  assert.equal(goal.isOverdue, false);
  assert.equal(goal.percent, 99);
});

import { rememberCurrency, recentCurrency, clearCurrency } from "../src/utils/display-currency.js";

test("display preference expires and stays scoped to one login", () => {
  const user = { uid: "a", metadata: { lastSignInTime: "first" } };
  let saved;
  globalThis.sessionStorage = {
    setItem: (_, value) => { saved = value; },
    getItem: () => saved,
    removeItem: () => { saved = null; }
  };
  try {
    rememberCurrency(user, "INR");
    assert.equal(recentCurrency(user), "INR");
    assert.equal(recentCurrency({ ...user, uid: "b" }), null);
    assert.equal(recentCurrency({ ...user, metadata: { lastSignInTime: "second" } }), null);
    saved = JSON.stringify({ ...JSON.parse(saved), expires: 0 });
    assert.equal(recentCurrency(user), null);
    rememberCurrency(user, "USD");
    clearCurrency();
    assert.equal(recentCurrency(user), null);
  } finally {
    delete globalThis.sessionStorage;
  }
});
import { cachedRead, clearReads, mutation } from "../src/utils/read-cache.js";

test("shared reads coalesce and isolate account, date and cursor", async () => {
  let calls = 0;
  const read = cachedRead(async () => ++calls);
  const date = new Date(2026, 5, 1);
  assert.deepEqual(await Promise.all([read("one", date), read("one", date)]), [1, 1]);
  assert.equal(await read("two", date), 2);
  assert.equal(await read("one", new Date(2026, 6, 1)), 3);
  assert.equal(await read("one", {cursor: true}), 4);
  assert.equal(await read("one", {cursor: true}), 5);
  clearReads();
  assert.equal(await read("one", date), 6);
});

test("cache expires and rejects failed reads without poisoning retries", async t => {
  let now = 0, calls = 0;
  t.mock.method(Date, "now", () => now);
  const read = cachedRead(async () => {
    if (++calls === 1) throw Error("offline");
    return calls;
  });
  await assert.rejects(read("user"));
  assert.equal(await read("user"), 2);
  now = 30001;
  assert.equal(await read("user"), 3);
});

test("writes invalidate reads before and after commit", async () => {
  let calls = 0;
  const read = cachedRead(async () => ++calls);
  const write = mutation(async () => assert.equal(await read("user"), 2));
  assert.equal(await read("user"), 1);
  await write();
  assert.equal(await read("user"), 3);
});

import { advanceDue, balance } from "../src/utils/ledger.js";

test("month-end schedules recover their original day after February", () => {
  assert.equal(advanceDue("2027-01-31","monthly",31),"2027-02-28");
  assert.equal(advanceDue("2027-02-28","monthly",31),"2027-03-31");
  assert.equal(advanceDue("2028-02-29","yearly",29),"2029-02-28");
  assert.equal(advanceDue("2031-02-28","yearly",29),"2032-02-29");
  assert.equal(advanceDue("2026-12-30","weekly",30),"2027-01-06");
  assert.throws(() => advanceDue("2026-02-30","weekly",1));
});
test("wallet balances include opening amounts and allow overspending", () => {
  assert.equal(balance(101,5000,501),4600);
  assert.equal(balance(0,200,201),-1);
});

import { dueDates } from "../src/utils/ledger.js";

test("scheduled entries catch up once, include today and skip paused dates", () => {
  const rule = { nextDate: "2027-01-31", active: true, frequency: "monthly", anchor: 31 };
  const first = dueDates(rule, "2027-03-31", 2);
  assert.deepEqual(first.dates, ["2027-01-31", "2027-02-28"]);
  assert.equal(first.pending, true);
  const last = dueDates({...rule, nextDate: first.nextDate}, "2027-03-31", 40);
  assert.deepEqual(last.dates, ["2027-03-31"]);
  assert.equal(last.pending, false);
  assert.deepEqual(dueDates({...rule, nextDate:last.nextDate}, "2027-03-31", 40).dates, []);
  assert.deepEqual(dueDates({...rule, active:false}, "2027-03-31", 40).dates, []);
});

test("login can return to the selected Money tab", () => {
  assert.equal(getRedirectTarget("?next=money.html%3Ftab%3Dwallets"), "money.html?tab=wallets");
});

import { spendingOutlook } from "../src/utils/outlook.js";
const historyRows = [100,200,150,900,1200].map((totalPaise,i) => ({
  date:new Date(2026,9+i,1), count:1, totalPaise
}));
test("forecast excludes current and future months across year boundary", () => {
  const result = spendingOutlook(historyRows,new Date(2027,0,12));
  assert.equal(result.forecast,150);
  assert.equal(result.change,-50);
});
test("missing month suppresses forecast and comparison", () => {
  const result = spendingOutlook(historyRows.map((r,i)=>i===1?{...r,count:0,totalPaise:0}:r),new Date(2027,0,1));
  assert.equal(result.forecast,null);
  assert.equal(result.change,null);
});
test("short history never projects a total", () => {
  assert.equal(spendingOutlook([],new Date()).forecast,null);
  assert.equal(spendingOutlook(historyRows.slice(0,2),new Date(2027,0,1)).forecast,null);
});
import { loadRates } from "../src/utils/rates.js";
test("display conversion keeps INR intact and falls back safely without rates", async t => {
  t.mock.method(globalThis, "fetch", async () => ({ok:false}));
  await loadRates("USD");
  assert.equal(formatCurrency(200000,"USD"),formatCurrency(200000,"INR"));
  globalThis.fetch.mock.mockImplementation(async () => ({ok:true,json:async()=>({
    date:new Date().toISOString().slice(0,10),inr:{usd:0.010805,eur:0.01,gbp:0.009,aed:0.04}
  })}));
  await loadRates("USD");
  assert.equal(formatCurrency(200000,"USD"),"$21.61");
  assert.match(formatCurrency(200000,"INR"),/2,000/);
});

import { resumeDate } from "../src/utils/ledger.js";
test("resume skips paused months and preserves month-end billing", () => {
  const rule = { frequency:"monthly", anchor:31, nextDate:"2027-01-31" };
  assert.equal(resumeDate(rule,"2027-03-01"),"2027-03-31");
  assert.equal(resumeDate(rule,"2027-02-28"),"2027-02-28");
  assert.equal(resumeDate(rule,"2027-01-01"),rule.nextDate);
});
test("resume keeps weekly and yearly billing dates", () => {
  assert.equal(resumeDate({frequency:"weekly",nextDate:"2026-12-01"},"2026-12-09"),"2026-12-15");
  assert.equal(resumeDate({frequency:"yearly",nextDate:"2024-02-29",anchor:29},"2027-03-01"),"2028-02-29");
});

import { resumeSchedule } from "../src/utils/ledger.js";
test("Spotify can keep the 7th or restart on February 26", () => {
  const paused = {active:false,frequency:"monthly",anchor:7,nextDate:"2027-01-07"};
  const now = "2027-02-26";
  assert.deepEqual(resumeSchedule(paused,now),{active:true,nextDate:"2027-03-07"});
  const restarted = {...paused,...resumeSchedule(paused,now,now)};
  assert.deepEqual(dueDates(restarted,now,40).dates,[now]);
  assert.deepEqual(dueDates(restarted,"2027-03-26",40).dates,[now,"2027-03-26"]);
  assert.deepEqual(dueDates({...paused,...resumeSchedule(paused,now,"2027-04-02")},now,40).dates,[]);
});

import { subscriptionSummary } from "../src/utils/subscriptions.js";
test("subscription totals exclude trials, pauses and cancellations", () => {
  const plan = {active:true,frequency:"monthly",amountPaise:11900,nextDate:"2027-02-26",reminderDays:3};
  const result = subscriptionSummary([plan,{...plan,active:false},{...plan,active:false,cancelledOn:"2027-01-01"},
    {...plan,active:false,trial:true},{...plan,frequency:"yearly",amountPaise:120000,reminderDays:-1},
    {...plan,frequency:"weekly",amountPaise:300,nextDate:"2027-02-27"}],"2027-02-23");
  assert.equal(result.monthly,23200);
  assert.equal(result.annual,278400);
  assert.equal(result.active,3);
  assert.equal(result.reminders.length,2);
  assert.equal(result.upcoming.length,4);
});

import { firstBilling } from "../src/utils/ledger.js";
test("first billing skips recorded payments and trials and preserves month-end anchors", () => {
  const args = ["2026-12-07","monthly","2027-01-07","2026-12-08"];
  assert.deepEqual(firstBilling(...args,false,false),{suggested:"2027-01-07",anchor:7,recordFirst:true});
  assert.equal(firstBilling(...args,true,false).recordFirst,false);
  assert.equal(firstBilling(...args,false,true).recordFirst,false);
  assert.equal(firstBilling("2027-01-31","monthly","2027-02-28").anchor,31);
  assert.equal(firstBilling("2027-01-31","monthly","2027-02-26").anchor,26);
  assert.equal(firstBilling("2026-12-07","weekly").suggested,"2026-12-14");
  assert.equal(firstBilling("2026-12-07","yearly").suggested,"2027-12-07");
});

import { detect, categoryTotals } from "../src/utils/plan-types.js";
test("subscription types detect brands and group active annual costs", () => {
  assert.equal(detect("Spotify Premium"),"Music & Audio");
  assert.equal(detect("YouTube Music"),"Music & Audio");
  assert.equal(detect("Amazon Prime Video"),"Streaming & OTT");
  assert.equal(detect("ChatGPT Plus"),"AI Tools");
  const r={active:true,title:"Netflix",amountPaise:100,frequency:"monthly"};
  assert.deepEqual(categoryTotals([r,{...r,planCategory:"Family",frequency:"yearly"},{...r,active:false}]),[["Streaming & OTT",1200],["Family",100]]);
});

import { renewalWindow } from "../src/utils/subscriptions.js";
test("renewal filters include boundaries, repeat charges and exclude trial costs",()=>{
  const plan={active:true,nextDate:"2027-01-31",anchor:31,frequency:"monthly",amountPaise:6900};
  const items=[plan,{...plan,active:false},{...plan,active:false,trial:true,nextDate:"2027-01-25"}];
  const week=renewalWindow(items,"2027-01-24",7);
  assert.deepEqual(week.entries.map(e=>e.days),[1,7]);
  assert.equal(week.total,6900);
  assert.equal(renewalWindow(items,"2027-01-24",90).total,20700);
  assert.equal(renewalWindow([{...plan,frequency:"weekly"}],"2027-01-24",15).total,13800);
  assert.equal(renewalWindow(items,"2027-01-01",30).total,6900);
});
