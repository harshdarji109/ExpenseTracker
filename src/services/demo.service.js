import { mutation } from "../utils/read-cache.js";
import { Timestamp, doc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../config/firebase.js";
import { getMonthBudgets, budgetDocId, budgetsCol } from "./budget.service.js";
import { expensesCol } from "./expense.service.js";
import { goalsCol, contributionsCol } from "./savings.service.js";
import { getMonthRangeForDate } from "../utils/date.js";

const DEMO_EXPENSES = [
  { title: "Groceries at BigBasket", categoryId: "groceries", amount: 185000, method: "upi", dayOffset: 1, notes: "Weekly essentials" },
  { title: "Metro card recharge", categoryId: "transportation", amount: 50000, method: "upi", dayOffset: 2, notes: "Monthly commute" },
  { title: "Dinner with friends", categoryId: "food-dining", amount: 145000, method: "credit-card", dayOffset: 3, notes: "Weekend dinner" },
  { title: "Electricity bill", categoryId: "bills-utilities", amount: 210000, method: "bank-transfer", dayOffset: 4, notes: "Monthly bill" },
  { title: "Online course", categoryId: "education", amount: 299000, method: "credit-card", dayOffset: 6, notes: "JavaScript advanced course" },
  { title: "Pharmacy", categoryId: "healthcare", amount: 65000, method: "cash", dayOffset: 8, notes: "Medicines" },
  { title: "Movie tickets", categoryId: "entertainment", amount: 80000, method: "upi", dayOffset: 10, notes: "Two tickets" },
  { title: "New headphones", categoryId: "shopping", amount: 349000, method: "debit-card", dayOffset: 12, notes: "Wireless headphones" },
  { title: "Weekend trip fuel", categoryId: "travel", amount: 275000, method: "credit-card", dayOffset: 15, notes: "Road trip" },
  { title: "Coffee and snacks", categoryId: "food-dining", amount: 35000, method: "upi", dayOffset: 17, notes: "Cafe visit" },
  { title: "Mobile recharge", categoryId: "bills-utilities", amount: 79900, method: "upi", dayOffset: 20, notes: "Prepaid plan" },
  { title: "Gym membership", categoryId: "healthcare", amount: 150000, method: "debit-card", dayOffset: 22, notes: "Quarterly membership" }
];

const DEMO_BUDGETS = [
  { categoryId: null, amount: 3500000 },
  { categoryId: "food-dining", amount: 900000 },
  { categoryId: "transportation", amount: 400000 },
  { categoryId: "shopping", amount: 600000 },
  { categoryId: "entertainment", amount: 300000 }
];

const DEMO_GOALS = [
  {
    goalName: "New laptop",
    target: 8000000,
    saved: [1500000, 750000],
    monthsAhead: 8,
    description: "Save for a lightweight development laptop."
  },
  {
    goalName: "Emergency fund",
    target: 15000000,
    saved: [2000000, 1500000, 1000000],
    monthsAhead: 12,
    description: "Six months of living expenses."
  },
  {
    goalName: "Goa vacation",
    target: 5000000,
    saved: [500000, 700000],
    monthsAhead: 5,
    description: "Flights, stay and activities."
  }
];

function dateWithinMonth(monthsBack, day) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - monthsBack, Math.min(day, 28), 12, 0, 0, 0);
  if (monthsBack === 0) {
    const today = new Date();
    date.setDate(Math.min(day, Math.max(1, today.getDate())));
  }
  return date;
}

async function generateDemoDataImpl(uid) {
  const dataBatch = writeBatch(db);
  const contributionBatch = writeBatch(db);
  let expenseCount = 0;
  let contributionCount = 0;

  DEMO_EXPENSES.forEach((item, index) => {
    const monthsBack = index % 3;
    const expenseDate = dateWithinMonth(monthsBack, item.dayOffset);
    const ref = doc(expensesCol(uid));
    dataBatch.set(ref, {
      title: item.title,
      amountPaise: item.amount,
      categoryId: item.categoryId,
      expenseDate: Timestamp.fromDate(expenseDate),
      paymentMethod: item.method,
      description: item.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    expenseCount += 1;
  });

  const now = new Date();
  const currentRange = getMonthRangeForDate(now);
  const existingBudgets = await getMonthBudgets(uid, currentRange.year, currentRange.month);
  const existingIds = new Set(existingBudgets.map((budget) => budget.id));
  DEMO_BUDGETS.forEach((item) => {
    const id = budgetDocId(currentRange.year, currentRange.month, item.categoryId);
    if (existingIds.has(id)) return;
    dataBatch.set(doc(budgetsCol(uid), id), {
      categoryId: item.categoryId,
      budgetAmountPaise: item.amount,
      month: currentRange.month,
      year: currentRange.year,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });

  DEMO_GOALS.forEach((goal, goalIndex) => {
    const goalRef = doc(goalsCol(uid));
    const targetDate = new Date(now.getFullYear(), now.getMonth() + goal.monthsAhead, 15, 12, 0, 0, 0);
    dataBatch.set(goalRef, {
      goalName: goal.goalName,
      targetAmountPaise: goal.target,
      targetDate: Timestamp.fromDate(targetDate),
      description: goal.description,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    goal.saved.forEach((amount, index) => {
      const contributionRef = doc(contributionsCol(uid, goalRef.id));
      const contributionDate = new Date(now.getFullYear(), now.getMonth() - index, 10, 12, 0, 0, 0);
      contributionBatch.set(contributionRef, {
        amountPaise: amount,
        contributionDate: Timestamp.fromDate(contributionDate),
        notes: `Month ${index + 1} savings`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      contributionCount += 1;
    });
  });

  await dataBatch.commit();
  if (contributionCount > 0) await contributionBatch.commit();
  return { expenseCount, goalCount: DEMO_GOALS.length, contributionCount };
}

export const generateDemoData = mutation(generateDemoDataImpl);
