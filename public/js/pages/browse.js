// Browse pages: search and filter meals, meal details, cook page, favorites, reviews.
// FR-02 Browse Meals, FR-13 Favorites, FR-14 Ratings and Reviews · owner: Marawan Hazem El Serafy (Product Owner)
import { get, getPublic, post, del, qs } from '../api.js';
import { html, render, on, $, formData, toast, money, stars, plate, checks, options, empty, head, owner, day, date, raw } from '../ui.js';
import { refreshNav } from '../app.js';
import { flyToCart, pop } from '../motion.js';

export const loadOptions = () => get('/meal/options');

// Meal card: big food, rating on the picture, one-tap "+" for customers (adds 1 portion).
export const mealCard = (m, quick = false) => html`
  <a class="meal" href="#/meal/${m.id}">
    ${plate(m, [m.cook && m.cook.verified ? html`<span class="pill ok tag">✓ Verified cook</span>` : '',
      m.rating ? html`<span class="rate">${Number(m.rating).toFixed(1)}</span>` : '',
      quick ? html`<button class="quick" type="button" data-quick="${m.id}" aria-label="Add one ${m.name} to cart"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>` : ''])}
    <div class="body">
      <div class="name">${m.name}</div>
      <div class="small muted">${m.cook ? m.cook.name : ''} · ${m.cuisine}</div>
      <div class="facts" style="margin-top:auto;padding-top:6px"><b>${money(m.price)}</b>${m.prepMinutes ? html`<span class="dot"></span>${m.prepMinutes} min` : ''}${(m.dietLabels || []).slice(0, 1).map(d => html`<span class="dot"></span>${d}`)}</div>
    </div>
  </a>`;

// Add to cart with feedback: a plate flies to the cart, the badge pops. A cart holds one cook, so ask before replacing it.
async function addToCart(m, portions, btn) {
  try { await post('/ordering/cart', { mealId: m.id, portions }); }
  catch (err) {
    if (err.status !== 409 || !confirm(err.message + '\n\nReplace your cart with this meal?')) { toast(err.message, true); return false; }
    await post('/ordering/cart', { mealId: m.id, portions, replace: true });
  }
  refreshNav();
  await flyToCart(btn);
  toast(`${portions} × ${m.name} added to cart`); return true;
}

// Hero plates and cuisine chips use the meal photos (public/img/meals); the label sits next to them, so alt is empty.
const PIC = { All: 'koshari', Koshari: 'koshari', Salad: 'bowl', Basbousa: 'basbousa', Egyptian: 'molokhia', Oriental: 'mahshi', Italian: 'lasagna',
  Asian: 'salad', Healthy: 'bowl', Desserts: 'basbousa', Bakery: 'feteer', Seafood: 'pasta' };
const art = (name, cuisine) => plate(PIC[name] ? { name: '', photo: `/img/meals/${PIC[name]}.jpg` } : { name, cuisine });

// FR-02.1 Search · FR-02.2 Filter by cuisine · FR-02.3 by price · FR-02.4 by area and diet · FR-02.6 hide my allergens
async function home({ app, user, query }) {
  const f = Object.fromEntries(query);
  f.hideAllergens = f.hideAllergens === '1';
  const diets = f.diets ? f.diets.split(',') : [];
  const filters = { q: f.q, cuisine: f.cuisine, min: f.min, max: f.max, area: f.area, diets };
  // Fetch cards and filter choices together. Only allergy filtering needs a session.
  const { options: opt, meals } = f.hideAllergens
    ? await get('/meal/meals' + qs({ ...filters, hideAllergens: 1, includeOptions: 1 }))
    : await getPublic('/meal/browse' + qs(filters));
  const quick = !!user && user.role === 'customer';
  const filtered = ['q', 'cuisine', 'min', 'max', 'area', 'diets', 'hideAllergens'].some(k => f[k]);
  const more = ['min', 'max', 'diets', 'hideAllergens'].filter(k => f[k]).length;
  const link = cuisine => { const s = new URLSearchParams(query); cuisine ? s.set('cuisine', cuisine) : s.delete('cuisine'); return '#/' + (s.toString() ? '?' + s : ''); };
  const cooks = new Set(meals.map(m => m.cook && m.cook.id)).size;
  const top = [...meals].filter(m => m.rating).sort((a, b) => b.rating - a.rating).slice(0, 8);
  render(app, html`
  <form id="flt" aria-label="Search and filters">
    <section class="hero2">
      <div>
        <span class="kicker">Alamein · real home kitchens</span>
        <h1>${user ? `Hungry, ${user.name.split(' ')[0]}?` : 'Home-cooked meals near you'}</h1>
        <p>Every cook on HomeBite is checked by our team before they can sell. Order today, eat like home.</p>
        <div class="search">
          <input id="q" name="q" type="search" placeholder="Search Koshari, pasta, molokhia..." value="${f.q || ''}" aria-label="Search meals">
          <select id="a" name="area" aria-label="Delivery area">${options(opt.areas, f.area, 'Any area')}</select>
          <button class="btn primary" type="submit">Find food</button>
        </div>
        <div class="hero-stats"><span><b>${meals.length}</b>meals today</span><span><b>${cooks}</b>home cooks</span><span><b>Cash</b>on delivery</span></div>
      </div>
      <div class="hero-art" aria-hidden="true"><span class="p1">${art('Koshari', 'Egyptian')}</span><span class="p2">${art('Salad', 'Healthy')}</span><span class="p3">${art('Basbousa', 'Desserts')}</span></div>
    </section>
    <input type="hidden" name="cuisine" value="${f.cuisine || ''}">
    <nav class="chips" aria-label="Cuisines">
      <a class="chip ${!f.cuisine ? 'on' : ''}" href="${link('')}" ${!f.cuisine ? raw('aria-current="page"') : ''}><i>${art('All', '')}</i>All</a>
      ${opt.cuisines.map(c => html`<a class="chip ${f.cuisine === c ? 'on' : ''}" href="${link(c)}" ${f.cuisine === c ? raw('aria-current="page"') : ''}><i>${art(c, c)}</i>${c}</a>`)}
    </nav>
    <details class="filters" ${more ? raw('open') : ''}>
      <summary><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>More filters${more ? html` <span class="badge">${more}</span>` : ''}</summary>
      <div class="card">
        <div class="field"><label>Price (EGP)</label><div class="row" style="flex-wrap:nowrap"><input name="min" type="number" min="0" placeholder="Min" value="${f.min || ''}" aria-label="Minimum price"><input name="max" type="number" min="0" placeholder="Max" value="${f.max || ''}" aria-label="Maximum price"></div></div>
        <div class="field"><label>Diet</label><div class="checks">${checks('diets', opt.diets, diets)}</div></div>
        <div class="field">${quick ? html`<label class="check" style="margin-top:22px"><input type="checkbox" name="hideAllergens" value="1" ${f.hideAllergens ? raw('checked') : ''}>Hide meals with my allergens</label>` : ''}
          <div class="row" style="margin-top:12px"><button class="btn primary sm" type="submit">Apply</button><a class="btn ghost sm" href="#/">Clear all</a></div></div>
      </div>
    </details>
  </form>
  ${!filtered && top.length ? html`<div class="sec"><h2>Top rated this week</h2>${owner('Marawan', 'FR-02, FR-14.3')}</div><div class="rail">${top.map(m => mealCard(m, quick))}</div>` : ''}
  <div class="sec"><h2>${filtered ? `${meals.length} meal${meals.length === 1 ? '' : 's'} found` : 'All meals'}</h2>${filtered ? html`<a href="#/">Clear filters</a>` : owner('Marawan', 'FR-02')}</div>
  ${meals.length ? html`<div class="meals">${meals.map(m => mealCard(m, quick))}</div>` : empty('No meals match these filters. Try fewer filters.', html`<a class="btn primary" href="#/">Show all meals</a>`)}`);
  on(app, 'submit', '#flt', (e, form) => {
    e.preventDefault(); const d = formData(form);
    const s = new URLSearchParams();
    for (const k of ['q', 'cuisine', 'min', 'max', 'area']) if (d[k]) s.set(k, d[k]);
    if (d.diets.length) s.set('diets', d.diets.join(','));
    if (d.hideAllergens && d.hideAllergens.length) s.set('hideAllergens', '1');
    location.hash = '#/' + (s.toString() ? '?' + s : '');
  });
  bindQuick(app, meals);
}

function bindQuick(app, meals) {
  on(app, 'click', '[data-quick]', async (e, b) => {
    e.preventDefault(); e.stopPropagation();
    const m = meals.find(x => x.id === b.dataset.quick); if (!m || b.disabled) return;
    b.disabled = true;
    try {
      if (await addToCart(m, 1, b)) { b.classList.add('done'); pop(b); setTimeout(() => b.classList.remove('done'), 1200); }
    } finally { b.disabled = false; }
  });
}

const reviewList = (reviews, user) => reviews.length ? html`<div class="list">${reviews.map(r => html`
  <div><div class="row between">${stars(r.stars)}<span class="tiny muted">${r.customerName || 'Customer'} · ${date(r.createdAt)}</span></div>
  ${r.text ? html`<p style="margin:6px 0 0">${r.text}</p>` : ''}
  ${user && !r.reported ? html`<button class="btn ghost sm" data-report="${r.id}" style="margin-top:6px">Report review</button>` : ''}</div>`)}</div>` : html`<p class="muted">No reviews yet.</p>`;

// FR-02.5 Meal details (ingredients, allergens, nutrition, portions left, slots) · FR-14.3 show ratings
async function meal({ app, params, user }) {
  const m = await get('/meal/meals/' + params.id);
  const mine = user && user.role === 'customer' ? (user.allergies || []).filter(a => (m.allergens || []).includes(a)) : [];
  render(app, html`
  <p class="small"><a href="#/">All meals</a> / <a href="#/cook/${m.cook.id}">${m.cook.name}</a></p>
  <div class="grid g2" style="align-items:start">
    <div class="stack meal-pic">
      <div class="meal-hero card" style="padding:0">${plate(m, m.cook.verified ? html`<span class="pill ok tag">✓ Verified cook</span>` : '')}</div>
    </div>
    <div class="stack">
      <div class="card">
        <div class="row between"><span class="kicker">${m.cuisine}</span>${owner('Marawan', 'FR-02.5')}</div>
        <h1>${m.name}</h1>
        <p class="muted">${m.description}</p>
        <div class="row between"><span class="price" style="font-size:22px">${money(m.price)}</span><span class="small muted">Ready in about ${m.prepMinutes} min</span></div>
        <div class="tags" style="margin-top:10px">${(m.dietLabels || []).map(d => html`<span class="pill">${d}</span>`)}</div>
        ${mine.length ? html`<div class="alert bad" style="margin-top:12px">Contains ${mine.join(', ')}, which is in your allergy list.</div>` : ''}
        ${user && user.role === 'customer' ? html`
        <form id="add" class="addbar">
          <div class="stepper"><button type="button" data-step="-1" aria-label="One less">−</button><label for="pp" class="sr" style="margin:0">Portions</label><input id="pp" name="portions" type="number" min="1" max="50" value="1"><button type="button" data-step="1" aria-label="One more">+</button></div>
          <button class="btn primary" type="submit" ${m.slots.length ? '' : raw('disabled')}><span>Add to cart</span><span id="addTotal">${money(m.price)}</span></button>
          <button class="btn icon-fav" type="button" data-fav="meal" title="Save to favorites" aria-label="Save to favorites"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/></svg></button>
        </form>${m.slots.length ? '' : html`<p class="small muted">This kitchen is not taking orders right now.</p>`}` : !user ? html`<p style="margin-top:14px"><a class="btn primary" href="#/login?next=${encodeURIComponent('#/meal/' + m.id)}">Log in to order</a></p>` : ''}
      </div>
      <div class="card">
        <h3>What is inside</h3>
        <p>${m.ingredients.length ? m.ingredients.join(', ') : 'The cook has not listed the ingredients yet.'}</p>
        <p><b>Allergens:</b> ${m.allergens.length ? m.allergens.join(', ') : 'none declared'}</p>
        ${m.crossContact ? html`<p class="small muted">${m.crossContact}</p>` : ''}
        <p class="small muted" style="margin:0">About ${m.nutrition.kcalPerPortion} kcal per portion. ${m.nutrition.note}</p>
      </div>
      <div class="card">
        <h3>Portions left</h3>
        <div class="slots">${m.portionsLeft.map(p => html`<span class="slot" style="cursor:default">${day(p.date)}<br><b>${p.left}</b> left</span>`)}</div>
        <h3 style="margin-top:14px">Next open time slots</h3>
        <div class="slots">${m.slots.length ? m.slots.map(s => html`<span class="slot" style="cursor:default">${day(s.date)} ${s.start}${s.discount ? html` <span class="pill acc">-${s.discount}%</span>` : ''}</span>`) : html`<span class="muted">No open slots this week.</span>`}</div>
      </div>
      <div class="card"><h2>Reviews</h2><p>${stars(m.ratings.average)} <span class="muted small">${m.ratings.count} review${m.ratings.count === 1 ? '' : 's'}</span></p>${reviewList(m.ratings.reviews, user)}</div>
    </div>
  </div>`);
  const pp = $('#pp', app), sum = () => { const t = $('#addTotal', app); if (t) { t.textContent = money(m.price * Math.max(1, Number(pp.value) || 1)); pop(t, 'bump'); } };
  on(app, 'click', '[data-step]', (e, b) => { pp.value = Math.min(50, Math.max(1, (Number(pp.value) || 1) + Number(b.dataset.step))); sum(); });
  on(app, 'input', '#pp', sum);
  on(app, 'submit', '#add', async (e, f) => {
    e.preventDefault();
    const button = e.submitter || $('[type=submit]', f);
    if (button.disabled) return;
    button.disabled = true;
    try { await addToCart(m, Number(formData(f).portions), button); }
    finally { button.disabled = false; }
  });
  bindFav(app, () => ({ kind: 'meal', refId: m.id }));
  bindReport(app);
}

function bindFav(app, what) {
  on(app, 'click', '[data-fav]', async (e, b) => { await post('/meal/favorites', what()); b.classList.add('faved'); pop(b); toast('Saved to favorites'); });
}
function bindReport(app) {
  on(app, 'click', '[data-report]', async (e, b) => { await post(`/meal/reviews/${b.dataset.report}/report`); b.replaceWith('Reported. An admin will check it.'); });
}

async function cook({ app, params, user }) {
  const c = await get('/meal/cooks/' + params.id);
  render(app, html`
  <div class="card" style="margin-bottom:18px">
    <div class="row between">
      <div><span class="kicker">Home cook</span><h1 style="margin-bottom:4px">${c.kitchenName}</h1>
        <p class="muted" style="margin:0">${c.bio}</p></div>
      <div class="stack right">${c.verified ? html`<span class="pill ok">Verified cook</span>` : html`<span class="pill warn">Not verified yet</span>`}
        <div>${stars(c.rating.average)} <span class="small muted">${c.rating.count} reviews</span></div>
        ${user && user.role === 'customer' ? html`<button class="btn sm" data-fav="cook">Save cook</button>` : ''}</div>
    </div>
    <p class="small muted" style="margin:10px 0 0">Delivers to ${c.serviceAreas.join(', ') || 'no area yet'} · Specialties: ${c.specialties.join(', ') || 'not set'}</p>
  </div>
  <h2>Menu</h2>
  ${c.menu.length ? html`<div class="meals">${c.menu.map(m => mealCard({ ...m, rating: 0, cook: { name: c.kitchenName, verified: c.verified } }, user && user.role === 'customer'))}</div>` : empty('No meals on the menu right now.')}
  <h2 style="margin-top:26px">What customers say</h2>
  <div class="card">${reviewList(c.rating.reviews, user)}</div>`);
  bindFav(app, () => ({ kind: 'cook', refId: c.id }));
  bindQuick(app, c.menu.map(m => ({ ...m, cook: { name: c.kitchenName } })));
  bindReport(app);
}

// FR-13.1 Save meal · FR-13.2 Save cook · FR-13.3 View favorites · FR-13.4 Remove
async function favorites({ app }) {
  const list = await get('/meal/favorites');
  const meals = list.filter(f => f.kind === 'meal'), cooks = list.filter(f => f.kind === 'cook');
  render(app, html`
  ${head('Favorites', 'Meals and cooks you saved.', owner('Marawan', 'FR-13'))}
  <h2>Meals</h2>
  ${meals.length ? html`<div class="meals">${meals.map(f => html`<div class="meal">${plate(f)}<div class="body"><a class="name" href="#/meal/${f.refId}">${f.name}</a>
    <div class="meta"><span class="price">${f.price != null ? money(f.price) : 'No longer listed'}</span><button class="btn sm danger" data-del="${f.id}">Remove</button></div></div></div>`)}</div>` : empty('No saved meals yet. Open a meal and press Save.')}
  <h2 style="margin-top:24px">Cooks</h2>
  ${cooks.length ? html`<div class="list card">${cooks.map(f => html`<div class="row between"><a href="#/cook/${f.refId}">${f.name}</a><button class="btn sm danger" data-del="${f.id}">Remove</button></div>`)}</div>` : empty('No saved cooks yet.')}`);
  on(app, 'click', '[data-del]', async (e, b) => { await del('/meal/favorites/' + b.dataset.del); toast('Removed'); favorites({ app }); });
}

export const routes = {
  '/': { view: home },
  '/meal/:id': { view: meal },
  '/cook/:id': { view: cook },
  '/favorites': { view: favorites, roles: ['customer'] },
};
