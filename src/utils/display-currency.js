import { CURRENCIES } from "./constants.js";

const key = "expense-tracker:display-currency";

export function rememberCurrency(user, currency) {
  try {
    sessionStorage.setItem(key, JSON.stringify({
      uid: user.uid, login: user.metadata.lastSignInTime, currency, expires: Date.now() + 300000
    }));
  } catch { /* Storage is optional. */ }
}

export function recentCurrency(user) {
  try {
    const entry = JSON.parse(sessionStorage.getItem(key));
    if (entry?.uid === user.uid && entry.login === user.metadata.lastSignInTime &&
        entry.expires > Date.now() && CURRENCIES.some(item => item.code === entry.currency)) {
      return entry.currency;
    }
  } catch { /* Use the server when storage is unavailable. */ }
  return null;
}

export function clearCurrency() {
  try { sessionStorage.removeItem(key); } catch { /* Storage is optional. */ }
}
