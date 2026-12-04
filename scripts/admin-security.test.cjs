const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');
const env = { ADMIN_PASSWORD: 'unit-test-only-password', ADMIN_SECRET: 'unit-test-secret', NODE_ENV: 'production' };
function load(file, mocks = {}, permissive = false) {
  const exports = {};
  const json = (body, options = {}) => ({ body, status: options.status || 200, headers: options.headers, cookies: { set: (...args) => { body.cookie = args; } } });
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, Buffer, URL, Date, process: { env, cwd: () => process.cwd() }, console, require: name => {
    if (name in mocks) return mocks[name];
    if (name === 'node:crypto') return crypto;
    if (name === 'next/server') return { NextResponse: { json } };
    if (name === '@/lib/admin-auth') return auth;
    if (name === 'path') return require('node:path');
    if (permissive) return new Proxy({}, { get: () => () => { throw Error(`Unexpected protected dependency: ${name}`); } });
    throw Error(`Missing mock ${name}`);
  } });
  return exports;
}
const auth = load('lib/admin-auth.ts');
const request = (token, method = 'GET', headers = {}) => ({ method, url: 'https://www.interactjob.ma/api/admin/test', cookies: { get: () => token ? { value: token } : undefined }, headers: { get: name => headers[name] || null } });

test('sessions reject forgery, tampering, expiry and password rotation', () => {
  const now = Date.now();
  const token = auth.createAdminSession(now);
  assert.equal(auth.verifyAdminSession(token, now), true);
  for (const bad of [undefined, '', 'authenticated', token + '.extra', 'x'.repeat(2000), token.replace(/^./, 'X'), token.split('.')[0] + '.AAAA']) assert.equal(auth.verifyAdminSession(bad, now), false);
  assert.equal(auth.verifyAdminSession(token, now + 8 * 3600000), false);
  assert.equal(auth.verifyAdminSession(token, now - 60000), false);
  env.ADMIN_PASSWORD = 'changed-password';
  assert.equal(auth.verifyAdminSession(token), false);
  delete env.ADMIN_PASSWORD;
  assert.equal(auth.verifyAdminSession(token), false);
  assert.equal(auth.validAdminPassword(undefined), false);
  env.ADMIN_PASSWORD = 'unit-test-only-password';
  assert.equal(auth.validAdminPassword(env.ADMIN_PASSWORD), true);
  assert.equal(auth.validAdminPassword('wrong'), false);
});

test('signed sessions cannot authorize cross-site writes', () => {
  const token = auth.createAdminSession();
  assert.equal(auth.isAdminRequest(request(token, 'POST', { origin: 'https://www.interactjob.ma' })), true);
  assert.equal(auth.isAdminRequest(request(token, 'POST', { origin: 'https://other.example' })), false);
  assert.equal(auth.isAdminRequest(request(token, 'POST', { 'sec-fetch-site': 'cross-site' })), false);
});

test('login returns secure signed cookie, rejects invalid passwords and limits attempts', async () => {
  let allowed = true;
  const api = load('app/api/admin/auth/route.ts', { '@/lib/admin-login-limit': { allowAdminLogin: async () => allowed } });
  const req = password => ({ ...request(undefined, 'POST'), json: async () => ({ password }) });
  assert.equal((await api.POST(req('wrong'))).status, 401);
  const good = await api.POST(req(env.ADMIN_PASSWORD));
  assert.equal(good.status, 200);
  assert.equal(auth.verifyAdminSession(good.body.cookie[1]), true);
  assert.equal(good.body.cookie[2].secure, true);
  assert.equal(good.body.cookie[2].httpOnly, true);
  allowed = false;
  assert.equal((await api.POST(req(env.ADMIN_PASSWORD))).status, 429);
  const unavailable = load('app/api/admin/auth/route.ts', { '@/lib/admin-login-limit': { allowAdminLogin: async () => { throw Error('offline'); } } });
  assert.equal((await unavailable.POST(req(env.ADMIN_PASSWORD))).status, 503);
  assert.equal((await api.DELETE(request(undefined, 'DELETE'))).body.cookie[2].maxAge, 0);
});

function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]); }
test('every session-protected admin endpoint rejects legacy cookie before accessing data', async () => {
  for (const file of files('app/api/admin').filter(f => f.endsWith('route.ts') && !/\/(auth|update-stat)\//.test(f))) {
    const api = load(file, {}, true);
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      if (typeof api[method] !== 'function') continue;
      for (const token of [undefined, 'authenticated']) {
        const result = await api[method](request(token, method), { params: Promise.resolve({ id: 'test' }) });
        assert.equal(result.status, 401, `${method} ${file}`);
      }
    }
  }
});

test('database limiter atomically counts attempts and recovers at next window', async () => {
  const rows = new Map();
  const api = load('lib/admin-login-limit.ts', { '@/lib/db': { connectDB: async () => ({ connection: { db: { collection: () => ({ createIndex: async () => {}, findOneAndUpdate: async (query) => { const attempts = (rows.get(query._id) || 0) + 1; rows.set(query._id, attempts); return { attempts }; } }) } } }) } });
  const now = new Date('2026-12-04T12:00:00Z');
  const results = await Promise.all(Array.from({ length: 25 }, () => api.allowAdminLogin(request(), now)));
  assert.equal(results.filter(Boolean).length, 20);
  assert.equal(await api.allowAdminLogin(request(), new Date(now.getTime() + 900000)), true);
});

test('CV download rejects legacy admin cookie while preserving employer ownership checks', async () => {
  const api = load('app/api/cv/[id]/route.ts', { '@/lib/employer/auth': { getEmployerSessionFromRequest: async () => null } }, true);
  for (const token of [undefined, 'authenticated']) assert.equal((await api.GET(request(token), { params: Promise.resolve({ id: 'test' }) })).status, 401);
});

test('stats automation requires a configured secret and browser rejects query credentials', async () => {
  const api = load('app/api/admin/update-stat/route.ts', {}, true);
  assert.equal((await api.POST(request(undefined, 'POST'))).status, 401);
  assert.equal((await api.GET({ ...request(), nextUrl: new URL(`https://www.interactjob.ma/api/admin/update-stat?secret=${env.ADMIN_SECRET}`) })).status, 401);
  assert.equal((await api.GET({ ...request(auth.createAdminSession()), nextUrl: new URL('https://www.interactjob.ma/api/admin/update-stat?value=changed') })).status, 405);
});
