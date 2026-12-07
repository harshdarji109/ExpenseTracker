import { cachedRead, mutation } from "../utils/read-cache.js";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";
import { db } from "../config/firebase.js";
import { BUDGET_ALERT_THRESHOLDS } from "../utils/constants.js";

export function budgetDocId(year, month, categoryId = null) {
  return `${year}-${String(month).padStart(2, "0")}-${categoryId || "overall"}`;
}

export function budgetsCol(userId) {
  return collection(db, "users", userId, "budgets");
}

export function mapBudget(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    ...data,
    createdAt: data.createdAt?.toDate?.() || null,
    updatedAt: data.updatedAt?.toDate?.() || null
  };
}

async function getMonthBudgetsImpl(userId, year, month) {
  const snapshot = await getDocs(
    query(budgetsCol(userId), where("year", "==", year), where("month", "==", month))
  );
  return snapshot.docs.map(mapBudget);
}

export function listenMonthBudgets(userId, year, month, onData, onError) {
  return onSnapshot(
    query(budgetsCol(userId), where("year", "==", year), where("month", "==", month)),
    (snapshot) => onData(snapshot.docs.map(mapBudget)),
    onError
  );
}

async function getYearBudgetsImpl(userId, year) {
  const snapshot = await getDocs(query(budgetsCol(userId), where("year", "==", year)));
  return snapshot.docs.map(mapBudget);
}

async function setBudgetImpl(userId, { year, month, categoryId = null, amountPaise }) {
  const id = budgetDocId(year, month, categoryId);
  const ref = doc(db, "users", userId, "budgets", id);
  const existing = await getDoc(ref);
  const payload = {
    categoryId: categoryId || null,
    budgetAmountPaise: amountPaise,
    month,
    year,
    updatedAt: serverTimestamp()
  };
  if (existing.exists()) {
    await updateDoc(ref, payload);
  } else {
    await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
  }
  return id;
}

async function deleteBudgetImpl(userId, { year, month, categoryId = null }) {
  const id = budgetDocId(year, month, categoryId);
  await deleteDoc(doc(db, "users", userId, "budgets", id));
  return id;
}

export function calculateBudgetProgress(allocatedPaise, spentPaise) {
  const allocated = Number(allocatedPaise) || 0;
  const spent = Number(spentPaise) || 0;
  if (!allocated) {
    return {
      allocatedPaise: 0,
      spentPaise: spent,
      remainingPaise: null,
      overspendPaise: 0,
      utilization: 0,
      percentCapped: 0,
      status: "not-set"
    };
  }
  const remaining = allocated - spent;
  const utilization = Math.round((spent / allocated) * 100);
  let status = "safe";
  if (spent > allocated) status = "exceeded";
  else if (utilization >= BUDGET_ALERT_THRESHOLDS[1]) status = "exceeded";
  else if (utilization >= BUDGET_ALERT_THRESHOLDS[0]) status = "warning";
  return {
    allocatedPaise: allocated,
    spentPaise: spent,
    remainingPaise: remaining,
    overspendPaise: Math.max(0, spent - allocated),
    utilization,
    percentCapped: Math.min(utilization, 100),
    status
  };
}

export function buildBudgetOverview(budgets = [], expenses = [], categories = []) {
  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const spentByCategory = new Map();
  let totalSpent = 0;
  expenses.forEach((expense) => {
    totalSpent += Number(expense.amountPaise) || 0;
    spentByCategory.set(
      expense.categoryId,
      (spentByCategory.get(expense.categoryId) || 0) + (Number(expense.amountPaise) || 0)
    );
  });

  const overallBudget = budgets.find((budget) => !budget.categoryId);
  const categoryBudgets = budgets.filter((budget) => budget.categoryId);
  const overall = calculateBudgetProgress(overallBudget?.budgetAmountPaise || 0, totalSpent);

  const categoriesWithBudgets = categoryBudgets.map((budget) => {
    const category = categoryMap.get(budget.categoryId);
    return {
      budgetId: budget.id,
      categoryId: budget.categoryId,
      categoryName: category?.categoryName || "Archived category",
      categoryIcon: category?.icon || "circle-ellipsis",
      categoryColor: category?.color || "#64748B",
      isArchived: category?.isArchived || false,
      ...calculateBudgetProgress(
        budget.budgetAmountPaise,
        spentByCategory.get(budget.categoryId) || 0
      )
    };
  }).sort((a, b) => b.spentPaise - a.spentPaise);

  const overallAllocated = overallBudget?.budgetAmountPaise || 0;
  const categoryAllocated = categoryBudgets.reduce((total, budget) => total + (budget.budgetAmountPaise || 0), 0);
  const effectiveAllocated = overallAllocated || categoryAllocated;

  const alerts = [];
  if (overallBudget && overall.status !== "safe") {
    alerts.push({
      scope: "overall",
      label: "Overall monthly budget",
      ...overall
    });
  }
  categoriesWithBudgets.forEach((item) => {
    if (item.status === "warning" || item.status === "exceeded") {
      alerts.push({ scope: "category", label: item.categoryName, ...item });
    }
  });

  return {
    overall,
    overallBudget: overallBudget || null,
    categoryBudgets: categoriesWithBudgets,
    totalSpent,
    overallAllocated,
    categoryAllocated,
    effectiveAllocated,
    remaining: effectiveAllocated ? effectiveAllocated - totalSpent : null,
    utilization: effectiveAllocated ? Math.round((totalSpent / effectiveAllocated) * 100) : 0,
    alerts
  };
}

export async function sumMonthExpenses(userId, start, end) {
  const snapshot = await getDocs(
    query(
      collection(db, "users", userId, "expenses"),
      where("expenseDate", ">=", Timestamp.fromDate(start)),
      where("expenseDate", "<", Timestamp.fromDate(end))
    )
  );
  return snapshot.docs.reduce((total, item) => total + (item.data().amountPaise || 0), 0);
}

export const getMonthBudgets = cachedRead(getMonthBudgetsImpl);
export const getYearBudgets = cachedRead(getYearBudgetsImpl);
export const setBudget = mutation(setBudgetImpl);
export const deleteBudget = mutation(deleteBudgetImpl);
