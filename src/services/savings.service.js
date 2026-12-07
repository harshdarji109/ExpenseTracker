import { cachedRead, mutation } from "../utils/read-cache.js";
import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc
} from "firebase/firestore";
import { db } from "../config/firebase.js";
import { deleteCollectionDocs } from "../utils/firestore.js";

export function goalsCol(userId) {
  return collection(db, "users", userId, "savingsGoals");
}

export function contributionsCol(userId, goalId) {
  return collection(db, "users", userId, "savingsGoals", goalId, "contributions");
}

export function mapGoal(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    ...data,
    targetDate: data.targetDate?.toDate?.() || null,
    createdAt: data.createdAt?.toDate?.() || null,
    updatedAt: data.updatedAt?.toDate?.() || null
  };
}

export function mapContribution(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    ...data,
    contributionDate: data.contributionDate?.toDate?.() || null,
    createdAt: data.createdAt?.toDate?.() || null,
    updatedAt: data.updatedAt?.toDate?.() || null
  };
}

export async function getGoals(userId) {
  const snapshot = await getDocs(query(goalsCol(userId), orderBy("createdAt", "desc")));
  return snapshot.docs.map(mapGoal);
}

export function listenGoals(userId, onData, onError) {
  return onSnapshot(
    query(goalsCol(userId), orderBy("createdAt", "desc")),
    (snapshot) => onData(snapshot.docs.map(mapGoal)),
    onError
  );
}

async function createGoalImpl(userId, { goalName, targetAmountPaise, targetDate, description }) {
  const ref = await addDoc(goalsCol(userId), {
    goalName: goalName.trim(),
    targetAmountPaise,
    targetDate: Timestamp.fromDate(targetDate),
    description: (description || "").trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

async function updateGoalImpl(userId, goalId, { goalName, targetAmountPaise, targetDate, description }) {
  await updateDoc(doc(db, "users", userId, "savingsGoals", goalId), {
    goalName: goalName.trim(),
    targetAmountPaise,
    targetDate: Timestamp.fromDate(targetDate),
    description: (description || "").trim(),
    updatedAt: serverTimestamp()
  });
}

async function deleteGoalImpl(userId, goalId) {
  await deleteCollectionDocs(contributionsCol(userId, goalId));
  await deleteDoc(doc(db, "users", userId, "savingsGoals", goalId));
}

export async function getContributions(userId, goalId) {
  const snapshot = await getDocs(
    query(contributionsCol(userId, goalId), orderBy("contributionDate", "desc"))
  );
  return snapshot.docs.map(mapContribution);
}

export function listenContributions(userId, goalId, onData, onError) {
  return onSnapshot(
    query(contributionsCol(userId, goalId), orderBy("contributionDate", "desc")),
    (snapshot) => onData(snapshot.docs.map(mapContribution)),
    onError
  );
}

async function addContributionImpl(userId, goalId, { amountPaise, contributionDate, notes }) {
  const ref = await addDoc(contributionsCol(userId, goalId), {
    amountPaise,
    contributionDate: Timestamp.fromDate(contributionDate),
    notes: (notes || "").trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

async function updateContributionImpl(userId, goalId, contributionId, { amountPaise, contributionDate, notes }) {
  await updateDoc(doc(db, "users", userId, "savingsGoals", goalId, "contributions", contributionId), {
    amountPaise,
    contributionDate: Timestamp.fromDate(contributionDate),
    notes: (notes || "").trim(),
    updatedAt: serverTimestamp()
  });
}

async function deleteContributionImpl(userId, goalId, contributionId) {
  await deleteDoc(doc(db, "users", userId, "savingsGoals", goalId, "contributions", contributionId));
}

export function summarizeGoal(goal, contributions = []) {
  const savedPaise = contributions.reduce((total, item) => total + (Number(item.amountPaise) || 0), 0);
  const targetPaise = Number(goal.targetAmountPaise) || 0;
  const remainingPaise = Math.max(0, targetPaise - savedPaise);
  const percent = targetPaise ? Math.min(savedPaise >= targetPaise ? 100 : 99, Math.round((savedPaise / targetPaise) * 100)) : 0;
  const rawPercent = targetPaise ? Math.round((savedPaise / targetPaise) * 100) : 0;
  const isCompleted = targetPaise > 0 && savedPaise >= targetPaise;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isOverdue = Boolean(goal.targetDate) && !isCompleted && new Date(goal.targetDate) < today;
  return {
    ...goal,
    contributions,
    contributionCount: contributions.length,
    savedPaise,
    targetPaise,
    remainingPaise,
    percent,
    rawPercent,
    isCompleted,
    isOverdue
  };
}

async function getGoalsWithContributionsImpl(userId) {
  const goals = await getGoals(userId);
  if (!goals.length) return [];
  return Promise.all(
    goals.map(async (goal) => summarizeGoal(goal, await getContributions(userId, goal.id)))
  );
}

export function summarizeSavings(goalsWithContributions = []) {
  const totalTargetPaise = goalsWithContributions.reduce((total, goal) => total + goal.targetPaise, 0);
  const totalSavedPaise = goalsWithContributions.reduce((total, goal) => total + goal.savedPaise, 0);
  const remainingPaise = goalsWithContributions.reduce((sum, goal) => sum + goal.remainingPaise, 0);
  const completedCount = goalsWithContributions.filter((goal) => goal.isCompleted).length;
  const activeCount = goalsWithContributions.filter((goal) => !goal.isCompleted).length;
  return {
    totalTargetPaise,
    totalSavedPaise,
    remainingPaise,
    percent: totalTargetPaise ? Math.min(remainingPaise ? 99 : 100, Math.round(100 * (totalTargetPaise - remainingPaise) / totalTargetPaise)) : 0,
    totalGoals: goalsWithContributions.length,
    completedCount,
    activeCount
  };
}

export const createGoal = mutation(createGoalImpl);
export const updateGoal = mutation(updateGoalImpl);
export const deleteGoal = mutation(deleteGoalImpl);
export const addContribution = mutation(addContributionImpl);
export const updateContribution = mutation(updateContributionImpl);
export const deleteContribution = mutation(deleteContributionImpl);
export const getGoalsWithContributions = cachedRead(getGoalsWithContributionsImpl);
