// HomeBite server: the three provided ports of PM2 Level 0 (IAccount, IMeal, IOrdering) as one Express app,
// which also serves the website in public/.
const path = require('path');
const fs = require('fs');
const express = require('express');
const store = require('./db/store');
const { HttpError } = require('./http');

const PORT = Number(process.env.PORT || 3000);

async function main() {
  await store.load();
  if (!store.all('users').length) {
    console.log('[seed] the database is empty, adding the demo data');
    await require('./db/seed').seed();
  }
  store.startRefresh();

  const planning = require('./services/planning');
  const capacity = require('./services/capacity');
  // FR-09.3: create the repeated-order occurrences 48 hours ahead, every 10 minutes
  const tick = () => { try { const r = planning.runScheduler(); if (r.created.length) console.log('[scheduler] new occurrences', r.created); } catch (e) { console.error('[scheduler]', e.message); } };
  // keep two weeks of slots open from each cook's working hours (FR-16.1)
  const extend = () => store.all('workingHours').forEach(h => { try { capacity.calendar.setWorkingHours(h.cookId, h); } catch (e) { /* skip */ } });
  extend(); tick();
  setInterval(tick, 10 * 60 * 1000);
  setInterval(extend, 6 * 60 * 60 * 1000);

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

  app.listen(PORT, () => console.log(`HomeBite is running on http://localhost:${PORT}  (database: ${store.mode})`));
}

main().catch(err => { console.error('Could not start:', err.message); process.exit(1); });
