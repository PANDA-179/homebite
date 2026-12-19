// Meal Planning Service  ·  provides IPlanning  ·  requires ICatalog, ICapacity, IOrder  ·  port IOrdering
// FR-03 Manage Meal Plans, FR-09 Manage Recurring Orders (owner: Mohamed Salama)
const store = require('../db/store');
const catalog = require('./catalog');
const capacity = require('./capacity');
const order = require('./order');
const delivery = require('./delivery');
const notify = require('./notification');
const { fail } = require('../http');

// ---- FR-03 Meal plans ----
// FR-03.1 household size · FR-03.2 budget · FR-03.3 cuisines · FR-03.4 diet restrictions and allergies
function savePreferences(customerId, p) {
  const household = Number(p.household), budget = Number(p.budget);
  if (!Number.isInteger(household) || household < 1 || household > 20) fail(400, 'Household size must be between 1 and 20.');
  if (!(budget > 0)) fail(400, 'Enter your total budget for the plan.');
  const row = { id: customerId, customerId, household, budget,
    cuisines: (p.cuisines || []).filter(c => catalog.CUISINES.includes(c)),
    diets: (p.diets || []).filter(d => catalog.DIETS.includes(d)),
    allergies: (p.allergies || []).map(a => String(a).toLowerCase().trim()).filter(Boolean) };
  return store.get('householdPrefs', customerId) ? store.update('householdPrefs', customerId, row).rec : store.insert('householdPrefs', row).rec;
}
function getPreferences(customerId) { return store.get('householdPrefs', customerId); }

// one day's choices: meals that match the preferences and still have room for the household on that date
function candidates(pref) {
  return catalog.browse.getAvailableMeals().filter(m =>
    (!pref.cuisines.length || pref.cuisines.includes(m.cuisine)) &&
    pref.diets.every(d => m.dietLabels.includes(d)) &&
    !m.allergens.some(a => pref.allergies.includes(a))
  );
}

function availableOn(meals, date, household) {
  const slots = new Map();
  return meals.map(m => {
    const left = capacity.reservation.getPortionsLeft(m.id, date);
    if (left !== null && left < household) return null;
    if (!slots.has(m.cook.id)) slots.set(m.cook.id, capacity.calendar.getOpenSlots(m.cook.id, date).find(s => s.left >= household));
    const slot = slots.get(m.cook.id);
    return slot ? { ...m, slotId: slot.id, slotLabel: `${slot.start}-${slot.end}` } : null;
  }).filter(Boolean);
}

// FR-03.5 Generate Plan · FR-03.6 Show Plan Cost · FR-03.7 Report No Plan
function generatePlans(customerId, days) {
  const prefs = getPreferences(customerId) || fail(400, 'Save your household preferences first.');
  // FR-03.4 also skip the allergies saved on the customer's profile (FR-01.4), not only the plan form's
  const profile = (store.get('users', customerId) || {}).allergies || [];
  const pref = { ...prefs, allergies: [...new Set([...prefs.allergies, ...profile.map(a => String(a).toLowerCase())])] };
  const n = Number(days);
  if (!Number.isInteger(n) || n < 1 || n > 7) fail(400, 'A plan can be 1 to 7 days.');
  store.find('plans', p => p.customerId === customerId && p.status === 'suggested').forEach(p => store.remove('plans', p.id));
  const start = capacity.today(), meals = candidates(pref);
  const dates = Array.from({ length: n }, (_, i) => capacity.addDays(start, i + 1));
  const perDay = dates.map(d => availableOn(meals, d, pref.household));
  const empty = dates.filter((d, i) => !perDay[i].length);
  if (empty.length) return { plans: [], message: `No plan meets all your constraints: no matching meal is available on ${empty.join(', ')}.` };

  const build = (name, pick) => {
    const used = [];
    const daysOut = dates.map((date, i) => { const m = pick(perDay[i], used); used.push(m); return {
      date, mealId: m.id, mealName: m.name, cookId: m.cook.id, cookName: m.cook.name, cuisine: m.cuisine,
      price: m.price, portions: pref.household, slotId: m.slotId, slotLabel: m.slotLabel, cost: m.price * pref.household }; });
    return { name, days: daysOut, total: daysOut.reduce((s, d) => s + d.cost, 0) };
  };
  const cheapest = list => list.reduce((a, b) => a.price <= b.price ? a : b);
  const variety = (list, used) => list.slice().sort((a, b) =>
    (used.some(u => u.cuisine === a.cuisine) - used.some(u => u.cuisine === b.cuisine)) ||
    (used.some(u => u.id === a.id) - used.some(u => u.id === b.id)) || a.price - b.price)[0];

  const options = [build('Budget saver', cheapest), build('Variety plan', variety)];
  const fit = options.filter(p => p.total <= pref.budget);
  const uniq = fit.filter((p, i) => fit.findIndex(q => JSON.stringify(q.days.map(d => d.mealId)) === JSON.stringify(p.days.map(d => d.mealId))) === i);
  if (!uniq.length) return { plans: [], message: `No plan meets all your constraints: the cheapest plan costs ${options[0].total} EGP, above your budget of ${pref.budget} EGP.` };

  const saved = uniq.map(p => store.insert('plans', { customerId, ...p, household: pref.household, budget: pref.budget, status: 'suggested' }, 'pln').rec);
  return { plans: saved, message: '' };
}
function listPlans(customerId) { return store.find('plans', p => p.customerId === customerId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))); }

function choiceFor(cookId, option, area, window) {
  if (option === 'delivery') return { option, area };
  if (option !== 'pickup') fail(400, 'Choose delivery or pickup.');
  const windows = delivery.getOptions(cookId).pickupWindows;
  if (window && !windows.includes(window)) fail(400, 'Choose an available pickup window.');
  const w = window || windows[0];
  if (!w) fail(400, 'One of the cooks has no pickup window. Choose delivery.');
  return { option: 'pickup', window: w };
}

// FR-03.8 Order Meal Plan (one order request per day)
function orderPlan(customerId, planId, { option, area, instructions }) {
  const plan = store.get('plans', planId);
  if (!plan || plan.customerId !== customerId) fail(404, 'Plan not found');
  if (plan.status !== 'suggested') fail(409, 'This plan was already ordered.');
  const days = plan.days.map(d => ({
    cookId: d.cookId, items: [{ mealId: d.mealId, name: d.mealName, price: d.price, portions: d.portions }],
    choice: { ...choiceFor(d.cookId, option, area), slotId: d.slotId, instructions }
  }));
  const ids = order.checkout.createPendingOrders(customerId, days, { planId });
  store.update('plans', planId, { status: 'ordered', orderIds: ids });
  return { orderIds: ids };
}

// ---- FR-09 Recurring orders ----
// FR-09.1 Choose meals and weekdays · FR-09.2 Store quantity and repeat settings
function createRecurring(customerId, { items, weekdays, option, area, time, window }) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) fail(400, 'Choose at least one meal.');
  if (list.some(i => !Number.isInteger(Number(i.portions)) || i.portions < 1 || i.portions > 50)) fail(400, 'Choose between 1 and 50 portions.');
  if (list.some(i => !catalog.isAvailable(i.mealId))) fail(409, 'A meal is no longer available.');
  const meals = list.map(i => catalog.getMeal(i.mealId) || fail(404, 'Meal not found'));
  if (new Set(meals.map(m => m.cook.id)).size > 1) fail(400, 'A repeated order is for meals from one cook.');
  const days = (weekdays || []).map(Number).filter(d => d >= 0 && d <= 6);
  if (!days.length) fail(400, 'Choose at least one weekday.');
  const cookId = meals[0].cook.id;
  const choice = choiceFor(cookId, option, area, window);
  if (option === 'delivery') delivery.getFee(cookId, area);
  const rec = store.insert('recurring', {
    customerId, cookId, items: list.map((i, k) => ({ mealId: i.mealId, name: meals[k].name, price: meals[k].price, portions: Number(i.portions) })),
    weekdays: days, option, area: option === 'delivery' ? area : '', window: choice.window || '', time: time || '', active: true
  }, 'rec').rec;
  runScheduler();
  return rec;
}
function listRecurring(customerId) { return store.find('recurring', r => r.customerId === customerId); }

// FR-09.3 Create Occurrence: a pending order 48 hours before each date (FR-09.4 the cook approves it in FR-07)
function runScheduler() {
  const created = [];
  const dates = [1, 2].map(i => capacity.addDays(capacity.today(), i));
  for (const r of store.find('recurring', x => x.active === true)) {
    for (const date of dates) {
      if (!r.weekdays.includes(capacity.weekday(date))) continue;
      if (store.findOne('orders', o => o.recurringId === r.id && o.date === date)) continue;
      if ((r.skipped || []).includes(date)) continue;
      const need = r.items.reduce((s, i) => s + i.portions, 0);
      const slots = capacity.calendar.getOpenSlots(r.cookId, date).filter(s => s.left >= need);
      const slot = r.time ? slots.find(s => s.start === r.time) : slots[0];
      try {
        if (!slot) fail(409, 'No matching slot is available.');
        const choice = { ...choiceFor(r.cookId, r.option, r.area, r.window), slotId: slot.id };
        created.push(...order.checkout.createPendingOrders(r.customerId, [{ cookId: r.cookId, items: r.items, choice }], { recurringId: r.id }));
      } catch (e) {
        if (!e.status) throw e;
        store.update('recurring', r.id, { skipped: [...(r.skipped || []), date] });
        notify.notifyOccurrence(r.customerId, date, 'skipped. ' + e.message);
      }
    }
  }
  return { created };
}

// FR-09.6 Stop Recurring Order (future occurrences that the cook has not approved are cancelled)
function stopRecurring(customerId, id) {
  const r = store.get('recurring', id);
  if (!r || r.customerId !== customerId) fail(404, 'Repeated order not found');
  store.update('recurring', id, { active: false });
  store.find('orders', o => o.recurringId === id && o.status === 'pending').forEach(o => store.update('orders', o.id, { status: 'cancelled', reason: 'Repeated order stopped' }));
  return store.get('recurring', id);
}

// IPlanning: used by FR-19.6 (alert customers whose plans or repeated orders hold a changed meal)
function getCustomersWithMeal(mealId) {
  return [...new Set([
    ...store.find('plans', p => (p.days || []).some(d => d.mealId === mealId)).map(p => p.customerId),
    ...store.find('recurring', r => r.active === true && r.items.some(i => i.mealId === mealId)).map(r => r.customerId)
  ])];
}

module.exports = { savePreferences, getPreferences, generatePlans, listPlans, orderPlan, createRecurring, listRecurring, runScheduler, stopRecurring, getCustomersWithMeal };
