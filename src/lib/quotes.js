// 观察列表与 ETF 前十大构成股的行情代理。
// 股票/ETF：Yahoo chart（server 端拉，绕开浏览器 CORS）；加密：CoinGecko 现货；金价：COMEX 黄金期货（GC=F）。
// 只读公开接口：结果只在 isolate 内存里缓存（行情 60 秒、持仓 6 小时），不落库、不影响同步数据。
import { STATIC_HOLDINGS, HOLDINGS_SYMBOLS } from './holdings-static.js';
import { edgeGetJson, edgePutJson } from './edge-cache.js';
import { lkgGet, lkgGetMany, lkgPut, lkgPutMany, runBg } from './market-cache.js';

const LKG_QUOTE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const LKG_HOLDINGS_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

// 观察列表(15) + 两张榜单去重后约 28-30 个：上限给到 40，别再把尾部代码丢掉
const MAX_SYMBOLS = 40;
const QUOTE_TTL = 60 * 1000;
const HOLDINGS_TTL = 6 * 60 * 60 * 1000;
// 平日每交易日由 GitHub Actions 刷新 D1；72 小时窗口覆盖周末休市，避免周末误触发 Workers 回源限流
const HOLDINGS_D1_FRESH_MS = 72 * 60 * 60 * 1000;
const HOLDINGS_CACHE_PREFIX = 'holdings:v4:';
const STOCK_RE = /^[A-Z][A-Z0-9.\-=]{0,9}$/;
// 纯代码（字母/数字，不带 . - = 后缀）：按股票查不到时，再用「CODE-USD」当加密现货补查一次
const PLAIN_RE = /^[A-Z0-9]{1,10}$/;
// 用户自己写全的加密交易对（SUI-USD / 1INCH-USD）也当加密现货处理
const CRYPTO_PAIR_RE = /^[A-Z0-9]{1,6}-USD$/;

// 加密：现货代码 → Yahoo 交易对（主源，和股票同一条通路）。
// 关键：这张表里的代码**优先当币**——XRP / LINK / LTC / TRX / ATOM / NEAR 在 Yahoo 上都有同名美股或 ETF，
// 不加 -USD 就会拿到错的标的（XRP 会命中 Bitwise XRP ETF、LTC 会命中 LTC Properties）。
// 只有与知名美股重名的 SUI(太阳社区) / STX(希捷) / DASH(DoorDash) 故意不收录：纯代码仍归股票，要查币写 CODE-USD。
export const CRYPTO_PAIRS = {
  BTC: 'BTC-USD',
  ETH: 'ETH-USD',
  BNB: 'BNB-USD',
  HYPE: 'HYPE32196-USD',
  SOL: 'SOL-USD',
  XRP: 'XRP-USD',
  DOGE: 'DOGE-USD',
  ADA: 'ADA-USD',
  AVAX: 'AVAX-USD',
  LINK: 'LINK-USD',
  LTC: 'LTC-USD',
  DOT: 'DOT-USD',
  TRX: 'TRX-USD',
  XLM: 'XLM-USD',
  TON: 'TON-USD',
  BCH: 'BCH-USD',
  ETC: 'ETC-USD',
  UNI: 'UNI-USD',
  ATOM: 'ATOM-USD',
  NEAR: 'NEAR-USD',
  APT: 'APT-USD',
  ARB: 'ARB-USD',
  OP: 'OP-USD',
  FIL: 'FIL-USD',
  HBAR: 'HBAR-USD',
  ICP: 'ICP-USD',
  ALGO: 'ALGO-USD',
  VET: 'VET-USD',
  AAVE: 'AAVE-USD',
  INJ: 'INJ-USD',
  SEI: 'SEI-USD',
  TIA: 'TIA-USD',
  TAO: 'TAO-USD',
  KAS: 'KAS-USD',
  GRT: 'GRT-USD',
  SAND: 'SAND-USD',
  MANA: 'MANA-USD',
  CRV: 'CRV-USD',
  MKR: 'MKR-USD',
  LDO: 'LDO-USD',
  ENS: 'ENS-USD',
  WLD: 'WLD-USD',
  ENA: 'ENA-USD',
  ONDO: 'ONDO-USD',
  JUP: 'JUP-USD',
  BONK: 'BONK-USD',
  WIF: 'WIF-USD',
  PYTH: 'PYTH-USD',
  POL: 'POL-USD',
  RUNE: 'RUNE-USD',
  SHIB: 'SHIB-USD',
  PEPE: 'PEPE-USD',
  CRO: 'CRO-USD',
  ZEC: 'ZEC-USD',
  XMR: 'XMR-USD',
  EOS: 'EOS-USD',
  FLOW: 'FLOW-USD',
  CHZ: 'CHZ-USD',
  GALA: 'GALA-USD',
  IMX: 'IMX-USD',
  AXS: 'AXS-USD',
  THETA: 'THETA-USD',
  RENDER: 'RENDER-USD',
};

// 加密兜底源：CoinGecko（Cloudflare 出口有时会被限流，所以放在 Yahoo 之后）
export const CRYPTO_IDS = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  BNB: 'binancecoin',
  HYPE: 'hyperliquid',
  SOL: 'solana',
  XRP: 'ripple',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  LTC: 'litecoin',
  DOT: 'polkadot',
  TRX: 'tron',
  XLM: 'stellar',
  TON: 'the-open-network',
  BCH: 'bitcoin-cash',
  ETC: 'ethereum-classic',
  UNI: 'uniswap',
  ATOM: 'cosmos',
  NEAR: 'near',
  APT: 'aptos',
  ARB: 'arbitrum',
  OP: 'optimism',
  FIL: 'filecoin',
  HBAR: 'hedera-hashgraph',
  ICP: 'internet-computer',
  ALGO: 'algorand',
  VET: 'vechain',
  AAVE: 'aave',
  INJ: 'injective-protocol',
  SEI: 'sei-network',
  TIA: 'celestia',
  TAO: 'bittensor',
  KAS: 'kaspa',
  GRT: 'the-graph',
  SAND: 'the-sandbox',
  MANA: 'decentraland',
  CRV: 'curve-dao-token',
  MKR: 'maker',
  LDO: 'lido-dao',
  ENS: 'ethereum-name-service',
  WLD: 'worldcoin-wld',
  ENA: 'ethena',
  ONDO: 'ondo-finance',
  JUP: 'jupiter-exchange-solana',
  BONK: 'bonk',
  WIF: 'dogwifcoin',
  PYTH: 'pyth-network',
  POL: 'polygon-ecosystem-token',
  RUNE: 'thorchain',
  SHIB: 'shiba-inu',
  PEPE: 'pepe',
  CRO: 'crypto-com-chain',
  ZEC: 'zcash',
  XMR: 'monero',
  EOS: 'eos',
  FLOW: 'flow',
  CHZ: 'chiliz',
  GALA: 'gala',
  IMX: 'immutable-x',
  AXS: 'axie-infinity',
  THETA: 'theta-token',
  RENDER: 'render-token',
};

// 金价：Yahoo 的 GC=F（COMEX 黄金期货，美元/盎司）最接近"金价"
export const GOLD_QUOTE = 'GC=F';

// 别名：用户/榜单用的显示代码 → 行情源里真实存在的代码
// （GOLD 是我们给"金价"起的别名；SKHYV 是 VanEck 榜单里的内部简称，韩交所代码是 000660.KS）
export const QUOTE_ALIAS = {
  GOLD: 'GC=F',
  SKHYV: '000660.KS',
};

const stockCache = new Map();
const cryptoCache = new Map();
const holdingsCache = new Map();

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

async function fetchJson(url, timeoutMs, extraHeaders) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: Object.assign({ 'User-Agent': 'Mozilla/5.0', Accept: 'application/json,text/html;q=0.9' }, extraHeaders || {}),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return { ok: true, text: await response.text() };
  } catch (error) {
    return { ok: false, error: error.name === 'AbortError' ? 'Timeout' : error.message };
  } finally {
    clearTimeout(timer);
  }
}

/** Finnhub 免费官方美股备源解析（仅当 Cloudflare Secrets 配置了 FINNHUB_API_KEY 时启用）。 */
export function parseFinnhubQuote(text, symbol) {
  let row;
  try { row = JSON.parse(text); } catch { return null; }
  const price = num(row && row.c);
  if (!(price > 0)) return null;
  const prev = num(row && row.pc);
  const dp = num(row && row.dp);
  const changePct = dp !== null ? Number(dp.toFixed(2)) : (prev > 0 ? Number((((price - prev) / prev) * 100).toFixed(2)) : null);
  return {
    price,
    prevClose: prev > 0 ? prev : null,
    changePct,
    name: symbol,
    hi52: null,
    currency: 'USD',
    marketState: '',
    asOf: Number(row && row.t) > 0 ? Number(row.t) * 1000 : Date.now(),
    source: 'finnhub',
  };
}

async function fetchStockQuote(symbol, env = null) {
  const cached = stockCache.get(symbol);
  if (cached && Date.now() - cached.at < QUOTE_TTL) return cached.quote;
  let quote = null;
  for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
    const res = await fetchJson(url, 5500);
    if (!res.ok) continue;
    let data;
    try {
      data = JSON.parse(res.text);
    } catch {
      continue;
    }
    const meta = data && data.chart && data.chart.result && data.chart.result[0] && data.chart.result[0].meta;
    if (!meta) continue;
    const price = num(meta.regularMarketPrice);
    // v307：优先用 meta.previousClose —— chartPreviousClose 是"图表区间开始前那天"的收盘，
    // 只有在 range=1d 时才恰好等于昨收；一旦有人改了 range，涨跌就会整体算错。
    const prev = num(meta.previousClose) || num(meta.chartPreviousClose);
    if (price === null) continue;
    quote = {
      price,
      prevClose: prev,
      changePct: prev ? Number((((price - prev) / prev) * 100).toFixed(2)) : null,
      name: meta.shortName || meta.longName || symbol,
      // 52 周高点：观察列表详情要用（Yahoo chart 的 meta 里自带）
      hi52: num(meta.fiftyTwoWeekHigh),
      currency: meta.currency || 'USD',
      marketState: meta.marketState || '',
      // 行情时间戳（Yahoo 给的是秒）——前端按它显示"这笔报价是什么时候的"
      asOf: Number(meta.regularMarketTime) ? Number(meta.regularMarketTime) * 1000 : Date.now(),
      source: 'yahoo',
    };
    break;
  }
  // 可选官方美股备源（Finnhub 免费 60 次/分）：仅对纯美股代码生效，不打加密/期货/外盘
  if (!quote && env && env.FINNHUB_API_KEY && /^[A-Z]{1,6}$/.test(symbol)) {
    const fhUrl = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(env.FINNHUB_API_KEY)}`;
    const fhRes = await fetchJson(fhUrl, 5000);
    if (fhRes.ok) quote = parseFinnhubQuote(fhRes.text, symbol);
  }
  if (!quote) return null;
  stockCache.set(symbol, { at: Date.now(), quote });
  return quote;
}

async function fetchCryptoQuotes(ids) {
  const missing = ids.filter((id) => {
    const hit = cryptoCache.get(id);
    return !(hit && Date.now() - hit.at < QUOTE_TTL);
  });
  if (missing.length) {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${missing.join(',')}&vs_currencies=usd&include_24hr_change=true`;
    const res = await fetchJson(url, 7000);
    if (res.ok) {
      try {
        const data = JSON.parse(res.text);
        missing.forEach((id) => {
          const row = data && data[id];
          if (row && Number.isFinite(row.usd)) {
            cryptoCache.set(id, {
              at: Date.now(),
              quote: { price: row.usd, prevClose: null, changePct: num(row.usd_24h_change), source: 'coingecko' },
            });
          }
        });
      } catch {
        /* 解析失败：下面按缺失处理 */
      }
    }
  }
  const out = {};
  ids.forEach((id) => {
    const hit = cryptoCache.get(id);
    if (hit) out[id] = hit.quote;
  });
  return out;
}

// Yahoo 的加密对名字形如 "Dogecoin USD" / "ARbit USD"：去掉尾部 USD 给前端当副标题
function cryptoNameOf(sym, quote) {
  const name = String((quote && quote.name) || '').replace(/\s*USD$/i, '').trim();
  return name || sym;
}

/**
 * Kraken 的 pair key 归一化成我们用的代码。
 * Kraken 会给老币加 X/Z 前后缀：XXBTZUSD→BTC、XETHZUSD→ETH、XETCZUSD→ETC，偶尔 XDGUSD→DOGE。
 */
export function krakenCodeOf(pairKey) {
  let s = String(pairKey || '').toUpperCase().replace(/USD$/, '');
  // Kraken 给"老币"套 X…Z：XXBTZ→XBT、XETHZ→ETH、XETCZ→ETC、XLTCZ→LTC、XXRPZ→XRP、XXLMZ→XLM
  // （实测 32 个代码里就这 7 个带装饰，其余是 ADAUSD 这种朴素形态）
  if (s.length > 3 && s.startsWith('X') && s.endsWith('Z')) s = s.slice(1, -1);
  if (s === 'XBT') return 'BTC';
  if (s === 'XDG') return 'DOGE';
  return s;
}

/** Binance.US 的 24hr ticker → { 代码: 行情 }；只保留我们要的代码，坏 JSON 返回 {}。 */
export function parseBinanceUsTickers(text, codes) {
  const wanted = new Set((codes || []).map((c) => String(c).toUpperCase()));
  let rows;
  try { rows = JSON.parse(text); } catch { return {}; }
  if (!Array.isArray(rows)) rows = [rows];
  const out = {};
  rows.forEach((row) => {
    const raw = String((row && row.symbol) || '').toUpperCase();
    if (!raw.endsWith('USDT')) return;
    const code = raw.slice(0, -4);
    if (!wanted.has(code)) return;
    const price = num(row.lastPrice);
    if (price === null) return;
    out[code] = { price: price, prevClose: num(row.prevClosePrice), changePct: num(row.priceChangePercent), source: 'binanceus' };
  });
  return out;
}

/** Kraken 的 Ticker → { 代码: 行情 }；昨收用当日开盘价近似（Kraken 不直接给昨收）。 */
export function parseKrakenTickers(text, codes) {
  const wanted = new Set((codes || []).map((c) => String(c).toUpperCase()));
  let json;
  try { json = JSON.parse(text); } catch { return {}; }
  const result = (json && json.result) || {};
  const out = {};
  Object.keys(result).forEach((key) => {
    const code = krakenCodeOf(key);
    if (!wanted.has(code)) return;
    const row = result[key] || {};
    const price = num(Array.isArray(row.c) ? row.c[0] : null);
    if (price === null) return;
    const open = num(row.o);
    out[code] = {
      price: price,
      prevClose: open,
      changePct: (open && open > 0) ? Number((((price - open) / open) * 100).toFixed(3)) : null,
      source: 'kraken',
    };
  });
  return out;
}

/** Coinbase Exchange 24hr stats 解析：免 Key、Cloudflare 出口极稳。 */
export function parseCoinbaseStats(text) {
  let row;
  try { row = JSON.parse(text); } catch { return null; }
  const price = num(row && row.last);
  if (!(price > 0)) return null;
  const open = num(row && row.open);
  return {
    price,
    prevClose: open > 0 ? open : null,
    changePct: (open && open > 0) ? Number((((price - open) / open) * 100).toFixed(3)) : null,
    source: 'coinbase',
  };
}

/**
 * 加密的**回退链**（v324 + v534 修正）：Yahoo 之后、CoinGecko 之前先试这三家。
 *
 * v534 修复两处真实批量参数 Bug：
 *   1. Binance.US 的 symbols 必须是 JSON 数组（?symbols=["BTCUSDT","SOLUSDT"]），旧版逗号拼接必回 400；
 *      若整批含未上市币导致 400，则自动按单币回退，绝不连累 BTC/SOL。
 *   2. Kraken 整批中只要有一个未上市币（如 HYPEUSD）就会整体报 EQuery:Unknown asset pair，
 *      命中空结果时同样按单币并行补查。
 *   3. 新增 Coinbase Exchange 公开现货 stats 作为第三道高速防线。
 */
async function fetchBinanceUsQuotes(codes) {
  if (!codes.length) return {};
  const batchParam = encodeURIComponent(JSON.stringify(codes.map((c) => c + 'USDT')));
  const res = await fetchJson('https://api.binance.us/api/v3/ticker/24hr?symbols=' + batchParam, 5500);
  if (res.ok) return parseBinanceUsTickers(res.text, codes);
  if (codes.length <= 1) return {};
  const out = {};
  await Promise.all(codes.slice(0, 8).map(async (code) => {
    const r = await fetchJson('https://api.binance.us/api/v3/ticker/24hr?symbol=' + encodeURIComponent(code + 'USDT'), 4500);
    if (!r.ok) return;
    const parsed = parseBinanceUsTickers(r.text, [code]);
    if (parsed[code]) out[code] = parsed[code];
  }));
  return out;
}

async function fetchKrakenQuotes(codes) {
  if (!codes.length) return {};
  const url = 'https://api.kraken.com/0/public/Ticker?pair=' + codes.map((c) => c + 'USD').join(',');
  const res = await fetchJson(url, 5500);
  if (res.ok) {
    const parsed = parseKrakenTickers(res.text, codes);
    if (Object.keys(parsed).length) return parsed;
  }
  if (codes.length <= 1) return {};
  const out = {};
  await Promise.all(codes.slice(0, 8).map(async (code) => {
    const r = await fetchJson('https://api.kraken.com/0/public/Ticker?pair=' + encodeURIComponent(code + 'USD'), 4500);
    if (!r.ok) return;
    const parsed = parseKrakenTickers(r.text, [code]);
    if (parsed[code]) out[code] = parsed[code];
  }));
  return out;
}

async function fetchCoinbaseQuotes(codes) {
  if (!codes.length) return {};
  const out = {};
  await Promise.all(codes.slice(0, 8).map(async (code) => {
    const r = await fetchJson('https://api.exchange.coinbase.com/products/' + encodeURIComponent(code + '-USD') + '/stats', 4500);
    if (!r.ok) return;
    const quote = parseCoinbaseStats(r.text);
    if (quote) out[code] = quote;
  }));
  return out;
}

const cryptoAltCache = new Map();   // 代码 → { at, quote }：Binance.US / Kraken / Coinbase 的结果单独缓存

export async function fetchCryptoAltQuotes(codes) {
  const out = {};
  const missing = [];
  codes.forEach((code) => {
    const hit = cryptoAltCache.get(code);
    if (hit && Date.now() - hit.at < QUOTE_TTL) out[code] = hit.quote;
    else missing.push(code);
  });
  if (missing.length) {
    let viaBinance = {};
    let viaKraken = {};
    let viaCoinbase = {};
    // 回退源自己失败绝不影响主源：全部 try 住
    try { viaBinance = await fetchBinanceUsQuotes(missing); } catch { /* 忽略 */ }
    const left1 = missing.filter((code) => !viaBinance[code]);
    if (left1.length) {
      try { viaKraken = await fetchKrakenQuotes(left1); } catch { /* 忽略 */ }
    }
    const left2 = left1.filter((code) => !viaKraken[code]);
    if (left2.length) {
      try { viaCoinbase = await fetchCoinbaseQuotes(left2); } catch { /* 忽略 */ }
    }
    [viaBinance, viaKraken, viaCoinbase].forEach((bucket) => {
      Object.keys(bucket).forEach((code) => {
        out[code] = bucket[code];
        cryptoAltCache.set(code, { at: Date.now(), quote: bucket[code] });
      });
    });
  }
  return out;
}

export async function handleQuotes(request, url, env = null, bg = null) {
  if (request.method !== 'GET') return { status: 405, body: { error: 'Method not allowed' } };
  const raw = (url.searchParams.get('symbols') || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (!raw.length) return { status: 400, body: { error: 'Missing symbols' } };
  const wanted = Array.from(new Set(raw)).slice(0, MAX_SYMBOLS);

  // 边缘缓存：同一批代码 60 秒内直接复用（isolate 内存一回收就全丢，靠它兜住冷启动）
  const quoteKey = 'quotes:' + wanted.slice().sort().join(',');
  const cachedQuotes = await edgeGetJson(url.origin, quoteKey);
  if (cachedQuotes) return { status: 200, body: cachedQuotes };

  // 关键：**按请求的代码回键**。以前 GOLD 会以 GC=F 为键返回，前端按 GOLD 取不到 → 永久显示"—"。
  const stocks = []; // [请求代码, 行情源代码]
  const cryptos = [];
  const plain = []; // 纯代码：先按股票查，查不到再按 CODE-USD 当加密现货补查
  const invalid = [];
  wanted.forEach((sym) => {
    if (CRYPTO_PAIRS[sym]) return cryptos.push(sym);
    const alias = QUOTE_ALIAS[sym];
    // 别名表是我们自己维护的可信映射（如 000660.KS），不套用"股票代码"格式校验
    if (alias) return stocks.push([sym, alias]);
    // 直接写 CODE-USD 也照收（含数字开头的 1INCH-USD）
    if (STOCK_RE.test(sym) || CRYPTO_PAIR_RE.test(sym)) return stocks.push([sym, sym]);
    // 数字开头的纯代码（如 1INCH）不按股票查，但仍允许按加密对补查一次
    if (PLAIN_RE.test(sym)) return plain.push(sym);
    invalid.push(sym);
  });

  // 加密先走 Yahoo 交易对；失败的走 Binance.US → Kraken（v324），最后才 CoinGecko
  const cryptoPairs = cryptos.map((sym) => [sym, CRYPTO_PAIRS[sym] || null]);
  const [stockPairs, cryptoMap] = await Promise.all([
    Promise.all(stocks.map(async ([sym, lookup]) => [sym, await fetchStockQuote(lookup, env)])),
    (async () => {
      const viaYahoo = {};
      await Promise.all(cryptoPairs.map(async ([sym, pair]) => {
        if (!pair) return;
        const quote = await fetchStockQuote(pair, env);
        if (quote) viaYahoo[sym] = quote;
      }));
      const fallbackCodes = cryptoPairs.filter(([sym]) => !viaYahoo[sym]).map(([sym]) => sym);
      const viaAlt = fallbackCodes.length ? await fetchCryptoAltQuotes(fallbackCodes) : {};
      const geckoIds = fallbackCodes.filter((sym) => !viaAlt[sym] && CRYPTO_IDS[sym]).map((sym) => CRYPTO_IDS[sym]);
      const viaGecko = geckoIds.length ? await fetchCryptoQuotes(geckoIds) : {};
      const out = {};
      cryptoPairs.forEach(([sym]) => {
        if (viaYahoo[sym]) out[sym] = viaYahoo[sym];
        else if (viaAlt[sym]) out[sym] = viaAlt[sym];
        else if (CRYPTO_IDS[sym] && viaGecko[CRYPTO_IDS[sym]]) out[sym] = viaGecko[CRYPTO_IDS[sym]];
      });
      return out;
    })(),
  ]);

  const quotes = {};
  const missing = [];
  // 股票查不到的纯代码，统一按「加密现货」补查一次：用户直接写 XRP / BONK 就行，不需要自己加 -USD
  const retryLater = [];
  const asCrypto = (sym, quote) => ({ ...quote, name: cryptoNameOf(sym, quote), currency: 'USD', marketState: '24/7', crypto: true });
  stockPairs.forEach(([sym, quote]) => {
    if (quote) quotes[sym] = CRYPTO_PAIR_RE.test(sym) ? asCrypto(sym, quote) : quote;
    else if (PLAIN_RE.test(sym)) retryLater.push(sym);
    else missing.push(sym);
  });
  const retried = await Promise.all(plain.concat(retryLater).map(async (sym) => [sym, await fetchStockQuote(sym + '-USD', env)]));
  // 纯代码（用户直接写 XRP / BONK）在 Yahoo 也查不到时，同样享受这层回退
  const retryCodes = retried.filter(([, quote]) => !quote).map(([sym]) => sym);
  const viaAltRetry = retryCodes.length ? await fetchCryptoAltQuotes(retryCodes) : {};
  retried.forEach(([sym, quote]) => {
    if (quote) quotes[sym] = asCrypto(sym, quote);
    else if (viaAltRetry[sym]) quotes[sym] = asCrypto(sym, viaAltRetry[sym]);
    else missing.push(sym);
  });
  cryptos.forEach((sym) => {
    const quote = cryptoMap[sym];
    if (quote) {
      quotes[sym] = asCrypto(sym, quote);
    } else {
      missing.push(sym);
    }
  });

  // v534：把本次新抓到的报价异步持久化到 D1，缺失标的直接从 D1 最近一次有效快照兜底
  const freshEntries = Object.keys(quotes).map((sym) => ({
    key: 'quote:' + sym,
    payload: quotes[sym],
    source: quotes[sym] && quotes[sym].source ? quotes[sym].source : 'live',
  }));
  if (freshEntries.length) runBg(bg, lkgPutMany(env, freshEntries));

  if (missing.length) {
    const lkgHits = await lkgGetMany(env, missing.map((sym) => 'quote:' + sym), LKG_QUOTE_MAX_AGE_MS);
    const stillMissing = [];
    missing.forEach((sym) => {
      const hit = lkgHits['quote:' + sym];
      if (hit && hit.payload && Number.isFinite(Number(hit.payload.price))) {
        quotes[sym] = Object.assign({}, hit.payload, {
          stale: true,
          asOf: hit.payload.asOf || hit.updatedAt,
        });
      } else {
        stillMissing.push(sym);
      }
    });
    missing.length = 0;
    stillMissing.forEach((sym) => missing.push(sym));
  }

  const body = { ok: true, quotes, missing, invalid, ts: Date.now() };
  // 必须 await：Worker 返回后未完成的异步写入会被取消
  await edgePutJson(url.origin, quoteKey, body, QUOTE_TTL / 1000);
  return { status: 200, body };
}

function parseYahooHoldings(html) {
  const match = html.match(/\\"holdings\\":\[(.*?)\]/);
  if (!match) return null;
  const raw = match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  const items = [];
  const itemRe = /\{"symbol":"([^"]+)","holdingName":"([^"]*)"[^}]*?"holdingPercent":\{"raw":([\d.eE+-]+)/g;
  let hit;
  while ((hit = itemRe.exec(raw))) {
    const weight = Number(hit[3]);
    if (!Number.isFinite(weight)) continue;
    items.push({ sym: hit[1], name: hit[2], weight: Number((weight * 100).toFixed(2)) });
  }
  if (!items.length) return null;
  return items.sort((a, b) => b.weight - a.weight).slice(0, 10);
}

/** 上游榜单代码 → 我们内部的代码（stockanalysis 用韩股代码 SKHY，我们沿用 Yahoo 的 ADR 代码 SKHYV）。 */
/** 有的站点（stockanalysis）对通用 UA 直接 403，必须报一个像浏览器的 UA。 */
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const HOLDING_SYM_ALIAS = { SKHY: 'SKHYV' };

/** HTML 实体：上游的公司名里偶有 &amp; 这类字符，进 JSON 前先还原。 */
function decodeEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x27;/g, "'");
}

/**
 * stockanalysis.com 的 ETF 持仓页（服务端渲染，含完整持仓表）。
 * 样本：<td class="rrpad svelte-x">7</td>…<a href="/stocks/skhy/" >SKHY</a>…
 *       <td class="shr svelte-x">SK hynix Inc.</td>…<td class="svelte-x">4.59%</td>
 * 页面里还有 "as of Sep 26, 2026" 这样的日期，一并带出来给前端显示。
 */
function parseStockanalysisHoldings(html, maxItems = 10) {
  const currentRe = /<td class="svelte-[^"]+">(\d+)<\/td>[\s\S]*?<td class="sym [^"]*">[\s\S]*?<a href="\/stocks\/[^"]*"\s*>([A-Z0-9.\-]+)<\/a>[\s\S]*?<td class="slw [^"]*">([^<]*)<\/td>[\s\S]*?<td class="svelte-[^"]+">([\d.]+)%<\/td>/g;
  const legacyRe = /<td class="rrpad [^"]*">(\d+)<\/td>[\s\S]*?<a href="\/stocks\/[^"]*"\s*>([A-Z0-9.\-]+)<\/a>[\s\S]*?<td class="shr [^"]*">([^<]*)<\/td>[\s\S]*?<td[^>]*>([\d.]+)%<\/td>/g;
  let items = [];
  let hit;
  while ((hit = currentRe.exec(html))) {
    const weight = Number(hit[4]);
    if (!Number.isFinite(weight) || weight <= 0) continue;
    const raw = String(hit[2]).toUpperCase();
    items.push({ sym: HOLDING_SYM_ALIAS[raw] || raw, name: decodeEntities(hit[3]).trim(), weight });
  }
  if (!items.length) {
    while ((hit = legacyRe.exec(html))) {
      const weight = Number(hit[4]);
      if (!Number.isFinite(weight) || weight <= 0) continue;
      const raw = String(hit[2]).toUpperCase();
      items.push({ sym: HOLDING_SYM_ALIAS[raw] || raw, name: decodeEntities(hit[3]).trim(), weight });
    }
  }
  if (!items.length) return null;
  const bySym = new Map();
  items.forEach((item) => {
    if (!bySym.has(item.sym)) bySym.set(item.sym, item);
  });
  items = Array.from(bySym.values());
  // 兼容旧页面的 "As of Sep 26, 2026" 和新页面脚本里的 Updated:"Nov 23, 2026"。
  const dateMatch = html.match(/as of ([A-Z][a-z]+ \d{1,2}, \d{4})/i)
    || html.match(/Updated:"([A-Z][a-z]+ \d{1,2}, \d{4})"/i);
  const limit = Number(maxItems) > 0 ? Number(maxItems) : 10;
  return { list: items.sort((a, b) => b.weight - a.weight).slice(0, limit), asOf: dateMatch ? dateMatch[1] : null };
}

/**
 * 第一道防线：内部不变量。拿到的必须"像一份真的重仓榜"（降序、无重复、合计落在合理区间），
 * 拦的是解析错位、只抄到零星几行这类明显坏掉的情况。
 */
export function validHoldingList(list, maxItems = 10) {
  const limit = Number(maxItems) > 0 ? Number(maxItems) : 10;
  if (!Array.isArray(list) || list.length < 5 || list.length > limit) return false;
  const seen = new Set();
  let previous = Infinity;
  let sum = 0;
  for (const item of list) {
    const weight = Number(item && item.weight);
    if (!item || !item.sym || !Number.isFinite(weight) || weight <= 0 || weight >= 100) return false;
    // 榜单本来就按权重降序：出现回升说明解析错位，宁可不显示
    if (weight > previous + 1e-9) return false;
    if (seen.has(item.sym)) return false;
    seen.add(item.sym);
    previous = weight;
    sum += weight;
  }
  // 前 10 大合计落在 30%~95%；扩到前 25 大时（如 SMH 全池仅 25~26 只）合计可达 ~100%，上限放宽到 102%（容许两位小数误差）
  const maxSum = limit > 10 ? 102 : 95;
  return sum >= 30 && sum <= maxSum;
}

/**
 * 第二道防线：与手工维护的官方榜做「集合一致性」比对，前十大至少 7 个代码对得上才算可信。
 *
 * 这道才是真正拦住 Yahoo 那份 SMH 榜单的：它内部完全自洽、能过不变量，但和 VanEck 官方榜
 * 只对得上 6 个（缺 INTC/SKHY/TXN/MRVL/KLAC，还把 NVDA 权重抬高了 3.5 个点）。
 * 对了 7 个以上说明只是权重随行情漂移，对不上说明拿到的根本不是同一份名单 —— 宁可用手工榜。
 */
export function agreesWithStatic(list, symbol) {
  const known = STATIC_HOLDINGS[symbol];
  if (!known || !Array.isArray(known.list) || !known.list.length) return true;
  // 锚点取手工榜前 10 大：既能校验 10 行兜底榜，也能校验 25 行完整榜，防止换错标的或解析错位
  const anchor = known.list.slice(0, 10);
  const official = new Set(anchor.map((item) => item.sym));
  const hit = (Array.isArray(list) ? list : []).filter((item) => item && official.has(item.sym)).length;
  return hit >= 7;
}

export async function handleHoldings(request, url, env = null, bg = null, options = null) {
  if (request.method !== 'GET') return { status: 405, body: { error: 'Method not allowed' } };
  const symbol = (url.searchParams.get('symbol') || '').toUpperCase();
  if (!HOLDINGS_SYMBOLS.includes(symbol)) return { status: 400, body: { error: 'Unsupported symbol' } };
  const force = Boolean(options && options.force);

  const holdingsKey = HOLDINGS_CACHE_PREFIX + symbol;
  if (!force) {
    const cached = holdingsCache.get(symbol);
    if (cached && Date.now() - cached.at < HOLDINGS_TTL) return { status: 200, body: cached.body };

    // 边缘缓存：榜单一天最多变一次，冷启动不该再去抓一遍上游（v4 统一三只 ETF 抓取前 25 大 + 25 行兜底保护）
    const cachedEdge = await edgeGetJson(url.origin, holdingsKey);
    if (cachedEdge) {
      holdingsCache.set(symbol, { at: Date.now(), body: cachedEdge });
      return { status: 200, body: cachedEdge };
    }
  }

  const fallback = STATIC_HOLDINGS[symbol];
  const maxItems = 25;

  // L1 优先通道：先查 D1 持久化真源（由 GitHub Actions 定时同步或上次成功抓取写入）；72 小时内的新鲜 25 行数据直出，避免 Workers 出口 IP 被反爬
  const d1Row = await lkgGet(env, holdingsKey, LKG_HOLDINGS_MAX_AGE_MS);
  const d1Valid = !!(d1Row && d1Row.payload && Array.isArray(d1Row.payload.list)
    && d1Row.payload.list.length >= 15 && validHoldingList(d1Row.payload.list, maxItems));
  if (!force && d1Valid && (Date.now() - Number(d1Row.updatedAt || 0)) <= HOLDINGS_D1_FRESH_MS) {
    const freshBody = Object.assign({}, d1Row.payload, { stale: false });
    holdingsCache.set(symbol, { at: Date.now(), body: freshBody });
    await edgePutJson(url.origin, holdingsKey, freshBody, HOLDINGS_TTL / 1000);
    return { status: 200, body: freshBody };
  }

  let list = null;
  let asOf = null;
  let source = 'static';

  // L2 实时直抓：D1 无新鲜数据时尝试主源 stockanalysis.com（QQQM / VGT / SMH 统一取前 25 大）
  const remote = await fetchJson(`https://stockanalysis.com/etf/${symbol.toLowerCase()}/holdings/`, 9000, {
    'User-Agent': BROWSER_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  });
  if (remote.ok) {
    const parsed = parseStockanalysisHoldings(remote.text, maxItems);
    if (parsed && validHoldingList(parsed.list, maxItems) && agreesWithStatic(parsed.list, symbol)) {
      list = parsed.list;
      asOf = parsed.asOf;
      source = 'stockanalysis';
    }
  }

  // L3 兜底：外部主源临时限流时，优先回落 D1 90 天内最近一次有效 25 行快照（标记 stale，绝不降级成 10 行）
  if (!list && d1Valid) {
    return { status: 200, body: Object.assign({}, d1Row.payload, { stale: true, staleAt: d1Row.updatedAt }) };
  }

  // L3b 二级外部备源：若静态榜已过时（> 90 天）或不足 20 行，回落 Yahoo（仅 VGT；SMH 的 Yahoo 榜单有缺票问题）
  const fallbackAgeMs = fallback && fallback.asOf ? (Date.now() - Date.parse(fallback.asOf)) : Infinity;
  const staticFreshFull = Array.isArray(fallback.list) && fallback.list.length >= 20 && Number.isFinite(fallbackAgeMs) && fallbackAgeMs <= LKG_HOLDINGS_MAX_AGE_MS;
  if (!list && symbol === 'VGT' && !staticFreshFull) {
    const res = await fetchJson(`https://finance.yahoo.com/quote/${symbol}/holdings/`, 8000);
    const parsed = res.ok ? parseYahooHoldings(res.text) : null;
    if (validHoldingList(parsed) && agreesWithStatic(parsed, symbol)) {
      list = parsed;
      source = 'yahoo';
    }
  }

  // L4 最终兜底：回落随包内置的 25 行官方快照（不进 6h 缓存，下次请求继续尝试实时源）
  if (!list) {
    list = fallback.list;
    source = 'static';
  }

  const body = {
    ok: true,
    symbol,
    name: fallback.name,
    asOf: source === 'static' ? fallback.asOf : asOf,
    source,
    list,
    ts: Date.now(),
  };
  // 只有拿到外部实时数据才缓存；静态兜底每次都重试外部源（force 强刷时同步等 D1 写完）
  if (source !== 'static') {
    holdingsCache.set(symbol, { at: Date.now(), body });
    await edgePutJson(url.origin, holdingsKey, body, HOLDINGS_TTL / 1000);
    if (force) await lkgPut(env, holdingsKey, body, source);
    else runBg(bg, lkgPut(env, holdingsKey, body, source));
  }
  return { status: 200, body };
}

/**
 * L1 定时同步写入接口（POST /api/holdings/seed）：
 * 供 GitHub Actions 定时任务把非 Cloudflare 节点抓到的 25 行最新榜单经严格校验后写入 D1 与边缘缓存。
 */
export async function handleHoldingsSeed(request, url, env = null) {
  if (request.method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
  let payload = null;
  try { payload = await request.json(); } catch { payload = null; }
  const items = Array.isArray(payload && payload.items)
    ? payload.items
    : (payload && payload.symbol ? [payload] : []);
  if (!items.length) return { status: 400, body: { ok: false, error: 'Missing holdings items' } };

  const saved = [];
  const rejected = [];
  for (const item of items) {
    const symbol = String((item && item.symbol) || '').toUpperCase();
    if (!HOLDINGS_SYMBOLS.includes(symbol)) {
      rejected.push({ symbol, reason: 'unsupported symbol' });
      continue;
    }
    const list = Array.isArray(item.list) ? item.list.slice(0, 25) : null;
    if (!validHoldingList(list, 25) || !agreesWithStatic(list, symbol)) {
      rejected.push({ symbol, reason: 'failed validation' });
      continue;
    }
    const fallback = STATIC_HOLDINGS[symbol];
    const source = String(item.source || 'stockanalysis').slice(0, 32);
    const body = {
      ok: true,
      symbol,
      name: fallback.name,
      asOf: item.asOf ? String(item.asOf).slice(0, 32) : null,
      source,
      list,
      ts: Date.now(),
    };
    const key = HOLDINGS_CACHE_PREFIX + symbol;
    holdingsCache.set(symbol, { at: Date.now(), body });
    await edgePutJson(url.origin, key, body, HOLDINGS_TTL / 1000);
    await lkgPut(env, key, body, source);
    saved.push({ symbol, count: list.length, asOf: body.asOf, source });
  }
  return { status: saved.length ? 200 : 400, body: { ok: saved.length > 0, saved, rejected } };
}
