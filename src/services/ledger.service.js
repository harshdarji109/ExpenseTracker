import { toast } from "../components/toast.js";
import { writeBatch, collection, doc, getDocs, getAggregateFromServer, sum, query, where,
  orderBy, setDoc, updateDoc, deleteDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase.js";
import { cachedRead, mutation, clearReads } from "../utils/read-cache.js";
import { dueDates, balance } from "../utils/ledger.js";
import { parseDateInput, toDateInputValue } from "../utils/date.js";

const col = (uid, name) => collection(db, "users", uid, name);
const rows = async q => (await getDocs(q)).docs.map(d => ({ ...d.data(), id: d.id }));
export const wallets = cachedRead(uid => rows(col(uid, "wallets")));
export const schedules = cachedRead(uid => rows(query(col(uid, "recurring"), orderBy("nextDate"))));
export const incomes = cachedRead((uid, start, end) => rows(query(col(uid, "income"),
  where("date", ">=", start), where("date", "<", end), orderBy("date", "desc"))));

async function total(q) {
  return (await getAggregateFromServer(q, { amount: sum("amountPaise") })).data().amount || 0;
}
export const incomeTotal = cachedRead((uid, start, end) =>
  total(query(col(uid, "income"), where("date", ">=", start), where("date", "<", end))));
export const walletBalance = cachedRead(async (uid, id, opening) => {
  const [income, expenses] = await Promise.all(["income", "expenses"].map(name =>
    total(query(col(uid, name), where("walletId", "==", id)))));
  return balance(opening, income, expenses);
});

export const createSubscription = mutation(async (uid, data, recordFirst) => {
  const ref = doc(col(uid, "recurring"));
  const batch = writeBatch(db);
  batch.set(ref, data);
  if (recordFirst && !data.trial) {
    const {title, amountPaise, walletId, categoryId, paymentMethod, startDate} = data;
    batch.set(doc(col(uid,"expenses"), ref.id + "_" + startDate), {
      title, amountPaise, walletId, categoryId, paymentMethod,
      expenseDate: parseDateInput(startDate), description: "Recurring expense",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
  }
  await batch.commit();
});

export const saveRecord = mutation(async (uid, name, id, data) => {
  const list = col(uid, name);
  if (id) await updateDoc(doc(list, id), data);
  else await setDoc(doc(list), data);
});
export const removeRecord = mutation(async (uid, name, id) => {
  if (name === "wallets") throw Error("Archive wallets to preserve their history.");
  await deleteDoc(doc(col(uid, name), id));
});

// Read every occurrence before writing. A concurrent change retries the
// transaction with the latest schedule cursor and existing occurrence IDs.
async function post(uid, ref, today, remaining) {
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return 0;
    const r = snap.data();
    const { dates, nextDate } = dueDates(r, today, remaining);
    if (!dates.length) return 0;
    const expense = r.kind === "expense";
    const list = col(uid, expense ? "expenses" : "income");
    const refs = dates.map(key => doc(list, ref.id + "_" + key));
    const existing = await Promise.all(refs.map(dest => tx.get(dest)));
    const common = { title: r.title, amountPaise: r.amountPaise, walletId: r.walletId };
    dates.forEach((key, i) => {
      if (existing[i].exists()) return;
      const date = parseDateInput(key);
      tx.set(refs[i], expense ? { ...common, expenseDate: date, categoryId: r.categoryId,
        paymentMethod: r.paymentMethod, description: "Recurring expense",
        createdAt: serverTimestamp(), updatedAt: serverTimestamp() } : { ...common, date });
    });
    tx.update(ref, { nextDate });
    return dates.length;
  });
}

export const processDue = cachedRead(async (uid, today) => {
  const batch = await getDocs(query(col(uid, "recurring"), where("nextDate", "<=", today)));
  let remaining = 40;
  for (const item of batch.docs) {
    if (!item.data().active) continue;
    if (!remaining) return true;
    const count = await post(uid, item.ref, today, remaining);
    if (count) {
      clearReads();
      const rule = item.data();
      if (rule.reminderDays >= 0 && dueDates(rule, today, count).dates.includes(today)) {
        toast.success(rule.title + " renewal recorded today.");
      }
    }
    remaining -= count;
  }
  if (remaining) return false;
  const check = await getDocs(query(col(uid, "recurring"), where("nextDate", "<=", today)));
  return check.docs.some(item => item.data().active);
});
export const checkSchedule = uid => processDue(uid, toDateInputValue(new Date()));
