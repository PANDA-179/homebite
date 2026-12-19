// Port IOrdering (PM2 Level 0): Meal Planning, Order, Capacity and Delivery services
const router = require('express').Router();
const page = require('./pages').forPort(router, '/ordering');
const { wrap } = require('../http');
const { auth } = require('./auth');
const planning = require('../services/planning');
const order = require('../services/order');
const capacity = require('../services/capacity');
const delivery = require('../services/delivery');

// ---- Order Service: checkout and tracking (FR-04, Mohamed) ----
page('/cart', 'customer', ['orders', 'cooks', 'meals', 'deliverySettings'], req => order.checkout.getCart(req.user.id) || { items: [] });
router.post('/cart', auth('customer'), wrap(req => order.checkout.addToCart(req.user.id, req.body.mealId, req.body.portions, req.body.replace))); // FR-04.1
router.put('/cart/:mealId', auth('customer'), wrap(req => order.checkout.setItem(req.user.id, req.params.mealId, req.body.portions) || { items: [] }));
router.post('/cart/total', auth('customer'), wrap(req => order.checkout.getTotal(req.user.id, req.body)));       // FR-04.3, FR-17.4
router.post('/orders', auth('customer'), wrap(req => order.checkout.placeOrder(req.user.id, req.body)));        // FR-04.2, FR-17.1, FR-17.5
page('/orders', 'customer', ['orders', 'cooks', 'deliverySettings'], req => order.tracking.listMine(req.user.id));                    // FR-04.4, FR-17.6
router.post('/orders/:id/cancel', auth('customer'), wrap(req => order.tracking.cancelOrder(req.user.id, req.params.id))); // FR-04.5

// ---- Order Service: incoming orders (FR-07, Aly) ----
page('/cook/orders', 'cook', ['orders', 'cooks'], req => ({ pending: order.requests.getPending(req.user.id), active: order.requests.getActive(req.user.id) })); // FR-07.1
router.post('/cook/orders/:id/decision', auth('cook'), wrap(req => order.requests.handle(req.user.id, req.params.id, req.body.decision, req.body.reason))); // FR-07.2, FR-07.3
router.post('/cook/orders/:id/status', auth('cook'), wrap(req => order.requests.updateStatus(req.user.id, req.params.id, req.body.status)));  // FR-07.4
page('/cook/history', 'cook', ['orders', 'cooks'], req => order.requests.getHistory(req.user.id, req.query.customer));  // FR-07.5

// ---- Capacity Service (FR-06, FR-16, Aly) ----
router.get('/slots/:cookId', wrap(req => capacity.calendar.getOpenSlots(req.params.cookId, req.query.date)));
page('/cook/capacity', 'cook', ['slots', 'dailyPortions', 'workingHours'], req => ({ hours: capacity.calendar.getWorkingHours(req.user.id),
  portions: capacity.settings.listDailyPortions(req.user.id), calendar: capacity.calendar.getCalendar(req.user.id, req.query.week) })); // FR-16.3
router.put('/cook/hours', auth('cook'), wrap(req => capacity.calendar.setWorkingHours(req.user.id, req.body)));      // FR-16.1, FR-16.2
router.put('/cook/portions', auth('cook'), wrap(req => capacity.settings.setDailyPortions(req.user.id, req.body.mealId, req.body.date, req.body.portions))); // FR-06.1
router.put('/cook/slots/:id/limit', auth('cook'), wrap(req => capacity.settings.setSlotLimit(req.user.id, req.params.id, req.body.maxPortions)));  // FR-06.2
router.post('/cook/slots/:id/close', auth('cook'), wrap(req => capacity.calendar.closeSlot(req.user.id, req.params.id)));  // FR-16.4
router.post('/cook/slots/:id/open', auth('cook'), wrap(req => capacity.calendar.openSlot(req.user.id, req.params.id)));
router.post('/cook/slots/:id/last', auth('cook'), wrap(req => capacity.settings.offerLastPortions(req.user.id, req.params.id, req.body.discount))); // FR-06.7

// ---- Delivery Service (FR-17, Youssef) ----
router.get('/delivery/:cookId', wrap(req => delivery.getOptions(req.params.cookId)));                                // FR-17.2, FR-17.3
page('/cook/delivery', 'cook', ['deliverySettings'], req => delivery.getSettings(req.user.id));
router.put('/cook/delivery/pickup', auth('cook'), wrap(req => delivery.setPickupWindows(req.user.id, req.body.windows, req.body.pickupAddress))); // FR-17.2
router.put('/cook/delivery/areas', auth('cook'), wrap(req => delivery.setDeliveryAreas(req.user.id, req.body.areas)));  // FR-17.3

// ---- Meal Planning Service (FR-03, FR-09, Mohamed) ----
page('/prefs', 'customer', ['householdPrefs'], req => planning.getPreferences(req.user.id) || {});
router.put('/prefs', auth('customer'), wrap(req => planning.savePreferences(req.user.id, req.body)));            // FR-03.1 to FR-03.4
router.post('/plans', auth('customer'), wrap(req => planning.generatePlans(req.user.id, req.body.days)));        // FR-03.5 to FR-03.7
page('/plans', 'customer', ['plans'], req => planning.listPlans(req.user.id));
router.post('/plans/:id/order', auth('customer'), wrap(req => planning.orderPlan(req.user.id, req.params.id, req.body))); // FR-03.8
page('/recurring', 'customer', ['recurring'], req => planning.listRecurring(req.user.id));
router.post('/recurring', auth('customer'), wrap(req => planning.createRecurring(req.user.id, req.body)));      // FR-09.1, FR-09.2
router.post('/recurring/:id/stop', auth('customer'), wrap(req => planning.stopRecurring(req.user.id, req.params.id))); // FR-09.6
router.post('/admin/scheduler', auth('admin'), wrap(() => planning.runScheduler()));                            // FR-09.3 (runs by itself too)

module.exports = router;
