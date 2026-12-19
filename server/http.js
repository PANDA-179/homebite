// Small helpers shared by the three ports.
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// Wraps an async route so its errors reach the error handler.
// On Vercel the answer waits until the change is saved in the sheet.
const wrap = fn => async (req, res, next) => {
  const store = require('./db/store');
  try {
    const out = await fn(req, res, next);
    if (store.SERVERLESS) await store.idle();
    if (!res.headersSent) res.json(out === undefined ? { ok: true } : out);
  } catch (err) {
    // Failed sign-ins write the lockout counter before returning a 401 or 423.
    if (store.SERVERLESS) await store.idle();
    next(err);
  }
};

module.exports = { HttpError, fail, wrap };
