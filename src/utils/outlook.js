export function spendingOutlook(rows, now = new Date()) {
  const cutoff = new Date(now.getFullYear(), now.getMonth(), 1);
  const complete = rows.filter(row => row.date < cutoff);
  const recent = complete.slice(-3);
  const latest = recent.at(-1);
  const previous = recent.at(-2);
  const change = previous?.count && latest?.count ? latest.totalPaise - previous.totalPaise : null;
  const forecast = recent.length === 3 && recent.every(row => row.count > 0)
    ? Math.round(recent.reduce((sum,row) => sum + row.totalPaise, 0) / 3) : null;
  return { complete, latest, previous, change, forecast };
}
