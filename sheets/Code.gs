// HomeBite database on Google Sheets (CSE251 bonus project).
// Every table is one tab. Row 1 holds the column names and column A is the id.
// The Node server (server/db/store.js) sends one JSON POST per change:
//   getAll {tables} · insert {table,row} · update {table,id,row} · delete {table,id} · replaceAll {data}
// Lists and objects arrive as JSON text, so one record is always one row.
//
// Setup (once):
//   1. Make an empty Google Sheet. Extensions > Apps Script. Paste this file as Code.gs.
//   2. Project Settings > Script properties > add TOKEN = any long secret.
//   3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
//   4. Put the web app URL in SHEETS_URL and the same secret in SHEETS_TOKEN, then run: npm run seed

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN') || '';
    if (!token || body.token !== token) return reply({ ok: false, error: 'Wrong or missing token.' });
    const action = ACTIONS[body.action];
    if (!action) return reply({ ok: false, error: 'Unknown action: ' + body.action });
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return reply({ ok: true, data: action(body) }); } finally { lock.releaseLock(); }
  } catch (err) {
    return reply({ ok: false, error: String((err && err.message) || err) });
  }
}

function doGet() { return reply({ ok: true, data: 'HomeBite database is running.' }); }

const ACTIONS = {
  getAll(b) {
    const out = {};
    (b.tables || []).forEach(t => { out[t] = readRows(tab(t)); });
    return out;
  },
  insert(b) {
    const sh = tab(b.table), cols = ensureColumns(sh, Object.keys(b.row));
    sh.appendRow(cols.map(c => toCell(b.row[c])));
    return b.row.id;
  },
  update(b) {
    const sh = tab(b.table), cols = ensureColumns(sh, Object.keys(b.row));
    const r = findRow(sh, b.id);
    const values = [cols.map(c => toCell(b.row[c]))];
    if (r) sh.getRange(r, 1, 1, cols.length).setValues(values); else sh.appendRow(values[0]);
    return b.id;
  },
  delete(b) {
    const sh = tab(b.table), r = findRow(sh, b.id);
    if (r) sh.deleteRow(r);
    return b.id;
  },
  replaceAll(b) {
    Object.keys(b.data || {}).forEach(t => {
      const rows = b.data[t] || [], sh = tab(t);
      const keys = ['id'];
      rows.forEach(row => Object.keys(row).forEach(k => { if (keys.indexOf(k) < 0) keys.push(k); }));
      sh.clearContents();
      const values = [keys].concat(rows.map(row => keys.map(k => toCell(row[k]))));
      sh.getRange(1, 1, values.length, keys.length).setValues(values);
      sh.setFrozenRows(1);
    });
    return true;
  }
};

// ---- helpers ----
function tab(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1).setValue('id'); sh.setFrozenRows(1); }
  return sh;
}
function headers(sh) {
  const n = sh.getLastColumn();
  return n ? sh.getRange(1, 1, 1, n).getValues()[0].map(String).filter(String) : [];
}
// adds any new column names to the end of row 1 and returns the full list
function ensureColumns(sh, keys) {
  const cols = headers(sh);
  if (!cols.length) cols.push('id');
  const added = keys.filter(k => cols.indexOf(k) < 0);
  if (added.length) { sh.getRange(1, cols.length + 1, 1, added.length).setValues([added]); added.forEach(k => cols.push(k)); }
  return cols;
}
function readRows(sh) {
  const last = sh.getLastRow(), cols = headers(sh);
  if (last < 2 || !cols.length) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues().map(v => {
    const o = {};
    cols.forEach((c, i) => { o[c] = fromCell(v[i]); });
    return o;
  });
}
function findRow(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}
// Text gets a leading ' so Sheets keeps it exactly (phone numbers, dates, text that starts with =).
function toCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  const s = String(v);
  return s === '' ? '' : "'" + s;
}
// A date typed by hand in the sheet comes back as a Date: send it as ISO text.
function fromCell(v) { return v instanceof Date ? v.toISOString() : v; }

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
