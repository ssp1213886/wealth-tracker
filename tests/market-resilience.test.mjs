import test from 'node:test';
import assert from 'node:assert/strict';

import { lkgGet, lkgGetMany, lkgPut, lkgPutMany } from '../src/lib/market-cache.js';
import { parseCoinbaseStats, parseFinnhubQuote, handleQuotes } from '../src/lib/quotes.js';
import { parseErApiUsdCny, handleFx } from '../src/lib/fx.js';
import { handlePrice, priceCacheKey } from '../src/lib/price.js';

/** 极简内存 D1 模拟（只覆盖 market_cache 用到的 prepare/bind/first/all/run/batch）。 */
function makeFakeDb() {
  const rows = new Map();
  const makeStmt = (sql, params = []) => ({
    bind(...args) {
      return makeStmt(sql, args);
    },
    async run() {
      if (/INSERT INTO market_cache/i.test(sql)) {
        const [key, payload, updatedAt, source] = params;
        rows.set(key, { cache_key: key, payload, updated_at: updatedAt, source });
      }
      return { success: true };
    },
    async first() {
      if (/FROM market_cache WHERE cache_key = \?/i.test(sql)) {
        return rows.get(params[0]) || null;
      }
      return null;
    },
    async all() {
      if (/FROM market_cache WHERE cache_key IN/i.test(sql)) {
        const results = params.map((k) => rows.get(k)).filter(Boolean);
        return { results };
      }
      return { results: [] };
    },
  });
  return {
    rows,
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(stmts) {
      for (const s of stmts) await s.run();
      return [];
    },
  };
}

async function withMockFetch(fn, run) {
  const orig = globalThis.fetch;
  globalThis.fetch = fn;
  try {
    return await run();
  } finally {
    globalThis.fetch = orig;
  }
}

test('market-cache：单条与批量读写、过期淘汰与无 DB 静默降级', async () => {
  assert.equal(await lkgGet(null, 'quote:BTC'), null, '无 DB 时静默返回 null');
  assert.deepEqual(await lkgGetMany(null, ['quote:BTC']), {}, '无 DB 时批量返回空对象');

  const db = makeFakeDb();
  const env = { DB: db };
  await lkgPut(env, 'quote:COIN', { price: 245.5, source: 'yahoo' }, 'yahoo');
  const hit = await lkgGet(env, 'quote:COIN', 60_000);
  assert.equal(hit.payload.price, 245.5);
  assert.equal(hit.source, 'yahoo');

  // 模拟超龄数据
  db.rows.get('quote:COIN').updated_at = Date.now() - 10 * 24 * 60 * 60 * 1000;
  assert.equal(await lkgGet(env, 'quote:COIN', 7 * 24 * 60 * 60 * 1000), null, '超过 maxAgeMs 应返回 null');

  await lkgPutMany(env, [
    { key: 'quote:BTC', payload: { price: 96000 }, source: 'coinbase' },
    { key: 'quote:SOL', payload: { price: 185 }, source: 'kraken' },
  ]);
  const batch = await lkgGetMany(env, ['quote:BTC', 'quote:SOL', 'quote:MISSING'], 60_000);
  assert.equal(batch['quote:BTC'].payload.price, 96000);
  assert.equal(batch['quote:SOL'].payload.price, 185);
  assert.equal(batch['quote:MISSING'], undefined);
});

test('备源解析器：Coinbase stats、Finnhub 美股、ER-API USD/CNY', () => {
  const cb = parseCoinbaseStats(JSON.stringify({ last: '96500.5', open: '95000' }));
  assert.equal(cb.price, 96500.5);
  assert.equal(cb.prevClose, 95000);
  assert.equal(cb.source, 'coinbase');
  assert.equal(cb.changePct, Number((((96500.5 - 95000) / 95000) * 100).toFixed(3)));
  assert.equal(parseCoinbaseStats('not-json'), null);

  const fh = parseFinnhubQuote(JSON.stringify({ c: 251.2, pc: 248.0, dp: 1.2903, t: 1734400000 }), 'COIN');
  assert.equal(fh.price, 251.2);
  assert.equal(fh.prevClose, 248);
  assert.equal(fh.changePct, 1.29);
  assert.equal(fh.source, 'finnhub');
  assert.equal(parseFinnhubQuote(JSON.stringify({ c: 0 }), 'COIN'), null);

  const fx = parseErApiUsdCny({ rates: { CNY: 7.265 }, time_last_update_unix: 1734400000 });
  assert.equal(fx.rate, 7.265);
  assert.equal(fx.asOf, 1734400000 * 1000);
  assert.equal(parseErApiUsdCny({ rates: {} }), null);
});

test('handlePrice：query1 失败时切 query2，全挂时回落 D1 LKG 并标 stale', async () => {
  const db = makeFakeDb();
  const env = { DB: db };
  const bgTasks = [];
  const bg = (p) => bgTasks.push(p);
  const url = new URL('https://example.test/api/price?symbol=QQQM&range=1d');
  const req = new Request(url);

  // ① query1 报 429，query2 返回有效数据 → 应成功并写入 D1 LKG
  await withMockFetch(async (u) => {
    if (String(u).includes('query1.finance.yahoo.com')) return new Response('rate limit', { status: 429 });
    if (String(u).includes('query2.finance.yahoo.com')) {
      return new Response(JSON.stringify({
        chart: {
          result: [{
            meta: { regularMarketPrice: 263.01, regularMarketTime: 1734400000 },
            timestamp: [1734400000],
            indicators: { quote: [{ close: [263.01] }] },
          }],
        },
      }), { status: 200 });
    }
    return new Response('err', { status: 500 });
  }, async () => {
    const res = await handlePrice(req, url, env, bg);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
  });
  await Promise.all(bgTasks);
  assert.ok(db.rows.has(priceCacheKey('QQQM', '1d')), '成功报价应写入 D1 market_cache');

  // ② query1 和 query2 全挂 → 应回落 D1 LKG 返回 200 + stale: true
  await withMockFetch(async () => new Response('down', { status: 503 }), async () => {
    const res = await handlePrice(req, url, env, bg);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.stale, true);
  });
});

test('handleFx：Yahoo 挂时回落 open.er-api.com，全挂时回落 D1 LKG', async () => {
  const db = makeFakeDb();
  const env = { DB: db };
  const bgTasks = [];
  const bg = (p) => bgTasks.push(p);
  const url = new URL('https://example.test/api/fx?base=USD&quote=CNY&range=1d');
  const req = new Request(url);

  await withMockFetch(async (u) => {
    if (String(u).includes('yahoo.com')) return new Response('fail', { status: 503 });
    if (String(u).includes('open.er-api.com')) {
      return new Response(JSON.stringify({ rates: { CNY: 7.21 }, time_last_update_unix: 1734400000 }), { status: 200 });
    }
    return new Response('fail', { status: 500 });
  }, async () => {
    const res = await handleFx(req, url, env, bg);
    assert.equal(res.status, 200);
    assert.equal(res.body.rate, 7.21);
    assert.equal(res.body.source, 'er-api');
  });
  await Promise.all(bgTasks);

  await withMockFetch(async () => new Response('down', { status: 503 }), async () => {
    const res = await handleFx(req, url, env, bg);
    assert.equal(res.status, 200);
    assert.equal(res.body.rate, 7.21);
    assert.equal(res.body.stale, true);
  });
});

test('handleQuotes：上游全挂时从 D1 LKG 救回缺失标的并标记 stale', async () => {
  const db = makeFakeDb();
  const env = { DB: db };
  await lkgPut(env, 'quote:ZZZTEST', { price: 123.45, prevClose: 120, changePct: 2.88, name: 'Test Co', currency: 'USD', source: 'yahoo' }, 'yahoo');

  const url = new URL('https://example.test/api/quotes?symbols=ZZZTEST');
  const req = new Request(url);
  await withMockFetch(async () => new Response('down', { status: 503 }), async () => {
    const res = await handleQuotes(req, url, env, null);
    assert.equal(res.status, 200);
    assert.equal(res.body.quotes.ZZZTEST.price, 123.45);
    assert.equal(res.body.quotes.ZZZTEST.stale, true);
    assert.deepEqual(res.body.missing, []);
  });
});
