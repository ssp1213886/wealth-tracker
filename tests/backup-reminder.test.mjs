import test from 'node:test';
import assert from 'node:assert/strict';
import { pickDashboardSignal } from '../src/app/portfolio.js';

test('pickDashboardSignal：30 天未备份提醒仅在低优先级且有数据时触发', () => {
  const now = Date.UTC(2026, 11, 17);
  const DAY = 86400000;

  assert.equal(pickDashboardSignal({
    daysToRebalance: 100,
    maxDriftPct: 0,
    hasData: true,
    lastBackupAt: now - 10 * DAY,
    nowMs: now,
  }), null);

  assert.equal(pickDashboardSignal({
    daysToRebalance: 100,
    maxDriftPct: 0,
    hasData: false,
    lastBackupAt: now - 40 * DAY,
    nowMs: now,
  }), null);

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

  const sig3 = pickDashboardSignal({
    daysToRebalance: 15,
    maxDriftPct: 12,
    hasData: true,
    lastBackupAt: now - 45 * DAY,
    nowMs: now,
  });
  assert.equal(sig3.kind, 'rebalance');
});
