// Port IAccount (PM2 Level 0): User, Verification, Notification and Complaint services
const router = require('express').Router();
const page = require('./pages').forPort(router, '/account');
const { wrap, fail } = require('../http');
const { auth } = require('./auth');
const user = require('../services/user');
const verification = require('../services/verification');
const notification = require('../services/notification');
const { checkout } = require('../services/order');
const complaint = require('../services/complaint');

// ---- User Service (FR-01, Marawan) ----
router.post('/register', wrap(req => user.register(req.body)));                                   // FR-01.1
router.post('/login', wrap(req => user.login(req.body)));                                         // FR-01.2, FR-01.3
router.post('/logout', wrap(req => user.logout((req.headers.authorization || '').slice(7))));
page('/navigation', 'all', ['notifications', 'orders', 'meals'], ({ user }) => ({
  unread: notification.countUnread(user.id),
  ...(user.role === 'customer' && checkout.getCartSummary(user.id))
}));
page('/profile', 'all', ['addresses'], req => ({
  user: user.publicUser(req.user), addresses: user.listAddresses(req.user.id), prefs: notification.getPrefs(req.user.id)
}));
page('/me', 'all', ['applications'], req => ({ user: user.publicUser(req.user),
  cookStatus: req.user.role === 'cook' ? verification.cookStatus.getStatus(req.user.id) : undefined }));
router.put('/me', auth(), wrap(req => user.editProfile(req.user.id, req.body)));                  // FR-01.4
router.get('/addresses', auth(), wrap(req => user.listAddresses(req.user.id)));
router.post('/addresses', auth(), wrap(req => user.addAddress(req.user.id, req.body)));           // FR-01.5
router.put('/addresses/:id', auth(), wrap(req => user.editAddress(req.user.id, req.params.id, req.body))); // FR-01.6
router.post('/reset/request', wrap(req => user.requestReset(req.body.email)));                    // FR-01.7
router.post('/reset/confirm', wrap(req => user.resetPassword(req.body)));

// ---- Verification Service (FR-11, Youssef) ----
router.post('/verification', auth('cook'), wrap(req => verification.applications.submit(req.user.id, req.body.docs))); // FR-11.1
router.get('/verification', auth('cook'), wrap(req => ({ status: verification.cookStatus.getStatus(req.user.id),
  applications: verification.applications.getByCook(req.user.id) })));
page('/admin/applications', 'admin', ['applications'], () => verification.reviews.getPendingApplications());   // FR-11.2
router.post('/admin/applications/:id', auth('admin'), wrap(req =>
  verification.reviews.review(req.params.id, req.body.decision, req.body.reason, req.user.id)));               // FR-11.3, FR-11.4

// ---- Notification Service (FR-15, Mohamed) ----
page('/notifications', 'all', ['notifications'], req => notification.getHistory(req.user.id));         // FR-15.4
router.post('/notifications/read', auth(), wrap(req => notification.markAllRead(req.user.id)));
router.get('/notifications/prefs', auth(), wrap(req => notification.getPrefs(req.user.id)));
router.put('/notifications/prefs', auth(), wrap(req => notification.setPrefs(req.user.id, req.body))); // FR-15.1

// ---- Complaint Service (FR-12, Youssef) ----
router.post('/complaints', auth('customer'), wrap(req => complaint.submit(req.user.id, req.body)));    // FR-12.1
page('/complaints/mine', 'customer', ['complaints'], req => complaint.listMine(req.user.id));
page('/admin/complaints', 'admin', ['complaints'], () => complaint.list());                           // FR-12.2
router.put('/admin/complaints/:id', auth('admin'), wrap(req => complaint.setStatus(req.params.id, req.body.status))); // FR-12.3
router.put('/admin/users/:id/suspend', auth('admin'), wrap(req => complaint.suspend(req.user.id, req.params.id, req.body.suspended))); // FR-12.4
page('/admin/summary', 'admin', ['applications', 'complaints', 'disclosures'], () => complaint.summary());                           // FR-12.5

module.exports = router;
