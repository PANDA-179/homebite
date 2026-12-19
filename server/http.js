// Small helpers shared by the three ports.
const store = require('./db/store');
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// Wraps an async route so its errors reach the error handler.
// On Vercel the answer waits until the change is saved in the sheet.
const wrap = fn => async (req, res, next) => {
  const changes = [];
  let out, failure;
  try {
    out = await store.trackWrites(changes, () => fn(req, res, next));
  } catch (err) { failure = err; }
  // Failed sign-ins can also write lockout counters. Wait for this request's
  // changes even if another request has since added more work to the queue.
  await Promise.all(changes.map(c => c.done));
  if (store.SERVERLESS) await store.idle();
  if (changes.some(c => c.failed)) return next(new HttpError(503, 'Could not confirm all changes. Refresh before retrying.'));
  if (failure) return next(failure);
  if (changes.length) {
    const latest = new Map(changes.map(c => [c.table, c.at]));
    res.set('X-Homebite-Updated', [...latest].map(([table, at]) => table + ':' + at).join(','));
  }
  if (!res.headersSent) res.json(out === undefined ? { ok: true } : out);
};

module.exports = { HttpError, fail, wrap };
