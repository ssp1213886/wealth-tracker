// 观察/行情域的"视图模型"纯函数：显示名派生、价格取值与格式化、价格胶囊 HTML、缓存取值。
// 不碰 DOM、不直接读全局（数据由调用方传入），因此可以离线单测。

import { fmtQuote } from './util.js';

/** 接口拿不到名字时的兜底显示名 */
export const FALLBACK_NAMES = { BTC: 'Bitcoin', GOLD: 'Gold' };

/* 加密品牌名（后端给 crypto:true 的行情会自动补" · 现货"；这里只把品牌名写准） */
export const CRYPTO_NAMES={BTC:'Bitcoin',ETH:'Ethereum',BNB:'Binance Coin',HYPE:'Hyperliquid',SOL:'Solana',XRP:'Ripple',DOGE:'Dogecoin',ADA:'Cardano',AVAX:'Avalanche',LINK:'Chainlink',LTC:'Litecoin',DOT:'Polkadot',TRX:'TRON',XLM:'Stellar',TON:'Toncoin',BCH:'Bitcoin Cash',ETC:'Ethereum Classic',UNI:'Uniswap',ATOM:'Cosmos',NEAR:'NEAR Protocol',APT:'Aptos',ARB:'Arbitrum',OP:'Optimism',FIL:'Filecoin',HBAR:'Hedera',ICP:'Internet Computer',ALGO:'Algorand',VET:'VeChain',AAVE:'Aave',INJ:'Injective',SEI:'Sei',TIA:'Celestia',TAO:'Bittensor',KAS:'Kaspa',GRT:'The Graph',SAND:'The Sandbox',MANA:'Decentraland',CRV:'Curve',MKR:'Maker',LDO:'Lido',ENS:'Ethereum Name Service',WLD:'Worldcoin',ENA:'Ethena',ONDO:'Ondo',JUP:'Jupiter',BONK:'Bonk',WIF:'dogwifhat',PYTH:'Pyth Network',POL:'Polygon',RUNE:'THORChain',SHIB:'Shiba Inu',PEPE:'Pepe',CRO:'Cronos',ZEC:'Zcash',XMR:'Monero',EOS:'EOS',FLOW:'Flow',CHZ:'Chiliz',GALA:'Gala',IMX:'Immutable',AXS:'Axie Infinity',THETA:'Theta',RENDER:'Render'};


/**
 * 观察列表行/详情要显示的名字：
 *   已知加密标的 → 品牌名 + ' · 现货'（与 BTC ETF 行区分）
 *   接口标了 crypto  → 去掉尾部 USD 再补 ' · 现货'
 *   兜底表 → 直接返回；否则用接口名（去掉尾部括号里的代码），中文名不要
 */
export function cleanName(sym, quote) {
  if (CRYPTO_NAMES[sym]) return CRYPTO_NAMES[sym] + ' · 现货';
  if (quote && quote.crypto) return (String(quote.name || sym).replace(/\s*USD$/, '').trim() || sym) + ' · 现货';
  if (FALLBACK_NAMES[sym]) return FALLBACK_NAMES[sym];
  const n = String((quote && quote.name) || '').replace(/\s*\([A-Za-z]{0,3}$/, '').trim();
  if (n && !/[\u4e00-\u9fa5]/.test(n)) return n;
  return FALLBACK_NAMES[sym] || sym;
}

const COMPACT_WATCH_NAMES = {
  QQQM: 'Invesco 纳指 100',
  VGT: 'Vanguard 信息技术',
  SMH: 'VanEck 半导体',
  VOO: 'Vanguard 标普 500',
  QQQ: 'Invesco 纳指 100',
  SPY: 'SPDR 标普 500',
  TSM: 'TSMC 台积电',
  GOOGL: 'Alphabet',
  GOOG: 'Alphabet',
  META: 'Meta Platforms',
  'BRK-B': 'Berkshire Hathaway',
  AMZN: 'Amazon',
  AVGO: 'Broadcom',
  COIN: 'Coinbase',
};

/** 观察列表副标题精简名：去法律后缀词，核心 ETF 显示简明短称，避免手机端截断。 */
export function compactWatchName(sym, rawName) {
  const key = String(sym || '').toUpperCase();
  if (COMPACT_WATCH_NAMES[key]) return COMPACT_WATCH_NAMES[key];
  const base = String(rawName || '').trim();
  if (!base || base === key) return '';
  if (base.indexOf(' · 现货') >= 0) return base;
  const cleaned = base
    .replace(/,?\s+(Incorporated|Corporation|Corp\.?|Inc\.?|Company|Co\.?|Holdings|Holding|Group|Limited|Ltd\.?|PLC|N\.V\.|S\.A\.|Manufactur\w*)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[,\s.-]+$/, '')
    .trim();
  return cleaned || base;
}

const EXPOSURE_COMPANY_META = {
  AAPL: { name: 'Apple（苹果）', sector: '消费电子与生态' },
  NVDA: { name: 'NVIDIA（英伟达）', sector: 'AI 芯片与算力' },
  MSFT: { name: 'Microsoft（微软）', sector: '云计算与软件' },
  GOOGL: { name: 'Alphabet（谷歌）', sector: '搜索广告与云' },
  GOOG: { name: 'Alphabet（谷歌）', sector: '搜索广告与云' },
  AMZN: { name: 'Amazon（亚马逊）', sector: '电商与云计算' },
  META: { name: 'Meta Platforms', sector: '社交广告与 AI' },
  AVGO: { name: 'Broadcom（博通）', sector: '定制芯片与网络' },
  TSLA: { name: 'Tesla（特斯拉）', sector: '电动车与自动驾驶' },
  MU: { name: 'Micron（美光科技）', sector: '存储半导体' },
  AMD: { name: 'AMD（超威半导体）', sector: 'CPU 与 AI 芯片' },
  SPCX: { name: 'SpaceX', sector: '商业航天与星链' },
  WMT: { name: 'Walmart（沃尔玛）', sector: '零售与日用消费' },
  COST: { name: 'Costco（好市多）', sector: '会员制零售' },
  CSCO: { name: 'Cisco（思科）', sector: '网络通信设备' },
  PLTR: { name: 'Palantir', sector: '企业级 AI 与大数据' },
  PANW: { name: 'Palo Alto Networks', sector: '网络安全' },
  INTC: { name: 'Intel（英特尔）', sector: '芯片制造与处理器' },
  NFLX: { name: 'Netflix（奈飞）', sector: '流媒体娱乐' },
  AMGN: { name: 'Amgen（安进）', sector: '生物医药' },
  TXN: { name: 'Texas Instruments（德州仪器）', sector: '模拟半导体' },
  AMAT: { name: 'Applied Materials（应用材料）', sector: '半导体设备' },
  CRWD: { name: 'CrowdStrike', sector: '云端网络安全' },
  LIN: { name: 'Linde（林德集团）', sector: '工业气体' },
  LRCX: { name: 'Lam Research（泛林集团）', sector: '半导体刻蚀设备' },
  TSM: { name: 'TSMC（台积电）', sector: '晶圆代工' },
  ASML: { name: 'ASML（阿斯麦）', sector: '光刻机设备' },
  KLAC: { name: 'KLA（科磊）', sector: '半导体检测设备' },
  ADI: { name: 'Analog Devices（亚德诺）', sector: '模拟与信号芯片' },
  SKHYV: { name: 'SK Hynix（SK 海力士）', sector: 'HBM 与存储芯片' },
  MRVL: { name: 'Marvell（迈威尔）', sector: '数据中心芯片' },
  ORCL: { name: 'Oracle（甲骨文）', sector: '数据库与云服务' },
  QCOM: { name: 'Qualcomm（高通）', sector: '移动与边缘芯片' },
  TMUS: { name: 'T-Mobile US', sector: '无线通信运营' },
  PEP: { name: 'PepsiCo（百事）', sector: '食品与饮料' },
  ISRG: { name: 'Intuitive Surgical', sector: '医疗手术机器人' },
  ADBE: { name: 'Adobe', sector: '创意与数字软件' },
  INTU: { name: 'Intuit', sector: '财税与企业软件' },
  BKNG: { name: 'Booking Holdings', sector: '在线旅游平台' },
};

/** 底层敞口行详情用的公司名称与行业标签（表外标的回落到榜单原名）。 */
export function exposureCompanyInfo(sym, fallbackName) {
  const key = String(sym || '').toUpperCase();
  if (EXPOSURE_COMPANY_META[key]) return EXPOSURE_COMPANY_META[key];
  const nm = String(fallbackName || '').trim();
  return { name: nm && nm !== key ? nm : '', sector: '' };
}

/** 取现价：接口行情优先，其次实时价，最后本地缓存价。 */
export function quotePrice(quote, livePrice, cached) {
  return Number((quote && quote.price) || livePrice || (cached && cached.price) || 0) || 0;
}

/** 本地行情缓存按"归属代码"取（IBIT 的行情记在 IBIT 名下） */
export function historyOf(cache, key) {
  if (!key) return [];
  const c = (cache || {})[key];
  return (c && c.history) || [];
}

/** 52 周高点：本地缓存优先，其次接口行情（拿不到就是 0，界面据此不显示） */
export function hi52Of(cache, key, quote) {
  const c = key ? (cache || {})[key] : null;
  return Number((c && c.hi52) || (quote && quote.hi52) || 0) || 0;
}

/** 价格格式化：小额币价（BONK/PEPE/SHIB 这类）按数量级多给几位，避免显示成 $0.00。 */
export function fmtSmallPrice(n) {
  if (!(n > 0)) return '$0.00';
  if (n < 1) {
    const d = n >= 0.01 ? 4 : (n >= 0.0001 ? 6 : 8);
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: d });
  }
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 搜索结果行的价格/涨跌展示（没行情时给 '—' 与 flat）。 */
export function searchRowPrice(quote) {
  if (!quote || quote.price == null) return { p: '—', c: '', cls: 'flat' };
  const n = Number(quote.price);
  const c = Number(quote.changePct);
  return {
    p: fmtSmallPrice(n),
    c: isFinite(c) ? ((c >= 0 ? '+' : '') + c.toFixed(2) + '%') : '',
    cls: !isFinite(c) ? 'flat' : (c >= 0 ? 'up' : 'down'),
  };
}

/** 操作台三只标的的实时价胶囊：展示现价与涨跌百分比；数据源统一收拢到底栏（仅手动填价时在角标提示）。 */
export function pricePillHTML(sym, price, change, source, changePct) {
  const isManual = source === 'manual' || source === '手动';
  const dot = source && source !== '缓存' && !isManual ? '<span class="live-dot"></span>' : '';
  let pct = null;
  if (changePct != null && Number.isFinite(Number(changePct))) {
    pct = Number(changePct);
  } else if (change != null && Number.isFinite(Number(change)) && Number(price) > 0) {
    const prev = Number(price) - Number(change);
    if (prev > 0) pct = (Number(change) / prev) * 100;
  }
  let ch = '';
  if (pct != null) {
    const sign = pct >= 0 ? '+' : '';
    const cls = pct >= 0 ? 'is-up' : 'is-down';
    ch = '<span class="pp-chg ' + cls + '" style="color:' + (pct >= 0 ? 'var(--ok)' : 'var(--red)') + ';">' + sign + pct.toFixed(2) + '%</span>';
  }
  const manualTag = isManual ? '<small class="pp-manual">手动</small>' : '';
  return '<span class="price-pill" data-sym="' + sym + '" data-price="' + price.toFixed(2) + '" style="cursor:pointer">' +
    '<span class="pp-head"><span class="pp-head-id">' + dot + '<span class="pp-sym">' + sym + '</span></span>' + manualTag + '</span>' +
    '<strong>' + fmtQuote(price) + '</strong>' +
    '<span class="pp-foot">' + ch + '</span></span>';
}
