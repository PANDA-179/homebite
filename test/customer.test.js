const { test } = require('node:test');
const assert = require('node:assert/strict');
const store = require('../server/db/store');
const { checkout } = require('../server/services/order');
const planning = require('../server/services/planning');
const { today, addDays, weekday } = require('../server/services/capacity');

function fixture(t) {
  t.mock.method(require('../server/external/messaging'), 'send', () => {});
  const db = Object.fromEntries(store.TABLES.map(table => [table, []]));
  db.users.push({ id: 'cook' }, { id: 'customer' });
  db.applications.push({ cookId: 'cook', status: 'approved' });
  db.meals.push(...[10, 15].map(price => ({ id: 'm' + price, cookId: 'cook', price, published: true })));
  db.deliverySettings.push({ id: 'cook', pickupWindows: ['early', 'late'], deliveryAreas: [] });
  db.slots = [1, 2].map(n => ({ id: 's' + n, cookId: 'cook', date: addDays(today(), n),
    start: '13:00', end: '15:00', state: 'open', maxPortions: 20, reserved: 0 }));
  let next = 0;
  t.mock.method(store, 'get', (table, id) => db[table].find(r => r.id === id));
  t.mock.method(store, 'find', (table, pred) => db[table].filter(pred));
  t.mock.method(store, 'findOne', (table, pred) => db[table].find(pred));
  t.mock.method(store, 'insert', (table, row) => {
    const rec = { id: 'id' + ++next, ...row };
    db[table].push(rec);
    return { rec };
  });
  t.mock.method(store, 'update', (table, id, patch) => ({ rec: Object.assign(store.get(table, id), patch) }));
  t.mock.method(store, 'remove', (table, id) => { db[table] = db[table].filter(row => row.id !== id); });
  return db;
}

test('cart quantities stay within the same whole-portion limits on add and edit', t => {
  fixture(t);
  checkout.addToCart('customer', 'm10', 50);
  for (const portions of [-1, 0.5, 51, 'abc']) {
    assert.throws(() => checkout.setItem('customer', 'm10', portions), { status: 400 });
  }
  assert.throws(() => checkout.addToCart('customer', 'm10', 1), { status: 400 });
  assert.equal(checkout.getCart('customer').subtotal, 500);
  assert.equal(checkout.setItem('customer', 'm10', 0), null);
});

test('checkout rejects unavailable meals and missing fulfillment without consuming the cart', t => {
  const db = fixture(t);
  checkout.addToCart('customer', 'm10', 2);
  assert.throws(() => checkout.placeOrder('customer', { slotId: 's1' }), { status: 400 });
  db.meals[0].published = false;
  assert.throws(() => checkout.placeOrder('customer', { option: 'pickup', window: 'early', slotId: 's1' }), { status: 409 });
  assert.equal(db.orders[0].status, 'draft');
});

test('expired slots and changed totals require the customer to choose again', t => {
  const db = fixture(t);
  checkout.addToCart('customer', 'm10', 2);
  const quote = { slotId: 's1', option: 'pickup', window: 'late', expectedTotal: 20 };
  db.slots[0].date = addDays(today(), -1);
  assert.throws(() => checkout.placeOrder('customer', quote), { status: 409 });
  quote.slotId = 's2';
  db.meals[0].price = 12;
  assert.throws(() => checkout.placeOrder('customer', quote), { status: 409 });
  assert.equal(checkout.placeOrder('customer', { ...quote, expectedTotal: 24 }).total, 24);
});

test('an affordable plan can repeat a cheap meal and does not leave stale suggestions when none fit', t => {
  fixture(t);
  planning.savePreferences('customer', { household: 1, budget: 20 });
  const { plans } = planning.generatePlans('customer', 2);
  assert.equal(plans[0]?.total, 20);
  planning.savePreferences('customer', { household: 1, budget: 1 });
  assert.deepEqual(planning.generatePlans('customer', 2).plans, []);
  assert.deepEqual(planning.listPlans('customer'), []);
});

test('an unavailable second day cannot place a partial plan or notify the cook', t => {
  const db = fixture(t);
  planning.savePreferences('customer', { household: 1, budget: 100 });
  const plan = planning.generatePlans('customer', 2).plans[0];
  db.slots[1].state = 'closed';
  assert.throws(() => planning.orderPlan('customer', plan.id, { option: 'pickup' }), { status: 409 });
  assert.equal(db.orders.length, 0);
  assert.equal(db.notifications.length, 0);
  db.slots[1].state = 'open';
  assert.equal(planning.orderPlan('customer', plan.id, { option: 'pickup' }).orderIds.length, 2);
  assert.equal(db.orders.length, 2);
});

test('weekly pickup orders retain the selected window and stop cancels pending occurrences', t => {
  const db = fixture(t);
  const r = planning.createRecurring('customer', { items: [{ mealId: 'm10', portions: 1 }],
    weekdays: [weekday(db.slots[0].date)], option: 'pickup', window: 'late', time: '13:00' });
  assert.equal(db.orders[0].window, 'late');
  planning.stopRecurring('customer', r.id);
  assert.equal(db.orders[0].status, 'cancelled');
});
