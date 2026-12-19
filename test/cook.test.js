const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../server/db/store');
const { costs, reports } = require('../server/services/finance');
const ingredient = require('../server/services/ingredient');
const { settings, calendar, reservation } = require('../server/services/capacity');

function kitchen(t) {
  const db = Object.fromEntries(store.TABLES.map(k => [k, []]));
  t.mock.method(store, 'get', (table, id) => db[table].find(r => r.id === id));
  t.mock.method(store, 'findOne', (table, match) => db[table].find(match));
  t.mock.method(store, 'find', (table, match) => db[table].filter(match));
  t.mock.method(store, 'insert', (table, row) => {
    const rec = { id: table + db[table].length, ...row };
    db[table].push(rec);
    return { rec };
  });
  t.mock.method(store, 'update', (table, id, patch) => ({ rec: Object.assign(store.get(table, id), patch) }));
  db.meals.push({ id: 'meal', cookId: 'cook', price: 150 });
  db.recipes.push({ id: 'meal', cookId: 'cook', lines: [{ ingredient: 'rice', qty: 500, unit: 'g' }],
    portionsYield: 2, allergens: ['none'], locked: true });
  return db;
}

test('ingredient edits recalculate from current prices without rewriting the menu', t => {
  const db = kitchen(t);
  db.meals.push({ id: 'other', cookId: 'cook' });
  costs.setUnitCost('cook', 'Rice', 40, 'kg');
  costs.setUnitCost('cook', 'rice', 52, 'kg');
  assert.equal(costs.getRecipeCost('meal').perPortion, 13);
  assert.equal(store.insert.mock.callCount() + store.update.mock.callCount(), 2);
  costs.setMealCosts('cook', 'meal', { delivery: 10, packaging: 5 });
  assert.equal(store.insert.mock.callCount() + store.update.mock.callCount(), 3);
});

test('different Arabic ingredient names keep separate prices', t => {
  const db = kitchen(t);
  costs.setUnitCost('cook', 'أرز', 40, 'kg');
  costs.setUnitCost('cook', 'سكر', 52, 'kg');
  db.recipes[0].lines[0].ingredient = 'أرز';
  assert.equal(costs.getRecipeCost('meal').perPortion, 10);
  assert.equal(costs.listUnitCosts('cook').length, 2);
});

test('a report uses the sold price even after the cook changes the menu', t => {
  const db = kitchen(t);
  db.orders.push({ date: '2026-05-10', cookId: 'cook', status: 'completed', subtotal: 100, discount: 10,
    items: [{ mealId: 'meal', price: 100, portions: 1 }] });
  costs.setMealCosts('cook', 'meal', { delivery: 10, packaging: 5 });
  const report = reports.getSalesReport('cook');
  assert.equal(report.sales, 90);
  assert.equal(report.profit, 75);
  assert.equal(report.weekly[0].profit, 75);
});

test('a published recipe cannot lose its ingredients or contradict its allergy declaration', t => {
  const db = kitchen(t);
  const recipe = db.recipes[0];
  for (const patch of [{ lines: [] }, { allergens: [] }, { allergens: ['none', 'milk'] }]) {
    assert.throws(() => ingredient.setRecipe('cook', 'meal', { ...recipe, ...patch }), { status: 400 });
  }
  assert.equal(db.disclosures.length, 0);
});

test('availability excludes elapsed Cairo slots and respects shortened working hours', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-03T11:05Z') });
  const db = kitchen(t);
  const h = { days: [6], from: '11:00', to: '17:00', slotHours: 2, maxPortions: 10 };
  calendar.setWorkingHours('cook', h);
  const [ended, current, later] = db.slots;
  assert.equal(calendar.isOpen(ended.id), false);
  assert.equal(calendar.isOpen(current.id), true);
  calendar.setWorkingHours('cook', { ...h, to: '15:00' });
  assert.equal(calendar.isOpen(later.id), false);
  assert.deepEqual(calendar.getOpenSlots('cook', current.date).map(s => s.id), [current.id]);
});

test('daily limits include existing bookings and belong to the meal owner', t => {
  const db = kitchen(t);
  const date = '2099-01-07';
  db.slots.push({ id: 'slot', cookId: 'cook', date, maxPortions: 10, reserved: 0, bookings: [] });
  assert.ok(reservation.reserve('slot', 'order', [{ mealId: 'meal', portions: 3 }]).ok);
  assert.throws(() => settings.setDailyPortions('other', 'meal', date, 8), { status: 404 });
  assert.throws(() => settings.setDailyPortions('cook', 'meal', date, 2), { status: 400 });
  assert.equal(settings.setDailyPortions('cook', 'meal', date, 8).reserved, 3);
});
