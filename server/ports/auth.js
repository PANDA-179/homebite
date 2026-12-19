// Shared by the three ports: who is calling (customer, cook or admin)?
// The actors use only the provided interfaces (PM2 Level 0), and each route says which actor may call it.
const user = require('../services/user');
const { fail } = require('../http');

function who(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  return token ? user.authenticate(token) : null;
}
// auth() = any signed-in user; auth('cook') or auth('admin', 'cook') = only these roles
const auth = (...roles) => async (req, res, next) => {
  try {
    const u = await who(req);
    if (!u) fail(401, 'Please log in.');
    if (roles.length && !roles.includes(u.role)) fail(403, 'This page is not for your account type.');
    req.user = u; next();
  } catch (e) { next(e); }
};
const optional = async (req, res, next) => { try { req.user = await who(req); } catch (e) { req.user = null; } next(); };

module.exports = { auth, optional };
