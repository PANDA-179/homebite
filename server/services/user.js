// User Service  ·  provides IUser  ·  requires INotify, IMaps  ·  port IAccount
// FR-01 Manage User Accounts (owner: Marawan Hazem El Serafy)
// Its own data: accounts and addresses. Every other service only asks it about users.
const crypto = require('crypto');
const store = require('../db/store');
const maps = require('../external/maps');
const notify = require('./notification');
const { fail } = require('../http');

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const sessions = new Map(); // token -> userId

function hash(password, salt = crypto.randomBytes(8).toString('hex')) {
  return salt + ':' + crypto.scryptSync(String(password), salt, 32).toString('hex');
}
function checkHash(password, stored) {
  const [salt] = String(stored).split(':');
  const a = Buffer.from(hash(password, salt)); const b = Buffer.from(String(stored));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function publicUser(u) {
  if (!u) return null;
  const { passHash, resetCode, resetExpires, failed, ...rest } = u;
  return rest;
}

function validate({ name, phone, email, password }) {
  if (!name || String(name).trim().length < 2) fail(400, 'Enter your name.');
  if (!/^\+?\d{10,14}$/.test(String(phone || '').replace(/\s/g, ''))) fail(400, 'Enter a valid phone number.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || ''))) fail(400, 'Enter a valid email.');
  if (password !== undefined && String(password).length < 6) fail(400, 'The password needs at least 6 characters.');
}

// FR-01.1 Register (customer or home cook)
function register({ name, phone, email, password, role }) {
  if (!['customer', 'cook'].includes(role)) fail(400, 'Choose customer or home cook.');
  validate({ name, phone, email, password });
  const mail = String(email).toLowerCase().trim();
  if (store.findOne('users', u => u.email === mail)) fail(409, 'This email is already registered.');
  const { rec } = store.insert('users', {
    role, name: String(name).trim(), phone: String(phone).trim(), email: mail,
    passHash: hash(password), failed: 0, lockedUntil: '', suspended: false, allergies: []
  }, 'usr');
  notify.notify(rec.id, 'general', `Welcome to HomeBite, ${rec.name}!`);
  return login({ email: mail, password });
}

// FR-01.2 Log In  +  FR-01.3 Lock Account (5 failed attempts -> 15 minutes)
function login({ email, password }) {
  const mail = String(email || '').toLowerCase().trim();
  const u = store.findOne('users', x => x.email === mail);
  if (!u) fail(401, 'Wrong email or password.');
  if (u.suspended === true || u.suspended === 'TRUE') fail(403, 'This account is suspended. Contact HomeBite support.');
  if (u.lockedUntil && new Date(u.lockedUntil) > new Date()) {
    const mins = Math.ceil((new Date(u.lockedUntil) - new Date()) / 60000);
    fail(423, `Account locked after ${MAX_FAILS} failed attempts. Try again in ${mins} min.`);
  }
  if (!checkHash(password, u.passHash)) {
    const failed = Number(u.failed || 0) + 1;
    if (failed >= MAX_FAILS) {
      store.update('users', u.id, { failed: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() });
      fail(423, `Account locked for ${LOCK_MINUTES} minutes after ${MAX_FAILS} failed attempts.`);
    }
    store.update('users', u.id, { failed });
    fail(401, `Wrong email or password (${MAX_FAILS - failed} tries left).`);
  }
  store.update('users', u.id, { failed: 0, lockedUntil: '' });
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, u.id);
  return { token, user: publicUser(u) };
}

function logout(token) { sessions.delete(token); return { ok: true }; }

function authenticate(token) {
  const id = sessions.get(token);
  const u = id && store.get('users', id);
  if (!u || u.suspended === true) return null;
  return u;
}

// FR-01.4 Edit Profile (also the allergies used by FR-02.6)
function editProfile(userId, { name, phone, allergies }) {
  const u = store.get('users', userId) || fail(404, 'User not found');
  validate({ name, phone, email: u.email });
  const list = Array.isArray(allergies) ? allergies.map(a => String(a).trim().toLowerCase()).filter(Boolean) : u.allergies || [];
  store.update('users', userId, { name: String(name).trim(), phone: String(phone).trim(), allergies: list });
  return publicUser(store.get('users', userId));
}

// FR-01.5 Add Address (turned into coordinates through IMaps)
function addAddress(userId, { label, text }) {
  if (!text || String(text).trim().length < 5) fail(400, 'Write the full address.');
  const geo = maps.geocode(text);
  return store.insert('addresses', { userId, label: label || 'Home', text: String(text).trim(), lat: geo.lat, lng: geo.lng }, 'adr').rec;
}

// FR-01.6 Edit Address
function editAddress(userId, id, { label, text }) {
  const a = store.get('addresses', id);
  if (!a || a.userId !== userId) fail(404, 'Address not found');
  if (!text || String(text).trim().length < 5) fail(400, 'Write the full address.');
  const geo = maps.geocode(text);
  return store.update('addresses', id, { label: label || a.label, text: String(text).trim(), lat: geo.lat, lng: geo.lng }).rec;
}

function listAddresses(userId) { return store.find('addresses', a => a.userId === userId); }

// FR-01.7 Reset Password: a 6-digit code is sent through INotify -> IMessaging
function requestReset(email) {
  const u = store.findOne('users', x => x.email === String(email || '').toLowerCase().trim());
  if (!u) return { sent: true }; // same answer, so nobody can test which emails exist
  const code = String(crypto.randomInt(100000, 1000000));
  store.update('users', u.id, { resetCode: hash(code), resetExpires: new Date(Date.now() + 15 * 60000).toISOString() });
  notify.notify(u.id, 'general', `Your HomeBite password reset code is ${code} (valid 15 minutes).`);
  return { sent: true, demoCode: process.env.SHOW_RESET_CODE === '0' ? undefined : code };
}
function resetPassword({ email, code, password }) {
  const u = store.findOne('users', x => x.email === String(email || '').toLowerCase().trim());
  if (!u || !u.resetCode || new Date(u.resetExpires) < new Date() || !checkHash(code, u.resetCode)) fail(400, 'The code is wrong or expired.');
  if (String(password || '').length < 6) fail(400, 'The password needs at least 6 characters.');
  store.update('users', u.id, { passHash: hash(password), resetCode: '', resetExpires: '', failed: 0, lockedUntil: '' });
  return { ok: true };
}

// ---- IUser: used by other services ----
function getUser(id) { return publicUser(store.get('users', id)); }
function getAllergies(id) { const u = store.get('users', id); return (u && u.allergies) || []; }
function setSuspended(id, suspended) {
  const u = store.get('users', id) || fail(404, 'User not found');
  if (u.role === 'admin') fail(400, 'An admin account cannot be suspended.');
  store.update('users', id, { suspended: !!suspended });
  if (suspended) for (const [t, uid] of sessions) if (uid === id) sessions.delete(t);
  return publicUser(store.get('users', id));
}
function listUsers() { return store.all('users').map(publicUser); }

module.exports = { hash, register, login, logout, authenticate, editProfile, addAddress, editAddress, listAddresses,
  requestReset, resetPassword, getUser, getAllergies, setSuspended, listUsers, publicUser };
