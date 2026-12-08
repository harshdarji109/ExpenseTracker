import { advanceDue } from "./ledger.js";
import { formatDate, parseDateInput } from "./date.js";

export function renewalWindow(items, today, limit) {
  const entries = [];
  let total = 0;
  items.forEach((plan,index) => {
    if ((!plan.active && !plan.trial) || plan.cancelledOn) return;
    let date = plan.nextDate;
    while (date) {
      const days = (Date.parse(date)-Date.parse(today))/86400000;
      if (!Number.isFinite(days) || days > limit || !parseDateInput(date)) break;
      if (days >= 0) {
        entries.push({plan,index,date,days});
        if (!plan.trial) total += plan.amountPaise;
      }
      if (plan.trial) break;
      date = advanceDue(date,plan.frequency,plan.anchor);
    }
  });
  return {entries:entries.sort((a,b)=>a.days-b.days),total};
}

function renderRenewals(panel,items,today,money,esc,range) {
  const select = panel.querySelector(".renewal-range");
  const list = panel.querySelector(".renewal-list");
  select.value = range;
  function draw() {
    const {entries,total} = renewalWindow(items,today,Number(select.value));
    list.innerHTML = entries.map(({plan,index,date,days})=>{
      const countdown = days === 0 ? "Today" : days === 1 ? "Tomorrow" : "In " + days + " days";
      const mark = brand(plan.title) || '<span class="plan-letter" aria-hidden="true">'+esc(plan.title.slice(0,1).toUpperCase())+'</span>';
      return '<button type="button" class="renewal-row" data-plan="'+index+'">' +
        '<span class="plan-name">'+mark+'<strong>'+esc(plan.title)+'</strong></span>'+
        '<time datetime="'+date+'">'+formatDate(parseDateInput(date),{day:"numeric"})+'</time>'+
        '<span class="plan-state" data-state="'+(days<=1?"Cancelled":days<=7?"Paused":"Active")+'">'+countdown+'</span>'+
        '<strong class="renewal-price">'+(plan.trial?"Trial ends":money(plan.amountPaise))+'</strong></button>';
    }).join("") || '<p class="card-subtitle">No renewals or trial deadlines in this period.</p>';
    panel.querySelector(".renewal-total").textContent = money(total);
  }
  select.onchange = draw;
  list.onclick = event => {
    const row = event.target.closest("button[data-plan]");
    if (!row) return;
    const details = panel.closest("main").querySelector('#ledgerRows article[data-index="'+row.dataset.plan+'"] .plan-info');
    if (!details) return;
    details.open = true;
    details.querySelector("summary").focus({preventScroll:true});
    details.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  };
  draw();
}
import { categoryTotals, brand } from "./plan-types.js";
export function subscriptionSummary(items, today) {
  const active = items.filter(r => r.active);
  const annual = active.reduce((sum,r) => sum + r.amountPaise * ({weekly:52,monthly:12,yearly:1}[r.frequency]),0);
  const upcoming = items.filter(r => r.active || r.trial).map(r => ({
    ...r, days: Math.round((Date.parse(r.nextDate)-Date.parse(today))/86400000)
  })).sort((a,b) => a.days-b.days);
  return { annual, monthly:Math.round(annual/12), active:active.length,
    upcoming:upcoming.filter(r => r.days <= 30),
    reminders:upcoming.filter(r => r.reminderDays >= 0 && r.days <= r.reminderDays) };
}

export function reminderText(r) {
  const event = r.trial ? "trial" : "payment";
  return r.title + " " + event + (r.days < 0 ? " needs review" : r.days === 0 ? " due today" :
    r.days === 1 ? " due tomorrow" : " due in " + r.days + " days");
}
export function renderSubscriptions(panel, items, today, money, esc) {
  const range = panel.querySelector(".renewal-range")?.value || "30";
  const info = subscriptionSummary(items, today);
  const metrics = [["Active plans",info.active],["Monthly average",money(info.monthly)],["Annual estimate",money(info.annual)],["Cancelled",items.filter(r=>r.cancelledOn).length]];
  panel.innerHTML = '<div class="plan-metrics">' + metrics.map(([key,value]) =>
    '<div class="summary-item"><div class="summary-item-text"><span class="summary-item-label">'+key+'</span><strong class="summary-item-value">'+value+'</strong></div></div>').join("") +
    '</div><p class="card-subtitle">Estimates use 52 weekly or 12 monthly payments per year. Paused plans and trials are excluded.</p>' +
    '<section class="card plan-next renewals"><header><h2 class="card-title">Upcoming renewals</h2>'+
    '<select class="form-control renewal-range" aria-label="Upcoming renewal period">'+
    [7,15,30,90].map(n=>'<option value="'+n+'">Next '+n+' days</option>').join("")+'</select></header>'+
    '<div class="renewal-list"></div><footer>Total upcoming <strong class="renewal-total" aria-live="polite"></strong></footer></section>';
  renderRenewals(panel,items,today,money,esc,range);
  if (info.annual) {
    const bars = categoryTotals(items).map(([name,total]) =>
      '<div class="plan-bar"><span>'+esc(name)+'</span><strong>'+money(Math.round(total/12))+'</strong>' +
      '<progress aria-label="'+esc(name)+'" max="'+info.annual+'" value="'+total+'"></progress></div>').join("");
    panel.insertAdjacentHTML("beforeend",'<section class="card plan-next"><h2 class="card-title">Monthly cost by category</h2><p class="card-subtitle">Estimated share of active subscriptions</p>'+bars+'</section>');
  }
}
