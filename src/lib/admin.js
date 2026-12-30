// 主账号专属系统诊断接口：D1 状态、密钥就绪度、上游 API 实时探针、D1 缓存水位、前端报错日志。
// 所有函数均在 worker.js 经过 activeAccount + role === 'owner' 校验后才可调用。
import { ensureMarketCacheTable } from './market-cache.js';
import { recentEvents } from './events.js';

const PROBE_TIMEOUT_MS = 5500;
const HOLDINGS_FRESH_MS = 72 * 60 * 60 * 1000;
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
  const holdings = [];
  const cacheSummary = { holdings: 0, quote: 0, fx: 0, price: 0, marketcap: 0, other: 0 };
  let recentCache = [];
  let errorLogs = [];
  let events = [];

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
        const rows = await recentEvents(env, { limit: 20 });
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
      serverTime: now,
      db,
      secrets,
      counts,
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

/** 清理 D1 market_cache（单条 key、按前缀或全量）。 */
export async function handleAdminCacheClear(request, env) {
  if (!hasDb(env)) return { status: 503, body: { ok: false, error: 'DB unavailable' } };
  let body = {};
  try { body = await request.json(); } catch { return { status: 400, body: { ok: false, error: 'Invalid JSON' } }; }
  await ensureMarketCacheTable(env);
  const key = String((body && body.key) || '').trim();
  const prefix = String((body && body.prefix) || '').trim();
  const all = Boolean(body && body.all);

  let res = null;
  if (key) {
    res = await env.DB.prepare('DELETE FROM market_cache WHERE cache_key = ?').bind(key).run();
  } else if (prefix && /^[a-z0-9:_-]{2,32}$/i.test(prefix)) {
    res = await env.DB.prepare('DELETE FROM market_cache WHERE cache_key LIKE ?').bind(prefix + '%').run();
  } else if (all) {
    res = await env.DB.prepare('DELETE FROM market_cache').run();
  } else {
    return { status: 400, body: { ok: false, error: 'Missing key, prefix, or all' } };
  }
  const deleted = Number(res && res.meta && res.meta.changes) || 0;
  return { status: 200, body: { ok: true, deleted } };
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
