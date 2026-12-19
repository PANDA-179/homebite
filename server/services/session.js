// Vercel can route consecutive requests to different processes. Sign the user ID,
// issue time and a unique session ID. Roles and permissions always come from the DB.
const crypto = require('node:crypto');
const store = require('../db/store');

const LIFETIME = 7 * 24 * 60 * 60 * 1000;
// Existing Sheets deployments already have a shared server-only secret. Derive a
// separate key for this purpose. Offline development can use an ephemeral key.
const key = crypto.createHmac('sha256', process.env.SESSION_SECRET || process.env.SHEETS_TOKEN || crypto.randomBytes(32))
  .update('homebite/session/v1').digest();

function sign(payload) {
  return crypto.createHmac('sha256', key).update(payload).digest('base64url');
}

function issue(user) {
  const payload = Buffer.from(JSON.stringify({
    uid: user.id, sid: crypto.randomBytes(16).toString('hex'), issued: Date.now(),
    version: user.sessionVersion || ''
  })).toString('base64url');
  return payload + '.' + sign(payload);
}

function verify(token) {
  if (typeof token !== 'string' || token.length > 1024) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  const session = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (session.issued + LIFETIME <= Date.now()) return null;
  return session;
}

async function resolve(token) {
  const session = verify(token);
  if (!session) return null;
  // Registration can finish on one instance while another still has the old users tab.
  let user = store.get('users', session.uid);
  if (store.mode === 'google-sheets' && (!user || session.version !== (user.sessionVersion || ''))) {
    await store.refresh(['users'], true);
    user = store.get('users', session.uid);
  }
  if (!user || user.suspended === true || user.suspended === 'TRUE' ||
      session.version !== (user.sessionVersion || '') ||
      (user.revokedSessions || []).some(s => s.id === session.sid)) return null;
  return { user, session };
}

async function logout(token) {
  const current = await resolve(token);
  if (current) {
    const { user, session } = current;
    const revokedSessions = (user.revokedSessions || []).filter(s => s.expires > Date.now());
    revokedSessions.push({ id: session.sid, expires: session.issued + LIFETIME });
    await store.update('users', user.id, { revokedSessions }).done;
  }
  return { ok: true };
}

module.exports = { issue, logout, authenticate: async token => (await resolve(token))?.user || null };
