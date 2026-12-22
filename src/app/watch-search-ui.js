// 观察列表搜索面板（代码 / 英文名 / 中文别名搜索 + 实时行情补查 + 一键加入/移除）。
// v537 从 src/app/index.js 抽离，搜索名单与过滤纯函数在 symbols.js / watch.js / watch-view.js。

import { searchSymbols } from './symbols.js';
import { addWatch, removeWatch } from './watch.js';
import { searchRowPrice } from './watch-view.js';
import { brandBadgeHTML } from './brand-mark.js';
import { logSwallowed } from './util.js';

export function initWatchSearchUI(deps) {
  const card = document.getElementById('watchCard');
  const host = document.getElementById('watchRows');
  if (!card || !host) return;

  const btn = document.getElementById('btnWatchAddOpen');
  const panel = document.createElement('div');
  panel.className = 'watch-search';
  panel.id = 'watchSearchPanel';
  panel.hidden = true;

  const head = document.createElement('div');
  head.className = 'watch-search-head';
  const wrap = document.createElement('div');
  wrap.className = 'input-affix has-action has-search-icon watch-search-pill';
  const ico = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ico.setAttribute('class', 'input-search-ico');
  ico.setAttribute('viewBox', '0 0 24 24');
  ico.setAttribute('fill', 'none');
  ico.setAttribute('stroke', 'currentColor');
  ico.setAttribute('stroke-width', '2');
  ico.setAttribute('stroke-linecap', 'round');
  ico.setAttribute('stroke-linejoin', 'round');
  ico.setAttribute('aria-hidden', 'true');
  const c1 = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c1.setAttribute('cx', '11'); c1.setAttribute('cy', '11'); c1.setAttribute('r', '7');
  const l1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  l1.setAttribute('d', 'm20 20-3.5-3.5');
  ico.appendChild(c1); ico.appendChild(l1);
  const input = document.createElement('input');
  input.id = 'watchSearchInput';
  input.className = 'settings-input';
  input.type = 'search';
  input.setAttribute('enterkeyhint', 'search');
  input.placeholder = '代码或名称，如 NVDA / 英伟达';
  input.setAttribute('aria-label', '搜索标的');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'input-inline-btn';
  clearBtn.id = 'watchSearchClear';
  clearBtn.setAttribute('aria-label', '清除搜索');
  clearBtn.hidden = true;
  clearBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" opacity="0.16"/><path d="M9 9l6 6M15 9l-6 6"/></svg>';
  wrap.appendChild(ico);
  wrap.appendChild(input);
  wrap.appendChild(clearBtn);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-out btn-sm';
  close.id = 'watchSearchClose';
  close.textContent = '关闭';
  head.appendChild(wrap);
  head.appendChild(close);

  const list = document.createElement('div');
  list.className = 'watch-search-list';
  list.id = 'watchSearchList';
  panel.appendChild(head);
  panel.appendChild(list);

  const manage = document.getElementById('watchManage');
  card.insertBefore(panel, manage || host);

  const extra = {};
  let hydratedKey = '';

  function inList(sym) {
    const wl = deps.getWatchList();
    for (let i = 0; i < wl.length; i += 1) {
      if (wl[i] && wl[i].sym === sym) return true;
    }
    return false;
  }

  function priceOf(sym) {
    return searchRowPrice(deps.getWatchQuotes()[sym] || extra[sym]);
  }

  function mkRow(sym, name) {
    const t = priceOf(sym);
    const has = inList(sym);
    const row = document.createElement('div');
    row.className = 'watch-search-row';
    row.insertAdjacentHTML('afterbegin', brandBadgeHTML(sym, { accent: deps.symColor(sym) }));
    const a = document.createElement('span'); a.className = 'wsr-sym'; a.textContent = sym;
    const b = document.createElement('span'); b.className = 'wsr-name'; b.textContent = name || '';
    const c = document.createElement('span'); c.className = 'wsr-price'; c.textContent = t.p;
    const d = document.createElement('span'); d.className = 'wsr-chg is-' + t.cls; d.textContent = t.c;
    const e2 = document.createElement('button');
    e2.type = 'button';
    e2.className = 'btn btn-out btn-sm';
    e2.setAttribute('data-sym', sym);
    e2.textContent = has ? '已在 ✓' : '+ 加入';
    e2.addEventListener('click', function () { toggle(sym); });
    row.setAttribute('data-sym', sym);
    row.appendChild(a);
    row.appendChild(b);
    row.appendChild(c);
    row.appendChild(d);
    row.appendChild(e2);
    return row;
  }

  function hydrate() {
    const rows = list.querySelectorAll('.watch-search-row[data-sym]');
    const quotes = deps.getWatchQuotes();
    const need = [];
    for (let i = 0; i < rows.length; i += 1) {
      const s = rows[i].getAttribute('data-sym');
      if (!(quotes[s] || extra[s]) && need.indexOf(s) < 0) need.push(s);
    }
    if (!need.length) return;
    const key = need.join(',');
    if (hydratedKey === key) return;
    hydratedKey = key;
    deps.fetchWithTimeout(deps.baseUrl() + '/api/quotes?symbols=' + encodeURIComponent(key))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.quotes) { for (const k in j.quotes) extra[k] = j.quotes[k]; }
        render(input.value);
      })
      .catch(function () {});
  }

  function render(q) {
    q = String(q || '').trim().toLowerCase();
    list.textContent = '';
    if (!q) {
      const em = document.createElement('div');
      em.className = 'table-empty';
      em.textContent = '输入代码或名称开始搜索';
      list.appendChild(em);
      return;
    }
    const hits = searchSymbols(q);
    if (hits.length) {
      hits.forEach(function (it) { list.appendChild(mkRow(it[0], it[1])); });
      hydrate();
      return;
    }
    const code = q.toUpperCase();
    if (inList(code)) {
      list.appendChild(mkRow(code, '已在观察列表'));
      hydrate();
      return;
    }
    const qr = document.createElement('div');
    qr.className = 'watch-search-row';
    qr.insertAdjacentHTML('afterbegin', brandBadgeHTML(code, { accent: deps.symColor(code) }));
    const s1 = document.createElement('span'); s1.className = 'wsr-sym'; s1.textContent = code;
    const s2 = document.createElement('span'); s2.className = 'wsr-name'; s2.textContent = '未收录，点右侧按代码查询行情';
    const qb = document.createElement('button'); qb.type = 'button'; qb.className = 'btn btn-out btn-sm'; qb.textContent = '查询';
    qb.addEventListener('click', function () { query(code); });
    qr.appendChild(s1);
    qr.appendChild(s2);
    qr.appendChild(qb);
    list.appendChild(qr);
  }

  function toggle(sym) {
    try {
      const wl = deps.getWatchList();
      if (inList(sym)) {
        deps.saveWatch(removeWatch(wl, sym));
        deps.showToast(sym + ' 已移出观察列表');
      } else {
        const next = addWatch(wl, sym);
        if (next && next.length !== wl.length) {
          deps.saveWatch(next);
          deps.refreshMarket(true);
          deps.showToast(sym + ' 已加入观察列表');
        } else {
          deps.showToast(sym + ' 已在观察列表中');
        }
      }
      render(input.value);
    } catch (e) {
      logSwallowed('watchSearch:toggle', e);
    }
  }

  function query(code) {
    list.textContent = '';
    const em = document.createElement('div'); em.className = 'table-empty'; em.textContent = '查询中'; list.appendChild(em);
    deps.fetchWithTimeout(deps.baseUrl() + '/api/quotes?symbols=' + encodeURIComponent(code))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        const q = j && j.quotes ? j.quotes[code] : null;
        list.textContent = '';
        if (!q) {
          const e3 = document.createElement('div'); e3.className = 'table-empty'; e3.textContent = '没有找到 ' + code + ' 的行情（代码可能不存在）'; list.appendChild(e3);
          return;
        }
        extra[code] = q;
        list.appendChild(mkRow(code, q.name || code));
      })
      .catch(function () {
        list.textContent = '';
        const e4 = document.createElement('div'); e4.className = 'table-empty'; e4.textContent = '查询失败，请稍后再试'; list.appendChild(e4);
      });
  }

  if (btn) btn.addEventListener('click', function () {
    panel.hidden = !panel.hidden;
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    btn.classList.toggle('is-open', !panel.hidden);
    if (!panel.hidden) {
      const mm = document.getElementById('watchMenu'); if (mm) mm.hidden = true;
      const mb2 = document.getElementById('btnWatchMore'); if (mb2) mb2.setAttribute('aria-expanded', 'false');
      render(input.value);
      input.focus();
    }
  });
  close.addEventListener('click', function () { panel.hidden = true; if (btn) btn.classList.remove('is-open'); });
  const syncClear = function () { clearBtn.hidden = !String(input.value || '').length; };
  clearBtn.addEventListener('click', function () {
    input.value = '';
    syncClear();
    render('');
    input.focus();
  });
  let timer = null;
  input.addEventListener('input', function () {
    syncClear();
    clearTimeout(timer);
    timer = setTimeout(function () { render(input.value); }, 150);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const t = String(input.value || '').trim().toUpperCase();
    if (t && !inList(t)) query(t);
  });
  render('');
}
