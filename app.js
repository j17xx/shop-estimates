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
  ['Service','Oil change - synthetic',79.99],['Service','Oil change - conventional',49.99],['Service','Tire rotation',29.99],['Service','Wheel alignment',99],['Service','A/C recharge',149],['Service','Coolant flush',119],['Service','Brake fluid flush',99],
  ['Part','Brake pads - front',65],['Part','Brake pads - rear',60],['Part','Brake rotor (each)',70],['Part','Battery',165],['Part','Alternator',220],['Part','Starter',190],['Part','Spark plug (each)',9],['Part','Air filter',22],['Part','Cabin filter',24],['Part','Wiper blades (pair)',32],['Part','Serpentine belt',45]
].map(([cat, name, price]) => ({id: uid(), cat, name, price}));

const blank = () => ({
  settings: {shop: 'My Shop', phone: '', email: '', address: '', taxRate: 0, taxLabor: false, nextOrder: 1001, nextInvoice: 1001,
    terms: 'I authorize the repairs listed above. Estimate is valid for 30 days. Additional work will not be done without my approval.'},
  catalog: starter, jobs: []
});

let db = blank();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.jobs) db = s; } catch (e) {}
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
const status = j => j.invoiceNo ? (totals(j).due <= 0 ? 'Paid' : 'Invoiced') : j.signature ? 'Approved' : j.sent ? 'Sent' : 'Draft';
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
  `<div class="wide vinrow">${field(j,'vin','VIN (17 characters)','text','autocapitalize="characters" autocorrect="off" spellcheck="false"')}<button type="button" data-vin>Look up VIN</button><small class="mute" data-vinmsg>Tip: tap the VIN box, then choose Scan Text (or AutoFill &gt; Scan Text) to read it with the camera.</small></div>` +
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

/* ---------- screens ---------- */
const view = {};
let filter = 'All', search = '';

view.home = main => {
  const sumDue = db.jobs.filter(j => j.invoiceNo).reduce((a, j) => a + Math.max(totals(j).due, 0), 0);
  const month = today().slice(0, 7);
  const collected = db.jobs.flatMap(j => j.payments || []).filter(p => p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0);
  main.innerHTML = `<div class="bar"><h1>Jobs</h1><button class="primary" id="new">+ New estimate</button></div>
  <div class="stats">
    <div class="stat"><b>${db.jobs.filter(j => ['Draft','Sent'].includes(status(j))).length}</b><span>Open estimates</span></div>
    <div class="stat"><b>${db.jobs.filter(j => status(j) === 'Approved').length}</b><span>Approved, not invoiced</span></div>
    <div class="stat"><b>${money(sumDue)}</b><span>Customers owe you</span></div>
    <div class="stat"><b>${money(collected)}</b><span>Collected this month</span></div>
  </div>
  <div class="chips">${['All','Draft','Sent','Approved','Invoiced','Paid'].map(f => `<button class="${f === filter ? 'on' : ''}">${f}</button>`).join('')}</div>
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
  main.innerHTML = `<div class="card"><h1>Welcome to ${esc(db.settings.shop)}</h1>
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
  let cat = 'All', q = '';
  const locked = !!(j.signature || j.invoiceNo);
  const dis = locked ? 'disabled' : '';
  main.innerHTML = `<div class="bar"><h1>${esc(j.orderNo)} ${badge(j)}</h1>
    <button id="del" class="danger">Delete</button>
    <a class="btn primary" href="#doc/${j.id}">Review, send &amp; sign →</a></div>
  ${locked ? `<div class="card">This job is locked because it was ${j.invoiceNo ? 'invoiced' : 'signed'}. ${j.invoiceNo ? '' : '<button id="unlock">Make changes (removes signature)</button>'}</div>` : ''}
  <details class="card" ${j.name && j.lines.length ? '' : 'open'}><summary><b>Customer &amp; vehicle</b> <span class="mute" id="who"></span></summary>
    <form id="cust" class="grid" style="margin-top:10px"><fieldset ${dis} style="display:contents">${field(j,'date','Date','date')}${customerFields(j)}
    <label class="wide">Notes shown to customer<textarea name="notes">${esc(j.notes)}</textarea></label></fieldset></form></details>
  <div class="split">
    ${locked ? '' : `<div class="card"><h2>Tap to add</h2>
      <input id="psearch" type="search" placeholder="Search parts and services">
      <div class="chips" style="margin-top:10px">${['All','Labor','Service','Part'].map(c => `<button data-cat="${c}" class="${c === 'All' ? 'on' : ''}">${c}</button>`).join('')}</div>
      <div class="products" id="products"></div>
      <button id="custom" style="width:100%;margin-top:8px">+ Custom item</button></div>`}
    <div class="card" ${locked ? 'style="grid-column:1/-1"' : ''}><h2>Estimate</h2><div id="lines"></div>
      <div class="grid"><label>Discount ($)<input id="discount" type="number" inputmode="decimal" min="0" step="0.01" value="${j.discount || ''}" ${dis}></label>
      <label>Tax rate (%)<input id="taxRate" type="number" inputmode="decimal" min="0" step="0.001" value="${j.taxRate}" ${dis}></label></div>
      <div class="totals" id="totals"></div></div>
  </div>`;

  const who = () => $('#who').textContent = [j.name, car(j)].filter(Boolean).join(' · ');
  const drawTotals = () => {
    const t = totals(j);
    $('#totals').innerHTML = `<div><span>Subtotal</span><span>${money(t.sub)}</span></div>${t.discount ? `<div><span>Discount</span><span>-${money(t.discount)}</span></div>` : ''}<div><span>Tax</span><span>${money(t.tax)}</span></div><div class="grand"><span>Total</span><span>${money(t.total)}</span></div>`;
  };
  const drawLines = () => {
    $('#lines').innerHTML = j.lines.length ? `<table class="lines"><tr><th>Item</th><th>Qty</th><th>Price</th><th class="num">Amount</th><th></th></tr>${j.lines.map((l, i) =>
      `<tr data-i="${i}"><td><input data-k="name" value="${esc(l.name)}" ${dis}></td><td><input class="q" data-k="qty" type="number" inputmode="decimal" min="0" step="any" value="${l.qty}" ${dis}></td><td><input class="p" data-k="price" type="number" inputmode="decimal" min="0" step="0.01" value="${l.price}" ${dis}></td><td class="num amt">${money(l.qty * l.price)}</td><td>${locked ? '' : '<button class="danger" aria-label="Remove item">✕</button>'}</td></tr>`).join('')}</table>`
      : '<p class="mute">Tap a product to add it.</p>';
    $$('#lines tr[data-i]').forEach(tr => {
      const l = j.lines[tr.dataset.i];
      $$('input', tr).forEach(inp => inp.oninput = () => {
        l[inp.dataset.k] = inp.dataset.k === 'name' ? inp.value : Math.max(Number(inp.value) || 0, 0);
        $('.amt', tr).textContent = money(l.qty * l.price); save(); drawTotals();
      });
      const x = $('button', tr);
      if (x) x.onclick = () => { j.lines.splice(tr.dataset.i, 1); save(); drawLines(); };
    });
    drawTotals();
  };
  const drawProducts = () => {
    if (locked) return;
    const items = db.catalog.filter(p => (cat === 'All' || p.cat === cat) && p.name.toLowerCase().includes(q));
    $('#products').innerHTML = items.map(p => `<button data-id="${p.id}">${esc(p.name)}<small>${money(p.price)}</small></button>`).join('') || '<p class="mute">Nothing found.</p>';
    $$('#products button').forEach(b => b.onclick = () => {
      const p = db.catalog.find(x => x.id === b.dataset.id);
      const have = j.lines.find(l => l.pid === p.id);
      if (have) have.qty++; else j.lines.push({pid: p.id, cat: p.cat, name: p.name, price: p.price, qty: 1});
      save(); drawLines();
    });
  };
  who(); drawLines(); drawProducts();

  $('#cust').oninput = e => { j[e.target.name] = e.target.value; save(); who(); };
  $('#cust').onsubmit = e => e.preventDefault();
  $('#discount').oninput = e => { j.discount = Math.max(Number(e.target.value) || 0, 0); save(); drawTotals(); };
  $('#taxRate').oninput = e => { j.taxRate = Math.max(Number(e.target.value) || 0, 0); save(); drawTotals(); };
  // jobs with money recorded stay in the books
  $('#del').hidden = (j.payments || []).length > 0;
  $('#del').onclick = () => ask(`Delete ${j.orderNo} for good?`, 'Delete', () => { db.jobs = db.jobs.filter(x => x !== j); save(); location.hash = 'home'; });
  if ($('#unlock')) $('#unlock').onclick = () => ask('Remove the signature so you can edit? The customer will need to sign again.', 'Remove signature', () => { delete j.signature; delete j.signedOn; save(); route(); });
  if (!locked) {
    $('#psearch').oninput = e => { q = e.target.value.toLowerCase(); drawProducts(); };
    $$('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; $$('[data-cat]').forEach(x => x.classList.toggle('on', x === b)); drawProducts(); });
    $('#custom').onclick = () => itemForm({cat: 'Part'}, 'Add to estimate', item => { j.lines.push({...item, qty: 1}); save(); drawLines(); });
  }
};

function itemForm(item, button, done) {
  const m = modal(`<h2>Item</h2><form class="grid">
    <label class="wide">Name<input name="name" required value="${esc(item.name)}"></label>
    <label>Type<select name="cat">${['Part','Service','Labor'].map(c => `<option ${c === item.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label>Price ($)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" required value="${item.price ?? ''}"></label>
    <button type="button" data-no>Cancel</button><button class="primary">${button}</button></form>`);
  $('[data-no]', m).onclick = close;
  $('form', m).onsubmit = e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    close(); done({name: d.name, cat: d.cat, price: Number(d.price)});
  };
}

view.doc = (main, id) => {
  const j = db.jobs.find(x => x.id === id);
  if (!j) return location.hash = 'home';
  const s = db.settings, t = totals(j), kind = j.invoiceNo ? 'Invoice' : 'Estimate';
  main.innerHTML = `<div class="bar noprint"><a class="btn" href="#job/${j.id}">← Back</a><h1></h1>
    <button id="print">Print / Save PDF</button><button id="email">Email</button>
    ${!j.signature && !j.invoiceNo ? '<button id="sign" class="primary">Customer sign</button>' : ''}
    ${!j.invoiceNo ? `<button id="invoice" class="${j.signature ? 'primary' : ''}">Make invoice</button>` : ''}
    ${j.invoiceNo && t.due > 0 ? '<button id="pay" class="primary">Record payment</button>' : ''}</div>
  <div class="doc">
    <header><div><h1>${esc(s.shop)}</h1><div class="pre">${esc(s.address)}</div><div>${esc([s.phone, s.email].filter(Boolean).join(' · '))}</div></div>
      <div class="num"><h1>${kind.toUpperCase()}</h1>${j.invoiceNo ? `<div>Invoice # ${esc(j.invoiceNo)}</div><div>Invoice date ${nice(j.invoiceDate)}</div>` : ''}<div>Sales Order # ${esc(j.orderNo)}</div><div>Date ${nice(j.date)}</div></div></header>
    <div class="cols"><div><b>Customer</b><div>${esc(j.name)}</div><div>${esc(j.address)}</div><div>${esc(j.phone)}</div><div>${esc(j.email)}</div></div>
      <div><b>Vehicle</b><div>${esc(car(j))}</div>${j.engine ? `<div>Engine ${esc(j.engine)}</div>` : ''}${j.vin ? `<div>VIN ${esc(j.vin)}</div>` : ''}${j.plate ? `<div>Plate ${esc(j.plate)}</div>` : ''}${j.mileage ? `<div>Mileage ${esc(j.mileage)}</div>` : ''}</div></div>
    ${j.concern ? `<p><b>Work requested:</b> <span class="pre">${esc(j.concern)}</span></p>` : ''}
    <table><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>${j.lines.map(l =>
      `<tr><td>${esc(l.name)}</td><td class="num">${l.qty}</td><td class="num">${money(l.price)}</td><td class="num">${money(l.qty * l.price)}</td></tr>`).join('')}</table>
    <div class="totals"><div><span>Subtotal</span><span>${money(t.sub)}</span></div>${t.discount ? `<div><span>Discount</span><span>-${money(t.discount)}</span></div>` : ''}<div><span>Tax</span><span>${money(t.tax)}</span></div><div class="grand"><span>Total</span><span>${money(t.total)}</span></div>
      ${(j.payments || []).map(p => `<div><span>Paid ${nice(p.date)} (${esc(p.method)})</span><span>-${money(p.amount)}</span></div>`).join('')}${j.invoiceNo ? `<div><b>Balance due</b><b>${money(t.due)}</b></div>` : ''}</div>
    ${j.notes ? `<p class="pre">${esc(j.notes)}</p>` : ''}
    <p class="mute pre">${esc(s.terms)}</p>
    ${j.signature ? `<img class="sigimg" src="${esc(j.signature)}" alt="Customer signature"><div>Approved by ${esc(j.signer)} on ${nice(j.signedOn)}</div>`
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
    ask(j.signature ? 'Turn this into an invoice?' : 'The customer has not signed this. Make an invoice anyway?', 'Make invoice', () => {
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
  const m = modal(`<h2>Approve estimate: ${money(totals(j).total)}</h2><p class="pre mute">${esc(db.settings.terms)}</p>
    <label>Printed name<input id="signer" value="${esc(j.name)}"></label><p>Sign with your finger or Apple Pencil:</p>
    <canvas class="sig"></canvas><div class="bar" style="margin-top:10px"><button data-no>Cancel</button><button id="clear">Clear</button><button class="primary" id="ok">I approve</button></div>`);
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
  $('#ok', m).onclick = () => {
    const name = $('#signer', m).value.trim();
    if (!drawn || !name) { $('h2', m).textContent = 'Please print your name and sign'; return; }
    j.signature = c.toDataURL('image/png'); j.signer = name; j.signedOn = today(); save(); close(); route();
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
  main.innerHTML = `<div class="bar"><h1>Price list</h1><button class="primary" id="add">+ Add item</button></div><div class="card"><table><tr><th>Item</th><th>Type</th><th class="num">Price</th><th></th></tr>${
    [...db.catalog].sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name)).map(p =>
    `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td>${p.cat}</td><td class="num">${money(p.price)}</td><td class="num"><button data-a="edit">Edit</button> <button data-a="del" class="danger">✕</button></td></tr>`).join('')}</table></div>`;
  $('#add').onclick = () => itemForm({cat: 'Part'}, 'Save', i => { db.catalog.push({id: uid(), ...i}); save(); route(); });
  $$('[data-a]').forEach(b => b.onclick = () => {
    const p = db.catalog.find(x => x.id === b.closest('tr').dataset.id);
    if (b.dataset.a === 'edit') itemForm(p, 'Save', i => { Object.assign(p, i); save(); route(); });
    else ask(`Remove "${p.name}" from the price list?`, 'Remove', () => { db.catalog = db.catalog.filter(x => x !== p); save(); route(); });
  });
};

view.settings = main => {
  const s = db.settings;
  main.innerHTML = `<div class="bar"><h1>Settings</h1></div><div class="card"><form id="set" class="grid">
    ${field(s,'shop','Shop name')}${field(s,'phone','Phone','tel')}${field(s,'email','Email','email')}${field(s,'taxRate','Sales tax (%)','number','step="0.001" min="0" inputmode="decimal"')}
    <label class="wide">Shop address<textarea name="address">${esc(s.address)}</textarea></label>
    <label>Tax applies to<select name="taxLabor"><option value="">Parts only</option><option value="1" ${s.taxLabor ? 'selected' : ''}>Parts, labor and services</option></select></label>
    <label class="wide">Terms printed on estimates<textarea name="terms">${esc(s.terms)}</textarea></label></form>
    <p class="mute">Tax changes apply to new estimates.</p></div>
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

function route() {
  close();
  const [name, id] = (location.hash.slice(1) || 'home').split('/');
  $('#brand').textContent = db.settings.shop;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.hash === '#' + name));
  // customer fill-out screen hides the shop menu so they don't browse other records
  $$('#nav a').forEach(a => a.style.visibility = name === 'intake' && a.hash !== '#home' ? 'hidden' : '');
  const main = $('#main');
  (view[name] || view.home)(main, id);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
