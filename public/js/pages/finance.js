// Cook money pages: recipe and allergens, ingredient costs and meal profit, sales report.
// FR-08 Meal Profit, FR-10 Ingredients and Allergens, FR-18 Ingredient Costs, FR-20 Sales Report · owner: Loay Ashraf Elbezry (Developer)
import { get, put, qs } from '../api.js';
import { html, render, on, $, $$, formData, toast, money, options, checks, empty, head, owner, status, dateTime, raw } from '../ui.js';
import { loadOptions } from './browse.js';
import { banner } from './kitchen.js';

const line = (units, l = {}) => html`<div class="grid ln">
  <input name="ingredient" value="${l.ingredient || ''}" placeholder="e.g. rice" aria-label="Ingredient">
  <input name="qty" type="number" min="0" step="any" value="${l.qty || ''}" placeholder="Qty" aria-label="Quantity">
  <select name="unit" aria-label="Unit">${options(units, l.unit || 'g')}</select>
  <button type="button" class="btn sm ghost" data-rm aria-label="Remove line">×</button></div>`;

// FR-10.1 Ingredients · FR-10.2 Portions · FR-10.3 Allergens · FR-10.4 Cross-contact · FR-10.5/10.6 Calories · FR-19.1 changes wait for admin
async function recipe({ app, params }) {
  const [opt, r, meals] = await Promise.all([loadOptions(), get(`/meal/my/meals/${params.id}/recipe`), get('/meal/my/meals')]);
  const meal = meals.find(m => m.id === params.id) || { name: 'Meal' };
  const last = r.changes.at(-1);
  const editing = last && last.status !== 'approved';
  const rc = editing ? { ...r.recipe, ...last.after } : r.recipe;
  render(app, html`
  <p class="small"><a href="#/kitchen/menu">Menu</a> / ${meal.name}</p>
  ${head('Recipe and allergens: ' + meal.name, 'Customers see the ingredients and allergens. Calories are estimated from the list.', owner('Loay', 'FR-10'))}
  ${rc.locked ? html`<div class="alert" style="margin-bottom:14px">This meal was published. Changes to ingredients or allergens go to an admin first (FR-19); the meal page keeps the approved version until then.</div>` : ''}
  ${last && last.status !== 'approved' ? html`<div class="alert ${last.status === 'returned' ? 'bad' : ''}" style="margin-bottom:14px">Your last change is ${last.status}.${last.comment ? ' Admin note: ' + last.comment : ''}</div>` : ''}
  <form class="grid g2" id="rf" style="align-items:start">
    <div class="card">
      <h2>Ingredients for the whole batch</h2>
      <div id="lines">${(rc.lines.length ? rc.lines : [{}]).map(l => line(opt.units, l))}</div>
      <button type="button" class="btn sm" data-addline>Add ingredient</button>
      <div class="field" style="margin-top:14px"><label for="py">This batch makes how many portions?</label><input id="py" name="portionsYield" type="number" min="1" value="${rc.portionsYield || 1}" style="width:120px"></div>
      <p class="small muted">${editing ? 'Currently published estimate' : 'Estimated'} <b>${rc.kcalPerPortion || 0} kcal</b> per portion. ${r.nutrition.note}</p>
    </div>
    <div class="card">
      <h2>Allergens</h2>
      <div class="checks">${checks('allergens', opt.allergens, rc.allergens)}<label class="check"><input type="checkbox" name="allergens" value="none" ${rc.allergens.includes('none') ? raw('checked') : ''}>None of these</label></div>
      <div class="field" style="margin-top:14px"><label for="cc">Cross-contact note</label><textarea id="cc" name="crossContact" placeholder="Made in a kitchen that also handles nuts.">${rc.crossContact}</textarea></div>
      <p class="form-err"></p>
      <button class="btn primary">Save recipe</button>
      ${r.changes.length ? html`<h3 style="margin-top:18px">Change history</h3><div class="list">${r.changes.map(c => html`<div class="row between small"><span>${dateTime(c.createdAt)}</span>${status(c.status)}</div>`)}</div>` : ''}
    </div>
  </form>`);
  on(app, 'click', '[data-addline]', () => $('#lines', app).insertAdjacentHTML('beforeend', toHtml(line(opt.units))));
  on(app, 'click', '[data-rm]', (e, b) => b.closest('.ln').remove());
  on(app, 'change', '[name=allergens]', (e, box) => {
    if (box.checked) for (const other of $$('[name=allergens]', app)) {
      if (other !== box && (box.value === 'none' || other.value === 'none')) other.checked = false;
    }
  });
  on(app, 'submit', '#rf', async (e, f) => {
    e.preventDefault(); const err = $('.form-err', f); err.textContent = '';
    const lines = $$('.ln', f).map(el => ({ ingredient: $('[name=ingredient]', el).value, qty: Number($('[name=qty]', el).value), unit: $('[name=unit]', el).value })).filter(l => l.ingredient.trim());
    const d = formData(f);
    try {
      const res = await put(`/meal/my/meals/${params.id}/recipe`, { lines, portionsYield: Number(d.portionsYield), allergens: d.allergens, crossContact: d.crossContact });
      toast(res.flagged ? 'Sent to an admin for approval' : 'Recipe saved'); recipe({ app, params });
    } catch (x) { err.textContent = x.message; }
  });
}
const toHtml = v => { const d = document.createElement('div'); render(d, v); return d.innerHTML; };

// FR-18.1 Unit cost · FR-18.2 Units · FR-18.3 Recipe cost · FR-18.4 Recalculate · FR-08.1 to 08.5 cost lines and profit
async function costs({ app, query }) {
  const selected = query.get('meal');
  const [opt, list, meals, notice, selectedProfit] = await Promise.all([loadOptions(), get('/meal/my/costs'),
    get('/meal/my/meals'), banner(), selected && get(`/meal/my/meals/${encodeURIComponent(selected)}/profit`)]);
  const live = meals.filter(m => !m.isTemplate);
  const pick = selected || live[0]?.id;
  const p = selectedProfit || (pick ? await get(`/meal/my/meals/${pick}/profit`) : null);
  const amt = l => (p.lines.find(x => x.label === l) || {}).amount || 0;
  render(app, html`
  ${notice}
  ${head('Costs and profit', 'Enter what you pay for each ingredient. Every recipe that uses it is recalculated.', owner('Loay', 'FR-08, FR-18'))}
  <div class="grid g2" style="align-items:start">
    <div class="card">
      <h2>Ingredient prices</h2>
      <form id="uc" class="grid">
        <div><label>Ingredient</label><input name="ingredient" list="ings" required></div>
        <div><label>Cost (EGP)</label><input name="cost" type="number" min="0" step="0.01" required></div>
        <div><label>Per</label><select name="unit">${options(opt.costUnits)}</select></div>
        <button class="btn primary">Save</button>
      </form>
      <datalist id="ings">${list.map(c => html`<option value="${c.ingredient}">`)}</datalist>
      <p class="form-err" id="ucerr"></p>
      <div class="table-wrap" style="max-height:340px;overflow:auto"><table><thead><tr><th>Ingredient</th><th class="right">Cost</th></tr></thead><tbody>
        ${list.slice().sort((a, b) => a.ingredient.localeCompare(b.ingredient)).map(c => html`<tr><td>${c.ingredient}</td><td class="right">${money(c.cost)} / ${c.unit}</td></tr>`)}</tbody></table></div>
    </div>
    <div class="card">
      <div class="row between"><h2 style="margin:0">Profit per portion</h2>
        <select id="mp" style="width:auto" aria-label="Meal">${options(live.map(m => [m.id, m.name]), pick)}</select></div>
      ${p ? html`
        <div class="table-wrap" style="margin-top:12px"><table><tbody>
          <tr><td>Selling price</td><td class="right"><b>${money(p.price)}</b></td></tr>
          ${p.lines.map(l => html`<tr><td>${l.label}</td><td class="right">-${money(l.amount)}</td></tr>`)}
          <tr><td><b>Profit</b></td><td class="right"><b style="color:${p.profit >= 0 ? 'var(--ok)' : 'var(--bad)'}">${money(p.profit)}</b></td></tr></tbody></table></div>
        ${p.missing.length ? html`<p class="alert" style="margin-top:10px">No price yet for: ${p.missing.join(', ')}. Add them on the left.</p>` : ''}
        <p class="small muted" style="margin-top:10px">Recipe cost ${money(p.recipe.total)} for ${p.recipe.portions} portions = ${money(p.recipe.perPortion)} each.</p>
        <form id="mc" class="row" style="align-items:end">
          <div><label>Packaging / portion</label><input name="packaging" type="number" min="0" step="0.5" value="${amt('Packaging')}" style="width:130px"></div>
          <div><label>Delivery / portion</label><input name="delivery" type="number" min="0" step="0.5" value="${amt('Delivery paid by the cook')}" style="width:130px"></div>
          <button class="btn">Update</button></form><p class="form-err"></p>` : empty('Add a meal first.')}
    </div>
  </div>`);
  on(app, 'submit', '#uc', async (e, f) => { e.preventDefault(); const d = formData(f);
    try { await put('/meal/my/costs', { ...d, cost: Number(d.cost) }); toast('Price saved. Recipes recalculated.'); costs({ app, query }); } catch (x) { $('#ucerr', app).textContent = x.message; } });
  on(app, 'change', '#mp', (e, s) => { location.hash = '#/kitchen/costs?meal=' + s.value; });
  on(app, 'submit', '#mc', async (e, f) => { e.preventDefault(); const d = formData(f);
    try { await put(`/meal/my/meals/${pick}/costs`, { packaging: Number(d.packaging), delivery: Number(d.delivery) }); toast('Costs updated'); costs({ app, query }); } catch (x) { f.nextElementSibling.textContent = x.message; } });
}

// FR-20.1 Sales total · FR-20.2 Profit total · FR-20.3 Weekly chart · FR-20.4 Best sellers · FR-20.5 Date range
async function report({ app, query }) {
  const from = query.get('from') || '', to = query.get('to') || '';
  const [r, notice] = await Promise.all([get('/meal/my/report' + qs({ from, to })), banner()]);
  const max = Math.max(1, ...r.weekly.map(w => w.sales));
  render(app, html`
  ${notice}
  ${head('Sales report', 'Completed orders only. Profit uses actual sales and current costs. Weeks start on Saturday.', owner('Loay', 'FR-20'))}
  <form id="rg" class="row card flat" style="margin-bottom:16px;align-items:end">
    <div><label>From</label><input name="from" type="date" value="${from}"></div><div><label>To</label><input name="to" type="date" value="${to}"></div>
    <button class="btn">Show</button><a class="btn ghost" href="#/kitchen/report">All time</a></form>
  <div class="grid g3">
    <div class="stat"><b>${money(r.sales)}</b><span>Sales</span></div>
    <div class="stat"><b>${money(r.profit)}</b><span>Profit after costs</span></div>
    <div class="stat"><b>${r.orders}</b><span>Completed orders</span></div>
  </div>
  <div class="grid g2" style="margin-top:16px;align-items:start">
    <div class="card"><div class="row between"><h2 style="margin:0">By week</h2><span class="row tiny"><span class="pill acc">sales</span><span class="pill ok">profit</span></span></div>
      ${r.weekly.length ? html`<div class="bars" role="img" aria-label="Weekly sales and profit">${r.weekly.map(w => html`<div class="b" title="${w.week}: sales ${money(w.sales)}, profit ${money(w.profit)}">
        <div class="row" style="gap:3px;align-items:flex-end;height:100%;flex-wrap:nowrap;width:100%;justify-content:center">
          <i style="height:${Math.max(2, w.sales / max * 100)}%"></i><i class="p" style="height:${Math.max(2, Math.max(0, w.profit) / max * 100)}%"></i></div>
        <span>${w.week.slice(5)}</span></div>`)}</div>` : empty('No completed orders in this range.')}
    </div>
    <div class="card"><h2>Best sellers</h2>
      ${r.bestSellers.length ? html`<div class="table-wrap"><table><thead><tr><th>Meal</th><th class="right">Portions</th><th class="right">Sales</th></tr></thead><tbody>
        ${r.bestSellers.map(b => html`<tr><td>${b.name}</td><td class="right">${b.portions}</td><td class="right">${money(b.sales)}</td></tr>`)}</tbody></table></div>` : empty('Nothing sold yet.')}
    </div>
  </div>`);
  on(app, 'submit', '#rg', (e, f) => {
    e.preventDefault();
    const dates = formData(f);
    if (dates.from && dates.to && dates.from > dates.to) return toast('The start date cannot be after the end date.', true);
    location.hash = '#/kitchen/report' + qs(dates);
  });
}

export const routes = {
  '/kitchen/recipe/:id': { view: recipe, roles: ['cook'] },
  '/kitchen/costs': { view: costs, roles: ['cook'] },
  '/kitchen/report': { view: report, roles: ['cook'] },
};
