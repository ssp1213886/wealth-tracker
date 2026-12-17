import test from 'node:test';
import assert from 'node:assert/strict';
import { computeXirr, portfolioXirrComparison } from '../src/app/xirr.js';
import { pickDashboardSignal } from '../src/app/portfolio.js';

test('computeXirr：单笔满一年 +10% 精确收敛到 0.10', () => {
  const res = computeXirr([
    { date: '2025-01-01', amount: -10000 },
    { date: '2026-01-01', amount: 11000 },
  ]);
  assert.equal(res.reason, null);
  assert.ok(Math.abs(res.rate - 0.1) < 1e-5, '期望 10%，实际 ' + res.rate);
});

test('computeXirr：亏损场景与多笔定投 + 部分出金均可收敛', () => {
  const loss = computeXirr([
    { date: '2025-01-01', amount: -10000 },
    { date: '2026-01-01', amount: 8000 },
  ]);
  assert.equal(loss.reason, null);
  assert.ok(Math.abs(loss.rate - (-0.2)) < 1e-5, '期望 -20%，实际 ' + loss.rate);

  const dca = computeXirr([
    { date: '2025-01-01', amount: -5000 },
    { date: '2025-07-01', amount: -5000 },
    { date: '2025-10-01', amount: 1000 },
    { date: '2026-01-01', amount: 10800 },
  ]);
  assert.equal(dca.reason, null);
  assert.ok(dca.rate > 0.2 && dca.rate < 0.35, '分批定投年化应在合理区间，实际 ' + dca.rate);
});

test('computeXirr：首笔距今不足 30 天时拒绝输出失真年化', () => {
  const res = computeXirr([
    { date: '2026-12-01', amount: -10000 },
    { date: '2026-12-17', amount: 10300 },
  ]);
  assert.equal(res.rate, null);
  assert.equal(res.reason, 'too_short');
  assert.equal(res.spanDays, 16);
});

test('portfolioXirrComparison：同节奏 cashLog 计算组合与 VOO 年化并给出超额差', () => {
  const cmp = portfolioXirrComparison({
    cashLog: [
      { date: '2025-01-01', type: '券商入金', amount: 10000 },
      { date: '2025-07-01', type: '券商入金', amount: 10000 },
      { date: '2025-09-01', type: '股息', amount: 50 }, // 非本金进出，不计入 XIRR 外部现金流
    ],
    endDate: '2026-01-01',
    endValue: 24000,
    benchmarkValue: 22000,
  });
  assert.equal(cmp.reason, null);
  assert.ok(cmp.portfolio > cmp.benchmark, '组合年化应高于 VOO');
  assert.ok(cmp.alpha > 0, '超额年化应为正');
});

test('pickDashboardSignal：30 天未备份提醒仅在低优先级且有数据时触发', () => {
  const now = Date.UTC(2026, 11, 17);
  const DAY = 86400000;

  // 刚备份 10 天：不提示
  assert.equal(pickDashboardSignal({
    daysToRebalance: 100,
    maxDriftPct: 0,
    hasData: true,
    lastBackupAt: now - 10 * DAY,
    nowMs: now,
  }), null);

  // 空账本：不提示
  assert.equal(pickDashboardSignal({
    daysToRebalance: 100,
    maxDriftPct: 0,
    hasData: false,
    lastBackupAt: now - 40 * DAY,
    nowMs: now,
  }), null);

  // 距上次备份 35 天：提示一键导出
  const sig1 = pickDashboardSignal({
    daysToRebalance: 100,
    maxDriftPct: 0,
    hasData: true,
    lastBackupAt: now - 35 * DAY,
    nowMs: now,
  });
  assert.equal(sig1.kind, 'backup');
  assert.equal(sig1.text, '距上次备份已 35 天');
  assert.equal(sig1.action, '一键导出');

  // 从未备份但建档/基线已满 30 天：提示
  const sig2 = pickDashboardSignal({
    daysToRebalance: 100,
    maxDriftPct: 0,
    hasData: true,
    lastBackupAt: 0,
    backupBaselineAt: now - 31 * DAY,
    nowMs: now,
  });
  assert.equal(sig2.kind, 'backup');
  assert.match(sig2.text, /30 天未本地备份/);

  // 临近再平衡时：再平衡信号优先级高于备份提醒
  const sig3 = pickDashboardSignal({
    daysToRebalance: 15,
    maxDriftPct: 12,
    hasData: true,
    lastBackupAt: now - 45 * DAY,
    nowMs: now,
  });
  assert.equal(sig3.kind, 'rebalance');
});
