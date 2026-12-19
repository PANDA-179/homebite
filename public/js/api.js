// Talks to the backend. The three groups match the three PM2 ports: IAccount, IMeal, IOrdering.
const KEY = 'hb_session';
let pages;
const updates = new Map();
export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } },
  set(s) { pages = null; localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { pages = null; updates.clear(); localStorage.removeItem(KEY); },
  user() { return (this.get() || {}).user || null; },
};

export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

export async function api(method, path, body, authenticated = true) {
  if (method !== 'GET') pages = null;
  const s = authenticated && session.get();
  const headers = { 'content-type': 'application/json' };
  if (s) {
    headers.authorization = 'Bearer ' + s.token;
    if (updates.size) headers['X-Homebite-Updated'] = [...updates].map(([key, at]) => key + ':' + at).join(',');
  }
  const res = await fetch('/api' + path, {
    keepalive: path === '/account/logout',
    method, headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw new ApiError('Cannot reach the server. Check your connection.', 0); });
  const data = await res.json().catch(() => null);
  if (method !== 'GET') pages = null;
  // A slow request from a previous account must never sign a newer session out.
  if (res.status === 401 && s && session.get()?.token === s.token) {
    session.clear();
    const next = location.hash;
    location.hash = next && next !== '#/logout' ? '#/login?next=' + encodeURIComponent(next) : '#/login';
  }
  if (!res.ok) throw new ApiError(data?.error || 'Something went wrong.', res.status);
  if (data === null) throw new ApiError('The server returned an empty response. Try again.', res.status);
  const changed = res.headers.get('X-Homebite-Updated');
  if (changed && path !== '/account/logout') {
    for (const entry of changed.split(',')) {
      const [table, at] = entry.split(':');
      if (Number(at) > (updates.get(table) || 0)) updates.set(table, Number(at));
    }
  }
  return data;
}
// A fresh role snapshot answers page reads at once. Without one, the reads a page
// starts together share one request for just their tables, and the full snapshot
// then loads behind the page. Private pages stay in memory, never shared between logins.
const FRESH_MS = 8000; // matches the server's Sheets refresh interval
function prefetch(s) {
  if (pages?.token === s.token && (!pages.data || Date.now() < pages.expires)) return;
  const entry = pages = { token: s.token };
  api('GET', '/pages/' + s.user.role).then(data => {
    if (pages === entry) Object.assign(entry, { data, expires: Date.now() + FRESH_MS });
  }, () => { if (pages === entry) pages = null; });
}
let batch = null;
function readBatched(s, path) {
  if (batch?.token !== s.token) {
    const b = batch = { token: s.token, paths: new Set() };
    b.promise = new Promise(resolve => setTimeout(resolve)).then(() => {
      if (batch === b) batch = null;
      return api('GET', '/pages/' + s.user.role + qs({ paths: [...b.paths] }));
    });
    // A tick later, so requests the page makes with these results reach the server first.
    b.promise.then(() => setTimeout(prefetch, 0, s), () => {});
  }
  batch.paths.add(path);
  return batch.promise;
}

// Per-record details and filtered queries always go to their own endpoints.
const grouped = new Set([
  '/account/navigation', '/account/profile', '/account/me', '/account/notifications', '/account/complaints/mine',
  '/account/admin/summary', '/account/admin/applications', '/account/admin/complaints',
  '/meal/options', '/meal/favorites', '/meal/reviews/mine', '/meal/admin/reviews', '/meal/admin/decisions', '/meal/admin/disclosures',
  '/meal/my/profile', '/meal/my/meals', '/meal/my/costs', '/meal/my/report',
  '/ordering/cart', '/ordering/orders', '/ordering/prefs', '/ordering/plans', '/ordering/recurring',
  '/ordering/cook/orders', '/ordering/cook/history', '/ordering/cook/capacity', '/ordering/cook/delivery',
]);
export async function get(path) {
  const s = session.get();
  if (s?.token && grouped.has(path)) {
    const fresh = pages?.token === s.token && pages.data && Date.now() < pages.expires;
    const data = fresh ? pages.data : await readBatched(s, path);
    if (session.get()?.token !== s.token) throw new ApiError('The session has changed.', 401);
    if (Object.hasOwn(data, path)) return data[path];
  }
  return api('GET', path);
}
export const getPublic = p => api('GET', p, undefined, false);
export const post = (p, b = {}) => api('POST', p, b);
export const put = (p, b = {}) => api('PUT', p, b);
export const del = p => api('DELETE', p);
export const qs = o => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) u.set(k, Array.isArray(v) ? v.join(',') : v); const s = u.toString(); return s ? '?' + s : ''; };
