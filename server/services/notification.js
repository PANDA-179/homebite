// Notification Service  ·  provides INotify  ·  requires IMessaging  ·  port IAccount
// FR-15 Manage Notifications (owner: Mohamed Salama)
const store = require('../db/store');
const messaging = require('../external/messaging');
const { fail } = require('../http');

const DEFAULT_PREFS = { orderStatus: true, occurrences: true, email: true };

function getPrefs(userId) {
  const p = store.findOne('users', u => u.id === userId);
  return { ...DEFAULT_PREFS, ...((p && p.notifyPrefs) || {}) };
}

// FR-15.1 Set Notification Preferences
function setPrefs(userId, prefs) {
  const clean = {};
  for (const k of Object.keys(DEFAULT_PREFS)) if (k in prefs) clean[k] = !!prefs[k];
  if (!store.get('users', userId)) fail(404, 'User not found');
  store.update('users', userId, { notifyPrefs: { ...getPrefs(userId), ...clean } });
  return getPrefs(userId);
}

// INotify.notify: used by many services. kind = orderStatus | occurrences | general
function notify(userId, kind, text) {
  const prefs = getPrefs(userId);
  if (kind !== 'general' && prefs[kind] === false) return null;
  const { rec } = store.insert('notifications', { userId, kind, text, read: false }, 'ntf');
  const user = store.get('users', userId);
  if (prefs.email && user) messaging.send(user.email, 'HomeBite', text);
  return rec;
}

// FR-15.2 Notify Status Change
function notifyStatusChange(userId, orderId, status) {
  return notify(userId, 'orderStatus', `Your order ${orderId} is now ${status}.`);
}

// FR-15.3 Notify Occurrence Decision
function notifyOccurrence(userId, date, decision) {
  return notify(userId, 'occurrences', `Your repeated order for ${date} was ${decision} by the cook.`);
}

// FR-15.4 View Notification History
function getHistory(userId) {
  return store.find('notifications', n => n.userId === userId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function countUnread(userId) {
  return store.find('notifications', n => n.userId === userId && !n.read).length;
}

function markAllRead(userId) {
  getHistory(userId).filter(n => !n.read).forEach(n => store.update('notifications', n.id, { read: true }));
  return { ok: true };
}

module.exports = { getPrefs, setPrefs, notify, notifyStatusChange, notifyOccurrence, getHistory, countUnread, markAllRead };
