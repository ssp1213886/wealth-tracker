// 全站输入框交互增强模块（v544）：
//   1) 桌面滚轮防误改数字（聚焦数字框滚动时自动失焦，页面正常滚、数值不乱跳）
//   2) 正数框拦截 e / E / + / - 非法字符；输入任意内容立即消除 .is-invalid 红框
//   3) 回车键流转与一键提交（交易 / 现金 / 批量定投 / 设置密码 / 手动设价）
//   4) 编辑旧值框聚焦自动全选；桌面日期框整格点击直接弹出日历选择器
//   5) 密码框自动挂载明文/密文显隐眼睛按钮（含动态生成的重置密码框）
//   6) 批量定投一键「填入现价 / 按本月计划估算」+ 现金入金快捷金额胶囊

import { CORE_SYMBOLS } from './portfolio-config.js';
import { logSwallowed } from './util.js';

const EYE_OPEN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2.5 2.5 0 0 0 3.4 3.4"/><path d="M9.9 5.2A10.7 10.7 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a18.2 18.2 0 0 1-3.4 4.2"/><path d="M6.4 6.4A18.2 18.2 0 0 0 2 12s3.5 6.5 10 6.5c1.5 0 2.9-.3 4.1-.9"/></svg>';

const AUTO_SELECT_IDS = new Set([
  'monthlyDCAInput',
  'roadmapAgeInput',
  'targetGoalInput',
  'ceAmount',
  'exitPortfolio',
]);

const ENTER_NEXT_MAP = {
  tfPrice: 'tfShares',
  hmManualSym: 'hmManualPrice',
  accountCurPass: 'accountNewPassSelf',
  accountNewUser: 'accountNewPass',
  dcaSharesQQQM: 'dcaPriceQQQM',
  dcaPriceQQQM: 'dcaSharesVGT',
  dcaSharesVGT: 'dcaPriceVGT',
  dcaPriceVGT: 'dcaSharesSMH',
  dcaSharesSMH: 'dcaPriceSMH',
};

const ENTER_SUBMIT_MAP = {
  tfShares: 'btnAddTrade',
  hmCashAmt: 'hmDeposit',
  hmCorrectAmt: 'hmCorrect',
  divAmt: 'hmDividend',
  ceAmount: 'btnSaveCashEdit',
  hmManualPrice: 'hmManualSet',
  accountNewPassSelf: 'accountPassBtn',
  accountNewPass: 'accountCreateBtn',
  dcaPriceSMH: 'btnSaveDcaBatch',
};

function enhancePasswordInput(input) {
  if (!input || input.dataset.eyeBound === '1') return;
  input.dataset.eyeBound = '1';
  let wrap = input.parentElement;
  if (!wrap || !wrap.classList.contains('input-affix')) {
    wrap = document.createElement('div');
    wrap.className = 'input-affix has-action';
    if (input.parentNode) {
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
    }
  } else {
    wrap.classList.add('has-action');
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'input-inline-btn';
  btn.setAttribute('aria-label', '显示密码');
  btn.setAttribute('aria-pressed', 'false');
  btn.innerHTML = EYE_OPEN_SVG;
  btn.addEventListener('click', function () {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    btn.setAttribute('aria-label', reveal ? '隐藏密码' : '显示密码');
    btn.setAttribute('aria-pressed', reveal ? 'true' : 'false');
    btn.innerHTML = reveal ? EYE_OFF_SVG : EYE_OPEN_SVG;
    try { input.focus({ preventScroll: true }); } catch (e) { logSwallowed('pwdEye:focus', e); }
  });
  wrap.appendChild(btn);
}

function scanPasswordInputs(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('input[type="password"]').forEach(enhancePasswordInput);
}

export function syncInlineInputWidths(root) {
  if (typeof document === 'undefined') return;
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('.input-affix.is-inline-right > input').forEach(function (el) {
    const raw = String(el.value || el.placeholder || '');
    const chars = Math.max(2.1, raw.length + 0.15);
    el.style.width = chars.toFixed(2) + 'ch';
  });
}

export function initInputsUI(deps) {
  const d = deps || {};

  // 1) 桌面滚轮防误改数字：聚焦在 number 输入框上滚动时先失焦，页面照常滚、数字不会意外跳变
  document.addEventListener('wheel', function () {
    const ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT' && ae.type === 'number') {
      ae.blur();
    }
  }, { passive: true });

  // 2) 正数框拦截 e / E / + / -，并统一回车流转/提交
  document.addEventListener('keydown', function (e) {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT') return;

    if (el.type === 'number' && el.getAttribute('min') === '0' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'e' || e.key === 'E' || e.key === '+' || e.key === '-') {
        e.preventDefault();
        return;
      }
    }

    if (e.key === 'Enter' && !e.isComposing) {
      const id = el.id || '';
      if (ENTER_NEXT_MAP[id]) {
        const next = document.getElementById(ENTER_NEXT_MAP[id]);
        if (next) {
          e.preventDefault();
          next.focus();
          if (typeof next.select === 'function') {
            try { next.select(); } catch (err) { logSwallowed('enterNext:select', err); }
          }
          return;
        }
      }
      if (ENTER_SUBMIT_MAP[id]) {
        const btn = document.getElementById(ENTER_SUBMIT_MAP[id]);
        if (btn && !btn.disabled) {
          e.preventDefault();
          btn.click();
          return;
        }
      }
    }
  });

  // 3) 输入或变更时立即清除错误红框
  const clearInvalid = function (e) {
    const el = e.target;
    if (el && el.classList && el.classList.contains('is-invalid')) {
      el.classList.remove('is-invalid');
    }
    if (el && el.parentElement && el.parentElement.classList && el.parentElement.classList.contains('is-inline-right')) {
      syncInlineInputWidths(el.parentElement);
    }
  };
  document.addEventListener('input', clearInvalid);
  document.addEventListener('change', clearInvalid);

  // 4) 编辑旧值/参数框聚焦时自动全选
  document.addEventListener('focusin', function (e) {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || !AUTO_SELECT_IDS.has(el.id)) return;
    setTimeout(function () {
      try {
        if (document.activeElement === el && typeof el.select === 'function') el.select();
      } catch (err) {
        logSwallowed('autoSelect', err);
      }
    }, 0);
  });

  // 5) 桌面端日期框点击任意区域直接唤起日历面板
  document.addEventListener('click', function (e) {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT' || el.type !== 'date') return;
    try {
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches && typeof el.showPicker === 'function') {
        el.showPicker();
      }
    } catch (err) {
      logSwallowed('datePicker', err);
    }
  });

  // 6) 密码显隐眼睛（初始扫描 + 监听账号列表动态生成的重置密码框）
  scanPasswordInputs(document);
  const accList = document.getElementById('accountListBox');
  if (accList) {
    try {
      new MutationObserver(function () { scanPasswordInputs(accList); }).observe(accList, { childList: true, subtree: true });
    } catch (err) {
      logSwallowed('pwdObserver', err);
    }
  }

  // 7) 批量定投快捷填入：「填入现价」与「按本月计划估算」
  const btnFillPrices = document.getElementById('btnDcaFillPrices');
  if (btnFillPrices) {
    btnFillPrices.addEventListener('click', function () {
      const prices = d.getLivePrices ? d.getLivePrices() : {};
      let filled = 0;
      CORE_SYMBOLS.forEach(function (sym) {
        const ref = Number(prices[sym]) || 0;
        const inp = document.getElementById('dcaPrice' + sym);
        if (inp && ref > 0) {
          inp.value = ref.toFixed(2);
          filled += 1;
        }
      });
      if (d.updateDcaBatchPreview) d.updateDcaBatchPreview();
      if (d.haptic) d.haptic('light');
      if (d.showToast) d.showToast(filled ? '已填入当前现价' : '暂未获取到实时现价', filled ? 'ok' : 'err');
    });
  }

  const btnFillPlan = document.getElementById('btnDcaFillPlan');
  if (btnFillPlan) {
    btnFillPlan.addEventListener('click', function () {
      const prices = d.getLivePrices ? d.getLivePrices() : {};
      const targets = d.legTargets ? d.legTargets() : {};
      const plan = d.getEffectiveDCA ? Number(d.getEffectiveDCA()) || 0 : 0;
      if (!(plan > 0)) {
        if (d.showToast) d.showToast('请先在设置中配置每月定投金额', 'err');
        return;
      }
      let filled = 0;
      CORE_SYMBOLS.forEach(function (sym) {
        const priceEl = document.getElementById('dcaPrice' + sym);
        const sharesEl = document.getElementById('dcaShares' + sym);
        const ref = Number(prices[sym]) || 0;
        let useP = parseFloat(priceEl && priceEl.value) || ref;
        if (priceEl && !(parseFloat(priceEl.value) > 0) && ref > 0) {
          priceEl.value = ref.toFixed(2);
          useP = ref;
        }
        const legAmt = plan * (Number(targets[sym]) || 0);
        if (sharesEl && useP > 0 && legAmt > 0) {
          sharesEl.value = (legAmt / useP).toFixed(2);
          filled += 1;
        }
      });
      if (d.updateDcaBatchPreview) d.updateDcaBatchPreview();
      if (d.haptic) d.haptic('light');
      if (d.showToast) d.showToast(filled ? '已按本月计划估算股数，可按实际成交微调' : '暂未获取到实时现价', filled ? 'ok' : 'err');
    });
  }

  // 8) 现金入金快捷金额胶囊
  function renderCashQuickPills() {
    const host = document.getElementById('cashQuickPills');
    if (!host) return;
    const dca = d.getEffectiveDCA ? Math.round(Number(d.getEffectiveDCA()) || 0) : 0;
    const presets = [];
    const seen = new Set();
    if (dca > 0) {
      presets.push({ amount: dca, label: '本月定投 $' + dca.toLocaleString('en-US'), primary: true });
      seen.add(dca);
    }
    [1000, 2000, 5000].forEach(function (amt) {
      if (!seen.has(amt) && presets.length < 3) {
        presets.push({ amount: amt, label: '$' + amt.toLocaleString('en-US'), primary: false });
        seen.add(amt);
      }
    });
    host.innerHTML = presets.map(function (p) {
      return '<button type="button" class="cash-quick-pill' + (p.primary ? ' is-primary' : '') + '" data-cash-preset="' + p.amount + '">' + p.label + '</button>';
    }).join('');
  }

  const pillsHost = document.getElementById('cashQuickPills');
  if (pillsHost) {
    pillsHost.addEventListener('click', function (e) {
      const btn = e.target && e.target.closest ? e.target.closest('[data-cash-preset]') : null;
      if (!btn) return;
      const amt = Number(btn.getAttribute('data-cash-preset')) || 0;
      const inp = document.getElementById('hmCashAmt');
      if (inp && amt > 0) {
        inp.value = String(amt);
        inp.classList.remove('is-invalid');
        inp.focus();
        if (d.haptic) d.haptic('light');
      }
    });
  }

  renderCashQuickPills();
  syncInlineInputWidths(document);

  // 9) 手动行情标的快捷胶囊联动
  const manualChips = document.querySelector('.set-manual-chips');
  const manualSymInput = document.getElementById('hmManualSym');
  const syncManualChips = function () {
    if (!manualChips || !manualSymInput) return;
    const cur = String(manualSymInput.value || '').trim().toUpperCase();
    manualChips.querySelectorAll('[data-manual-sym]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.manualSym === cur);
    });
  };
  if (manualChips && manualSymInput) {
    manualChips.addEventListener('click', function (e) {
      const chip = e.target && e.target.closest ? e.target.closest('[data-manual-sym]') : null;
      if (!chip) return;
      manualSymInput.value = chip.dataset.manualSym || '';
      manualSymInput.classList.remove('is-invalid');
      syncManualChips();
      const priceEl = document.getElementById('hmManualPrice');
      if (priceEl) priceEl.focus();
      if (d.haptic) d.haptic('light');
    });
    manualSymInput.addEventListener('input', syncManualChips);
    manualSymInput.addEventListener('change', syncManualChips);
    syncManualChips();
  }

  return { refreshCashQuickPills: renderCashQuickPills };
}
