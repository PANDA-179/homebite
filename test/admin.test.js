const { test } = require('node:test');
const assert = require('node:assert/strict');
const store = require('../server/db/store');
const feedback = require('../server/services/feedback');
const delivery = require('../server/services/delivery');
const complaint = require('../server/services/complaint');
const notifications = require('../server/services/notification');
const user = require('../server/services/user');

function fixture(t, rows) {
  t.mock.method(store, 'get', (table, id) => (rows[table] || []).find(r => r.id === id));
  t.mock.method(store, 'find', (table, filter) => (rows[table] || []).filter(filter));
  t.mock.method(store, 'update', (table, id, patch) => ({ rec: Object.assign(store.get(table, id), patch) }));
}

test('admin overview counts spreadsheet suspension values and sends only visible columns', t => {
  fixture(t, {});
  const row = { id: 'cook', name: 'Cook', role: 'cook', email: 'cook@example.test', createdAt: '2026-01-01' };
  t.mock.method(user, 'listUsers', () => [
    { ...row, suspended: 'TRUE', phone: '00000000000', allergies: ['nuts'] },
    { ...row, id: 'second', suspended: 'FALSE' }
  ]);
  const result = complaint.summary();
  assert.equal(result.suspended, 1);
  assert.deepEqual(result.users[0], { ...row, suspended: true });
  assert.equal(result.users[1].suspended, false);
});

test('reported reviews can be restored after hiding without counting hidden stars', t => {
  fixture(t, { reviews: [{ id: 'r', mealId: 'm', cookId: 'k', stars: 4, reported: true }] });
  feedback.hideReview('r');
  assert.equal(feedback.getMealRatings('m').count, 0);
  assert.equal(feedback.getCookRating('k').count, 0);
  assert.deepEqual(feedback.getReported().map(r => [r.id, r.hidden]), [['r', true]]);
  feedback.hideReview('r', false);
  assert.equal(feedback.getMealRatings('m').average, 4);
  assert.equal(feedback.getCookRating('k').average, 4);
  assert.deepEqual(feedback.getReported(), []);
});

test('duplicate areas and empty fees cannot replace a valid delivery schedule', t => {
  fixture(t, { deliverySettings: [{ id: 'cook', deliveryAreas: [{ area: 'Marina', fee: 12 }] }] });
  const save = areas => delivery.setDeliveryAreas('cook', areas);
  assert.throws(() => save([{ area: 'Marina', fee: 20 }, { area: ' marina ', fee: 40 }]), { status: 400 });
  assert.throws(() => save([{ area: 'Marina', fee: '' }]), { status: 400 });
  assert.equal(delivery.getFee('cook', 'Marina'), 12);
  save([{ area: 'Marina', fee: 0 }]);
  assert.equal(delivery.getFee('cook', 'Marina'), 0);
});

test('a repeated complaint update sends only one notification', t => {
  fixture(t, { complaints: [{ id: 'c', customerId: 'user', orderId: 'o', status: 'open' }] });
  const sent = t.mock.method(notifications, 'notify', () => {});
  complaint.setStatus('c', 'in progress');
  complaint.setStatus('c', 'in progress');
  assert.equal(sent.mock.callCount(), 1);
  assert.equal(store.update.mock.callCount(), 1);
  assert.equal(sent.mock.calls[0].arguments[0], 'user');
  assert.throws(() => complaint.setStatus('c', 'declined'), { status: 400 });
});
