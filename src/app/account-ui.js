// 个人账号信息、修改自己密码、个人活动记录与本机残留清理模块。
// v562：管理员专属的「管理用户」（新增/重置密码/强制下线/启停/删号）已整体迁移至独立管理后台 /admin。

import { escapeHtml } from './render.js';
import { storageNamespace } from './store.js';
import { logSwallowed } from './util.js';

function fmtAccTime(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function accEsc(text) {
  return escapeHtml(String(text == null ? '' : text));
}

export function initAccountUI(deps) {
  const fetchWithTimeout = deps.fetchWithTimeout;
  const fmtSepHtml = deps.fmtSepHtml;
  const showApproval = deps.showApproval;
  const logoutNow = deps.logoutNow;

  function accountRequest(method, body, path) {
    return fetchWithTimeout(path || '/api/accounts', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
    });
  }

  function renderAccountPanel(info) {
    const cur = document.getElementById('accountCurrent');
    const qmAcc = document.getElementById('qmMetaAccount');
    const qmAdmin = document.getElementById('qmMetaAdmin');
    const me = info && info.me;
    const isOwner = !!(me && me.role === 'owner');
    if (cur) {
      if (me && me.username) {
        const initial = accEsc(String(me.username).slice(0, 1).toUpperCase());
        const roleLabel = isOwner ? '主账号' : '成员账号';
        cur.innerHTML = '<span class="acc-avatar" aria-hidden="true">' + initial + '</span>'
          + '<div class="acc-profile-body">'
          + '<div class="acc-profile-title"><strong>' + accEsc(me.username) + '</strong><em class="acc-role-badge' + (isOwner ? '' : ' is-member') + '">' + roleLabel + '</em></div>'
          + '<span class="acc-profile-sub">独立云端账本<span class="ui-sep" aria-hidden="true"></span>已登录</span>'
          + '</div>';
      } else {
        cur.textContent = '未取到账号信息';
      }
    }
    if (qmAcc) qmAcc.textContent = (me && me.username) ? String(me.username) : '';
    const adminRow = document.getElementById('menuAdminRow');
    if (adminRow) adminRow.hidden = !isOwner;
    const accounts = (info && info.accounts) || [];
    if (qmAdmin) qmAdmin.textContent = isOwner && accounts.length ? (accounts.length + ' 人') : '';
  }

  function loadAccounts() {
    accountRequest('GET').then(function (res) {
      if (res.status === 200 && res.body && res.body.ok) renderAccountPanel(res.body);
      else if (res.status === 401) location.replace('/login');
    }).catch(function () {});
  }

  function setAccStatus(text, id) {
    const el = document.getElementById(id || 'accountPassStatus');
    if (el) el.textContent = text || '';
  }

  function activityText(ev) {
    const kindKey = ev.kind === 'login' ? 'login' : (ev.kind === 'sync' ? 'sync' : 'admin');
    const kind = kindKey === 'login' ? '登录' : (kindKey === 'sync' ? '同步' : '管理');
    const detail = ev.detail || '';
    return '<div class="acc-ev"><span class="acc-ev-main"><span class="acc-ev-kind is-' + kindKey + '">' + kind + '</span>'
      + '<span class="acc-ev-text">' + fmtSepHtml(detail) + '</span></span>'
      + '<span class="acc-ev-time">' + fmtAccTime(ev.ts) + '</span></div>';
  }

  function loadActivity() {
    const box = document.getElementById('accountActivity');
    if (!box) return;
    fetchWithTimeout('/api/activity?limit=30&scope=self').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.ok) { box.innerHTML = '<div class="acc-ev-empty">暂时读不到活动记录</div>'; return; }
      if (!j.events.length) { box.innerHTML = '<div class="acc-ev-empty">还没有记录</div>'; return; }
      box.innerHTML = j.events.map(activityText).join('')
        + '<div class="acc-ev-note">最近 ' + j.events.length + ' 条本人记录</div>';
    }).catch(function () { box.innerHTML = '<div class="acc-ev-empty">暂时读不到活动记录</div>'; });
  }

  function otherLocalNamespaces() {
    const mine = storageNamespace();
    const found = {};
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        const m = key && key.match(/^(u\d+):/);
        if (!m || m[1] + ':' === mine) continue;
        const ns = m[1];
        found[ns] = (found[ns] || 0) + 1;
      }
    } catch (e) {
      logSwallowed('otherLocalNamespaces', e);
    }
    return found;
  }

  function scanLocalLeftovers() {
    const info = document.getElementById('localInfo');
    const btn = document.getElementById('accountCleanLocal');
    const cleanRow = document.getElementById('accountCleanRow');
    const found = otherLocalNamespaces();
    const names = Object.keys(found);
    let total = 0;
    names.forEach(function (ns) { total += found[ns]; });
    if (info) info.textContent = names.length ? (names.length + ' 个账号 · ' + total + ' 项') : '无残留';
    if (btn) btn.disabled = !names.length;
    if (cleanRow) cleanRow.hidden = !names.length;
  }

  function cleanOtherLocalData() {
    const found = otherLocalNamespaces();
    const names = Object.keys(found);
    if (!names.length) { setAccStatus('没有需要清理的数据', 'localStatus'); return; }
    let total = 0;
    names.forEach(function (ns) { total += found[ns]; });
    showApproval({
      title: '清理本机其它账号的数据',
      message: '会删掉本机上 ' + names.length + ' 个其它账号的本地缓存（共 ' + total + ' 项）。云端数据不受影响，那些账号下次在自己设备上登录会自动重新拉取。',
      confirmText: '清理',
      onConfirm: function () {
        let removed = 0;
        try {
          for (let i = localStorage.length - 1; i >= 0; i -= 1) {
            const key = localStorage.key(i);
            const m = key && key.match(/^(u\d+):/);
            if (m && m[1] + ':' !== storageNamespace()) { localStorage.removeItem(key); removed += 1; }
          }
        } catch (e) {
          logSwallowed('cleanOtherLocalData', e);
        }
        setAccStatus('已清理 ' + removed + ' 项', 'localStatus');
        scanLocalLeftovers();
      },
    });
  }

  const passBtn = document.getElementById('accountPassBtn');
  if (passBtn) passBtn.addEventListener('click', function () {
    const cur = String((document.getElementById('accountCurPass') || {}).value || '');
    const next = String((document.getElementById('accountNewPassSelf') || {}).value || '');
    if (!cur) { setAccStatus('请输入当前密码', 'accountPassStatus'); return; }
    if (next.length < 6) { setAccStatus('新密码至少 6 位', 'accountPassStatus'); return; }
    passBtn.disabled = true; setAccStatus('正在保存…', 'accountPassStatus');
    accountRequest('POST', { current: cur, next: next }, '/api/me/password').then(function (res) {
      passBtn.disabled = false;
      if (res.status === 200 && res.body && res.body.ok) {
        setAccStatus('密码已更新（其它设备上的旧登录已失效）', 'accountPassStatus');
        const a = document.getElementById('accountCurPass'); if (a) a.value = '';
        const b = document.getElementById('accountNewPassSelf'); if (b) b.value = '';
      } else {
        setAccStatus((res.body && res.body.error) === 'wrong password' ? '当前密码不对' : '改密码失败：' + ((res.body && res.body.error) || res.status), 'accountPassStatus');
      }
    }, function () { passBtn.disabled = false; setAccStatus('网络错误，请重试', 'accountPassStatus'); });
  });

  const out = document.getElementById('accountLogoutBtn');
  if (out) out.addEventListener('click', logoutNow);
  const cleanBtn = document.getElementById('accountCleanLocal');
  if (cleanBtn) cleanBtn.addEventListener('click', cleanOtherLocalData);
  const entry = document.getElementById('sbSettingsEntry');
  if (entry) entry.addEventListener('click', function () {
    setTimeout(function () { loadAccounts(); loadActivity(); scanLocalLeftovers(); }, 80);
  });

  loadAccounts();
  loadActivity();
  scanLocalLeftovers();
}
