// Trust and delivery pages: cook verification, delivery settings, and every admin page.
// FR-11 Cook Verification, FR-12 Complaints and Moderation, FR-17 Delivery and Pickup, FR-19 Disclosure Review
// owner: Youssef Islam Elsayeh (Developer)
import { get, post, put } from '../api.js';
import { html, render, on, $, $$, formData, toast, money, options, empty, head, owner, status, dateTime, date } from '../ui.js';
import { loadOptions } from './browse.js';

// Keep conflicting controls disabled together until the server confirms a decision.
async function perform(button, action) {
  const card = button.closest('article');
  const buttons = card ? $$('button', card) : [button];
  buttons.forEach(b => { b.disabled = true; });
  try { await action(); }
  catch (err) { toast(err.message, true); }
  finally { buttons.forEach(b => { b.disabled = false; }); }
}

function removeReviewed(button, message) {
  const card = button.closest('article'), stack = card.parentElement;
  card.remove();
  if (!stack.childElementCount) render(stack, empty(message));
}

// FR-11.1 Submit documents (the demo keeps the file name and type, not the file itself)
async function verify({ app }) {
  renderVerification(app, await get('/account/verification'));
}

function renderVerification(app, v) {
  const latest = v.applications[0]; // newest first
  render(app, html`
  ${head('Verification', 'HomeBite checks every cook before customers can see the menu.', owner('Youssef', 'FR-11'))}
  <div class="grid g2" style="align-items:start">
    <div class="card">
      <h2>Status: ${status(v.status)}</h2>
      ${v.status === 'approved' ? html`<p>Your kitchen is verified. Customers see the green badge on your meals.</p>` : ''}
      ${v.status === 'rejected' && latest ? html`<div class="alert bad">Rejected: ${latest.reason}. Fix it and send again.</div>` : ''}
      ${v.applications.length ? html`<div class="list">${v.applications.map(a => html`<div><div class="row between"><span>${date(a.createdAt)}</span>${status(a.status)}</div>
        <p class="small muted" style="margin:4px 0 0">${a.docs.map(d => d.name).join(', ')}</p></div>`)}</div>` : html`<p class="muted">You have not sent documents yet.</p>`}
    </div>
    ${v.status === 'approved' || v.status === 'pending' ? '' : html`
    <form class="card" id="vf">
      <h2>Send documents</h2>
      <div class="field"><label for="id">National ID card</label><input id="id" type="file" name="IdCard" accept=".pdf,.jpg,.jpeg,.png" required><p class="hint">PDF, JPG or PNG.</p></div>
      <div class="field"><label for="hc">Health certificate</label><input id="hc" type="file" name="HealthCertificate" accept=".pdf,.jpg,.jpeg,.png" required></div>
      <p class="form-err"></p><button class="btn primary">Send for review</button>
    </form>`}
  </div>`);
  on(app, 'submit', '#vf', async (e, f) => {
    e.preventDefault();
    const docs = $$('input[type=file]', f).map(i => ({ type: i.name, name: i.files[0] ? i.files[0].name : '' }));
    const submit = $('button', f);
    submit.disabled = true;
    try {
      const sent = await post('/account/verification', { docs });
      toast('Sent. An admin will review it.');
      renderVerification(app, { status: sent.status, applications: [sent, ...v.applications] });
    } catch (x) { $('.form-err', f).textContent = x.message; }
    finally { submit.disabled = false; }
  });
}

// FR-17.2 Pickup windows and address · FR-17.3 Delivery areas and fees
async function delivery({ app }) {
  const [opt, s] = await Promise.all([loadOptions(), get('/ordering/cook/delivery')]);
  const row = (a = {}) => html`<div class="grid ar" style="grid-template-columns:minmax(0,1fr) 120px 40px;gap:6px;margin-bottom:6px">
    <select name="area" aria-label="Area">${options(opt.areas.concat(a.area && !opt.areas.includes(a.area) ? [a.area] : []), a.area, 'Choose area')}</select>
    <input name="fee" type="number" min="0" step="0.01" required value="${a.fee ?? 20}" aria-label="Fee"><button type="button" class="btn sm ghost" data-rm aria-label="Remove">×</button></div>`;
  render(app, html`
  ${head('Delivery and pickup', 'Customers choose one of these at checkout. The fee is added to the total.', owner('Youssef', 'FR-17'))}
  <div class="grid g2" style="align-items:start">
    <form class="card" id="pk">
      <h2>Pickup</h2>
      <div class="field"><label for="pa">Pickup address</label><input id="pa" name="pickupAddress" value="${s.pickupAddress || ''}"><p class="hint">Customers see it only after you accept their order.</p></div>
      <div class="field"><label for="pw">Pickup windows, one per line</label><textarea id="pw" name="windows" placeholder="Daily 16:00-20:00">${(s.pickupWindows || []).join('\n')}</textarea></div>
      <p class="form-err"></p><button class="btn primary">Save pickup</button>
    </form>
    <form class="card" id="dl">
      <h2>Delivery areas</h2>
      <div class="grid" style="grid-template-columns:minmax(0,1fr) 120px 40px;gap:6px"><span class="tiny muted">Area</span><span class="tiny muted">Fee (EGP)</span></div>
      <div id="rows">${(s.deliveryAreas.length ? s.deliveryAreas : [{}]).map(row)}</div>
      <button type="button" class="btn sm" data-add>Add area</button>
      <p class="form-err"></p><button class="btn primary">Save areas</button>
    </form>
  </div>`);
  on(app, 'click', '[data-add]', () => { const d = document.createElement('div'); render(d, row()); $('#rows', app).append(d.firstElementChild); });
  on(app, 'click', '[data-rm]', (e, b) => b.closest('.ar').remove());
  on(app, 'submit', '#pk', async (e, f) => { e.preventDefault(); const d = formData(f);
    $('.form-err', f).textContent = '';
    try { await put('/ordering/cook/delivery/pickup', { pickupAddress: d.pickupAddress, windows: d.windows.split('\n').map(x => x.trim()).filter(Boolean) }); toast('Pickup saved'); }
    catch (x) { $('.form-err', f).textContent = x.message; } });
  on(app, 'submit', '#dl', async (e, f) => { e.preventDefault();
    $('.form-err', f).textContent = '';
    const areas = $$('.ar', f).map(r => ({ area: $('[name=area]', r).value, fee: Number($('[name=fee]', r).value) })).filter(a => a.area);
    try { await put('/ordering/cook/delivery/areas', { areas }); toast('Delivery areas saved'); }
    catch (x) { $('.form-err', f).textContent = x.message; } });
}

// FR-12.4 Suspend account · FR-12.5 Platform summary · FR-09.3 run the scheduler by hand
async function overview({ app }) {
  const s = await get('/account/admin/summary');
  render(app, html`
  ${head('Admin', 'Keep HomeBite safe: check cooks, review disclosures, handle complaints.', owner('Youssef', 'FR-12.5'))}
  <div class="grid g4">
    <a class="stat" href="#/admin/applications" style="text-decoration:none;color:inherit"><b>${s.pendingApplications}</b><span>Cooks waiting for a check</span></a>
    <a class="stat" href="#/admin/disclosures" style="text-decoration:none;color:inherit"><b>${s.pendingDisclosures}</b><span>Recipe changes to review</span></a>
    <a class="stat" href="#/admin/complaints" style="text-decoration:none;color:inherit"><b>${s.openComplaints}</b><span>Open complaints</span></a>
    <div class="stat"><b>${s.customers} / ${s.cooks}</b><span>Customers / cooks · <span data-suspended>${s.suspended}</span> suspended</span></div>
  </div>
  <div class="row between" style="margin-top:24px"><h2 style="margin:0">Users</h2><button class="btn sm" data-sched>Run repeat-order scheduler now</button></div>
  <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>State</th><th></th></tr></thead><tbody>
    ${s.users.map(u => html`<tr><td>${u.name}</td><td>${u.email}</td><td>${u.role}</td><td class="nowrap">${date(u.createdAt)}</td>
      <td data-state>${u.suspended ? html`<span class="pill bad">suspended</span>` : html`<span class="pill ok">active</span>`}</td>
      <td>${u.role === 'admin' ? '' : html`<button class="btn sm ${u.suspended ? '' : 'danger'}" data-susp="${u.id}|${u.suspended ? 0 : 1}">${u.suspended ? 'Restore' : 'Suspend'}</button>`}</td></tr>`)}</tbody></table></div>`);
  on(app, 'click', '[data-susp]', async (e, b) => { const [id, v] = b.dataset.susp.split('|');
    if (v === '1' && !confirm('Suspend this account? They cannot log in until restored.')) return;
    await perform(b, async () => {
      const { suspended } = await put(`/account/admin/users/${id}/suspend`, { suspended: v === '1' });
      render($('[data-state]', b.closest('tr')), suspended ? html`<span class="pill bad">suspended</span>` : html`<span class="pill ok">active</span>`);
      b.dataset.susp = id + '|' + (suspended ? 0 : 1);
      b.textContent = suspended ? 'Restore' : 'Suspend';
      b.classList.toggle('danger', !suspended);
      $('[data-suspended]', app).textContent = $$('[data-susp$="|0"]', app).length;
      toast(suspended ? 'Suspended' : 'Restored');
    });
  });
  on(app, 'click', '[data-sched]', (e, b) => perform(b, async () => {
    const r = await post('/ordering/admin/scheduler');
    toast(`Scheduler ran: ${r.created.length} new orders`);
  }));
}

// FR-11.2 Review documents · FR-11.3 Approve (badge) · FR-11.4 Reject with reason
async function applications({ app }) {
  const list = await get('/account/admin/applications');
  render(app, html`${head('Cook checks', 'Approve a cook to give the verified badge and let their menu go live.', owner('Youssef', 'FR-11.2 to 11.4'))}
  ${list.length ? html`<div class="stack">${list.map(a => html`<article class="card">
    <div class="row between"><b>${a.cook || a.cookId}</b><span class="small muted">${dateTime(a.createdAt)}</span></div>
    <ul>${a.docs.map(d => html`<li>${d.type === 'IdCard' ? 'National ID' : 'Health certificate'}: ${d.name}</li>`)}</ul>
    <div class="row"><button class="btn primary sm" data-app="${a.id}|approve">Approve</button><button class="btn danger sm" data-app="${a.id}|reject">Reject</button></div></article>`)}</div>` : empty('No cooks waiting.')}`);
  on(app, 'click', '[data-app]', async (e, b) => { const [id, decision] = b.dataset.app.split('|');
    let reason = ''; if (decision === 'reject') { reason = prompt('Reason for the cook:'); if (!reason) return; }
    await perform(b, async () => {
      await post('/account/admin/applications/' + id, { decision, reason });
      removeReviewed(b, 'No cooks waiting.');
      toast(decision === 'approve' ? 'Approved. Badge given.' : 'Rejected');
    });
  });
}

const lines = x => x.lines.map(l => `${l.ingredient} ${l.qty}${l.unit}`).join(', ');
// FR-19.2 List flagged changes · FR-19.3 Approve · FR-19.4 Return with comment · FR-19.6 alert fans with allergies
async function disclosures({ app }) {
  const list = await get('/meal/admin/disclosures');
  render(app, html`${head('Disclosure changes', 'A published meal changed its ingredients or allergens. Approve it before customers see it.', owner('Youssef', 'FR-19'))}
  ${list.length ? html`<div class="stack">${list.map(d => html`<article class="card">
    <div class="row between"><b>${d.meal || d.mealId}</b><span class="small muted">${d.cook || ''} · ${dateTime(d.createdAt)}</span></div>
    <div class="table-wrap" style="margin:10px 0"><table><thead><tr><th></th><th>Before</th><th>After</th></tr></thead><tbody>
      <tr><td>Ingredients</td><td>${lines(d.before)}</td><td>${lines(d.after)}</td></tr>
      <tr><td>Allergens</td><td>${d.before.allergens.join(', ') || 'none'}</td><td><b>${d.after.allergens.join(', ') || 'none'}</b></td></tr>
      <tr><td>Cross-contact</td><td>${d.before.crossContact}</td><td>${d.after.crossContact}</td></tr></tbody></table></div>
    <div class="row"><button class="btn primary sm" data-ok="${d.id}">Approve and alert customers</button><button class="btn sm" data-ret="${d.id}">Return to cook</button></div></article>`)}</div>` : empty('Nothing to review.')}`);
  on(app, 'click', '[data-ok], [data-ret]', (e, b) => perform(b, async () => {
    if (b.dataset.ok) {
      await post(`/meal/admin/disclosures/${b.dataset.ok}/approve`);
      toast('Disclosure change approved.');
    } else {
      const comment = prompt('What should the cook fix?');
      if (!comment) return;
      await post(`/meal/admin/disclosures/${b.dataset.ret}/return`, { comment });
      toast('Returned to the cook');
    }
    removeReviewed(b, 'Nothing to review.');
  }));
}

// FR-12.2 View complaints · FR-12.3 Update status (the customer is notified)
async function complaints({ app }) {
  const list = (await get('/account/admin/complaints')).sort((a, b) => (a.status === 'resolved') - (b.status === 'resolved'));
  render(app, html`${head('Complaints', 'Changing the status notifies the customer.', owner('Youssef', 'FR-12.2, FR-12.3'))}
  ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Customer</th><th>Cook</th><th>Problem</th><th>Status</th></tr></thead><tbody>
    ${list.map(c => html`<tr><td class="nowrap">${date(c.createdAt)}</td><td>${c.customerName}</td><td>${c.cookName}</td><td>${c.text}<div class="tiny muted">${c.orderId}</div></td>
      <td><select data-cs="${c.id}" aria-label="Status">${options(['open', 'in progress', 'resolved'], c.status)}</select></td></tr>`)}</tbody></table></div>` : empty('No complaints.')}`);
  on(app, 'change', '[data-cs]', async (e, s) => {
    const complaint = list.find(c => c.id === s.dataset.cs);
    s.disabled = true;
    try {
      const saved = await put('/account/admin/complaints/' + complaint.id, { status: s.value });
      complaint.status = saved.status;
      toast('Status saved. Customer notified.');
    } catch (error) {
      s.value = complaint.status;
      toast(error.message, true);
    } finally { s.disabled = false; }
  });
}

// FR-14.4 Moderate reported reviews
async function reviews({ app }) {
  const list = await get('/meal/admin/reviews');
  render(app, html`${head('Reported reviews', 'Hide a review that breaks the rules. It stops counting in the rating.', owner('Youssef', 'FR-14.4'))}
  ${list.length ? html`<div class="stack">${list.map(r => html`<article class="card"><div class="row between"><b>${r.meal || r.mealId}</b>${r.hidden ? html`<span class="pill bad">hidden</span>` : status('pending')}</div>
    <p style="margin:8px 0">${'★'.repeat(r.stars)} “${r.text}”</p><p class="small muted">${r.customerName || ''} · ${date(r.createdAt)}</p>
    <div class="row">${r.hidden ? html`<button class="btn sm" data-hide="${r.id}|0">Show again</button>` : html`<button class="btn sm danger" data-hide="${r.id}|1">Hide review</button>`}</div></article>`)}</div>` : empty('No reported reviews.')}`);
  on(app, 'click', '[data-hide]', (e, b) => perform(b, async () => {
    const [id, v] = b.dataset.hide.split('|');
    const saved = await put('/meal/admin/reviews/' + id, { hidden: v === '1' });
    if (saved.hidden) {
      const badge = $('.pill', b.closest('article'));
      badge.className = 'pill bad';
      badge.textContent = 'hidden';
      b.classList.remove('danger');
      b.dataset.hide = id + '|0';
      b.textContent = 'Show again';
    } else removeReviewed(b, 'No reported reviews.');
    toast(saved.hidden ? 'Hidden' : 'Visible again');
  }));
}

// FR-19.5 Decision log (cook checks and disclosures)
async function decisions({ app }) {
  const list = await get('/meal/admin/decisions');
  render(app, html`${head('Decision log', 'Every admin decision, newest first.', owner('Youssef', 'FR-19.5'))}
  ${list.length ? html`<div class="table-wrap"><table><thead><tr><th>When</th><th>Kind</th><th>Item</th><th>Decision</th><th>Comment</th></tr></thead><tbody>
    ${list.map(d => html`<tr><td class="nowrap">${dateTime(d.at)}</td><td>${d.kind}</td><td class="tiny">${d.refId}</td><td>${status(d.decision === 'approve' ? 'approved' : d.decision === 'return' ? 'returned' : 'rejected')}</td><td>${d.comment}</td></tr>`)}</tbody></table></div>` : empty('No decisions yet.')}`);
}

export const routes = {
  '/kitchen/verify': { view: verify, roles: ['cook'] },
  '/kitchen/delivery': { view: delivery, roles: ['cook'] },
  '/admin': { view: overview, roles: ['admin'] },
  '/admin/applications': { view: applications, roles: ['admin'] },
  '/admin/disclosures': { view: disclosures, roles: ['admin'] },
  '/admin/complaints': { view: complaints, roles: ['admin'] },
  '/admin/reviews': { view: reviews, roles: ['admin'] },
  '/admin/decisions': { view: decisions, roles: ['admin'] },
};
