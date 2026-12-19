// Customer ordering pages: cart and checkout, my orders, meal plans, repeated orders, notifications.
// FR-03 Meal Planning, FR-04 Place Order, FR-09 Recurring Orders, FR-15 Notifications · owner: Mohamed Salama (Scrum Master)
// Checkout also shows FR-17 delivery or pickup (Youssef) and review / complaint buttons for FR-14 (Marawan) and FR-12 (Youssef).
import { get, post, put } from '../api.js';
import { html, render, on, $, formData, toast, money, options, checks, empty, head, owner, status, day, dateTime, WEEKDAYS, raw } from '../ui.js';
import { refreshNav } from '../app.js';
import { loadOptions } from './browse.js';
import { pop } from '../motion.js';

const fulfil = (d, addresses) => html`
  <div class="field"><label>Delivery or pickup</label><div class="checks">
    <label class="check"><input type="radio" name="option" value="delivery" ${raw(d.deliveryAreas.length ? 'checked' : 'disabled')}>Delivery</label>
    <label class="check"><input type="radio" name="option" value="pickup" ${raw(!d.pickup ? 'disabled' : d.deliveryAreas.length ? '' : 'checked')}>Pickup</label></div></div>
  <div class="field" data-for="delivery"><label for="ar">Area</label><select id="ar" name="area">${options(d.deliveryAreas.map(a => [a.area, `${a.area} (fee ${money(a.fee)})`]))}</select></div>
  ${addresses.length ? html`<div class="field" data-for="delivery"><label for="ad">Deliver to</label><select id="ad" name="addressId">${options(addresses.map(a => [a.id, a.label ? `${a.label}: ${a.text}` : a.text]))}</select></div>`
    : html`<p class="alert" data-for="delivery">Add a delivery address in <a href="#/account">your account</a> first.</p>`}
  <div class="field" data-for="pickup" hidden><label for="wi">Pickup window</label><select id="wi" name="window">${options(d.pickupWindows)}</select></div>`;
const showFor = form => { const o = form.elements.namedItem('option').value; form.querySelectorAll('[data-for]').forEach(el => { el.hidden = el.dataset.for !== o; }); };

// FR-04.1 Choose meals · FR-04.2 Create order request · FR-04.3 Show total · FR-17.1 option · FR-17.4 fee · FR-17.5 slot and instructions · FR-09.1/09.2 repeat
async function cart({ app }) {
  let c = await get('/ordering/cart');
  if (!c.items || !c.items.length) { render(app, html`${head('Your cart', '', owner('Mohamed', 'FR-04'))}${empty('Your cart is empty.', html`<a class="btn primary" href="#/">Browse meals</a>`)}`); return; }
  const [d, slots, { addresses }] = await Promise.all([get('/ordering/delivery/' + c.cookId), get('/ordering/slots/' + c.cookId), get('/account/profile')]);
  const byDay = slots.reduce((m, s) => ((m[s.date] ||= []).push(s), m), {});
  render(app, html`
  ${head('Your cart', 'One order is for one cook. The cook accepts it before cooking.', owner('Mohamed', 'FR-04'))}
  <div class="side" style="display:flex;flex-wrap:wrap">
    <form class="card" id="co" style="flex:2 1 420px;min-width:0" novalidate>
      <h2>Meals</h2>
      <div class="list">${c.items.map(i => html`<div class="row between">
        <div><a href="#/meal/${i.mealId}"><b>${i.name}</b></a><div class="small muted">${money(i.price)} each</div></div>
        <div class="row"><input type="number" min="0" max="50" value="${i.portions}" data-item="${i.mealId}" aria-label="Portions of ${i.name}" style="width:80px"><b class="nowrap">${money(i.price * i.portions)}</b></div></div>`)}</div>
      <hr class="hr">
      ${fulfil(d, addresses)}
      <div class="field"><label>Time slot</label>
        ${Object.keys(byDay).length ? Object.entries(byDay).map(([dt, list]) => html`<p class="small muted" style="margin:8px 0 4px">${day(dt)}</p>
          <div class="slots">${list.map(s => html`<label class="slot"><input type="radio" name="slotId" value="${s.id}" style="margin-right:6px">${s.start}–${s.end} · ${s.left} left${s.discount ? html` <span class="pill acc">-${s.discount}%</span>` : ''}</label>`)}</div>`) : html`<p class="alert">This cook has no open slots right now.</p>`}
      </div>
      <div class="field"><label for="ins">Instructions for the cook</label><textarea id="ins" name="instructions" maxlength="300" placeholder="No onions, ring the bell..."></textarea></div>
      <p class="form-err" role="alert"></p>
    </form>
    <div class="stack" style="flex:1 1 300px;min-width:0;position:sticky;top:80px">
      <div class="card" id="sum"></div>
      <form class="card" id="rep">
        <div class="row between"><h3>Repeat every week</h3>${owner('Mohamed', 'FR-09')}</div>
        <p class="small muted">We create the order 2 days before each day you pick. The cook still accepts it.</p>
        <div class="checks">${WEEKDAYS.map((w, i) => html`<label class="check"><input type="checkbox" name="weekdays" value="${i}">${w}</label>`)}</div>
        <p class="form-err" role="alert"></p>
        <button class="btn" type="submit" style="margin-top:10px">Set up repeat</button>
      </form>
    </div>
  </div>`);
  const form = $('#co', app);
  let expectedTotal, saving = false;
  const round = n => Math.round(n * 100) / 100;
  // Preview from the current quote. The server rechecks prices and capacity on submission.
  const total = () => {
    showFor(form); const ch = formData(form);
    if (!ch.option) {
      $('#rep', app).hidden = true;
      return render($('#sum', app), html`<p class="alert">This cook has no delivery or pickup options available.</p>`);
    }
    const discountPct = slots.find(s => s.id === ch.slotId)?.discount || 0;
    const fee = ch.option === 'pickup' ? 0 : Number(d.deliveryAreas.find(a => a.area === ch.area)?.fee || 0);
    const discount = round(c.subtotal * discountPct / 100);
    expectedTotal = round(c.subtotal - discount + fee);
    const t = { subtotal: c.subtotal, discountPct, discount, fee, total: expectedTotal };
    render($('#sum', app), html`<h3>Order total</h3>
      <div class="row between"><span>Meals</span><span>${money(t.subtotal)}</span></div>
      ${t.discount ? html`<div class="row between"><span>Last-portions offer (${t.discountPct}%)</span><span>-${money(t.discount)}</span></div>` : ''}
      <div class="row between"><span>${ch.option === 'pickup' ? 'Pickup' : 'Delivery fee'}</span><span>${money(t.fee)}</span></div>
      <hr class="hr"><div class="row between"><b>Total</b><b id="tot" style="font-size:20px;display:inline-block">${money(t.total)}</b></div>
      <p class="tiny muted">Cash on delivery or pickup. No card needed.</p>
      <button class="btn primary" type="button" data-place style="width:100%;margin-top:8px">Send order to the cook</button>`);
    pop($('#tot', app), 'bump');
  };
  total();
  function busy(value) {
    saving = value;
    app.querySelectorAll('[data-item], [data-place], #rep button').forEach(b => { b.disabled = value; });
  }
  on(app, 'submit', '#co', e => e.preventDefault());
  on(app, 'change', '#co', async (e) => {
    const input = e.target, id = input.dataset.item;
    if (!id) { if (input.name !== 'instructions') total(); return; }
    const previous = c.items.find(i => i.mealId === id).portions;
    if (!input.value || !input.validity.valid) {
      input.value = previous;
      return toast('Choose a whole number from 0 to 50.', true);
    }
    busy(true);
    try {
      const updated = await put('/ordering/cart/' + id, { portions: Number(input.value) });
      refreshNav();
      if (!updated.items.length) return cart({ app });
      c = updated;
      const item = c.items.find(i => i.mealId === id);
      if (item) input.nextElementSibling.textContent = money(item.price * item.portions);
      else input.closest('.between').remove();
      total();
    } catch (x) { input.value = previous; toast(x.message, true); }
    finally { busy(false); }
  });
  on(app, 'click', '[data-place]', async () => {
    if (saving) return;
    const err = $('.form-err', form); err.textContent = ''; busy(true);
    try { await post('/ordering/orders', { ...formData(form), expectedTotal }); toast('Order sent. The cook will confirm it.'); location.hash = '#/orders'; }
    catch (x) { err.textContent = x.message; toast(x.message, true); busy(false); }
  });
  on(app, 'submit', '#rep', async (e, f) => {
    e.preventDefault(); const err = $('.form-err', f); err.textContent = '';
    const ch = formData(form);
    if (saving) return;
    busy(true);
    try { await post('/ordering/recurring', { items: c.items.map(i => ({ mealId: i.mealId, portions: i.portions })), weekdays: formData(f).weekdays, option: ch.option, area: ch.area,
      window: ch.option === 'pickup' ? ch.window : '', time: slots.find(s => s.id === ch.slotId)?.start });
      toast('Repeat saved. See it under Meal plans.'); } catch (x) { err.textContent = x.message; }
    finally { busy(false); }
  });
}

// Order tracker: where the order is now (pending → completed). Rejected or cancelled orders show only their pill.
const STEPS = [['pending', 'Sent'], ['confirmed', 'Accepted'], ['preparing', 'Cooking'], ['ready', 'Ready'], ['completed', 'Done']];
const track = st => { const at = STEPS.findIndex(x => x[0] === st); if (at < 0) return '';
  return html`<div class="track" aria-label="Order progress: ${st}">${STEPS.map(([, label], i) => html`<div class="st ${i <= at ? 'done' : ''} ${i === at && at < 4 ? 'now' : ''}" style="--s:${i}"><i>${i < at || at === 4 ? '✓' : i + 1}</i>${label}</div>`)}</div>`; };

// FR-04.4 Track order status · FR-04.5 Cancel · FR-14.1/14.2 rate a finished meal · FR-12.1 complaint
async function myOrders({ app }) {
  const [orders, reviews] = await Promise.all([get('/ordering/orders'), get('/meal/reviews/mine')]);
  const list = orders.filter(o => o.status !== 'draft').sort((a, b) => String(b.placedAt).localeCompare(String(a.placedAt)));
  const reviewed = new Set(reviews.map(r => r.mealId));
  render(app, html`
  ${head('My orders', 'Newest first. You can cancel until the cook starts cooking.', owner('Mohamed', 'FR-04.4, FR-04.5'))}
  ${list.length ? html`<div class="stack">${list.map(o => html`
    <article class="card">
      <div class="row between"><div><b>${o.cookName}</b> <span class="muted small">· ${o.id}</span></div>${status(o.status)}</div>
      ${track(o.status)}
      <p class="small muted" style="margin:6px 0">${o.option === 'pickup' ? 'Pickup' : 'Delivery to ' + o.area} · ${o.slotLabel}${o.recurringId ? ' · repeat order' : ''}${o.planId ? ' · from a meal plan' : ''}</p>
      ${o.pickupAddress ? html`<p class="small">Pickup address: ${o.pickupAddress}</p>` : ''}
      <div class="list">${o.items.map(i => html`<div class="row between"><span>${i.portions} × ${i.name}</span>
        ${o.status === 'completed' && !reviewed.has(i.mealId) ? html`<button class="btn sm" data-rate="${o.id}|${i.mealId}|${i.name}">Rate</button>` : html`<span>${money(i.price * i.portions)}</span>`}</div>`)}</div>
      <div class="row between" style="margin-top:8px"><b>${money(o.total)}</b>
        <div class="row">${['pending', 'confirmed'].includes(o.status) ? html`<button class="btn sm danger" data-cancel="${o.id}">Cancel order</button>` : ''}
        ${['completed', 'ready', 'rejected', 'cancelled'].includes(o.status) ? html`<button class="btn sm ghost" data-complain="${o.id}">Report a problem</button>` : ''}</div></div>
      ${o.reason ? html`<p class="small muted">Cook's note: ${o.reason}</p>` : ''}
    </article>`)}</div>` : empty('No orders yet.', html`<a class="btn primary" href="#/">Browse meals</a>`)}
  <dialog id="dlg"></dialog>`);
  const dlg = $('#dlg', app);
  on(app, 'click', '[data-cancel]', async (e, b) => { if (!confirm('Cancel this order?')) return; await post(`/ordering/orders/${b.dataset.cancel}/cancel`); toast('Order cancelled'); myOrders({ app }); });
  on(app, 'click', '[data-rate]', (e, b) => {
    const [orderId, mealId, name] = b.dataset.rate.split('|');
    render(dlg, html`<form method="dialog" id="rf"><div class="row between"><h2>Rate ${name}</h2>${owner('Marawan', 'FR-14')}</div>
      <input type="hidden" name="orderId" value="${orderId}"><input type="hidden" name="mealId" value="${mealId}">
      <div class="field"><label>Stars</label><div class="checks">${[5, 4, 3, 2, 1].map(n => html`<label class="check"><input type="radio" name="stars" value="${n}" ${n === 5 ? raw('checked') : ''}>${'★'.repeat(n)}</label>`)}</div></div>
      <div class="field"><label for="rt">Review (optional)</label><textarea id="rt" name="text" maxlength="500"></textarea></div>
      <p class="form-err"></p><div class="row"><button class="btn primary" value="ok">Post review</button><button class="btn ghost" value="" formnovalidate>Close</button></div></form>`);
    dlg.showModal();
  });
  on(app, 'click', '[data-complain]', (e, b) => {
    render(dlg, html`<form method="dialog" id="cf"><div class="row between"><h2>Report a problem</h2>${owner('Youssef', 'FR-12.1')}</div>
      <input type="hidden" name="orderId" value="${b.dataset.complain}">
      <div class="field"><label for="ct">What went wrong?</label><textarea id="ct" name="text" required minlength="10"></textarea></div>
      <p class="form-err"></p><div class="row"><button class="btn primary" value="ok">Send to HomeBite</button><button class="btn ghost" value="" formnovalidate>Close</button></div></form>`);
    dlg.showModal();
  });
  on(app, 'submit', 'dialog form', async (e, f) => {
    if (e.submitter && !e.submitter.value) return;
    e.preventDefault(); const d = formData(f);
    try {
      if (f.id === 'rf') { await post('/meal/reviews', { ...d, stars: Number(d.stars) }); toast('Thanks for the review'); }
      else { await post('/account/complaints', d); toast('Sent. The HomeBite team will follow up.'); }
      dlg.close(); myOrders({ app });
    } catch (x) { $('.form-err', f).textContent = x.message; }
  });
}

// FR-03.1 to 03.4 household, budget, tastes · FR-03.5 to 03.7 generate plans · FR-03.8 order a plan · FR-09 repeats
async function plans({ app }) {
  const [opt, pref, list, reps, complaints] = await Promise.all([loadOptions(), get('/ordering/prefs'), get('/ordering/plans'), get('/ordering/recurring'), get('/account/complaints/mine')]);
  const suggested = list.filter(p => p.status === 'suggested'), past = list.filter(p => p.status !== 'suggested');
  const areas = opt.areas;
  render(app, html`
  ${head('Meal plans and repeats', 'Tell us about your home and we suggest a few days of meals within your budget.', owner('Mohamed', 'FR-03, FR-09'))}
  <div class="grid g2" style="align-items:start">
    <form class="card" id="pf" novalidate>
      <h2>Your household</h2>
      <div class="grid g2" style="gap:10px">
        <div class="field"><label for="hh">People</label><input id="hh" name="household" type="number" min="1" max="20" value="${pref.household || 2}"></div>
        <div class="field"><label for="bu">Budget for the plan (EGP)</label><input id="bu" name="budget" type="number" min="1" value="${pref.budget || 1000}"></div>
      </div>
      <div class="field"><label>Cuisines you like</label><div class="checks">${checks('cuisines', opt.cuisines, pref.cuisines || [])}</div></div>
      <div class="field"><label>Diet</label><div class="checks">${checks('diets', opt.diets, pref.diets || [])}</div></div>
      <div class="field"><label>Allergies to avoid</label><div class="checks">${checks('allergies', opt.allergens, pref.allergies || [])}</div></div>
      <div class="row"><label for="dy" style="margin:0">Days</label><select id="dy" name="days" style="width:90px">${options([1, 2, 3, 4, 5, 6, 7], 3)}</select>
        <button class="btn primary" type="submit">Save and suggest plans</button></div>
      <p class="form-err" role="alert"></p>
    </form>
    <div class="stack" id="sug">
      ${suggested.length ? suggested.map(p => planCard(p, areas)) : html`<div class="empty">Suggested plans show up here.</div>`}
    </div>
  </div>
  <h2 style="margin-top:28px">Repeated orders</h2>
  ${reps.length ? html`<div class="table-wrap"><table><thead><tr><th>Meals</th><th>Days</th><th>How</th><th>State</th><th></th></tr></thead><tbody>
    ${reps.map(r => html`<tr><td>${r.items.map(i => `${i.portions} × ${i.name}`).join(', ')}</td><td>${r.weekdays.map(w => WEEKDAYS[w]).join(', ')}</td>
      <td>${r.option === 'pickup' ? 'Pickup' : 'Delivery, ' + r.area}</td><td>${r.active ? status('confirmed') : status('cancelled')}</td>
      <td>${r.active ? html`<button class="btn sm danger" data-stop="${r.id}">Stop</button>` : ''}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">None yet. Fill your cart and press "Set up repeat".</p>`}
  ${past.length ? html`<h2 style="margin-top:28px">Ordered plans</h2><div class="list card">${past.map(p => html`<div class="row between"><span>${p.name} · ${p.days.length} days · ${money(p.total)}</span><span class="small muted">${dateTime(p.updatedAt)}</span></div>`)}</div>` : ''}
  ${complaints.length ? html`<h2 style="margin-top:28px">My reports</h2><div class="list card">${complaints.map(c => html`<div class="row between"><span>${c.text}</span>${status(c.status)}</div>`)}</div>` : ''}`);
  on(app, 'submit', '#pf', async (e, f) => {
    e.preventDefault(); const d = formData(f), err = $('.form-err', f); err.textContent = '';
    const submit = $('button[type=submit]', f);
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      await put('/ordering/prefs', { household: Number(d.household), budget: Number(d.budget), cuisines: d.cuisines, diets: d.diets, allergies: d.allergies });
      const r = await post('/ordering/plans', { days: Number(d.days) });
      if (!r.plans.length) render($('#sug', app), html`<div class="alert">${r.message}</div>`);
      else { render($('#sug', app), r.plans.map(p => planCard(p, areas))); toast(`${r.plans.length} plan${r.plans.length > 1 ? 's' : ''} ready`); }
    } catch (x) { err.textContent = x.message; }
    finally { submit.disabled = false; }
  });
  on(app, 'submit', '.plan', async (e, f) => {
    e.preventDefault(); const d = formData(f);
    const submit = $('button[type=submit]', f);
    if (submit.disabled) return;
    submit.disabled = true;
    try { const r = await post(`/ordering/plans/${f.dataset.id}/order`, d); toast(`${r.orderIds.length} orders sent to the cooks`); location.hash = '#/orders'; }
    catch (x) { $('.form-err', f).textContent = x.message; submit.disabled = false; }
  });
  on(app, 'change', '.plan', (e, f) => showFor(f));
  on(app, 'click', '[data-stop]', async (e, b) => { await post(`/ordering/recurring/${b.dataset.stop}/stop`); toast('Repeat stopped'); plans({ app }); });
}
const planCard = (p, areas) => html`
  <form class="card plan" data-id="${p.id}">
    <div class="row between"><h3 style="margin:0">${p.name}</h3><b>${money(p.total)}</b></div>
    <p class="small muted">For ${p.household} people · budget ${money(p.budget)}</p>
    <div class="list">${p.days.map(d => html`<div class="row between"><span><b>${day(d.date)}</b> · <a href="#/meal/${d.mealId}">${d.mealName}</a> <span class="muted small">by ${d.cookName}</span></span><span class="small">${money(d.cost)}</span></div>`)}</div>
    <div class="row" style="margin-top:10px">
      <select name="option" style="width:auto" aria-label="Delivery or pickup"><option value="delivery">Delivery</option><option value="pickup">Pickup</option></select>
      <select name="area" data-for="delivery" style="width:auto" aria-label="Area">${options(areas)}</select>
      <button class="btn primary" type="submit">Order this plan</button>
    </div>
    <p class="form-err"></p>
  </form>`;

// FR-15.2 to 15.4 notification history (customer, cook and admin share it)
async function notifications({ app }) {
  const list = (await get('/account/notifications')).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  render(app, html`
  ${head('Notifications', 'Order updates, approvals and alerts.', html`<div class="row">${owner('Mohamed', 'FR-15')}<button class="btn sm" data-read>Mark all as read</button></div>`)}
  ${list.length ? html`<div class="card list">${list.map(n => html`<div class="${n.read ? '' : 'unread'}"><div class="row between"><span class="pill">${n.kind}</span><span class="tiny muted">${dateTime(n.createdAt)}</span></div><p style="margin:6px 0 0">${n.text}</p></div>`)}</div>` : empty('Nothing here yet.')}`);
  on(app, 'click', '[data-read]', async () => { await post('/account/notifications/read'); refreshNav(); notifications({ app }); });
}

export const routes = {
  '/cart': { view: cart, roles: ['customer'] },
  '/orders': { view: myOrders, roles: ['customer'] },
  '/plans': { view: plans, roles: ['customer'] },
  '/notifications': { view: notifications, roles: ['customer', 'cook', 'admin'] },
};
