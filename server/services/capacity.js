// Capacity Service  ·  provides ICapacity (ICapacitySettings, IReservation, ICalendar)  ·  requires nothing  ·  port IOrdering
// FR-06 Manage Cooking Capacity, FR-16 Manage Cook Availability (owner: Aly Aldein Hassan)
// Level 2 managers (PM2 2.3): Capacity settings manager, Reservation manager, Calendar manager.
const store = require('../db/store');
const { fail } = require('../http');

// ---- dates in Egypt time ----
const cairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const cairoTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
function today() { return cairoDate.format(new Date()); }
function addDays(date, n) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function weekday(date) { return new Date(date + 'T12:00:00Z').getUTCDay(); } // 0 = Sunday

// ---- slot states (PM2 Figure 10: each state is a class behind ISlotState) ----
class OpenState { get name() { return 'open'; } canReserve(slot, n) { return remaining(slot) >= n; } }
class ClosedState { get name() { return 'closed'; } canReserve() { return false; } }
class LastPortionsState extends OpenState { get name() { return 'last'; } }
const STATES = { open: new OpenState(), closed: new ClosedState(), last: new LastPortionsState() };
const stateOf = slot => STATES[slot.state] || STATES.open;
const remaining = slot => Number(slot.maxPortions || 0) - Number(slot.reserved || 0);

// ---- ISlotDB.reserveAtomic: check and take the portions in one step ----
// Node runs one piece of code at a time, and there is no "await" between the check and the change,
// so two orders that arrive at the same moment can never both take the last portions (FR-06.6).
function reserveAtomic(slotId, orderId, items) {
  const slot = store.get('slots', slotId);
  if (!slot) return { ok: false, why: 'The time slot does not exist.' };
  const n = items.reduce((s, i) => s + Number(i.portions), 0);
  if ((slot.bookings || []).some(b => b.orderId === orderId)) return { ok: true };
  if (!stateOf(slot).canReserve(slot, n)) {
    return { ok: false, why: slot.state === 'closed' ? 'This slot is closed.' : `Only ${remaining(slot)} portions are left in this slot.` };
  }
  for (const it of items) {
    const dp = store.get('dailyPortions', dpId(it.mealId, slot.date));
    if (dp && Number(dp.portions) - Number(dp.reserved || 0) < Number(it.portions)) {
      return { ok: false, why: `Only ${Number(dp.portions) - Number(dp.reserved || 0)} portions of this meal are left on ${slot.date}.` };
    }
  }
  for (const it of items) {
    const dp = store.get('dailyPortions', dpId(it.mealId, slot.date));
    if (dp) store.update('dailyPortions', dp.id, { reserved: Number(dp.reserved || 0) + Number(it.portions) });
  }
  store.update('slots', slotId, {
    reserved: Number(slot.reserved || 0) + n,
    bookings: [...(slot.bookings || []), { orderId, portions: n, items: items.map(i => ({ mealId: i.mealId, portions: Number(i.portions) })) }]
  });
  return { ok: true };
}
const dpId = (mealId, date) => `dp_${mealId}_${date}`;

// ---- Capacity settings manager ----
class CapacitySettingsManager {
  // FR-06.1 Set Daily Portions
  setDailyPortions(cookId, mealId, date, portions) {
    const meal = store.get('meals', mealId);
    if (!meal || meal.cookId !== cookId || meal.isTemplate) fail(404, 'Meal not found.');
    const n = Number(portions);
    if (!Number.isInteger(n) || n < 0) fail(400, 'Portions must be a whole number, 0 or more.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || date < today()) fail(400, 'Choose today or a future date.');
    const id = dpId(mealId, date);
    const dp = store.get('dailyPortions', id);
    // A cook can introduce a daily cap after accepting orders without a cap.
    const reserved = dp ? Number(dp.reserved || 0) : store.find('slots', s => s.cookId === cookId && s.date === date)
      .flatMap(s => s.bookings || []).flatMap(b => b.items || [])
      .reduce((sum, item) => sum + (item.mealId === mealId ? Number(item.portions) : 0), 0);
    if (n < reserved) fail(400, `${reserved} portions are already reserved on that day.`);
    return dp ? store.update('dailyPortions', id, { portions: n }).rec
      : store.insert('dailyPortions', { id, cookId, mealId, date, portions: n, reserved }).rec;
  }
  listDailyPortions(cookId) {
    const start = today();
    return store.find('dailyPortions', d => d.cookId === cookId && d.date >= start).sort((a, b) => a.date.localeCompare(b.date));
  }
  // FR-06.2 Set Slot Limit
  setSlotLimit(cookId, slotId, maxPortions) {
    const slot = ownSlot(cookId, slotId);
    const n = Number(maxPortions);
    if (!Number.isInteger(n) || n < 0) fail(400, 'The limit must be a whole number.');
    if (n < Number(slot.reserved || 0)) fail(400, `${slot.reserved} portions are already reserved in this slot.`);
    return store.update('slots', slotId, { maxPortions: n }).rec;
  }
  // FR-06.7 Offer Last Portions (a discount on what is left in a slot)
  offerLastPortions(cookId, slotId, discountPercent) {
    const slot = ownSlot(cookId, slotId);
    const d = Number(discountPercent);
    if (!(d > 0 && d <= 50)) fail(400, 'The discount must be between 1% and 50%.');
    if (slot.state === 'closed') fail(400, 'Open the slot first.');
    if (remaining(slot) <= 0) fail(400, 'Nothing is left in this slot.');
    return store.update('slots', slotId, { state: 'last', discount: d }).rec;
  }
}

// ---- Reservation manager (the only one that changes reserved portions) ----
class ReservationManager {
  // FR-06.4 Calculate Remaining Capacity
  getRemaining(slotId) { const s = store.get('slots', slotId); return s ? remaining(s) : 0; }
  getPortionsLeft(mealId, date) {
    const dp = store.get('dailyPortions', dpId(mealId, date));
    return dp ? Number(dp.portions) - Number(dp.reserved || 0) : null; // null = the cook set no daily limit
  }
  // FR-06.5 Reject Over-Capacity  ·  FR-06.6 Atomic Reservation
  reserve(slotId, orderId, items) { return reserveAtomic(slotId, orderId, items); }
  // used by FR-04.5 (cancel) and FR-07.3 (reject): gives the portions back
  release(orderId) {
    for (const slot of store.find('slots', s => (s.bookings || []).some(b => b.orderId === orderId))) {
      const b = slot.bookings.find(x => x.orderId === orderId);
      for (const it of b.items) {
        const dp = store.get('dailyPortions', dpId(it.mealId, slot.date));
        if (dp) store.update('dailyPortions', dp.id, { reserved: Math.max(0, Number(dp.reserved || 0) - it.portions) });
      }
      store.update('slots', slot.id, { reserved: Math.max(0, Number(slot.reserved) - b.portions), bookings: slot.bookings.filter(x => x.orderId !== orderId) });
    }
  }
  getDiscount(slotId) { const s = store.get('slots', slotId); return s && s.state === 'last' ? Number(s.discount || 0) : 0; }
}

// ---- Calendar manager ----
function workingDays(days) {
  if (!Array.isArray(days)) return [];
  const valid = days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  return [...new Set(valid)].sort();
}

// Retain past and booked rows for order history. Only the current schedule
// can offer new bookings, including when the cook shortens working hours.
function onSchedule(slot, hours) {
  if (!hours) return true;
  const duration = hours.slotHours * 60;
  return hours.days.includes(weekday(slot.date)) && slot.start >= hours.from && slot.end <= hours.to &&
    (toMin(slot.start) - toMin(hours.from)) % duration === 0 && toMin(slot.end) - toMin(slot.start) === duration;
}

function availableForBooking(cookId) {
  const hours = store.get('workingHours', cookId);
  const now = new Date(), date = cairoDate.format(now), time = cairoTime.format(now);
  return slot => slot.state !== 'closed' && (slot.date > date || (slot.date === date && slot.end > time)) && onSchedule(slot, hours);
}

class CalendarManager {
  // FR-16.1 Set Working Hours (and open the slots of the next 14 days)
  setWorkingHours(cookId, { days, from, to, slotHours = 2, maxPortions = 10 }) {
    const ds = workingDays(days);
    if (!ds.length) fail(400, 'Choose at least one working day.');
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (typeof from !== 'string' || typeof to !== 'string' || !time.test(from) || !time.test(to) || from >= to) fail(400, 'The start time must be before the end time.');
    const hours = { id: cookId, cookId, days: ds, from, to, slotHours: Number(slotHours), maxPortions: Number(maxPortions) };
    if (!Number.isInteger(hours.slotHours) || hours.slotHours < 1 || hours.slotHours > 6) fail(400, 'Slot hours must be a whole number from 1 to 6.');
    if (hours.slotHours * 60 > toMin(to) - toMin(from)) fail(400, 'At least one slot must fit inside your working hours.');
    if (!Number.isSafeInteger(hours.maxPortions) || hours.maxPortions < 1) fail(400, 'Portions per slot must be a positive whole number.');

    // Cold starts also extend the calendar. An unchanged schedule needs no write to Sheets.
    const saved = store.get('workingHours', cookId);
    if (!saved) store.insert('workingHours', hours);
    else if (saved.from !== from || saved.to !== to || Number(saved.slotHours) !== hours.slotHours ||
      Number(saved.maxPortions) !== hours.maxPortions || workingDays(saved.days).join() !== ds.join()) {
      store.update('workingHours', cookId, hours);
    }

    const firstDay = today(), step = hours.slotHours * 60, stop = toMin(to);
    const existing = new Map(store.find('slots', s => s.cookId === cookId && s.date >= firstDay).map(s => [s.id, s]));
    let created = 0;
    for (let i = 0; i < 14; i++) {
      const date = addDays(firstDay, i);
      if (!ds.includes(weekday(date))) continue;
      for (let h = toMin(from); h + step <= stop; h += step) {
        const start = toHM(h), end = toHM(h + step);
        const id = `slt_${cookId}_${date}_${start.replace(':', '')}`;
        const slot = existing.get(id);
        if (slot) {
          if (slot.end !== end && !Number(slot.reserved)) store.update('slots', id, { end });
          continue;
        }
        store.insert('slots', { id, cookId, date, start, end, maxPortions: hours.maxPortions, reserved: 0, state: 'open', discount: 0, bookings: [] });
        created++;
      }
    }
    return { hours, created };
  }
  getWorkingHours(cookId) { return store.get('workingHours', cookId); }
  // FR-16.2 Close Slot (and open it again)
  closeSlot(cookId, slotId) { ownSlot(cookId, slotId); return store.update('slots', slotId, { state: 'closed', discount: 0 }).rec; }
  openSlot(cookId, slotId) { ownSlot(cookId, slotId); return store.update('slots', slotId, { state: 'open', discount: 0 }).rec; }
  // FR-16.3 View Calendar: open, booked and closed slots
  getCalendar(cookId, weekStart) {
    const from = weekStart || today(), to = addDays(from, 7);
    const hours = this.getWorkingHours(cookId);
    return store.find('slots', s => s.cookId === cookId && s.date >= from && s.date < to && (Number(s.reserved) > 0 || onSchedule(s, hours)))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .map(s => ({ ...s, left: remaining(s), view: s.state === 'closed' ? 'closed' : (Number(s.reserved) > 0 ? 'booked' : 'open') }));
  }
  // FR-16.4 Block Closed Slots
  isOpen(slotId) { const s = store.get('slots', slotId); return !!s && availableForBooking(s.cookId)(s); }
  // open slots a customer can choose at checkout
  getOpenSlots(cookId, date) {
    const open = availableForBooking(cookId);
    return store.find('slots', s => s.cookId === cookId && remaining(s) > 0 && (!date || s.date === date) && open(s))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .map(s => ({ id: s.id, date: s.date, start: s.start, end: s.end, left: remaining(s), discount: s.state === 'last' ? Number(s.discount) : 0 }));
  }
}

function ownSlot(cookId, slotId) {
  const s = store.get('slots', slotId);
  if (!s || s.cookId !== cookId) fail(404, 'Slot not found');
  return s;
}
const toMin = hm => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const toHM = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

const settings = new CapacitySettingsManager();
const reservation = new ReservationManager();
const calendar = new CalendarManager();

module.exports = { settings, reservation, calendar, today, addDays, weekday };
