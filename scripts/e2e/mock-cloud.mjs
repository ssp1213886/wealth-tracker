#!/usr/bin/env node
// e2e 用的假云端：既当静态服务器（发 public/），也模拟 /api/sync 与行情接口。
// 这样端到端测试完全不碰生产数据，也不受网络/限流影响。
// 端口：E2E_PORT（默认 8790）。每次推送都会记到 /_log 供测试断言。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 默认发当前仓库的 public/；可用 E2E_PUBLIC=<目录> 发别的目录（例如用 git worktree 拉出旧版本做对比）
const PUB = process.env.E2E_PUBLIC ? path.resolve(process.env.E2E_PUBLIC) : fileURLToPath(new URL('../../public/', import.meta.url));
const PORT = Number(process.env.E2E_PORT || 8790);
// 可选：设了 E2E_AUTH_TOKEN 就校验 X-Auth-Token（用于测"坏令牌 → 401"这条路径）
const AUTH_TOKEN = process.env.E2E_AUTH_TOKEN || '';
// 多用户：按 wt_uid cookie 分区（和线上 worker 的 user_id 语义一致）。
// 没带 cookie 就按 1 号库，老场景不受影响。
const stores = new Map();
// 登录门禁（v320）：默认**关**，既有场景不受影响；测试用 POST /_gate {on:true} 打开。
// 规则对齐真 Worker（src/worker.js 的 isOpenPath / needsAuth）：
//   除 /login /api/login /api/logout /sw.js /manifest.json /icon*.png /splash/* 之外，
//   文档导航一律回登录页、/api/* 一律回 401；带着 wt_uid cookie 视为已登录。
let gateOn = false;
const LOGIN_PAGE = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>登录 · Wealth Tracker</title></head>'
  + '<body><h1>请登录</h1><p>mock login page</p></body></html>';
function isOpenPath(pathname) {
  if (pathname === '/login' || pathname === '/api/login' || pathname === '/api/logout') return true;
  if (pathname === '/sw.js' || pathname === '/manifest.json') return true;
  return /^\/(icon[\w.-]*\.png|splash\/)/.test(pathname);
}
function needsAuth(req, pathname) {
  if (isOpenPath(pathname)) return false;
  if (pathname.indexOf('/api/') === 0) return true;
  const accept = req.headers.accept || '';
  const dest = req.headers['sec-fetch-dest'] || '';
  const mode = req.headers['sec-fetch-mode'] || '';
  return mode === 'navigate' || dest === 'document' || accept.indexOf('text/html') >= 0;
}
function hasSession(req) { return /wt_uid=\d+/.test(req.headers.cookie || ''); }

function bucketFor(req) {
  const m = String(req.headers.cookie || '').match(/wt_uid=(\d+)/);
  const uid = m ? Number(m[1]) : 1;
  if (!stores.has(uid)) {
    // 1 号库直接用原来那两个全局对象：/_reset 与 /_seed 照旧对它生效，既有场景不受影响
    stores.set(uid, uid === 1 ? { store: store, meta: meta } : { store: {}, meta: {} });
  }
  return stores.get(uid);
}
const store = {};
const meta = {};          // 每个键的"云端版本号"（毫秒），与真 worker 的 updated_at 语义一致
const log = [];
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8' };
// 安全头与真 Worker（src/worker.js 的 withSecurityHeaders）保持一致：
// HTML 附 CSP —— 这样 e2e 的"零 console 报错"能替我们抓出 CSP 写坏（比如挡了自己的脚本/接口）。
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https://qt.gtimg.cn",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');

const server = http.createServer((req, res) => {
  // 统一在出口补安全头（mock 里所有响应都走 res.writeHead(status, headersObj)）
  const rawWriteHead = res.writeHead.bind(res);
  res.writeHead = (status, headers) => {
    const merged = Object.assign({}, headers);
    merged['X-Content-Type-Options'] = 'nosniff';
    merged['Referrer-Policy'] = 'no-referrer';
    merged['X-Frame-Options'] = 'DENY';
    if (String(merged['Content-Type'] || '').indexOf('text/html') >= 0) merged['Content-Security-Policy'] = CSP;
    return rawWriteHead(status, merged);
  };
  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Auth-Token',
    });
    return res.end();
  }
  // 测试专用：查看假云端收到的数据与推送历史
  if (url.pathname === '/_log') {
    res.writeHead(200, cors);
    const users = {};
    stores.forEach((b, uid) => { users[uid] = b.store; });
    return res.end(JSON.stringify({ store, meta, log, users }));
  }
  if (url.pathname === '/_reset') {
    Object.keys(store).forEach((k) => delete store[k]);
    Object.keys(meta).forEach((k) => delete meta[k]);
    stores.clear();
    log.length = 0;
    gateOn = false;
    res.writeHead(200, cors);
    return res.end(JSON.stringify({ ok: true }));
  }
  // 测试专用：开关登录门禁
  if (url.pathname === '/_gate' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try { gateOn = !!JSON.parse(body || '{}').on; } catch (e) { gateOn = false; }
      res.writeHead(200, cors);
      res.end(JSON.stringify({ ok: true, gate: gateOn }));
    });
    return;
  }
  // 登录页本体（对应真 Worker 的 loginPageResponse）：始终可访问，且绝不带 X-WT-Shell。
  // 少了它，401 自愈跳 /login 会得到 404 —— 真机上这是"登录页"，不是 not found。
  if (url.pathname === '/login') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, max-age=0' });
    return res.end(LOGIN_PAGE);
  }
  // 门禁：未登录 → 文档回登录页（不带 X-WT-Shell，SW 就不会把它当壳子缓存）、接口回 401
  if (gateOn && needsAuth(req, url.pathname) && !hasSession(req)) {
    if (url.pathname.indexOf('/api/') === 0) {
      res.writeHead(401, cors);
      return res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, max-age=0' });
    return res.end(LOGIN_PAGE);
  }
  // 测试专用：模拟"另一台设备"往云端写入（用于验证拉取/冲突路径）
  if (url.pathname === '/_seed' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(body); } catch (e) { /* 忽略 */ }
      const keys = Object.keys(json).filter((k) => k !== 'meta' && k !== 'prices');
      keys.forEach((k) => { store[k] = json[k]; meta[k] = Date.now(); });
      // v398：prices 和真 Worker 一样是可再生缓存（没有版本戳），但必须能被种进来，
      // 否则「云端旧价覆盖实时价」这条回归在 e2e 里永远测不到。
      if (json.prices && typeof json.prices === 'object') store.prices = json.prices;
      if (json.meta) {
        log.push({ at: new Date().toISOString(), keys: keys.map((k) => 'remote:' + k), expected: json.meta });
      }
      res.writeHead(200, cors);
      res.end(JSON.stringify({ ok: true, keys }));
    });
    return;
  }
  if (url.pathname === '/api/sync') {
    // 多用户：每个 wt_uid 一份独立的库
    const bucket = bucketFor(req);
    const store = bucket.store;
    const meta = bucket.meta;
    // 可选鉴权：设了 E2E_AUTH_TOKEN 就校验（用于测"坏令牌"路径）；不设则全放行，既有场景不受影响
    if (AUTH_TOKEN && (req.headers['x-auth-token'] || '') !== AUTH_TOKEN) {
      res.writeHead(401, cors);
      return res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
    }
    if (req.method === 'GET') {
      res.writeHead(200, cors);
      return res.end(JSON.stringify({ ok: true, data: store, ts: Date.now(), meta: meta }));
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        let json = {};
        try { json = JSON.parse(body); } catch (e) { /* 忽略坏 JSON，按空包处理 */ }
        const keys = Object.keys(json).filter((k) => k !== '__expectedVersions' && k !== 'prices');
        const syncTs = Date.now();
        // 版本冲突判定必须与真 worker（src/lib/sync.js）逐字一致，否则会造出假警报：
        //   ① 空对象 {} 直接跳过检查（前端"不知道云端版本"时就会发这个）；
        //   ② 只校验 __expectedVersions 里**列出的键**，不是本次推送的所有键；
        //   ③ 云端没有这一行不算冲突（同步不变量 3）。
        const expected = json.__expectedVersions;
        if (expected && typeof expected === 'object') {
          const expectedKeys = Object.keys(expected);
          const conflicted = expectedKeys.length > 0 && expectedKeys.some((k) => {
            if (meta[k] === undefined) return false;
            return Number(meta[k]) !== Number(expected[k]);
          });
          if (conflicted) {
            log.push({
              at: new Date().toISOString(), keys, expected: expected, conflict: true,
              metaSnapshot: Object.assign({}, meta),
              detail: keys.map((k) => k + ': meta=' + meta[k] + ' expected=' + (Number(expected[k]) || 0)).join(' | '),
            });
            res.writeHead(409, cors);
            return res.end(JSON.stringify({ ok: false, error: 'conflict' }));
          }
        }
        keys.forEach((k) => { store[k] = json[k]; meta[k] = syncTs; });
        if (json.prices && typeof json.prices === 'object') store.prices = json.prices;
        log.push({ at: new Date().toISOString(), keys, expected: json.__expectedVersions || null });
        res.writeHead(200, cors);
        res.end(JSON.stringify({ ok: true, saved: keys.length, ts: syncTs }));
      });
      return;
    }
  }
  // 图标代理（对应线上 src/lib/logos.js）：本地测试返回一张 1×1 PNG，也走一遍代码校验
  if (url.pathname === '/api/logo') {
    const symbol = String(url.searchParams.get('symbol') || '').trim().toUpperCase();
    if (!/^[A-Z]{1,5}([.\-][A-Z]{1,2})?$/.test(symbol)) {
      res.writeHead(400, cors);
      return res.end(JSON.stringify({ ok: false, error: 'invalid symbol' }));
    }
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800' });
    return res.end(png);
  }
  // 行情代理（对应线上 src/lib/quotes.js 的 handleQuotes）：给一份确定性的报价
  if (url.pathname === '/api/quotes') {
    const prices = {
      NVDA: 186.4, AAPL: 231.2, MSFT: 512.6, AMZN: 244.43, QQQM: 261.05, VGT: 124.85, SMH: 606.9, TSM: 456.94,
      IWM: 242.3, BTC: 83042.73, BTCETF: 29.38, SPY: 640.1, SKHYV: 31.5, MRVL: 78.2, KLAC: 105.4,
      IBIT: 47, SGOV: 100.51,
    };
    const symbols = String(url.searchParams.get('symbols') || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    const quotes = {};
    const missing = [];
    symbols.forEach((sym) => {
      const price = prices[sym];
      if (price) quotes[sym] = { price, prevClose: Number((price / 1.01).toFixed(2)), changePct: 1, name: sym, currency: 'USD', source: 'yahoo', asOf: Date.now() };
      else missing.push(sym);
    });
    res.writeHead(200, cors);
    return res.end(JSON.stringify({ ok: true, quotes, missing, invalid: [], ts: Date.now() }));
  }
  // 前十大（对应线上 src/lib/quotes.js 的 handleHoldings）：SMH 用 stockanalysis 那份（含 SKHYV）
  if (url.pathname === '/api/holdings') {
    const lists = {
      QQQM: [['AAPL', 'Apple Inc.', 9.09], ['NVDA', 'NVIDIA Corporation', 6.59], ['MSFT', 'Microsoft Corporation', 6.48], ['AMZN', 'Amazon.com Inc.', 4.79], ['TSLA', 'Tesla Inc.', 3.55], ['MU', 'Micron Technology Inc.', 3.45], ['AMD', 'Advanced Micro Devices Inc.', 3.28], ['WMT', 'Walmart Inc.', 3.12], ['META', 'Meta Platforms Inc.', 3.08], ['GOOGL', 'Alphabet Inc.', 2.88]],
      VGT: [['NVDA', 'NVIDIA Corp', 17.74], ['AAPL', 'Apple Inc', 15.8], ['MSFT', 'Microsoft Corp', 11.52], ['AVGO', 'Broadcom Inc', 4.52], ['MU', 'Micron Technology Inc', 4.18], ['AMD', 'Advanced Micro Devices Inc', 2.95], ['CSCO', 'Cisco Systems Inc', 1.71], ['PLTR', 'Palantir Technologies Inc', 1.61], ['INTC', 'Intel Corp', 1.54], ['LRCX', 'Lam Research Corp', 1.49]],
      SMH: [['NVDA', 'Nvidia Corp', 19.14], ['TSM', 'Taiwan Semiconductor Manufacturing', 9.16], ['AMD', 'Advanced Micro Devices Inc', 5.76], ['AVGO', 'Broadcom Inc', 5.24], ['MU', 'Micron Technology Inc', 5.01], ['INTC', 'Intel Corp', 4.94], ['SKHYV', 'SK hynix Inc.', 4.59], ['TXN', 'Texas Instruments Inc', 4.54], ['MRVL', 'Marvell Technology Inc', 4.44], ['AMAT', 'Applied Materials Inc', 4.42]],
    };
    const symbol = String(url.searchParams.get('symbol') || '').toUpperCase();
    if (!lists[symbol]) {
      res.writeHead(400, cors);
      return res.end(JSON.stringify({ error: 'Unsupported symbol' }));
    }
    res.writeHead(200, cors);
    return res.end(JSON.stringify({
      ok: true, symbol, name: symbol, source: 'stockanalysis', asOf: 'Sep 26, 2026',
      list: lists[symbol].map(([sym, name, weight]) => ({ sym, name, weight })), ts: Date.now(),
    }));
  }
  // 市值代理（对应线上 src/lib/marketcap.js）：固定值，未列出的进 missing
  if (url.pathname === '/api/marketcap') {
    const caps = {
      NVDA: 5475761000000, AAPL: 4169451600000, MSFT: 3810000000000, AVGO: 1450000000000,
      MU: 210000000000, AMD: 340000000000, CSCO: 260000000000, PLTR: 449111939156,
      INTC: 612698108410, LRCX: 190000000000, TSM: 2369921550834, TXN: 180000000000,
      MRVL: 230861463000, AMAT: 200000000000, QQQM: 39750000000, VGT: 6966630000, SMH: 78467697147, IWM: 68000000000,
      BTC: 1663425017662, ETH: 326869319620,
    };
    const symbols = String(url.searchParams.get('symbols') || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    const out = {};
    const missing = [];
    symbols.forEach((sym) => { if (caps[sym]) out[sym] = caps[sym]; else missing.push(sym); });
    res.writeHead(200, cors);
    return res.end(JSON.stringify({ ok: true, caps: out, missing, ts: Date.now() }));
  }
  // 账号接口（对应线上 src/lib/worker.js 的 /api/accounts）
  if (url.pathname === '/api/accounts') {
    res.writeHead(200, cors);
    const me = { id: 1, username: 'admin', role: 'owner', disabled: 0, createdAt: 1759000000000, lastSeenAt: Date.now(), keys: 10 };
    const other = { id: 2, username: 'lily', role: 'member', disabled: 0, createdAt: 1759100000000, lastSeenAt: Date.now() - 3600000, keys: 3 };
    return res.end(JSON.stringify({ ok: true, userId: 1, me, accounts: [me, other] }));
  }
  // 活动记录（对应线上 /api/activity）
  if (url.pathname === '/api/activity') {
    const now = Date.now();
    res.writeHead(200, cors);
    return res.end(JSON.stringify({
      ok: true, scope: 'all',
      events: [
        { ts: now - 60000, kind: 'login', detail: 'iPhone · Safari', username: 'admin', userId: 1 },
        { ts: now - 3600000, kind: 'sync', detail: '上传 3 项到云端', username: 'admin', userId: 1 },
        { ts: now - 7200000, kind: 'admin', detail: '新建账号 lily', username: 'admin', userId: 1 },
        { ts: now - 10800000, kind: 'login', detail: 'Mac · Chrome', username: 'lily', userId: 2 },
      ],
    }));
  }
  // 趋势图与资产曲线测试专用：中长周期日线返回确定性行情。
  // 只拦这些范围，避免改变其它行情场景对 1mo / 实时快照的预期。
      if (url.pathname === '/api/fx') {
        res.writeHead(200, cors);
        const body = { ok: true, base: 'USD', quote: 'CNY', rate: 7.12, asOf: Date.now() };
        if (url.searchParams.get('range') === 'max') {
          const now = new Date();
          body.history = Array.from({ length: 24 }, (_, i) => {
            const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (23 - i), 1));
            return { date: d.toISOString().slice(0, 10), rate: 7 + i * 0.005 };
          });
        }
        return res.end(JSON.stringify(body));
      }
      if (url.pathname === '/api/price' && ['1y', '2y', '3y', 'max'].includes(url.searchParams.get('range'))) {
    const sym = String(url.searchParams.get('symbol') || '').toUpperCase();
    if (['QQQM', 'VGT', 'SMH', 'VOO'].includes(sym)) {
      const rangeName = url.searchParams.get('range');
      const length = rangeName === 'max' ? 321 : rangeName === '3y' ? 751 : rangeName === '2y' ? 501 : 251;
      const end = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
      const step = rangeName === 'max' ? 7 * 86400000 : 86400000;
      const start = end - (length - 1) * step;
      const closes = Array.from({ length }, (_, i) => (rangeName === 'max' ? 100 + i * 0.015 : (i < length - 100 ? 100 : 120)));
      const timestamps = Array.from({ length }, (_, i) => (start + i * step) / 1000);
      res.writeHead(200, cors);
      return res.end(JSON.stringify({
        ok: true,
        data: { chart: { result: [{
          meta: { dataGranularity: rangeName === 'max' ? '1wk' : '1d', range: rangeName },
          timestamp: timestamps,
          indicators: { quote: [{ close: closes }] },
        }] } },
      }));
    }
  }
  // 其它 /api/*：返回空但结构正确，避免前端等待或报错
  if (url.pathname.startsWith('/api/')) {
    res.writeHead(200, cors);
    return res.end(JSON.stringify({ ok: true, quotes: {}, missing: [], invalid: [], data: { chart: { result: [] } } }));
  }
  const rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.join(PUB, decodeURIComponent(rel));
  if (!file.startsWith(PUB)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('forbidden');
  }
  // 两个行为必须与真 Worker 逐字对齐（否则测出来的症状是错的，见 maintenance.md 的测试装置铁律 1）：
  //   ① 无扩展名路径回退到 .html（/guide → /guide.html）—— 对应 src/lib/assets.js 的 assetCandidates
  //   ② 壳子响应带 X-WT-Shell:1 —— 对应 src/worker.js；SW 只缓存带这个标记的导航响应，
  //      缺了它壳子根本进不了缓存，"导航被壳子顶掉"这类 bug 在本地就复现不出来
  const cands = [file];
  if (!/\.[a-z0-9]+$/i.test(rel.split('/').pop() || '')) cands.push(file.replace(/\/$/, '') + '.html');
  let buf = null;
  let hit = null;
  for (const candidate of cands) {
    try { buf = fs.readFileSync(candidate); hit = candidate; break; } catch (e) { /* 试下一个候选 */ }
  }
  if (buf) {
    const headers = { 'Content-Type': mime[path.extname(hit).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' };
    if (hit === path.join(PUB, 'index.html')) headers['X-WT-Shell'] = '1';
    res.writeHead(200, headers);
    return res.end(buf);
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('not found');
});

server.listen(PORT, () => console.log('mock-cloud listening on http://127.0.0.1:' + PORT));
