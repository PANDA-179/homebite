// Talks to the backend. The three groups match the three PM2 ports: IAccount, IMeal, IOrdering.
const KEY = 'hb_session';
export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } },
  set(s) { localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { localStorage.removeItem(KEY); },
  user() { return (this.get() || {}).user || null; },
};

export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

export async function api(method, path, body, authenticated = true) {
  const s = authenticated && session.get();
  const res = await fetch('/api' + path, {
    keepalive: path === '/account/logout',
    method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s.token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw new ApiError('Cannot reach the server. Check your connection.', 0); });
  const data = await res.json().catch(() => ({}));
  // A slow request from a previous account must never sign a newer session out.
  if (res.status === 401 && s && session.get()?.token === s.token) {
    session.clear();
    const next = location.hash;
    location.hash = next && next !== '#/logout' ? '#/login?next=' + encodeURIComponent(next) : '#/login';
  }
  if (!res.ok) throw new ApiError(data.error || 'Something went wrong.', res.status);
  return data;
}
export const get = p => api('GET', p);
export const getPublic = p => api('GET', p, undefined, false);
export const post = (p, b = {}) => api('POST', p, b);
export const put = (p, b = {}) => api('PUT', p, b);
export const del = p => api('DELETE', p);
export const qs = o => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) u.set(k, Array.isArray(v) ? v.join(',') : v); const s = u.toString(); return s ? '?' + s : ''; };
