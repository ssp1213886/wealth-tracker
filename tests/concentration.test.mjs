import test from 'node:test';
import assert from 'node:assert/strict';
import { concentrationSummary, concentrationHtml } from '../src/app/concentration.js';

const rows = [
  { sym: '比特币', share: 18.5, parts: ['IBIT 1:1'] },
  { sym: 'NVDA', share: 14.5, parts: ['VGT 17.74%', 'SMH 19.28%'] },
  { sym: 'AAPL', share: 9.5, parts: ['VGT 15.80%'] },
  { sym: 'MSFT', share: 6.6, parts: ['VGT 11.52%'] },
  { sym: 'AVGO', share: 3.7, parts: ['VGT 4.52%', 'SMH 5.25%'] },
  { sym: 'MU', share: 3.5, parts: ['VGT 4.18%', 'SMH 5.05%'] },
];

test('concentrationSummary：最大资产、Top N、重叠、HHI、科技仓位', () => {
  const s = concentrationSummary({
    rows,
    etfRest: [{ label: 'VGT 其余', share: 19.4 }, { label: 'SMH 其余', share: 8.9 }],
    base: 1000,
    valueByEtf: { VGT: 500, SMH: 300 },
  });
  assert.equal(s.max.sym, '比特币');
  assert.equal(s.top3, 42.5);
  assert.equal(s.top5, 52.8);
  assert.equal(s.overlapShare, 21.7);
  assert.equal(s.overlapCount, 3);
  assert.ok(s.hhi > 0);
  assert.equal(s.hhiLabel, '高度集中', '科技 ETF 占 80% 时应提示高度集中，不能只看 HHI 数字');
  assert.equal(s.techShare, 80);
  assert.ok(s.effectiveBets > 0);
  assert.equal(s.topCompanies[0].sym, '比特币');
});

test('concentrationHtml：摘要直观且不展示 HHI / 有效独立暴露', () => {
  const html = concentrationHtml(concentrationSummary({
    rows,
    etfRest: [],
    base: 1000,
    valueByEtf: { VGT: 500, SMH: 300 },
  }));
  assert.match(html, /集中度摘要/);
  assert.match(html, /最大底层资产/);
  assert.match(html, /前 3 大/);
  assert.match(html, /前 5 大/);
  assert.match(html, /前 10 大/);
  assert.match(html, /重叠成分股/);
  assert.match(html, /VGT \+ SMH 占持仓市值 80\.0%/);
  assert.doesNotMatch(html, /HHI|有效独立暴露/, 'v496：移除偏学术的 HHI 与有效独立暴露');
  assert.doesNotMatch(html, /前五大底层资产/, 'v443：与下方条形图重复，已删除');
  assert.doesNotMatch(html, /重叠最多的 3 只/, 'v496：重叠来源已融入下方个股微标，不再重复堆砌');
});

test('concentrationSummary：v546 优先用 rawShare 原始权重求和再统一舍入，消除二次四舍五入偏差', () => {
  // 3 只个股实际占比均为 10.04%（单行显示 share=10.0%），直接加 share 会得 30.0%，按原始权重应得 30.1%
  const preciseRows = [
    { sym: 'A', share: 10.0, rawShare: 10.04, parts: ['QQQM 10%', 'VGT 10%'] },
    { sym: 'B', share: 10.0, rawShare: 10.04, parts: ['QQQM 10%', 'SMH 10%'] },
    { sym: 'C', share: 10.0, rawShare: 10.04, parts: ['QQQM 10%'] },
  ];
  const s = concentrationSummary({ rows: preciseRows, etfRest: [], base: 1000, valueByEtf: { VGT: 0, SMH: 0 } });
  assert.equal(s.top3, 30.1);
  assert.equal(s.overlapShare, 20.1);
});
