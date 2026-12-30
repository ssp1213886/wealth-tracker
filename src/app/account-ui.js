// 账号管理、密码修改、登录/同步活动记录、本机残留清理的独立视图模块。
// v537 从 src/app/index.js 抽离，所有依赖经 initAccountUI(deps) 注入。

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

function downloadJson(name, obj) {
  try {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  } catch (e) {
    logSwallowed('downloadJson', e);
  }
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
    const list = document.getElementById('accountListBox');
    const qmAcc = document.getElementById('qmMetaAccount');
    const qmUsers = document.getElementById('qmMetaUsers');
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
    const usersRow = document.getElementById('menuUsersRow');
    if (usersRow) usersRow.hidden = !isOwner;
    const adminRow = document.getElementById('menuAdminRow');
    if (adminRow) adminRow.hidden = !isOwner;
    const accounts = (info && info.accounts) || [];
    if (qmUsers) qmUsers.textContent = isOwner && accounts.length ? (accounts.length + ' 人') : '';
    if (!list || !isOwner) return;
    list.innerHTML = accounts.map(function (a) {
      const self = Number(a.id) === Number(me.id);
      return '<div class="acc-row' + (a.disabled ? ' is-off' : '') + '" data-acc-id="' + a.id + '">'
        + '<div class="acc-info">'
        + '<span class="acc-name">' + accEsc(a.username) + (self ? '<em>我</em>' : '') + (a.disabled ? '<em class="is-warn">已禁用</em>' : '') + '</span>'
        + '<span class="acc-meta">' + a.keys + ' 项数据<span class="ui-sep" aria-hidden="true"></span>最近登录 ' + fmtAccTime(a.lastSeenAt) + '</span>'
        + '</div>'
        + '<span class="acc-actions" data-acc-actions="' + a.id + '">'
        + '<button type="button" data-acc-act="reset">重置密码</button>'
        + (self ? '' : '<button type="button" data-acc-act="toggle">' + (a.disabled ? '启用' : '禁用') + '</button><button type="button" class="danger" data-acc-act="delete">删除</button>')
        + '</span></div>';
    }).join('');
  }

  function loadAccounts() {
    accountRequest('GET').then(function (res) {
      if (res.status === 200 && res.body && res.body.ok) renderAccountPanel(res.body);
      else if (res.status === 401) location.replace('/login');
    }).catch(function () {});
  }

  function setAccStatus(text, id) {
    const el = document.getElementById(id || 'accountStatus');
    if (el) el.textContent = text || '';
  }

  function activityText(ev, whoHtml) {
    const kindKey = ev.kind === 'login' ? 'login' : (ev.kind === 'sync' ? 'sync' : 'admin');
    const kind = kindKey === 'login' ? '登录' : (kindKey === 'sync' ? '同步' : '管理');
    const detail = ev.detail || '';
    return '<div class="acc-ev"><span class="acc-ev-main"><span class="acc-ev-kind is-' + kindKey + '">' + kind + '</span>'
      + (whoHtml || '')
      + '<span class="acc-ev-text">' + fmtSepHtml(detail) + '</span></span>'
      + '<span class="acc-ev-time">' + fmtAccTime(ev.ts) + '</span></div>';
  }

  function loadActivity() {
    const box = document.getElementById('accountActivity');
    if (!box) return;
    fetchWithTimeout('/api/activity?limit=30').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.ok) { box.innerHTML = '<div class="acc-ev-empty">暂时读不到活动记录</div>'; return; }
      if (!j.events.length) { box.innerHTML = '<div class="acc-ev-empty">还没有记录</div>'; return; }
      const distinctUsers = new Set(j.events.map(function (ev) { return ev.username; }).filter(Boolean));
      const showWho = j.scope === 'all' && distinctUsers.size > 1;
      const scope = showWho ? '（全部账号）' : '';
      box.innerHTML = j.events.map(function (ev) {
        const who = showWho ? '<span class="acc-ev-who">' + accEsc(ev.username) + '</span>' : '';
        return activityText(ev, who);
      }).join('') + '<div class="acc-ev-note">最近 ' + j.events.length + ' 条记录' + scope + '</div>';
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

  const createBtn = document.getElementById('accountCreateBtn');
  if (createBtn) createBtn.addEventListener('click', function () {
    const u = String((document.getElementById('accountNewUser') || {}).value || '').trim().toLowerCase();
    const p = String((document.getElementById('accountNewPass') || {}).value || '');
    if (!/^[a-z][a-z0-9._-]{2,31}$/.test(u)) { setAccStatus('用户名要英文小写字母开头，3-32 位，可含数字 . _ -'); return; }
    if (p.length < 6) { setAccStatus('密码至少 6 位'); return; }
    createBtn.disabled = true; setAccStatus('正在创建…');
    accountRequest('POST', { username: u, password: p }).then(function (res) {
      createBtn.disabled = false;
      if (res.status === 200 && res.body && res.body.ok) {
        setAccStatus('已创建 ' + u + ' —— 用它登录即可，数据完全独立');
        const pw = document.getElementById('accountNewPass'); if (pw) pw.value = '';
        const nu = document.getElementById('accountNewUser'); if (nu) nu.value = '';
        loadAccounts();
      } else {
        const map = { 'username taken': '这个用户名已被占用', 'invalid username': '用户名格式不对', 'password too short': '密码至少 6 位', forbidden: '只有主账号能加人' };
        const code = (res.body && res.body.error) || res.status;
        setAccStatus(map[code] || ('创建失败：' + code));
      }
    }, function () { createBtn.disabled = false; setAccStatus('网络错误，请重试'); });
  });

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

  const listBox = document.getElementById('accountListBox');
  if (listBox) listBox.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('[data-acc-act]') : null;
    if (!btn) return;
    const row = btn.closest('[data-acc-id]');
    if (!row) return;
    const id = row.getAttribute('data-acc-id');
    const act = btn.getAttribute('data-acc-act');
    const actions = row.querySelector('[data-acc-actions]');
    if (act === 'reset') {
      row.classList.add('is-editing');
      actions.innerHTML = '<input type="password" class="acc-inline" placeholder="新密码（至少 6 位）"><button type="button" class="is-pri" data-acc-act="reset-ok">确定</button><button type="button" data-acc-act="cancel">取消</button>';
      return;
    }
    if (act === 'cancel') { loadAccounts(); return; }
    if (act === 'reset-ok') {
      const val = String((row.querySelector('.acc-inline') || {}).value || '');
      if (val.length < 6) { setAccStatus('密码至少 6 位'); return; }
      setAccStatus('正在重置…');
      accountRequest('PATCH', { password: val }, '/api/accounts/' + id).then(function (res) {
        if (res.status === 200 && res.body && res.body.ok) { setAccStatus('已重置该账号的密码，旧设备上的登录已失效'); loadAccounts(); }
        else setAccStatus('重置失败：' + ((res.body && res.body.error) || res.status));
      }, function () { setAccStatus('网络错误'); });
      return;
    }
    if (act === 'toggle') {
      const turnOff = btn.textContent === '禁用';
      accountRequest('PATCH', { disabled: turnOff }, '/api/accounts/' + id).then(function (res) {
        if (res.status === 200 && res.body && res.body.ok) { setAccStatus(turnOff ? '已禁用（数据保留）' : '已启用'); loadAccounts(); }
        else setAccStatus('操作失败：' + ((res.body && res.body.error) || res.status));
      }, function () { setAccStatus('网络错误'); });
      return;
    }
    if (act === 'delete') {
      const name = (row.querySelector('.acc-name') || {}).textContent || '';
      showApproval({
        title: '删除账号 ' + name.trim(),
        message: '该账号的全部云端数据会被删除（删除前会自动导出一份 JSON 文件给你）。此操作不可撤销。',
        confirmText: '导出并删除',
        onConfirm: function () {
          setAccStatus('正在删除…');
          accountRequest('DELETE', null, '/api/accounts/' + id).then(function (res) {
            if (res.status === 200 && res.body && res.body.ok) {
              if (res.body.exported) downloadJson('account-' + res.body.exported.username + '-' + Date.now() + '.json', res.body.exported);
              setAccStatus('已删除，数据已导出到下载目录');
              loadAccounts();
            } else setAccStatus('删除失败：' + ((res.body && res.body.error) || res.status));
          }, function () { setAccStatus('网络错误'); });
        },
      });
    }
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
