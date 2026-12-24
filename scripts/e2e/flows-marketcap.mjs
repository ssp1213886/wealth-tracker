// e2e：市值信息与「按市值排序」。
// 断言：① 敞口卡点开有「总市值」；② 观察列表点开有「总市值」；③ 排序切到「市值」后最高的排最前；④ 缺市值的排最后。
const BASE = (process.env.E2E_BASE || 'http://127.0.0.1:8790/');
const CLOUD = BASE.replace(/\/$/, '');
const p = await context.newPage();
await p.setViewportSize({ width: 390, height: 844 });
await p.route('**/*', (route) => {
  let host = '';
  try { host = new URL(route.request().url()).hostname; } catch (e) {}
  return host === new URL(BASE).hostname ? route.continue() : route.abort();
});
const errors = [];
p.on('pageerror', (e) => errors.push(String(e && e.message)));

await p.goto(BASE + 'icon.png', { waitUntil: 'load' });
await fetch(CLOUD + '/_reset').catch(() => {});
await p.evaluate(async () => {
  const regs = await navigator.serviceWorker.getRegistrations();
  for (const g of regs) await g.unregister();
  const ks = await caches.keys();
  for (const k of ks) await caches.delete(k);
  localStorage.clear();
  localStorage.setItem('wealth_sync_cfg', JSON.stringify({ url: location.origin, token: 'test' }));
  localStorage.setItem('wealth_trades_v2', JSON.stringify([
    { id: 1, date: '2026-09-01', symbol: 'VGT', shares: 8.62, price: 116.01 },
    { id: 2, date: '2026-09-05', symbol: 'SMH', shares: 1.02, price: 584.08 },
    { id: 3, date: '2026-09-10', symbol: 'QQQM', shares: 2, price: 250 },
  ]));
  localStorage.setItem('wealth_cash_v2', '34000');
  // NVDA 不在持仓里，只用来验证排序；SKHYV 故意不给市值，应该排最后
  localStorage.setItem('wealth_watchlist_v1', JSON.stringify([
    { sym: 'IWM', enabled: true, order: 0 }, { sym: 'NVDA', enabled: true, order: 1 },
    { sym: 'SKHYV', enabled: true, order: 2 }, { sym: 'VGT', enabled: true, order: 3 },
    { sym: 'SMH', enabled: true, order: 4 }, { sym: 'QQQM', enabled: true, order: 5 },
  ]));
});
await p.goto(BASE + '?mcap=' + Date.now(), { waitUntil: 'domcontentloaded' });
// 市值是首屏渲染完 1.5 秒后才拉的（不再占首屏），这里等它落地
await p.waitForTimeout(7000);
async function ev(fn, arg) {
  let last = null;
  for (let i = 0; i < 6; i += 1) {
    try { return await p.evaluate(fn, arg); } catch (e) {
      last = e;
      if (!/Execution context was destroyed|Target closed|navigat/i.test(String(e && e.message))) throw e;
      await p.waitForTimeout(700);
    }
  }
  throw last;
}
const failures = [];

await ev(() => document.getElementById('bbAnalysis').click());
await p.waitForTimeout(900);

/* A) 观察列表：点开行详情 → 有「总市值」 */
const watchDetail = await ev(() => {
  const row = document.querySelector('#watchRows .watch-row');
  if (!row) return { ok: false, why: '观察列表没有行' };
  row.click();
  const detail = row.nextElementSibling;
  if (!detail || !detail.classList.contains('row-detail')) return { ok: false, why: '点开没有出现行详情' };
  const text = detail.innerText.replace(/\s+/g, ' ');
return { ok: true, text, hasCap: /总市值|基金规模/.test(text) };
});
if (!watchDetail.ok) failures.push('观察列表行详情：' + watchDetail.why);
else if (!watchDetail.hasCap) failures.push('观察列表行详情里没有「总市值」：' + watchDetail.text.slice(0, 80));
// 市值格子是异步补上的：点开后再等一下，必须变成真实数字（不是一直转「…」）
await p.waitForTimeout(600);
const capAfter = await ev(() => {
  const row = document.querySelector('#watchRows .watch-row');
  const detail = row && row.nextElementSibling;
  return detail ? (detail.innerText || '').replace(/\s+/g, ' ') : '';
});
if (/\u603b\u5e02\u503c\s*\u2026/.test(capAfter)) failures.push('观察列表行详情的总市值一直停在「…」，没补上：' + capAfter.slice(0, 80));

/* B) 排序切到「市值」：最高的排最前，缺市值的排最后 */
const sortClicked = await ev(() => {
  document.getElementById('btnWatchMore').click();
  const btn = document.querySelector('[data-watch-sort="cap"]');
  if (!btn) return { ok: false, why: '菜单里没有「市值」排序按钮' };
  btn.click();
  return { ok: true, on: btn.classList.contains('is-on') };
});
// 重排后 watch 行会被重建，data-sym 由 MutationObserver 补上——等它跑完再读
await p.waitForTimeout(800);
const sorted = sortClicked.ok ? await ev(() => ({
  ok: true,
  groups: Array.from(document.querySelectorAll('#watchRows .watch-group')).map((g) => ({
    title: (g.querySelector('.wg-name') || {}).textContent,
    rows: Array.from(g.querySelectorAll('.watch-row')).map((r) => r.getAttribute('data-sym')),
  })),
  rows: Array.from(document.querySelectorAll('#watchRows .watch-row')).map((r) => r.getAttribute('data-sym')),
  on: !!document.querySelector('[data-watch-sort="cap"].is-on'),
})) : sortClicked;
if (!sorted.ok) failures.push('市值排序：' + sorted.why);
else {
  // 排序是在「持仓 / 关注」各自分组内生效的（和涨跌、价格两个排序一致）
  const held = sorted.groups.find((g) => g.title === '持仓') || { rows: [] };
  const watchGroup = sorted.groups.find((g) => g.title === '关注') || { rows: [] };
  // 关注组：NVDA 5.48T 最大排第一；没有市值的 SKHYV 必须垫底
  if (watchGroup.rows[0] !== 'NVDA') failures.push('按市值排序后关注组第一行应为 NVDA，实际 ' + watchGroup.rows.join(','));
  if (watchGroup.rows[watchGroup.rows.length - 1] !== 'SKHYV') failures.push('没有市值的 SKHYV 应该排最后，实际 ' + watchGroup.rows.join(','));
  // 持仓组：SMH 78.5B > QQQM 39.8B > VGT 7.0B
  if (held.rows[0] !== 'SMH') failures.push('按市值排序后持仓组第一行应为 SMH，实际 ' + held.rows.join(','));
  if (!sorted.on) failures.push('「市值」按钮没有点亮');
}

/* C) 敞口卡：点开穿透行 → 有「总市值」；SMH 的 SKHYV 必须在列表里 */
const exposure = await ev(() => {
  const expo = document.getElementById('holdExpose');
  if (!expo) return { ok: false, why: '敞口卡不存在' };
  const syms = Array.from(expo.querySelectorAll('.hold-row[data-sym]')).map((r) => r.getAttribute('data-sym'));
  const row = expo.querySelector('.hold-row[data-sym="SKHYV"]') || expo.querySelector('.hold-row[data-sym]');
  if (!row) return { ok: false, why: '敞口卡里没有可点开的数据行', syms };
  const conc = expo.querySelector('.concentration-summary');
  row.click();
  const detail = row.nextElementSibling;
  if (!detail || !detail.classList.contains('row-detail')) return { ok: false, why: '敞口行点开没有出现详情', syms };
  const text = detail.innerText.replace(/\s+/g, ' ');
return { ok: true, syms, text, hasCap: /总市值|基金规模/.test(text), conc: conc ? conc.innerText.replace(/\s+/g, ' ') : '' };
});
if (!exposure.ok) failures.push('底层资产敞口：' + exposure.why + (exposure.syms ? '（现有 ' + exposure.syms.join(',') + '）' : ''));
else {
  if (!exposure.hasCap) failures.push('敞口行详情里没有「总市值」：' + exposure.text.slice(0, 80));
  if (!/集中度摘要/.test(exposure.conc) || !/前 5 大/.test(exposure.conc) || !/重叠成分股/.test(exposure.conc)) {
    failures.push('底层资产敞口没有集中度摘要：' + exposure.conc);
  }
  // SK Hynix 是本轮事故的主角：SMH 榜单换了源之后它必须回来
  if (!exposure.syms.includes('SKHYV')) failures.push('底层资产敞口里没有 SKHYV（现有 ' + exposure.syms.join(',') + '）');
}

/* D) 敞口卡脚注要标出榜单来源，方便肉眼核对 */
const sourceText = await ev(() => {
  const expo = document.getElementById('holdExpose');
  const meta = expo && expo.querySelector('.watch-meta');
  return meta ? meta.textContent.replace(/\s+/g, ' ') : '';
});
if (!/持仓基准/.test(sourceText) || !/(stockanalysis|Yahoo|官方快照)/i.test(sourceText)) {
  failures.push('敞口卡脚注没有标出榜单来源：' + sourceText.slice(0, 80));
}

/* E) 市值一天一更新：第二次打开不该再打市值接口（本地缓存 24h） */
await p.addInitScript(() => {
  window.__api = [];
  const orig = window.fetch;
  window.fetch = function (input) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    window.__api.push(String(url));
    return orig.apply(this, arguments);
  };
});
await p.goto(BASE + '?again=' + Date.now(), { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(6000);
const secondOpen = await ev(() => ({
  marketcap: window.__api.filter((u) => u.indexOf('marketcap') >= 0).length,
  capShown: (() => {
    const row = document.querySelector('#watchRows .watch-row');
    if (!row) return false;
    row.click();
    const detail = row.nextElementSibling;
    return !!detail && !/\u603b\u5e02\u503c\s*\u2026/.test(detail.innerText || '') && /\$/.test(detail.innerText || '');
  })(),
}));
if (secondOpen.marketcap !== 0) failures.push('市值本地缓存没生效：第二次打开又打了 ' + secondOpen.marketcap + ' 次市值接口');
if (!secondOpen.capShown) failures.push('第二次打开时市值没有从本地缓存直接显示出来');

/* F) v307 行情总线：同一个标的在「买卖录入的行情胶囊」和「观察列表」里必须是同一个价、同一个涨跌。
   以前这两处各走一个接口（/api/price 会退腾讯+本地缓存，/api/quotes 走 Yahoo），
   实测能差 1 块钱，这条断言就是钉住"不许再长出第二条线"。 */
const busConsistency = await ev(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  switchTab('console'); await sleep(700);
  const pill = document.querySelector('#hmPricesCompact .price-pill[data-sym="VGT"]');
  const pillPrice = pill ? Number(pill.getAttribute('data-price')) : 0;
  const pillText = pill ? pill.textContent.replace(/\s+/g, ' ').trim() : '';
  const row = document.querySelector('#watchRows .watch-row .watch-sym');
  let rowPrice = 0;
  const vgtRow = [...document.querySelectorAll('#watchRows .watch-row')].filter((r) => /VGT/.test(r.textContent))[0];
  const rowPriceEl = vgtRow && vgtRow.querySelector('.watch-price');
  if (rowPriceEl) rowPrice = Number(String(rowPriceEl.textContent).replace(/[^\d.]/g, ''));
  return { pillPrice, pillText, rowPrice };
});
if (!(busConsistency.pillPrice > 0)) failures.push('买卖录入的行情胶囊没有 VGT 价格：' + busConsistency.pillText);
else if (!(busConsistency.rowPrice > 0)) failures.push('观察行详情里没读到 VGT 现价，无法比对');
else if (Math.abs(busConsistency.pillPrice - busConsistency.rowPrice) > 0.011) {
  failures.push('行情两条线还是不一致：胶囊 $' + busConsistency.pillPrice + ' vs 观察 $' + busConsistency.rowPrice);
}

/* G) v399：缓存过期 + 上游全部失败 → 已拿到的旧值必须保留，不能改成「—」。
   线上事故：刷新失败把 null 写进缓存，NVDA/AAPL/MSFT 一整天都是「—」。 */
const cacheHadNvda = await ev(() => {
const key = Object.keys(localStorage).find((x) => /wealth_marketcap_v(3|4)$/.test(x)) || 'wealth_marketcap_v4';
  const v = JSON.parse(localStorage.getItem(key) || '{}');
  const had = !!(v.caps && Number(v.caps.NVDA) > 0);
  v.at = Date.now() - 7 * 60 * 60 * 1000; // 超过 6h → 开机后会自动刷新
  localStorage.setItem(key, JSON.stringify(v));
  return had;
});
if (!cacheHadNvda) failures.push('市值缓存里没有 NVDA，无法验证「失败保留旧值」');
await p.route('**/api/marketcap*', (route) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ ok: true, caps: {}, missing: ['IWM', 'NVDA', 'SKHYV', 'QQQM', 'VGT', 'SMH'], deferred: [], ts: Date.now() }),
}));
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForTimeout(7000);
const lastGoodCap = await ev(() => {
  const row = [...document.querySelectorAll('#watchRows .watch-row')].find((r) => /NVDA/.test(r.textContent));
  if (!row) return null;
  row.click();
  const detail = row.nextElementSibling;
  const el = detail && detail.querySelector('[data-cap-sym="NVDA"]');
  const text = el ? el.textContent.trim() : null;
  row.click();
  return text;
});
if (!lastGoodCap || lastGoodCap === '—' || lastGoodCap === '…') {
  failures.push('上游失败时把已缓存的市值改成了「' + lastGoodCap + '」');
}

await p.evaluate(() => {
  localStorage.removeItem('wealth_sync_cfg');
  localStorage.removeItem('wealth_sync_state');
});
await p.close();

console.log('市值：观察行详情 ' + (watchDetail.hasCap ? '有' : '无') + '「总市值」 · 排序 ' + (sorted.rows || []).join(' > '));
console.log('敞口：SKHYV ' + (exposure.syms && exposure.syms.includes('SKHYV') ? '在列' : '缺失') + ' · 共 ' + ((exposure.syms && exposure.syms.length) || 0) + ' 行 · 脚注「' + sourceText.slice(0, 60) + '」');
console.log('二次打开：市值接口调用 ' + secondOpen.marketcap + ' 次（应为 0）· 缓存直接显示 ' + secondOpen.capShown);
console.log('行情一致性：VGT 胶囊 $' + busConsistency.pillPrice + ' vs 观察 $' + busConsistency.rowPrice);
console.log('上游失败保留旧值：NVDA ' + lastGoodCap);
if (errors.length) failures.push('页面报错：' + errors.join(' | '));
if (failures.length) {
  console.error('市值流测试失败：\n  - ' + failures.join('\n  - '));
  throw new Error('flows-marketcap failed');
}
console.log('✓ 市值展示 / 市值排序 / SKHYV 回归 全部正常');
