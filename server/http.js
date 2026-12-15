// Small helpers shared by the three ports.
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

// Wraps an async route so its errors reach the error handler.
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).then(out => {
  if (!res.headersSent) res.json(out === undefined ? { ok: true } : out);
}).catch(next);

module.exports = { HttpError, fail, wrap };
