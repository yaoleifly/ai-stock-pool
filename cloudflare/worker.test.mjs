import assert from "node:assert/strict";
import test from "node:test";

import { buildHealthPayload, buildMobileBriefing, parseCsvRows } from "./worker.js";

test("parseCsvRows handles quoted commas and escaped quotes", () => {
  const rows = parseCsvRows('ticker,company,market\nNVDA,"NVIDIA, Inc.",美股\n000001.SZ,"平安""银行",A股\n');
  assert.deepEqual(rows, [
    { ticker: "NVDA", company: "NVIDIA, Inc.", market: "美股" },
    { ticker: "000001.SZ", company: '平安"银行', market: "A股" },
  ]);
});

test("buildHealthPayload counts the deploy snapshot", () => {
  const payload = buildHealthPayload([
    { ticker: "NVDA", market: "美股" },
    { ticker: "INTC", market: "美股" },
    { ticker: "000001.SZ", market: "A股" },
  ]);
  assert.equal(payload.ok, true);
  assert.equal(payload.runtime, "cloudflare-workers");
  assert.equal(payload.symbols, 3);
  assert.deepEqual(payload.markets, { 美股: 2, A股: 1 });
});

test("buildMobileBriefing filters by linked tickers and preserves source metadata", () => {
  const signals = [
    { signal_id: "new", date: "2026-08-23", created_at: "2026-08-23T10:00:00Z", title: "Packaging signal", summary: "Capacity watch", source_name: "Official", source_url: "https://example.com", mapped_tickers: "NVDA; TSM" },
    { signal_id: "other", date: "2026-08-22", title: "Other signal", source_name: "News", mapped_tickers: "AMD" },
  ];
  const payload = buildMobileBriefing(signals, [{ ticker: "NVDA", company: "NVIDIA" }], new URLSearchParams("reference_ids=ticker:NVDA&limit=3"), new Date("2026-08-23T12:00:00Z"));
  assert.equal(payload.data.matchMode, "reference_tickers");
  assert.equal(payload.data.items.length, 1);
  assert.deepEqual(payload.data.items[0].referenceObjects, [{ id: "ticker:NVDA", type: "ticker", displayName: "NVIDIA" }]);
  assert.equal(payload.data.items[0].source.title, "Official");
});

import { parseQuotes, providerSymbol } from './quotes.js';
import worker from './worker.js';

// 假的账号服务：只认 good-… 开头的会话
const GOOD = 'good-session-token-000001', BAD = 'bad-session-token-0000001';
const asked = [];
let accountDown = false;
globalThis.fetch = async (url, init = {}) => {
  if (String(url) !== 'https://monk.party/me/api/whoami') throw new Error(`unexpected fetch ${url}`);
  asked.push(init.headers);
  if (accountDown) return new Response('bad gateway', { status: 502 });
  return Response.json({ success: true, user: init.headers.cookie.includes('=good-') ? { name: 'x' } : null });
};
const as = (token, path, init = {}) => new Request(`https://monk.party/invest/pool${path}`, { ...init, headers: { ...init.headers, ...(token ? { cookie: `a=1; monk_session=${token}; b=2` } : {}) } });
const site = (files = {}) => {
  const seen = [];
  const env = { ASSETS: { fetch: async (req) => {
    const path = new URL(req.url).pathname; seen.push(path);
    const body = files[path] ?? (path.endsWith('.csv') ? 'ticker,market\nNVDA,美股\n' : path === '/gate' ? '<!doctype html>LOGIN' : '<!doctype html>POOL');
    return new Response(req.method === 'HEAD' ? null : body, { headers: { 'content-type': path.endsWith('.csv') ? 'text/csv' : path.endsWith('.js') ? 'text/javascript' : 'text/html', ...(path.endsWith('.js') ? { 'cache-control': 'public, max-age=31536000, immutable' } : {}) } });
  } } };
  return { env, seen };
};

test('logged out: the page is the login page, every data file and API answers 401', async () => {
  const { env, seen } = site();
  const home = await worker.fetch(as(null, '/?stock=NVDA'), env);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /LOGIN/);
  assert.equal(home.headers.get('cache-control'), 'private, no-store');
  assert.match(home.headers.get('content-security-policy'), /'nonce-/);
  assert.match(await (await worker.fetch(as(null, '/index.html'), env)).text(), /LOGIN/);
  seen.length = 0;
  const closed = ['/app.js?v=1', '/research-bridge.js', '/stock-pool.csv', '/%73tock-pool.csv', '/ui/%2e%2e/stock-pool.csv', '/ui/..%2fstock-pool.csv', '/discovery-candidates.csv', '/discovery-signals.csv', '/discovery-history.csv',
    '/discovery-status.json', '/arxiv-papers.csv', '/tpi-latest.json', '/institutional-crowding-history.json', '/reports/discovery-2026-12-25.md', '/api/quotes', '/api/policy', '/api/health/',
    '/api/mobile/feed', '/api/mobile/briefing', '/new-file.csv'];
  for (const path of closed) {
    const response = await worker.fetch(as(null, path), env);
    assert.equal(response.status, 401, path);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await worker.fetch(as(null, '/api/mobile/analyze', { method: 'POST', body: '{"input":"NVDA"}' }), env)).status, 401);
  assert.equal((await worker.fetch(as(BAD, '/stock-pool.csv'), env)).status, 401);
  assert.deepEqual(seen, []);
  for (const path of ['/styles.css', '/ui/monk-motion.js', '/vendor/fonts/inter-var-latin.woff2', '/og.png', '/robots.txt', '/llms.txt']) assert.equal((await worker.fetch(as(null, path), env)).status, 200, path);
});

test('logged in: files are served for this browser only, and only the session cookie goes to the account service', async () => {
  const { env } = site();
  asked.length = 0;
  const home = await worker.fetch(as(GOOD, '/'), env);
  assert.match(await home.text(), /POOL/);
  assert.equal(home.headers.get('cache-control'), 'private, no-cache');
  assert.equal((await worker.fetch(as(GOOD, '/app.js?v=1'), env)).headers.get('cache-control'), 'private, max-age=31536000, immutable');
  const csv = await worker.fetch(as(GOOD, '/stock-pool.csv'), env);
  assert.equal(csv.status, 200);
  assert.equal(csv.headers.get('cache-control'), 'private, no-cache');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].cookie, `monk_session=${GOOD}`);
});

test('account service down: nothing is let through', async () => {
  const { env } = site();
  accountDown = true;
  try {
    const page = await worker.fetch(as('good-session-token-000002', '/'), env);
    assert.equal(page.status, 503);
    assert.match(await page.text(), /LOGIN/);
    assert.equal((await worker.fetch(as('good-session-token-000002', '/stock-pool.csv'), env)).status, 503);
  } finally { accountDown = false; }
});

test('other addresses of this Worker go to monk.party; self-hosted copies can switch the login off', async () => {
  const { env } = site();
  const workersDev = await worker.fetch(new Request('https://ai-stock-pool.example.workers.dev/stock-pool.csv'), env);
  assert.equal(workersDev.status, 301);
  assert.equal(workersDev.headers.get('location'), 'https://monk.party/invest/pool/stock-pool.csv');
  const own = await worker.fetch(new Request('https://pool.example.com/stock-pool.csv'), { ...env, REQUIRE_LOGIN: '0' });
  assert.equal(own.status, 200);
});

test('quote symbols remain fixed to the configured stock pool', () => {
  assert.equal(providerSymbol('600519.SS'), 'sh600519');
  assert.equal(providerSymbol('000001.SZ'), 'sz000001');
  assert.equal(providerSymbol('NVDA'), 'usNVDA');
  assert.equal(providerSymbol('920808.BJ'), 'bj920808');
  assert.equal(providerSymbol('bad&symbol'), null);
});
test('batch quotes preserve units, timestamp and missing symbols', () => {
  const f = Array(36).fill(''); f[3]='12'; f[4]='10'; f[6]='100'; f[30]='20260930150000'; f[31]='2'; f[32]='20'; f[33]='13'; f[34]='9';
  const result = parseQuotes(`v_sh600519="${f.join('~')}";`, [{ticker:'600519.SS',market:'A股'},{ticker:'NVDA',market:'美股'}]);
  assert.equal(result['600519.SS'].volume,10000);
  assert.equal(result['600519.SS'].timestamp,'2026-09-30T07:00:00.000Z');
  assert.equal(result['600519.SS'].changePercent,20);
  assert.equal(result.NVDA,undefined);
});
test('old discovery articles are not presented as fresh', () => {
  const payload=buildMobileBriefing([{signal_id:'x',title:'Old',date:'2020-01-01'}],[],new URLSearchParams(),new Date('2026-10-04'));
  assert.equal(payload.dataFreshness.state,'stale');
});
test('mobile AI remains explicitly unavailable without a configured secret', async () => {
  const response=await worker.fetch(as(GOOD,'/api/mobile/analyze',{method:'POST',body:'{"input":"NVDA"}'}),{});
  assert.equal(response.status,503);
  assert.equal((await response.json()).error.code,'AI_NOT_CONFIGURED');
});

import { selectPolicySnapshot } from './worker.js';
const snapshot = (asOf, status = 'partial') => ({asOf, status, index:{value:50}, drivers:Array(6).fill({freshness:'delayed'})});
test('policy selects the newest valid snapshot without hiding source quality', () => {
  const chosen = selectPolicySnapshot([snapshot('2026-10-04T10:00:00Z'), snapshot('2026-10-05T10:00:00Z')], Date.parse('2026-10-05T11:00:00Z'));
  assert.equal(chosen.asOf, '2026-10-05T10:00:00Z');
  assert.equal(chosen.sourceStatus, 'partial');
  assert.equal(chosen.stale, false);
});
test('policy skips invalid dates and marks retained old snapshots stale', () => {
  const chosen = selectPolicySnapshot([snapshot('invalid'), snapshot('2026-10-01T10:00:00Z')], Date.parse('2026-10-05T11:00:00Z'));
  assert.equal(chosen.stale, true);
  assert.match(chosen.warning, /三小时/);
  assert.throws(() => selectPolicySnapshot([{index:{value:50},drivers:[]}]), /No valid/);
});

import { withScriptNonce } from './worker.js';
test('home page gets a fresh CSP nonce per response, other content is untouched', async () => {
  const csp = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; object-src 'none'";
  const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp } });
  const a = withScriptNonce(page()).headers.get('content-security-policy');
  const b = withScriptNonce(page()).headers.get('content-security-policy');
  assert.match(a, /script-src 'self' https:\/\/static\.cloudflareinsights\.com 'nonce-[A-Za-z0-9+/=]{20,}'; object-src 'none'/);
  assert.notEqual(a, b);
  const css = new Response('body{}', { headers: { 'content-type': 'text/css' } });
  assert.equal(withScriptNonce(css), css);
});

test('HEAD on the home page is served, not rejected', async () => {
  const env = { ASSETS: { fetch: async () => new Response(null, { headers: { 'content-type': 'text/html' } }) } };
  const response = await worker.fetch(as(GOOD, '/', { method: 'HEAD' }), env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-security-policy'), /'nonce-/);
});

test('serves under monk.party/invest/pool: prefix stripped for assets and api, legacy stocks.mastersgo.cc redirected', async () => {
  const seen = [];
  const env = { ASSETS: { fetch: async (req) => { seen.push(new URL(req.url).pathname); return new Response(new URL(req.url).pathname === '/stock-pool.csv' ? 'ticker,market\nNVDA,美股\n' : '<!doctype html>', { headers: { 'content-type': new URL(req.url).pathname.endsWith('.csv') ? 'text/csv' : 'text/html' } }); } } };
  const home = await worker.fetch(as(GOOD, '/'), env);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'), /'nonce-/);
  await worker.fetch(as(GOOD, '/app.js?v=1'), env);
  const health = await worker.fetch(new Request('https://monk.party/invest/pool/api/health'), env);
  assert.equal((await health.json()).symbols, 1);
  assert.deepEqual(seen.slice(0, 2), ['/', '/app.js']);
  const bare = await worker.fetch(new Request('https://monk.party/invest/pool?x=1'), env);
  assert.equal(bare.status, 301);
  assert.equal(bare.headers.get('location'), 'https://monk.party/invest/pool/?x=1');
  const legacyRoot = await worker.fetch(new Request('https://stocks.mastersgo.cc/?stock=NVDA'), env);
  assert.equal(legacyRoot.status, 301);
  assert.equal(legacyRoot.headers.get('location'), 'https://monk.party/invest/pool/?stock=NVDA');
  const legacyApi = await worker.fetch(new Request('https://stocks.mastersgo.cc/api/quotes'), env);
  assert.equal(legacyApi.status, 301);
  assert.equal(legacyApi.headers.get('location'), 'https://monk.party/invest/pool/api/quotes');
  const legacyPost = await worker.fetch(new Request('https://stocks.mastersgo.cc/api/mobile/analyze', { method: 'POST', body: '{}' }), env);
  assert.equal(legacyPost.status, 308);
  assert.equal(legacyPost.headers.get('location'), 'https://monk.party/invest/pool/api/mobile/analyze');
});
