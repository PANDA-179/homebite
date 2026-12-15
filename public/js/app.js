// App shell: hash router + role-based navigation (customer, cook, admin pages are separate, as the bonus asks).
import { session, get } from './api.js';
import { $, render, html, raw, toast, money } from './ui.js';
import { enter, pop } from './motion.js';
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

// Phone bottom tabs: the 5 pages each role opens most. The full list stays in the header menu.
const ICON = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10', cart: 'M5 7h14l-1.3 11.2a2 2 0 0 1-2 1.8H8.3a2 2 0 0 1-2-1.8zM9 7V6a3 3 0 0 1 6 0v1',
  orders: 'M7 3.5h10v17l-2.5-1.6L12 20.5l-2.5-1.6L7 20.5zM9.5 8h5M9.5 11.5h5', plans: 'M4 6.5h16v13H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0', menu: 'M5 5h14v14H5zM9 9h6M9 12.5h6M9 16h3',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2', chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3', shield: 'M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z',
  check: 'M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6zM8.5 12l2.5 2.5 4.5-5', flag: 'M5 21V4h11l-1.5 4L16 12H5', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  key: 'M14.5 9.5a4 4 0 1 0-3.2 3.9L13 15h2v2h2v2h3.5v-3.5l-6.1-6.1', plus: 'M12 4v16M4 12h16',
};
const TABS = {
  guest: [['#/', 'Browse', 'home'], ['#/login', 'Log in', 'key'], ['#/register', 'Sign up', 'plus']],
  customer: [['#/', 'Home', 'home'], ['#/cart', 'Cart', 'cart', 'cart'], ['#/orders', 'Orders', 'orders'], ['#/plans', 'Plans', 'plans'], ['#/account', 'Account', 'user']],
  cook: [['#/kitchen/orders', 'Orders', 'orders'], ['#/kitchen/menu', 'Menu', 'menu'], ['#/kitchen/capacity', 'Capacity', 'clock'], ['#/kitchen/report', 'Report', 'chart'], ['#/account', 'Account', 'user']],
  admin: [['#/admin', 'Overview', 'chart'], ['#/admin/applications', 'Cooks', 'check'], ['#/admin/disclosures', 'Allergens', 'shield'], ['#/admin/complaints', 'Reports', 'flag'], ['#/admin/reviews', 'Reviews', 'star']],
};
const svg = k => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[k]}"/></svg>`);
const isOn = (path, href) => '#' + path === href || (href !== '#/' && ('#' + path).startsWith(href + '/'));
const SHOP = /^\/($|meal\/|cook\/|favorites)/;   // pages where the floating "View cart" bar helps
let lastCart = 0;

async function drawNav(path) {
  const user = session.user(), role = user ? user.role : 'guest';
  const counts = {}; let cartTotal = 0;
  if (user) {
    try {
      const n = await get('/account/notifications'); counts.unread = n.filter(x => !x.read).length;
      if (role === 'customer') { const c = await get('/ordering/cart'); const items = c.items || [];
        counts.cart = items.reduce((s, i) => s + i.portions, 0); cartTotal = items.reduce((s, i) => s + i.price * i.portions, 0); }
    } catch { /* badges are optional */ }
  }
  const badge = k => k && counts[k] ? html`<span class="badge">${counts[k]}</span>` : '';
  render($('#nav'), [NAV[role].map(([href, label, b]) => html`<a href="${href}" class="${isOn(path, href) ? 'on' : ''}">${label}${badge(b)}</a>`),
    user ? html`<span class="who">${user.name} · ${role}</span><a href="#/logout">Log out</a>` : '']);
  render($('#tabbar'), TABS[role].map(([href, label, ic, b]) => html`<a href="${href}" class="${isOn(path, href) ? 'on' : ''}" ${b === 'cart' ? raw('data-cart-target') : ''}>${svg(ic)}${label}${badge(b)}</a>`));
  const cartBtn = $('#cartBtn'); cartBtn.hidden = role !== 'customer'; render(cartBtn, [svg('cart'), badge('cart')]);
  const bar = $('#cartbar'), n = counts.cart || 0;
  bar.hidden = !(role === 'customer' && n && SHOP.test(path));
  render(bar, html`<span><span class="n">${n}</span> View cart</span><span>${money(cartTotal)}</span>`);
  if (n > lastCart) document.querySelectorAll('#cartBtn .badge, #tabbar .badge, #cartbar .n').forEach(b => pop(b));
  lastCart = n;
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
  render(fresh, html`<div class="sk sk-head" style="border:0"><i style="height:100%;margin:0"></i></div><div class="sk-grid">${[1, 2, 3, 4, 5, 6].map(() => html`<div class="sk"><b></b><i></i><i></i></div>`)}</div>`);
  try { await r.view({ app: fresh, params, query: new URLSearchParams(query), user, refresh: route, home: () => HOME[(session.user() || {}).role] || '#/' }); }
  catch (e) { render(fresh, html`<div class="alert bad">${e.message}</div>`); }
  window.scrollTo(0, 0); enter(fresh);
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
