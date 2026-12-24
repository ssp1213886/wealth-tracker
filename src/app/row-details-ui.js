// 可点行键盘可达性（v301）+ 持仓行就地内联明细（v185）+ 成分股无行情兜底详情（v196）。
// v538 从 src/app/index.js 抽离，全部依赖经 initRowDetailsUI(deps) 注入。

import { computeHoldings } from './calc.js';
import { LEG_STATE_KEY } from './portfolio-config.js';
import { escapeHtml } from './render.js';
import { fmtQuote, fmtPnLFull, logSwallowed } from './util.js';
import { addWatch } from './watch.js';

export function initRowDetailsUI(deps) {
  // 1) v301：可点行键盘可达性（统一补 role="button" + tabindex="0"，Enter/Space 触发点击）
  (function bindRowAccessibility() {
    const SEL = '.watch-row,.hold-row,.asset-row,[data-dash-jump],[data-dca-pill],.sb-price-row,.drawdown-row,.rb-row';
    function markRows() {
      try {
        const list = document.querySelectorAll(SEL);
        for (let i = 0; i < list.length; i += 1) {
          const el = list[i];
          if (el.getAttribute('role') === 'button') continue;
          el.setAttribute('role', 'button');
          el.setAttribute('tabindex', '0');
        }
      } catch (e) {
        logSwallowed('markRows', e);
      }
    }
    markRows();
    try {
      new MutationObserver(markRows).observe(document.body, { childList: true, subtree: true });
    } catch (e) {
      logSwallowed('markRows', e);
    }
    document.body.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      const el = e.target;
      if (!el || !el.getAttribute || el.getAttribute('role') !== 'button') return;
      const tag = el.tagName;
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'A') return;
      e.preventDefault();
      el.click();
    });
  })();

  // 2) v185：持仓行就地展开内联明细（重渲染后自动恢复已展开标的）
  (function bindHoldingsInlineDetail() {
    const host = document.getElementById('pnlSummary');
    if (!host) return;
    let openSym = null;

    const findRow = function (sym) {
      const rows = host.querySelectorAll('.asset-row');
      for (let i = 0; i < rows.length; i += 1) {
        const s = rows[i].querySelector('.asset-identity strong');
        if (s && String(s.textContent).trim() === sym) return rows[i];
      }
      return null;
    };

    const closeAll = function () {
      const panels = host.querySelectorAll('.hold-detail');
      for (let i = 0; i < panels.length; i += 1) panels[i].parentNode.removeChild(panels[i]);
      const rows = host.querySelectorAll('.asset-row.is-open');
      for (let j = 0; j < rows.length; j += 1) {
        rows[j].classList.remove('is-open');
        rows[j].setAttribute('aria-expanded', 'false');
      }
    };

    const detailHtml = function (sym, row) {
      const pack = computeHoldings(deps.getTrades());
      const h = (pack && pack.holdings && pack.holdings[sym]) || { shares: 0, cost: 0, realized: 0 };
      const shares = Number(h.shares) || 0;
      const cost = Number(h.cost) || 0;
      const realized = Number(h.realized) || 0;
      const avg = shares > 0 ? cost / shares : 0;
      const livePrices = deps.getLivePrices();
      const price = Number(livePrices[sym]) || 0;
      const value = price > 0 ? shares * price : 0;
      const pnl = (price > 0 && cost > 0) ? value - cost : null;
      const pct = pnl === null ? null : pnl / cost * 100;
      const target = Object.prototype.hasOwnProperty.call(LEG_STATE_KEY, sym) ? deps.legTargets()[sym] : null;
      const sh = Number(row.getAttribute('data-share'));
      let meta = '占比 ' + (isFinite(sh) ? sh.toFixed(1) : '—') + '%';
      if (target != null && isFinite(sh)) {
        const tv = Number(target) * 100;
        meta += ' · 目标 ' + tv.toFixed(0) + '% · 偏离 ' + (sh - tv >= 0 ? '+' : '') + (sh - tv).toFixed(1) + '%';
      }
      const pnlCls = pnl === null ? '' : (pnl >= 0 ? 'is-up' : 'is-down');
      const pnlVal = pnl === null
        ? '<strong>—</strong>'
        : ('<div class="rd-tile-val-row"><strong class="' + (pnl >= 0 ? 'positive' : 'negative') + '">' + fmtPnLFull(pnl) + '</strong><span class="rd-chg-pill ' + pnlCls + '">' + (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%</span></div>');
      const realCls = realized > 0 ? 'positive' : (realized < 0 ? 'negative' : '');
      return ''
        + '<div class="rd-bento">'
        + '<div class="rd-tile is-private"><span class="rd-tile-label">持仓均价</span><strong>' + (avg > 0 ? fmtQuote(avg) : '—') + '</strong></div>'
        + '<div class="rd-tile"><span class="rd-tile-label">当前现价</span><strong>' + (price > 0 ? fmtQuote(price) : '—') + '</strong></div>'
        + '<div class="rd-tile is-private"><span class="rd-tile-label">浮动盈亏</span>' + pnlVal + '</div>'
        + '<div class="rd-tile is-private"><span class="rd-tile-label">已实现盈亏</span><strong class="' + realCls + '">' + fmtPnLFull(realized) + '</strong></div>'
        + '</div>'
        + '<div class="rd-source-row"><span>目标配置</span><b>' + deps.fmtSepHtml(meta) + '</b></div>'
        + '<div class="rd-quick-actions"><button type="button" class="btn btn-out btn-sm" data-hold-act="trade" data-sym="' + escapeHtml(sym) + '">记一笔买卖</button><button type="button" class="btn btn-out btn-sm" data-hold-act="trend" data-sym="' + escapeHtml(sym) + '">看趋势 ›</button></div>';
    };

    const openPanel = function (row, sym) {
      const panel = document.createElement('div');
      panel.className = 'row-detail hold-detail';
      panel.id = 'holdDetail-' + sym;
      panel.innerHTML = detailHtml(sym, row);
      row.parentNode.insertBefore(panel, row.nextSibling);
      row.classList.add('is-open');
      row.setAttribute('aria-expanded', 'true');
      row.setAttribute('aria-controls', panel.id);
    };

    const afterRender = function () {
      const rows = host.querySelectorAll('.asset-row[onclick]');
      for (let i = 0; i < rows.length; i += 1) {
        rows[i].removeAttribute('onclick');
        if (!rows[i].hasAttribute('aria-expanded')) rows[i].setAttribute('aria-expanded', 'false');
      }
      if (!openSym) return;
      const row = findRow(openSym);
      if (!row) return;
      const nxt = row.nextElementSibling;
      if (nxt && nxt.classList && nxt.classList.contains('hold-detail')) return;
      openPanel(row, openSym);
    };

    afterRender();
    try {
      new MutationObserver(afterRender).observe(host, { childList: true });
    } catch (err) {
      logSwallowed('holdDetail:observer', err);
    }

    host.addEventListener('click', function (e) {
      const actBtn = e.target && e.target.closest ? e.target.closest('[data-hold-act]') : null;
      if (actBtn && host.contains(actBtn)) {
        e.preventDefault();
        e.stopPropagation();
        const act = actBtn.getAttribute('data-hold-act');
        const sym = actBtn.getAttribute('data-sym') || '';
        if (act === 'trade' && typeof deps.onQuickTrade === 'function') deps.onQuickTrade(sym);
        else if (act === 'trend' && typeof deps.onQuickTrend === 'function') deps.onQuickTrend(sym);
        return;
      }
      const row = e.target && e.target.closest ? e.target.closest('.asset-row') : null;
      if (!row || !host.contains(row)) return;
      const nxt = row.nextElementSibling;
      const wasOpen = !!(nxt && nxt.classList && nxt.classList.contains('hold-detail'));
      closeAll();
      if (wasOpen) { openSym = null; return; }
      const symEl = row.querySelector('.asset-identity strong');
      const sym = String(symEl ? symEl.textContent : '').trim();
      if (!sym) return;
      openSym = sym;
      openPanel(row, sym);
    });
  })();

  // 3) v196：成分股行没有行情时也能点开（名称 / 榜单权重 / 穿透金额 / 加入观察）
  (function bindHoldingsFallbackDetail() {
    document.addEventListener('click', function (e) {
      const row = e.target && e.target.closest ? e.target.closest('#holdingsCard .hold-row') : null;
      if (!row) return;
      const symEl = row.querySelector('.hold-sym');
      const sym = String(symEl && symEl.childNodes[0] ? symEl.childNodes[0].textContent : '').trim();
      if (!sym) return;
      if (deps.getWatchQuotes()[sym]) return;
      e.preventDefault();
      e.stopPropagation();
      const nxt = row.nextElementSibling;
      if (nxt && nxt.classList && nxt.classList.contains('row-detail')) { nxt.remove(); return; }
      const olds = document.querySelectorAll('#holdingsCard .row-detail');
      for (let i = 0; i < olds.length; i += 1) olds[i].remove();
      const weight = (symEl.querySelector('small') || {}).textContent || '—';
      const name = row.getAttribute('data-name') || '';
      const amt = (row.querySelector('.hold-price') || {}).textContent || '';
      const watchList = deps.getWatchList();
      let inList = false;
      for (let k = 0; k < watchList.length; k += 1) {
        if (watchList[k] && watchList[k].sym === sym) { inList = true; break; }
      }
      const d = document.createElement('div');
      d.className = 'row-detail';
      d.innerHTML = '<div class="rd-top"><span class="rd-sym">' + escapeHtml(sym) + '</span><span class="rd-price">' + escapeHtml(amt) + '</span></div>'
        + (name ? '<div class="rd-sub">' + escapeHtml(name) + '</div>' : '')
        + '<div class="row-detail-grid"><span>榜单权重</span><strong>' + escapeHtml(weight) + '</strong></div>'
        + '<div class="rd-meta">' + (inList ? '已在观察列表' : '<button type="button" class="btn btn-out btn-sm" data-watch-add="' + escapeHtml(sym) + '">加入观察</button>') + '</div>';
      row.after(d);
    }, true);

    document.addEventListener('click', function (e) {
      const b = e.target && e.target.closest ? e.target.closest('[data-watch-add]') : null;
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const sym = b.getAttribute('data-watch-add');
      try {
        const wl = deps.getWatchList();
        const next = addWatch(wl, sym);
        if (next && next.length !== wl.length) {
          deps.saveWatch(next);
          deps.refreshMarket(true);
          deps.showToast(sym + ' 已加入观察列表');
        } else {
          deps.showToast(sym + ' 已在观察列表中');
        }
      } catch (err) {
        logSwallowed('watchAdd', err);
      }
    }, true);
  })();
}
