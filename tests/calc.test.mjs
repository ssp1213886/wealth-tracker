// 持仓与盈亏计算单测（src/app/calc.js）—— 这部分是"算错了也不会报错、只会算错钱"的地方
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHoldings, buildPositionRows, cashCorrectionPlan, applyTradeEdit, applyCashLogEdit } from '../src/app/calc.js';

const trade = (id, symbol, shares, price, date) => ({ id, symbol, shares, price, date });

test('computeHoldings: 单次买入', () => {
  const r = computeHoldings([trade(1, 'VGT', 10, 100, '2026-01-02')]);
  assert.equal(r.holdings.VGT.shares, 10);
  assert.equal(r.holdings.VGT.cost, 1000);
  assert.equal(r.holdings.VGT.realized, 0);
  assert.equal(r.totalBuys, 1000);
  assert.equal(r.totalInvested, 1000);
  assert.equal(r.totalRealized, 0);
});

test('computeHoldings: 分批买入按加权平均结转', () => {
  const r = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'VGT', 10, 120, '2026-01-03'),
  ]);
  assert.equal(r.holdings.VGT.shares, 20);
  assert.equal(r.holdings.VGT.cost, 2200);
  assert.equal(r.holdings.VGT.cost / r.holdings.VGT.shares, 110);
});

test('computeHoldings: 卖出按当时均价结转成本并记已实现盈亏', () => {
  const r = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'VGT', 10, 120, '2026-01-03'),
    trade(3, 'VGT', -5, 150, '2026-01-04'),
  ]);
  // 均价 110 → 卖出 5 股转出成本 550，收入 750，已实现 +200
  assert.equal(r.holdings.VGT.shares, 15);
  assert.equal(r.holdings.VGT.cost, 1650);
  assert.equal(r.holdings.VGT.realized, 200);
  assert.equal(r.totalRealized, 200);
});

test('computeHoldings: 全部清仓后剩余股数为 0、成本归零', () => {
  const r = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'VGT', -10, 130, '2026-01-05'),
  ]);
  assert.equal(r.holdings.VGT.shares, 0);
  assert.equal(r.holdings.VGT.cost, 0);
  assert.equal(r.holdings.VGT.realized, 300);
});

test('computeHoldings: 录入顺序打乱也按日期先后计算', () => {
  const sorted = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'VGT', -5, 150, '2026-01-04'),
  ]);
  const shuffled = computeHoldings([
    trade(2, 'VGT', -5, 150, '2026-01-04'),
    trade(1, 'VGT', 10, 100, '2026-01-02'),
  ]);
  assert.deepEqual(shuffled.holdings.VGT, sorted.holdings.VGT);
  assert.equal(shuffled.holdings.VGT.realized, 250);
});

test('computeHoldings: 多标的互不影响', () => {
  const r = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'SMH', 4, 250, '2026-01-02'),
    trade(3, 'VGT', -2, 110, '2026-01-03'),
  ]);
  assert.equal(r.holdings.SMH.shares, 4);
  assert.equal(r.holdings.SMH.cost, 1000);
  assert.equal(r.holdings.VGT.shares, 8);
  assert.equal(r.holdings.VGT.cost, 800);
});

test('buildPositionRows: 有价格时算出市值、未实现盈亏、收益率', () => {
  const { holdings } = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'VGT', 10, 120, '2026-01-03'),
  ]);
  const r = buildPositionRows(holdings, { VGT: 165 });
  assert.equal(r.rows.length, 1);
  const row = r.rows[0];
  assert.equal(row.sym, 'VGT');
  assert.equal(row.shares, 20);
  assert.equal(row.avgCost, 110);
  assert.equal(row.priced, true);
  assert.equal(row.value, 3300);
  assert.equal(row.unrealPnL, 1100);
  assert.equal(row.pnlPct, 0.5);
  assert.equal(r.totalValue, 3300);
  assert.equal(r.totalCost, 2200);
  assert.equal(r.hasPriced, true);
});

test('buildPositionRows: 没有价格时标记未定价并不计入市值', () => {
  const { holdings } = computeHoldings([trade(1, 'VGT', 10, 100, '2026-01-02')]);
  const r = buildPositionRows(holdings, {});
  assert.equal(r.rows.length, 1);
  // 现状：没有报价时 priced 是 undefined（prices[sym] && prices[sym]>0 的结果），
  // 消费方都用真值判断，所以行为上等价于 false。
  assert.ok(!r.rows[0].priced);
  assert.equal(r.rows[0].value, null);
  assert.equal(r.hasPriced, false);
  assert.deepEqual(r.unpriced, ['VGT']);
});

test('buildPositionRows: 已清仓的标的不出现在行里', () => {
  const { holdings } = computeHoldings([
    trade(1, 'VGT', 10, 100, '2026-01-02'),
    trade(2, 'VGT', -10, 130, '2026-01-05'),
    trade(3, 'SMH', 2, 200, '2026-01-06'),
  ]);
  const r = buildPositionRows(holdings, { VGT: 100, SMH: 210 });
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].sym, 'SMH');
});

// v319：现金修正的执行计划 —— 负数修正是"往回改"，必须二次确认；会修成负数时还要警告
test('cashCorrectionPlan：正数直接执行，负数要确认，修成负数要警告', () => {
  const up = cashCorrectionPlan(34000, 500);
  assert.deepEqual(up, { delta: 500, next: 34500, needsConfirm: false, willGoNegative: false });
  const down = cashCorrectionPlan(34000, -500);
  assert.deepEqual(down, { delta: -500, next: 33500, needsConfirm: true, willGoNegative: false });
  const intoNegative = cashCorrectionPlan(100, -500);
  assert.equal(intoNegative.next, -400);
  assert.equal(intoNegative.needsConfirm, true);
  assert.equal(intoNegative.willGoNegative, true, '修成负数要能识别出来，好让确认框给出警告');
  // 脏输入归零，不抛
  const dirty = cashCorrectionPlan(undefined, 'abc');
  assert.deepEqual(dirty, { delta: 0, next: 0, needsConfirm: false, willGoNegative: false });
});

test('applyTradeEdit：修改日期/股数/价格按时间重排，并拦截负持股或现金不足', () => {
  const base = [
    trade(1, 'QQQM', 10, 200, '2026-01-10'),
    trade(2, 'QQQM', -4, 250, '2026-02-10'),
  ];
  const ok = applyTradeEdit(base, 1, { symbol: 'QQQM', date: '2026-01-05', type: 'buy', shares: 12, price: 200 }, 5000);
  assert.equal(ok.ok, true);
  assert.equal(ok.trades[0].date, '2026-01-05');
  assert.equal(ok.trades[0].shares, 12);
  assert.equal(ok.netCashAfter, 5000 + 1000 - 2400);

  const negShares = applyTradeEdit(base, 1, { symbol: 'QQQM', date: '2026-01-10', type: 'buy', shares: 2, price: 200 }, 5000);
  assert.equal(negShares.ok, false, '把买入改成 2 股但已有卖出 4 股，必须拦截');

  const shortCash = applyTradeEdit(base, 1, { symbol: 'QQQM', date: '2026-01-10', type: 'buy', shares: 40, price: 200 }, 5000);
  assert.equal(shortCash.ok, false, '修改后可用现金为负必须拦截');
});

test('applyCashLogEdit：补改日期不动现金余额，改金额/类型精准同步 delta', () => {
  const log = [
    { id: 10, date: '2026-03-01', type: '入金', amount: 2000 },
    { id: 11, date: '2026-03-05', type: '出金', amount: 300 },
  ];
  const dateOnly = applyCashLogEdit(log, 10, { date: '2026-02-28', type: '入金', amount: 2000 }, 1700, 1700);
  assert.equal(dateOnly.ok, true);
  assert.equal(dateOnly.delta, 0);
  assert.equal(dateOnly.cashBalance, 1700);
  assert.equal(dateOnly.cashLog[0].date, '2026-02-28');

  const upDep = applyCashLogEdit(log, 10, { date: '2026-03-01', type: '入金', amount: 2500 }, 1700, 1700);
  assert.equal(upDep.ok, true);
  assert.equal(upDep.delta, 500);
  assert.equal(upDep.cashBalance, 2200);

  const fixNeg = applyCashLogEdit(log, 11, { date: '2026-03-05', type: '修正-', amount: 200 }, 1700, 1700);
  assert.equal(fixNeg.ok, true);
  assert.equal(fixNeg.next.amount, -200, '修正- 存负数 amount');
  assert.equal(fixNeg.delta, 100, '从出金 -300 改为修正 -200，现金回升 +100');
  assert.equal(fixNeg.cashBalance, 1800);
});
