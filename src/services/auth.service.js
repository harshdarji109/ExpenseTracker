import { clearCurrency, rememberCurrency } from "../utils/display-currency.js";
import {
  GoogleAuthProvider, signInWithPopup, reauthenticateWithPopup,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile
} from "firebase/auth";
import { auth } from "../config/firebase.js";
import { ensureUserSetup, deleteAllUserData } from "./user.service.js";

const AUTH_ERRORS = {
  "auth/popup-blocked": "Allow pop-ups for this site and try again.",
  "auth/popup-closed-by-user": "Google sign-in cancelled. Try again when ready.",
  "auth/unauthorized-domain": "This domain needs to be authorized in Firebase Authentication.",
  "auth/operation-not-allowed": "Google sign-in needs to be enabled in Firebase Authentication.",
  "auth/email-already-in-use": "An account with this email already exists. Try signing in instead.",
  "auth/invalid-email": "That email address is not valid.",
  "auth/weak-password": "Your password is too weak. Use at least 8 characters with letters and numbers.",
  "auth/user-not-found": "No account was found with this email address.",
  "auth/wrong-password": "Incorrect email or password.",
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/invalid-login-credentials": "Incorrect email or password.",
  "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "auth/user-disabled": "This account has been disabled. Contact support for help.",
  "auth/requires-recent-login": "Please sign in again before making this security change.",
  "auth/email-not-verified": "Please verify your email address before continuing.",
  "auth/missing-password": "Please enter your password.",
  "auth/operation-not-allowed": "Email/password sign-in is not enabled for this project."
};

export function authErrorMessage(error) {
  if (!error) return "Something went wrong. Please try again.";
  return AUTH_ERRORS[error.code] || error.message || "Something went wrong. Please try again.";
}

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export function getCurrentUser() {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve, reject) => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        unsubscribe();
        resolve(user);
      },
      (error) => {
        unsubscribe();
        reject(error);
      }
    );
  });
}

export async function registerUser({ fullName, email, password }) {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const user = credential.user;
  await updateProfile(user, { displayName: fullName.trim() });
  const profile = await ensureUserSetup(user, { fullName: fullName.trim() });
  rememberCurrency(user, profile.currency);
  await sendEmailVerification(user).catch((error) => {
    console.warn("Verification email could not be sent right now.", error);
  });
  return user;
}

export function googleOnly(user) {
  return user.providerData.some(p => p.providerId === "google.com") &&
    !user.providerData.some(p => p.providerId === "password");
}

export async function loginWithGoogle(remember) {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  // The protected page initializes the profile and categories on first visit.
  return (await signInWithPopup(auth, provider)).user;
}

export async function loginUser({ email, password, remember = true }) {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  await ensureUserSetup(credential.user).then(profile => rememberCurrency(credential.user, profile.currency)).catch((error) => {
    console.warn("Profile setup will be retried on the next page load.", error);
  });
  return credential.user;
}

export async function logoutUser() {
  await signOut(auth);
  clearCurrency();
}

export async function sendResetEmail(email) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail() {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in to verify your email.");
  if (user.emailVerified) return true;
  await sendEmailVerification(user);
  return true;
}

export async function refreshAuthUser() {
  const user = auth.currentUser;
  if (!user) return null;
  await reload(user);
  return auth.currentUser;
}

async function reauthenticate(password) {
  const user = auth.currentUser;
  if (!user?.email) throw new Error("You must be signed in.");
  if (googleOnly(user)) {
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
    return user;
  }
  const credential = EmailAuthProvider.credential(user.email, password);
  await reauthenticateWithCredential(user, credential);
  return user;
}

export async function changePassword(currentPassword, newPassword) {
  await reauthenticate(currentPassword);
  await updatePassword(auth.currentUser, newPassword);
}

export async function updateDisplayName(fullName) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in.");
  await updateProfile(user, { displayName: fullName.trim() });
}

export async function deleteUserAccount(password) {
  const user = await reauthenticate(password);
  await deleteAllUserData(user.uid);
  await deleteUser(user);
  clearCurrency();
}

export function getRedirectTarget(search = window.location.search) {
  // URLSearchParams already decodes the outer query parameter.
  const next = new URLSearchParams(search).get("next");
  const pages = /^(dashboard|money|subscriptions|expenses|expense-form|categories|budgets|savings|reports|profile|settings)\.html(?:\?.*)?$/;
  return next && pages.test(next) ? next : "dashboard.html";
}
