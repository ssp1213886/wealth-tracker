// ETF 前十大来源的守卫（src/lib/quotes.js 的 validHoldingList / agreesWithStatic / handleHoldings）。
//
// 这组用例钉住的是本轮那个真实事故：
// 线上 /api/holdings?symbol=SMH 换成 Yahoo 之后，榜单里**没有 SK Hynix**、
// NVDA 权重还被抬高了 3.5 个点 —— 而它内部完全自洽，普通的"格式校验"根本拦不住。
import test from 'node:test';
import assert from 'node:assert/strict';
import { validHoldingList, agreesWithStatic, handleHoldings, handleHoldingsSeed } from '../src/lib/quotes.js';
import { STATIC_HOLDINGS } from '../src/lib/holdings-static.js';

/** 2026-12 真实官方 SMH 前十大与一份明显失真的坏榜单（用于校验 agreesWithStatic 第二道防线）。 */
const OFFICIAL_SMH = [
  { sym: 'NVDA', weight: 15.51 }, { sym: 'TSM', weight: 9.32 }, { sym: 'AVGO', weight: 7.5 },
  { sym: 'TXN', weight: 6.33 }, { sym: 'AMD', weight: 6.04 }, { sym: 'ADI', weight: 4.86 },
  { sym: 'SKHY', weight: 4.82 }, { sym: 'MU', weight: 4.61 }, { sym: 'KLAC', weight: 4.58 },
  { sym: 'ASML', weight: 4.42 },
];
const YAHOO_SMH = [
  { sym: 'NVDA', weight: 22.63 }, { sym: 'TSM', weight: 9.65 }, { sym: 'AVGO', weight: 6.11 },
  { sym: 'MU', weight: 5.45 }, { sym: 'AMD', weight: 5.36 }, { sym: 'LRCX', weight: 5.1 },
  { sym: 'AMAT', weight: 4.4 }, { sym: 'MRVL', weight: 4.36 }, { sym: 'INTC', weight: 4.32 },
  { sym: 'ON', weight: 4.3 },
];

function withFetch(impl, fn) {
  const saved = globalThis.fetch;
  globalThis.fetch = impl;
  return Promise.resolve()
    .then(fn)
    .finally(() => { globalThis.fetch = saved; });
}

const html = (rows) => rows
  .map((r, i) => `<td class="rrpad svelte-1">${i + 1}</td><a href="/stocks/${r.sym.toLowerCase()}/" >${r.sym}</a>`
    + `<td class="shr svelte-1">${r.name || r.sym}</td><td class="svelte-1">${r.weight}%</td>`)
  .join('') + '<p>as of Sep 26, 2026</p>';

const currentHtml = (rows) => rows
  .map((r, i) => `<td class="svelte-1">${i + 1}</td><td class="sym svelte-1"><a href="/stocks/${r.sym.toLowerCase()}/">${r.sym}</a></td>`
    + `<td class="slw svelte-1">${r.name || r.sym}</td><td class="svelte-1">${r.weight}%</td>`)
  .join('') + '<script>{"updated":"Nov 25, 2026"}</script>';

test('validHoldingList：合格的榜单放行，错位/重复/离谱的一律拦下', () => {
  assert.equal(validHoldingList(OFFICIAL_SMH), true);
  assert.equal(validHoldingList(YAHOO_SMH), true, 'Yahoo 那份内部是自洽的——所以必须靠第二道防线');

  assert.equal(validHoldingList(null), false);
  assert.equal(validHoldingList(OFFICIAL_SMH.slice(0, 4)), false, '只抄到 4 行不算前十大');
  // 权重回升 = 解析错位
  assert.equal(validHoldingList([{ sym: 'A', weight: 5 }, { sym: 'B', weight: 9 }]), false);
  // 同一代码出现两次
  assert.equal(validHoldingList([{ sym: 'A', weight: 9 }, { sym: 'A', weight: 8 }]), false);
  // 合计过低（残榜单）
  assert.equal(validHoldingList([{ sym: 'A', weight: 3 }, { sym: 'B', weight: 2 }]), false);
});

test('agreesWithStatic：Yahoo 那份 SMH 榜单会被集合比对拦下，stockanalysis 的放行', () => {
  assert.equal(agreesWithStatic(YAHOO_SMH, 'SMH'), false, '只对得上 6 个，不能信');
  assert.equal(agreesWithStatic(OFFICIAL_SMH, 'SMH'), true, '对得上 9 个');
  assert.equal(agreesWithStatic([{ sym: 'NVDA', weight: 1 }], 'SMH'), false);
  assert.equal(agreesWithStatic(OFFICIAL_SMH, 'UNKNOWN'), true, '没有手工榜可比时不拦');
});

test('手工兜底榜里必须有 SK Hynix（SKHYV）——这是它"消失"事故的回归点', () => {
  const symbols = STATIC_HOLDINGS.SMH.list.map((item) => item.sym);
  assert.ok(symbols.includes('SKHYV'), 'SKHYV 一旦从手工榜里被删掉，回落到 static 时又会消失');
  assert.ok(symbols.includes('INTC'));
});

test('handleHoldings(SMH)：走 stockanalysis，并把上游的 SKHY 归一成我们内部的 SKHYV', async () => {
  const fake = (url) => {
    if (String(url).includes('stockanalysis.com/etf/smh/holdings')) {
      return Promise.resolve(new Response(html(OFFICIAL_SMH.map((r, i) => ({ ...r, name: i === 6 ? 'SK hynix Inc.' : r.sym }))), { status: 200 }));
    }
    return Promise.reject(new Error('不该请求 ' + url));
  };
  await withFetch(fake, async () => {
    const url = new URL('https://example.com/api/holdings?symbol=SMH');
    const result = await handleHoldings(new Request(url), url);
    assert.equal(result.status, 200);
    assert.equal(result.body.source, 'stockanalysis');
    assert.equal(result.body.asOf, 'Sep 26, 2026');
    assert.equal(result.body.list.length, 10);
    assert.deepEqual(result.body.list.map((item) => item.sym).slice(0, 8), ['NVDA', 'TSM', 'AVGO', 'TXN', 'AMD', 'ADI', 'SKHYV', 'MU']);
    assert.equal(result.body.list[6].name, 'SK hynix Inc.');
  });
});

test('handleHoldings(VGT)：主源失败时优先返回 25 行新鲜静态官方榜，不降级成 Yahoo 10 行', async () => {
  const fake = (url) => {
    if (String(url).includes('stockanalysis.com/etf/vgt/holdings')) return Promise.resolve(new Response('', { status: 500 }));
    return Promise.reject(new Error('静态 25 行榜仍新鲜时不应退化抓 Yahoo 10 行：' + url));
  };
  await withFetch(fake, async () => {
    const url = new URL('https://example.com/api/holdings?symbol=VGT');
    const result = await handleHoldings(new Request(url), url);
    assert.equal(result.body.source, 'static');
    assert.equal(result.body.list.length, 25);
    assert.equal(result.body.list[0].sym, 'AAPL');
  });
});

test('handleHoldings(QQQM)：兼容新版 stockanalysis DOM 并保留前 25 大', async () => {
  const rows = STATIC_HOLDINGS.QQQM.list;
  const fake = (url) => {
    if (String(url).includes('stockanalysis.com/etf/qqqm/holdings')) {
      return Promise.resolve(new Response(currentHtml(rows), { status: 200 }));
    }
    return Promise.reject(new Error('不该请求 ' + url));
  };
  await withFetch(fake, async () => {
    const url = new URL('https://example.com/api/holdings?symbol=QQQM');
    const result = await handleHoldings(new Request(url), url);
    assert.equal(result.status, 200);
    assert.equal(result.body.symbol, 'QQQM');
    assert.equal(result.body.source, 'stockanalysis');
    assert.equal(result.body.list.length, 25);
    assert.deepEqual(result.body.list.map((item) => item.sym).slice(0, 5), rows.map((item) => item.sym).slice(0, 5));
  });
});

test('handleHoldings(QQQM)：v497 扩充抓取上限至前 25 大（超 25 行截断到 25）', async () => {
  const extra = Array.from({ length: 18 }, (_, i) => ({
    sym: 'EXT' + (i + 1),
    name: 'Extra Corp ' + (i + 1),
    weight: Number((2.5 - i * 0.1).toFixed(2)),
  }));
  const rows28 = STATIC_HOLDINGS.QQQM.list.slice(0, 10).concat(extra);
  const fake = (url) => {
    if (String(url).includes('stockanalysis.com/etf/qqqm/holdings')) {
      return Promise.resolve(new Response(currentHtml(rows28), { status: 200 }));
    }
    return Promise.reject(new Error('不该请求 ' + url));
  };
  await withFetch(fake, async () => {
    const url = new URL('https://example.com/api/holdings?symbol=QQQM&t=25');
    // 清掉前一个用例留在内存里的 QQQM 缓存由不同 TTL/测试隔离；若命中则用 fresh import 验证
    const { handleHoldings: freshHandle } = await import(`../src/lib/quotes.js?top25=${Date.now()}`);
    const result = await freshHandle(new Request(url), url);
    assert.equal(result.status, 200);
    assert.equal(result.body.source, 'stockanalysis');
    assert.equal(result.body.list.length, 25);
    assert.equal(result.body.list[24].sym, 'EXT15');
  });
});

test('handleHoldings(SMH / VGT)：v546 统一扩充抓取上限至前 25 大（SMH 近 100% 权重合法放行）', async () => {
  // 模拟 SMH 真实全池 25 只，权重合计约 99.99%（验证 sum<=102 放行，sum>102 仍拦截）
  const extraSmh = Array.from({ length: 15 }, (_, i) => ({
    sym: 'SEMI' + (i + 1),
    name: 'Semi Corp ' + (i + 1),
    weight: Number((2.5 - i * 0.05).toFixed(2)),
  }));
  const smh25 = OFFICIAL_SMH.concat(extraSmh);
  const sumSmh = smh25.reduce((s, r) => s + r.weight, 0);
  assert.ok(sumSmh > 95 && sumSmh <= 102, 'SMH 25 行权重合计应落在大盘全覆区间：' + sumSmh.toFixed(2));
  assert.equal(validHoldingList(smh25, 25), true);
  assert.equal(validHoldingList(smh25.concat([{ sym: 'OVER', name: 'Over', weight: 5 }]), 26), false, '超 102% 仍须拦下');

  const fake = (url) => {
    if (String(url).includes('stockanalysis.com/etf/smh/holdings')) {
      return Promise.resolve(new Response(currentHtml(smh25), { status: 200 }));
    }
    return Promise.reject(new Error('不该请求 ' + url));
  };
  await withFetch(fake, async () => {
    const url = new URL('https://example.com/api/holdings?symbol=SMH');
    const { handleHoldings: freshHandle } = await import(`../src/lib/quotes.js?smh25=${Date.now()}`);
    const result = await freshHandle(new Request(url), url);
    assert.equal(result.status, 200);
    assert.equal(result.body.source, 'stockanalysis');
    assert.equal(result.body.list.length, 25);
  });
});

test('handleHoldingsSeed：合法 25 行榜单允许写入，伪造/不完整榜单拦截', async () => {
  const url = new URL('https://example.com/api/holdings/seed');
  const reqOk = new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [
        { symbol: 'SMH', asOf: '2026-12-19', source: 'stockanalysis', list: STATIC_HOLDINGS.SMH.list },
        { symbol: 'BAD', list: [] },
        { symbol: 'QQQM', list: [{ sym: 'FAKE', weight: 50 }] },
      ],
    }),
  });
  const res = await handleHoldingsSeed(reqOk, url, null);
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.saved.length, 1);
  assert.equal(res.body.saved[0].symbol, 'SMH');
  assert.equal(res.body.saved[0].count, 25);
  assert.equal(res.body.rejected.length, 2);
});

test('handleHoldings：非法 symbol / 方法一律拒掉', async () => {
  const url = new URL('https://example.com/api/holdings?symbol=AAPL');
  assert.equal((await handleHoldings(new Request(url), url)).status, 400);
  const post = new URL('https://example.com/api/holdings?symbol=SMH');
  assert.equal((await handleHoldings(new Request(post, { method: 'POST' }), post)).status, 405);
});
