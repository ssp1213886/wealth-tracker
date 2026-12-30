// 主账号专属系统诊断接口：D1 状态、密钥就绪度、自家接口端到端自检、上游 API 实时探针、D1 存储与缓存水位、多账号管控、前端报错日志。
// 所有函数均在 worker.js 经过 activeAccount + role === 'owner' 校验后才可调用。
import { ensureMarketCacheTable } from './market-cache.js';
import { recentEvents } from './events.js';
import { listAccounts, findAccountById, bumpTokenVersion } from './accounts.js';
import { listSnapshots, saveSnapshot, restoreSnapshot } from './snapshots.js';
import { handlePrice } from './price.js';
import { handleQuotes, handleHoldings } from './quotes.js';
import { handleFx } from './fx.js';
import { handleMarketCap } from './marketcap.js';

export const WORKER_BUILD = 'v564';

const PROBE_TIMEOUT_MS = 5500;
const HOLDINGS_FRESH_MS = 72 * 60 * 60 * 1000;
const STALE_CACHE_DAYS_DEFAULT = 7;
const CORE_HOLDINGS = ['QQQM', 'VGT', 'SMH'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function hasDb(env) {
  return !!(env && env.DB && typeof env.DB.prepare === 'function');
}

async function safeCount(env, table) {
  try {
    const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first();
    return Number(row && row.n) || 0;
  } catch {
    return 0;
  }
}

async function safeBytes(env, sql) {
  try {
    const row = await env.DB.prepare(sql).first();
    return Number(row && row.b) || 0;
  } catch {
    return 0;
  }
}

function classifyCacheKey(key) {
  const k = String(key || '');
  if (k.startsWith('holdings:')) return 'holdings';
  if (k.startsWith('quote:')) return 'quote';
  if (k.startsWith('fx:')) return 'fx';
  if (k.startsWith('price:')) return 'price';
  if (k.startsWith('mcap:') || k.startsWith('marketcap:')) return 'marketcap';
  return 'other';
}

/** 只读总览：D1 连通延迟、各表统计、密钥就绪状态（绝不返回明文）、成分股同步水位、缓存分布、前端报错日志、最近活动。 */
export async function handleAdminStatus(env) {
  const now = Date.now();
  const secrets = {
    authToken: Boolean(String((env && (env.AUTH_TOKEN || env.APP_PASSWORD)) || '').trim()),
    finnhubApiKey: Boolean(String((env && env.FINNHUB_API_KEY) || '').trim()),
    holdingsSyncToken: Boolean(String((env && env.HOLDINGS_SYNC_TOKEN) || '').trim()),
  };

  const db = { ok: false, latencyMs: null, error: '' };
  const counts = { accounts: 0, data: 0, snapshots: 0, events: 0, logs: 0, marketCache: 0 };
  const storage = { data: 0, snapshots: 0, marketCache: 0, events: 0, logs: 0, totalBytes: 0, staleCacheCount: 0 };
  const holdings = [];
  const cacheSummary = { holdings: 0, quote: 0, fx: 0, price: 0, marketcap: 0, other: 0 };
  let recentCache = [];
  let errorLogs = [];
  let events = [];
  let accounts = [];

  if (hasDb(env)) {
    const t0 = Date.now();
    try {
      await env.DB.prepare('SELECT 1 AS ok').first();
      db.ok = true;
      db.latencyMs = Date.now() - t0;
    } catch (err) {
      db.ok = false;
      db.latencyMs = Date.now() - t0;
      db.error = String((err && err.message) || 'DB error').slice(0, 160);
    }

    if (db.ok) {
      await ensureMarketCacheTable(env);
      const [cAcc, cData, cSnap, cEvt, cLog, cCache] = await Promise.all([
        safeCount(env, 'accounts'),
        safeCount(env, 'data'),
        safeCount(env, 'snapshots'),
        safeCount(env, 'events'),
        safeCount(env, 'logs'),
        safeCount(env, 'market_cache'),
      ]);
      counts.accounts = cAcc;
      counts.data = cData;
      counts.snapshots = cSnap;
      counts.events = cEvt;
      counts.logs = cLog;
      counts.marketCache = cCache;

      // 0) 各表 D1 体积占用统计与陈旧缓存数量（>7 天且不含核心成分股）
      const staleCutoff = now - STALE_CACHE_DAYS_DEFAULT * 24 * 60 * 60 * 1000;
      const [bData, bSnap, bCache, bEvt, bLog, staleRow] = await Promise.all([
        safeBytes(env, 'SELECT COALESCE(SUM(LENGTH(value)), 0) AS b FROM data'),
        safeBytes(env, 'SELECT COALESCE(SUM(LENGTH(payload)), 0) AS b FROM snapshots'),
        safeBytes(env, 'SELECT COALESCE(SUM(LENGTH(payload)), 0) AS b FROM market_cache'),
        safeBytes(env, 'SELECT COALESCE(SUM(LENGTH(detail)), 0) AS b FROM events'),
        safeBytes(env, 'SELECT COALESCE(SUM(LENGTH(message) + LENGTH(detail)), 0) AS b FROM logs'),
        env.DB.prepare("SELECT COUNT(*) AS n FROM market_cache WHERE updated_at < ? AND cache_key NOT LIKE 'holdings:v4:%'")
          .bind(staleCutoff).first().catch(() => null),
      ]);
      storage.data = bData;
      storage.snapshots = bSnap;
      storage.marketCache = bCache;
      storage.events = bEvt;
      storage.logs = bLog;
      storage.totalBytes = bData + bSnap + bCache + bEvt + bLog;
      storage.staleCacheCount = Number(staleRow && staleRow.n) || 0;

      // 0b) 多账号总览（数据项 / 快照数 / 占用字节 / 最近登录）
      try {
        const [accRows, dataStats, snapStats] = await Promise.all([
          listAccounts(env),
          env.DB.prepare('SELECT user_id, COUNT(*) AS n, COALESCE(SUM(LENGTH(value)), 0) AS b FROM data GROUP BY user_id').all().catch(() => ({ results: [] })),
          env.DB.prepare('SELECT user_id, COUNT(*) AS n, COALESCE(SUM(LENGTH(payload)), 0) AS b FROM snapshots GROUP BY user_id').all().catch(() => ({ results: [] })),
        ]);
        const dMap = {};
        ((dataStats && dataStats.results) || []).forEach((r) => { dMap[Number(r.user_id)] = { n: Number(r.n) || 0, b: Number(r.b) || 0 }; });
        const sMap = {};
        ((snapStats && snapStats.results) || []).forEach((r) => { sMap[Number(r.user_id)] = { n: Number(r.n) || 0, b: Number(r.b) || 0 }; });
        accounts = (accRows || []).map((row) => {
          const uid = Number(row.id);
          const dm = dMap[uid] || { n: 0, b: 0 };
          const sm = sMap[uid] || { n: 0, b: 0 };
          return {
            id: uid,
            username: row.username,
            name: row.name || '',
            role: row.role || 'member',
            disabled: Number(row.disabled) ? 1 : 0,
            createdAt: Number(row.created_at) || 0,
            lastSeenAt: Number(row.last_seen_at) || 0,
            keys: dm.n,
            snapshots: sm.n,
            bytes: dm.b + sm.b,
          };
        });
      } catch {
        /* 忽略 */
      }

      // 1) 核心 ETF 成分股同步状态（GitHub Actions L1 推送验收）
      try {
        const keys = CORE_HOLDINGS.map((s) => 'holdings:v4:' + s);
        const ph = keys.map(() => '?').join(',');
        const res = await env.DB.prepare(
          `SELECT cache_key, payload, updated_at, source FROM market_cache WHERE cache_key IN (${ph})`,
        ).bind(...keys).all();
        const bySym = {};
        ((res && res.results) || []).forEach((row) => {
          const sym = String(row.cache_key || '').replace('holdings:v4:', '');
          let parsed = null;
          try { parsed = JSON.parse(row.payload); } catch { parsed = null; }
          const list = (parsed && Array.isArray(parsed.list)) ? parsed.list : [];
          const updatedAt = Number(row.updated_at) || 0;
          const ageMs = updatedAt > 0 ? Math.max(0, now - updatedAt) : null;
          bySym[sym] = {
            symbol: sym,
            cacheKey: row.cache_key,
            present: true,
            updatedAt,
            ageMs,
            fresh: ageMs != null && ageMs <= HOLDINGS_FRESH_MS,
            source: row.source || (parsed && parsed.source) || 'unknown',
            asOf: (parsed && parsed.asOf) || '',
            count: list.length,
            top3: list.slice(0, 3).map((x) => `${x.sym} ${Number(x.weight || 0).toFixed(1)}%`),
          };
        });
        CORE_HOLDINGS.forEach((sym) => {
          holdings.push(bySym[sym] || {
            symbol: sym,
            cacheKey: 'holdings:v4:' + sym,
            present: false,
            updatedAt: 0,
            ageMs: null,
            fresh: false,
            source: '',
            asOf: '',
            count: 0,
            top3: [],
          });
        });
      } catch {
        /* 忽略单个统计异常 */
      }

      // 2) market_cache 分类分布 + 最近 24 条
      try {
        const res = await env.DB.prepare(
          'SELECT cache_key, updated_at, source, LENGTH(payload) AS size_bytes FROM market_cache ORDER BY updated_at DESC LIMIT 200',
        ).all();
        const rows = (res && res.results) || [];
        rows.forEach((r) => {
          const cat = classifyCacheKey(r.cache_key);
          cacheSummary[cat] = (cacheSummary[cat] || 0) + 1;
        });
        recentCache = rows.slice(0, 24).map((r) => ({
          key: r.cache_key,
          category: classifyCacheKey(r.cache_key),
          source: r.source || '—',
          updatedAt: Number(r.updated_at) || 0,
          sizeBytes: Number(r.size_bytes) || 0,
        }));
      } catch {
        /* 忽略 */
      }

      // 3) 前端错误日志（logs 表）
      try {
        const res = await env.DB.prepare(
          'SELECT id, ts, version, message, detail, ua FROM logs ORDER BY id DESC LIMIT 30',
        ).all();
        errorLogs = ((res && res.results) || []).map((r) => ({
          id: Number(r.id),
          ts: Number(r.ts) || 0,
          version: r.version || '',
          message: r.message || '',
          detail: r.detail || '',
          ua: r.ua || '',
        }));
      } catch {
        /* logs 表可能尚未创建 */
      }

      // 4) 最近全站活动记录
      try {
        const rows = await recentEvents(env, { limit: 40 });
        events = rows.map((r) => ({
          ts: Number(r.ts) || 0,
          kind: r.kind || '',
          detail: r.detail || '',
          username: r.username || ('#' + r.user_id),
        }));
      } catch {
        /* 忽略 */
      }
    }
  } else {
    db.error = 'D1 未绑定';
  }

  return {
    status: 200,
    body: {
      ok: true,
      build: WORKER_BUILD,
      serverTime: now,
      db,
      secrets,
      counts,
      storage,
      accounts,
      holdings,
      cacheSummary,
      recentCache,
      errorLogs,
      events,
    },
  };
}

async function timedFetch(url, options = {}, timeoutMs = PROBE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const latencyMs = Date.now() - t0;
    return { res, latencyMs, error: null };
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const isTimeout = err && (err.name === 'AbortError' || /abort/i.test(String(err.message || '')));
    return { res: null, latencyMs, error: isTimeout ? `超时 (>${timeoutMs}ms)` : String((err && err.message) || '网络错误').slice(0, 120) };
  } finally {
    clearTimeout(timer);
  }
}

function buildProbeList(env) {
  const finnhubKey = String((env && env.FINNHUB_API_KEY) || '').trim();
  return [
    {
      id: 'yahoo-quote',
      name: 'Yahoo Finance',
      group: '美股行情',
      role: '主源',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://query1.finance.yahoo.com/v8/finance/chart/QQQM?interval=1d&range=1d',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (res.status === 429) return { status: 'warn', httpStatus: 429, latencyMs, sample: '', detail: '触发限流' };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const price = Number(j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta && j.chart.result[0].meta.regularMarketPrice);
        if (!(price > 0)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '返回结构无有效报价' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `QQQM $${price.toFixed(2)}`, detail: latencyMs > 3000 ? '响应偏慢' : '解析正常' };
      },
    },
    {
      id: 'finnhub',
      name: 'Finnhub',
      group: '美股行情',
      role: '兜底',
      run: async () => {
        if (!finnhubKey) return { status: 'unconfigured', httpStatus: 0, latencyMs: 0, sample: '', detail: '未配置 FINNHUB_API_KEY' };
        const { res, latencyMs, error } = await timedFetch(
          `https://finnhub.io/api/v1/quote?symbol=QQQM&token=${encodeURIComponent(finnhubKey)}`,
          { headers: { Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (res.status === 429) return { status: 'warn', httpStatus: 429, latencyMs, sample: '', detail: '触及分钟配额' };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const price = Number(j && j.c);
        if (!(price > 0)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '无有效报价（检查 Key）' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `QQQM $${price.toFixed(2)}`, detail: '官方兜底可用' };
      },
    },
    {
      id: 'eastmoney',
      name: '东方财富',
      group: '美股行情',
      role: '30日兜底',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=105.QQQM&fields1=f1,f2&fields2=f51,f53&klt=101&fqt=1&lmt=5&end=20500101',
          { headers: { 'User-Agent': UA, Referer: 'https://quote.eastmoney.com/' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const klines = j && j.data && Array.isArray(j.data.klines) ? j.data.klines : [];
        if (!klines.length) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '无 K 线数据' };
        const last = String(klines[klines.length - 1]).split(',');
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `QQQM $${Number(last[1] || 0).toFixed(2)}`, detail: `${klines.length} 日线正常` };
      },
    },
    {
      id: 'coingecko',
      name: 'CoinGecko',
      group: '加密行情',
      role: '主源',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (res.status === 429) return { status: 'warn', httpStatus: 429, latencyMs, sample: '', detail: '公共 IP 限流（已有交易所兜底）' };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const p = Number(j && j.bitcoin && j.bitcoin.usd);
        if (!(p > 0)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '无 BTC 报价' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `BTC $${Math.round(p).toLocaleString('en-US')}`, detail: '现货报价正常' };
      },
    },
    {
      id: 'binance-us',
      name: 'Binance.US',
      group: '加密行情',
      role: '兜底 1',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://api.binance.us/api/v3/ticker/24hr?symbol=BTCUSDT',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (res.status === 451 || res.status === 403) return { status: 'warn', httpStatus: res.status, latencyMs, sample: '', detail: '节点地区受限' };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const p = Number(j && j.lastPrice);
        if (!(p > 0)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '无有效报价' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `BTC $${Math.round(p).toLocaleString('en-US')}`, detail: '兜底可用' };
      },
    },
    {
      id: 'kraken',
      name: 'Kraken',
      group: '加密行情',
      role: '兜底 2',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://api.kraken.com/0/public/Ticker?pair=BTCUSD',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const firstKey = j && j.result && Object.keys(j.result)[0];
        const p = Number(firstKey && j.result[firstKey] && j.result[firstKey].c && j.result[firstKey].c[0]);
        if (!(p > 0)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '返回结构异常' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `BTC $${Math.round(p).toLocaleString('en-US')}`, detail: '兜底可用' };
      },
    },
    {
      id: 'coinbase',
      name: 'Coinbase',
      group: '加密行情',
      role: '兜底 3',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://api.exchange.coinbase.com/products/BTC-USD/stats',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const p = Number(j && j.last);
        if (!(p > 0)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '返回结构异常' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `BTC $${Math.round(p).toLocaleString('en-US')}`, detail: '兜底可用' };
      },
    },
    {
      id: 'yahoo-fx',
      name: 'Yahoo 汇率',
      group: '汇率',
      role: '主源',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://query1.finance.yahoo.com/v8/finance/chart/CNY%3DX?interval=1d&range=5d',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const rate = Number(j && j.chart && j.chart.result && j.chart.result[0] && j.chart.result[0].meta && j.chart.result[0].meta.regularMarketPrice);
        if (!(rate > 4 && rate < 12)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '汇率值异常' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `USD/CNY ${rate.toFixed(4)}`, detail: '主汇率源正常' };
      },
    },
    {
      id: 'er-api',
      name: 'Open ER-API',
      group: '汇率',
      role: '兜底',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://open.er-api.com/v6/latest/USD',
          { headers: { Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const rate = Number(j && j.rates && j.rates.CNY);
        if (!(rate > 4 && rate < 12)) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: '无有效 CNY 汇率' };
        return { status: latencyMs > 3000 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `USD/CNY ${rate.toFixed(4)}`, detail: '汇率兜底可用' };
      },
    },
    {
      id: 'stockanalysis',
      name: 'StockAnalysis',
      group: '成分股与市值',
      role: 'Worker 回源',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://stockanalysis.com/etf/qqqm/holdings/',
          { headers: { 'User-Agent': UA, Accept: 'text/html' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (res.status === 429 || res.status === 403) {
          return { status: 'warn', httpStatus: res.status, latencyMs, sample: '', detail: 'CF 出口受限（已有 GitHub Actions → D1 每日直推）' };
        }
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const text = await res.text();
        const hasRows = /NVDA|AAPL|MSFT/.test(text);
        if (!hasRows) return { status: 'warn', httpStatus: res.status, latencyMs, sample: '', detail: '页面未含预期成分股' };
        return { status: latencyMs > 3500 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: 'QQQM 榜单可读', detail: '直连正常' };
      },
    },
    {
      id: 'nasdaq',
      name: 'Nasdaq API',
      group: '成分股与市值',
      role: '市值补充',
      run: async () => {
        const { res, latencyMs, error } = await timedFetch(
          'https://api.nasdaq.com/api/quote/AAPL/summary?assetclass=stocks',
          { headers: { 'User-Agent': UA, Accept: 'application/json' } },
        );
        if (error) return { status: 'error', httpStatus: 0, latencyMs, sample: '', detail: error };
        if (res.status === 403 || res.status === 429) return { status: 'warn', httpStatus: res.status, latencyMs, sample: '', detail: '节点受限' };
        if (!res.ok) return { status: 'error', httpStatus: res.status, latencyMs, sample: '', detail: `HTTP ${res.status}` };
        const j = await res.json().catch(() => null);
        const cap = j && j.data && j.data.summaryData && j.data.summaryData.MarketCap && j.data.summaryData.MarketCap.value;
        if (!cap) return { status: 'warn', httpStatus: res.status, latencyMs, sample: '', detail: '未返回市值字段' };
        return { status: latencyMs > 3500 ? 'warn' : 'ok', httpStatus: res.status, latencyMs, sample: `AAPL ${cap}`, detail: '接口正常' };
      },
    },
  ];
}

/** 按需实测探针：支持测全部或传 { id } 单测一条，避免平时消耗上游额度。 */
export async function handleAdminProbe(request, env) {
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const targetId = String((body && body.id) || '').trim();
  const list = buildProbeList(env);
  const selected = targetId ? list.filter((p) => p.id === targetId) : list;
  if (targetId && !selected.length) {
    return { status: 400, body: { ok: false, error: 'Unknown probe id' } };
  }
  const results = await Promise.all(selected.map(async (item) => {
    try {
      const r = await item.run();
      return { id: item.id, name: item.name, group: item.group, role: item.role, ...r };
    } catch (err) {
      return {
        id: item.id,
        name: item.name,
        group: item.group,
        role: item.role,
        status: 'error',
        httpStatus: 0,
        latencyMs: 0,
        sample: '',
        detail: String((err && err.message) || 'Probe failed').slice(0, 120),
      };
    }
  }));
  const summary = {
    total: results.length,
    ok: results.filter((r) => r.status === 'ok').length,
    warn: results.filter((r) => r.status === 'warn').length,
    error: results.filter((r) => r.status === 'error').length,
    unconfigured: results.filter((r) => r.status === 'unconfigured').length,
  };
  return { status: 200, body: { ok: true, checkedAt: Date.now(), summary, results } };
}

/** 清理 D1 market_cache（单条 key、按前缀、清理 N 天前旧缓存或全量）。 */
export async function handleAdminCacheClear(request, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  await ensureMarketCacheTable(env);
  const key = String((body && body.key) || '').trim();
  const prefix = String((body && body.prefix) || '').trim();
  const staleDays = Number(body && body.staleDays);
  const all = Boolean(body && body.all);

  let res = null;
  if (key) {
    res = await env.DB.prepare('DELETE FROM market_cache WHERE cache_key = ?').bind(key).run();
  } else if (Number.isFinite(staleDays) && staleDays >= 1 && staleDays <= 365) {
    const cutoff = Date.now() - Math.floor(staleDays) * 24 * 60 * 60 * 1000;
    res = await env.DB.prepare("DELETE FROM market_cache WHERE updated_at < ? AND cache_key NOT LIKE 'holdings:v4:%'").bind(cutoff).run();
  } else if (prefix && /^[a-z0-9:_-]{2,32}$/i.test(prefix)) {
    res = await env.DB.prepare('DELETE FROM market_cache WHERE cache_key LIKE ?').bind(prefix + '%').run();
  } else if (all) {
    res = await env.DB.prepare('DELETE FROM market_cache').run();
  } else {
    return { status: 400, body: { ok: false, error: 'Missing key, prefix, staleDays, or all' } };
  }
  const deleted = Number(res && res.meta && res.meta.changes) || 0;
  return { status: 200, body: { ok: true, deleted } };
}

function formatCapShort(v) {
  const n = Number(v);
  if (!(n > 0)) return '—';
  if (n >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(1) + 'B';
  return '$' + Math.round(n / 1e6) + 'M';
}

/** 自家业务接口端到端自检：直接调用真实 Worker handler，验证全链路与兜底命中层。 */
export async function handleAdminSelfTest(env, bg) {
  const makeReq = (path) => {
    const u = new URL('https://self-test.internal' + path);
    return { req: new Request(u.toString(), { method: 'GET' }), url: u };
  };
  const checks = [
    {
      id: 'api-price',
      endpoint: '/api/price',
      name: '核心标的日线',
      run: async () => {
        const { req, url } = makeReq('/api/price?symbol=QQQM&range=1mo');
        const r = await handlePrice(req, url, env, bg);
        const b = (r && r.body) || {};
        const chartRes = b && b.data && b.data.chart && b.data.chart.result && b.data.chart.result[0];
        const price = Number(chartRes && chartRes.meta && chartRes.meta.regularMarketPrice);
        const histLen = Array.isArray(chartRes && chartRes.timestamp) ? chartRes.timestamp.length : 0;
        if (r.status !== 200 || !b.ok || !(price > 0)) {
          return { status: 'error', httpStatus: r.status || 500, source: '—', layer: '失败', stale: false, sample: '', detail: b.error || `HTTP ${r.status}` };
        }
        const isStale = Boolean(b.stale);
        return {
          status: isStale ? 'degraded' : 'ok',
          httpStatus: r.status,
          source: 'yahoo',
          layer: isStale ? 'D1 LKG 兜底' : '实时/边缘缓存',
          stale: isStale,
          sample: `QQQM $${price.toFixed(2)} · ${histLen} 日线`,
          detail: isStale ? '已回落 D1 历史快照' : '返回完整',
        };
      },
    },
    {
      id: 'api-quotes',
      endpoint: '/api/quotes',
      name: '批量行情（股+币）',
      run: async () => {
        const syms = ['QQQM', 'VGT', 'SMH', 'BTC'];
        const { req, url } = makeReq('/api/quotes?symbols=' + syms.join(','));
        const r = await handleQuotes(req, url, env, bg);
        const b = (r && r.body) || {};
        const q = b.quotes || {};
        const hits = syms.filter((s) => q[s] && Number(q[s].price) > 0);
        const staleHits = hits.filter((s) => q[s].stale);
        const sources = Array.from(new Set(hits.map((s) => q[s].source || 'unknown')));
        if (r.status !== 200 || hits.length === 0) {
          return { status: 'error', httpStatus: r.status || 500, source: '—', layer: '失败', stale: false, sample: '0/4 命中', detail: b.error || '未返回任何报价' };
        }
        const btcPrice = q.BTC && Number(q.BTC.price) > 0 ? `BTC $${Math.round(q.BTC.price).toLocaleString('en-US')}` : 'BTC 缺失';
        const degraded = hits.length < syms.length || staleHits.length > 0;
        return {
          status: degraded ? 'degraded' : 'ok',
          httpStatus: r.status,
          source: sources.join(' + '),
          layer: staleHits.length ? `含 ${staleHits.length} 项 LKG` : '实时/兜底链',
          stale: staleHits.length > 0,
          sample: `${hits.length}/${syms.length} 命中 · ${btcPrice}`,
          detail: hits.length < syms.length ? `缺失 ${(b.missing || []).join('/')}` : '美股与加密链路全部命中',
        };
      },
    },
    {
      id: 'api-holdings',
      endpoint: '/api/holdings',
      name: 'ETF 成分股 Top 25',
      run: async () => {
        const { req, url } = makeReq('/api/holdings?symbol=QQQM');
        const r = await handleHoldings(req, url, env, bg);
        const b = (r && r.body) || {};
        const list = Array.isArray(b.list) ? b.list : [];
        if (r.status !== 200 || !list.length) {
          return { status: 'error', httpStatus: r.status || 500, source: b.source || '—', layer: '失败', stale: false, sample: '', detail: b.error || '榜单为空' };
        }
        const isStatic = b.source === 'static';
        const isStale = Boolean(b.stale) || isStatic;
        const layer = isStatic ? 'L4 静态快照' : (b.stale ? 'L3 D1 过期兜底' : 'L1/L2 新鲜榜单');
        return {
          status: isStale ? 'degraded' : 'ok',
          httpStatus: r.status,
          source: b.source || 'unknown',
          layer,
          stale: isStale,
          sample: `QQQM ${list.length} 只 · ${b.asOf || '—'}`,
          detail: isStatic ? '当前使用静态兜底' : '榜单完整可用',
        };
      },
    },
    {
      id: 'api-fx',
      endpoint: '/api/fx',
      name: 'USD/CNY 汇率',
      run: async () => {
        const { req, url } = makeReq('/api/fx');
        const r = await handleFx(req, url, env, bg);
        const b = (r && r.body) || {};
        const rate = Number(b.rate);
        if (r.status !== 200 || !(rate > 4 && rate < 12)) {
          return { status: 'error', httpStatus: r.status || 500, source: b.source || '—', layer: '失败', stale: false, sample: '', detail: b.error || '无有效汇率' };
        }
        const isStale = Boolean(b.stale);
        return {
          status: isStale ? 'degraded' : 'ok',
          httpStatus: r.status,
          source: b.source || 'yahoo',
          layer: isStale ? 'D1 LKG 兜底' : '实时/缓存',
          stale: isStale,
          sample: `USD/CNY ${rate.toFixed(4)}`,
          detail: isStale ? '使用缓存汇率兜底' : '实时汇率正常',
        };
      },
    },
    {
      id: 'api-marketcap',
      endpoint: '/api/marketcap',
      name: '公司市值查询',
      run: async () => {
        const { req, url } = makeReq('/api/marketcap?symbols=AAPL,NVDA');
        const r = await handleMarketCap(req, url, env, bg);
        const b = (r && r.body) || {};
        const caps = b.caps || {};
        const aapl = Number(caps.AAPL);
        const nvda = Number(caps.NVDA);
        const hits = (aapl > 0 ? 1 : 0) + (nvda > 0 ? 1 : 0);
        if (r.status !== 200 || hits === 0) {
          return { status: 'error', httpStatus: r.status || 500, source: b.source || '—', layer: '失败', stale: false, sample: '', detail: b.error || '未返回市值' };
        }
        const degraded = hits < 2 || Boolean(b.stale);
        return {
          status: degraded ? 'degraded' : 'ok',
          httpStatus: r.status,
          source: b.source || 'stockanalysis',
          layer: b.stale ? 'D1 LKG 兜底' : '实时/缓存',
          stale: Boolean(b.stale),
          sample: `AAPL ${formatCapShort(aapl)} · NVDA ${formatCapShort(nvda)}`,
          detail: hits < 2 ? '部分标的缺失' : '市值数据完整',
        };
      },
    },
  ];

  const results = await Promise.all(checks.map(async (item) => {
    const t0 = Date.now();
    try {
      const r = await item.run();
      return { id: item.id, endpoint: item.endpoint, name: item.name, latencyMs: Date.now() - t0, ...r };
    } catch (err) {
      return {
        id: item.id,
        endpoint: item.endpoint,
        name: item.name,
        status: 'error',
        httpStatus: 500,
        latencyMs: Date.now() - t0,
        source: '—',
        layer: '异常',
        stale: false,
        sample: '',
        detail: String((err && err.message) || 'Self-test failed').slice(0, 120),
      };
    }
  }));

  return {
    status: 200,
    body: {
      ok: true,
      checkedAt: Date.now(),
      summary: {
        total: results.length,
        ok: results.filter((r) => r.status === 'ok').length,
        degraded: results.filter((r) => r.status === 'degraded').length,
        error: results.filter((r) => r.status === 'error').length,
      },
      results,
    },
  };
}

/** 强制下线指定账号（递增 token_version，所有旧设备会话立刻失效）。 */
export async function handleAdminAccountKick(request, env, me) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  const targetId = Number(body && body.id);
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  if (me && Number(me.id) === targetId) return { status: 400, body: { ok: false, error: 'cannot kick self' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };
  await bumpTokenVersion(env, target.id);
  return { status: 200, body: { ok: true, id: Number(target.id), username: target.username } };
}

/** ① 单标的实时透视调试器：并发查实时报价、市值与 D1 缓存状态。 */
export async function handleAdminInspect(request, env, bg) {
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  const sym = String((body && body.symbol) || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.\-=]{0,11}$/.test(sym)) {
    return { status: 400, body: { ok: false, error: '代码格式不正确（如 QQQM / NVDA / BTC）' } };
  }
  const t0 = Date.now();
  const qUrl = new URL('https://inspect.internal/api/quotes?symbols=' + encodeURIComponent(sym));
  const cUrl = new URL('https://inspect.internal/api/marketcap?symbols=' + encodeURIComponent(sym));

  const readCacheRows = async () => {
    if (!hasDb(env)) return [];
    try {
      await ensureMarketCacheTable(env);
      const keys = ['quote:' + sym, 'mcap:' + sym, 'holdings:v4:' + sym];
      const ph = keys.map(() => '?').join(',');
      const res = await env.DB.prepare(
        `SELECT cache_key, updated_at, source, LENGTH(payload) AS size_bytes FROM market_cache WHERE cache_key IN (${ph})`,
      ).bind(...keys).all();
      return ((res && res.results) || []).map((r) => ({
        key: r.cache_key,
        source: r.source || '—',
        updatedAt: Number(r.updated_at) || 0,
        sizeBytes: Number(r.size_bytes) || 0,
      }));
    } catch {
      return [];
    }
  };

  const [qRes, cRes, cacheRows] = await Promise.all([
    handleQuotes(new Request(qUrl.toString()), qUrl, env, bg).catch(() => ({ status: 500, body: {} })),
    handleMarketCap(new Request(cUrl.toString()), cUrl, env, bg).catch(() => ({ status: 500, body: {} })),
    readCacheRows(),
  ]);

  const qBody = (qRes && qRes.body) || {};
  const qData = (qBody.quotes && qBody.quotes[sym]) || null;
  const cBody = (cRes && cRes.body) || {};
  const capVal = (cBody.caps && Number(cBody.caps[sym])) || 0;

  return {
    status: 200,
    body: {
      ok: true,
      symbol: sym,
      latencyMs: Date.now() - t0,
      quote: qData ? {
        price: Number(qData.price) || 0,
        changePct: qData.changePct != null ? Number(qData.changePct) : null,
        currency: qData.currency || 'USD',
        source: qData.source || '—',
        stale: Boolean(qData.stale),
        asOf: Number(qData.asOf) || 0,
        crypto: Boolean(qData.crypto),
      } : null,
      quoteStatus: qData ? 'ok' : (Array.isArray(qBody.invalid) && qBody.invalid.includes(sym) ? 'invalid' : 'missing'),
      marketCap: capVal > 0 ? {
        value: capVal,
        formatted: formatCapShort(capVal),
        source: cBody.source || '—',
        stale: Boolean(cBody.stale),
      } : null,
      cacheRows,
    },
  };
}

/** ② 一键强制回源刷新 ETF 成分股 Top 25 并写入 D1。 */
export async function handleAdminHoldingsRefresh(request, env, bg) {
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const single = String((body && body.symbol) || '').trim().toUpperCase();
  const targets = single ? [single] : CORE_HOLDINGS.slice();
  for (const s of targets) {
    if (!CORE_HOLDINGS.includes(s)) return { status: 400, body: { ok: false, error: 'Unsupported ETF: ' + s } };
  }
  const results = await Promise.all(targets.map(async (sym) => {
    const t0 = Date.now();
    try {
      const u = new URL('https://refresh.internal/api/holdings?symbol=' + sym);
      const r = await handleHoldings(new Request(u.toString()), u, env, bg, { force: true });
      const b = (r && r.body) || {};
      const count = Array.isArray(b.list) ? b.list.length : 0;
      const refreshed = r.status === 200 && count >= 15 && b.source !== 'static' && !b.stale;
      return {
        symbol: sym,
        status: refreshed ? 'ok' : (count > 0 ? 'fallback' : 'error'),
        source: b.source || '—',
        count,
        asOf: b.asOf || '',
        stale: Boolean(b.stale),
        latencyMs: Date.now() - t0,
      };
    } catch (err) {
      return {
        symbol: sym,
        status: 'error',
        source: '—',
        count: 0,
        asOf: '',
        stale: false,
        latencyMs: Date.now() - t0,
        detail: String((err && err.message) || 'Refresh failed').slice(0, 120),
      };
    }
  }));
  return { status: 200, body: { ok: true, refreshedAt: Date.now(), results } };
}

/** ③ 全库一键运维备份导出（严格脱敏：绝不导出 pass_hash / salt / 密钥）。 */
export async function handleAdminExport(env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  const [accRows, dataRes, snapRes, holdRes] = await Promise.all([
    listAccounts(env),
    env.DB.prepare('SELECT user_id, key, value, updated_at FROM data ORDER BY user_id, key').all().catch(() => ({ results: [] })),
    env.DB.prepare('SELECT id, user_id, summary, reason, created_at, payload FROM snapshots ORDER BY user_id, created_at DESC').all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT cache_key, source, updated_at, payload FROM market_cache WHERE cache_key LIKE 'holdings:v4:%'").all().catch(() => ({ results: [] })),
  ]);
  const accounts = (accRows || []).map((a) => ({
    id: Number(a.id),
    username: a.username,
    name: a.name || '',
    role: a.role || 'member',
    disabled: Number(a.disabled) ? 1 : 0,
    createdAt: Number(a.created_at) || 0,
    lastSeenAt: Number(a.last_seen_at) || 0,
  }));
  const dataByUser = {};
  ((dataRes && dataRes.results) || []).forEach((r) => {
    const uid = String(r.user_id);
    if (!dataByUser[uid]) dataByUser[uid] = {};
    try { dataByUser[uid][r.key] = { value: JSON.parse(r.value), updatedAt: Number(r.updated_at) || 0 }; }
    catch { dataByUser[uid][r.key] = { value: r.value, updatedAt: Number(r.updated_at) || 0 }; }
  });
  const snapshotsByUser = {};
  ((snapRes && snapRes.results) || []).forEach((r) => {
    const uid = String(r.user_id);
    if (!snapshotsByUser[uid]) snapshotsByUser[uid] = [];
    let payload = null;
    try { payload = JSON.parse(r.payload); } catch { payload = r.payload; }
    snapshotsByUser[uid].push({
      id: Number(r.id),
      reason: r.reason || '',
      summary: r.summary || '',
      createdAt: Number(r.created_at) || 0,
      payload,
    });
  });
  const holdingsCache = {};
  ((holdRes && holdRes.results) || []).forEach((r) => {
    let payload = null;
    try { payload = JSON.parse(r.payload); } catch { payload = null; }
    holdingsCache[r.cache_key] = { source: r.source || '', updatedAt: Number(r.updated_at) || 0, payload };
  });
  return {
    status: 200,
    body: {
      ok: true,
      format: 'wealth-admin-backup-v1',
      build: WORKER_BUILD,
      exportedAt: Date.now(),
      accounts,
      dataByUser,
      snapshotsByUser,
      holdingsCache,
    },
  };
}

/** ④ 查看指定账号的云端快照摘要列表（主账号运维排查用）。 */
export async function handleAdminAccountSnapshots(url, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  const targetId = Number(url.searchParams.get('id'));
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };
  const res = await listSnapshots(env, target.id, 10);
  if (res.status !== 200) return res;
  return {
    status: 200,
    body: {
      ok: true,
      userId: Number(target.id),
      username: target.username,
      snapshots: (res.body && res.body.snapshots) || [],
    },
  };
}

/** ⑤ 成员详情透视：注册时间、最近登录设备、会话版本、账本汇总计数（不返回隐私明细）、快照与最近 5 条活动。 */
export async function handleAdminAccountDetail(url, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  const targetId = Number(url.searchParams.get('id'));
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };

  const [dataRes, snapsRes, evRows] = await Promise.all([
    env.DB.prepare('SELECT key, value FROM data WHERE user_id = ?').bind(target.id).all().catch(() => ({ results: [] })),
    listSnapshots(env, target.id, 10),
    recentEvents(env, { userId: target.id, limit: 15 }).catch(() => []),
  ]);

  const rows = (dataRes && dataRes.results) || [];
  let bytes = 0;
  let trades = 0;
  let cashLog = 0;
  let watchlist = 0;
  rows.forEach((r) => {
    const val = String(r.value || '');
    bytes += val.length;
    if (r.key === 'trades') {
      try { const arr = JSON.parse(val); if (Array.isArray(arr)) trades = arr.length; } catch { /* 忽略 */ }
    } else if (r.key === 'cashLog') {
      try { const arr = JSON.parse(val); if (Array.isArray(arr)) cashLog = arr.length; } catch { /* 忽略 */ }
    } else if (r.key === 'watchlist') {
      try { const arr = JSON.parse(val); if (Array.isArray(arr)) watchlist = arr.length; } catch { /* 忽略 */ }
    }
  });

  const loginEv = (evRows || []).find((e) => e.kind === 'login');
  const recent = (evRows || []).slice(0, 5).map((e) => ({
    ts: Number(e.ts) || 0,
    kind: e.kind || '',
    detail: e.detail || '',
  }));

  return {
    status: 200,
    body: {
      ok: true,
      account: {
        id: Number(target.id),
        username: target.username,
        name: target.name || '',
        role: target.role || 'member',
        disabled: Number(target.disabled) ? 1 : 0,
        createdAt: Number(target.created_at) || 0,
        lastSeenAt: Number(target.last_seen_at) || 0,
        tokenVersion: Number(target.token_version) || 0,
        lastDevice: (loginEv && loginEv.detail) || '',
        lastLoginAt: (loginEv && Number(loginEv.ts)) || 0,
      },
      ledger: {
        keys: rows.length,
        bytes,
        trades,
        cashLog,
        watchlist,
      },
      snapshots: (snapsRes && snapsRes.status === 200 && snapsRes.body && snapsRes.body.snapshots) || [],
      recentEvents: recent,
    },
  };
}

/** ⑥ 一键「重置账本」：保留账号与密码，先自动存一份云端快照兜底，再清空该账号在 data 表的云端数据。 */
export async function handleAdminAccountReset(request, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  const targetId = Number(body && body.id);
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };

  let snap = null;
  try {
    snap = await saveSnapshot(env, target.id, 'admin-reset');
  } catch {
    return { status: 502, body: { ok: false, error: '快照保存失败，已中止重置以保护数据' } };
  }
  const delRes = await env.DB.prepare('DELETE FROM data WHERE user_id = ?').bind(target.id).run();
  const deletedKeys = Number(delRes && delRes.meta && delRes.meta.changes) || 0;
  return {
    status: 200,
    body: {
      ok: true,
      id: Number(target.id),
      username: target.username,
      snapshotSaved: Boolean(snap),
      snapshotId: snap ? snap.id : null,
      deletedKeys,
    },
  };
}

/** ⑦ 单账号数据救生舱：导出单账号完整云端账本 JSON（不删号，绝不含密码信息）。 */
export async function handleAdminAccountExport(url, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  const targetId = Number(url.searchParams.get('id'));
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };
  const { results } = await env.DB.prepare('SELECT key, value, updated_at FROM data WHERE user_id = ?').bind(target.id).all();
  const data = {};
  (results || []).forEach((row) => {
    try { data[row.key] = JSON.parse(row.value); } catch { data[row.key] = row.value; }
  });
  return {
    status: 200,
    body: {
      ok: true,
      userId: Number(target.id),
      username: target.username,
      name: target.name || '',
      exportedAt: Date.now(),
      data,
    },
  };
}

/** ⑧ 单账号数据救生舱：手动立即为指定账号打一份云端快照。 */
export async function handleAdminAccountSnapshot(request, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  const targetId = Number(body && body.id);
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };
  const snap = await saveSnapshot(env, target.id, 'admin-manual');
  if (!snap) return { status: 400, body: { ok: false, error: '该账号暂无云端数据，无需快照' } };
  return { status: 200, body: { ok: true, username: target.username, snapshot: snap } };
}

/** ⑨ 单账号数据救生舱：帮指定账号从某份云端快照一键恢复。 */
export async function handleAdminAccountRestore(request, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  const targetId = Number(body && body.id);
  const snapshotId = Number(body && body.snapshotId);
  if (!Number.isFinite(targetId) || targetId <= 0) return { status: 400, body: { ok: false, error: 'Invalid account id' } };
  if (!Number.isFinite(snapshotId) || snapshotId <= 0) return { status: 400, body: { ok: false, error: 'Invalid snapshot id' } };
  const target = await findAccountById(env, targetId);
  if (!target) return { status: 404, body: { ok: false, error: 'not found' } };
  const res = await restoreSnapshot(env, target.id, snapshotId);
  if (res.status !== 200) return res;
  return { status: 200, body: Object.assign({}, res.body, { username: target.username }) };
}

/** 清空前端错误日志（logs 表）。 */
export async function handleAdminLogsClear(env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  try {
    const res = await env.DB.prepare('DELETE FROM logs').run();
    const deleted = Number(res && res.meta && res.meta.changes) || 0;
    return { status: 200, body: { ok: true, deleted } };
  } catch {
    return { status: 200, body: { ok: true, deleted: 0 } };
  }
}
