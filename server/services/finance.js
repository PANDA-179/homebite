// Finance Service  ·  provides IFinance  ·  requires IIngredient, IOrder, ICatalog  ·  port IMeal
// FR-08 Estimate Meal Profits, FR-18 Maintain Ingredient Cost Records, FR-20 View Cook Business Analytics
// (owner: Loay Ashraf Elbezry)
// Level 2 managers: Cost manager, Profit manager, Report manager.
const store = require('../db/store');
const ingredient = require('./ingredient');
const order = require('./order');
const catalog = require('./catalog');
const { fail } = require('../http');

// a recipe line in grams, millilitres or pieces, so it can be priced with a cost per kg, l or piece
const TO_BASE = { g: ['kg', 1 / 1000], kg: ['kg', 1], ml: ['l', 1 / 1000], l: ['l', 1], cup: ['l', 0.24], tbsp: ['l', 0.015], pcs: ['pcs', 1] };
const COST_UNITS = ['kg', 'l', 'pcs'];
const money = n => Math.round(n * 100) / 100;
const key = s => String(s || '').toLowerCase().trim();
// Match names rather than legacy ASCII-only IDs, which collapsed Arabic names to "-".
const unitCost = (cookId, name) => store.findOne('ingredientCosts', c =>
  c.cookId === cookId && key(c.ingredient) === name);

// ---- ICostLine (PM2 Figure 12): every cost is one line; a new cost type is a new class ----
class IngredientCost { constructor(v) { this.v = v; } get label() { return 'Ingredients'; } amount() { return this.v; } }
class PackagingCost { constructor(v) { this.v = v; } get label() { return 'Packaging'; } amount() { return this.v; } }
class DeliveryCost { constructor(v) { this.v = v; } get label() { return 'Delivery paid by the cook'; } amount() { return this.v; } }

// ---- Cost manager (FR-18) ----
class CostManager {
  // FR-18.1 Set Unit Cost · FR-18.2 Reject Invalid Cost
  setUnitCost(cookId, name, cost, unit) {
    const ing = key(name);
    if (!ing) fail(400, 'Write the ingredient name.');
    if (!String(cost ?? '').trim() || !Number.isFinite(Number(cost))) fail(400, 'Enter a valid unit cost.');
    if (Number(cost) < 0) fail(400, 'The unit cost cannot be negative.');
    if (!COST_UNITS.includes(unit)) fail(400, 'The cost unit is EGP per kg, per litre or per piece.');
    // FR-18.4 Profit and report reads calculate from current prices, so there
    // is no need to queue a Sheets write for every meal in the kitchen.
    const existing = unitCost(cookId, ing);
    const row = { cookId, ingredient: ing, cost: Number(cost), unit };
    return existing ? store.update('ingredientCosts', existing.id, row).rec : store.insert('ingredientCosts', row, 'ic').rec;
  }
  listUnitCosts(cookId) { return store.find('ingredientCosts', c => c.cookId === cookId).sort((a, b) => a.ingredient.localeCompare(b.ingredient)); }
  // FR-18.3 Calculate Recipe Cost (from the quantities of FR-10.1)
  getRecipeCost(mealId) {
    const r = ingredient.getRecipe(mealId);
    const meal = store.get('meals', mealId);
    if (!r || !meal) return { total: 0, perPortion: 0, lines: [], missing: [] };
    const lines = []; const missing = [];
    for (const l of r.lines) {
      const c = unitCost(meal.cookId, key(l.ingredient));
      const [base, f] = TO_BASE[l.unit] || ['?', 0];
      if (!c || c.unit !== base) { missing.push(l.ingredient); continue; }
      lines.push({ ingredient: l.ingredient, qty: l.qty, unit: l.unit, cost: money(Number(l.qty) * f * Number(c.cost)) });
    }
    const total = money(lines.reduce((s, l) => s + l.cost, 0));
    return { total, perPortion: money(total / Math.max(1, Number(r.portionsYield) || 1)), portions: Number(r.portionsYield) || 1, lines, missing };
  }
  // FR-08.1 Record Packaging Cost · FR-08.2 Record Delivery Cost
  setMealCosts(cookId, mealId, { packaging, delivery }) {
    const meal = store.get('meals', mealId);
    if (!meal || meal.cookId !== cookId) fail(404, 'Meal not found');
    const p = Number(packaging || 0), d = Number(delivery || 0);
    if (p < 0 || d < 0 || !Number.isFinite(p) || !Number.isFinite(d)) fail(400, 'Enter valid non-negative costs.');
    const row = { id: mealId, mealId, packaging: p, delivery: d };
    return store.get('mealCosts', mealId) ? store.update('mealCosts', mealId, row).rec : store.insert('mealCosts', row).rec;
  }
  getMealCosts(mealId) { return store.get('mealCosts', mealId) || { packaging: 0, delivery: 0 }; }
}

// ---- Profit manager (FR-08) ----
class ProfitManager {
  // FR-08.3 ingredient cost from FR-18 · FR-08.4 profit = price - costs · FR-08.5 line by line
  getMealProfit(mealId) {
    const price = Number(catalog.getPrice(mealId) ?? (store.get('meals', mealId) || {}).price ?? 0);
    const rc = costs.getRecipeCost(mealId); const mc = costs.getMealCosts(mealId);
    const lines = [new IngredientCost(rc.perPortion), new PackagingCost(Number(mc.packaging || 0)), new DeliveryCost(Number(mc.delivery || 0))];
    const totalCost = money(lines.reduce((s, l) => s + l.amount(), 0));
    return { mealId, price, lines: lines.map(l => ({ label: l.label, amount: money(l.amount()) })), totalCost, profit: money(price - totalCost),
      recipe: rc, missing: rc.missing };
  }
  profitPerPortion(mealId) { return this.getMealProfit(mealId).profit; }
}

// ---- Report manager (FR-20) ----
class ReportManager {
  // FR-20.1 count · FR-20.2 total sales · FR-20.3 total estimated profit · FR-20.4 weekly chart
  getSalesReport(cookId, from, to) {
    if (from && to && from > to) fail(400, 'The start date cannot be after the end date.');
    const list = order.getCompletedOrders(cookId, from, to);
    let sales = 0, profit = 0; const weeks = {}; const perMeal = {};
    const costsByMeal = new Map();
    for (const o of list) {
      const s = Number(o.subtotal || 0) - Number(o.discount || 0);
      // Actual sales use order-time prices. Unit costs are estimates at today's rates.
      const p = o.items.reduce((total, i) => {
        if (!costsByMeal.has(i.mealId)) costsByMeal.set(i.mealId, profits.getMealProfit(i.mealId).totalCost);
        return total - costsByMeal.get(i.mealId) * i.portions;
      }, s);
      sales += s; profit += p;
      const wk = weekStart(o.date);
      weeks[wk] = weeks[wk] || { week: wk, sales: 0, profit: 0, orders: 0 };
      weeks[wk].sales += s; weeks[wk].profit += p; weeks[wk].orders++;
      o.items.forEach(i => { perMeal[i.mealId] = perMeal[i.mealId] || { mealId: i.mealId, name: i.name, portions: 0, sales: 0 };
        perMeal[i.mealId].portions += i.portions; perMeal[i.mealId].sales += i.price * i.portions; });
    }
    return {
      from: from || '', to: to || '', orders: list.length, sales: money(sales), profit: money(profit),
      weekly: Object.values(weeks).sort((a, b) => a.week.localeCompare(b.week)).map(w => ({ ...w, sales: money(w.sales), profit: money(w.profit) })),
      // FR-20.5 Top 5 best-selling meals
      bestSellers: Object.values(perMeal).sort((a, b) => b.portions - a.portions).slice(0, 5).map(m => ({ ...m, sales: money(m.sales) }))
    };
  }
}
function weekStart(date) {
  const d = new Date(String(date) + 'T00:00:00Z'); const back = (d.getUTCDay() + 1) % 7; // weeks start on Saturday
  d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10);
}

const costs = new CostManager();
const profits = new ProfitManager();
const reports = new ReportManager();
module.exports = { COST_UNITS, costs, profits, reports };
