// Talks to the backend. The three groups match the three PM2 ports: IAccount, IMeal, IOrdering.
const KEY = 'hb_session';
export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } },
  set(s) { localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { localStorage.removeItem(KEY); },
  user() { return (this.get() || {}).user || null; },
};

export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

export async function api(method, path, body) {
  const s = session.get();
  const res = await fetch('/api' + path, {
    method, headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s.token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw new ApiError('Cannot reach the server. Check your connection.', 0); });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && s) { session.clear(); location.hash = '#/login'; }
  if (!res.ok) throw new ApiError(data.error || 'Something went wrong.', res.status);
  return data;
}
export const get = p => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const put = (p, b = {}) => api('PUT', p, b);
export const del = p => api('DELETE', p);
export const qs = o => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) u.set(k, Array.isArray(v) ? v.join(',') : v); const s = u.toString(); return s ? '?' + s : ''; };
