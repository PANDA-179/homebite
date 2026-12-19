// Account pages: log in, register, reset password, profile, addresses, notification settings.
// FR-01 Manage Account (FR-01.1 to FR-01.7) and FR-15.1 · owner: Marawan Hazem El Serafy (Product Owner)
import { session, get, post, put } from '../api.js';
import { html, render, on, $, formData, toast, checks, head, owner, raw } from '../ui.js';
import { homeFor, refreshNav } from '../app.js';

const ALLERGENS = ['gluten', 'milk', 'eggs', 'nuts', 'peanuts', 'fish', 'shellfish', 'soy', 'sesame', 'mustard', 'celery'];
const DEMO = [['Customer', 'customer@homebite.test'], ['Home cook', 'omahmed@homebite.test'], ['Admin', 'admin@homebite.test'], ['Cook waiting for approval', 'salma@homebite.test']];

async function submitForm(form, fn) {
  const err = $('.form-err', form), btn = $('button[type=submit]', form);
  err.textContent = ''; btn.disabled = true;
  try { await fn(formData(form)); } catch (e) { err.textContent = e.message; } finally { btn.disabled = false; }
}
function signedIn(res, query) {
  session.set(res); toast('Welcome, ' + res.user.name);
  const next = query && query.get('next');
  location.hash = next?.startsWith('#/') && !/^#\/(login|logout|register|reset)($|\?)/.test(next)
    ? next : homeFor(res.user.role);
}

// FR-01.2 Log In (FR-01.3: the server locks the account after 5 failed tries)
async function login({ app, query }) {
  render(app, html`
  <section class="hero">
    <div>
      <p class="kicker">Home-cooked food in Alamein</p>
      <h1>Real kitchens. Real neighbours. Dinner sorted.</h1>
      <p>HomeBite links you with verified home cooks. Order for today, plan the week, or set a meal to repeat.</p>
      <div class="card flat demo-accounts">
        <p class="small muted">Demo accounts (password <b>homebite123</b>). Click one to fill the form.</p>
        <div class="grid g2">${DEMO.map(([label, email]) => html`<button class="btn sm" type="button" data-email="${email}"><span>${label}</span><span class="muted tiny">${email.split('@')[0]}</span></button>`)}</div>
      </div>
    </div>
    <form class="card" id="f" novalidate>
      <div class="row between"><h2>Log in</h2>${owner('Marawan', 'FR-01.2')}</div>
      <div class="field"><label for="em">Email</label><input id="em" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required></div>
      <p class="form-err" role="alert"></p>
      <button class="btn primary" type="submit" style="width:100%">Log in</button>
      <p class="small" style="margin-top:12px"><a href="#/reset">Forgot your password?</a> · <a href="#/register">Create an account</a></p>
    </form>
  </section>`);
  on(app, 'click', '[data-email]', (e, b) => { $('#em').value = b.dataset.email; $('#pw').value = 'homebite123'; $('#pw').focus(); });
  on(app, 'submit', '#f', (e, f) => { e.preventDefault(); submitForm(f, async d => signedIn(await post('/account/login', d), query)); });
}

// FR-01.1 Register
async function register({ app }) {
  render(app, html`
  <form class="card" id="f" style="max-width:520px;margin:0 auto" novalidate>
    <div class="row between"><h1>Create your account</h1>${owner('Marawan', 'FR-01.1')}</div>
    <div class="field"><label>I want to</label>
      <div class="checks"><label class="check"><input type="radio" name="role" value="customer" checked>Order meals</label>
      <label class="check"><input type="radio" name="role" value="cook">Cook and sell meals</label></div></div>
    <div class="field"><label for="n">Full name</label><input id="n" name="name" autocomplete="name" required></div>
    <div class="field"><label for="p">Phone</label><input id="p" name="phone" type="tel" placeholder="+20 10 0000 0000" autocomplete="tel" required></div>
    <div class="field"><label for="e">Email</label><input id="e" name="email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="w">Password</label><input id="w" name="password" type="password" autocomplete="new-password" required><p class="hint">At least 8 characters, with a letter and a number.</p></div>
    <p class="form-err" role="alert"></p>
    <button class="btn primary" type="submit" style="width:100%">Create account</button>
    <p class="small" style="margin-top:12px">Already have one? <a href="#/login">Log in</a></p>
  </form>`);
  on(app, 'submit', '#f', (e, f) => { e.preventDefault(); submitForm(f, async d => {
    const res = await post('/account/register', d);
    session.set(res); toast('Account created');
    location.hash = res.user.role === 'cook' ? '#/kitchen/menu' : '#/';
  }); });
}

// FR-01.7 Reset Password (the code goes through the notification service; the demo shows it on screen)
async function reset({ app }) {
  render(app, html`
  <div style="max-width:520px;margin:0 auto" class="stack">
    <div class="row between"><h1>Reset your password</h1>${owner('Marawan', 'FR-01.7')}</div>
    <form class="card" id="r1" novalidate>
      <h3>1. Get a code</h3>
      <div class="field"><label for="e">Email</label><input id="e" name="email" type="email" required></div>
      <p class="form-err" role="alert"></p>
      <button class="btn" type="submit">Send code</button>
      <p class="small muted" id="demo" style="margin-top:10px"></p>
    </form>
    <form class="card" id="r2" novalidate>
      <h3>2. Choose a new password</h3>
      <input type="hidden" name="email" id="e2">
      <div class="field"><label for="c">6-digit code</label><input id="c" name="code" inputmode="numeric" maxlength="6" required></div>
      <div class="field"><label for="w">New password</label><input id="w" name="password" type="password" autocomplete="new-password" required><p class="hint">At least 8 characters, with a letter and a number.</p></div>
      <p class="form-err" role="alert"></p>
      <button class="btn primary" type="submit">Save new password</button>
    </form>
  </div>`);
  on(app, 'submit', '#r1', (e, f) => { e.preventDefault(); submitForm(f, async d => {
    const r = await post('/account/reset/request', d); $('#e2').value = d.email;
    $('#demo').textContent = r.demoCode ? `Demo only: your code is ${r.demoCode}. In the real app it arrives by SMS or email.` : 'If this email has an account, a code is on its way.';
  }); });
  on(app, 'submit', '#r2', (e, f) => { e.preventDefault(); submitForm(f, async d => {
    if (!d.email) d.email = $('#e').value;
    await post('/account/reset/confirm', d); toast('Password changed. Log in with the new one.'); location.hash = '#/login';
  }); });
}

// FR-01.4 Edit Profile · FR-01.5 Add Address · FR-01.6 Edit Address · FR-15.1 Notification settings
async function profile({ app, user }) {
  const { user: u, addresses, prefs } = await get('/account/profile');
  render(app, html`
  ${head('Your account', u.email, owner('Marawan', 'FR-01.4 to FR-01.6'))}
  <div class="grid g2">
    <form class="card" id="pf" novalidate>
      <h2>Profile</h2>
      <div class="field"><label for="n">Name</label><input id="n" name="name" value="${u.name}" required></div>
      <div class="field"><label for="p">Phone</label><input id="p" name="phone" type="tel" value="${u.phone}" required></div>
      ${user.role === 'customer' ? html`<div class="field"><label>My allergies</label><div class="checks">${checks('allergies', ALLERGENS, u.allergies || [])}</div>
        <p class="hint">Browse can hide meals that contain these (FR-02.6).</p></div>` : ''}
      <p class="form-err" role="alert"></p>
      <button class="btn primary" type="submit">Save profile</button>
    </form>
    <div class="stack">
      <div class="card">
        <h2>Addresses</h2>
        <div class="list">${addresses.length ? addresses.map(a => html`
          <form class="addr" data-id="${a.id}" novalidate>
            <div class="grid" style="grid-template-columns:120px 1fr auto;gap:8px;align-items:end">
              <div><label class="tiny">Label</label><input name="label" value="${a.label}"></div>
              <div><label class="tiny">Address</label><input name="text" value="${a.text}"></div>
              <button class="btn sm" type="submit">Save</button>
            </div><p class="form-err"></p></form>`) : html`<p class="muted">No address yet.</p>`}</div>
        <form id="na" class="stack" novalidate style="margin-top:8px">
          <h3>Add an address</h3>
          <div class="grid" style="grid-template-columns:120px 1fr;gap:8px">
            <input name="label" placeholder="Home" aria-label="Label"><input name="text" placeholder="Building, street, area" aria-label="Address" required>
          </div>
          <p class="form-err" role="alert"></p>
          <button class="btn" type="submit">Add address</button>
        </form>
      </div>
      <form class="card" id="np">
        <div class="row between"><h2>Notifications</h2>${owner('Mohamed', 'FR-15.1')}</div>
        ${[['orderStatus', 'Order status changes'], ['occurrences', 'Recurring order updates'], ['email', 'Also send by email']].map(([k, l]) =>
          html`<label class="check" style="margin:4px 6px 4px 0"><input type="checkbox" data-single name="${k}" ${prefs[k] ? raw('checked') : ''}>${l}</label>`)}
        <p class="form-err" role="alert"></p>
        <button class="btn" type="submit" style="margin-top:8px">Save settings</button>
      </form>
    </div>
  </div>`);
  on(app, 'submit', '#pf', (e, f) => { e.preventDefault(); submitForm(f, async d => {
    const nu = await put('/account/me', d); session.set({ ...session.get(), user: nu }); toast('Profile saved'); refreshNav();
  }); });
  on(app, 'submit', '.addr', (e, f) => { e.preventDefault(); submitForm(f, async d => { await put('/account/addresses/' + f.dataset.id, d); toast('Address saved'); }); });
  on(app, 'submit', '#na', (e, f) => { e.preventDefault(); submitForm(f, async d => { await post('/account/addresses', d); toast('Address added'); profile({ app, user }); }); });
  on(app, 'submit', '#np', (e, f) => { e.preventDefault(); submitForm(f, async d => { await put('/account/notifications/prefs', d); toast('Settings saved'); }); });
}

async function logout() {
  const signingOut = post('/account/logout');
  session.clear(); toast('Logged out'); location.hash = '#/login';
  try { await signingOut; } catch { toast('Signed out here. The server could not confirm logout.', true); }
}

export const routes = {
  '/login': { view: login, guestOnly: true },
  '/register': { view: register, guestOnly: true },
  '/reset': { view: reset, guestOnly: true },
  '/account': { view: profile, roles: ['customer', 'cook', 'admin'] },
  '/logout': { view: logout },
};
