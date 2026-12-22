import { escapeHtml } from './render.js';

function pct(value) {
  const n = Number(value);
  return n > 0 ? n.toFixed(1) + '%' : '—';
}

function exactShareOf(row, base) {
  if (row && row.rawShare != null && Number.isFinite(Number(row.rawShare))) {
    return Number(row.rawShare);
  }
  if (base > 0 && row && row.amount != null && Number.isFinite(Number(row.amount))) {
    return (Number(row.amount) / base) * 100;
  }
  return Number(row && row.share) || 0;
}

function sumShares(rows, count, base) {
  return Number(rows.slice(0, count).reduce(function (sum, row) { return sum + exactShareOf(row, base); }, 0).toFixed(1));
}

function concentrationLabel(top10, techShare) {
  if (!(top10 > 0)) return '—';
  if (top10 >= 70 || Number(techShare) >= 80) return '高度集中';
  if (top10 >= 50 || Number(techShare) >= 65) return '偏集中';
  return '相对分散';
}

/** 从现有底层敞口数据生成集中度与重叠摘要，不新增任何行情请求。 */
export function concentrationSummary(input) {
  const source = input || {};
  const base = Number(source.base) || 0;
  const rows = (Array.isArray(source.rows) ? source.rows : [])
    .filter(function (row) { return exactShareOf(row, base) > 0; })
    .sort(function (a, b) { return exactShareOf(b, base) - exactShareOf(a, base); });
  const etfRest = Array.isArray(source.etfRest) ? source.etfRest : [];
  const valueByEtf = source.valueByEtf || {};
  const allShares = rows.concat(etfRest.map(function (row) { return { rawShare: row.rawShare, amount: row.amount, share: row.share, label: row.label }; }))
    .filter(function (row) { return exactShareOf(row, base) > 0; });
  const hhi = Math.round(allShares.reduce(function (sum, row) {
    const fraction = exactShareOf(row, base) / 100;
    return sum + fraction * fraction * 10000;
  }, 0));
  const overlaps = rows
    .filter(function (row) { return Array.isArray(row.parts) && row.parts.length > 1; })
    .sort(function (a, b) { return exactShareOf(b, base) - exactShareOf(a, base); });
  const overlapShare = Number(overlaps.reduce(function (sum, row) { return sum + exactShareOf(row, base); }, 0).toFixed(1));
  const techValue = (Number(valueByEtf.VGT) || 0) + (Number(valueByEtf.SMH) || 0);
  const top10 = sumShares(rows, 10, base);
  const techShare = base > 0 ? Number((techValue / base * 100).toFixed(1)) : null;
  return {
    max: rows[0] || null,
    topCompanies: rows.slice(0, 5),
    top3: sumShares(rows, 3, base),
    top5: sumShares(rows, 5, base),
    top10: top10,
    hhi: hhi,
    effectiveBets: hhi > 0 ? Number((10000 / hhi).toFixed(1)) : null,
    hhiLabel: concentrationLabel(top10, techShare),
    overlapShare: overlapShare,
    overlapCount: overlaps.length,
    overlaps: overlaps.slice(0, 4),
    techShare: techShare,
    base: base,
  };
}

export function concentrationHtml(summary) {
  const s = summary || {};
  const max = s.max;
  return '<div class="concentration-summary">' +
    '<div class="conc-head"><strong>集中度摘要</strong><span class="conc-badge">' + escapeHtml(s.hhiLabel || '—') + '</span></div>' +
    '<div class="conc-grid">' +
      '<div><small>最大底层资产</small><b>' + escapeHtml(max ? (max.sym || max.name) + ' ' + pct(max.share) : '—') + '</b></div>' +
      '<div><small>前 3 大</small><b>' + pct(s.top3) + '</b></div>' +
      '<div><small>前 5 大</small><b>' + pct(s.top5) + '</b></div>' +
      '<div><small>前 10 大</small><b>' + pct(s.top10) + '</b></div>' +
      '<div><small>重叠成分股</small><b>' + pct(s.overlapShare) + '</b></div>' +
    '</div>' +
    (s.techShare != null ? '<div class="conc-foot">VGT + SMH 占持仓市值 ' + pct(s.techShare) + '</div>' : '') +
  '</div>';
}
