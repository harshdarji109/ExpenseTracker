import { collection, getDocs, writeBatch, doc } from "firebase/firestore";
import { db } from "../config/firebase.js";

export function isIndexError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.code === "failed-precondition" && message.includes("index");
}

export function friendlyFirestoreError(error) {
  if (!error) return "Something went wrong. Please try again.";
  if (isIndexError(error)) {
    return "This filter needs a Firestore index. Deploy firestore.indexes.json and try again.";
  }
  if (error.code === "permission-denied") {
    return "You do not have permission to perform this action.";
  }
  if (error.code === "unavailable" || error.code === "deadline-exceeded") {
    return "Network connection lost. Check your internet connection and try again.";
  }
  if (error.code === "not-found") return "The requested record no longer exists.";
  return error.message || "Something went wrong. Please try again.";
}

export async function deleteCollectionDocs(collectionRef, { batchSize = 400, onProgress } = {}) {
  let total = 0;
  let snapshot = await getDocs(collectionRef);
  while (!snapshot.empty) {
    const batch = writeBatch(db);
    const docs = snapshot.docs.slice(0, batchSize);
    docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    total += docs.length;
    onProgress?.(total);
    if (snapshot.size <= batchSize) break;
    snapshot = await getDocs(collectionRef);
  }
  return total;
}

export async function deleteDocRefs(docRefs, { batchSize = 400, onProgress } = {}) {
  let total = 0;
  for (let i = 0; i < docRefs.length; i += batchSize) {
    const batch = writeBatch(db);
    docRefs.slice(i, i + batchSize).forEach((ref) => batch.delete(ref));
    await batch.commit();
    total += Math.min(batchSize, docRefs.length - i);
    onProgress?.(total);
  }
  return total;
}

export function subcollectionRef(userId, collectionName) {
  return collection(db, "users", userId, collectionName);
}

export function subcollectionDoc(userId, collectionName, id) {
  return doc(db, "users", userId, collectionName, id);
}
