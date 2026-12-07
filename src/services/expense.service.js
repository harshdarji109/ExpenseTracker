import { cachedRead, mutation } from "../utils/read-cache.js";
import {
  Timestamp,
  collection,
  count,
  deleteDoc,
  doc,
  getAggregateFromServer,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  sum,
  updateDoc,
  where
} from "firebase/firestore";
import { db } from "../config/firebase.js";
import { EXPORT_SCAN_LIMIT, SEARCH_SCAN_LIMIT } from "../utils/constants.js";
import { endOfDay, startOfDay } from "../utils/date.js";

export function expensesCol(userId) {
  return collection(db, "users", userId, "expenses");
}

export function expenseDocRef(userId, expenseId) {
  return doc(db, "users", userId, "expenses", expenseId);
}

export function mapExpense(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    ...data,
    expenseDate: data.expenseDate?.toDate?.() || null,
    createdAt: data.createdAt?.toDate?.() || null,
    updatedAt: data.updatedAt?.toDate?.() || null
  };
}

function buildWhereClauses({ filters = {} }) {
  const clauses = [];
  if (filters.categoryId) clauses.push(where("categoryId", "==", filters.categoryId));
  if (filters.paymentMethod) clauses.push(where("paymentMethod", "==", filters.paymentMethod));
  if (filters.startDate) {
    clauses.push(where("expenseDate", ">=", Timestamp.fromDate(startOfDay(filters.startDate))));
  }
  if (filters.endDate) {
    clauses.push(where("expenseDate", "<=", Timestamp.fromDate(endOfDay(filters.endDate))));
  }
  return clauses;
}

function sortFieldFor(sort) {
  return sort === "amount-asc" || sort === "amount-desc" ? "amountPaise" : "expenseDate";
}

function sortDirectionFor(sort) {
  return sort === "amount-asc" || sort === "date-asc" ? "asc" : "desc";
}

export function buildExpenseQuery(userId, { filters = {}, sort = "date-desc", pageSize = 10, cursor } = {}) {
  const clauses = [
    ...buildWhereClauses({ filters }),
    orderBy(sortFieldFor(sort), sortDirectionFor(sort))
  ];
  if (cursor) clauses.push(startAfter(cursor));
  if (pageSize) clauses.push(limit(pageSize));
  return query(expensesCol(userId), ...clauses);
}

async function getExpensePageImpl(userId, { filters = {}, sort = "date-desc", pageSize = 10, cursor } = {}) {
  const snapshot = await getDocs(
    buildExpenseQuery(userId, { filters, sort, pageSize: pageSize + 1, cursor })
  );
  const docs = snapshot.docs;
  const hasMore = docs.length > pageSize;
  const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
  return {
    items: pageDocs.map(mapExpense),
    lastVisible: pageDocs.length ? pageDocs[pageDocs.length - 1] : null,
    hasMore
  };
}

export async function fetchExpensesForSearch(userId, { filters = {}, sort = "date-desc" } = {}) {
  const snapshot = await getDocs(
    buildExpenseQuery(userId, { filters, sort, pageSize: SEARCH_SCAN_LIMIT })
  );
  return snapshot.docs.map(mapExpense);
}

export async function getRecentExpenses(userId, count = 5) {
  const snapshot = await getDocs(
    query(expensesCol(userId), orderBy("expenseDate", "desc"), limit(count))
  );
  return snapshot.docs.map(mapExpense);
}

export function listenRecentExpenses(userId, count, onData, onError) {
  return onSnapshot(
    query(expensesCol(userId), orderBy("expenseDate", "desc"), limit(count)),
    (snapshot) => onData(snapshot.docs.map(mapExpense)),
    onError
  );
}

export function listenExpensesInRange(userId, start, end, max = 1000, onData, onError) {
  const q = query(
    expensesCol(userId),
    where("expenseDate", ">=", Timestamp.fromDate(startOfDay(start))),
    where("expenseDate", "<", Timestamp.fromDate(startOfDay(end))),
    orderBy("expenseDate", "desc"),
    limit(max)
  );
  return onSnapshot(
    q,
    (snapshot) => onData(snapshot.docs.map(mapExpense)),
    onError
  );
}

async function getExpensesInRangeImpl(userId, start, end, max = 1000) {
  const snapshot = await getDocs(
    query(
      expensesCol(userId),
      where("expenseDate", ">=", Timestamp.fromDate(startOfDay(start))),
      where("expenseDate", "<", Timestamp.fromDate(startOfDay(end))),
      orderBy("expenseDate", "desc"),
      limit(max)
    )
  );
  return snapshot.docs.map(mapExpense);
}

export async function getExpensesForExport(userId, { filters = {}, sort = "date-desc" } = {}, max = EXPORT_SCAN_LIMIT) {
  const snapshot = await getDocs(
    buildExpenseQuery(userId, { filters, sort, pageSize: max })
  );
  return { items: snapshot.docs.map(mapExpense), truncated: snapshot.size >= max };
}

export async function getAllExpenses(userId, max = EXPORT_SCAN_LIMIT) {
  const items = [];
  let cursor = null;
  const chunkSize = 500;
  while (items.length < max) {
    const constraints = [orderBy("expenseDate", "desc"), limit(Math.min(chunkSize, max - items.length))];
    if (cursor) constraints.splice(1, 0, startAfter(cursor));
    const snapshot = await getDocs(query(expensesCol(userId), ...constraints));
    snapshot.docs.forEach((snap) => items.push(mapExpense(snap)));
    if (snapshot.size < chunkSize) break;
    cursor = snapshot.docs[snapshot.docs.length - 1];
  }
  return items;
}

export async function getAggregateInRange(userId, start, end) {
  const q = query(
    expensesCol(userId),
    where("expenseDate", ">=", Timestamp.fromDate(startOfDay(start))),
    where("expenseDate", "<", Timestamp.fromDate(startOfDay(end)))
  );
  const snapshot = await getAggregateFromServer(q, {
    total: sum("amountPaise"),
    count: count()
  });
  const data = snapshot.data();
  return { total: data.total || 0, count: data.count || 0 };
}

export async function getMonthAggregate(userId, start, end) {
  const q = query(
    expensesCol(userId),
    where("expenseDate", ">=", Timestamp.fromDate(startOfDay(start))),
    where("expenseDate", "<", Timestamp.fromDate(startOfDay(end)))
  );
  const snapshot = await getAggregateFromServer(q, {
    total: sum("amountPaise"),
    count: count()
  });
  const data = snapshot.data();
  return { total: data.total || 0, count: data.count || 0 };
}

async function getFilteredCountImpl(userId, filters = {}) {
  const q = query(expensesCol(userId), ...buildWhereClauses({ filters }));
  const snapshot = await getCountFromServer(q);
  return snapshot.data().count;
}

export async function countAllExpenses(userId) {
  const snapshot = await getCountFromServer(expensesCol(userId));
  return snapshot.data().count;
}

async function createExpenseImpl(userId, payload) {
  const ref = doc(expensesCol(userId));
  await setDoc(ref, {
    title: payload.title.trim(),
    amountPaise: payload.amountPaise,
    categoryId: payload.categoryId,
    expenseDate: Timestamp.fromDate(payload.expenseDate),
    paymentMethod: payload.paymentMethod,
    ...(payload.walletId !== undefined ? { walletId: payload.walletId || null } : {}),
    description: (payload.description || "").trim(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

async function updateExpenseImpl(userId, expenseId, payload) {
  const data = {
    title: payload.title.trim(),
    amountPaise: payload.amountPaise,
    categoryId: payload.categoryId,
    expenseDate: Timestamp.fromDate(payload.expenseDate),
    paymentMethod: payload.paymentMethod,
    ...(payload.walletId !== undefined ? { walletId: payload.walletId || null } : {}),
    description: (payload.description || "").trim(),
    updatedAt: serverTimestamp()
  };
  await updateDoc(expenseDocRef(userId, expenseId), data);
}

export async function getExpense(userId, expenseId) {
  const snapshot = await getDoc(expenseDocRef(userId, expenseId));
  if (!snapshot.exists()) return null;
  return mapExpense(snapshot);
}

async function deleteExpenseImpl(userId, expenseId) {
  await deleteDoc(expenseDocRef(userId, expenseId));
}

export const getExpensePage = cachedRead(getExpensePageImpl);
export const getExpensesInRange = cachedRead(getExpensesInRangeImpl);
export const getFilteredCount = cachedRead(getFilteredCountImpl);
export const createExpense = mutation(createExpenseImpl);
export const updateExpense = mutation(updateExpenseImpl);
export const deleteExpense = mutation(deleteExpenseImpl);
