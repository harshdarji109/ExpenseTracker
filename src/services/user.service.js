import { mutation } from "../utils/read-cache.js";
import { clearCurrency } from "../utils/display-currency.js";
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  collection,
  getDocs
} from "firebase/firestore";
import { db } from "../config/firebase.js";
import { DEFAULT_CATEGORIES, DEFAULT_CURRENCY } from "../utils/constants.js";
import { deleteCollectionDocs } from "../utils/firestore.js";

export function userDocRef(userId) {
  return doc(db, "users", userId);
}

export function buildProfile({ uid, email, fullName, currency = DEFAULT_CURRENCY, theme = "system" }) {
  return {
    uid,
    fullName: fullName || email?.split("@")[0] || "User",
    email: email || "",
    currency,
    theme
  };
}

export async function ensureUserSetup(user, overrides = {}) {
  if (!user?.uid) throw new Error("A signed-in user is required.");
  const ref = userDocRef(user.uid);
  const snapshot = await getDoc(ref);
  if (snapshot.exists()) {
    return { id: snapshot.id, ...snapshot.data() };
  }

  const profile = buildProfile({
    uid: user.uid,
    email: user.email,
    fullName: overrides.fullName || user.displayName,
    currency: overrides.currency || DEFAULT_CURRENCY,
    theme: overrides.theme || "system"
  });

  const batch = writeBatch(db);
  batch.set(ref, {
    ...profile,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  DEFAULT_CATEGORIES.forEach((category) => {
    batch.set(doc(db, "users", user.uid, "categories", category.id), {
      categoryName: category.name,
      icon: category.icon,
      color: category.color,
      isDefault: true,
      isArchived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  });

  try {
    await batch.commit();
    return { id: user.uid, ...profile };
  } catch (error) {
    const retry = await getDoc(ref).catch(() => null);
    if (retry?.exists()) return { id: retry.id, ...retry.data() };
    throw error;
  }
}

export async function getUserProfile(userId) {
  const snapshot = await getDoc(userDocRef(userId));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...snapshot.data() };
}

export function listenUserProfile(userId, onData, onError) {
  return onSnapshot(
    userDocRef(userId),
    (snapshot) => onData(snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null),
    onError
  );
}

async function updateUserProfileImpl(userId, payload) {
  const data = {
    fullName: payload.fullName?.trim(),
    currency: payload.currency,
    theme: payload.theme,
    updatedAt: serverTimestamp()
  };
  Object.keys(data).forEach((key) => {
    if (data[key] === undefined) delete data[key];
  });
  await updateDoc(userDocRef(userId), data);
  clearCurrency();
  return data;
}

async function clearFinancialDataImpl(userId, onProgress) {
  let totalDeleted = 0;
  for (const name of ["recurring", "income", "wallets"]) {
    totalDeleted += await deleteCollectionDocs(collection(db, "users", userId, name));
  }
  const goalsSnapshot = await getDocs(collection(db, "users", userId, "savingsGoals"));

  for (const goal of goalsSnapshot.docs) {
    totalDeleted += await deleteCollectionDocs(collection(db, "users", userId, "savingsGoals", goal.id, "contributions"));
  }
  totalDeleted += await deleteCollectionDocs(collection(db, "users", userId, "savingsGoals"));
  totalDeleted += await deleteCollectionDocs(collection(db, "users", userId, "expenses"));
  totalDeleted += await deleteCollectionDocs(collection(db, "users", userId, "budgets"));
  onProgress?.(totalDeleted);
  return totalDeleted;
}

async function deleteAllUserDataImpl(userId) {
  let totalDeleted = await clearFinancialData(userId);
  totalDeleted += await deleteCollectionDocs(collection(db, "users", userId, "categories"));
  await deleteDoc(userDocRef(userId));
  return totalDeleted;
}

async function saveUserPreferencesImpl(userId, { currency, theme }) {
  const data = { updatedAt: serverTimestamp() };
  if (currency) data.currency = currency;
  if (theme) data.theme = theme;
  await setDoc(userDocRef(userId), data, { merge: true });
  clearCurrency();
}

export const updateUserProfile = mutation(updateUserProfileImpl);
export const clearFinancialData = mutation(clearFinancialDataImpl);
export const deleteAllUserData = mutation(deleteAllUserDataImpl);
export const saveUserPreferences = mutation(saveUserPreferencesImpl);
