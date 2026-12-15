// Browse pages: search and filter meals, meal details, cook page, favorites, reviews.
// FR-02 Browse Meals, FR-13 Favorites, FR-14 Ratings and Reviews · owner: Marawan Hazem El Serafy (Product Owner)
import { get, post, del, qs } from '../api.js';
import { html, render, on, $, formData, toast, money, stars, plate, checks, options, empty, head, owner, day, date, raw } from '../ui.js';
import { refreshNav } from '../app.js';

let OPTIONS;
export const loadOptions = async () => (OPTIONS ||= await get('/meal/options'));

export const mealCard = m => html`
  <a class="meal" href="#/meal/${m.id}">
    ${plate(m, m.cook && m.cook.verified ? html`<span class="pill ok tag">Verified cook</span>` : '')}
    <div class="body">
      <div class="name">${m.name}</div>
      <div class="small muted">${m.cook ? m.cook.name : ''} · ${m.cuisine}</div>
      <div class="tags">${(m.dietLabels || []).map(d => html`<span class="pill">${d}</span>`)}</div>
      <div class="meta"><span class="price">${money(m.price)}</span>${stars(m.rating)}</div>
    </div>
  </a>`;

// FR-02.1 Search · FR-02.2 Filter by cuisine · FR-02.3 by price · FR-02.4 by area and diet · FR-02.6 hide my allergens
async function home({ app, user, query }) {
  const opt = await loadOptions();
  const f = Object.fromEntries(query);
  const diets = f.diets ? f.diets.split(',') : [];
  const meals = await get('/meal/meals' + qs({ q: f.q, cuisine: f.cuisine, min: f.min, max: f.max, area: f.area, diets, hideAllergens: f.hideAllergens }));
  render(app, html`
  ${head(user ? `Hungry, ${user.name.split(' ')[0]}?` : 'Home-cooked meals near you', 'Every cook on HomeBite is checked by our team before they can sell.', owner('Marawan', 'FR-02'))}
  <div class="side">
    <form class="card" id="flt" aria-label="Filters">
      <div class="field"><label for="q">Search</label><input id="q" name="q" type="search" placeholder="Koshari, pasta..." value="${f.q || ''}"></div>
      <div class="field"><label for="c">Cuisine</label><select id="c" name="cuisine">${options(opt.cuisines, f.cuisine, 'Any cuisine')}</select></div>
      <div class="field"><label>Price (EGP)</label><div class="row" style="flex-wrap:nowrap"><input name="min" type="number" min="0" placeholder="Min" value="${f.min || ''}" aria-label="Minimum price"><input name="max" type="number" min="0" placeholder="Max" value="${f.max || ''}" aria-label="Maximum price"></div></div>
      <div class="field"><label for="a">Delivery area</label><select id="a" name="area">${options(opt.areas, f.area, 'Any area')}</select></div>
      <div class="field"><label>Diet</label><div class="checks">${checks('diets', opt.diets, diets)}</div></div>
      ${user && user.role === 'customer' ? html`<label class="check"><input type="checkbox" name="hideAllergens" value="1" ${f.hideAllergens ? raw('checked') : ''}>Hide meals with my allergens</label>` : ''}
      <div class="row" style="margin-top:14px"><button class="btn primary" type="submit">Show meals</button><a class="btn ghost" href="#/">Clear</a></div>
    </form>
    <div>
      <p class="small muted" style="margin-top:0">${meals.length} meal${meals.length === 1 ? '' : 's'} found</p>
      ${meals.length ? html`<div class="meals">${meals.map(mealCard)}</div>` : empty('No meals match these filters. Try fewer filters.')}
    </div>
  </div>`);
  on(app, 'submit', '#flt', (e, form) => {
    e.preventDefault(); const d = formData(form);
    const s = new URLSearchParams();
    for (const k of ['q', 'cuisine', 'min', 'max', 'area']) if (d[k]) s.set(k, d[k]);
    if (d.diets.length) s.set('diets', d.diets.join(','));
    if (d.hideAllergens && d.hideAllergens.length) s.set('hideAllergens', '1');
    location.hash = '#/' + (s.toString() ? '?' + s : '');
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
    <div class="stack">
      <div class="card" style="padding:0;overflow:hidden">${plate(m)}</div>
      <div class="card"><h2>Reviews</h2><p>${stars(m.ratings.average)} <span class="muted small">${m.ratings.count} review${m.ratings.count === 1 ? '' : 's'}</span></p>${reviewList(m.ratings.reviews, user)}</div>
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
        <form id="add" class="row" style="margin-top:16px;flex-wrap:nowrap">
          <label for="pp" class="sr" style="margin:0">Portions</label>
          <input id="pp" name="portions" type="number" min="1" max="50" value="1" style="width:90px">
          <button class="btn primary" type="submit" style="flex:1">Add to cart</button>
          <button class="btn" type="button" data-fav="meal" title="Save to favorites">Save</button>
        </form>` : !user ? html`<p style="margin-top:14px"><a class="btn primary" href="#/login?next=${encodeURIComponent('#/meal/' + m.id)}">Log in to order</a></p>` : ''}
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
    </div>
  </div>`);
  on(app, 'submit', '#add', async (e, f) => {
    e.preventDefault(); const portions = Number(formData(f).portions);
    try { await post('/ordering/cart', { mealId: m.id, portions }); }
    catch (err) {
      if (err.status !== 409 || !confirm(err.message + '\n\nReplace your cart with this meal?')) { toast(err.message, true); return; }
      await post('/ordering/cart', { mealId: m.id, portions, replace: true });
    }
    toast(`${portions} × ${m.name} added to cart`); refreshNav();
  });
  bindFav(app, () => ({ kind: 'meal', refId: m.id }));
  bindReport(app);
}

function bindFav(app, what) {
  on(app, 'click', '[data-fav]', async () => { await post('/meal/favorites', what()); toast('Saved to favorites'); });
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
  ${c.menu.length ? html`<div class="meals">${c.menu.map(m => mealCard({ ...m, rating: 0 }))}</div>` : empty('No meals on the menu right now.')}
  <h2 style="margin-top:26px">What customers say</h2>
  <div class="card">${reviewList(c.rating.reviews, user)}</div>`);
  bindFav(app, () => ({ kind: 'cook', refId: c.id }));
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
