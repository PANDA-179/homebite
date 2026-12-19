// Data store (the "DB" boxes of the PM2 class diagrams: IOrderDB, ISlotDB, IVerificationDB ...).
// Google Sheets is the database: every table is one tab of the sheet, every row is one record.
// The server talks to the sheet through the Apps Script web app in sheets/Code.gs (SHEETS_URL).
// Without SHEETS_URL it falls back to a local JSON file (data/db.json) so the app runs offline.
//
// Reads come from an in-memory copy of the sheet that is refreshed every few seconds, so a change
// made by hand in the sheet shows up on the website. Every write changes the copy first and is
// then sent to the sheet, so the change appears in the sheet live.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('node:async_hooks');

// One tab per table. The comment says which service owns the data (PM2 Level 1).
const TABLES = [
  'users', 'addresses',                                   // User Service
  'applications',                                         // Verification Service
  'cooks', 'meals',                                       // Catalog Service
  'recipes', 'disclosures', 'decisions',                  // Ingredient Service
  'favorites', 'reviews',                                 // Feedback Service
  'householdPrefs', 'plans', 'recurring',                 // Meal Planning Service
  'orders',                                               // Order Service
  'slots', 'dailyPortions', 'workingHours',               // Capacity Service
  'deliverySettings',                                     // Delivery Service
  'ingredientCosts', 'mealCosts',                         // Finance Service
  'notifications',                                        // Notification Service
  'complaints'                                            // Complaint Service
];

const SHEETS_URL = process.env.SHEETS_URL || '';
const SHEETS_TOKEN = process.env.SHEETS_TOKEN || '';
// On Vercel (serverless) only /tmp can be written, and each instance has its own copy.
const SERVERLESS = !!process.env.VERCEL;
const FILE = SERVERLESS ? path.join(require('os').tmpdir(), 'homebite-db.json') : path.join(__dirname, '..', '..', 'data', 'db.json');
if (!SHEETS_URL) fs.mkdirSync(path.dirname(FILE), { recursive: true });   // a fresh clone has no data/ folder yet
const REFRESH_MS = Number(process.env.SHEETS_REFRESH_MS || 8000);

let db = {};
const versions = new Map(); // never replace a tab modified while its read was in flight
const loadedAt = new Map();
const appliedAt = new Map();
const writes = new AsyncLocalStorage();
function changed(table) { versions.set(table, (versions.get(table) || 0) + 1); }
let pending = 0;           // writes not yet saved in the sheet
let queue = Promise.resolve();
const mode = SHEETS_URL ? 'google-sheets' : 'local-json';

function emptyDb() { const d = {}; TABLES.forEach(t => (d[t] = [])); return d; }
function newId(prefix) { return prefix + '_' + crypto.randomBytes(4).toString('hex'); }
function now() { return new Date().toISOString(); }

// Values that are lists or objects are stored as JSON text in one cell.
function decode(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'string' && /^[\[{]/.test(v)) { try { out[k] = JSON.parse(v); continue; } catch (e) { /* keep text */ } }
    out[k] = v;
  }
  return out;
}
function encode(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = (v !== null && typeof v === 'object') ? JSON.stringify(v) : v;
  return out;
}

async function sheets(body) {
  const res = await fetch(SHEETS_URL, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, token: SHEETS_TOKEN })
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error('Google Sheets did not answer with JSON: ' + text.slice(0, 120)); }
  if (!json.ok) throw new Error('Google Sheets: ' + json.error);
  return json;
}

// Runs the remote writes one after another, in the order they happened.
function persist(table, task) {
  pending++;
  const change = { table };
  writes.getStore()?.push(change);
  const p = queue.then(task).finally(() => { pending--; });
  // Keep the queue usable after a failure, but report the failure to the
  // request that made this change and expire the optimistic copy.
  queue = p.then(() => {
    change.at = Date.now();
    appliedAt.set(table, change.at);
  }, err => {
    loadedAt.delete(table);
    change.failed = true;
    console.error('[store] write failed:', err.message);
  });
  change.done = queue;
  return p;
}

// A subsequent request can land on another warm instance. A timestamp can
// only expire an older tab, never provide data or extend a cache lifetime.
function expireOlder(hints) {
  for (const entry of String(hints || '').split(',')) {
    const [table, value] = entry.split(':');
    if (loadedAt.has(table) && Number(value) > appliedAt.get(table)) loadedAt.delete(table);
  }
}

let saveTimer = null;
function saveLocal() {
  if (SERVERLESS) { fs.writeFileSync(FILE, JSON.stringify(db)); return Promise.resolve(); }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFileSync(FILE, JSON.stringify(db, null, 1)), 50);
  return Promise.resolve();
}

async function load() {
  if (mode === 'google-sheets') return refresh(TABLES, true);
  db = fs.existsSync(FILE) ? { ...emptyDb(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) } : emptyDb();
}

function startRefresh() {
  if (mode !== 'google-sheets') return;
  setInterval(() => {
    if (!pending) refresh().catch(err => console.error('[store] refresh failed:', err.message));
  }, REFRESH_MS);
}

// Apps Script supports selecting tabs. Check freshness again inside the queue so
// simultaneous requests share a read and a partial load never marks other tabs fresh.
function refresh(tables = TABLES, force = false) {
  const stale = t => force || !loadedAt.has(t) || Date.now() - loadedAt.get(t) >= REFRESH_MS;
  if (mode !== 'google-sheets' || !tables.some(stale)) return Promise.resolve();
  const read = queue.then(async () => {
    const missing = tables.filter(stale);
    if (!missing.length) return;
    const before = new Map(versions);
    const started = Date.now();
    const { data } = await sheets({ action: 'getAll', tables: missing });
    for (const t of missing) {
      if (!Array.isArray(data?.[t])) throw new Error('Missing sheet: ' + t);
      if (before.get(t) !== versions.get(t)) continue;
      db[t] = data[t].filter(r => r.id).map(decode);
      appliedAt.set(t, started);
      loadedAt.set(t, Date.now());
    }
  });
  queue = read.catch(() => {}); // the caller handles the failure, later reads can retry
  return read;
}
// Resolves when every write has reached the sheet (a serverless function may stop right after it answers).
function idle() { return pending > 0 ? queue : Promise.resolve(); }

// ---- reads (from the copy) ----
function all(table) { return db[table] || []; }
function get(table, id) { return all(table).find(r => r.id === id) || null; }
function find(table, pred) { return all(table).filter(pred); }
function findOne(table, pred) { return all(table).find(pred) || null; }

// ---- writes (copy first, then the sheet) ----
let batching = false;
function save(table, task) { return batching ? Promise.resolve() : mode === 'google-sheets' ? persist(table, task) : saveLocal(); }
// Runs many writes in memory and sends them to the sheet in one go (used by the seed).
async function batch(fn) {
  batching = true;
  try { fn(); } finally { batching = false; }
  await replaceAll(db);
}
function insert(table, row, prefix) {
  const rec = { id: row.id || newId(prefix || table.slice(0, 3)), ...row, createdAt: row.createdAt || now() };
  db[table].push(rec); changed(table);
  const done = save(table, () => sheets({ action: 'insert', table, row: encode(rec) }));
  return { rec, done };
}
function update(table, id, patch) {
  const rec = get(table, id);
  if (!rec) return { rec: null, done: Promise.resolve() };
  Object.assign(rec, patch, { updatedAt: now() }); changed(table);
  const done = save(table, () => sheets({ action: 'update', table, id, row: encode(rec) }));
  return { rec, done };
}
function remove(table, id) {
  db[table] = all(table).filter(r => r.id !== id); changed(table);
  const done = save(table, () => sheets({ action: 'delete', table, id }));
  return { done };
}
// Replaces every table at once (used by the seed).
async function replaceAll(data) {
  db = { ...emptyDb(), ...data };
  TABLES.forEach(changed);
  if (mode === 'google-sheets') {
    const enc = {};
    for (const t of TABLES) enc[t] = (db[t] || []).map(encode);
    await sheets({ action: 'replaceAll', data: enc });
  } else {
    fs.writeFileSync(FILE, JSON.stringify(db, null, 1));
  }
}

module.exports = { TABLES, mode, SERVERLESS, load, startRefresh, refresh, idle, expireOlder,
  trackWrites: (changes, fn) => writes.run(changes, fn), all, get, find, findOne, insert, update, remove, replaceAll, batch, newId, now };
