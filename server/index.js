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
app.use(express.json({ limit: '200kb' }));
app.get('/api/health', (req, res) => res.json({ ok: true, db: store.mode }));
app.use('/api/account', require('./ports/account'));   // IAccount
app.use('/api/meal', require('./ports/meal'));         // IMeal
app.use('/api/ordering', require('./ports/ordering')); // IOrdering
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

const pub = path.join(__dirname, '..', 'public');
app.use(express.static(pub));
app.get('*', (req, res) => res.sendFile(path.join(pub, 'index.html')));

// errors -> { error } with the right status
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The upload is too large.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Try again.' });
});

// Reads the database once (and adds the demo data if it is empty).
let ready = null;
function init() {
  return ready || (ready = (async () => {
    await store.load();
    if (!store.all('users').length) {
      console.log('[seed] the database is empty, adding the demo data');
      await require('./db/seed').seed();
    }
    extend(); tick();
  })().catch(err => { ready = null; throw err; }));
}

// Vercel: no timers run between requests, so each request does the jobs that are due.
async function handler(req, res) {
  try {
    await init();
    await store.refresh();
    if (Date.now() - lastTick > TICK_MS) tick();
    if (Date.now() - lastExtend > EXTEND_MS) extend();
  } catch (err) {
    console.error('Could not start:', err.message);
    res.statusCode = 503;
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
