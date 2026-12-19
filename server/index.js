// HomeBite server: the three provided ports of PM2 Level 0 (IAccount, IMeal, IOrdering) as one Express app,
// which also serves the website in public/.
// `npm start` runs it as a normal server; on Vercel, api/index.js uses the exported handler.
const path = require('path');
const express = require('express');
const store = require('./db/store');
const { HttpError } = require('./http');

const PORT = Number(process.env.PORT || 3000);
const TICK_MS = 10 * 60 * 1000;          // FR-09.3: create the repeated-order occurrences 48 hours ahead, every 10 minutes
const EXTEND_MS = 6 * 60 * 60 * 1000;    // FR-16.1: keep two weeks of slots open from each cook's working hours

let lastTick = 0, lastExtend = 0;
const tick = () => {
  lastTick = Date.now();
  try { const r = require('./services/planning').runScheduler(); if (r.created.length) console.log('[scheduler] new occurrences', r.created); } catch (e) { console.error('[scheduler]', e.message); }
};
const extend = () => {
  lastExtend = Date.now();
  const { calendar } = require('./services/capacity');
  store.all('workingHours').forEach(h => { try { calendar.setWorkingHours(h.cookId, h); } catch (e) { /* skip */ } });
};

const app = express();
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
app.use(express.json({ limit: '200kb' }));
app.get('/api/health', (req, res) => res.json({ ok: true, db: store.mode }));
app.use('/api/account', require('./ports/account'));   // IAccount
app.use('/api/meal', require('./ports/meal'));         // IMeal
app.use('/api/ordering', require('./ports/ordering')); // IOrdering
// Errors from API handlers use the same JSON shape.
function handleError(err, req, res, next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The upload is too large.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Try again.' });
}

// Reads the database once (and adds the demo data if it is empty).
let ready = null;
function init() {
  return ready || (ready = (async () => {
    if (store.mode === 'google-sheets') await store.refresh();
    else await store.load();
    if (!store.all('users').length) {
      console.log('[seed] the database is empty, adding the demo data');
      await require('./db/seed').seed();
    }
    extend(); tick();
  })().catch(err => { ready = null; throw err; }));
}

// Common landing-page requests don't need the entire workbook or a calendar rebuild.
// Keep the list explicit. Unknown routes use the full database and run any jobs due.
const catalogTables = ['users', 'applications', 'cooks', 'meals', 'recipes', 'reviews'];
const requestTables = new Map([
  ['POST /api/account/login', ['users']],
  ['POST /api/account/logout', ['users']],
  ['GET /api/account/verification', ['users', 'applications']], // always live: shows the admin's decision
  ['GET /api/meal/browse', catalogTables],
  ['GET /api/meal/meals', catalogTables],
  ['GET /api/meal/options', ['users', 'cooks']],
]);
const pages = require('./ports/pages');
pages.mount(app, requestTables);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub));
app.get('*', (req, res) => res.sendFile(path.join(pub, 'index.html')));
app.use(handleError);

function tablesFor(req) {
  const [path, search] = req.url.split('?');
  const role = req.method === 'GET' && /^\/api\/pages\/(\w+)$/.exec(path)?.[1];
  if (role) return pages.tablesFor(role, new URLSearchParams(search).get('paths'));
  const known = requestTables.get(req.method + ' ' + path);
  if (known || req.method !== 'GET') return known;
  if (/^\/api\/meal\/cooks\/[^/]+$/.test(path)) return catalogTables;
  if (/^\/api\/meal\/meals\/[^/]+$/.test(path)) return [...catalogTables, 'dailyPortions', 'slots', 'workingHours'];
  if (/^\/api\/meal\/my\/meals\/[^/]+\/recipe$/.test(path)) return ['users', 'meals', 'recipes', 'disclosures'];
  if (/^\/api\/meal\/my\/meals\/[^/]+\/profit$/.test(path)) return ['users', 'meals', 'recipes', 'ingredientCosts', 'mealCosts'];
  if (/^\/api\/ordering\/delivery\/[^/]+$/.test(path)) return ['users', 'deliverySettings'];
  if (/^\/api\/ordering\/slots\/[^/]+$/.test(path)) return ['users', 'slots', 'workingHours'];
}

async function handler(req, res) {
  try {
    if (req.headers.authorization) store.expireOlder(req.headers['x-homebite-updated']);
    const tables = tablesFor(req);
    if (tables && store.mode === 'google-sheets') {
      await store.refresh(tables);
      if (tables.includes('workingHours') && Date.now() - lastExtend > EXTEND_MS) extend();
      const due = tables.includes('recurring') && Date.now() - lastTick > TICK_MS &&
        store.all('recurring').some(r => r.active === true);
      if (store.all('users').length && !due) return app(req, res);
    }
    await init();
    await store.refresh();
    if (Date.now() - lastTick > TICK_MS) tick();
    if (Date.now() - lastExtend > EXTEND_MS) extend();
  } catch (err) {
    console.error('Could not start:', err.message);
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'The database is not reachable. Try again.' }));
  }
  return app(req, res);
}

async function main() {
  await init();
  store.startRefresh();
  setInterval(tick, TICK_MS);
  setInterval(extend, EXTEND_MS);
  app.listen(PORT, () => console.log(`HomeBite is running on http://localhost:${PORT}  (database: ${store.mode})`));
}

if (require.main === module) main().catch(err => { console.error('Could not start:', err.message); process.exit(1); });

module.exports = { app, handler };
