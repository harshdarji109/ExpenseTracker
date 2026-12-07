import { cachedRead, mutation } from "../utils/read-cache.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where
} from "firebase/firestore";
import { db } from "../config/firebase.js";

function categoriesCol(userId) {
  return collection(db, "users", userId, "categories");
}

export function categoryDocRef(userId, categoryId) {
  return doc(db, "users", userId, "categories", categoryId);
}

export function mapCategory(snapshot) {
  return {
    id: snapshot.id,
    ...snapshot.data(),
    createdAt: snapshot.data().createdAt?.toDate?.() || null,
    updatedAt: snapshot.data().updatedAt?.toDate?.() || null
  };
}

async function getCategoriesImpl(userId, { includeArchived = true } = {}) {
  const clauses = [orderBy("categoryName", "asc")];
  if (!includeArchived) clauses.unshift(where("isArchived", "==", false));
  const snapshot = await getDocs(query(categoriesCol(userId), ...clauses));
  return snapshot.docs.map(mapCategory);
}

export function listenCategories(userId, onData, onError) {
  return onSnapshot(
    query(categoriesCol(userId), orderBy("categoryName", "asc")),
    (snapshot) => onData(snapshot.docs.map(mapCategory)),
    onError
  );
}

export async function getCategory(userId, categoryId) {
  const snapshot = await getDoc(categoryDocRef(userId, categoryId));
  if (!snapshot.exists()) return null;
  return mapCategory(snapshot);
}

async function createCategoryImpl(userId, { name, icon, color }) {
  const ref = await addDoc(categoriesCol(userId), {
    categoryName: name.trim(),
    icon,
    color,
    isDefault: false,
    isArchived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return ref.id;
}

async function updateCategoryImpl(userId, categoryId, { name, icon, color }) {
  const data = { updatedAt: serverTimestamp() };
  if (name !== undefined) data.categoryName = name.trim();
  if (icon !== undefined) data.icon = icon;
  if (color !== undefined) data.color = color;
  await updateDoc(categoryDocRef(userId, categoryId), data);
}

async function setCategoryArchivedImpl(userId, categoryId, isArchived) {
  await updateDoc(categoryDocRef(userId, categoryId), {
    isArchived,
    updatedAt: serverTimestamp()
  });
}

export async function getCategoryUsageCount(userId, categoryId) {
  const snapshot = await getCountFromServer(
    query(collection(db, "users", userId, "expenses"), where("categoryId", "==", categoryId))
  );
  return snapshot.data().count;
}

async function getCategoryUsageCountsImpl(userId, categoryIds) {
  const entries = await Promise.all(
    categoryIds.map(async (categoryId) => [categoryId, await getCategoryUsageCount(userId, categoryId)])
  );
  return Object.fromEntries(entries);
}

async function deleteCategoryImpl(userId, categoryId) {
  const recurring = await getCountFromServer(query(collection(db, "users", userId, "recurring"), where("categoryId", "==", categoryId)));
  if (recurring.data().count) throw Error("schedule-in-use");
  await deleteDoc(categoryDocRef(userId, categoryId));
}

export const getCategories = cachedRead(getCategoriesImpl);
export const createCategory = mutation(createCategoryImpl);
export const updateCategory = mutation(updateCategoryImpl);
export const setCategoryArchived = mutation(setCategoryArchivedImpl);
export const getCategoryUsageCounts = cachedRead(getCategoryUsageCountsImpl);
export const deleteCategory = mutation(deleteCategoryImpl);
