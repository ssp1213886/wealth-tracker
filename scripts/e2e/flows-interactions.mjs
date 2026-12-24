// e2e：交互流——记录页搜索过滤 / 清空+撤销 / 再平衡切换 / 备份结构。
// 断言：搜索真的隐藏不匹配行（手机端曾被 !important 盖掉）、清空可撤销、备份含观察列表。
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
p.on('dialog', (d) => { d.accept(); });   // 原生 confirm/alert 一律确认

await p.goto(BASE + 'icon.png', { waitUntil: 'load' });   // 先在非应用页清 SW / 写种子：避免首次加载时 SW 自动 reload 打断初始化
await fetch(CLOUD + '/_reset').catch(() => {});   // 关键：清掉上一个场景推到假云端的数据，否则本地种子会被云端覆盖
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
  ]));
  localStorage.setItem('wealth_cash_v2', '34000');
  localStorage.setItem('wealth_cashlog_v2', JSON.stringify([{ id: 11, date: '2026-09-02', type: '入金', amount: 5000 }]));
  localStorage.setItem('wealth_activity_v1', JSON.stringify([{ id: 101, date: '2026-09-20', time: '10:00', action: '买入 VGT', detail: '10 股 @ 100' }]));
  localStorage.setItem('wealth_watchlist_v1', JSON.stringify([
    { sym: 'VGT', enabled: true, order: 0 }, { sym: 'SMH', enabled: true, order: 1 }, { sym: 'IWM', enabled: true, order: 2 },
  ]));
});
await p.goto(BASE + '?fx=' + Date.now(), { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(4000);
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

/* A) 再平衡：换仓 / 注资切换 + 重算 */
await ev(() => document.getElementById('bbConsole').click());
await p.waitForTimeout(1500);
const rebalBefore = await ev(() => (document.getElementById('rebalContent') || {}).innerText.replace(/\s+/g, ' ').slice(0, 40));
await ev(() => {
  Array.from(document.querySelectorAll('.rb-mode-btn')).forEach((b) => b.click());
  const rb = document.getElementById('btnRebalanceRecalc');
  if (rb) rb.click();
});
await p.waitForTimeout(1500);
const rebalAfter = await ev(() => (document.getElementById('rebalContent') || {}).innerText.replace(/\s+/g, ' ').slice(0, 40));
if (rebalBefore === rebalAfter) failures.push('再平衡切到「注资」后内容没变化');

/* B) 记录页搜索：必须真的隐藏不匹配的行（手机端曾经被 !important 盖掉） */
await ev(() => document.getElementById('bbData').click());
await p.waitForTimeout(1500);
await ev(() => {
  const dataTab = document.querySelector('#recordSeg [data-seg="data"]');
  if (dataTab) dataTab.click();
});
await p.waitForTimeout(300);

/* B2) 记录页“明细 / 日志”必须真正切换，并记住上次分段。 */
await ev(() => document.querySelector('#recordSeg [data-seg="log"]').click());
await p.waitForTimeout(350);
const logSegment = await ev(() => ({
  active: (document.querySelector('#recordSeg .record-seg.active') || {}).getAttribute?.('data-seg') || '',
  selected: document.querySelector('#recordTabLog')?.getAttribute('aria-selected'),
  dataHidden: document.getElementById('recordPanelData')?.hidden,
  logHidden: document.getElementById('recordPanelLog')?.hidden,
  logVisible: !!document.getElementById('recordPanelLog')?.offsetParent,
  activityItems: document.querySelectorAll('#activityLog .activity-item').length,
  stored: localStorage.getItem('wealth_records_segment_v1'),
}));
if (logSegment.active !== 'log' || logSegment.selected !== 'true' || logSegment.logHidden || !logSegment.logVisible) {
  failures.push('点击「日志」没有切换到日志面板：' + JSON.stringify(logSegment));
}
if (logSegment.dataHidden !== true) failures.push('切到日志后明细面板仍然可见');
if (logSegment.activityItems < 1) failures.push('日志面板里没有操作记录');
if (logSegment.stored !== 'log') failures.push('日志分段没有持久化：' + logSegment.stored);

await ev(() => {
  const logTab = document.getElementById('recordTabLog');
  logTab.focus();
  logTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
});
await p.waitForTimeout(250);
const keyboardSegment = await ev(() => ({
  active: (document.querySelector('#recordSeg .record-seg.active') || {}).getAttribute?.('data-seg') || '',
  focused: document.activeElement?.id || '',
}));
if (keyboardSegment.active !== 'data' || keyboardSegment.focused !== 'recordTabData') {
  failures.push('记录分段的键盘方向键切换异常：' + JSON.stringify(keyboardSegment));
}

await ev(() => document.getElementById('recordTabLog').click());
await p.waitForTimeout(250);
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__wealthReady, null, { timeout: 15000 }).catch(() => {});
await p.waitForTimeout(2200);
await ev(() => document.getElementById('bbData').click());
await p.waitForTimeout(500);
const persistedSegment = await ev(() => ({
  active: (document.querySelector('#recordSeg .record-seg.active') || {}).getAttribute?.('data-seg') || '',
  logVisible: !!document.getElementById('recordPanelLog')?.offsetParent,
}));
if (persistedSegment.active !== 'log' || !persistedSegment.logVisible) {
  failures.push('刷新后没有恢复日志分段：' + JSON.stringify(persistedSegment));
}
await ev(() => document.getElementById('recordTabData').click());
await p.waitForTimeout(250);

// 记录页顶部汇总（v236 改用 rows.js 的 dataPageTotals 计算）
const totals = await ev(() => ({
  dep: (document.getElementById('dataDep') || {}).textContent,
  sel: (document.getElementById('dataSel') || {}).textContent,
  buy: (document.getElementById('dataBuy') || {}).textContent,
}));
if (totals.dep !== '$5,000.00') failures.push('累计入金应为 $5,000.00，实际 ' + totals.dep);
if (totals.sel !== '$0.00') failures.push('累计卖出应为 $0.00，实际 ' + totals.sel);
if (!totals.buy || totals.buy === '$0.00') failures.push('累计买入应大于 0，实际 ' + totals.buy);
await ev(() => {
  const card = document.getElementById('tradeBody').closest('.collapsible-card');
  if (card && card.classList.contains('collapsed')) card.querySelector('.collapsible-header').click();
});
await p.waitForTimeout(900);
await ev(() => {
  const i = document.getElementById('dsSearchInput');
  i.value = 'SMH';
  i.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.waitForTimeout(2000);
const search = await ev(() => {
  const rows = Array.from(document.querySelectorAll('#tradeBody tr'));
  return {
    visible: rows.filter((r) => getComputedStyle(r).display !== 'none').length,
    hidden: rows.filter((r) => r.classList.contains('is-hidden-row')).length,
    total: rows.length,
  };
});
if (search.total > 1 && (search.hidden === 0 || search.visible !== 1)) {
  failures.push('搜索过滤没生效：' + search.total + ' 行里可见 ' + search.visible + '、隐藏 ' + search.hidden);
}
await ev(() => {
  const i = document.getElementById('dsSearchInput');
  i.value = '';
  i.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.waitForTimeout(1200);
const restored = await ev(() => Array.from(document.querySelectorAll('#tradeBody tr')).filter((r) => r.classList.contains('is-hidden-row')).length);
if (restored !== 0) failures.push('清空搜索后仍有 ' + restored + ' 行处于隐藏状态');

/* C) 清空交易 + 撤销 */
const tradesBefore = await ev(() => JSON.parse(localStorage.getItem('wealth_trades_v2') || '[]').length);
await ev(() => document.getElementById('btnClearTrades').click());
await p.waitForTimeout(900);
await ev(() => {
  const ok = document.querySelector('.ds-approval-card [data-act="ok"]');
  if (ok) ok.click();
});
await p.waitForTimeout(1800);
const cleared = await ev(() => JSON.parse(localStorage.getItem('wealth_trades_v2') || '[]').length);
if (cleared !== 0) failures.push('清空交易没生效（还剩 ' + cleared + ' 笔）');
await ev(() => {
  const b = document.querySelector('#syncToast .toast-action');
  if (b) b.click();
});
await p.waitForTimeout(1500);
const undone = await ev(() => JSON.parse(localStorage.getItem('wealth_trades_v2') || '[]').length);
if (undone !== tradesBefore) failures.push('撤销清空没把交易恢复（' + undone + ' vs ' + tradesBefore + '）');

/* E) 备份结构：必须含观察列表（曾经漏掉） */
const backup = await ev(() => {
  const d = createBackupData();
  return { hasWatchlist: Array.isArray(d.watchlist), watch: (d.watchlist || []).map((x) => x.sym), keys: Object.keys(d) };
});
if (!backup.hasWatchlist) failures.push('备份文件里没有 watchlist');

/* F) 策略工具：档位就地编辑 + 提款滑杆 → 写进 state.plan（v235 把这块逻辑抽成了 plan.js） */
await ev(() => document.getElementById('bbConsole').click());
await p.waitForTimeout(1400);
await ev(() => {
  const card = document.getElementById('strategyTools');
  if (card && card.classList.contains('collapsed')) card.querySelector('.collapsible-header').click();
});
await p.waitForTimeout(900);
const planBefore = await ev(() => JSON.parse(localStorage.getItem('wealth_dashboard_v2') || '{}').plan || null);
await ev(() => {
  const el = document.querySelector('.plan-edit[data-plan="income"][data-i="0"][data-k="0"]');
  if (!el) return;
  el.textContent = '起步期E2E';
  el.dispatchEvent(new Event('focusout', { bubbles: true }));
});
await p.waitForTimeout(800);
await ev(() => {
  const el = document.getElementById('rWdRate');
  if (!el) return;
  el.value = '3.5';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
});
await p.waitForTimeout(900);
const planAfter = await ev(() => {
  const p = JSON.parse(localStorage.getItem('wealth_dashboard_v2') || '{}').plan || {};
  return {
    tier0: p.income && p.income[0] ? p.income[0][0] : null,
    rate: p.wd ? p.wd.rate : null,
    deplete: (document.getElementById('wdDeplete') || {}).textContent,
    annual: (document.getElementById('wdAnnual') || {}).textContent,
  };
});
if (planAfter.tier0 !== '起步期E2E') failures.push('档位就地编辑没写进 state.plan（读到 ' + planAfter.tier0 + '）');
if (planAfter.rate !== 3.5) failures.push('提款滑杆没写进 state.plan.wd.rate（读到 ' + planAfter.rate + '）');
if (!planAfter.annual || planAfter.annual === '$0.00') failures.push('提款模拟没算出年提款额');

/* G) 观察列表状态机：添加一只标的 → 落库 + 进「关注」组 + 推到云端（v237 抽到 watch.js） */
await ev(() => document.getElementById('bbAnalysis').click());
await p.waitForTimeout(700);
const watchBefore = await ev(() => JSON.parse(localStorage.getItem('wealth_watchlist_v1') || '[]').map((x) => x.sym));
await ev(() => document.getElementById('btnWatchAddOpen').click());
await p.waitForTimeout(500);
await ev(() => {
  const i = document.getElementById('watchSearchInput');
  i.value = 'spy';
  i.dispatchEvent(new Event('input', { bubbles: true }));
});
await p.waitForTimeout(1500);
const addRow = await ev(() => {
  const rows = Array.from(document.querySelectorAll('#watchSearchList .watch-search-row'));
  const hit = rows.filter((r) => ((r.querySelector('.wsr-sym') || {}).textContent || '') === 'SPY')[0];
  const btn = hit && hit.querySelector('button');
  if (btn) btn.click();
  return { found: !!hit, btnText: btn ? btn.textContent.trim() : null };
});
await p.waitForTimeout(2000);
const watchAfter = await ev(() => {
  const list = JSON.parse(localStorage.getItem('wealth_watchlist_v1') || '[]').map((x) => x.sym);
  const rows = Array.from(document.querySelectorAll('#watchRows .watch-row')).map((r) => r.getAttribute('data-sym'));
  const groups = Array.from(document.querySelectorAll('#watchRows .watch-group')).map((g) => ({
    title: (g.querySelector('.wg-name') || {}).textContent,
    count: (g.querySelector('.wg-count') || {}).textContent,
  }));
  return { list, rows, groups };
});
await p.waitForTimeout(1500);
const cloudWatch = await (await fetch(CLOUD + '/_log')).json();
await ev(() => document.getElementById('btnWatchAddOpen').click());
if (!watchAfter.list.includes('SPY')) failures.push('添加 SPY 没写进本地观察列表（现有 ' + watchAfter.list.join(',') + '）');
if (!watchAfter.rows.includes('SPY')) failures.push('添加后列表里没有 SPY 行');
if (!(cloudWatch.store.watchlist || []).some((x) => x.sym === 'SPY')) failures.push('观察列表改动没推到云端');

/* H) 拉取路径：模拟另一台设备改云端 → 本机应自动拉下来（v240 抽了同步决策层） */
await fetch(CLOUD + '/_seed', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    state: {
      monthlyDCA: 4321, dcaOverride: { month: '', amount: 0 }, roadmapStart: '2025-01', roadmapAge: 27,
      targetGoal: 2500000, qqqm: 0.5, vgt: 0.3, smh: 0.2, plan: null,
    },
  }),
});
await ev(() => {
  // 页面本来就可见，这里显式派发一次让 autoPull 跑起来
  document.dispatchEvent(new Event('visibilitychange'));
});
await p.waitForTimeout(2600);
const pulledDca = await ev(() => JSON.parse(localStorage.getItem('wealth_dashboard_v2') || '{}').monthlyDCA);
if (pulledDca !== 4321) failures.push('云端更新后没有自动拉取（monthlyDCA 应为 4321，实际 ' + pulledDca + '）');

/* I) 两个入口体验（v242）：① 现金不足要引导去入金 ② 数据健康可点直达同步设置 */
await ev(() => document.getElementById('bbConsole').click());
await p.waitForTimeout(1400);
await ev(() => {
  const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  set('tfDate', '2026-09-28');
  set('tfPrice', '500');
  set('tfShares', '100');            // 50,000 > 可用现金 34,000
  const buy = Array.from(document.querySelectorAll('.segment[data-trade-type]')).filter((b) => b.getAttribute('data-trade-type') === 'buy')[0];
  if (buy && !buy.classList.contains('active')) buy.click();
  const chip = Array.from(document.querySelectorAll('.asset-chip[data-asset]')).filter((b) => b.getAttribute('data-asset') === 'VGT')[0];
  if (chip && !chip.classList.contains('active')) chip.click();
});
await p.waitForTimeout(400);
await ev(() => document.getElementById('btnAddTrade').click());
await p.waitForTimeout(1200);
const cashGuard = await ev(() => ({
  toast: (document.getElementById('syncToast') || {}).textContent || '',
  focused: document.activeElement ? document.activeElement.id : '',
  trades: JSON.parse(localStorage.getItem('wealth_trades_v2') || '[]').length,
}));
if (!/现金不足/.test(cashGuard.toast)) failures.push('现金不足时没有给出提示');
if (!/入金/.test(cashGuard.toast)) failures.push('现金不足的提示没引导去入金：' + cashGuard.toast);
if (cashGuard.focused !== 'hmCashAmt') failures.push('现金不足时没有把光标带到入金输入框（焦点在 ' + cashGuard.focused + '）');
if (cashGuard.trades === 0) failures.push('现金不足竟然把交易录进去了');

/* I2 设置 → 数据健康页（合并原云端同步）可见上传/拉取动作；点「最近备份」行 → 直达数据与备份 */
await ev(() => {
  const entry = document.getElementById('sbSettingsEntry');
  if (entry) entry.click();
  const btn = document.querySelector('.sb-quick-menu .qm-sync');
  if (btn) btn.click();
});
await p.waitForTimeout(900);
const healthJump = await ev(() => ({
  actionsVisible: (() => { const a = document.getElementById('btnSyncPush'), b = document.getElementById('btnSyncPull'); return !!a && !!b && a.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height > 0; })(),
  panelVisible: (() => { const el = document.getElementById('settingsSync'); return !!el && el.getBoundingClientRect().height > 0; })(),
  settingsOpen: (() => { const sec = document.querySelector('.sb-section.sb-settings'); return !!sec && (sec.classList.contains('open') || sec.getBoundingClientRect().height > 0); })(),
}));
if (!healthJump.settingsOpen) failures.push('点设置·数据健康没有打开设置面板');
if (!healthJump.panelVisible) failures.push('数据健康面板打开后仍不可见');
if (!healthJump.actionsVisible) failures.push('打开数据健康后没看到同步的两个动作（上传/拉取）');
await ev(() => document.getElementById('sbBackupRow')?.click());
await p.waitForTimeout(350);
const backupJumpVisible = await ev(() => {
  const el = document.getElementById('settingsData');
  return !!el && el.getBoundingClientRect().height > 0;
});
if (!backupJumpVisible) failures.push('点数据健康里的「最近备份」没有跳转到数据与备份页');

/* 操作台两个录入弹层（v308 方案B）：卡片上只留「＋」按钮，表单在底部弹层里 */
const consoleSheets = await ev(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  switchTab('console'); await sleep(600);
  const t = document.getElementById('tradeSheet');
  const c = document.getElementById('cashSheet');
  document.getElementById('btnTradeSheet').click(); await sleep(500);
  const tradeOpen = !!t && t.classList.contains('open');
  const tradeHasForm = !!(t && t.querySelector('#btnAddTrade') && t.querySelector('#tfPrice'));
  const tradeRect = t ? t.querySelector('.qa-panel').getBoundingClientRect() : { top: 0, bottom: 0 };
  closeTradeSheet(); await sleep(300);
  document.getElementById('btnCashSheet').click(); await sleep(500);
  const cashOpen = !!c && c.classList.contains('open');
  const cashHasForm = !!(c && c.querySelector('#hmDeposit') && c.querySelector('#hmCashAmt'));
  const cashRect = c ? c.querySelector('.qa-panel').getBoundingClientRect() : { top: 0, bottom: 0 };
  closeCashSheet(); await sleep(200);
  return { tradeOpen, tradeHasForm, cashOpen, cashHasForm, tradeRect: { top: tradeRect.top, bottom: tradeRect.bottom }, cashRect: { top: cashRect.top, bottom: cashRect.bottom }, viewport: innerHeight };
});
if (!consoleSheets.tradeOpen) failures.push('点「＋ 记录」没有打开买卖弹层');
if (!consoleSheets.tradeHasForm) failures.push('买卖弹层里没有找到录入表单');
if (!consoleSheets.cashOpen) failures.push('点「＋ 记一笔」没有打开现金弹层');
if (!consoleSheets.cashHasForm) failures.push('现金弹层里没有找到现金表单');
if (consoleSheets.tradeRect.top >= consoleSheets.viewport || consoleSheets.tradeRect.bottom > consoleSheets.viewport + 1 ||
  consoleSheets.cashRect.top >= consoleSheets.viewport || consoleSheets.cashRect.bottom > consoleSheets.viewport + 1) {
  failures.push('移动端录入弹层未进入视口：' + JSON.stringify(consoleSheets));
}

/* 桌面端不能只检查 open 类：曾经弹层加了 open，但基础 fixed/flex 规则只在手机媒体查询内，
   面板实际落在视口下方，用户看到的就是“点记录没反应”。 */
await p.setViewportSize({ width: 1440, height: 1000 });
await p.waitForTimeout(300);
const desktopTrade = await ev(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  switchTab('console');
  await sleep(350);
  document.getElementById('btnTradeSheet').click();
  await sleep(500);
  const sheet = document.getElementById('tradeSheet');
  const panel = sheet && sheet.querySelector('.qa-panel');
  const style = sheet ? getComputedStyle(sheet) : {};
  const rect = panel ? panel.getBoundingClientRect() : { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0 };
  const price = document.getElementById('tfPrice');
  const shares = document.getElementById('tfShares');
  if (price) { price.value = '100'; price.dispatchEvent(new Event('input', { bubbles: true })); }
  if (shares) { shares.value = '1'; shares.dispatchEvent(new Event('input', { bubbles: true })); }
  const tradeResult = {
    open: !!sheet && sheet.classList.contains('open'),
    display: style.display || '',
    position: style.position || '',
    top: rect.top,
    bottom: rect.bottom,
    height: rect.height,
    left: rect.left,
    right: rect.right,
    width: rect.width,
    viewportHeight: innerHeight,
    viewportWidth: innerWidth,
    bodyLocked: document.body.classList.contains('sheet-open'),
    price: price ? price.value : '',
    shares: shares ? shares.value : '',
  };
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(100);
  tradeResult.escapeClosed = !sheet.classList.contains('open');
  tradeResult.bodyUnlocked = !document.body.classList.contains('sheet-open');
  await sleep(200);
  document.getElementById('btnCashSheet').click();
  await sleep(500);
  const cashSheet = document.getElementById('cashSheet');
  const cashPanel = cashSheet && cashSheet.querySelector('.qa-panel');
  const cashStyle = cashSheet ? getComputedStyle(cashSheet) : {};
  const cashRect = cashPanel ? cashPanel.getBoundingClientRect() : { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0 };
  const cashInput = document.getElementById('hmCashAmt');
  if (cashInput) cashInput.value = '100';
  const cashResult = {
    open: !!cashSheet && cashSheet.classList.contains('open'),
    display: cashStyle.display || '',
    position: cashStyle.position || '',
    top: cashRect.top,
    bottom: cashRect.bottom,
    height: cashRect.height,
    left: cashRect.left,
    right: cashRect.right,
    width: cashRect.width,
    input: cashInput ? cashInput.value : '',
  };
  closeCashSheet();
  return { trade: tradeResult, cash: cashResult };
});
const tradeCenterDelta = Math.abs((desktopTrade.trade.left + desktopTrade.trade.right) / 2 - desktopTrade.trade.viewportWidth / 2);
const cashCenterDelta = Math.abs((desktopTrade.cash.left + desktopTrade.cash.right) / 2 - desktopTrade.trade.viewportWidth / 2);
if (!desktopTrade.trade.open || desktopTrade.trade.display !== 'flex' || desktopTrade.trade.position !== 'fixed' ||
  desktopTrade.trade.top < 0 || desktopTrade.trade.bottom > desktopTrade.trade.viewportHeight || desktopTrade.trade.height <= 0 ||
  desktopTrade.trade.width < 360 || desktopTrade.trade.width > 540 || tradeCenterDelta > 16 || !desktopTrade.trade.bodyLocked ||
  !desktopTrade.trade.escapeClosed || !desktopTrade.trade.bodyUnlocked ||
  desktopTrade.trade.price !== '100' || desktopTrade.trade.shares !== '1' ||
  !desktopTrade.cash.open || desktopTrade.cash.display !== 'flex' || desktopTrade.cash.position !== 'fixed' ||
  desktopTrade.cash.top < 0 || desktopTrade.cash.bottom > desktopTrade.trade.viewportHeight || desktopTrade.cash.height <= 0 ||
  desktopTrade.cash.width < 360 || desktopTrade.cash.width > 540 || cashCenterDelta > 16 || desktopTrade.cash.input !== '100') {
  failures.push('桌面端居中录入弹窗不可见、未居中或不可录入：' + JSON.stringify(desktopTrade));
}
await p.setViewportSize({ width: 390, height: 844 });

/* 刷新按钮必须给出"进行中"的可见反馈（v307 曾把这层反馈静默改没）。
   同一次点击内同步就能看到骨架，所以这里不等网络、直接读 DOM。 */
const refreshFeedback = await ev(() => {
  const box = document.getElementById('hmPricesCompact');
  const before = box.querySelectorAll('.price-pill').length;
  document.getElementById('hmRefresh').click();
  return {
    skeleton: !!box.querySelector('.ds-skeleton'),
    busy: box.getAttribute('aria-busy') === 'true',
    btnDimmed: document.getElementById('hmRefresh').style.opacity === '0.4',
    before,
  };
});
if (!refreshFeedback.skeleton) failures.push('点买卖录入的「刷新」没有出现骨架微光（反馈又丢了）');
if (!refreshFeedback.busy) failures.push('刷新时行情区没有标 aria-busy');
if (!refreshFeedback.btnDimmed) failures.push('刷新时按钮没有变灰');
await p.waitForTimeout(1500);
const afterRefresh = await ev(() => document.getElementById('hmPricesCompact').querySelectorAll('.price-pill').length);
if (afterRefresh < 1) failures.push('刷新结束后行情胶囊没回填（剩 ' + afterRefresh + ' 个）');

/* 核心仓迁移：v432 的旧测试数据必须先归档，再以 QQQM/VGT/SMH 空仓启动。 */
await ev(() => {
  localStorage.clear();
  localStorage.setItem('wealth_schema_v1', '3');
  localStorage.setItem('wealth_dashboard_v2', JSON.stringify({ monthlyDCA: 2000, targetGoal: 2500000, vgt: 0.5, smh: 0.3, btc: 0.2 }));
  localStorage.setItem('wealth_trades_v2', JSON.stringify([{ id: 1, date: '2026-09-01', symbol: 'IBIT', shares: 10, price: 30 }]));
  localStorage.setItem('wealth_cash_v2', '1000');
  localStorage.setItem('wealth_cashlog_v2', JSON.stringify([{ id: 2, date: '2026-09-01', type: '入金', amount: 1000 }]));
  localStorage.setItem('wealth_watchlist_v1', JSON.stringify([{ sym: 'BTC', enabled: true, order: 0 }, { sym: 'IBIT', enabled: true, order: 1 }, { sym: 'VGT', enabled: true, order: 2 }]));
  localStorage.setItem('wealth_sync_state', JSON.stringify({ dirty: {}, cloudTs: { state: 1, trades: 1 }, pendingConflicts: [] }));
});
await p.reload({ waitUntil: 'domcontentloaded' });
await p.waitForTimeout(3000);
const migrated = await ev(() => {
  const state = JSON.parse(localStorage.getItem('wealth_dashboard_v2') || '{}');
  const watch = JSON.parse(localStorage.getItem('wealth_watchlist_v1') || '[]');
  const sync = JSON.parse(localStorage.getItem('wealth_sync_state') || '{}');
  return {
    schema: localStorage.getItem('wealth_schema_v1'),
    state,
    trades: localStorage.getItem('wealth_trades_v2'),
    archive: localStorage.getItem('wealth_legacy_core_v4'),
    watch: watch.map((item) => item.sym),
    dirty: sync.dirty || {},
  };
});
if (migrated.schema !== '5') failures.push('v432 数据没有迁移到 schema 5：' + migrated.schema);
if (migrated.state.qqqm !== 0.5 || migrated.state.vgt !== 0.3 || migrated.state.smh !== 0.2 || 'btc' in migrated.state) {
  failures.push('迁移后的目标配置不正确：' + JSON.stringify(migrated.state));
}
if (migrated.trades !== null) failures.push('旧 IBIT 测试交易没有从活动仓剔除：' + migrated.trades);
if (!migrated.archive || !/IBIT/.test(migrated.archive)) failures.push('旧核心仓数据没有归档');
if (migrated.watch.includes('BTC') || migrated.watch.includes('IBIT') || !migrated.watch.includes('QQQM')) {
  failures.push('迁移后的观察列表不正确：' + migrated.watch.join(','));
}
const migrationCloud = await (await fetch(CLOUD + '/_log')).json();
const cloudState = migrationCloud.store && migrationCloud.store.state;
const cloudTrades = migrationCloud.store && migrationCloud.store.trades;
const migrationPushed = cloudState && cloudState.qqqm === 0.5 && cloudState.vgt === 0.3 && cloudState.smh === 0.2 &&
  Array.isArray(cloudTrades) && cloudTrades.length === 0;
if (!migrationPushed && (!migrated.dirty.trades || !migrated.dirty.state)) {
  failures.push('迁移既没有推送到云端，也没有保留待推送标记：' + JSON.stringify(migrated.dirty));
}

await p.evaluate(() => {
  localStorage.removeItem('wealth_sync_cfg');
  localStorage.removeItem('wealth_sync_state');
});
await p.close();

console.log('交互流：搜索 ' + search.total + ' 行→可见 ' + search.visible + '（隐藏 ' + search.hidden + '）· 清空 ' + tradesBefore + '→' + cleared + '→撤销 ' + undone + ' · 备份含观察列表 ' + backup.hasWatchlist);
console.log('记录页汇总：累计入金 ' + totals.dep + ' · 累计买入 ' + totals.buy + ' · 累计卖出 ' + totals.sel);
console.log('入口体验：现金不足提示="' + cashGuard.toast.slice(0, 40) + '" 焦点=' + cashGuard.focused + ' · 移动端同步面板可见=' + healthJump.panelVisible + ' · 连接配置展开=' + healthJump.syncPanelOpen);
console.log('策略工具：档位=' + planAfter.tier0 + ' · 提款率=' + planAfter.rate + '% · 年提款=' + planAfter.annual + ' · 耗尽=' + planAfter.deplete + (planBefore ? '' : '（此前无 plan）'));
console.log('观察列表：' + watchBefore.length + ' → ' + watchAfter.list.length + ' 项（添加 SPY：按钮="' + addRow.btnText + '"，分组 ' + watchAfter.groups.map((g) => g.title + g.count).join('/') + '，云端 ' + (cloudWatch.store.watchlist || []).length + ' 项）');
console.log('操作台弹层：买卖 ' + (consoleSheets.tradeOpen ? '可开' : '打不开') + '（表单 ' + (consoleSheets.tradeHasForm ? '在' : '缺失') + '）· 现金 ' + (consoleSheets.cashOpen ? '可开' : '打不开') + '（表单 ' + (consoleSheets.cashHasForm ? '在' : '缺失') + '）');
console.log('刷新反馈：骨架=' + refreshFeedback.skeleton + ' · aria-busy=' + refreshFeedback.busy + ' · 按钮变灰=' + refreshFeedback.btnDimmed + ' · 刷新后胶囊 ' + afterRefresh + ' 个');
if (errors.length) failures.push('页面报错：' + errors.join(' | '));
if (failures.length) {
  console.error('交互流测试失败：\n  - ' + failures.join('\n  - '));
  throw new Error('flows-interactions failed');
}
console.log('✓ 搜索过滤 / 清空撤销 / 备份结构 全部正常');

