// Shared UI helpers used by every page module. Text from the server is always escaped.
const RAW = Symbol('raw');
export const raw = s => ({ [RAW]: String(s) });
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const part = v => v == null || v === false ? '' : Array.isArray(v) ? v.map(part).join('') : v[RAW] !== undefined ? v[RAW] : esc(v);
// html`<p>${userText}</p>` escapes values; nested html`` results and arrays are kept as markup.
export function html(strings, ...vals) { return raw(strings.reduce((s, str, i) => s + str + (i < vals.length ? part(vals[i]) : ''), '')); }
export const render = (el, view) => { el.innerHTML = part(view); return el; };
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
// Delegated events: on(app, 'click', '[data-act=save]', (e, el) => ...)
// One handler per (root, event, selector): a page that redraws itself replaces its handler instead of adding a second one.
const handlers = new WeakMap();
export function on(root, type, sel, fn) {
  let map = handlers.get(root);
  if (!map) handlers.set(root, map = new Map());
  const key = type + ' ' + sel, had = map.has(key);
  map.set(key, fn);
  if (had) return;
  root.addEventListener(type, e => { const el = e.target.closest(sel); if (el && root.contains(el)) map.get(key)(e, el); });
}

export const money = n => 'EGP ' + Number(n || 0).toLocaleString('en-EG', { maximumFractionDigits: 2 });
export const stars = n => n ? html`<span class="stars" aria-label="${n} of 5">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span>` : html`<span class="muted small">No ratings yet</span>`;
export const date = s => s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const dateTime = s => s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
export const day = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const TONE = { pending: 'warn', confirmed: 'acc', preparing: 'acc', ready: 'ok', completed: 'ok', rejected: 'bad', cancelled: 'bad',
  open: 'warn', 'in progress': 'acc', resolved: 'ok', approved: 'ok', returned: 'bad', suggested: 'warn', ordered: 'ok', skipped: 'bad', none: '' };
export const status = s => html`<span class="pill ${TONE[s] || ''}">${s}</span>`;

let toastTimer;
export function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = bad ? 'bad' : ''; }, 3200);
}

// Form values as an object. Checkbox groups with the same name become arrays.
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') { if (el.dataset.single !== undefined) out[el.name] = el.checked; else { out[el.name] ??= []; if (el.checked) out[el.name].push(el.value); } }
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}
export const checks = (name, all, chosen = []) => all.map(v => html`<label class="check"><input type="checkbox" name="${name}" value="${v}" ${chosen.includes(v) ? raw('checked') : ''}>${v}</label>`);
export const options = (all, chosen, blank) => [blank ? html`<option value="">${blank}</option>` : '', ...all.map(v => {
  const [val, label] = Array.isArray(v) ? v : [v, v];
  return html`<option value="${val}" ${String(val) === String(chosen ?? '') ? raw('selected') : ''}>${label}</option>`;
})];

// A drawn plate stands in for meals without a photo (no stock images). Colour comes from the cuisine.
const TINT = { Egyptian: ['#E9C46A', '#C8553D'], Oriental: ['#F4A261', '#8C5A3C'], Italian: ['#E76F51', '#6B8F47'], Asian: ['#90BE6D', '#C8553D'],
  Healthy: ['#A7C957', '#386641'], Desserts: ['#F2CC8F', '#B5838D'], Bakery: ['#E9C46A', '#9C6644'], Seafood: ['#83C5BE', '#E76F51'] };
export function plate(meal, tagHtml = '') {
  if (meal.photo) return html`<div class="plate"><img src="${meal.photo}" alt="${meal.name}" loading="lazy">${tagHtml}</div>`;
  const [a, b] = TINT[meal.cuisine] || ['#E9C46A', '#C8553D'];
  let h = 0; for (const c of String(meal.name)) h = (h * 31 + c.charCodeAt(0)) % 997;
  const dots = [0, 1, 2, 3, 4].map(i => { const ang = (h + i * 73) % 360 * Math.PI / 180, r = 14 + (h + i * 17) % 16;
    return `<circle cx="${(60 + Math.cos(ang) * r).toFixed(1)}" cy="${(60 + Math.sin(ang) * r).toFixed(1)}" r="${5 + (h + i) % 5}" fill="${i % 2 ? b : a}" opacity=".9"/>`; }).join('');
  return html`<div class="plate" style="background:linear-gradient(135deg,${a}33,${b}26)" aria-hidden="true">${raw(`<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="#fff" opacity=".9"/><circle cx="60" cy="60" r="42" fill="none" stroke="${a}" stroke-opacity=".35" stroke-width="2"/><circle cx="60" cy="60" r="36" fill="${a}" opacity=".22"/>${dots}</svg>`)}${tagHtml}</div>`;
}

export const empty = (msg, action = '') => html`<div class="empty"><p>${msg}</p>${action}</div>`;
export const owner = (name, frs) => html`<span class="owner" title="Built by ${name}">${frs} · ${name}</span>`;
export const head = (title, sub, right = '') => html`<div class="page-head"><div><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : ''}</div>${right}</div>`;

// Read a picked image, shrink it to fit the 45k-character limit, return a JPEG data URL.
export function shrinkImage(file, max = 520) {
  return new Promise((resolve, reject) => {
    const img = new Image(); img.onerror = () => reject(new Error('That file is not an image.'));
    img.onload = () => {
      let q = 0.8, size = max, url;
      for (let i = 0; i < 8; i++) {
        const k = Math.min(1, size / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); url = c.toDataURL('image/jpeg', q);
        if (url.length <= 44000) break; q -= 0.1; size *= 0.85;
      }
      URL.revokeObjectURL(img.src); resolve(url);
    };
    img.src = URL.createObjectURL(file);
  });
}
