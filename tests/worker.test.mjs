import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import worker from '../src/worker.js';
import { createFakeDb } from './helpers/fake-d1.mjs';

const env = (db) => ({
  AUTH_TOKEN: 'secret',
  DB: db,
  ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
});
const request = (path, options = {}) => new Request('https://example.com' + path, options);
const loginBody = (username, password) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
/** 用主密码登录（空库时会自动建主账号），返回可用于后续请求的 Cookie 头。 */
async function loginCookie(testEnv, username = 'admin', password = 'secret') {
  const res = await worker.fetch(request('/api/login', loginBody(username, password)), testEnv);
  const setCookie = res.headers.get('Set-Cookie') || '';
  return setCookie ? setCookie.split(';')[0] : '';
}

test('rejects sync without auth token', async () => {
  const response = await worker.fetch(request('/api/sync'), env(createFakeDb()));
  assert.equal(response.status, 401);
});

// v321：所有响应补安全头；HTML 另加 CSP（防点击劫持 —— 应用里有"长按 3 秒清除全部数据"）
test('安全响应头：通用三项人人有，CSP 只给 HTML', async () => {
  const html = await worker.fetch(request('/'), env(createFakeDb()));   // 未登录 → 登录页（HTML）
  assert.equal(html.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(html.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(html.headers.get('Referrer-Policy'), 'no-referrer');
  const csp = html.headers.get('Content-Security-Policy') || '';
  assert.match(csp, /frame-ancestors 'none'/, '必须禁止被嵌套（点击劫持）');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self' https:\/\/qt\.gtimg\.cn/, '浏览器端腾讯行情回退要放行');
  assert.match(csp, /object-src 'none'/);

  const api = await worker.fetch(request('/api/sync'), env(createFakeDb()));   // 401 JSON
  assert.equal(api.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(api.headers.get('Content-Security-Policy'), null, 'JSON 接口不需要 CSP');
});

test('returns CORS preflight headers', async () => {
  const response = await worker.fetch(request('/api/sync', { method: 'OPTIONS' }), env(createFakeDb()));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(response.headers.get('Access-Control-Max-Age'), '86400');
});

test('rejects unsupported price symbols and methods', async () => {
  const testEnv = env(createFakeDb());
  // /api/* 现在都要登录，这两个用例考的是参数校验，所以要带上凭证
  const cookie = await loginCookie(testEnv);
  assert.ok(cookie, '登录应拿到会话 cookie');
  const auth = { Cookie: cookie };
  assert.equal((await worker.fetch(request('/api/price?symbol=BAD', { headers: auth }), testEnv)).status, 400);
  assert.equal((await worker.fetch(request('/api/price?symbol=VGT', { method: 'POST', headers: auth }), testEnv)).status, 405);
});

/* ===== 登录门禁 ===== */

const shellEnv = (db) => ({
  AUTH_TOKEN: 'secret',
  DB: db,
  ASSETS: { fetch: async () => new Response('<!doctype html><html><body>APP SHELL</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }) },
});
const nav = (path, cookie) => new Request('https://example.com' + path, {
  headers: {
    Accept: 'text/html,application/xhtml+xml',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Dest': 'document',
    ...(cookie ? { Cookie: cookie } : {}),
  },
});
const login = (password) => request('/api/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password }),
});

test('登录门禁：未登录的导航只给登录页，绝不吐 App 壳子', async () => {
  const res = await worker.fetch(nav('/'), env(createFakeDb()));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /id="loginForm"/);
  assert.doesNotMatch(html, /APP SHELL/);
  assert.equal(res.headers.get('Cache-Control'), 'no-store, max-age=0');
});

test('登录门禁：/login 自己有路由（少了它会掉到资源查找变成 404）', async () => {
  const res = await worker.fetch(request('/login'), env(createFakeDb()));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Content-Type') || '', /text\/html/);
  assert.match(await res.text(), /id="loginForm"/);
});

test('登录门禁：找不到的页面给人看 HTML，不要吐裸 JSON', async () => {
  const res = await worker.fetch(request('/definitely-not-here'), env(createFakeDb()));
  assert.equal(res.status, 404);
  assert.match(res.headers.get('Content-Type') || '', /text\/html/);
  assert.doesNotMatch(await res.text(), /^\{"error"/);
  // /api/* 仍然回 JSON（注意：未登录时会被门禁挡成 401，所以要带上会话才测得到 404）
  const apiEnv = shellEnv(createFakeDb());
  const cookie = await loginCookie(apiEnv);
  const api = await worker.fetch(request('/api/definitely-not-here', { headers: { Cookie: cookie } }), apiEnv);
  assert.equal(api.status, 404);
  assert.match(api.headers.get('Content-Type') || '', /application\/json/);
  assert.match(api.headers.get('Cache-Control') || '', /no-store/);
});

test('登录门禁：/api/* 未登录返回 401 JSON（不是登录页）', async () => {
  const res = await worker.fetch(request('/api/quotes?symbols=VGT'), env(createFakeDb()));
  assert.equal(res.status, 401);
  assert.match(res.headers.get('Content-Type') || '', /application\/json/);
});

test('登录门禁：密码错 → 401；密码对 → 下发会话 cookie，带着它才能拿到壳子（且带壳子标记）', async () => {
  const testEnv = shellEnv(createFakeDb());
  assert.equal((await worker.fetch(login('wrong'), testEnv)).status, 401);

  const good = await worker.fetch(login('secret'), testEnv);
  assert.equal(good.status, 200);
  assert.equal((await good.clone().json()).username, 'admin', '首次登录会用它当主账号用户名');
  const setCookie = good.headers.get('Set-Cookie') || '';
  assert.match(setCookie, /wt_session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);

  const shell = await worker.fetch(nav('/', setCookie.split(';')[0]), testEnv);
  assert.equal(shell.status, 200);
  assert.match(await shell.text(), /APP SHELL/);
  assert.equal(shell.headers.get('X-WT-Shell'), '1');
});

test('登录门禁：伪造 cookie 不放行；登出接口清空 cookie', async () => {
  const testEnv = shellEnv(createFakeDb());
  const forged = await worker.fetch(nav('/', 'wt_session=1:9999999999999.bad'), testEnv);
  assert.match(await forged.text(), /id="loginForm"/);

  const out = await worker.fetch(request('/api/logout', { method: 'POST' }), testEnv);
  assert.equal(out.status, 200);
  assert.match(out.headers.get('Set-Cookie') || '', /Max-Age=0/);
});

test('登录门禁：服务器没配 AUTH_TOKEN 时不拦人（避免把自己锁在门外）', async () => {
  const bare = { DB: createFakeDb(), ASSETS: shellEnv(createFakeDb()).ASSETS };
  const res = await worker.fetch(nav('/'), bare);
  assert.match(await res.text(), /APP SHELL/);
});

test('登录门禁：静态资源不需要登录（否则 SW 预缓存会把登录页当成 App 壳子）', async () => {
  const res = await worker.fetch(new Request('https://example.com/assets/app.js', { headers: { Accept: '*/*' } }), shellEnv(createFakeDb()));
  assert.notEqual(res.status, 401);
});

test('validates sync payload and key whitelist', async () => {
  const db = createFakeDb();
  const cookie = await loginCookie(env(db));
  const headers = { 'Content-Type': 'application/json', Cookie: cookie };
  const testEnv = env(db);
  const badKey = await worker.fetch(request('/api/sync', {
    method: 'POST', headers, body: JSON.stringify({ bad: [] }),
  }), testEnv);
  assert.equal(badKey.status, 400);

  const invalidJson = await worker.fetch(request('/api/sync', {
    method: 'POST', headers, body: '{',
  }), testEnv);
  assert.equal(invalidJson.status, 400);
});

test('stores valid sync payloads', async () => {
  const db = createFakeDb();
  const testEnv = env(db);
  const cookie = await loginCookie(testEnv);
  const headers = { 'Content-Type': 'application/json', Cookie: cookie };
  const response = await worker.fetch(request('/api/sync', {
    method: 'POST', headers, body: JSON.stringify({ trades: [] }),
  }), testEnv);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).saved, 1);
  assert.deepEqual(JSON.parse(db.rows.get('1|trades').value), []);
});

test('returns 409 when expected version is stale', async () => {
  const db = createFakeDb({ trades: [] });
  const testEnv = env(db);
  const cookie = await loginCookie(testEnv);
  const headers = { 'Content-Type': 'application/json', Cookie: cookie };
  const response = await worker.fetch(request('/api/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify({ trades: [], __expectedVersions: { trades: 999 } }),
  }), testEnv);
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.deepEqual(body.conflicts, ['trades']);
  assert.equal(body.currentVersions.trades, 1000);
});

test('does not 409 when the cloud has no row for that key yet', async () => {
  // 全新库（或被重置）时，客户端带着任何版本号来推都应当直接建立基线，
  // 否则用户会看到永远消不掉的假冲突。
  const db = createFakeDb();
  const testEnv = env(db);
  const cookie = await loginCookie(testEnv);
  const headers = { 'Content-Type': 'application/json', Cookie: cookie };
  const response = await worker.fetch(request('/api/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      trades: [{ id: 1 }],
      cashBalance: 3000,
      __expectedVersions: { trades: 1790275460093, cashBalance: 1790275486762 },
    }),
  }), testEnv);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).saved, 2);

  // 已有行 + 旧版本号，仍然要拦住
  const stale = await worker.fetch(request('/api/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify({ trades: [{ id: 2 }], __expectedVersions: { trades: 1 } }),
  }), testEnv);
  assert.equal(stale.status, 409);
});

test('HOLDINGS_SYNC_TOKEN 仅允许写入 /api/holdings/seed，绝不能访问 /api/sync', async () => {
  const { STATIC_HOLDINGS } = await import('../src/lib/holdings-static.js');
  const db = createFakeDb();
  const testEnv = Object.assign(env(db), { HOLDINGS_SYNC_TOKEN: 'sync-only-secret-token' });
  const payload = JSON.stringify({
    items: [{ symbol: 'SMH', asOf: '2026-12-19', source: 'stockanalysis', list: STATIC_HOLDINGS.SMH.list }],
  });
  const unauth = await worker.fetch(request('/api/holdings/seed', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload,
  }), testEnv);
  assert.equal(unauth.status, 401);

  const ok = await worker.fetch(request('/api/holdings/seed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sync-only-secret-token' },
    body: payload,
  }), testEnv);
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.ok, true);
  assert.equal(body.saved.length, 1);

  const blockedSync = await worker.fetch(request('/api/sync', {
    method: 'GET',
    headers: { Authorization: 'Bearer sync-only-secret-token' },
  }), testEnv);
  assert.equal(blockedSync.status, 401);
});

test('/admin 与 /api/admin/*：严格仅主账号可访问，且绝不泄露密钥明文', async () => {
  const db = createFakeDb({ trades: [{ id: 1 }] });
  const testEnv = Object.assign(env(db), { HOLDINGS_SYNC_TOKEN: 'ultra-secret-holdings-key' });

  // 1) 未登录：/admin 给登录页，/api/admin/* 给 401
  const unauthPage = await worker.fetch(nav('/admin'), testEnv);
  assert.equal(unauthPage.status, 200);
  assert.match(await unauthPage.text(), /id="loginForm"/);
  assert.equal((await worker.fetch(request('/api/admin/status'), testEnv)).status, 401);

  // 2) 主账号登录并创建一个普通成员账号（附带备注 name）
  const ownerCookie = await loginCookie(testEnv, 'admin', 'secret');
  const createRes = await worker.fetch(request('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ username: 'guest', name: '家人测试号', password: 'guestpassword' }),
  }), testEnv);
  assert.equal(createRes.status, 200);
  const memberCookie = await loginCookie(testEnv, 'guest', 'guestpassword');

  // 3) 普通成员访问 /admin 与 /api/admin/* 全部 403
  const memberPage = await worker.fetch(nav('/admin', memberCookie), testEnv);
  assert.equal(memberPage.status, 403);
  assert.match(await memberPage.text(), /仅主账号可访问/);
  assert.equal((await worker.fetch(request('/api/admin/status', { headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/probe', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/cache/clear', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/logs/clear', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/selftest', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/kick', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/inspect', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/holdings/refresh', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/export', { headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/snapshots?id=1', { headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/detail?id=1', { headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/export?id=1', { headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/snapshot', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/restore', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);
  assert.equal((await worker.fetch(request('/api/admin/accounts/reset', { method: 'POST', headers: { Cookie: memberCookie } }), testEnv)).status, 403);

  // 4) 主账号访问 /admin：200 HTML + 安全头 + no-store + 构建版本号
  const ownerPage = await worker.fetch(nav('/admin', ownerCookie), testEnv);
  assert.equal(ownerPage.status, 200);
  assert.equal(ownerPage.headers.get('Cache-Control'), 'no-store, max-age=0');
  assert.equal(ownerPage.headers.get('X-Frame-Options'), 'DENY');
  const adminHtml = await ownerPage.text();
  assert.match(adminHtml, /管理后台/);
  assert.match(adminHtml, /业务接口自检/);
  assert.match(adminHtml, /新增账号/);
  // 校验 /admin 内联脚本全部可被 JS 引擎无语法错误解析（防模板字符串转义失误）
  for (const m of adminHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    assert.doesNotThrow(() => new Function(m[1]), 'admin 内联脚本不应存在语法错误');
  }
  // 主站个人页传 ?scope=self 时，即使主账号也只看自己活动
  const selfActRes = await worker.fetch(request('/api/activity?scope=self', { headers: { Cookie: ownerCookie } }), testEnv);
  assert.equal(selfActRes.status, 200);
  const selfActJson = await selfActRes.json();
  assert.equal(selfActJson.scope, 'self');

  // 5) 写入一条前端日志 + 新鲜成分股缓存 + 10 天前陈旧行情缓存，调用 /api/admin/status 验收
  await worker.fetch(request('/api/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ version: 'v556', message: 'test boot error', detail: 'stack line 1' }),
  }), testEnv);
  db.marketCache.set('holdings:v4:QQQM', {
    cache_key: 'holdings:v4:QQQM',
    payload: JSON.stringify({ symbol: 'QQQM', asOf: '2026-12-30', source: 'stockanalysis', list: [{ sym: 'NVDA', weight: 9.5 }] }),
    updated_at: Date.now() - 10 * 86400000,
    source: 'stockanalysis',
  });
  db.marketCache.set('quote:OLD', {
    cache_key: 'quote:OLD',
    payload: JSON.stringify({ price: 100 }),
    updated_at: Date.now() - 10 * 86400000,
    source: 'yahoo',
  });
  db.marketCache.set('quote:QQQM', {
    cache_key: 'quote:QQQM',
    payload: JSON.stringify({ price: 280 }),
    updated_at: Date.now(),
    source: 'yahoo',
  });

  const statusRes = await worker.fetch(request('/api/admin/status', { headers: { Cookie: ownerCookie } }), testEnv);
  assert.equal(statusRes.status, 200);
  const rawText = await statusRes.text();
  assert.doesNotMatch(rawText, /ultra-secret-holdings-key/, '绝不能泄露密钥明文');
  const statusJson = JSON.parse(rawText);
  assert.equal(statusJson.ok, true);
  assert.match(statusJson.build, /^v\d+$/);
  assert.equal(statusJson.db.ok, true);
  assert.equal(statusJson.secrets.authToken, true);
  assert.equal(statusJson.secrets.finnhubApiKey, false);
  assert.equal(statusJson.secrets.holdingsSyncToken, true);
  assert.ok(statusJson.storage.totalBytes > 0);
  assert.equal(statusJson.storage.staleCacheCount, 1, '只统计非成分股的陈旧缓存');
  assert.equal(statusJson.accounts.length, 2);
  assert.equal(statusJson.holdings.find((h) => h.symbol === 'QQQM').count, 1);
  assert.equal(statusJson.errorLogs.length, 1);
  assert.equal(statusJson.errorLogs[0].message, 'test boot error');

  // 6) 探针参数校验 + 未配置密钥的 finnhub 探针（不触发外网请求）
  const badProbe = await worker.fetch(request('/api/admin/probe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: 'nonexistent' }),
  }), testEnv);
  assert.equal(badProbe.status, 400);

  const fhProbe = await worker.fetch(request('/api/admin/probe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: 'finnhub' }),
  }), testEnv);
  assert.equal(fhProbe.status, 200);
  const fhJson = await fhProbe.json();
  assert.equal(fhJson.results[0].status, 'unconfigured');

  // 7) 清理 7 天前旧缓存（必须保留 holdings:v4:QQQM 与新鲜 quote:QQQM）+ 清理行情前缀 + 清空日志
  const clearStale = await worker.fetch(request('/api/admin/cache/clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ staleDays: 7 }),
  }), testEnv);
  assert.equal(clearStale.status, 200);
  assert.equal((await clearStale.json()).deleted, 1);
  assert.equal(db.marketCache.has('quote:OLD'), false);
  assert.equal(db.marketCache.has('holdings:v4:QQQM'), true, '清旧缓存绝不误删核心成分股');

  const clearQuote = await worker.fetch(request('/api/admin/cache/clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ prefix: 'quote:' }),
  }), testEnv);
  assert.equal(clearQuote.status, 200);
  assert.equal((await clearQuote.json()).deleted, 1);
  assert.equal(db.marketCache.has('holdings:v4:QQQM'), true, '按前缀清理不应误删成分股缓存');

  const clearLogs = await worker.fetch(request('/api/admin/logs/clear', {
    method: 'POST',
    headers: { Cookie: ownerCookie },
  }), testEnv);
  assert.equal(clearLogs.status, 200);
  assert.equal((await clearLogs.json()).deleted, 1);
  assert.equal(db.logs.length, 0);

  // 8) 强制下线：不能踢自己；踢掉普通成员后，旧会话立刻失效返回 401
  const kickSelf = await worker.fetch(request('/api/admin/accounts/kick', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: 1 }),
  }), testEnv);
  assert.equal(kickSelf.status, 400);

  const memberRow = statusJson.accounts.find((a) => a.username === 'guest');
  const kickMember = await worker.fetch(request('/api/admin/accounts/kick', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: memberRow.id }),
  }), testEnv);
  assert.equal(kickMember.status, 200);
  const memberSyncAfterKick = await worker.fetch(request('/api/sync', {
    headers: { Cookie: memberCookie },
  }), testEnv);
  assert.equal(memberSyncAfterKick.status, 401, '强制下线后成员旧会话必须立即失效');

  // 9) 全库运维备份导出：包含账本数据但绝不泄露密码哈希/盐值
  const expRes = await worker.fetch(request('/api/admin/export', { headers: { Cookie: ownerCookie } }), testEnv);
  assert.equal(expRes.status, 200);
  const expRaw = await expRes.text();
  assert.doesNotMatch(expRaw, /pass_hash|"salt"/, '全库导出绝不能包含密码哈希或盐值');
  const expJson = JSON.parse(expRaw);
  assert.equal(expJson.ok, true);
  assert.equal(expJson.format, 'wealth-admin-backup-v1');
  assert.equal(expJson.accounts.length, 2);
  assert.ok(expJson.dataByUser['1'] && expJson.dataByUser['1'].trades);

  // 10) 账号快照查看 + 调试器/成分股刷新参数校验
  const snapsRes = await worker.fetch(request('/api/admin/accounts/snapshots?id=1', { headers: { Cookie: ownerCookie } }), testEnv);
  assert.equal(snapsRes.status, 200);
  assert.equal((await snapsRes.json()).ok, true);

  const badInspect = await worker.fetch(request('/api/admin/inspect', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ symbol: '!!!BAD!!!' }),
  }), testEnv);
  assert.equal(badInspect.status, 400);

  const badRefresh = await worker.fetch(request('/api/admin/holdings/refresh', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ symbol: 'INVALID' }),
  }), testEnv);
  assert.equal(badRefresh.status, 400);

  // 11) 账号昵称/备注 + 成员详情透视 + 单账号救生舱（导出/手动快照/重置账本/恢复快照闭环）
  assert.equal(memberRow.name, '家人测试号', '创建账号时传入的备注应持久化并返回');
  const patchRemarkRes = await worker.fetch(request(`/api/accounts/${memberRow.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ name: '老爸的组合' }),
  }), testEnv);
  assert.equal(patchRemarkRes.status, 200);

  // 给成员写入几条测试账本数据（trades / cashLog / watchlist）
  db.rows.set(`${memberRow.id}|trades`, { user_id: memberRow.id, key: 'trades', value: JSON.stringify([{ id: 1, sym: 'QQQM' }, { id: 2, sym: 'VGT' }]), updated_at: Date.now() });
  db.rows.set(`${memberRow.id}|cashLog`, { user_id: memberRow.id, key: 'cashLog', value: JSON.stringify([{ id: 1, amt: 5000 }]), updated_at: Date.now() });
  db.rows.set(`${memberRow.id}|watchlist`, { user_id: memberRow.id, key: 'watchlist', value: JSON.stringify(['NVDA', 'TSM', 'BTC']), updated_at: Date.now() });

  const detailRes = await worker.fetch(request(`/api/admin/accounts/detail?id=${memberRow.id}`, { headers: { Cookie: ownerCookie } }), testEnv);
  assert.equal(detailRes.status, 200);
  const detailRaw = await detailRes.text();
  assert.doesNotMatch(detailRaw, /pass_hash|"salt"/, '成员详情绝不泄露密码字段');
  const detailJson = JSON.parse(detailRaw);
  assert.equal(detailJson.ok, true);
  assert.equal(detailJson.account.name, '老爸的组合');
  assert.equal(detailJson.account.tokenVersion, 1, '前面强制下线过一次，会话版本应为 1');
  assert.equal(detailJson.ledger.trades, 2);
  assert.equal(detailJson.ledger.cashLog, 1);
  assert.equal(detailJson.ledger.watchlist, 3);
  assert.equal(detailJson.ledger.keys, 3);

  // 单账号导出备份（不含密码）
  const singleExpRes = await worker.fetch(request(`/api/admin/accounts/export?id=${memberRow.id}`, { headers: { Cookie: ownerCookie } }), testEnv);
  assert.equal(singleExpRes.status, 200);
  const singleExpRaw = await singleExpRes.text();
  assert.doesNotMatch(singleExpRaw, /pass_hash|"salt"/);
  const singleExpJson = JSON.parse(singleExpRaw);
  assert.equal(singleExpJson.username, 'guest');
  assert.equal(singleExpJson.name, '老爸的组合');
  assert.equal(singleExpJson.data.trades.length, 2);

  // 手动打云端快照
  const snapNowRes = await worker.fetch(request('/api/admin/accounts/snapshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: memberRow.id }),
  }), testEnv);
  assert.equal(snapNowRes.status, 200);
  const snapNowJson = await snapNowRes.json();
  assert.equal(snapNowJson.ok, true);
  assert.ok(snapNowJson.snapshot.id > 0);

  // 一键重置账本：保留账号，清空 data 表，自动存一份 admin-reset 快照
  const resetLedgerRes = await worker.fetch(request('/api/admin/accounts/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: memberRow.id }),
  }), testEnv);
  assert.equal(resetLedgerRes.status, 200);
  const resetLedgerJson = await resetLedgerRes.json();
  assert.equal(resetLedgerJson.ok, true);
  assert.equal(resetLedgerJson.snapshotSaved, true);
  assert.equal(resetLedgerJson.deletedKeys, 3);
  assert.equal(db.accounts.some((a) => a.id === memberRow.id), true, '重置账本必须保留账号本身');
  assert.equal(db.rows.has(`${memberRow.id}|trades`), false, '重置后成员账本数据应清空');

  // 从重置前自动保存的快照一键恢复，数据必须完整回来
  const restoreRes = await worker.fetch(request('/api/admin/accounts/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
    body: JSON.stringify({ id: memberRow.id, snapshotId: resetLedgerJson.snapshotId }),
  }), testEnv);
  assert.equal(restoreRes.status, 200);
  const restoreJson = await restoreRes.json();
  assert.equal(restoreJson.ok, true);
  assert.equal(db.rows.has(`${memberRow.id}|trades`), true, '恢复快照后 trades 数据必须回来');
  assert.equal(JSON.parse(db.rows.get(`${memberRow.id}|trades`).value).length, 2);
});
