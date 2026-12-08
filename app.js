'use strict';
const KEY = 'shopdata.v1';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '$' + (Number(n) || 0).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const nice = d => d ? new Date(d + 'T12:00').toLocaleDateString('en-US') : '';

// Starter prices are examples; edit them under "Price list".
const starter = [
  ['Labor','Labor (per hour)',120],['Labor','Diagnostic check',95],
  ['Service','Oil change - synthetic',79.99],['Service','Oil change - conventional',49.99],['Service','Tire rotation',29.99],['Service','Wheel alignment',99],['Service','Air conditioning recharge',149],['Service','Coolant flush',119],['Service','Brake fluid flush',99],
  ['Part','Brake pads - front',65],['Part','Brake pads - rear',60],['Part','Brake rotor (each)',70],['Part','Battery',165],['Part','Alternator',220],['Part','Starter',190],['Part','Spark plug (each)',9],['Part','Engine air filter',22],['Part','Cabin air filter',24],['Part','Wiper blades (pair)',32],['Part','Serpentine belt',45]
].map(([cat, name, price]) => ({id: uid(), cat, name, price}));

const OLD_TERMS = 'I authorize the repairs listed above. Estimate is valid for 30 days. Additional work will not be done without my approval.';
const TERMS = [
  'AUTHORIZATION. I authorize the work listed on this estimate and the parts needed for it, and permit the shop to road test and inspect my vehicle for that work. I confirm I own the vehicle or may authorize repairs on it.',
  'PRICE AND CHANGES. No work will be done or charged beyond what I authorized. If more work or cost is needed, the shop will first give me the added parts, labor and new total and get my approval. This estimate is valid for 30 days.',
  'TEARDOWN AND DIAGNOSIS. If parts must be taken apart to find the problem, I will get a separate teardown estimate first, including the cost to reassemble if I decline the repair.',
  'PARTS. Parts are new unless marked used, rebuilt or reconditioned. Replaced parts are returned only if I ask when I authorize the work, except parts that must be sent back for warranty or exchange.',
  'SUBLET WORK. Work sent to another business will be listed, and done only with my consent.',
  'LIMITED WARRANTY. Parts and labor supplied by the shop are warranted for 12 months or 12,000 miles, whichever comes first, from the invoice date. The shop will repair or replace the defective work at its shop at no charge. Not covered: parts I supply (including their failure and damage caused by them), normal wear, accident, abuse, neglect, racing, later work by others, and problems unrelated to the work performed. Contact the shop and give it a chance to inspect before having warranty work done elsewhere.',
  'EXISTING CONDITIONS. Older, worn or corroded parts can fail during normal repair work. The shop is not responsible for problems that existed before the work or are unrelated to it. I should remove valuables; the shop is not responsible for loss of personal items unless caused by its negligence.',
  'PAYMENT AND PICKUP. Payment is due when the work is complete, before the vehicle is released. The shop keeps any lien rights allowed by California law, including Civil Code section 3068. A storage fee applies only if its amount is written on the estimate I authorize.',
  'YOUR RIGHTS. Nothing here limits any right you have under law, or the responsibility of the shop for its own negligence, willful acts or violations of law. Automotive repair dealers in California are regulated by the Bureau of Automotive Repair, www.bar.ca.gov, (800) 952-5210.'
].join('\n\n');
// Compton rate from October 1, 2026 (CDTFA). Parts are taxed; repair labor is not.
const TAX_RATE = 11.25;

// Engine and transmission items, added later. Prices are examples.
const more = [
  ['Service','Engine rebuild - 4 cylinder (labor)',1800],['Service','Engine rebuild - V6 (labor)',2400],['Service','Engine rebuild - V8 (labor)',2800],
  ['Service','Engine removal and installation',1200],['Service','Head gasket replacement (labor)',1100],['Service','Timing chain or belt replacement (labor)',550],['Service','Cylinder head machine work (sublet)',350],
  ['Part','Engine gasket set',250],['Part','Piston ring set',120],['Part','Engine bearing set',140],['Part','Timing chain or belt kit',180],['Part','Water pump',95],['Part','Oil pump',110],['Part','Used engine',1500],['Part','Rebuilt engine',3200],
  ['Service','Transmission diagnosis',150],['Service','Transmission fluid and filter service',189],['Service','Transmission removal and installation',900],['Service','Transmission rebuild - automatic (labor)',1600],['Service','Transmission rebuild - manual (labor)',1100],['Service','Clutch replacement (labor)',650],
  ['Part','Transmission rebuild kit',350],['Part','Torque converter',280],['Part','Shift solenoid',85],['Part','Clutch kit',320],['Part','Transmission fluid (per quart)',14],['Part','Used transmission',1200],['Part','Rebuilt transmission',2400]
].map(([cat, name, price]) => ({id: uid(), cat, name, price}));
const conditionOf = name => /^(Used|Rebuilt) /.exec(name)?.[1] || 'New';

const SHOP = 'Hub City Performance';
// Price list folders, in the order shown. Items saved without one are sorted by name.
const FOLDERS = ['Maintenance','Brakes','Engine','Transmission & Clutch','Battery & Electrical','Air Conditioning','Tires & Alignment','Labor & Diagnosis','Other'];
const RULES = [[/transmission|clutch|torque|shift solenoid/i, 3],[/engine|head gasket|timing|cylinder head|piston|water pump|oil pump/i, 2],[/brake/i, 1],[/air conditioning|a\/c/i, 5],
  [/battery|starter|alternator/i, 4],[/tire|alignment/i, 6],[/^labor|diagnos/i, 7],[/oil change|filter|wiper|spark|belt|coolant/i, 0]];
const folderOf = p => FOLDERS.includes(p.folder) ? p.folder : FOLDERS[(RULES.find(([re]) => re.test(p.name)) || [0, 8])[1]];
const inOrder = (a, b) => a.name.localeCompare(b.name);

const blank = () => ({
  settings: {shop: SHOP, phone: '', email: '', address: '', ard: '', epa: '', taxRate: TAX_RATE, taxLabor: false, nextOrder: 1001, nextInvoice: 1001,
    terms: TERMS, version: 2, engineItems: true},
  catalog: [...starter, ...more], jobs: []
});

let db = blank();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.jobs) db = s; } catch (e) {}
// Update records saved by the first version without overwriting anything the shop typed.
if (db.settings.version !== 2) {
  const st = db.settings;
  if (st.terms === OLD_TERMS) st.terms = TERMS;
  if (!st.taxRate) st.taxRate = TAX_RATE;
  st.version = 2;
}
if (!db.settings.engineItems) {
  db.catalog.push(...more.filter(m => !db.catalog.some(p => p.name === m.name)));
  db.settings.engineItems = true;
}
if (['My Shop', 'Hubcity Starter & Generator'].includes(db.settings.shop)) db.settings.shop = SHOP;
// Clearer filter names, also for price lists saved earlier (only if the shop never renamed them)
db.catalog.forEach(i => {
  if (i.name === 'Air filter') i.name = 'Engine air filter';
  if (i.name === 'Cabin filter') i.name = 'Cabin air filter';
});
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { ask('Could not save! Storage is full or blocked. Download a backup from Settings now.', 'OK'); }
}

function totals(j) {
  const sum = list => round(list.reduce((a, l) => a + round(l.qty * l.price), 0));
  const sub = sum(j.lines);
  const discount = Math.min(Number(j.discount) || 0, sub);
  const taxable = sum(j.lines.filter(l => j.taxLabor || l.cat === 'Part'));
  const tax = sub ? round(taxable * (1 - discount / sub) * j.taxRate / 100) : 0;
  const total = round(sub - discount + tax);
  const paid = round((j.payments || []).reduce((a, p) => a + p.amount, 0));
  return {sub, discount, tax, total, paid, due: round(total - paid)};
}
const status = j => j.request && !j.lines.length && !j.sent && !j.invoiceNo ? 'Request' : j.invoiceNo ? (totals(j).due <= 0 ? 'Paid' : 'Invoiced') : j.signature ? 'Approved' : j.sent ? 'Sent' : 'Draft';
const badge = j => `<span class="badge ${status(j)}">${status(j)}</span>`;
const car = j => [j.year, j.make, j.model].filter(Boolean).join(' ');

function newJob(data = {}) {
  const j = {id: uid(), orderNo: 'SO-' + db.settings.nextOrder++, date: today(), name: '', phone: '', email: '', address: '',
    year: '', make: '', model: '', vin: '', engine: '', plate: '', mileage: '', concern: '', notes: '', lines: [], discount: 0,
    taxRate: db.settings.taxRate, taxLabor: db.settings.taxLabor, payments: [], ...data};
  db.jobs.unshift(j); save();
  return j;
}

/* ---------- modal ---------- */
function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="card">${html}</div>`; m.hidden = false; return m; }
const close = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };
function ask(text, yes = 'Yes', onYes) {
  const m = modal(`<p>${esc(text)}</p><div class="bar">${onYes ? '<button data-no>Cancel</button>' : ''}<button class="primary" data-yes>${esc(yes)}</button></div>`);
  $('[data-yes]', m).onclick = () => { close(); onYes && onYes(); };
  const no = $('[data-no]', m); if (no) no.onclick = close;
}

/* ---------- shared form fields ---------- */
const field = (j, k, label, type = 'text', extra = '') =>
  `<label>${label}<input name="${k}" type="${type}" value="${esc(j[k])}" ${extra}></label>`;
const customerFields = j =>
  field(j,'name','Customer name','text','autocapitalize="words"') + field(j,'phone','Phone','tel') + field(j,'email','Email','email') + field(j,'address','Address') +
  field(j,'year','Year','text','inputmode="numeric"') + field(j,'make','Make','text','autocapitalize="words"') + field(j,'model','Model') +
  `<div class="wide vinrow">${field(j,'vin','VIN (17 characters)','text','autocapitalize="characters" autocorrect="off" spellcheck="false"')}<label class="btn primary">Scan sticker<input type="file" accept="image/*" capture="environment" data-scan hidden></label><button type="button" data-vin>Look up VIN</button><small class="mute" data-vinmsg>Tip: tap the VIN box, then choose Scan Text (or AutoFill &gt; Scan Text) to read it with the camera.</small></div>` +
  field(j,'engine','Engine') + field(j,'plate','License plate','text','autocapitalize="characters"') + field(j,'mileage','Mileage','text','inputmode="numeric"') +
  `<label class="wide">What's wrong / work requested<textarea name="concern">${esc(j.concern)}</textarea></label>`;

/* ---------- VIN ---------- */
// Barcodes sometimes add a leading "I"; a real VIN never contains I, O or Q.
function cleanVin(raw) {
  let v = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (v.length === 18 && v[0] === 'I') v = v.slice(1);
  return v.replace(/[OQ]/g, '0').replace(/I/g, '1');
}
// Position 9 is a check digit on North American vehicles; it catches misread characters.
function vinChecks(v) {
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ', values = '12345678123457923456789';
  const val = c => letters.includes(c) ? +values[letters.indexOf(c)] : +c;
  const weights = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
  const r = [...v].reduce((a, c, i) => a + val(c) * weights[i], 0) % 11;
  return v[8] === (r === 10 ? 'X' : String(r));
}
async function lookupVin(form) {
  const box = form.elements.vin, msg = $('[data-vinmsg]', form);
  const vin = cleanVin(box.value);
  const put = (name, value) => {
    const el = form.elements[name];
    if (value) { el.value = value; el.dispatchEvent(new Event('input', {bubbles: true})); }
  };
  if (vin.length !== 17) return msg.textContent = `A VIN has 17 characters; this one has ${vin.length}.`;
  put('vin', vin);
  const warn = vinChecks(vin) ? '' : ' Check the VIN against the car: it may have a wrong character.';
  msg.textContent = 'Looking up…';
  try {
    const res = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
    const d = (await res.json()).Results[0];
    if (box.value !== vin) return;
    if (!d.Make) return msg.textContent = 'No vehicle found for this VIN.' + warn;
    const make = d.Make.length > 3 ? d.Make[0] + d.Make.slice(1).toLowerCase() : d.Make;
    put('year', d.ModelYear); put('make', make); put('model', [d.Model, d.Trim].filter(Boolean).join(' '));
    put('engine', [d.DisplacementL && Number(d.DisplacementL).toFixed(1) + 'L', d.EngineCylinders && d.EngineCylinders + ' cyl', d.FuelTypePrimary].filter(Boolean).join(' '));
    msg.textContent = `Found: ${d.ModelYear} ${make} ${d.Model}.` + warn;
  } catch (e) {
    msg.textContent = 'Could not look it up. Check the internet connection and try again.' + warn;
  }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-vin]'); if (b) lookupVin(b.form); });

// Door-sticker barcode: try the whole photo and the middle of it, at a few sizes and both directions.
function readBarcode(img) {
  const Z = window.ZXing, F = Z.BarcodeFormat;
  const hints = new Map([[Z.DecodeHintType.TRY_HARDER, true], [Z.DecodeHintType.POSSIBLE_FORMATS, [F.CODE_39, F.CODE_128, F.DATA_MATRIX, F.QR_CODE, F.PDF_417]]]);
  const reader = new Z.MultiFormatReader(), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', {willReadFrequently: true});
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  for (const turn of [false, true]) for (const crop of [1, 0.6, 0.35]) for (const size of [1600, 1000, 2400]) {
    const sw = w * crop, sh = h * crop, k = Math.min(1, size / Math.max(sw, sh)), dw = Math.round(sw * k), dh = Math.round(sh * k);
    canvas.width = turn ? dh : dw; canvas.height = turn ? dw : dh;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2); if (turn) ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, (w - sw) / 2, (h - sh) / 2, sw, sh, -dw / 2, -dh / 2, dw, dh);
    try {
      const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
      const vin = cleanVin(reader.decode(bitmap, hints).getText());
      if (vin.length === 17) return vin;
    } catch (e) { /* nothing readable at this size */ }
  }
  return null;
}
async function scanSticker(input) {
  const form = input.form, file = input.files[0], msg = $('[data-vinmsg]', form);
  if (!file) return;
  msg.textContent = 'Reading the barcode…';
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url; await img.decode();
    await new Promise(r => setTimeout(r, 50));
    const vin = readBarcode(img);
    if (!vin) return msg.textContent = 'Could not read a VIN barcode. Get closer, hold steady, avoid glare, or use Scan Text in the VIN box.';
    form.elements.vin.value = vin;
    form.elements.vin.dispatchEvent(new Event('input', {bubbles: true}));
    await lookupVin(form);
  } catch (e) {
    msg.textContent = 'Could not open that photo. Try again.';
  } finally { URL.revokeObjectURL(url); input.value = ''; }
}
document.addEventListener('change', e => { if (e.target.matches('[data-scan]')) scanSticker(e.target); });

/* ---------- screens ---------- */
const view = {};
// Word matching only, not a diagnosis: [words, price list items to offer, needs a look first]
const TOPICS = [
  [/oil change/i, ['Oil change - synthetic','Oil change - conventional'], false],
  [/brake|squeak|grind/i, ['Diagnostic check','Brake pads - front','Brake pads - rear','Brake rotor (each)'], true],
  [/tire|alignment|pulls/i, ['Tire rotation','Wheel alignment'], false],
  [/battery|won.?t start|no start|crank|click/i, ['Diagnostic check','Battery','Starter','Alternator'], true],
  [/check engine|light (is )?on/i, ['Diagnostic check'], true],
  [/overheat|coolant|running hot/i, ['Diagnostic check','Coolant flush','Water pump'], true],
  [/transmission|shifting|gear|clutch|slipping/i, ['Transmission diagnosis','Transmission fluid and filter service'], true],
  [/air condition|\ba\/?c\b|not (blowing )?cold/i, ['Diagnostic check','Air conditioning recharge'], true],
  [/noise|knock|rattl|shak|vibrat/i, ['Diagnostic check'], true]
];

// Extras that often go with a job on the estimate: [words in an item, price list items to offer]
const ADDONS = [
  [/oil change/i, ['Engine air filter','Cabin air filter','Wiper blades (pair)','Tire rotation']],
  [/brake pads/i, ['Brake rotor (each)','Brake fluid flush']],
  [/tire rotation/i, ['Wheel alignment']],
  [/timing/i, ['Water pump']],
  [/alternator|coolant flush|water pump/i, ['Serpentine belt']],
  [/spark plug/i, ['Engine air filter']]
];
function addonIdeas(j) {
  const names = ADDONS.filter(([re]) => j.lines.some(l => re.test(l.name))).flatMap(a => a[1]);
  return [...new Set(names)].filter(n => !j.lines.some(l => l.name === n)).map(n => db.catalog.find(p => p.name === n)).filter(Boolean);
}
const offered = j => (j.addons || []).filter(a => !j.lines.some(l => l.name === a.name));

function replyBox(j, kind) {
  const shop = db.settings.shop, first = j.name.trim().split(' ')[0] || 'there', vehicle = car(j) || 'vehicle';
  const text = kind === 'bring'
    ? `Hi ${first}, this is ${shop}. We got your request about your ${vehicle}. We need to see the car before we can give a price. When can you bring it in?`
    : `Hi ${first}, this is ${shop}. Thank you for your request about your ${vehicle}. We are not able to help with this one.`;
  const m = modal(`<h2>Reply to ${esc(j.name || 'customer')}</h2><textarea style="min-height:130px">${esc(text)}</textarea>
    <p class="mute">This opens your own Messages or Mail. Nothing is sent until you tap Send there.</p>
    <div class="bar"><button data-no>Cancel</button><button data-by="email">Email</button><button class="primary" data-by="text">Text message</button></div>`);
  $('[data-no]', m).onclick = close;
  $$('[data-by]', m).forEach(b => b.onclick = () => {
    const body = encodeURIComponent($('textarea', m).value), phone = j.phone.replace(/[^0-9+]/g, ''), byText = b.dataset.by === 'text';
    if (byText ? !phone : !j.email) return $('h2', m).textContent = byText ? 'No phone number on this job' : 'No email on this job';
    j.replied = (kind === 'bring' ? 'Asked to bring the car in' : 'Replied: cannot help') + ' on ' + nice(today());
    save(); close(); route();
    location.href = byText ? `sms:${phone}?&body=${body}` : `mailto:${encodeURIComponent(j.email).replace('%40', '@')}?subject=${encodeURIComponent('Your request - ' + shop)}&body=${body}`;
  });
}
const openFolders = new Set();
const CONDITIONS = ['New','Used','Rebuilt','Reconditioned'];
let filter = 'All', search = '';

view.home = main => {
  const sumDue = db.jobs.filter(j => j.invoiceNo).reduce((a, j) => a + Math.max(totals(j).due, 0), 0);
  const month = today().slice(0, 7);
  const collected = db.jobs.flatMap(j => j.payments || []).filter(p => p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0);
  main.innerHTML = `<div class="bar"><h1>Jobs</h1><button class="primary" id="new">+ New estimate</button></div>
  <div class="stats">
    <div class="stat"><b>${db.jobs.filter(j => ['Request','Draft','Sent'].includes(status(j))).length}</b><span>Open estimates</span></div>
    <div class="stat"><b>${db.jobs.filter(j => status(j) === 'Approved').length}</b><span>Approved, not invoiced</span></div>
    <div class="stat"><b>${money(sumDue)}</b><span>Customers owe you</span></div>
    <div class="stat"><b>${money(collected)}</b><span>Collected this month</span></div>
  </div>
  <div class="chips">${['All','Request','Draft','Sent','Approved','Invoiced','Paid'].map(f => `<button class="${f === filter ? 'on' : ''}">${f}</button>`).join('')}</div>
  <input id="search" type="search" placeholder="Search name, order #, car, plate, VIN" value="${esc(search)}">
  <div class="card" style="margin-top:10px" id="list"></div>`;
  const list = () => {
    const q = search.toLowerCase();
    const rows = db.jobs.filter(j => (filter === 'All' || status(j) === filter) &&
      [j.name, j.orderNo, j.invoiceNo, car(j), j.plate, j.vin, j.phone].join(' ').toLowerCase().includes(q));
    $('#list').innerHTML = rows.length ? `<table><tr><th>Order #</th><th>Customer</th><th>Vehicle</th><th>Date</th><th></th><th class="num">Total</th></tr>${rows.map(j =>
      `<tr class="tap" data-id="${j.id}"><td>${esc(j.orderNo)}${j.invoiceNo ? `<br><small class="mute">${esc(j.invoiceNo)}</small>` : ''}</td><td>${esc(j.name) || '<span class="mute">No name</span>'}</td><td>${esc(car(j))}</td><td>${nice(j.date)}</td><td>${badge(j)}</td><td class="num">${money(totals(j).total)}</td></tr>`).join('')}</table>`
      : '<p class="mute">No jobs here yet.</p>';
    $$('#list tr.tap').forEach(r => r.onclick = () => location.hash = 'job/' + r.dataset.id);
  };
  list();
  $('#new').onclick = () => location.hash = 'job/' + newJob().id;
  $('#search').oninput = e => { search = e.target.value; list(); };
  $$('.chips button').forEach(b => b.onclick = () => { filter = b.textContent; view.home(main); });
};

view.intake = main => {
  main.innerHTML = `<div class="bar"><a class="btn" href="#home">← Back</a></div><div class="card"><img class="welcome" src="logo.png" alt=""><h1>Welcome to ${esc(db.settings.shop)}</h1>
  <p class="mute">Please tell us about you and your vehicle, then hand the iPad back.</p>
  <form class="grid">${customerFields({})}<div class="wide"><button class="primary" style="width:100%">Submit</button></div></form></div>`;
  $('form').onsubmit = e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (!data.name.trim() || !data.phone.trim()) return ask('Please enter your name and phone number.', 'OK');
    const j = newJob(data);
    main.innerHTML = `<div class="card"><h1>Thank you!</h1><p>Please hand the iPad back to the shop.</p><a class="btn" href="#job/${j.id}">Shop: open estimate</a></div>`;
  };
};

view.job = (main, id) => {
  const j = db.jobs.find(x => x.id === id);
  if (!j) return location.hash = 'home';
  let folder = '', q = '';
  const locked = !!(j.signature || j.invoiceNo);
  const dis = locked ? 'disabled' : '';
  main.innerHTML = `<div class="bar"><h1>${esc(j.orderNo)} ${badge(j)}</h1>
    <button id="del" class="danger">Delete</button>
    <a class="btn primary" href="#doc/${j.id}">Review, send &amp; sign →</a></div>
  ${locked ? `<div class="card">This job is locked because it was ${j.invoiceNo ? 'invoiced' : 'signed'}. ${j.invoiceNo ? '' : '<button id="unlock">Make changes (removes signature)</button>'}</div>` : ''}
  <details class="card" ${j.name && j.lines.length ? '' : 'open'}><summary><b>Customer &amp; vehicle</b> <span class="mute" id="who"></span></summary>
    <form id="cust" class="grid" style="margin-top:10px"><fieldset ${dis} style="display:contents">${field(j,'date','Date','date')}${customerFields(j)}
    <label class="wide">Notes shown to customer<textarea name="notes">${esc(j.notes)}</textarea></label></fieldset></form></details>
  <div id="help"></div>
  <div class="split">
    ${locked ? '' : `<div class="card"><h2>Tap to add</h2>
      <input id="psearch" type="search" placeholder="Search parts and services">
      <div id="crumb" style="margin:10px 0"></div>
      <div class="products" id="products"></div>
      <button id="custom" style="width:100%;margin-top:8px">+ Custom item</button></div>`}
    <div class="card" ${locked ? 'style="grid-column:1/-1"' : ''}><h2>Estimate</h2><div id="lines"></div>
      <div class="grid"><label>Discount ($)<input id="discount" type="number" inputmode="decimal" min="0" step="0.01" value="${j.discount || ''}" ${dis}></label>
      <label>Tax rate (%)<input id="taxRate" type="number" inputmode="decimal" min="0" step="0.001" value="${j.taxRate}" ${dis}></label></div>
      <div class="totals" id="totals"></div><div id="addons"></div></div>
  </div>`;

  const who = () => $('#who').textContent = [j.name, car(j)].filter(Boolean).join(' · ');
  const drawTotals = () => {
    const t = totals(j);
    $('#totals').innerHTML = `<div><span>Subtotal</span><span>${money(t.sub)}</span></div>${t.discount ? `<div><span>Discount</span><span>-${money(t.discount)}</span></div>` : ''}<div><span>Tax</span><span>${money(t.tax)}</span></div><div class="grand"><span>Total</span><span>${money(t.total)}</span></div>`;
  };
  const drawLines = () => {
    $('#lines').innerHTML = j.lines.length ? `<table class="lines"><tr><th>Item</th><th>Qty</th><th>Price</th><th class="num">Amount</th><th></th></tr>${j.lines.map((l, i) =>
      `<tr data-i="${i}"><td><input data-k="name" value="${esc(l.name)}" ${dis}>${l.cat === 'Part' ? `<select data-k="cond" aria-label="Part condition" ${dis}>${CONDITIONS.map(c => `<option ${c === (l.cond || 'New') ? 'selected' : ''}>${c}</option>`).join('')}</select>` : ''}</td><td><input class="q" data-k="qty" type="number" inputmode="decimal" min="0" step="any" value="${l.qty}" ${dis}></td><td><input class="p" data-k="price" type="number" inputmode="decimal" min="0" step="0.01" value="${l.price}" ${dis}></td><td class="num amt">${money(l.qty * l.price)}</td><td>${locked ? '' : '<button class="danger" aria-label="Remove item">✕</button>'}</td></tr>`).join('')}</table>`
      : '<p class="mute">Tap a product to add it.</p>';
    $$('#lines tr[data-i]').forEach(tr => {
      const l = j.lines[tr.dataset.i];
      $$('input', tr).forEach(inp => inp.oninput = () => {
        l[inp.dataset.k] = inp.dataset.k === 'name' ? inp.value : Math.max(Number(inp.value) || 0, 0);
        $('.amt', tr).textContent = money(l.qty * l.price); save(); drawTotals();
      });
      const cond = $('select', tr);
      if (cond) cond.onchange = () => { l.cond = cond.value; save(); };
      const x = $('button', tr);
      if (x) x.onclick = () => { j.lines.splice(tr.dataset.i, 1); save(); drawLines(); };
    });
    drawTotals(); drawAddons();
  };
  const drawProducts = () => {
    if (locked) return;
    $('#crumb').innerHTML = q ? '<b>Search results</b>' : folder ? `<button id="up">← Folders</button> <b>${esc(folder)}</b>` : '<b>Choose a folder</b>';
    if ($('#up')) $('#up').onclick = () => { folder = ''; drawProducts(); };
    if (!folder && !q) {
      $('#products').innerHTML = FOLDERS.map((f, i) => [f, i, db.catalog.filter(p => folderOf(p) === f).length]).filter(x => x[2])
        .map(([f, i, n]) => `<button class="folder" data-f="${i}">📁 ${esc(f)}<small>${n} item${n > 1 ? 's' : ''}</small></button>`).join('');
      $$('#products [data-f]').forEach(b => b.onclick = () => { folder = FOLDERS[b.dataset.f]; drawProducts(); });
      return;
    }
    const items = db.catalog.filter(p => q ? p.name.toLowerCase().includes(q) : folderOf(p) === folder).sort(inOrder);
    $('#products').innerHTML = items.map(p => `<button data-id="${p.id}">${esc(p.name)}<small>${money(p.price)} · ${p.cat}</small></button>`).join('') || '<p class="mute">Nothing found.</p>';
    $$('#products button[data-id]').forEach(b => b.onclick = () => addItem(db.catalog.find(x => x.id === b.dataset.id)));
  };
  const addItem = p => {
      const have = j.lines.find(l => l.pid === p.id);
      if (have) have.qty++; else j.lines.push({pid: p.id, cat: p.cat, name: p.name, price: p.price, qty: 1, cond: conditionOf(p.name)});
      save(); drawLines();
  };
  const drawAddons = () => {
    const ideas = locked ? [] : addonIdeas(j), on = new Set(offered(j).map(a => a.name));
    offered(j).forEach(a => { if (!locked && !ideas.some(p => p.name === a.name)) ideas.push({...a, id: a.pid}); });
    $('#addons').innerHTML = ideas.length ? `<p style="margin-bottom:6px"><b>Offer as optional add-ons</b> <small class="mute">The customer chooses. Not in the total unless they do.</small></p>
      <div class="chips">${ideas.map(p => `<button class="${on.has(p.name) ? 'on' : ''}" data-offer="${esc(p.name)}">${on.has(p.name) ? '✓' : '+'} ${esc(p.name)} ${money(p.price)}</button>`).join('')}</div>` : '';
    $$('[data-offer]').forEach(b => b.onclick = () => {
      const name = b.dataset.offer;
      if (on.has(name)) j.addons = j.addons.filter(a => a.name !== name);
      else { const p = ideas.find(x => x.name === name); (j.addons = j.addons || []).push({pid: p.id, cat: p.cat, name: p.name, price: p.price, qty: 1, cond: conditionOf(p.name)}); }
      save(); drawAddons();
    });
  };
  const drawHelp = () => {
    if (locked || !j.concern.trim()) return $('#help').innerHTML = '';
    const hits = TOPICS.filter(t => t[0].test(j.concern));
    const items = [...new Set(hits.flatMap(t => t[1]))].map(n => db.catalog.find(p => p.name === n)).filter(Boolean);
    const advice = !hits.length ? 'No suggestion for this one. You may want to see the car first.'
      : hits.some(t => t[2]) ? 'Probably needs a look before you give a price.' : 'Simple job: you could send a price now.';
    $('#help').innerHTML = `<div class="card"><h2>Customer says</h2><p class="pre">${esc(j.concern)}</p><p><b>${advice}</b></p>
      ${items.length ? `<small class="mute">Suggested items, tap to add:</small><div class="chips">${items.map(p => `<button data-add="${p.id}">+ ${esc(p.name)}</button>`).join('')}</div>` : ''}
      <div class="bar" style="margin:0"><button class="primary" data-reply="bring">Ask to bring car in</button><a class="btn" href="#doc/${j.id}">Send estimate</a><button data-reply="no">Can't help</button></div>
      ${j.replied ? `<small class="mute">${esc(j.replied)}</small>` : ''}</div>`;
    $$('[data-add]').forEach(b => b.onclick = () => addItem(db.catalog.find(p => p.id === b.dataset.add)));
    $$('[data-reply]').forEach(b => b.onclick = () => replyBox(j, b.dataset.reply));
  };
  who(); drawLines(); drawProducts(); drawHelp();

  $('#cust').oninput = e => { j[e.target.name] = e.target.value; save(); who(); if (e.target.name === 'concern') drawHelp(); };
  $('#cust').onsubmit = e => e.preventDefault();
  $('#discount').oninput = e => { j.discount = Math.max(Number(e.target.value) || 0, 0); save(); drawTotals(); };
  $('#taxRate').oninput = e => { j.taxRate = Math.max(Number(e.target.value) || 0, 0); save(); drawTotals(); };
  // jobs with money recorded stay in the books
  $('#del').hidden = (j.payments || []).length > 0;
  $('#del').onclick = () => ask(`Delete ${j.orderNo} for good?`, 'Delete', () => { db.jobs = db.jobs.filter(x => x !== j); save(); location.hash = 'home'; });
  if ($('#unlock')) $('#unlock').onclick = () => ask('Remove the signature so you can edit? The customer will need to sign again.', 'Remove signature', () => { (j.history = j.history || []).push({total: totals(j).total, signer: j.signer, when: j.signedAt || nice(j.signedOn), how: j.how || 'signed in person'}); delete j.signature; delete j.signedOn; save(); route(); });
  if (!locked) {
    $('#psearch').oninput = e => { q = e.target.value.toLowerCase(); drawProducts(); };
    $('#custom').onclick = () => itemForm({cat: 'Part'}, 'Add to estimate', item => { j.lines.push({...item, qty: 1}); save(); drawLines(); });
  }
};

function itemForm(item, button, done) {
  const m = modal(`<h2>Item</h2><form class="grid">
    <label class="wide">Name<input name="name" required value="${esc(item.name)}"></label>
    <label>Type<select name="cat">${['Part','Service','Labor'].map(c => `<option ${c === item.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Folder<select name="folder">${FOLDERS.map(f => `<option ${f === (item.name ? folderOf(item) : 'Other') ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
    <label>Price ($)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" required value="${item.price ?? ''}"></label>
    <button type="button" data-no>Cancel</button><button class="primary">${button}</button></form>`);
  $('[data-no]', m).onclick = close;
  $('form', m).onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    close(); done({name: d.name, cat: d.cat, folder: d.folder, price: Number(d.price)});
  };
}

view.doc = (main, id) => {
  const j = db.jobs.find(x => x.id === id);
  if (!j) return location.hash = 'home';
  const s = db.settings, t = totals(j), kind = j.invoiceNo ? 'Invoice' : 'Estimate';
  main.innerHTML = `<div class="bar noprint"><a class="btn" href="#job/${j.id}">← Back</a><h1></h1>
    <button id="print">Print / Save PDF</button><button id="email">Email</button>
    ${!j.signature && !j.invoiceNo ? '<button id="sign" class="primary">Customer approve</button>' : ''}
    ${!j.invoiceNo ? `<button id="invoice" class="${j.signature ? 'primary' : ''}">Make invoice</button>` : ''}
    ${j.invoiceNo && t.due > 0 ? '<button id="pay" class="primary">Record payment</button>' : ''}</div>
  <div class="doc">
    <header><img class="doclogo" src="logo.png" alt="Logo"><div style="margin-right:auto"><h1>${esc(s.shop)}</h1><div class="pre">${esc(s.address)}</div><div>${esc([s.phone, s.email].filter(Boolean).join(' · '))}</div>${s.ard ? `<div>Automotive Repair Dealer # ${esc(s.ard)}</div>` : ''}${s.epa ? `<div>EPA ID # ${esc(s.epa)}</div>` : ''}</div>
      <div class="num"><h1>${kind.toUpperCase()}</h1>${j.invoiceNo ? `<div>Invoice # ${esc(j.invoiceNo)}</div><div>Invoice date ${nice(j.invoiceDate)}</div>` : ''}<div>Sales Order # ${esc(j.orderNo)}</div><div>Date ${nice(j.date)}</div></div></header>
    <div class="cols"><div><b>Customer</b><div>${esc(j.name)}</div><div>${esc(j.address)}</div><div>${esc(j.phone)}</div><div>${esc(j.email)}</div></div>
      <div><b>Vehicle</b><div>${esc(car(j))}</div>${j.engine ? `<div>Engine ${esc(j.engine)}</div>` : ''}${j.vin ? `<div>VIN ${esc(j.vin)}</div>` : ''}${j.plate ? `<div>Plate ${esc(j.plate)}</div>` : ''}${j.mileage ? `<div>Mileage ${esc(j.mileage)}</div>` : ''}</div></div>
    ${j.concern ? `<p><b>Work requested:</b> <span class="pre">${esc(j.concern)}</span></p>` : ''}
    <table><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>${j.lines.map(l =>
      `<tr><td>${esc(l.name)}${l.cat === 'Part' ? ` <small>(${esc(l.cond || 'New')})</small>` : ''}</td><td class="num">${l.qty}</td><td class="num">${money(l.price)}</td><td class="num">${money(l.qty * l.price)}</td></tr>`).join('')}</table>
    <div class="totals"><div><span>Subtotal</span><span>${money(t.sub)}</span></div>${t.discount ? `<div><span>Discount</span><span>-${money(t.discount)}</span></div>` : ''}<div><span>Tax</span><span>${money(t.tax)}</span></div><div class="grand"><span>Total</span><span>${money(t.total)}</span></div>
      ${(j.payments || []).map(p => `<div><span>Paid ${nice(p.date)} (${esc(p.method)})</span><span>-${money(p.amount)}</span></div>`).join('')}${j.invoiceNo ? `<div><b>Balance due</b><b>${money(t.due)}</b></div>` : ''}</div>
    ${!j.signature && !j.invoiceNo && offered(j).length ? `<div class="offer"><b>Recommended with your service (optional, not included in the total)</b>${offered(j).map(a => `<div>☐ ${esc(a.name)} <span>${money(a.price)}</span></div>`).join('')}<small class="mute">Plus tax on parts. Ask us to add any of these.</small></div>` : ''}
    ${j.notes ? `<p class="pre">${esc(j.notes)}</p>` : ''}
    <p class="mute pre terms">${esc(s.terms)}</p>
    ${(j.history || []).map(h => `<div>Earlier approval: ${money(h.total)} by ${esc(h.signer)}, ${esc(h.when)} (${esc(h.how)})</div>`).join('')}
    ${j.signature ? `${j.signature.startsWith('data:') ? `<img class="sigimg" src="${esc(j.signature)}" alt="Customer signature">` : ''}<div>Authorized by ${esc(j.signer)} on ${esc(j.signedAt || nice(j.signedOn))} (${esc(j.how || 'signed in person')}). Approved total ${money(t.total)}.</div><div>Old parts: ${j.oldParts ? 'customer wants them returned' : 'return not requested'}.</div>`
      : j.invoiceNo ? '' : '<p style="margin-top:50px">Signature ______________________________ &nbsp; Date ____________</p>'}
  </div>`;

  $('#print').onclick = () => {
    const old = document.title;
    document.title = `${kind} ${j.invoiceNo || j.orderNo} ${j.name}`.trim();
    window.print(); document.title = old;
  };
  $('#email').onclick = () => {
    if (!j.email) return ask('Add the customer\'s email first.', 'OK');
    ask('First use "Print / Save PDF" and save the PDF. Your email will open next; attach the PDF there before sending.', 'Open email', () => {
      if (!j.invoiceNo) { j.sent = today(); save(); }
      const body = `Hi ${j.name},\n\nAttached is your ${kind.toLowerCase()} ${j.invoiceNo || j.orderNo} for your ${car(j) || 'vehicle'}. Total: ${money(t.total)}.\n\nThank you,\n${s.shop}\n${s.phone}`;
      location.href = `mailto:${encodeURIComponent(j.email).replace('%40', '@')}?subject=${encodeURIComponent(`${kind} ${j.invoiceNo || j.orderNo} from ${s.shop}`)}&body=${encodeURIComponent(body)}`;
    });
  };
  if ($('#sign')) $('#sign').onclick = () => j.lines.length ? signPad(j) : ask('Add at least one item first.', 'OK');
  if ($('#invoice')) $('#invoice').onclick = () => {
    if (!j.lines.length) return ask('Add at least one item first.', 'OK');
    ask(j.signature ? 'Turn this into an invoice?' : 'No approval is recorded. California requires the customer to authorize work BEFORE it is done. Make an invoice anyway?', 'Make invoice', () => {
      j.invoiceNo = 'INV-' + s.nextInvoice++; j.invoiceDate = today(); save(); route();
    });
  };
  if ($('#pay')) $('#pay').onclick = () => {
    const m = modal(`<h2>Record payment</h2><p class="mute">This only records money you already received.</p><form class="grid">
      <label>Amount ($)<input name="amount" type="number" inputmode="decimal" min="0.01" max="${t.due}" step="0.01" value="${t.due.toFixed(2)}" required></label>
      <label>Method<select name="method"><option>Cash</option><option>Card</option><option>Check</option><option>Zelle</option><option>Other</option></select></label>
      <button type="button" data-no>Cancel</button><button class="primary">Save</button></form>`);
    $('[data-no]', m).onclick = close;
    $('form', m).onsubmit = e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      j.payments.push({amount: round(Number(d.amount)), method: d.method, date: today()});
      save(); close(); route();
    };
  };
};

function signPad(j) {
  const extras = offered(j);
  const chosen = () => extras.filter((a, i) => $(`#modal [data-x="${i}"]`).checked);
  const m = modal(`<h2>Approve estimate: ${money(totals(j).total)}</h2>
    ${extras.length ? `<p style="margin:0"><b>Recommended add-ons (optional)</b></p>${extras.map((a, i) => `<label class="check"><input type="checkbox" data-x="${i}"> ${esc(a.name)} - ${money(a.price)}</label>`).join('')}` : ''}<p class="pre mute" style="max-height:22vh;overflow:auto">${esc(db.settings.terms)}</p>
    <div class="grid"><label>Name of person approving<input id="signer" value="${esc(j.name)}"></label>
    <label>How<select id="how"><option value="signed in person">Signing here</option><option value="by phone">By phone</option><option value="by text or email">By text or email</option></select></label>
    <label class="wide" id="contactRow" hidden>Phone number or email used<input id="contact" value="${esc(j.phone)}"></label></div>
    <label class="check"><input type="checkbox" id="oldParts"> I want my replaced parts returned</label>
    <div id="pad"><p>Sign with your finger or Apple Pencil:</p><canvas class="sig"></canvas></div>
    <div class="bar" style="margin-top:10px"><button data-no>Cancel</button><button id="clear">Clear</button><button class="primary" id="ok">I approve</button></div>`);
  $$('[data-x]', m).forEach(box => box.onchange = () => $('h2', m).textContent = 'Approve estimate: ' + money(totals({...j, lines: [...j.lines, ...chosen()]}).total));
  const c = $('canvas', m), ctx = c.getContext('2d');
  c.width = c.clientWidth * 2; c.height = c.clientHeight * 2;
  ctx.lineWidth = 5; ctx.lineCap = ctx.lineJoin = 'round';
  let last = null, drawn = false;
  const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); last = at(e); };
  c.onpointermove = e => { if (!last) return; const p = at(e); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke(); last = p; drawn = true; };
  c.onpointerup = c.onpointercancel = () => last = null;
  $('[data-no]', m).onclick = close;
  $('#clear', m).onclick = () => { ctx.clearRect(0, 0, c.width, c.height); drawn = false; };
  const remote = () => $('#how', m).value !== 'signed in person';
  $('#how', m).onchange = () => { $('#pad', m).hidden = $('#clear', m).hidden = remote(); $('#contactRow', m).hidden = !remote(); };
  $('#ok', m).onclick = () => {
    const name = $('#signer', m).value.trim(), contact = $('#contact', m).value.trim();
    if (!name || (remote() ? !contact : !drawn)) { $('h2', m).textContent = remote() ? 'Enter the name and the phone or email used' : 'Please print your name and sign'; return; }
    j.signature = remote() ? 'recorded' : c.toDataURL('image/png');
    j.how = $('#how', m).value + (remote() ? ' at ' + contact : '');
    j.signer = name; j.signedOn = today(); j.signedAt = new Date().toLocaleString('en-US', {dateStyle: 'short', timeStyle: 'short'});
    j.oldParts = $('#oldParts', m).checked;
    j.lines.push(...chosen()); j.addons = [];
    save(); close(); route(); ask('Approval saved. Give the customer a copy now (Print / Save PDF or Email).', 'OK');
  };
}

view.customers = main => {
  const map = new Map();
  db.jobs.filter(j => j.name).forEach(j => {
    const k = (j.name + '|' + j.phone).toLowerCase();
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(j);
  });
  const list = [...map.values()].sort((a, b) => a[0].name.localeCompare(b[0].name));
  main.innerHTML = `<div class="bar"><h1>Customers</h1></div><div class="card">${list.length ? `<table><tr><th>Name</th><th>Phone</th><th>Vehicle</th><th class="num">Visits</th><th></th></tr>${list.map((js, i) =>
    `<tr><td>${esc(js[0].name)}</td><td>${esc(js[0].phone)}</td><td>${esc(car(js[0]))}</td><td class="num">${js.length}</td><td class="num"><button data-i="${i}">New estimate</button></td></tr>`).join('')}</table>` : '<p class="mute">Customers appear here once they have a job.</p>'}</div>`;
  $$('[data-i]').forEach(b => b.onclick = () => {
    const {name, phone, email, address, year, make, model, vin, engine, plate} = list[b.dataset.i][0];
    location.hash = 'job/' + newJob({name, phone, email, address, year, make, model, vin, engine, plate}).id;
  });
};

view.catalog = main => {
  main.innerHTML = `<div class="bar"><h1>Price list</h1><button class="primary" id="add">+ Add item</button></div>` + FOLDERS.map(f => {
    const items = db.catalog.filter(p => folderOf(p) === f).sort(inOrder);
    return items.length ? `<details class="card" data-folder="${esc(f)}" ${openFolders.has(f) ? 'open' : ''}><summary>📁 <b>${esc(f)}</b> <span class="mute">${items.length}</span></summary><table><tr><th>Item</th><th>Type</th><th class="num">Price</th><th></th></tr>${items.map(p =>
      `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td>${p.cat}</td><td class="num">${money(p.price)}</td><td class="num"><button data-a="edit">Edit</button> <button data-a="del" class="danger">✕</button></td></tr>`).join('')}</table></details>` : '';
  }).join('');
  $$('details[data-folder]').forEach(d => d.ontoggle = () => { if (d.open) openFolders.add(d.dataset.folder); else openFolders.delete(d.dataset.folder); });
  $('#add').onclick = () => itemForm({cat: 'Part'}, 'Save', i => { db.catalog.push({id: uid(), ...i}); openFolders.add(i.folder); save(); route(); });
  $$('[data-a]').forEach(b => b.onclick = () => {
    const p = db.catalog.find(x => x.id === b.closest('tr').dataset.id);
    if (b.dataset.a === 'edit') itemForm(p, 'Save', i => { Object.assign(p, i); save(); route(); });
    else ask(`Remove "${p.name}" from the price list?`, 'Remove', () => { db.catalog = db.catalog.filter(x => x !== p); save(); route(); });
  });
};

view.settings = main => {
  const s = db.settings;
  main.innerHTML = `<div class="bar"><h1>Settings</h1></div><div class="card"><form id="set" class="grid">
    ${field(s,'shop','Shop name')}${field(s,'ard','Bureau of Automotive Repair registration #')}${field(s,'epa','EPA ID # (if you charge disposal fees)')}${field(s,'phone','Phone','tel')}${field(s,'email','Email','email')}${field(s,'taxRate','Sales tax (%)','number','step="0.001" min="0" inputmode="decimal"')}
    <label class="wide">Shop address<textarea name="address">${esc(s.address)}</textarea></label>
    <label>Tax applies to<select name="taxLabor"><option value="">Parts only</option><option value="1" ${s.taxLabor ? 'selected' : ''}>Parts, labor and services</option></select></label>
    <label class="wide">Terms printed on estimates<textarea name="terms">${esc(s.terms)}</textarea></label></form>
    <p class="mute">Tax changes apply to new estimates. Check your exact address at cdtfa.ca.gov; the rate can change.</p></div>
  <div class="card"><h2>Backup</h2><p class="mute">Your data is stored only on this iPad. Download a backup often and keep it in iCloud Drive.</p>
    <div class="bar"><button id="export">Download backup</button><label class="btn">Restore backup<input id="import" type="file" accept=".json,application/json" hidden></label></div></div>`;
  $('#set').oninput = e => {
    const {name, value} = e.target;
    s[name] = name === 'taxRate' ? Math.max(Number(value) || 0, 0) : name === 'taxLabor' ? !!value : value;
    save(); $('#brand').textContent = s.shop;
  };
  $('#set').onsubmit = e => e.preventDefault();
  $('#export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], {type: 'application/json'}));
    a.download = `shop-backup-${today()}.json`; a.click();
  };
  $('#import').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (!d.settings || !Array.isArray(d.jobs) || !Array.isArray(d.catalog)) throw 0;
      // ids and types end up in HTML attributes, so only accept plain ones
      if (![...d.jobs, ...d.catalog].every(x => /^[a-z0-9]+$/.test(x.id)) || !d.catalog.every(p => ['Part','Service','Labor'].includes(p.cat))
        || !d.jobs.every(j => Array.isArray(j.lines) && j.lines.every(l => typeof l.qty === 'number' && typeof l.price === 'number'))) throw 0;
      ask(`Replace everything on this iPad with the backup (${d.jobs.length} jobs)?`, 'Replace', () => { db = d; save(); route(); });
    } catch (err) { ask('That file is not a valid shop backup.', 'OK'); }
    e.target.value = '';
  };
};

// PRACTICE sign-in to show the idea. It is NOT security: the real one needs an online service.
const SIGNED = 'practiceSignIn';
let signedIn = false;
try { signedIn = localStorage.getItem(SIGNED) === '1'; } catch (e) {}
function setSignedIn(on) {
  signedIn = on;
  try { if (on) localStorage.setItem(SIGNED, '1'); else localStorage.removeItem(SIGNED); } catch (e) {}
}
function loginScreen(main) {
  main.innerHTML = `<form class="card login"><img class="welcome" src="logo.png" alt=""><h2>Shop sign in</h2>
    <label>User<input name="user" autocomplete="off" autocapitalize="none" autocorrect="off"></label>
    <label>Password<input name="pass" type="password" autocomplete="off"></label>
    <p class="mute" role="alert">Practice sign-in: use <b>test</b> for both.</p>
    <button class="primary">Sign in</button></form>`;
  $('form', main).onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements;
    if (f.user.value.trim().toLowerCase() === 'test' && f.pass.value.trim().toLowerCase() === 'test') { setSignedIn(true); route(); }
    else $('[role=alert]', main).textContent = 'That did not match. For practice, use test for both.';
  };
}

// Requests left by demo.html on this same device. A real version would receive them online.
function takeDemoRequests() {
  try {
    const queue = JSON.parse(localStorage.getItem('demoRequests')) || [];
    localStorage.removeItem('demoRequests');
    queue.forEach(r => {
      const text = k => String(r[k] || '').slice(0, 300);
      newJob({request: true, name: text('name'), phone: text('phone'), year: text('year'), make: text('make'), model: text('model'), concern: text('concern')});
    });
  } catch (e) { /* ignore a damaged request */ }
}
window.addEventListener('storage', e => { if (e.key === 'demoRequests' && e.newValue && signedIn && ['', '#home'].includes(location.hash)) route(); });

function route() {
  close();
  if (location.hash === '#signout') { setSignedIn(false); history.replaceState(null, '', location.pathname); }
  $('#nav').hidden = !signedIn;
  if (!signedIn) return loginScreen($('#main'));
  takeDemoRequests();
  const [name, id] = (location.hash.slice(1) || 'home').split('/');
  $('#brand').textContent = db.settings.shop;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + name && !a.classList.contains('brand')));
  const main = $('#main');
  (view[name] || view.home)(main, id);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
