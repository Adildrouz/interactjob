const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const policy = require('../lib/remote-job-policy.json');
const now = Date.now();
const date = days => new Date(now - days * 86400000).toISOString();
function loadPolicy() {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/remoteJobs.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText, { exports, require: () => policy, Date, Number });
  return exports;
}
test('validity and importer retention share 30 days, including the old 7-day boundary', () => {
  const api = loadPolicy();
  assert.equal(policy.validDays, 30);
  for (const days of [0, 7, 8, 29]) assert.equal(api.isRemoteJobExpired(date(days)), false);
  for (const value of [date(30), date(31), undefined, 'invalid']) assert.equal(api.isRemoteJobExpired(value), true);
});
async function importer({ offline = false, feedItems = [], initial } = {}) {
  let saved, commits = 0;
  const source = fs.readFileSync('agent/remote-scraper.js', 'utf8').replace('import.meta.url', "'file:///test/agent/remote-scraper.js'").replace(/main\(\)\.catch[\s\S]*$/, 'exports.run = main;');
  const exports = {};
  const mocks = {
    dotenv: { config() {} }, path: require('node:path'), url: { fileURLToPath: () => '/test/agent/remote-scraper.js' }, crypto: require('node:crypto'),
    child_process: { execSync: () => { commits++; } },
    'rss-parser': class { async parseURL() { if (offline) throw Error('network unavailable'); return { items: feedItems }; } },
    'fs-extra': { readJsonSync: () => policy, ensureDir: async () => {}, readJson: async () => initial || [{ id: 'eight-days', link: 'https://example.com/eight', published: date(8) }, { id: 'expired', link: 'https://example.com/expired', published: date(31) }], writeJson: async (_, rows) => { saved = rows; } },
  };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, allowJs: true } }).outputText, { exports, require: name => mocks[name], Date, Number, Set, Promise, console: { log() {}, error() {} }, process: { argv: [], env: {} } });
  await exports.run();
  return { saved, commits };
}
test('importer preserves day-8 offers, expires day-31 offers and publishes expiry-only changes', async () => {
  const result = await importer();
  assert.deepEqual(Array.from(result.saved, j => j.id), ['eight-days']);
  assert.ok(result.commits > 0);
});
test('complete feed failure does not erase existing offers', async () => {
  await assert.rejects(importer({ offline: true }), /existing data preserved/);
});
test('overlapping feeds produce one listing per application link', async () => {
  const result = await importer({ initial: [], feedItems: [{ title: 'Accountant', link: 'https://example.com/new', pubDate: date(1), author: 'Employer' }] });
  assert.equal(result.saved.length, 1);
});
