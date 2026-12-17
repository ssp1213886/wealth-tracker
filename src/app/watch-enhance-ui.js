// 观察列表分组渲染（持仓/关注折叠 · 精简名称 · 迷你走势）+ 趋势图联动 + 决策向行详情（v199）。
// v538 从 src/app/index.js 抽离，所有状态依赖经 initWatchEnhanceUI(deps) 注入。

import { computeHoldings } from './calc.js';
import { CORE_SYMBOLS } from './portfolio-config.js';
import { escapeHtml } from './render.js';
import { brandBadgeHTML } from './brand-mark.js';
import { readRaw, LS } from './store.js';
import { fmtFull, fmtQuote, fmtPnLFull, sparklinePath, logSwallowed } from './util.js';
import { WATCH_HELD_OF, resolveHeldSymbol, splitByHolding } from './watch.js';
import { cleanName as cleanNameOf, compactWatchName, quotePrice, historyOf, hi52Of } from './watch-view.js';
import { capCellHTML, capLabelFor, updateCapCells } from './watch-ui.js';

export function initWatchEnhanceUI(deps) {
  const host = document.getElementById('watchRows');
  if (!host) return;
  const KEY = 'wealth_watch_group_open';
  const HELD_OF = WATCH_HELD_OF;
  let busy = false;
  let mo = null;

  const heldShares = function (sym) {
    const trades = deps.getTrades();
    let n = 0;
    for (let i = 0; i < trades.length; i += 1) {
      if (trades[i] && trades[i].symbol === sym) n += Number(trades[i].shares) || 0;
    }
    return n;
  };
  const heldSharesFor = function (sym) {
    const src = resolveHeldSymbol(sym);
    return src ? heldShares(src) : 0;
  };
  const priceOf = function (sym) {
    return quotePrice(deps.getWatchQuotes()[sym], deps.getLivePrices()[sym], deps.readPriceCache()[sym]);
  };
  const dataSym = function (sym) { return resolveHeldSymbol(sym); };
  const histOf = function (sym) { return historyOf(deps.readPriceCache(), dataSym(sym)); };
  const hiOf = function (sym) { return hi52Of(deps.readPriceCache(), dataSym(sym), deps.getWatchQuotes()[sym]); };
  const cleanName = function (sym, q) { return cleanNameOf(sym, q); };

  const buildGroup = function (title, rows, collapsible) {
    const g = document.createElement('div');
    g.className = 'watch-group';
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'watch-group-head';
    head.innerHTML = '<span class="wg-name">' + title + '</span><span class="wg-count">' + rows.length + '</span>'
      + (collapsible ? '<span class="watch-group-toggle">展开<b class="watch-group-arrow" aria-hidden="true">▾</b></span>' : '');
    const body = document.createElement('div');
    body.className = 'watch-group-body';
    for (let i = 0; i < rows.length; i += 1) body.appendChild(rows[i]);
    g.appendChild(head);
    g.appendChild(body);
    if (collapsible) {
      let open = false;
      try { open = readRaw(KEY) === '1'; } catch (e) { logSwallowed('watchGroup:read', e); }
      body.classList.toggle('is-collapsed', !open);
      head.classList.toggle('is-open', open);
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      head.addEventListener('click', function () {
        const collapsed = !body.classList.contains('is-collapsed');
        body.classList.toggle('is-collapsed', collapsed);
        head.classList.toggle('is-open', !collapsed);
        head.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        const tg = head.querySelector('.watch-group-toggle');
        if (tg) tg.innerHTML = (collapsed ? '展开' : '收起') + '<b class="watch-group-arrow" aria-hidden="true">▾</b>';
        try { LS.setItem(KEY, collapsed ? '0' : '1'); } catch (e) { logSwallowed('watchGroup:write', e); }
      });
    }
    return g;
  };

  const enhance = function () {
    if (busy) return;
    busy = true;
    if (mo) { try { mo.disconnect(); } catch (e) { logSwallowed('watchEnhance:disconnect', e); } }
    try {
      const rows = [].slice.call(host.querySelectorAll('.watch-row'));
      if (!rows.length) return;
      rows.forEach(function (r) {
        const s = r.querySelector('.watch-sym');
        const sym = r.getAttribute('data-sym') || (s && s.firstChild ? String(s.firstChild.textContent).trim() : '');
        if (sym) r.setAttribute('data-sym', sym);
      });
      const groups = splitByHolding(
        rows,
        function (r) { const sym = r.getAttribute('data-sym'); return sym ? heldSharesFor(sym) * priceOf(sym) : 0; },
        function (r) { const sym = r.getAttribute('data-sym'); return !!sym && heldSharesFor(sym) > 0; },
      );
      const held = groups.held;
      const watch = groups.watch;
      const total = groups.total;
      const watchQuotes = deps.getWatchQuotes();
      const marketSymbol = deps.getMarketSymbol();
      rows.forEach(function (r) {
        const sym = r.getAttribute('data-sym');
        if (!sym) return;
        const priceEl = r.querySelector('.watch-price');
        const chgEl = r.querySelector('.watch-chg');
        const priceHTML = priceEl ? priceEl.outerHTML : '<span class="watch-price">—</span>';
        const chgHTML = chgEl ? chgEl.outerHTML : '<span class="watch-chg is-flat">—</span>';
        const sh = heldSharesFor(sym);
        const p = priceOf(sym);
        const spark = sparklinePath(histOf(sym));
        const _dir = chgEl ? (chgEl.classList.contains('is-up') ? ' is-up' : chgEl.classList.contains('is-down') ? ' is-down' : '') : '';
        const nm = cleanName(sym, watchQuotes[sym]);
        const sub = compactWatchName(sym, nm);
        r.className = 'watch-row' + (sh > 0 ? ' is-held' : '') + (sym === marketSymbol ? ' is-selected' : '');
        r.setAttribute('data-hold-value', String(Math.round(sh * p)));
        r.setAttribute('data-share', total > 0 ? (sh * p / total * 100).toFixed(1) : '0.0');
        r.innerHTML = '<span class="watch-sym">' + brandBadgeHTML(sym, { accent: deps.symColor(sym) })
          + '<span class="watch-name">' + escapeHtml(sym) + '</span>'
          + (sub ? '<small>' + deps.fmtSepHtml(sub) + '</small>' : '') + '</span>'
          + (spark ? '<span class="watch-spark' + _dir + '"><svg viewBox="0 0 58 20" preserveAspectRatio="none" aria-hidden="true"><path d="' + spark + '"/></svg></span>' : '')
          + '<span class="watch-quote">' + priceHTML + chgHTML + '</span>';
      });
      const frag = document.createDocumentFragment();
      if (held.length) frag.appendChild(buildGroup('持仓', held, false));
      if (watch.length) frag.appendChild(buildGroup('关注', watch, true));
      host.textContent = '';
      host.appendChild(frag);
    } catch (e) {
      logSwallowed('watchEnhance', e);
    } finally {
      busy = false;
      if (mo) { try { mo.observe(host, { childList: true }); } catch (e) { logSwallowed('watchEnhance:observe', e); } }
    }
  };

  try {
    mo = new MutationObserver(function () { setTimeout(enhance, 0); });
    mo.observe(host, { childList: true });
  } catch (e) {
    logSwallowed('watchEnhance:initObserver', e);
  }
  enhance();

  // 观察行 → 选中核心 ETF，下方趋势图联动切换
  if (!window.__watchSelectBound) {
    window.__watchSelectBound = true;
    document.addEventListener('click', function (e) {
      const row = e.target && e.target.closest ? e.target.closest('#watchRows .watch-row') : null;
      if (!row) return;
      const sym = row.getAttribute('data-sym') || '';
      if (!sym) return;
      if (CORE_SYMBOLS.indexOf(sym) < 0) return;
      deps.setMarketSymbol(sym);
      const all = document.querySelectorAll('#watchRows .watch-row');
      for (let wi = 0; wi < all.length; wi += 1) all[wi].classList.toggle('is-selected', all[wi] === row);
      try { deps.onMarketSymbolSelect(); } catch (err) { logSwallowed('watchSelect', err); }
    }, true);
  }

  // 决策向行详情：持有 → 成本/浮动；未持有 → 间接穿透敞口；52 周位置条
  host.addEventListener('click', function (e) {
    const row = e.target && e.target.closest ? e.target.closest('.watch-row') : null;
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();
    const nxt = row.nextElementSibling;
    if (nxt && nxt.classList && nxt.classList.contains('row-detail')) { nxt.remove(); return; }
    const olds = host.querySelectorAll('.row-detail');
    for (let oi = 0; oi < olds.length; oi += 1) olds[oi].remove();
    const sym = row.getAttribute('data-sym') || '';
    const q = deps.getWatchQuotes()[sym] || {};
    const sh = heldSharesFor(sym);
    const p = priceOf(sym);
    const hi = hiOf(sym);
    const prev = Number((q && q.prevClose) || 0) || 0;
    const ETF_SYMS = deps.getEtfSyms();
    let total = 0;
    ETF_SYMS.forEach(function (s) { const n = heldShares(s); if (n > 0) total += n * priceOf(s); });
    const holdVal = sh * p;
    const share = total > 0 ? (holdVal / total * 100).toFixed(1) : '';
    const costSym = Object.prototype.hasOwnProperty.call(HELD_OF, sym) ? HELD_OF[sym] : sym;
    const pack = costSym ? computeHoldings(deps.getTrades()) : null;
    const h = (pack && pack.holdings && pack.holdings[costSym]) || null;
    const avg = (h && h.shares > 0) ? h.cost / h.shares : 0;
    const pnl = (h && avg > 0 && p > 0) ? (p - avg) * h.shares : null;
    const pnlPct = (pnl !== null && h.cost > 0) ? pnl / h.cost * 100 : null;
    const direct = sh > 0;
    let indirect = 0;
    const srcs = [];
    const holdingsData = deps.getHoldingsData();
    ETF_SYMS.forEach(function (etf) {
      const esh = heldShares(etf);
      const ep = priceOf(etf);
      if (!(esh > 0 && ep > 0)) return;
      const list = (holdingsData[etf] && holdingsData[etf].list) || [];
      for (let i = 0; i < list.length; i += 1) {
        if (list[i] && list[i].sym === sym) {
          const w = Number(list[i].weight) || 0;
          indirect += esh * ep * w / 100;
          srcs.push(etf + ' ' + w.toFixed(2) + '%');
          break;
        }
      }
    });
    let mine = '';
    if (direct) {
      const holdSub = (Math.round(sh * 100) / 100).toFixed(2) + ' 股' + (share ? ' · 占比 ' + share + '%' : '');
      mine += '<div class="rd-tile is-wide is-private"><div class="rd-tile-head"><span class="rd-tile-label">持有市值</span><span class="rd-tile-sub">' + deps.fmtSepHtml(holdSub) + '</span></div><strong>' + fmtFull(holdVal) + '</strong></div>';
      if (avg > 0) mine += '<div class="rd-tile is-private' + (pnl === null ? ' is-wide' : '') + '"><span class="rd-tile-label">持仓均价</span><strong>' + fmtQuote(avg) + '</strong></div>';
      if (pnl !== null) mine += '<div class="rd-tile is-private' + (avg > 0 ? '' : ' is-wide') + '"><span class="rd-tile-label">浮动盈亏</span><div class="rd-tile-val-row"><strong class="' + (pnl >= 0 ? 'positive' : 'negative') + '">' + fmtPnLFull(pnl) + '</strong><span class="rd-chg-pill ' + (pnl >= 0 ? 'is-up' : 'is-down') + '">' + (pnlPct >= 0 ? '+' : '') + pnlPct.toFixed(2) + '%</span></div></div>';
    } else if (indirect > 0) {
      mine += '<div class="rd-tile is-wide is-private"><div class="rd-tile-head"><span class="rd-tile-label">间接穿透持有</span><span class="rd-tile-sub">' + escapeHtml(srcs.join(' + ')) + '</span></div><strong>≈ ' + fmtFull(Math.round(indirect)) + '</strong></div>';
    }
    const gap = (hi > 0 && p > 0) ? ((p - hi) / hi * 100) : null;
    let html = '';
    if (mine) html += '<div class="rd-sec">与我有关</div><div class="rd-bento">' + mine + '</div>';
    let mkt = '<div class="rd-tile"><span class="rd-tile-label">' + capLabelFor(sym) + '</span>' + capCellHTML(sym) + '</div>';
    if (prev > 0 && p > 0) {
      const chgAmt = p - prev;
      const chgPctVal = (chgAmt / prev) * 100;
      mkt += '<div class="rd-tile"><span class="rd-tile-label">昨日收盘</span><strong>' + fmtFull(prev) + '</strong></div>';
      mkt += '<div class="rd-tile"><span class="rd-tile-label">今日涨跌</span><div class="rd-tile-val-row"><strong class="' + (chgAmt >= 0 ? 'positive' : 'negative') + '">' + (chgAmt >= 0 ? '+' : '-') + fmtFull(Math.abs(chgAmt)) + '</strong><span class="rd-chg-pill ' + (chgAmt >= 0 ? 'is-up' : 'is-down') + '">' + (chgPctVal >= 0 ? '+' : '') + chgPctVal.toFixed(2) + '%</span></div></div>';
    }
    if (gap !== null) {
      mkt += '<div class="rd-tile"><span class="rd-tile-label">距 52 周高点</span><div class="rd-tile-val-row"><strong>' + (gap >= 0 ? '+' : '') + gap.toFixed(1) + '%</strong><span class="rd-tile-sub">高 ' + fmtFull(hi) + '</span></div></div>';
    } else {
      mkt += '<div class="rd-tile"><span class="rd-tile-label">52 周高点</span><strong>暂无数据</strong></div>';
    }
    html += '<div class="rd-sec">市场位置</div><div class="rd-bento">' + mkt + '</div>';
    let bar = '';
    if (gap !== null) {
      const fill = Math.max(2, Math.min(100, p / hi * 100));
      bar = '<div class="watch-range"><i style="width:' + fill.toFixed(1) + '%"></i><b style="left:' + fill.toFixed(1) + '%"></b></div>';
    }
    const d = document.createElement('div');
    d.className = 'row-detail watch-detail';
    d.innerHTML = html + bar;
    row.after(d);
    deps.ensureCap(sym, function () { updateCapCells(sym); });
  }, true);
}
