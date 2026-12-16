// Small helpers shared by the three ports.
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// Wraps an async route so its errors reach the error handler.
// On Vercel the answer waits until the change is saved in the sheet.
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).then(async out => {
  const store = require('./db/store');
  if (store.SERVERLESS) await store.idle();
  if (!res.headersSent) res.json(out === undefined ? { ok: true } : out);
}).catch(next);

module.exports = { HttpError, fail, wrap };
