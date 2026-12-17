// 资金加权年化收益率（XIRR）纯函数求解器 + 同节奏 VOO 基准年化对比。
// 零外部依赖，支持精确到天求解、牛顿迭代 + 二分法双保险兜底与短周期保护。

import { cashSigned } from './util.js';

const MS_PER_DAY = 86400000;
const MIN_SPAN_DAYS = 30;

function parseIsoDay(dateStr) {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!(y >= 1970 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  const ms = Date.UTC(y, mo - 1, d);
  return isFinite(ms) ? ms / MS_PER_DAY : null;
}

function isCapitalEntry(entry) {
  const type = String((entry && entry.type) || '');
  return type.indexOf('入金') >= 0 || type.indexOf('出金') >= 0 || type.indexOf('修正') >= 0;
}

function monthEndIso(ym, todayIso) {
  const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return String(todayIso || '').slice(0, 10);
  if (todayIso && String(todayIso).slice(0, 7) === ym) return String(todayIso).slice(0, 10);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return ym + '-' + String(lastDay).padStart(2, '0');
}

function npvAndDeriv(flows, rate) {
  const base = 1 + rate;
  if (!(base > 0)) return { npv: NaN, deriv: NaN };
  let npv = 0;
  let deriv = 0;
  for (let i = 0; i < flows.length; i += 1) {
    const f = flows[i];
    const disc = Math.pow(base, f.years);
    if (!isFinite(disc) || disc === 0) return { npv: NaN, deriv: NaN };
    npv += f.amount / disc;
    deriv -= (f.years * f.amount) / (disc * base);
  }
  return { npv: npv, deriv: deriv };
}

/**
 * 计算 XIRR（资金加权年化收益率）。
 * cashflows: [{ date: 'YYYY-MM-DD', amount: number }]
 *   投入资金为负（-），取出或期末总资产为正（+）。
 */
export function computeXirr(cashflows) {
  if (!Array.isArray(cashflows) || cashflows.length < 2) {
    return { rate: null, spanDays: 0, reason: 'insufficient' };
  }
  const parsed = [];
  let hasPos = false;
  let hasNeg = false;
  let scale = 0;
  for (let i = 0; i < cashflows.length; i += 1) {
    const item = cashflows[i];
    const day = parseIsoDay(item && item.date);
    const amt = Number(item && item.amount);
    if (day === null || !isFinite(amt) || Math.abs(amt) < 1e-9) continue;
    if (amt > 0) hasPos = true;
    if (amt < 0) hasNeg = true;
    scale += Math.abs(amt);
    parsed.push({ day: day, amount: amt });
  }
  if (!hasPos || !hasNeg || parsed.length < 2) {
    return { rate: null, spanDays: 0, reason: 'one_sided' };
  }

  let minDay = parsed[0].day;
  let maxDay = parsed[0].day;
  for (let i = 1; i < parsed.length; i += 1) {
    if (parsed[i].day < minDay) minDay = parsed[i].day;
    if (parsed[i].day > maxDay) maxDay = parsed[i].day;
  }
  const spanDays = Math.round(maxDay - minDay);
  if (spanDays < MIN_SPAN_DAYS) {
    return { rate: null, spanDays: spanDays, reason: 'too_short' };
  }

  const flows = parsed.map(function (p) {
    return { years: (p.day - minDay) / 365, amount: p.amount };
  });
  const tol = Math.max(1e-6, scale * 1e-7);

  // 1) 阻尼牛顿迭代（多起点防陷入局部平坦区）
  const guesses = [0.1, 0.0, 0.25, -0.2, 0.5];
  for (let g = 0; g < guesses.length; g += 1) {
    let r = guesses[g];
    for (let iter = 0; iter < 60; iter += 1) {
      const res = npvAndDeriv(flows, r);
      if (!isFinite(res.npv) || !isFinite(res.deriv)) break;
      if (Math.abs(res.npv) <= tol) {
        if (r > -0.9999 && r < 100) return { rate: r, spanDays: spanDays, reason: null };
        break;
      }
      if (Math.abs(res.deriv) < 1e-12) break;
      let step = res.npv / res.deriv;
      if (step > 1) step = 1;
      if (step < -1) step = -1;
      let next = r - step;
      if (next <= -0.9999) next = (r - 0.9999) / 2;
      if (next > 100) next = 100;
      if (Math.abs(next - r) < 1e-9) {
        const check = npvAndDeriv(flows, next);
        if (isFinite(check.npv) && Math.abs(check.npv) <= tol * 10) {
          return { rate: next, spanDays: spanDays, reason: null };
        }
        break;
      }
      r = next;
    }
  }

  // 2) 分段二分法兜底（保证单调区间必收敛）
  const grid = [-0.99, -0.9, -0.75, -0.5, -0.25, -0.1, 0, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 100];
  for (let i = 0; i < grid.length - 1; i += 1) {
    let lo = grid[i];
    let hi = grid[i + 1];
    let fLo = npvAndDeriv(flows, lo).npv;
    let fHi = npvAndDeriv(flows, hi).npv;
    if (!isFinite(fLo) || !isFinite(fHi)) continue;
    if (Math.abs(fLo) <= tol) return { rate: lo, spanDays: spanDays, reason: null };
    if (Math.abs(fHi) <= tol) return { rate: hi, spanDays: spanDays, reason: null };
    if ((fLo > 0 && fHi > 0) || (fLo < 0 && fHi < 0)) continue;
    for (let iter = 0; iter < 90; iter += 1) {
      const mid = (lo + hi) / 2;
      const fMid = npvAndDeriv(flows, mid).npv;
      if (!isFinite(fMid)) break;
      if (Math.abs(fMid) <= tol || Math.abs(hi - lo) < 1e-9) {
        return { rate: mid, spanDays: spanDays, reason: null };
      }
      if ((fLo > 0 && fMid > 0) || (fLo < 0 && fMid < 0)) {
        lo = mid;
        fLo = fMid;
      } else {
        hi = mid;
      }
    }
  }

  return { rate: null, spanDays: spanDays, reason: 'no_root' };
}

/**
 * 基于真实资金流水（cashLog）计算组合 XIRR 与同节奏 VOO 基准 XIRR。
 * 两者共用同一组现金流日期与同一截止日，口径完全对齐。
 */
export function portfolioXirrComparison(input) {
  const o = input || {};
  const cashLog = Array.isArray(o.cashLog) ? o.cashLog : [];
  const endDate = o.endDate || monthEndIso(o.endYm, o.today);
  const endDay = parseIsoDay(endDate);
  if (endDay === null) {
    return { portfolio: null, benchmark: null, alpha: null, spanDays: 0, reason: 'invalid_date' };
  }

  const baseFlows = [];
  for (let i = 0; i < cashLog.length; i += 1) {
    const entry = cashLog[i];
    if (!isCapitalEntry(entry)) continue;
    const d = parseIsoDay(entry && entry.date);
    if (d === null || d > endDay) continue;
    const signed = cashSigned(entry);
    if (!isFinite(signed) || Math.abs(signed) < 1e-9) continue;
    // 入金为资金投入（XIRR 记负），出金为资金回流（XIRR 记正）
    baseFlows.push({ date: String(entry.date).slice(0, 10), amount: -signed });
  }

  const endVal = Number(o.endValue);
  const benchVal = Number(o.benchmarkValue);
  const portRes = endVal > 0
    ? computeXirr(baseFlows.concat([{ date: endDate, amount: endVal }]))
    : { rate: null, spanDays: 0, reason: 'no_value' };
  const benchRes = benchVal > 0
    ? computeXirr(baseFlows.concat([{ date: endDate, amount: benchVal }]))
    : { rate: null, spanDays: portRes.spanDays, reason: 'no_benchmark' };

  const alpha = (portRes.rate !== null && benchRes.rate !== null)
    ? portRes.rate - benchRes.rate
    : null;

  return {
    portfolio: portRes.rate,
    benchmark: benchRes.rate,
    alpha: alpha,
    spanDays: portRes.spanDays,
    reason: portRes.reason,
  };
}
