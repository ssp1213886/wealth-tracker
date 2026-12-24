// 策略工具视图层（收入渐进加码 / 退出策略 / 提款模拟的就地编辑与持久化）。
// v537 从 src/app/index.js 抽离，纯逻辑留在 plan.js。

import { WD_FIELDS, readPlan as readPlanOf, setPlanText } from './plan.js';
import { escapeHtml } from './render.js';
import { logSwallowed } from './util.js';

export function initStrategyToolsUI(deps) {
  const listIncome = document.getElementById('planIncomeList');
  const listExit = document.getElementById('planExitList');
  if (!listIncome && !listExit) return;

  const esc = escapeHtml;
  const readPlan = function () { return readPlanOf(deps.getState()); };
  const writePlan = function (d) {
    const st = deps.getState();
    st.plan = { income: d.income, exit: d.exit, wd: d.wd };
    deps.saveState();
  };

  const applyWd = function (wd) {
    WD_FIELDS.forEach(function (f) {
      const el = document.getElementById(f[0]);
      if (!el) return;
      const v = wd[f[1]];
      if (!isFinite(v)) return;
      el.value = v;
      const lab = document.getElementById('v' + f[0].slice(1));
      if (lab) lab.textContent = f[0].indexOf('Portfolio') >= 0 ? deps.fmt$(parseInt(el.value, 10)) : (parseFloat(el.value).toFixed(1) + '%');
    });
    try { deps.updateWithdrawal(); } catch (e) { logSwallowed('strategyTools:wd', e); }
  };

  const renderAll = function () {
    const d = readPlan();
    if (listIncome) {
      listIncome.innerHTML = d.income.map(function (r, i) {
        const hasMax = String(r[2] == null ? '' : r[2]).trim() !== '';
        return '<div class="plan-row">'
          + '<span class="plan-age" id="planAge' + (i + 1) + '"></span>'
          + '<span class="plan-edit" contenteditable="true" role="textbox" aria-label="档位名称" data-plan="income" data-i="' + i + '" data-k="0">' + esc(r[0]) + '</span>'
          + '<span class="plan-amt">'
          + '<span class="plan-edit is-num" contenteditable="true" role="textbox" aria-label="金额下限" data-plan="income" data-i="' + i + '" data-k="1">' + esc(r[1]) + '</span>'
          + (hasMax
            ? ('<i>–</i><span class="plan-edit is-num" contenteditable="true" role="textbox" aria-label="金额上限" data-plan="income" data-i="' + i + '" data-k="2">' + esc(r[2]) + '</span>')
            : '')
          + '</span></div>';
      }).join('');
    }
    if (listExit) {
      listExit.innerHTML = d.exit.map(function (v, i) {
        return '<div class="plan-row is-exit">'
          + '<span class="plan-age" id="planExit' + (i + 1) + '"></span>'
          + '<span class="plan-edit" contenteditable="true" role="textbox" aria-label="阶段动作" data-plan="exit" data-i="' + i + '" data-k="0">' + esc(v) + '</span>'
          + '</div>';
      }).join('');
    }
    try { deps.updatePlanAges(); } catch (e) { logSwallowed('strategyTools:ages', e); }
    applyWd(d.wd);
  };

  document.addEventListener('focusout', function (e) {
    const el = e.target;
    if (!el || !el.classList || !el.classList.contains('plan-edit')) return;
    const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    const d = readPlan();
    const kind = el.getAttribute('data-plan');
    const i = Number(el.getAttribute('data-i'));
    const k = Number(el.getAttribute('data-k'));
    const next = setPlanText(d, kind, i, k, txt);
    if (!next) return;
    el.textContent = txt;
    writePlan(next);
  });

  document.addEventListener('keydown', function (e) {
    const el = e.target;
    if (!el || !el.classList || !el.classList.contains('plan-edit')) return;
    if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
  });

  WD_FIELDS.forEach(function (f) {
    const el = document.getElementById(f[0]);
    if (!el) return;
    el.addEventListener('change', function () {
      const d = readPlan();
      d.wd[f[1]] = f[0].indexOf('Portfolio') >= 0 ? parseInt(el.value, 10) : parseFloat(el.value);
      writePlan(d);
    });
  });

  const rst = document.getElementById('planReset');
  if (rst) rst.addEventListener('click', function (e) {
    e.stopPropagation();
    const st = deps.getState();
    try { delete st.plan; } catch { st.plan = null; }
    deps.saveState();
    renderAll();
    try { deps.showToast('已恢复出厂默认'); } catch (err) { logSwallowed('strategyTools:reset', err); }
  });

  const gh = document.querySelector('#strategyTools>.collapsible-header');
  if (gh) gh.addEventListener('click', function () { setTimeout(renderAll, 0); });

  renderAll();
  const lateSync = function () { try { renderAll(); } catch (e) { logSwallowed('strategyTools:lateSync', e); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lateSync);
  window.addEventListener('load', lateSync);
  setTimeout(lateSync, 700);
}
