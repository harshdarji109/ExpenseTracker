const key = "et-inr-rates-v1";
let snapshot;
let pending;

function valid(data) {
  const age = Date.now() - Date.parse(data?.date);
  return age >= -86400000 && age < 4 * 86400000 &&
    ["usd","eur","gbp","aed"].every(code => Number.isFinite(data.inr?.[code]) && data.inr[code] > 0);
}

export function rate(code) {
  if (code === "INR") return 1;
  return snapshot?.inr[code.toLowerCase()] || null;
}

export async function loadRates(code) {
  if (code === "INR") return;
  try { snapshot ??= JSON.parse(localStorage.getItem(key)); } catch {}
  if (!valid(snapshot)) snapshot = null;
  if (snapshot && Date.now() - snapshot.checked < 6 * 3600000) return;
  pending ??= (async () => {
    try {
      const response = await fetch("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/inr.json",
        {signal: AbortSignal.timeout(3000), referrerPolicy:"no-referrer", credentials:"omit"});
      if (!response.ok) return;
      const data = await response.json();
      if (!valid(data)) return;
      snapshot = { date:data.date, inr:data.inr, checked:Date.now() };
      localStorage.setItem(key, JSON.stringify(snapshot));
    } catch { /* Use a recent verified snapshot or display INR. */ }
  })().finally(() => { pending = null; });
  await pending;
}

export function rateNote(code) {
  if (code === "INR") return "";
  return rate(code) ? "Approximate values using " + snapshot.date + " rates. 1 " + code + " = INR " + (1/rate(code)).toFixed(2)
    : "Exchange rate unavailable. Amounts are shown in INR.";
}
