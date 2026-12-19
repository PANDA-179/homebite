// Register each page read once. Individual API requests and the signed-in
// dashboard use the same role checks, service methods and table dependencies.
const { auth } = require('./auth');
const { wrap } = require('../http');

const roles = ['customer', 'cook', 'admin'];
const reads = [];
function forPort(router, prefix) {
  return (path, role, tables, read) => {
    const allowed = role === 'all' ? roles : [role];
    router.get(path, auth(...allowed), wrap(read));
    reads.push({ path: prefix + path, allowed, tables, read });
  };
}

function mount(app, requestTables) {
  for (const { path, tables } of reads) requestTables.set('GET /api' + path, ['users', ...tables]);
  for (const role of roles) {
    const path = '/api/pages/' + role;
    const pages = reads.filter(page => page.allowed.includes(role) &&
      (role !== 'admin' || page.allowed.length === 1));
    if (role !== 'admin') pages.push({ path: '/meal/options', tables: ['cooks'], read: require('./meal').browseOptions });
    const tables = new Set(['users', ...pages.flatMap(page => page.tables)]);
    if (role === 'cook') tables.add('recurring');
    requestTables.set('GET ' + path, [...tables]);
    app.get(path, auth(role), wrap(req => {
      // The snapshot always represents unfiltered pages. A filtered URL
      // uses its original endpoint and cannot change another page's query.
      const input = { user: req.user, query: {} };
      return Object.fromEntries(pages.map(page => [page.path, page.read(input)]));
    }));
  }
}

module.exports = { forPort, mount };
