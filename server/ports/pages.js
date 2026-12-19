// Register each page read once. Individual API requests and the signed-in
// dashboard use the same role checks, service methods and table dependencies.
const { auth } = require('./auth');
const { wrap } = require('../http');

const roles = ['customer', 'cook', 'admin'];
// Cooks always read repeat orders so due occurrences exist before the orders page.
const always = { cook: ['recurring'] };
// The full snapshot also warms the tables behind per-record pages (meal and cart
// slots, recipe changes), so those requests skip a Sheets read.
const warm = { customer: ['dailyPortions', 'slots', 'workingHours'], cook: ['disclosures'] };
const reads = [];
const byRole = {};
function forPort(router, prefix) {
  return (path, role, tables, read) => {
    const allowed = role === 'all' ? roles : [role];
    router.get(path, auth(...allowed), wrap(read));
    reads.push({ path: prefix + path, allowed, tables, read });
  };
}

// Only the listed pages, or every page of the role when there is no list.
function select(role, paths) {
  const only = paths ? new Set(String(paths).split(',')) : null;
  return byRole[role].filter(page => !only || only.has(page.path));
}

function tablesFor(role, paths) {
  if (!byRole[role]) return undefined;
  return [...new Set(['users', ...select(role, paths).flatMap(page => page.tables),
    ...(always[role] || []), ...(paths ? [] : warm[role] || [])])];
}

function mount(app, requestTables) {
  for (const { path, tables } of reads) requestTables.set('GET /api' + path, ['users', ...tables]);
  for (const role of roles) {
    const pages = byRole[role] = reads.filter(page => page.allowed.includes(role) &&
      (role !== 'admin' || page.allowed.length === 1));
    if (role !== 'admin') pages.push({ path: '/meal/options', tables: ['cooks'], read: require('./meal').browseOptions });
    app.get('/api/pages/' + role, auth(role), wrap(req => {
      // The snapshot always represents unfiltered pages. A filtered URL
      // uses its original endpoint and cannot change another page's query.
      const input = { user: req.user, query: {} };
      return Object.fromEntries(select(role, req.query.paths).map(page => [page.path, page.read(input)]));
    }));
  }
}

module.exports = { forPort, mount, tablesFor };
