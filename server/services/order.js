// Order Service  ·  provides IOrder (ICheckout, ITracking, IOrderRequests)  ·  requires ICatalog, ICapacity, IDelivery, INotify  ·  port IOrdering
// Service owner: Mohamed Salama (PM2 2.2)
// FR-04 Manage Orders (owner: Mohamed Salama) · FR-07 Manage Incoming Orders (owner: Aly Aldein Hassan)
// Level 2 managers: Checkout manager, Tracking manager, Request manager.
const store = require('../db/store');
const catalog = require('./catalog');
const capacity = require('./capacity');
const delivery = require('./delivery');
const user = require('./user');
const notify = require('./notification');
const { fail } = require('../http');

const FLOW = ['confirmed', 'preparing', 'ready', 'completed'];
const CANCELLABLE = ['pending', 'confirmed'];          // FR-04.5: before the cook starts preparing
const ADDRESS_VISIBLE = ['confirmed', 'preparing', 'ready', 'completed'];

// ---- IFulfillment (PM2 Figure 9): a new option is a new class, getTotal() never checks the type ----
class DeliveryOption {
  constructor(cookId, area) { this.cookId = cookId; this.area = area; }
  get name() { return 'delivery'; }
  getFee() { return delivery.getFee(this.cookId, this.area); }
}
class PickupOption {
  constructor(cookId, window) {
    this.cookId = cookId; this.window = window;
    if (!delivery.getOptions(cookId).pickupWindows.includes(window)) fail(400, 'Choose one of the cook\'s pickup windows.');
  }
  get name() { return 'pickup'; }
  getFee() { return 0; }
}
function fulfillment(cookId, { option, area, window }) {
  if (option === 'delivery') return new DeliveryOption(cookId, area);
  if (option === 'pickup') return new PickupOption(cookId, window);
  fail(400, 'Choose delivery or pickup.'); // FR-17.1
}

function priced(items) { return items.map(i => ({ ...i, price: catalog.getPrice(i.mealId) ?? i.price })); }
function money(n) { return Math.round(n * 100) / 100; }
function totals(cookId, items, choice) {
  const lines = priced(items);
  const subtotal = money(lines.reduce((s, i) => s + i.price * i.portions, 0));
  const discountPct = choice.slotId ? capacity.reservation.getDiscount(choice.slotId) : 0;   // FR-06.7
  const discount = money(subtotal * discountPct / 100);
  const fee = choice.option ? fulfillment(cookId, choice).getFee() : 0;                          // FR-17.4
  return { items: lines, subtotal, discountPct, discount, fee, total: money(subtotal - discount + fee) };
}
function checkSlot(cookId, slotId, portions) {
  const slot = store.get('slots', slotId);
  if (!slot || slot.cookId !== cookId) fail(400, 'Choose a time slot.');
  if (!capacity.calendar.isOpen(slotId)) fail(409, 'This slot is closed or has passed. Choose another one.');
  if (capacity.reservation.getRemaining(slotId) < portions) fail(409, `Only ${capacity.reservation.getRemaining(slotId)} portions are left in this slot.`);
  return slot;
}
function view(o, forCustomer) {
  const cook = store.get('cooks', o.cookId) || {}; const cust = store.get('users', o.customerId) || {};
  const out = { ...o, cookName: cook.kitchenName || (store.get('users', o.cookId) || {}).name, customerName: cust.name };
  if (forCustomer) out.pickupAddress = o.option === 'pickup' && ADDRESS_VISIBLE.includes(o.status) ? delivery.getPickupAddress(o.cookId) : ''; // FR-17.6
  if (!forCustomer) {
    // The cook gets the customer's contact details only after accepting the order.
    const reveal = ['confirmed', 'preparing', 'ready'].includes(o.status);
    out.customerPhone = reveal ? cust.phone : '';
    out.address = reveal ? o.address || '' : '';
  }
  return out;
}

// ---- Checkout manager ----
class CheckoutManager {
  getCartSummary(customerId) {
    const draft = store.findOne('orders', o => o.customerId === customerId && o.status === 'draft');
    const items = draft ? priced(draft.items) : [];
    return { cart: items.reduce((n, i) => n + Number(i.portions), 0),
      cartTotal: money(items.reduce((sum, i) => sum + i.portions * i.price, 0)) };
  }
  getCart(customerId) {
    const c = store.findOne('orders', o => o.customerId === customerId && o.status === 'draft');
    return c ? { ...view(c, true), ...totals(c.cookId, c.items, {}) } : null;
  }
  // FR-04.1 Choose Meals and portions
  addToCart(customerId, mealId, portions, replace) {
    const n = Number(portions);
    if (!Number.isInteger(n) || n < 1 || n > 50) fail(400, 'Choose between 1 and 50 portions.');
    if (!catalog.isAvailable(mealId)) fail(404, 'This meal is not available.');
    const meal = catalog.getMeal(mealId);
    const ways = delivery.getOptions(meal.cook.id);
    if (!capacity.calendar.getOpenSlots(meal.cook.id).length || (!ways.pickup && !ways.deliveryAreas.length)) {
      fail(400, 'This kitchen is not taking orders right now.'); // 409 asks to replace the cart
    }
    let cart = store.findOne('orders', o => o.customerId === customerId && o.status === 'draft');
    if (cart && cart.cookId !== meal.cook.id) {
      if (!replace) fail(409, 'Your cart has meals from another cook. Empty it first or replace it.');
      store.remove('orders', cart.id); cart = null;
    }
    if (!cart) {
      const items = [{ mealId, name: meal.name, price: meal.price, portions: n }];
      store.insert('orders', { customerId, cookId: meal.cook.id, items, status: 'draft' }, 'ord');
      return this.getCart(customerId);
    }
    const items = cart.items.filter(i => i.mealId !== mealId);
    const old = cart.items.find(i => i.mealId === mealId);
    const quantity = Number(old?.portions || 0) + n;
    if (quantity > 50) fail(400, 'You can add up to 50 portions of this meal.');
    items.push({ mealId, name: meal.name, price: meal.price, portions: quantity });
    store.update('orders', cart.id, { items });
    return this.getCart(customerId);
  }
  setItem(customerId, mealId, portions) {
    const cart = store.findOne('orders', o => o.customerId === customerId && o.status === 'draft') || fail(404, 'Your cart is empty.');
    const n = Number(portions);
    if (!Number.isInteger(n) || n < 0 || n > 50) fail(400, 'Choose a whole number from 0 to 50.');
    if (!cart.items.some(i => i.mealId === mealId)) fail(404, 'This meal is no longer in your cart.');
    const items = cart.items.map(i => (i.mealId === mealId ? { ...i, portions: n } : i)).filter(i => i.portions > 0);
    if (!items.length) { store.remove('orders', cart.id); return null; }
    store.update('orders', cart.id, { items });
    return this.getCart(customerId);
  }
  // FR-04.3 Show Order Total (with the delivery fee, FR-17.4)
  getTotal(customerId, choice) {
    const cart = store.findOne('orders', o => o.customerId === customerId && o.status === 'draft') || fail(404, 'Your cart is empty.');
    return totals(cart.cookId, cart.items, choice);
  }
  // FR-04.2 Create Order Request (delivery or pickup FR-17.1, slot and instructions FR-17.5)
  placeOrder(customerId, choice) {
    const cart = store.findOne('orders', o => o.customerId === customerId && o.status === 'draft') || fail(404, 'Your cart is empty.');
    const details = this.prepare(customerId, cart.cookId, cart.items, choice);
    store.update('orders', cart.id, details);
    requests.addRequest(cart.id);
    return view(store.get('orders', cart.id), true);
  }
  prepare(customerId, cookId, items, choice) {
    if (!choice.option) fail(400, 'Choose delivery or pickup.');
    // Keep the address text on the order, so later edits never change a past delivery.
    let address = '';
    if (choice.option === 'delivery') {
      const saved = user.listAddresses(customerId);
      const chosen = choice.addressId ? saved.find(a => a.id === choice.addressId) : saved[0];
      if (!chosen) fail(400, saved.length ? 'Choose one of your saved addresses.' : 'Add a delivery address in your account first.');
      address = chosen.text;
    }
    const t = totals(cookId, items, choice);
    if (choice.expectedTotal != null && Number(choice.expectedTotal) !== t.total) {
      fail(409, 'The order total changed. Refresh your cart to check the latest prices.');
    }
    const portions = items.reduce((s, i) => s + i.portions, 0);
    const slot = checkSlot(cookId, choice.slotId, portions);
    for (const item of items) {
      if (!catalog.isAvailable(item.mealId)) fail(409, 'A meal is no longer available. Check your selection.');
      const left = capacity.reservation.getPortionsLeft(item.mealId, slot.date);
      if (left !== null && left < item.portions) fail(409, `Only ${left} portions of this meal are available on ${slot.date}.`);
    }
    return {
      items: t.items, option: choice.option, area: choice.option === 'delivery' ? choice.area : '', address, window: choice.option === 'pickup' ? choice.window : '',
      slotId: slot.id, date: slot.date, slotLabel: `${slot.date} ${slot.start}-${slot.end}`, instructions: String(choice.instructions || '').slice(0, 300),
      subtotal: t.subtotal, discount: t.discount, fee: t.fee, total: t.total, status: 'pending', placedAt: store.now()
    };
  }
  // Validate every day before placing the first order or sending any notification.
  createPendingOrders(customerId, days, extra) {
    const prepared = days.map(({ cookId, items, choice }) => ({
      customerId, cookId, ...this.prepare(customerId, cookId, items, choice), ...extra
    }));
    return prepared.map(row => {
      const { rec } = store.insert('orders', row, 'ord');
      requests.addRequest(rec.id);
      return rec.id;
    });
  }
}

// ---- Tracking manager ----
class TrackingManager {
  // FR-04.4 Track Order Status
  listMine(customerId) {
    return store.find('orders', o => o.customerId === customerId && o.status !== 'draft')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).map(o => view(o, true));
  }
  getStatus(orderId) { const o = store.get('orders', orderId); return o ? o.status : null; }
  // FR-04.5 Cancel Order (only before the cook starts preparing)
  cancelOrder(customerId, orderId) {
    const o = store.get('orders', orderId);
    if (!o || o.customerId !== customerId) fail(404, 'Order not found');
    if (!CANCELLABLE.includes(o.status)) fail(409, 'The cook already started preparing this order, so it cannot be cancelled.');
    capacity.reservation.release(orderId);
    store.update('orders', orderId, { status: 'cancelled' });
    notify.notify(o.cookId, 'general', `Order ${orderId} was cancelled by the customer.`);
    return view(store.get('orders', orderId), true);
  }
}

// ---- Request manager (the cook's side) ----
class RequestManager {
  addRequest(orderId) {
    const o = store.get('orders', orderId);
    notify.notify(o.cookId, 'general', `New ${o.recurringId ? 'repeated order occurrence' : 'order request'} ${orderId} for ${o.slotLabel}.`);
  }
  // FR-07.1 View Pending Orders
  getPending(cookId) { return store.find('orders', o => o.cookId === cookId && o.status === 'pending').sort(byDate).map(o => view(o)); }
  getActive(cookId) { return store.find('orders', o => o.cookId === cookId && ['confirmed', 'preparing', 'ready'].includes(o.status)).sort(byDate).map(o => view(o)); }
  // FR-07.2 Accept Order (only if it fits the capacity: FR-06.5, FR-06.6, FR-09.5)  ·  FR-07.3 Reject Order with a reason
  handle(cookId, orderId, decision, reason) {
    const o = store.get('orders', orderId);
    if (!o || o.cookId !== cookId) fail(404, 'Order not found');
    if (o.status !== 'pending') fail(409, 'This order was already handled.');
    if (decision === 'accept') {
      const r = capacity.reservation.reserve(o.slotId, orderId, o.items);
      if (!r.ok) fail(409, 'Cannot accept: ' + r.why);
      store.update('orders', orderId, { status: 'confirmed' });
    } else if (decision === 'reject') {
      if (!reason || String(reason).trim().length < 3) fail(400, 'Write the reason for the rejection.');
      store.update('orders', orderId, { status: 'rejected', reason: String(reason).trim() });
    } else fail(400, 'Decision must be accept or reject.');
    const status = decision === 'accept' ? 'confirmed' : 'rejected';
    if (o.recurringId) notify.notifyOccurrence(o.customerId, o.date, decision === 'accept' ? 'approved' : `rejected (${reason})`); // FR-15.3
    else notify.notifyStatusChange(o.customerId, orderId, status + (reason && decision === 'reject' ? ` (${reason})` : ''));      // FR-15.2
    return view(store.get('orders', orderId));
  }
  // FR-07.4 Update Preparation Status: confirmed -> preparing -> ready -> completed
  updateStatus(cookId, orderId, status) {
    const o = store.get('orders', orderId);
    if (!o || o.cookId !== cookId) fail(404, 'Order not found');
    const i = FLOW.indexOf(o.status);
    if (i < 0 || FLOW[i + 1] !== status) fail(409, `The next status after "${o.status}" is "${FLOW[i + 1] || 'none'}".`);
    store.update('orders', orderId, { status, ...(status === 'completed' ? { completedAt: store.now() } : {}) });
    notify.notifyStatusChange(o.customerId, orderId, status);
    return view(store.get('orders', orderId));
  }
  // FR-07.5 View Order History (completed orders, optional customer name search)
  getHistory(cookId, customerName) {
    const q = String(customerName || '').toLowerCase();
    return store.find('orders', o => o.cookId === cookId && ['completed', 'rejected', 'cancelled'].includes(o.status)).map(o => view(o))
      .filter(o => !q || String(o.customerName).toLowerCase().includes(q)).sort((a, b) => byDate(b, a));
  }
  // used by FR-20 (Finance Service)
  getCompletedOrders(cookId, from, to) {
    return store.find('orders', o => o.cookId === cookId && o.status === 'completed' && (!from || o.date >= from) && (!to || o.date <= to));
  }
}
const byDate = (a, b) => String(a.slotLabel || '').localeCompare(String(b.slotLabel || ''));

const checkout = new CheckoutManager();
const tracking = new TrackingManager();
const requests = new RequestManager();

// IOrder: what other services may use
function getOrder(id) { return store.get('orders', id); }
function hasCompletedMeal(customerId, orderId, mealId) {
  const o = getOrder(orderId);
  return !!o && o.customerId === customerId && o.status === 'completed' && o.items.some(i => i.mealId === mealId);
}

module.exports = { checkout, tracking, requests, getOrder, hasCompletedMeal, getCompletedOrders: (c, f, t) => requests.getCompletedOrders(c, f, t) };
