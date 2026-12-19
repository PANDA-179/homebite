// Complaint Service  ·  provides IComplaint  ·  requires IOrder, IUser  ·  port IAccount
// FR-12 Manage Platform Operations (owner: Youssef Islam Elsayeh)
const store = require('../db/store');
const order = require('./order');
const user = require('./user');
const notify = require('./notification');
const { fail } = require('../http');

const STATUSES = ['open', 'in progress', 'resolved'];

// FR-12.1 Submit Complaint (about one of the customer's orders)
function submit(customerId, { orderId, text }) {
  const o = order.getOrder(orderId);
  if (!o || o.customerId !== customerId || o.status === 'draft') fail(404, 'Choose one of your orders.');
  const t = String(text || '').trim();
  if (t.length < 5) fail(400, 'Describe the problem in a few words.');
  return store.insert('complaints', { customerId, orderId, cookId: o.cookId, text: t.slice(0, 1000), status: 'open' }, 'cmp').rec;
}
function listMine(customerId) { return store.find('complaints', c => c.customerId === customerId); }

// FR-12.2 View Complaints (admin)
function list() {
  return store.all('complaints').map(c => ({ ...c,
    customerName: (user.getUser(c.customerId) || {}).name, cookName: (user.getUser(c.cookId) || {}).name
  })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
// FR-12.3 Change Complaint Status
function setStatus(id, status) {
  const c = store.get('complaints', id) || fail(404, 'Complaint not found');
  if (!STATUSES.includes(status)) fail(400, 'Status is open, in progress or resolved.');
  if (c.status === status) return c;
  store.update('complaints', id, { status });
  notify.notify(c.customerId, 'general', `Your complaint about order ${c.orderId} is now "${status}".`);
  return store.get('complaints', id);
}
// FR-12.4 Suspend Account
function suspend(adminId, userId, suspended) {
  if (adminId === userId) fail(400, 'You cannot suspend your own account.');
  const u = user.getUser(userId) || fail(404, 'User not found');
  if (u.role === 'admin') fail(400, 'Admin accounts cannot be suspended.');
  return user.setSuspended(userId, suspended !== false);
}
// FR-12.5 Summary of accounts and open complaints
function summary() {
  const users = user.listUsers().map(({ id, name, email, role, createdAt, suspended }) =>
    ({ id, name, email, role, createdAt, suspended: suspended === true || suspended === 'TRUE' }));
  const by = r => users.filter(u => u.role === r).length;
  return {
    customers: by('customer'), cooks: by('cook'), admins: by('admin'), suspended: users.filter(u => u.suspended === true).length,
    openComplaints: store.find('complaints', c => c.status !== 'resolved').length,
    pendingApplications: store.find('applications', a => a.status === 'pending').length,
    pendingDisclosures: store.find('disclosures', d => d.status === 'pending').length,
    users
  };
}

module.exports = { STATUSES, submit, listMine, list, setStatus, suspend, summary };
