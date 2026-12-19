// Cook pages: incoming orders, menu, capacity calendar.
// FR-05 Manage Menu, FR-06 Manage Capacity, FR-07 Handle Orders, FR-16 Availability Calendar · owner: Aly Aldein Hassan (Developer)
import { get, post, put } from '../api.js';
import { html, render, on, $, $$, formData, toast, money, options, checks, empty, head, owner, status, day, dateTime, plate, shrinkImage, WEEKDAYS, raw } from '../ui.js';
import { loadOptions } from './browse.js';

const NEXT = { confirmed: 'preparing', preparing: 'ready', ready: 'completed' };
const NEXT_LABEL = { confirmed: 'Start preparing', preparing: 'Mark ready', ready: 'Mark completed' };

async function banner() {
  const me = await get('/account/me');
  return me.cookStatus && me.cookStatus !== 'approved'
    ? html`<div class="alert" style="margin-bottom:16px">Your kitchen is not verified yet (${me.cookStatus}). You can build your menu now; customers see it after HomeBite approves you. <a href="#/kitchen/verify">Verification</a></div>` : '';
}
const orderItems = o => o.items.map(i => `${i.portions} × ${i.name}`).join(', ');

// FR-07.1 View requests · FR-07.2 Accept · FR-07.3 Reject with reason · FR-07.4 Update status · FR-07.5 Customer history
async function orders({ app, query }) {
  const [{ pending, active }, history, notice] = await Promise.all([get('/ordering/cook/orders'),
    get('/ordering/cook/history' + (query.get('customer') ? '?customer=' + encodeURIComponent(query.get('customer')) : '')), banner()]);
  const card = (o, actions) => html`<article class="card">
    <div class="row between"><b>${o.customerName}</b>${status(o.status)}</div>
    <p class="small muted" style="margin:6px 0">${o.slotLabel} · ${o.option === 'pickup' ? 'Pickup (' + o.window + ')' : 'Delivery to ' + o.area}${o.recurringId ? ' · repeat order' : ''}${o.planId ? ' · meal plan' : ''}</p>
    <p style="margin:0 0 6px">${orderItems(o)}</p>
    ${o.customerPhone ? html`<p class="small" style="margin:0 0 6px">Phone: <a href="tel:${o.customerPhone}">${o.customerPhone}</a>${o.address ? ` · Address: ${o.address}` : ''}</p>` : ''}
    ${o.instructions ? html`<p class="small">Note: “${o.instructions}”</p>` : ''}
    <div class="row between"><b>${money(o.total)}</b><div class="row">${actions}</div></div></article>`;
  render(app, html`
  ${notice}
  ${head('Orders', 'Accept a request to reserve its portions in the slot.', owner('Aly', 'FR-07'))}
  <div class="grid g2" style="align-items:start">
    <section class="stack"><h2>New requests <span class="pill warn">${pending.length}</span></h2>
      ${pending.length ? pending.map(o => card(o, html`<button class="btn sm danger" data-reject="${o.id}">Reject</button><button class="btn sm primary" data-accept="${o.id}">Accept</button>`)) : empty('No new requests.')}</section>
    <section class="stack"><h2>In progress <span class="pill acc">${active.length}</span></h2>
      ${active.length ? active.map(o => card(o, html`<button class="btn sm primary" data-status="${o.id}|${NEXT[o.status]}">${NEXT_LABEL[o.status]}</button>`)) : empty('Nothing cooking right now.')}</section>
  </div>
  <div class="row between" style="margin-top:28px"><h2 style="margin:0">Order history</h2>
    <form id="hf" class="row"><input name="customer" placeholder="Customer name" value="${query.get('customer') || ''}" aria-label="Filter by customer" style="width:200px"><button class="btn sm">Filter</button></form></div>
  ${history.length ? html`<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Date</th><th>Customer</th><th>Meals</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>
    ${history.map(o => html`<tr><td class="nowrap">${o.date}</td><td>${o.customerName}</td><td>${orderItems(o)}</td><td>${status(o.status)}</td><td class="right">${money(o.total)}</td></tr>`)}</tbody></table></div>` : empty('No past orders.')}`);
  on(app, 'click', '[data-accept]', async (e, b) => { await post(`/ordering/cook/orders/${b.dataset.accept}/decision`, { decision: 'accept' }); toast('Accepted. Portions reserved.'); orders({ app, query }); });
  on(app, 'click', '[data-reject]', async (e, b) => {
    const reason = prompt('Why are you rejecting it? The customer will see this.'); if (reason === null) return;
    await post(`/ordering/cook/orders/${b.dataset.reject}/decision`, { decision: 'reject', reason }); toast('Rejected'); orders({ app, query });
  });
  on(app, 'click', '[data-status]', async (e, b) => { const [id, s] = b.dataset.status.split('|'); await post(`/ordering/cook/orders/${id}/status`, { status: s }); toast('Customer notified: ' + s); orders({ app, query }); });
  on(app, 'submit', '#hf', (e, f) => { e.preventDefault(); const c = formData(f).customer; location.hash = '#/kitchen/orders' + (c ? '?customer=' + encodeURIComponent(c) : ''); });
}

const mealForm = (opt, m = {}) => html`
  <div class="grid g2" style="gap:10px">
    <div class="field"><label>Meal name</label><input name="name" value="${m.name || ''}" required></div>
    <div class="field"><label>Price (EGP)</label><input name="price" type="number" min="1" step="0.5" value="${m.price || ''}" required></div>
    <div class="field"><label>Cuisine</label><select name="cuisine">${options(opt.cuisines, m.cuisine, 'Choose')}</select></div>
    <div class="field"><label>Preparation time (minutes)</label><input name="prepMinutes" type="number" min="0" value="${m.prepMinutes ?? 30}"></div>
  </div>
  <div class="field"><label>Description</label><textarea name="description">${m.description || ''}</textarea></div>
  <div class="field"><label>Diet labels</label><div class="checks">${checks('dietLabels', opt.diets, m.dietLabels || [])}</div></div>`;

// FR-05.1 Cook profile · FR-05.2 Photos · FR-05.3 Add meal · FR-05.4 Edit · FR-05.5 Publish / unpublish · FR-05.6 Templates
async function menu({ app }) {
  const [opt, prof, meals, notice] = await Promise.all([loadOptions(), get('/meal/my/profile'), get('/meal/my/meals'), banner()]);
  const live = meals.filter(m => !m.isTemplate), templates = meals.filter(m => m.isTemplate);
  render(app, html`
  ${notice}
  ${head('Menu', 'Add meals, then add the recipe so allergens are declared before publishing.', owner('Aly', 'FR-05'))}
  <div class="side kitchen-menu">
    <section>
      ${live.length ? html`<div class="stack">${live.map(m => html`
        <article class="card kitchen-meal">
          <div style="border-radius:10px;overflow:hidden">${plate(m)}</div>
          <div>
            <div class="row between"><h3 style="margin:0">${m.name}</h3>${m.published ? html`<span class="pill ok">Published</span>` : html`<span class="pill">Draft</span>`}</div>
            <p class="small muted" style="margin:4px 0">${money(m.price)} · ${m.cuisine} · ${m.prepMinutes} min${m.complete ? '' : ' · recipe missing'}</p>
            <div class="row" style="gap:6px">
              <a class="btn sm" href="#/kitchen/recipe/${m.id}">Recipe and allergens</a>
              <button class="btn sm" data-edit="${m.id}">Edit</button>
              <label class="btn sm" style="margin:0">Photo<input type="file" accept="image/png,image/jpeg,image/webp" data-photo="${m.id}" hidden></label>
              ${m.published ? html`<button class="btn sm" data-pub="${m.id}|unpublish">Unpublish</button>` : html`<button class="btn sm primary" data-pub="${m.id}|publish">Publish</button>`}
              <button class="btn sm ghost" data-tpl="${m.id}">Save as template</button>
            </div>
            <form class="ed" data-id="${m.id}" hidden style="margin-top:12px">${mealForm(opt, m)}<p class="form-err"></p><button class="btn primary sm">Save changes</button></form>
          </div>
        </article>`)}</div>` : empty('No meals yet. Add your first one.')}
      ${templates.length ? html`<h2 style="margin-top:24px">Templates</h2><div class="list card">${templates.map(t => html`<div class="row between"><span>${t.name} · ${money(t.price)}</span><button class="btn sm" data-use="${t.id}">Add to menu</button></div>`)}</div>` : ''}
    </section>
    <aside class="stack">
      <form class="card" id="prof">
        <h2>Kitchen profile</h2>
        ${prof.hasProfile ? '' : html`<p class="alert">Create your profile first. Then you can add meals.</p>`}
        <div class="field"><label>Kitchen name</label><input name="kitchenName" value="${prof.kitchenName}" required></div>
        <div class="field"><label>About you</label><textarea name="bio">${prof.bio}</textarea></div>
        <div class="field"><label>Specialties</label><div class="checks">${checks('specialties', opt.cuisines, prof.specialties)}</div></div>
        <div class="field"><label>Areas you serve</label><div class="checks">${checks('serviceAreas', opt.areas, prof.serviceAreas)}</div></div>
        <p class="form-err"></p><button class="btn">Save profile</button>
      </form>
      <form class="card" id="add"><h2>Add a meal</h2>${mealForm(opt)}<p class="form-err"></p><button class="btn primary">Add meal</button></form>
    </aside>
  </div>`);
  const again = () => menu({ app });
  const send = async (f, fn) => { const err = $('.form-err', f); err.textContent = ''; try { await fn(formData(f)); } catch (x) { err.textContent = x.message; } };
  on(app, 'submit', '#prof', (e, f) => { e.preventDefault(); send(f, async d => { await put('/meal/my/profile', d); toast('Profile saved'); again(); }); });
  on(app, 'submit', '#add', (e, f) => { e.preventDefault(); send(f, async d => { const m = await post('/meal/my/meals', d); toast('Meal added. Now add its recipe.'); location.hash = '#/kitchen/recipe/' + m.id; }); });
  on(app, 'submit', '.ed', (e, f) => { e.preventDefault(); send(f, async d => { await put('/meal/my/meals/' + f.dataset.id, d); toast('Saved'); again(); }); });
  on(app, 'click', '[data-edit]', (e, b) => { const f = $(`.ed[data-id="${b.dataset.edit}"]`, app); f.hidden = !f.hidden; });
  on(app, 'click', '[data-pub]', async (e, b) => { const [id, act] = b.dataset.pub.split('|'); await post(`/meal/my/meals/${id}/${act}`); toast(act === 'publish' ? 'Published' : 'Hidden from customers'); again(); });
  on(app, 'click', '[data-tpl]', async (e, b) => { await post(`/meal/my/meals/${b.dataset.tpl}/template`); toast('Template saved'); again(); });
  on(app, 'click', '[data-use]', async (e, b) => { await post(`/meal/my/templates/${b.dataset.use}/use`); toast('Added to your menu as a draft'); again(); });
  on(app, 'change', '[data-photo]', async (e, inp) => {
    const file = inp.files[0]; if (!file) return;
    try { const image = await shrinkImage(file); await put(`/meal/my/meals/${inp.dataset.photo}/photo`, { image }); toast('Photo uploaded'); again(); }
    catch (x) { toast(x.message, true); }
  });
}

// FR-16.1 Working hours · FR-16.2 Slots · FR-16.3 Calendar · FR-16.4 Close a slot · FR-06.1 Daily portions · FR-06.2 Slot limit · FR-06.7 Last portions
async function capacity({ app }) {
  const [cap, meals, notice] = await Promise.all([get('/ordering/cook/capacity'), get('/meal/my/meals'), banner()]);
  const h = cap.hours || { days: [], from: '12:00', to: '20:00', slotHours: 2, maxPortions: 10 };
  const byDay = cap.calendar.reduce((m, s) => ((m[s.date] ||= []).push(s), m), {});
  const live = meals.filter(m => !m.isTemplate);
  const dates = [...new Set(cap.portions.map(p => p.date).concat(Object.keys(byDay)))].sort().slice(0, 7);
  render(app, html`
  ${notice}
  ${head('Capacity', 'Set when you cook and how much. Customers only see open slots with portions left.', owner('Aly', 'FR-06, FR-16'))}
  <div class="grid g2" style="align-items:start">
    <form class="card" id="hrs">
      <h2>Working hours</h2>
      <div class="field"><label>Days</label><div class="checks">${WEEKDAYS.map((w, i) => html`<label class="check"><input type="checkbox" name="days" value="${i}" ${h.days.includes(i) ? raw('checked') : ''}>${w}</label>`)}</div></div>
      <div class="grid g4" style="gap:8px">
        <div><label>From</label><input name="from" type="time" value="${h.from}"></div>
        <div><label>To</label><input name="to" type="time" value="${h.to}"></div>
        <div><label>Slot hours</label><input name="slotHours" type="number" min="1" max="6" value="${h.slotHours}"></div>
        <div><label>Portions / slot</label><input name="maxPortions" type="number" min="1" value="${h.maxPortions}"></div>
      </div>
      <p class="form-err"></p><button class="btn primary" style="margin-top:8px">Save hours and build slots</button>
    </form>
    <form class="card" id="dp">
      <h2>Daily portions per meal</h2>
      <div class="grid g3" style="gap:8px">
        <div><label>Meal</label><select name="mealId">${options(live.map(m => [m.id, m.name]))}</select></div>
        <div><label>Date</label><select name="date">${options(dates.map(d => [d, day(d)]))}</select></div>
        <div><label>Portions</label><input name="portions" type="number" min="0" value="10"></div>
      </div>
      <p class="form-err"></p><button class="btn" style="margin-top:8px">Save portions</button>
      <div class="table-wrap" style="margin-top:12px;max-height:220px;overflow:auto"><table><thead><tr><th>Date</th><th>Meal</th><th class="right">Set</th><th class="right">Booked</th></tr></thead><tbody>
        ${cap.portions.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(0, 30).map(p => html`<tr><td>${day(p.date)}</td><td>${(live.find(m => m.id === p.mealId) || {}).name || p.mealId}</td><td class="right">${p.portions}</td><td class="right">${p.reserved}</td></tr>`)}</tbody></table></div>
    </form>
  </div>
  <div class="row between" style="margin-top:26px"><h2 style="margin:0">Calendar</h2>
    <div class="row small"><span class="pill ok">open</span><span class="pill warn">full</span><span class="pill bad">closed</span><span class="pill acc">last portions</span></div></div>
  <p class="small muted">Click a slot to manage it.</p>
  <div class="cal">${Object.entries(byDay).slice(0, 7).map(([d, list]) => html`<div class="day"><h4>${day(d)}</h4>
    ${list.map(s => html`<button class="s ${s.view === 'closed' ? 'closed' : s.left <= 0 ? 'full' : s.discount ? 'last' : 'open'}" data-slot="${s.id}">${s.start}–${s.end}<br><b>${s.left}</b>/${s.maxPortions} left${s.discount ? ` · -${s.discount}%` : ''}</button>`)}</div>`)}</div>
  <div class="card" id="slotbox" hidden style="margin-top:14px"></div>`);
  const again = () => capacity({ app });
  on(app, 'submit', '#hrs', async (e, f) => { e.preventDefault(); const d = formData(f);
    try { await put('/ordering/cook/hours', { ...d, days: d.days.map(Number), slotHours: Number(d.slotHours), maxPortions: Number(d.maxPortions) }); toast('Hours saved. New slots opened'); again(); }
    catch (x) { $('.form-err', f).textContent = x.message; } });
  on(app, 'submit', '#dp', async (e, f) => { e.preventDefault(); const d = formData(f);
    try { await put('/ordering/cook/portions', { ...d, portions: Number(d.portions) }); toast('Portions saved'); again(); }
    catch (x) { $('.form-err', f).textContent = x.message; } });
  on(app, 'click', '[data-slot]', (e, b) => {
    $$('.s.sel', app).forEach(x => x.classList.remove('sel')); b.classList.add('sel');
    const s = cap.calendar.find(x => x.id === b.dataset.slot), box = $('#slotbox', app); box.hidden = false;
    render(box, html`<div class="row between"><h3 style="margin:0">${day(s.date)} · ${s.start}–${s.end}</h3>${status(s.state === 'closed' ? 'cancelled' : 'confirmed')}</div>
      <p class="small muted">${s.reserved} portions booked of ${s.maxPortions}.</p>
      <div class="row">
        <label style="margin:0">Limit</label><input type="number" min="0" value="${s.maxPortions}" id="lim" style="width:90px"><button class="btn sm" data-act="limit">Save limit</button>
        ${s.state === 'closed' ? html`<button class="btn sm" data-act="open">Open slot</button>` : html`<button class="btn sm danger" data-act="close">Close slot</button>`}
        <label style="margin:0">Discount %</label><input type="number" min="1" max="50" value="${s.discount || 20}" id="disc" style="width:80px"><button class="btn sm" data-act="last">Offer last portions</button>
      </div>`);
    box.dataset.id = s.id;
  });
  on(app, 'click', '#slotbox [data-act]', async (e, b) => {
    const id = $('#slotbox', app).dataset.id, a = b.dataset.act;
    if (a === 'limit') await put(`/ordering/cook/slots/${id}/limit`, { maxPortions: Number($('#lim', app).value) });
    else if (a === 'last') await post(`/ordering/cook/slots/${id}/last`, { discount: Number($('#disc', app).value) });
    else await post(`/ordering/cook/slots/${id}/${a}`);
    toast('Slot updated'); again();
  });
}

export const routes = {
  '/kitchen/orders': { view: orders, roles: ['cook'] },
  '/kitchen/menu': { view: menu, roles: ['cook'] },
  '/kitchen/capacity': { view: capacity, roles: ['cook'] },
};
export { banner };
