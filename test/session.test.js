const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');

// Exercise the actual Vercel handler with independent module caches and a shared
// in-memory stand-in for the Apps Script endpoint. Never use a real sheet here.
async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

async function instance(t) {
  const root = path.resolve(__dirname, '../server') + path.sep;
  for (const file of Object.keys(require.cache)) if (file.startsWith(root)) delete require.cache[file];
  const url = await listen(t, require('../server').handler);
  return async (route, token, body, changes) => {
    const res = await fetch(url + '/api' + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }),
        ...(changes && { 'x-homebite-updated': changes }) },
      body: JSON.stringify(body)
    });
    return { status: res.status, data: await res.json(), cache: res.headers.get('cache-control'),
      changes: res.headers.get('x-homebite-updated') };
  };
}

async function setup(t) {
  const calls = [];
  const data = { users: [] };
  const reject = new Set();
  process.env.VERCEL = '1';
  process.env.SHOW_RESET_CODE = '1';
  delete process.env.SESSION_SECRET;
  process.env.SHEETS_TOKEN = crypto.randomBytes(32).toString('hex');
  process.env.SHEETS_REFRESH_MS = '60000';
  process.env.SHEETS_URL = await listen(t, async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const { action, table, tables, row } = JSON.parse(text);
    calls.push({ action, table, tables });
    if (reject.has(table)) return res.end(JSON.stringify({ ok: false, error: 'Sheet unavailable' }));
    let result;
    if (action === 'getAll') {
      result = Object.fromEntries(tables.map(k => [k, data[k] || []]));
    } else if (action === 'insert') {
      (data[table] ||= []).push(row);
    } else if (action === 'update') {
      Object.assign(data[table].find(r => r.id === row.id), row);
    } else {
      throw Error('Unexpected Sheets call ' + action);
    }
    res.end(JSON.stringify({ ok: true, data: result }));
  });
  const a = await instance(t);
  t.mock.method(require('../server/external/messaging'), 'send', () => {});
  const credentials = { email: 'user@example.test', password: crypto.randomUUID() };
  data.users.push({ id: 'usr_1', email: credentials.email, role: 'customer', name: 'Test Customer',
    passHash: require('../server/services/user').hash(credentials.password), failed: 0, suspended: false });
  return { a, credentials, data, calls, reject };
}

test('a customer sees a saved address when the next request lands on a warm second server', async t => {
  const { a, credentials, calls } = await setup(t);
  const b = await instance(t);
  const { token } = (await a('/account/login', null, credentials)).data;
  assert.equal((await b('/pages/customer', token)).data['/account/profile'].addresses.length, 0);
  const saved = await a('/account/addresses', token, { text: 'Alamein test street' });
  assert.equal(saved.status, 200);
  const profile = (await b('/pages/customer', token, undefined, saved.changes)).data['/account/profile'];
  assert.equal(profile.addresses.length, 1);
  assert.deepEqual(calls.at(-1).tables, ['addresses']);
});

test('a failed Sheets write cannot appear as a successful save or a cached address', async t => {
  const { a, credentials, reject } = await setup(t);
  const { token } = (await a('/account/login', null, credentials)).data;
  reject.add('addresses');
  assert.equal((await a('/account/addresses', token, { text: 'Alamein test street' })).status, 503);
  assert.deepEqual((await a('/account/profile', token)).data.addresses, []);
});

test('registration rejects missing passwords and follows the password hint', async t => {
  const { a, data } = await setup(t);
  const person = { name: 'New Customer', phone: '01234567890', email: 'person@example.test', role: 'customer' };
  assert.equal((await a('/account/register', null, person)).status, 400);
  assert.equal((await a('/account/register', null, { ...person, password: 'lettersOnly' })).status, 400);
  assert.equal(data.users.length, 1);
});

test('a customer can open the cart and account on another server after login', async t => {
  const { a, credentials } = await setup(t);
  const b = await instance(t);
  const login = await a('/account/login', null, credentials);
  assert.equal(login.status, 200);
  const { token } = login.data;
  assert.equal((await b('/ordering/cart', token)).status, 200);
  assert.equal((await b('/account/me', token)).data.user.id, 'usr_1');
  assert.equal((await b('/account/profile', token)).data.user.id, 'usr_1');
  assert.equal((await b('/account/admin/summary', token)).status, 403);
  assert.equal((await b('/ordering/cart')).status, 401);
});

test('a normal sign-in reads just users and does not write to Sheets', async t => {
  const { a, credentials, calls } = await setup(t);
  assert.equal((await a('/account/login', null, credentials)).status, 200);
  assert.deepEqual(calls, [{ action: 'getAll', tables: ['users'], table: undefined }]);
});

test('role pages share one private Sheets read and enforce the same permissions as individual routes', async t => {
  const { a, credentials, data, calls } = await setup(t);
  for (const role of ['cook', 'admin']) {
    data.users.push({ ...data.users[0], id: role, role, email: role + '@example.test' });
  }
  data.notifications = [{ id: 'private', userId: 'cook', text: 'Cook only', read: false }];
  data.addresses = [{ id: 'addr', userId: 'usr_1', text: 'Customer only' }];
  data.meals = [{ id: 'other', cookId: 'another', name: 'Separate menu' }];
  for (const role of ['customer', 'cook', 'admin']) {
    const client = await instance(t);
    const { token } = (await client('/account/login', null, {
      ...credentials, email: role === 'customer' ? credentials.email : role + '@example.test'
    })).data;
    const before = calls.length;
    const pages = await client('/pages/' + role, token);
    assert.equal(pages.status, 200);
    assert.match(pages.cache, /private, no-store/);
    assert.equal(calls.length, before + 1);
    assert.ok(calls.at(-1).tables.length < 22);
    assert.equal(Boolean(pages.data['/account/admin/summary']), role === 'admin');
    assert.equal(Boolean(pages.data['/ordering/cook/orders']), role === 'cook');
    assert.equal(Boolean(pages.data['/ordering/plans']), role === 'customer');
    assert.ok(!JSON.stringify(pages.data).includes('passHash'));
    if (role !== 'customer') assert.ok(!JSON.stringify(pages.data).includes('Customer only'));
    if (role !== 'cook') assert.ok(!JSON.stringify(pages.data).includes('Cook only'));
    for (const [route, expected] of Object.entries(pages.data)) {
      const direct = await client(route, token);
      assert.equal(direct.status, 200, route);
      assert.deepEqual(direct.data, expected, route);
    }
    assert.equal((await client('/pages/' + (role === 'admin' ? 'cook' : 'admin'), token)).status, 403);
    if (role === 'cook') assert.equal((await client('/meal/my/meals/other/recipe', token)).status, 404);
  }
  assert.equal((await a('/pages/customer')).status, 401);
});

test('logout revokes only that browser, including on a fresh server', async t => {
  const { a, credentials } = await setup(t);
  const first = (await a('/account/login', null, credentials)).data.token;
  const second = (await a('/account/login', null, credentials)).data.token;
  const b = await instance(t);
  assert.equal((await b('/account/logout', first, {})).status, 200);
  const c = await instance(t);
  assert.equal((await c('/account/me', first)).status, 401);
  const me = await c('/account/me', second);
  assert.equal(me.status, 200);
  for (const field of ['passHash', 'sessionVersion', 'revokedSessions']) assert.ok(!(field in me.data.user));
});

test('expired sessions, suspended accounts and old passwords cannot authorize a cart', async t => {
  const { a, credentials, data } = await setup(t);
  const { token } = (await a('/account/login', null, credentials)).data;
  const now = Date.now();
  const clock = t.mock.method(Date, 'now', () => now + 8 * 86400000);
  assert.equal((await a('/ordering/cart', token)).status, 401);
  clock.mock.restore();
  data.users[0].suspended = 'TRUE';
  const b = await instance(t);
  assert.equal((await b('/ordering/cart', token)).status, 401);
  data.users[0].suspended = false;
  const reset = await instance(t);
  t.mock.method(require('../server/external/messaging'), 'send', () => {});
  const { demoCode } = (await reset('/account/reset/request', null, { email: credentials.email })).data;
  const confirmation = await reset('/account/reset/confirm', null, {
    email: credentials.email, password: crypto.randomUUID(), code: demoCode
  });
  assert.equal(confirmation.status, 200);
  const c = await instance(t);
  assert.equal((await c('/ordering/cart', token)).status, 401);
});

test('login failures persist, reset on success, and lock the account after five attempts', async t => {
  const { a, credentials, data } = await setup(t);
  const fail = () => a('/account/login', null, { ...credentials, password: 'incorrect' });
  assert.equal((await fail()).status, 401);
  assert.equal(data.users[0].failed, 1);
  assert.equal((await a('/account/login', null, credentials)).status, 200);
  assert.equal(data.users[0].failed, 0);
  for (let i = 0; i < 4; i++) assert.equal((await fail()).status, 401);
  assert.equal((await fail()).status, 423);
  const b = await instance(t);
  assert.equal((await b('/account/login', null, credentials)).status, 423);
});

test('a signed-in new customer is recognized by a previously warm server', async t => {
  const { a, credentials } = await setup(t);
  const b = await instance(t);
  await b('/account/login', null, credentials);
  const reg = await a('/account/register', null, { ...credentials, name: 'New Customer',
    role: 'customer', phone: '01234567890', email: 'new@example.test' });
  assert.equal(reg.status, 200);
  assert.equal((await b('/account/navigation', reg.data.token)).status, 200);
});

test('public catalog and private allergen filters stay separate and the cart summary is current', async t => {
  const { a, credentials, data, calls } = await setup(t);
  data.users[0].allergies = '["peanuts"]';
  data.users.push({ id: 'cook', name: 'Test Cook', role: 'cook' });
  data.applications = [{ id: 'app', cookId: 'cook', status: 'approved' }];
  data.cooks = [{ id: 'cook', serviceAreas: '["Alamein"]' }];
  data.meals = ['a', 'b'].map(id => ({ id, name: id, cookId: 'cook', published: true, price: 12 }));
  data.recipes = [{ id: 'a', mealId: 'a', allergens: '["peanuts"]' }];
  // Carts only accept meals from a kitchen that can take orders.
  data.slots = [{ id: 's1', cookId: 'cook', date: '2099-01-01', start: '12:00', end: '14:00', maxPortions: 10, reserved: 0, state: 'open', bookings: '[]' }];
  data.deliverySettings = [{ id: 'cook', cookId: 'cook', pickupWindows: '["Daily 16:00-20:00"]', deliveryAreas: '[]', pickupAddress: 'Test street 1' }];
  data.notifications = [{ id: 'n1', userId: 'usr_1', read: false }, { id: 'n2', userId: 'cook', read: false }];
  const [browse, alsoBrowse] = await Promise.all([a('/meal/browse'), a('/meal/browse')]);
  assert.equal(calls.length, 1);
  assert.deepEqual(alsoBrowse, browse);
  assert.match(browse.cache, /public/);
  assert.deepEqual(browse.data.meals.map(m => m.id), ['a', 'b']);
  assert.deepEqual(browse.data.options, (await a('/meal/options')).data);
  const { token } = (await a('/account/login', null, credentials)).data;
  const privatePath = '/meal/meals?hideAllergens=1&includeOptions=1';
  assert.equal((await a(privatePath)).status, 401);
  const privateMeals = await a(privatePath, token);
  assert.match(privateMeals.cache, /no-store/);
  assert.deepEqual(privateMeals.data.meals.map(m => m.id), ['b']);
  assert.equal((await a('/ordering/cart', token, { mealId: 'b', portions: 2 })).status, 200);
  assert.equal(calls.filter(c => c.table === 'orders').length, 1);
  assert.deepEqual((await a('/account/navigation', token)).data, { cart: 2, cartTotal: 24, unread: 1 });
});
