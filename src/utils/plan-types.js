export const types = [
  ["Music & Audio","Entertainment",/\b(spotify|apple music|youtube music|audible|gaana|jiosaavn)\b/i],
  ["Streaming & OTT","Entertainment",/\b(netflix|prime video|youtube|disney|jiohotstar|hotstar|sonyliv|zee5)\b/i],
  ["Gaming","Entertainment",/\b(xbox|playstation|game pass|ps plus|nintendo)\b/i],
  ["AI Tools","Software & Technology",/\b(chatgpt|openai|claude|gemini|perplexity|copilot)\b/i],
  ["Software & Productivity","Software & Technology",/\b(adobe|canva|microsoft 365|notion|figma)\b/i],
  ["Cloud Storage","Software & Technology",/\b(google one|icloud|dropbox|onedrive)\b/i],
  ["Education","Education",/\b(coursera|udemy|linkedin learning|duolingo)\b/i],
  ["Health & Fitness","Healthcare",/\b(gym|cult\.fit|healthifyme|strava)\b/i],
  ["Mobile & Internet","Bills and Utilities",/\b(jio|airtel|bsnl|wi-?fi)\b/i],
  ["Shopping & Memberships","Shopping",/\b(amazon prime|flipkart)\b/i],
  ["Food & Delivery","Food and Dining",/\b(swiggy|zomato)\b/i],
  ["News & Reading","Education",/\b(kindle|medium|the hindu)\b/i],
  ["Security & VPN","Software & Technology",/\b(nordvpn|vpn|norton|mcafee)\b/i],
  ["Other","Other",/$^/]
];
export const detect = title => types.find(([, , pattern]) => pattern.test(title))?.[0] || "Other";
export const planType = r => r.planCategory || detect(r.title);

export function brand(title) {
  const marks = [
    [/\bspotify\b/i,'<circle cx="16" cy="16" r="16" fill="#1ed760"/><path d="M6 11Q16 7 26 12M7 16Q16 13 24 17M9 21Q16 19 22 22" fill="none" stroke="#111" stroke-linecap="round" stroke-width="2.5"/>'],
    [/\bnetflix\b/i,'<rect width="32" height="32" rx="7" fill="#111"/><path fill="#b20710" d="M9 5h5v22H9zm9 0h5v22h-5z"/><path fill="#e50914" d="M9 5h5l9 22h-5z"/>'],
    [/\byoutube\b/i,'<rect y="5" width="32" height="22" rx="6" fill="red"/><path fill="white" d="M13 11v10l9-5z"/>'],
    [/\bmicrosoft\b/i,'<path fill="#f25022" d="M1 1h14v14H1z"/><path fill="#7fba00" d="M17 1h14v14H17z"/><path fill="#00a4ef" d="M1 17h14v14H1z"/><path fill="#ffb900" d="M17 17h14v14H17z"/>']
  ];
  const mark = marks.find(([pattern]) => pattern.test(title))?.[1];
  return mark ? '<svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" style="vertical-align:middle;margin-right:10px">'+mark+'</svg>' : "";
}

export function categoryTotals(items) {
  const totals = new Map();
  for (const r of items.filter(r => r.active)) {
    const key = planType(r);
    totals.set(key,(totals.get(key)||0)+r.amountPaise*({weekly:52,monthly:12,yearly:1}[r.frequency]));
  }
  return [...totals].sort((a,b)=>b[1]-a[1]);
}

export function setupTypes(form,item,items,categories) {
  const fields = form.elements;
  const expense = fields.categoryId;
  const label = expense.closest("label");
  label.querySelector("span").textContent = "Expense category for reports";
  label.insertAdjacentHTML("beforebegin", '<label class="form-field"><span>Subscription category</span><select name="planCategory" class="form-control"></select></label><label class="form-field" hidden><span>Custom category</span><input name="customType" maxlength="40" class="form-control" pattern=".*\\S.*"></label>');
  const picker = fields.planCategory;
  const custom = fields.customType;
  const names = new Set([...types.map(t=>t[0]),...items.map(r=>r.planCategory).filter(Boolean)]);
  for (const name of names) picker.add(new Option(name,name));
  picker.add(new Option("+ New category",""));
  picker.value = item ? planType(item) : "Other";
  let manual = Boolean(item), mapped = Boolean(item);
  function map() {
    if (mapped) return;
    const previous = items.find(r=>r.planCategory===picker.value && !types.some(t=>t[0]===picker.value));
    const target = types.find(t=>t[0]===picker.value)?.[1] || "Other";
    const match = categories.find(c=>!c.isArchived && (previous ? c.id===previous.categoryId : c.categoryName.toLowerCase()===target.toLowerCase()));
    expense.value = match?.id || (target==="Software & Technology" ? "__software" : "");
  }
  if (!categories.some(c=>!c.isArchived && c.categoryName.toLowerCase()==="software & technology"))
    expense.add(new Option("Software & Technology (create on save)","__software"));
  fields.namedItem("title").addEventListener("input",event=>{
    if (!manual) { picker.value=detect(event.target.value); map(); }
  });
  expense.addEventListener("change",()=>{mapped=true;});
  picker.onchange=()=>{
    manual=true;
    custom.closest("label").hidden=Boolean(picker.value);
    custom.required=!picker.value;
    custom.disabled=Boolean(picker.value);
    map();
  };
  map();
}
