const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../server/db/store');
const { calendar } = require('../server/services/capacity');

const schedule = { days: [0, 1, 2, 3, 4, 5, 6], from: '12:00', to: '16:00', slotHours: 2, maxPortions: 12 };

test('extending the calendar only writes missing slots or changed hours', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-03T06:00Z') });
  const rows = { workingHours: [], slots: [] };
  t.mock.method(store, 'get', (table, id) => rows[table].find(x => x.id === id));
  t.mock.method(store, 'find', (table, filter) => rows[table].filter(filter));
  t.mock.method(store, 'insert', (table, row) => rows[table].push(row));
  t.mock.method(store, 'update', (table, id, patch) => Object.assign(store.get(table, id), patch));

  assert.equal(calendar.setWorkingHours('cook', schedule).created, 28);
  const hours = rows.workingHours[0];
  rows.slots[0].state = 'closed';
  assert.equal(calendar.setWorkingHours('cook', hours).created, 0);
  assert.equal(calendar.setWorkingHours('cook', { ...schedule, days: [...schedule.days].reverse() }).created, 0);
  assert.equal(store.update.mock.callCount(), 0);
  assert.equal(store.insert.mock.callCount(), 29);

  rows.slots.pop();
  assert.equal(calendar.setWorkingHours('cook', hours).created, 1);
  assert.equal(store.update.mock.callCount(), 0);
  assert.equal(rows.slots.length, 28);
  assert.equal(rows.slots[0].state, 'closed');
  assert.equal(calendar.getOpenSlots('cook').length, 27);

  calendar.setWorkingHours('cook', { ...schedule, maxPortions: 15 });
  assert.equal(store.update.mock.callCount(), 1);
  assert.equal(hours.maxPortions, 15);
});

test('invalid slot duration or portions are rejected before any writes', t => {
  t.mock.method(store, 'insert', () => assert.fail('invalid hours reached the database'));
  t.mock.method(store, 'update', () => assert.fail('invalid hours reached the database'));
  for (const patch of [{ slotHours: 0 }, { slotHours: -1 }, { slotHours: 'oops' }, { maxPortions: 0 }, { from: '11:60' }]) {
    assert.throws(() => calendar.setWorkingHours('cook', { ...schedule, ...patch }), { status: 400 });
  }
});
