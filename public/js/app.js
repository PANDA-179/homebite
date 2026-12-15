// App shell: hash router + role-based navigation (customer, cook, admin pages are separate, as the bonus asks).
import { session, get } from './api.js';
import { $, render, html, toast } from './ui.js';
import * as account from './pages/account.js';   // Marawan
import * as browse from './pages/browse.js';     // Marawan
import * as orders from './pages/orders.js';     // Mohamed
import * as kitchen from './pages/kitchen.js';   // Aly
import * as finance from './pages/finance.js';   // Loay
import * as admin from './pages/admin.js';       // Youssef

const routes = { ...account.routes, ...browse.routes, ...orders.routes, ...kitchen.routes, ...finance.routes, ...admin.routes };
const HOME = { customer: '#/', cook: '#/kitchen/orders', admin: '#/admin' };

const NAV = {
  guest: [['#/', 'Browse meals'], ['#/login', 'Log in'], ['#/register', 'Create account']],
  customer: [['#/', 'Browse'], ['#/cart', 'Cart', 'cart'], ['#/orders', 'My orders'], ['#/plans', 'Meal plans'], ['#/favorites', 'Favorites'],
    ['#/notifications', 'Notifications', 'unread'], ['#/account', 'Account']],
  cook: [['#/kitchen/orders', 'Orders'], ['#/kitchen/menu', 'Menu'], ['#/kitchen/capacity', 'Capacity'], ['#/kitchen/costs', 'Costs'],
    ['#/kitchen/report', 'Report'], ['#/kitchen/delivery', 'Delivery'], ['#/kitchen/verify', 'Verification'], ['#/notifications', 'Notifications', 'unread'], ['#/account', 'Account']],
  admin: [['#/admin', 'Overview'], ['#/admin/applications', 'Cook checks'], ['#/admin/disclosures', 'Disclosures'], ['#/admin/complaints', 'Complaints'],
    ['#/admin/reviews', 'Reviews'], ['#/admin/decisions', 'Decision log']],
};

function match(path) {
  for (const [pattern, route] of Object.entries(routes)) {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    const m = path.match(re);
    if (m) return { route, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

async function drawNav(path) {
  const user = session.user(), role = user ? user.role : 'guest';
  const counts = {};
  if (user) {
    try {
      const n = await get('/account/notifications'); counts.unread = n.filter(x => !x.read).length;
      if (role === 'customer') { const c = await get('/ordering/cart'); counts.cart = (c.items || []).reduce((s, i) => s + i.portions, 0); }
    } catch { /* badges are optional */ }
  }
  const nav = $('#nav');
  render(nav, [NAV[role].map(([href, label, badge]) => html`<a href="${href}" class="${'#' + path === href || (href !== '#/' && ('#' + path).startsWith(href + '/')) ? 'on' : ''}">${label}${badge && counts[badge] ? html`<span class="badge">${counts[badge]}</span>` : ''}</a>`),
    user ? html`<span class="who">${user.name} · ${role}</span><a href="#/logout">Log out</a>` : '']);
}

async function route() {
  const [path, query = ''] = (location.hash.slice(1) || '/').split('?');
  const found = match(path);
  const app = $('#app');
  $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  if (!found) { render(app, html`<div class="empty"><h2>Page not found</h2><p><a href="#/">Back to meals</a></p></div>`); return drawNav(path); }
  const user = session.user();
  const { route: r, params } = found;
  if (r.roles && !user) { location.hash = '#/login?next=' + encodeURIComponent(location.hash); return; }
  if (r.roles && !r.roles.includes(user.role)) { location.hash = HOME[user.role]; return; }
  if (r.guestOnly && user) { location.hash = HOME[user.role]; return; }
  drawNav(path);
  const fresh = app.cloneNode(false); app.replaceWith(fresh);   // drop old event listeners
  render(fresh, html`<div class="skeleton"></div>`);
  try { await r.view({ app: fresh, params, query: new URLSearchParams(query), user, refresh: route, home: () => HOME[(session.user() || {}).role] || '#/' }); }
  catch (e) { render(fresh, html`<div class="alert bad">${e.message}</div>`); }
  window.scrollTo(0, 0);
}

export const refreshNav = () => drawNav((location.hash.slice(1) || '/').split('?')[0]);
export const homeFor = role => HOME[role] || '#/';

// Light/dark
const themeBtn = $('#theme');
const icon = () => render(themeBtn, document.documentElement.dataset.theme === 'dark'
  ? html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`
  : html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`);
themeBtn.onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('hb_theme', t); icon(); };
icon();
$('#menuBtn').onclick = e => { const open = $('#nav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', open); };

window.addEventListener('hashchange', route);
window.addEventListener('unhandledrejection', e => { toast(e.reason && e.reason.message || 'Something went wrong.', true); });
route();
