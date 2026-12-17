// 持仓/组合的纯计算：总盈亏与现金占比、今日变动、目标进度、距高点回撤、PnL 摘要行。
// 不碰 DOM、不读写存储（peak 与 hi52 由调用方取好传进来），因此可以离线单测。
// 注意：成本均价与已实现盈亏一律复用 calc.js 的 computeHoldings，不在别处重算（历史上 updatePnlSummary 抄过一份）。
import { computeHoldings, buildPositionRows } from './calc.js';

/**
 * 组合汇总：
 *   unreal      浮动盈亏（拿不到价时为 null）
 *   total       总盈亏 = 浮动 + 已实现 + 权利金 + 股息
 *   pct         总收益率（分母是**累计入金**；老调用方没传 deposits 时退回累计买入）
 *   totalAssets 持仓市值 + 净现金
 *   cashPct     现金占总资产比例（%）；总资产 ≤ 0 时为 null（占比无意义，界面显示「—」）
 *
 * 为什么股息要单列进总盈亏：**股息是真实收益，只是以现金形式躺在账户里**，
 * 既不是浮动盈亏（那只看持仓成本），也不是权利金。以前漏掉它，会和
 * 「纪律热力图」的当月收益（口径 A：月末总资产 − 月初总资产 − 当月入金）对不上 ——
 * 那两个数在没有任何现金修正时应当严格相等（差 = 股息 + 修正）。
 */
export function portfolioTotals(input) {
  const o = input || {};
  const hasPriced = !!o.hasPriced;
  const totalValue = Number(o.totalValue) || 0;
  const totalCost = Number(o.totalCost) || 0;
  const totalInvested = Number(o.totalInvested) || 0;
  const totalRealized = Number(o.totalRealized) || 0;
  const optionPremium = Number(o.optionPremium) || 0;
  const dividend = Number(o.dividend) || 0;
  const cashAdjustment = Number(o.cashAdjustment) || 0;
  const netCash = Number(o.netCash) || 0;
  const deposits = Number(o.deposits) || 0;
  const unreal = hasPriced ? totalValue - totalCost : null;
  const total = (hasPriced && unreal !== null) ? unreal + totalRealized + optionPremium + dividend + cashAdjustment : null;
  /* v543：全站统一本金口径＝累计净入金（入金 − 出金；见 charts.totalDeposits），
     现金修正（修正+/修正-）计入累计收益，确保「总资产 = 净入金 + 累计收益」严格自洽。 */
  const base = deposits > 0 ? deposits : totalInvested;
  const pct = (hasPriced && base > 0) ? total / base : null;
  const totalAssets = totalValue + netCash;
  const cashPct = cashPctOf(totalAssets, netCash);
  return { unreal: unreal, total: total, pct: pct, totalAssets: totalAssets, cashPct: cashPct, dividend: dividend, cashAdjustment: cashAdjustment };
}

/**
 * 现金占总资产的比例（%）。总资产 ≤ 0 时返回 null —— 占比没有意义，界面显示「—」。
 *
 * 为什么单独抽出来：这个值有**两处**要写进 DOM（`renderMetricsTop` 走 `updatePortfolio`；
 * `updateMobStatusBar` 顺手也刷桌面卡）。历史上那两处各写了一份公式，其中一份还把 ≤0 硬写成 0，
 * 于是刚修好的「—」会被后一次调用覆盖回「0.00%」。口径只能有一份。
 */
export function cashPctOf(totalAssets, netCash) {
  const assets = Number(totalAssets) || 0;
  if (assets <= 0) return null;
  return (Number(netCash) || 0) / assets * 100;
}

/**
 * 今日收益：按"当日实际持有区间"算，而不是拿当前持股数 × 全天涨跌。
 *   change = 当前市值 − 昨日收盘市值 − 今日净买入成本
 * 展开就是：昨天就持有的吃「昨收→现价」；今天新买的只吃「买入价→现价」；今天卖出的吃「昨收→卖价」。
 * 修掉的老 bug：今天才按现价买入的仓位，今日收益却被算成 股数 × 全天涨跌。
 *   rows   = 当前持仓行（带 sym/shares/priced）
 *   quotes = { sym: { price, prevClose, change } }
 *   trades = 全部交易；today = 今天的美东交易日（与 trade.date 同格式）
 * 收益率分母：
 *   - 传入 netCash（总资产口径）：分母 = 昨日总资产 = prevValue + netBuy + netCash（今日买卖不改变总资产，
 *     保证「昨日总资产 × 今日% = 今日涨跌额」严格自洽）；
 *   - 省略 netCash（纯持仓口径）：分母 = 昨日收盘持仓市值 + 今日净买入额。
 */
export function dailyChange(rows, quotes, trades, today, netCash) {
  const q = quotes || {};
  const list = Array.isArray(trades) ? trades : [];
  const day = String(today || '');
  const prevShares = {}, todayBuy = {}, todaySell = {};
  list.forEach(function (t) {
    if (!t) return;
    const d = String(t.date || '');
    const sh = Number(t.shares) || 0;
    if (!d || !day) return;
    const amt = Math.abs(sh) * (Number(t.price) || 0);
    if (d < day) prevShares[t.symbol] = (prevShares[t.symbol] || 0) + sh;
    else if (d === day) {
      if (sh > 0) todayBuy[t.symbol] = (todayBuy[t.symbol] || 0) + amt;
      else if (sh < 0) todaySell[t.symbol] = (todaySell[t.symbol] || 0) + amt;
    }
  });
  const priced = {};
  (rows || []).forEach(function (r) { if (r && r.priced) priced[r.sym] = Number(r.shares) || 0; });
  const syms = {};
  [priced, prevShares, todayBuy, todaySell].forEach(function (m) {
    Object.keys(m).forEach(function (s) { syms[s] = 1 });
  });

  let change = 0, prevValue = 0, netBuy = 0;
  Object.keys(syms).forEach(function (sym) {
    const info = q[sym] || {};
    const price = Number(info.price), prev = Number(info.prevClose);
    const cur = priced[sym] === undefined ? 0 : priced[sym];
    const prevSh = prevShares[sym] || 0;
    const buy = todayBuy[sym] || 0, sell = todaySell[sym] || 0;
    if (!isFinite(price) || price <= 0 || !isFinite(prev) || prev <= 0) {
      // 缺现价或缺昨收：退回旧口径，至少不比以前更差
      const leg = Number(info.change);
      if (isFinite(leg)) change += cur * leg;
      return;
    }
    change += cur * price - prevSh * prev - buy + sell;
    prevValue += prevSh * prev;
    netBuy += buy - sell;
  });
  const base = prevValue + Math.max(0, netBuy);
  const useTotalAssets = netCash !== undefined && netCash !== null && isFinite(Number(netCash));
  const prevTotalAssets = useTotalAssets ? (prevValue + netBuy + Number(netCash)) : null;
  const pct = useTotalAssets
    ? (base > 0 && prevTotalAssets > 0 ? (change / prevTotalAssets) * 100 : null)
    : (base > 0 ? (change / base) * 100 : null);
  return { change: change, pct: pct, prevValue: prevValue, netBuy: netBuy, prevTotalAssets: prevTotalAssets };
}

/**
 * 最大余数法（Hamilton Method）百分比舍入：
 * 保证一组非负数值按指定小数位（0=整数，1=一位小数）舍入后的百分比之和严格等于 100（避免 85%+9%+7%=101%）。
 */
export function allocateRoundedPcts(values, decimals) {
  const list = Array.isArray(values) ? values.map(function (v) { return Math.max(0, Number(v) || 0); }) : [];
  const total = list.reduce(function (s, v) { return s + v; }, 0);
  if (!(total > 0)) return list.map(function () { return 0; });
  const dec = Number(decimals) > 0 ? Math.min(4, Math.floor(Number(decimals))) : 0;
  const factor = Math.pow(10, dec);
  const targetUnits = 100 * factor;
  const items = list.map(function (v, idx) {
    const raw = (v / total) * targetUnits;
    const fl = Math.floor(raw);
    return { idx: idx, val: v, units: fl, rem: raw - fl };
  });
  let used = items.reduce(function (s, it) { return s + it.units; }, 0);
  const need = Math.max(0, targetUnits - used);
  items.slice().sort(function (a, b) {
    if (Math.abs(b.rem - a.rem) > 1e-12) return b.rem - a.rem;
    return b.val - a.val;
  }).slice(0, need).forEach(function (it) {
    items[it.idx].units += 1;
  });
  return items.map(function (it) { return it.units / factor; });
}

/**
 * 注资再平衡闭式解（不卖任何持仓，仅靠新增资金把全部标的精确配平到目标权重）：
 *   V_new = max_i(curVal_i / target_i)
 *   injectTotal = V_new − totalValue
 *   buy_i = V_new × target_i − curVal_i
 * 任意超配/欠配组合（包括 2 只超配 + 1 只欠配）均严格满足 Σbuy_i === injectTotal 且注资后权重精确等于目标值。
 */
export function rebalanceInjectPlan(rows, targets, totalValue) {
  const V = Number(totalValue) || 0;
  const tgt = targets || {};
  const syms = Object.keys(tgt).filter(function (s) { return (Number(tgt[s]) || 0) > 0; });
  if (!(V > 0) || !syms.length) return { injectTotal: 0, targetTotal: V, items: [] };
  const bySym = {};
  (Array.isArray(rows) ? rows : []).forEach(function (r) {
    if (r && r.priced) bySym[r.sym] = (bySym[r.sym] || 0) + (Number(r.value) || 0);
  });
  let targetTotal = V;
  syms.forEach(function (sym) {
    const t = Number(tgt[sym]) || 0;
    const cv = bySym[sym] || 0;
    if (t > 0 && cv / t > targetTotal) targetTotal = cv / t;
  });
  const injectTotal = Math.max(0, targetTotal - V);
  const items = syms.map(function (sym) {
    const t = Number(tgt[sym]) || 0;
    const cv = bySym[sym] || 0;
    const buy = Math.max(0, targetTotal * t - cv);
    return {
      sym: sym,
      curVal: cv,
      curPct: (cv / V) * 100,
      tgtPct: t * 100,
      buy: buy,
    };
  });
  return { injectTotal: injectTotal, targetTotal: targetTotal, items: items };
}

/** 目标进度：百分比封顶 100，还差多少不低于 0。 */
export function goalProgress(totalAssets, targetGoal) {
  const target = Number(targetGoal) || 0;
  const assets = Number(totalAssets) || 0;
  if (target <= 0) return { pct: 0, gap: 0 };
  return { pct: Math.min(100, assets / target * 100), gap: Math.max(0, target - assets) };
}

/**
 * 路线图达标年份推算（纯函数）：
 * 按当前总资产 + 每月定投额 + 假设年化收益率（默认 10%）逐月复利模拟，
 * 返回预计达标年份与所需月数；不可达或超过 60 年返回 null，界面不强行显示夸张数字。
 */
export function forecastGoalYear(input) {
  const o = input || {};
  const current = Math.max(0, Number(o.currentAssets) || 0);
  const target = Number(o.targetGoal) || 0;
  const monthly = Math.max(0, Number(o.monthlyDca) || 0);
  const annual = Number(o.annualReturn) > 0 ? Number(o.annualReturn) : 0.10;
  const nowYear = Number(o.nowYear) || new Date().getFullYear();
  const nowMonth = Number(o.nowMonth) || (new Date().getMonth() + 1);
  if (!(target > 0)) return null;
  if (current >= target) return { reached: true, months: 0, targetYear: nowYear, monthlyDca: monthly, annualReturn: annual };
  if (current <= 0 && monthly <= 0) return null;
  const r = Math.pow(1 + annual, 1 / 12) - 1;
  let bal = current;
  let months = 0;
  while (bal < target && months < 720) {
    bal = bal * (1 + r) + monthly;
    months += 1;
  }
  if (bal < target) return null;
  const totalMonths = (nowYear * 12 + (nowMonth - 1)) + months;
  const targetYear = Math.floor(totalMonths / 12);
  return { reached: false, months: months, targetYear: targetYear, monthlyDca: monthly, annualReturn: annual };
}

/**
 * 首页极克制单行状态信号（纯函数）：
 * 按优先级返回最多 1 条真正值得注意的信号：
 *   1) 年底再平衡临近 ≤ 30 天且偏离 ≥ 3%
 *   2) 核心标的跌破 200 日线 > 2%
 *   3) 距上次本地导出备份 ≥ 30 天（仅在已有账本数据时）
 * 平时一切正常直接返回 null，首页完全隐藏、不占任何视觉空间。
 */
export function pickDashboardSignal(input) {
  const o = input || {};
  const daysToRebalance = Number(o.daysToRebalance);
  const maxDriftPct = Number(o.maxDriftPct) || 0;
  if (isFinite(daysToRebalance) && daysToRebalance >= 0 && daysToRebalance <= 30 && maxDriftPct >= 3) {
    return {
      kind: 'rebalance',
      tone: 'warn',
      text: daysToRebalance === 0 ? '今日为年度再平衡日' : ('距年底再平衡还有 ' + Math.round(daysToRebalance) + ' 天'),
      action: '点击预览',
    };
  }
  const syms = Array.isArray(o.symbols) && o.symbols.length ? o.symbols : ['QQQM', 'VGT', 'SMH'];
  const regimes = o.regimeBySym || {};
  for (let i = 0; i < syms.length; i += 1) {
    const sym = syms[i];
    const info = regimes[sym];
    if (!info) continue;
    const price = Number(info.price) || 0;
    const sma200 = Number(info.sma200) || 0;
    if (price > 0 && sma200 > 0) {
      const diffPct = ((price - sma200) / sma200) * 100;
      if (diffPct <= -2) {
        return {
          kind: 'trend',
          tone: 'info',
          symbol: sym,
          text: sym + ' 低于 200 日线 ' + diffPct.toFixed(1) + '%',
          action: '查看趋势',
        };
      }
    }
  }
  if (o.hasData) {
    const warnDays = Number(o.backupWarnDays) > 0 ? Number(o.backupWarnDays) : 30;
    const nowMs = Number(o.nowMs) > 0 ? Number(o.nowMs) : Date.now();
    const lastBackupAt = Number(o.lastBackupAt) || 0;
    const baselineAt = Number(o.backupBaselineAt) || 0;
    const refAt = lastBackupAt > 0 ? lastBackupAt : baselineAt;
    if (refAt > 0 && nowMs > refAt) {
      const ageDays = Math.floor((nowMs - refAt) / 86400000);
      if (ageDays >= warnDays) {
        return {
          kind: 'backup',
          tone: 'info',
          days: ageDays,
          text: lastBackupAt > 0 ? ('距上次备份已 ' + ageDays + ' 天') : '已超过 ' + warnDays + ' 天未本地备份',
          action: '一键导出',
        };
      }
    }
  }
  return null;
}

/**
 * 距高点回撤（单只标的）。峰值取三者最大：记在本地的高点、行情里的 52 周高点、当前价。
 * 脏数据保护：历史峰值若超过当前价 5 倍（换股/拆股/写坏）就当没有；52 周高点同理。
 * 现价缺失返回 null（界面据此不显示这一行）。
 */
export function drawdownLine(sym, price, storedPeak, hi52) {
  const cp = Number(price) || 0;
  if (cp <= 0) return null;
  let peak = Number(storedPeak) || 0;
  if (peak > cp * 5) peak = 0;
  const h52 = Number(hi52) || 0;
  if (h52 && h52 > peak && h52 < cp * 5) peak = h52;
  if (!peak || cp > peak) peak = cp;
  return { sym: sym, price: cp, peak: peak, dd: ((peak - cp) / peak) * 100 };
}

/**
 * 首页「盈亏摘要」用的行数据：复用 calc.js 的成本结转，
 * 只挑指定标的（默认按传入顺序），没持仓的会被过滤掉。
 * 返回的 pct 是百分数（13.7 表示 +13.7%）。
 */
export function summaryRows(trades, prices, symbols) {
  const pack = computeHoldings(trades);
  const rows = buildPositionRows(pack.holdings, prices || {}).rows;
  const wanted = (Array.isArray(symbols) && symbols.length) ? symbols : rows.map(function (r) { return r.sym; });
  return wanted.map(function (sym) {
    const hit = rows.filter(function (r) { return r.sym === sym; })[0];
    if (!hit) return null;
    return {
      sym: sym,
      shares: hit.shares,
      avgCost: hit.avgCost || 0,
      price: hit.curPrice || 0,
      value: hit.value || 0,
      pnl: hit.unrealPnL || 0,
      pct: hit.pnlPct != null ? hit.pnlPct * 100 : 0,
    };
  }).filter(Boolean);
}
